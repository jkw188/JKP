import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { calendarDateFormatter, defaultPreferences } from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';

const scanInterval = 60 * 60 * 1_000;
const eventType = 'TASK_OVERDUE';

@Injectable()
export class OverdueNotificationWorker implements OnModuleDestroy {
  private readonly logger = new Logger(OverdueNotificationWorker.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.runScheduledScan(), scanInterval).unref();
    this.runScheduledScan();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  async scan(now = new Date()): Promise<number> {
    const defaultZone = defaultPreferences.timeZone;
    const preferences = await this.prisma.userPreferences.groupBy({ by: ['timeZone'], where: { timeZone: { not: null } } });
    const timeZones = new Set([defaultZone, ...preferences.map(({ timeZone }) => timeZone ?? defaultZone)]);
    const calendar = [...timeZones].map(zone => Prisma.sql`(${zone}::text, ${calendarDateFormatter(zone)(now)}::date)`);

    // Lock each source row and match the original due date before copying its current title.
    return this.prisma.$executeRaw`
      WITH calendar(zone, today) AS (VALUES ${Prisma.join(calendar)}),
      candidates AS MATERIALIZED (
        SELECT task."id", task."accountId", task."dueDate"
        FROM "TaskAssignment" task
        LEFT JOIN "UserPreferences" preferences ON preferences."accountId" = task."accountId"
        JOIN calendar ON calendar.zone = COALESCE(preferences."timeZone", ${defaultZone})
        WHERE task."completedAt" IS NULL AND task."dueDate" < calendar.today
          AND NOT EXISTS (
            SELECT 1 FROM "Notification" inbox
            WHERE inbox."accountId" = task."accountId" AND inbox."eventType" = ${eventType}::"NotificationEventType"
              AND inbox."taskId" = task."id" AND inbox."dueDate" = task."dueDate"
          )
      ),
      eligible AS (
        SELECT task."id", task."accountId", task."dueDate", task."title"
        FROM candidates
        JOIN "TaskAssignment" task ON task."id" = candidates."id"
          AND task."accountId" = candidates."accountId" AND task."dueDate" = candidates."dueDate"
        WHERE task."completedAt" IS NULL
        ORDER BY task."id"
        FOR NO KEY UPDATE OF task
      )
      INSERT INTO "Notification" ("id", "accountId", "eventType", "taskId", "taskTitle", "dueDate")
      SELECT gen_random_uuid(), "accountId", ${eventType}::"NotificationEventType", "id", "title", "dueDate"
      FROM eligible
      ON CONFLICT ("accountId", "eventType", "taskId", "dueDate") DO NOTHING
    `;
  }

  private runScheduledScan() {
    if (this.running) return;
    this.running = this.scan().then(() => undefined).catch((error: unknown) => {
      const reason = error instanceof Error ? error.name : 'UnknownError';
      this.logger.error(`Quét task quá hạn thất bại (${reason}). Sẽ thử lại ở lượt quét kế tiếp.`);
    }).finally(() => { this.running = undefined; });
  }
}
