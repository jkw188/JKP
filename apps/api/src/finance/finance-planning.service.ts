import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  FinanceBudget, FinanceBudgetInput, FinanceBudgetList, FinanceBudgetListQuery, FinanceBudgetRow,
  FinanceFund, FinanceFundCreate, FinanceFundUpdate,
  FinanceReconciliation, FinanceReconciliationInput, FinanceTracking as FinanceTrackingDto,
} from '@jkp/contracts';
import type { FinanceBalanceSnapshot, FinanceFund as FundRow, FinanceTracking, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';
import { FinanceCategoriesService } from './finance-categories.service';
import { financeInputError } from './finance-input';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinanceTransactionsService } from './finance-transactions.service';
import { lockFinanceAccount } from './finance-write-lock';

function trackingDto(row: FinanceTracking): FinanceTrackingDto {
  return { startDate: row.startDate.toISOString().slice(0, 10), outsideOpeningVnd: row.outsideOpeningVnd.toString() };
}

function fundDto(label: string, row: FundRow): FinanceFund {
  return { categoryId: row.categoryId, label, openingVnd: row.openingVnd.toString(), targetVnd: row.targetVnd?.toString() ?? null };
}

function fundAmounts({ openingVnd, targetVnd }: FinanceFundUpdate) {
  return {
    openingVnd: openingVnd === undefined ? undefined : BigInt(openingVnd),
    targetVnd: typeof targetVnd === 'string' ? BigInt(targetVnd) : targetVnd,
  };
}

function snapshotDto(row: FinanceBalanceSnapshot): FinanceReconciliation {
  return { month: row.month, asOfDate: row.asOfDate.toISOString().slice(0, 10), actualOutsideVnd: row.actualOutsideVnd.toString() };
}

function monthIndex(month: string) {
  const [year, m] = month.split('-').map(Number);
  return year * 12 + (m - 1);
}

