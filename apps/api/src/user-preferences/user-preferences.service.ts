import { Injectable } from '@nestjs/common';
import type { Prisma, UserPreferences } from '@prisma/client';
import { applicationTimeZone, type EffectivePreferences, type PreferencesUpdate } from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';

function effective(preferences: UserPreferences | null): EffectivePreferences {
  return {
    timeZone: preferences?.timeZone ?? applicationTimeZone,
    focusMinutes: preferences?.focusMinutes ?? 25,
    shortBreakMinutes: preferences?.shortBreakMinutes ?? 5,
    longBreakMinutes: preferences?.longBreakMinutes ?? 15,
  };
}

@Injectable()
export class UserPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getEffective(accountId: string, db: Pick<Prisma.TransactionClient, 'userPreferences'> = this.prisma) {
    return effective(await db.userPreferences.findUnique({ where: { accountId } }));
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
