import { readFile } from 'node:fs/promises';
import { emailSchema, planPeriodInputSchema, type PlanPeriodInput } from '@jkp/contracts';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { seedQuarterProjects } from '../src/action-management/plan-periods.service';

function periodKey(period: Pick<PlanPeriodInput, 'periodType' | 'startDate'>) {
  return `${period.periodType}:${period.startDate}`;
}

function checkOverlaps(periods: PlanPeriodInput[]) {
  periods.sort((a, b) => periodKey(a).localeCompare(periodKey(b)));
  for (let index = 1; index < periods.length; index += 1) {
    const previous = periods[index - 1];
    const current = periods[index];
    if (previous.periodType === current.periodType && current.startDate <= previous.endDate) {
      throw new Error(`Hai kỳ ${current.periodType} bị chồng ngày (${previous.startDate}, ${current.startDate}).`);
    }
  }
}

async function importPeriods(prisma: PrismaClient, email: string, periods: PlanPeriodInput[]) {
  await prisma.$transaction(async tx => {
    const account = await tx.user.findUnique({ where: { email }, select: { id: true } });
    if (!account) throw new Error('Không tìm thấy tài khoản.');
    const existing = await tx.planPeriod.findMany({
      where: { accountId: account.id, periodType: { in: [...new Set(periods.map(period => period.periodType))] } },
    });
    const updates = new Map(periods.map(period => [periodKey(period), period]));
    if (updates.size !== periods.length) throw new Error('File có kỳ trùng loại và ngày bắt đầu.');
    const existingRanges = existing.map(period => ({
      ...period,
      startDate: period.startDate.toISOString().slice(0, 10),
      endDate: period.endDate.toISOString().slice(0, 10),
    }));
    checkOverlaps([...existingRanges.filter(period => !updates.has(periodKey(period))), ...periods]);

    for (const period of periods) {
      const { label, periodType } = period;
      const startDate = new Date(period.startDate);
      const endDate = new Date(period.endDate);
      const key = { accountId: account.id, periodType, startDate };
      await tx.planPeriod.upsert({
        where: { accountId_periodType_startDate: key },
        create: { ...key, label, endDate },
        update: { label, endDate },
      });
    }
    if (periods.some(period => period.periodType === 'TRIENNIALLY' || period.periodType === 'QUARTER')) {
      const plans = await tx.planPeriod.findMany({ where: { accountId: account.id, periodType: 'TRIENNIALLY' } });
      for (const plan of plans) await seedQuarterProjects(tx, plan);
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function main() {
  const [rawEmail, file, ...extra] = process.argv.slice(2);
  const email = emailSchema.safeParse(rawEmail);
  if (!email.success || !file || extra.length > 0) {
    throw new Error('Cách dùng: pnpm --filter @jkp/api plan-period:import <email> <đường dẫn tuyệt đối đến calendar.json>');
  }

  const contents = await readFile(file, 'utf8');
  const periods = z.array(planPeriodInputSchema).min(1).parse(JSON.parse(contents.replace(/^\uFEFF/, '')));
  const prisma = new PrismaClient();
  try {
    await importPeriods(prisma, email.data, periods);
    console.log(`Đã nạp ${periods.length} kỳ cho ${email.data}.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch(error => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
    console.error('Lịch đang được cập nhật. Hãy chạy lại lệnh nạp lịch.');
  } else if (error instanceof z.ZodError) {
    for (const issue of error.issues) console.error(`Dòng ${issue.path.join('.') || 'gốc'}: ${issue.message}`);
  } else {
    console.error(error instanceof Error ? error.message.split('\n').find(Boolean) : 'Lỗi nạp lịch.');
  }
  process.exitCode = 1;
});
