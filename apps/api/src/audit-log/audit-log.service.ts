import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Permission, auditEventSchema, auditPageSize,
  type AuditEventDto, type AuditListDto, type AuditListQuery, type AuditScope, type SessionUser,
} from '@jkp/contracts';
import { Prisma, type AuditEvent } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

const scopePermissions = { OWN: Permission.AuditReadOwn, SYSTEM: Permission.AuditReadSystem } as const;

function canRead(user: SessionUser, scope: AuditScope) {
  return user.permissions.includes(scopePermissions[scope]);
}

function toDto(row: AuditEvent): AuditEventDto {
  const { id, scope, scopeAccountId, actorAccountId, eventType, occurredAt, objectType, objectId, details } = row;
  return auditEventSchema.parse({
    id, scope, actorAccountId, eventType, occurredAt: occurredAt.toISOString(), objectType, objectId, details,
    ...(scopeAccountId === null ? {} : { scopeAccountId }),
  });
}

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService, private readonly preferences: UserPreferencesService) {}

  async list(user: SessionUser, { scope, from, to, eventType, objectId, cursor, pageSize: size }: AuditListQuery): Promise<AuditListDto> {
    const pageSize = Number(size ?? auditPageSize);
    if (!canRead(user, scope)) throw new ForbiddenException('Bạn không có quyền xem phạm vi này.');

    const conditions = [
      Prisma.sql`"scope" = ${scope}::"AuditScope"`,
      scope === 'OWN' ? Prisma.sql`"scopeAccountId" = ${user.userId}::uuid` : Prisma.sql`"scopeAccountId" IS NULL`,
    ];
    if (from || to) {
      const { timeZone } = await this.preferences.getEffective(user.userId);
      // Keep an indexable UTC bound and compare local dates for offset changes at midnight.
      if (from) conditions.push(Prisma.sql`
        "occurredAt" >= ((${from}::date - 1)::timestamp AT TIME ZONE 'UTC')
        AND timezone(${timeZone}, "occurredAt")::date >= ${from}::date`);
      if (to) conditions.push(Prisma.sql`
        "occurredAt" < ((${to}::date + 2)::timestamp AT TIME ZONE 'UTC')
        AND timezone(${timeZone}, "occurredAt")::date <= ${to}::date`);
    }
    if (eventType) conditions.push(Prisma.sql`"eventType" = ${eventType}::"AuditEventType"`);
    if (objectId) conditions.push(Prisma.sql`"objectId" = ${objectId === 'ACTION_LOG' ? objectId : objectId.toLowerCase()}`);
    if (cursor) {
      const [timestamp, id] = cursor.split('~');
      conditions.push(Prisma.sql`("occurredAt", "id") < (${timestamp}::timestamptz, ${id}::uuid)`);
    }

    const rows = await this.prisma.$queryRaw<AuditEvent[]>`
      SELECT "id", "scope", "scopeAccountId", "actorAccountId", "eventType", "occurredAt", "objectType", "objectId", "details"
      FROM "AuditEvent"
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY "occurredAt" DESC, "id" DESC
      LIMIT ${pageSize + 1}`;
    const items = rows.slice(0, pageSize).map(toDto);
    if (rows.length <= pageSize) return { items };
    const last = items[items.length - 1];
    return { items, nextCursor: `${last.occurredAt}~${last.id}` };
  }

  async read(user: SessionUser, id: string): Promise<AuditEventDto> {
    const scopes: Prisma.AuditEventWhereInput[] = [];
    if (canRead(user, 'OWN')) scopes.push({ scope: 'OWN', scopeAccountId: user.userId });
    if (canRead(user, 'SYSTEM')) scopes.push({ scope: 'SYSTEM', scopeAccountId: null });
    const row = await this.prisma.auditEvent.findUnique({ where: { id, OR: scopes } });
    if (!row) throw new NotFoundException('Bản ghi lịch sử không khả dụng.');
    return toDto(row);
  }
}
