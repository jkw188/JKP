import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { DailyReflection, ReflectionDay, ReflectionMonthDto, ReflectionSave } from '@jkp/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

const entryFields = {
  gratitudeText: true, reflectionText: true, rating: true, revision: true,
} satisfies Prisma.DailyReflectionSelect;

@Injectable()
export class PersonalReflectionService {
  constructor(private readonly prisma: PrismaService, private readonly preferences: UserPreferencesService) {}

  async listMonth(accountId: string, requestedMonth?: string): Promise<ReflectionMonthDto> {
    const month = requestedMonth ?? (await this.preferences.getToday(accountId)).slice(0, 7);
    const firstDay = new Date(`${month}-01T00:00:00.000Z`);
    const lastDay = new Date(firstDay);
    lastDay.setUTCMonth(firstDay.getUTCMonth() + 1, 0);
    const days = await this.prisma.dailyReflection.findMany({
      where: { accountId, entryDate: { gte: firstDay, lte: lastDay } },
      orderBy: { entryDate: 'asc' },
      select: { entryDate: true },
    });
    return { month, entryDates: days.map(({ entryDate }) => entryDate.toISOString().slice(0, 10)) };
  }

  async getDay(accountId: string, entryDate: string): Promise<ReflectionDay> {
    const key = await this.dayKey(accountId, entryDate);
    const saved = await this.prisma.dailyReflection.findUnique({
      where: { accountId_entryDate: key }, select: entryFields,
    });
    return { entryDate, entry: saved ? { entryDate, ...saved } : null };
  }

  async save(accountId: string, entryDate: string, input: ReflectionSave): Promise<{ created: boolean; entry: DailyReflection }> {
    const key = await this.dayKey(accountId, entryDate);
    const { revision, gratitudeText, reflectionText, rating } = input;
    const content = { gratitudeText: gratitudeText || null, reflectionText: reflectionText || null, rating };
    const entries = this.prisma.dailyReflection;
    const [saved] = revision === 0
      ? await entries.createManyAndReturn({ data: { ...key, ...content, revision: 1 }, skipDuplicates: true, select: entryFields })
      : await entries.updateManyAndReturn({
        where: { ...key, revision }, data: { ...content, revision: { increment: 1 } }, select: entryFields,
      });
    if (saved) return { created: revision === 0, entry: { entryDate, ...saved } };

    const current = await entries.findUnique({ where: { accountId_entryDate: key }, select: entryFields });
    if (current && current.gratitudeText === content.gratitudeText &&
        current.reflectionText === content.reflectionText && current.rating === content.rating) {
      return { created: false, entry: { entryDate, ...current } };
    }
    throw new ConflictException('Phiên bản nhật ký đã thay đổi. Hãy xem bản đã lưu trước khi lưu lại.');
  }

  private async dayKey(accountId: string, entryDate: string) {
    if (entryDate > await this.preferences.getToday(accountId)) {
      throw new BadRequestException({ statusCode: 400, field: 'entryDate', message: 'Ngày nhật ký không được sau hôm nay.' });
    }
    return { accountId, entryDate: new Date(`${entryDate}T00:00:00.000Z`) };
  }
}
