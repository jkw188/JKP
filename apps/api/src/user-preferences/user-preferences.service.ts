import { Injectable } from '@nestjs/common';
import type { Prisma, UserPreferences } from '@prisma/client';
import { calendarDateFormatter, defaultPreferences, type EffectivePreferences, type PreferencesUpdate } from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';

function effective(preferences: UserPreferences | null): EffectivePreferences {
  return {
    timeZone: preferences?.timeZone ?? defaultPreferences.timeZone,
    focusMinutes: preferences?.focusMinutes ?? defaultPreferences.focusMinutes,
    shortBreakMinutes: preferences?.shortBreakMinutes ?? defaultPreferences.shortBreakMinutes,
    longBreakMinutes: preferences?.longBreakMinutes ?? defaultPreferences.longBreakMinutes,
  };
}

@Injectable()
export class UserPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getEffective(accountId: string, db: Pick<Prisma.TransactionClient, 'userPreferences'> = this.prisma) {
    return effective(await db.userPreferences.findUnique({ where: { accountId } }));
  }

  async getToday(accountId: string, now = new Date(), db: Pick<Prisma.TransactionClient, 'userPreferences'> = this.prisma) {
    const { timeZone } = await this.getEffective(accountId, db);
    return calendarDateFormatter(timeZone)(now);
  }

  async update(accountId: string, input: PreferencesUpdate) {
    const preferences = await this.prisma.userPreferences.upsert({
      where: { accountId },
      create: { accountId, ...input },
      update: input,
    });
    return effective(preferences);
  }
}