function monthFromIndex(index: number) {
  const year = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

@Injectable()
export class FinancePlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
    private readonly categories: FinanceCategoriesService,
    private readonly ledger: FinanceLedgerService,
    private readonly transactions: FinanceTransactionsService,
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
    return (await this.getFunds(accountId, this.prisma, true)).map(row => fundDto(row.category.label, row));
  }

  getFunds(accountId: string, db: Prisma.TransactionClient, activeOnly = false) {
    return db.financeFund.findMany({
      where: { accountId, archivedAt: activeOnly ? null : undefined },
      include: { category: { select: { label: true } } },
      orderBy: [{ category: { position: 'asc' } }, { categoryId: 'asc' }],
    });
  }

  async createFund(accountId: string, input: FinanceFundCreate) {
    await this.categories.ensureStandard(accountId);
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const { _max } = await db.financeCategory.aggregate({ where: { accountId }, _max: { position: true } });
      const category = await db.financeCategory.create({
        data: { accountId, code: randomUUID(), label: input.label, group: 'FUND', position: (_max.position ?? -1) + 1 },
      });
      const row = await db.financeFund.create({ data: { accountId, categoryId: category.id, ...fundAmounts(input) } });
      return fundDto(category.label, row);
    });
  }

  async saveFund(accountId: string, categoryId: string, input: FinanceFundUpdate) {
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const where = { accountId_categoryId: { accountId, categoryId } };
      const current = await db.financeFund.findUnique({
        where: { ...where, archivedAt: null }, include: { category: { select: { label: true } } },
      });
      if (!current) throw new NotFoundException('Quỹ không khả dụng. Hãy tải lại danh mục.');
      const category = input.label === undefined ? current.category : await db.financeCategory.update({
        where: { id: categoryId, accountId }, data: { label: input.label },
      });
      const row = await db.financeFund.update({ where, data: fundAmounts(input) });
      return fundDto(category.label, row);
    });
  }

  async removeFund(accountId: string, categoryId: string) {
    await this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const where = { accountId_categoryId: { accountId, categoryId } };
      const fund = await db.financeFund.findUnique({ where, include: { category: { select: { label: true } } } });
      if (!fund) throw new NotFoundException('Quỹ không khả dụng. Hãy tải lại danh mục.');
      if (fund.archivedAt) return;
      const now = new Date();
      const today = await this.preferences.getToday(accountId, now, db);
      const futureEntry = await db.financeTransaction.findFirst({
        where: { accountId, categoryId, deletedAt: null, transactionDate: { gt: new Date(today) } }, select: { id: true },
      });
      if (futureEntry) throw new ConflictException('Quỹ có giao dịch sau ngày hôm nay. Hãy kiểm tra lại ngày giao dịch.');
      const { fundChanges } = await this.ledger.getTotals(accountId, { through: today, categoryId }, db);
      const balance = fund.openingVnd + BigInt(fundChanges[0]?.changeVnd ?? 0);
      if (balance !== 0n) await this.transactions.recordFundClosure(accountId, categoryId, fund.category.label, today, balance, db);
      await db.financeFund.update({ where, data: { archivedAt: now } });
    });
  }

  async listBudgets(accountId: string, query: FinanceBudgetListQuery): Promise<FinanceBudgetList> {
    await this.categories.ensureStandard(accountId);
    const requestedPage = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 12);
    return this.prisma.$transaction(async db => {
      const [today, tracking, categories, budgetRows, earliestTx] = await Promise.all([
        this.preferences.getToday(accountId, new Date(), db),
        this.getTracking(accountId, db),
        this.categories.listForLedger(accountId, db),
        db.financeMonthlyBudget.findMany({
          where: { accountId },
          select: { month: true },
          orderBy: { month: 'desc' },
        }),
        db.financeTransaction.findFirst({
          where: { accountId, deletedAt: null },
          select: { transactionDate: true },
          orderBy: { transactionDate: 'asc' },
        }),
      ]);

      const currentMonth = today.slice(0, 7);
      const monthSet = new Set<string>([currentMonth]);
      for (const row of budgetRows) monthSet.add(row.month);

      const rangeCandidates: string[] = [currentMonth];
      if (tracking) rangeCandidates.push(tracking.startDate.slice(0, 7));
      if (earliestTx) rangeCandidates.push(earliestTx.transactionDate.toISOString().slice(0, 7));
      if (budgetRows.length) {
        rangeCandidates.push(budgetRows[budgetRows.length - 1].month);
        rangeCandidates.push(budgetRows[0].month);
      }

      const indices = rangeCandidates.map(monthIndex);
      const minIdx = Math.min(...indices);
      const maxIdx = Math.max(...indices);
      if (maxIdx - minIdx <= 600) {
        for (let idx = minIdx; idx <= maxIdx; idx++) {
          monthSet.add(monthFromIndex(idx));
        }
      }

      const allMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
      const total = allMonths.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const page = Math.min(Math.max(1, requestedPage), totalPages);
      const offset = (page - 1) * pageSize;
      const pageMonths = allMonths.slice(offset, offset + pageSize);

      const budgets = pageMonths.length
        ? await db.financeMonthlyBudget.findMany({
            where: { accountId, month: { in: pageMonths } },
            include: { allocations: { orderBy: { categoryId: 'asc' } } },
          })
        : [];
      const budgetByMonth = new Map(budgets.map(row => [row.month, row]));

      const items: FinanceBudgetRow[] = pageMonths.map(month => {
        const row = budgetByMonth.get(month);
        if (!row) {
          return {
            month,
            plannedIncomeVnd: null,
            allocations: [],
            totalAllocatedVnd: null,
            unallocatedVnd: null,
          };
        }
        const totalAllocated = row.allocations.reduce((sum, item) => sum + item.plannedVnd, 0n);
        return {
          month,
          plannedIncomeVnd: row.plannedIncomeVnd.toString(),
          allocations: row.allocations.map(({ categoryId, plannedVnd }) => ({
            categoryId,
            plannedVnd: plannedVnd.toString(),
          })),
          totalAllocatedVnd: totalAllocated.toString(),
          unallocatedVnd: (row.plannedIncomeVnd - totalAllocated).toString(),
        };
      });

      const active = categories.filter(c => !c.archived);
      const expenseCategories = active
        .filter(c => c.group === 'EXPENSE')
        .map(c => ({ categoryId: c.id, label: c.label, group: 'EXPENSE' as const }));
      const funds = active
        .filter(c => c.group === 'FUND')
        .map(c => ({ categoryId: c.id, label: c.label, group: 'FUND' as const }));

      return { items, page, pageSize, total, totalPages, expenseCategories, funds };
    }, { isolationLevel: 'RepeatableRead' });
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
      const categories = new Map((await this.categories.listForLedger(accountId, db)).filter(category => !category.archived)
        .map(category => [category.id, category.group]));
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
      await db.financeBudgetAllocation.deleteMany({ where: { accountId, month, categoryId: { in: Array.from(categories.keys()) } } });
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
