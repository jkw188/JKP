import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  FinanceBudget, FinanceBudgetInput, FinanceCategory, FinanceFund, FinanceFundUpdate,
  FinanceReconciliation, FinanceReconciliationInput, FinanceTracking as FinanceTrackingDto,
} from '@jkp/contracts';
import type { FinanceBalanceSnapshot, FinanceFund as FundRow, FinanceTracking, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';
import { FinanceCategoriesService } from './finance-categories.service';
import { financeInputError } from './finance-input';
import { lockFinanceAccount } from './finance-write-lock';

function trackingDto(row: FinanceTracking): FinanceTrackingDto {
  return { startDate: row.startDate.toISOString().slice(0, 10), outsideOpeningVnd: row.outsideOpeningVnd.toString() };
}

function fundDto(category: FinanceCategory, row?: FundRow): FinanceFund {
  return { categoryId: category.id, label: category.label, openingVnd: (row?.openingVnd ?? 0n).toString(), targetVnd: row?.targetVnd?.toString() ?? null };
}

function snapshotDto(row: FinanceBalanceSnapshot): FinanceReconciliation {
  return { month: row.month, asOfDate: row.asOfDate.toISOString().slice(0, 10), actualOutsideVnd: row.actualOutsideVnd.toString() };
}

@Injectable()
export class FinancePlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
    private readonly categories: FinanceCategoriesService,
  ) {}

  async getTracking(accountId: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await db.financeTracking.findUnique({ where: { accountId } });
    return row && trackingDto(row);
  }

  async saveTracking(accountId: string, input: FinanceTrackingDto) {
    const data = { startDate: new Date(input.startDate), outsideOpeningVnd: BigInt(input.outsideOpeningVnd) };
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const excludedEntry = await db.financeTransaction.findFirst({
        where: { accountId, deletedAt: null, transactionDate: { lt: data.startDate } }, select: { id: true },
      });
      if (excludedEntry) throw new ConflictException('Ngày bắt đầu mới sẽ loại giao dịch đã ghi. Hãy chọn ngày sớm hơn.');
      const excludedSnapshot = await db.financeBalanceSnapshot.findFirst({
        where: { accountId, asOfDate: { lt: data.startDate } }, select: { month: true },
      });
      if (excludedSnapshot) {
        throw new ConflictException(`Ngày bắt đầu mới nằm sau ngày đo của tháng ${excludedSnapshot.month}. Hãy chọn ngày sớm hơn hoặc xóa số dư thực tế của tháng đó.`);
      }
      return trackingDto(await db.financeTracking.upsert({ where: { accountId }, create: { accountId, ...data }, update: data }));
    });
  }

  async listFunds(accountId: string) {
    await this.categories.ensureStandard(accountId);
    const categories = await this.categories.listStandard(accountId);
    return this.getFunds(accountId, categories);
  }

  async getFunds(accountId: string, categories: FinanceCategory[], db: Prisma.TransactionClient = this.prisma) {
    const rows = await db.financeFund.findMany({ where: { accountId } });
    const byCategory = new Map(rows.map(row => [row.categoryId, row]));
    return categories.filter(category => category.group === 'FUND').map(category => fundDto(category, byCategory.get(category.id)));
  }

  async saveFund(accountId: string, id: string, input: FinanceFundUpdate) {
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const category = (await this.categories.listStandard(accountId, db)).find(item => item.id === id.toLowerCase() && item.group === 'FUND');
      if (!category) throw new NotFoundException('Quỹ không khả dụng. Hãy tải lại danh mục.');
      const categoryId = category.id;
      const openingVnd = input.openingVnd === undefined ? undefined : BigInt(input.openingVnd);
      const targetVnd = typeof input.targetVnd === 'string' ? BigInt(input.targetVnd) : input.targetVnd;
      const row = await db.financeFund.upsert({
        where: { accountId_categoryId: { accountId, categoryId } },
        create: { accountId, categoryId, openingVnd, targetVnd }, update: { openingVnd, targetVnd },
      });
      return fundDto(category, row);
    });
  }

  readBudget(accountId: string, month: string) {
    return this.prisma.$transaction(db => this.getBudget(accountId, month, db), { isolationLevel: 'RepeatableRead' });
  }

  async getBudget(accountId: string, month: string, db: Prisma.TransactionClient): Promise<FinanceBudget | null> {
    const row = await db.financeMonthlyBudget.findUnique({
      where: { accountId_month: { accountId, month } }, include: { allocations: { orderBy: { categoryId: 'asc' } } },
    });
    return row && {
      month, plannedIncomeVnd: row.plannedIncomeVnd.toString(),
      allocations: row.allocations.map(({ categoryId, plannedVnd }) => ({ categoryId, plannedVnd: plannedVnd.toString() })),
    };
  }

  async saveBudget(accountId: string, month: string, input: FinanceBudgetInput) {
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const categories = new Map((await this.categories.listStandard(accountId, db)).map(category => [category.id, category.group]));
      const allocations = input.allocations.map(({ categoryId, plannedVnd }, index) => {
        const id = categoryId.toLowerCase();
        const categoryGroup = categories.get(id);
        if (categoryGroup !== 'EXPENSE' && categoryGroup !== 'FUND') {
          throw financeInputError('Chọn khoản chi hoặc quỹ của tài khoản.', `allocations.${index}.categoryId`);
        }
        return { accountId, month, categoryId: id, categoryGroup, plannedVnd: BigInt(plannedVnd) };
      });
      const plannedIncomeVnd = BigInt(input.plannedIncomeVnd);
      await db.financeMonthlyBudget.upsert({
        where: { accountId_month: { accountId, month } }, create: { accountId, month, plannedIncomeVnd }, update: { plannedIncomeVnd },
      });
      await db.financeBudgetAllocation.deleteMany({ where: { accountId, month } });
      if (allocations.length) await db.financeBudgetAllocation.createMany({ data: allocations });
      return this.getBudget(accountId, month, db);
    });
  }

  async getSnapshot(accountId: string, month: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await db.financeBalanceSnapshot.findUnique({ where: { accountId_month: { accountId, month } } });
    return row && snapshotDto(row);
  }

  async saveSnapshot(accountId: string, month: string, input: FinanceReconciliationInput) {
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      if (input.actualOutsideVnd === null) {
        await db.financeBalanceSnapshot.deleteMany({ where: { accountId, month } });
        return null;
      }
      const { asOfDate } = input;
      const [tracking, today] = await Promise.all([this.getTracking(accountId, db), this.preferences.getToday(accountId, new Date(), db)]);
      if (!tracking) throw financeInputError('Thiết lập ngày bắt đầu theo dõi trước khi đối chiếu.', 'asOfDate');
      if (asOfDate.slice(0, 7) !== month || asOfDate < tracking.startDate || asOfDate > today) {
        throw financeInputError('Ngày đo phải thuộc tháng đang xem và nằm từ ngày bắt đầu theo dõi đến hôm nay.', 'asOfDate');
      }
      const data = { asOfDate: new Date(asOfDate), actualOutsideVnd: BigInt(input.actualOutsideVnd) };
      const row = await db.financeBalanceSnapshot.upsert({
        where: { accountId_month: { accountId, month } }, create: { accountId, month, ...data }, update: data,
      });
      return snapshotDto(row);
    });
  }
}
