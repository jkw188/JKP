import { Injectable } from '@nestjs/common';
import type { FinanceBudget, FinanceCategory, FinanceOverview } from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';
import { FinanceCategoriesService } from './finance-categories.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinancePlanningService } from './finance-planning.service';

type LedgerTotals = Awaited<ReturnType<FinanceLedgerService['getTotals']>>;

function summarizeBudget(categories: FinanceCategory[], plan: FinanceBudget | null, totals: LedgerTotals) {
  const allocations = new Map(plan?.allocations.map(item => [item.categoryId, BigInt(item.plannedVnd)]));
  const expenses = new Map(totals.categoryTotals.filter(item => item.type === 'EXPENSE').map(item => [item.categoryId, item.amountVnd]));
  const fundChanges = new Map(totals.fundChanges.map(item => [item.categoryId, item.changeVnd]));
  const income = BigInt(plan?.plannedIncomeVnd ?? 0);
  const items: FinanceOverview['budgetItems'] = [];
  let totalAllocated = 0n;
  let remaining = 0n;
  for (const { id, label, group, archived } of categories) {
    if (group === 'INCOME') continue;
    const hasActivity = group === 'EXPENSE' ? expenses.has(id) : fundChanges.has(id);
    if (archived && !hasActivity && !allocations.get(id)) continue;
    const actual = BigInt((group === 'EXPENSE' ? expenses : fundChanges).get(id) ?? 0);
    const planned = allocations.get(id) ?? 0n;
    const difference = planned - actual;
    let status: FinanceOverview['budgetItems'][number]['status'] = null;
    if (plan && difference < 0n) status = group === 'EXPENSE' ? 'OVER_BUDGET' : 'OVER_CONTRIBUTION';
    if (plan && group === 'EXPENSE' && actual > 0n && difference === 0n) status = 'USED_UP';
    totalAllocated += planned;
    remaining += difference;
    items.push({
      categoryId: id, label, group, status, actualVnd: actual.toString(), plannedVnd: plan ? planned.toString() : null,
      remainingVnd: plan ? difference.toString() : null, incomeRatio: income > 0n ? Number(planned) / Number(income) : null,
    });
  }
  const budget = plan && {
    ...plan, totalAllocatedVnd: totalAllocated.toString(), unallocatedVnd: (income - totalAllocated).toString(), remainingVnd: remaining.toString(),
  };
  return { budget, budgetItems: items };
}

@Injectable()
export class FinanceOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
    private readonly categories: FinanceCategoriesService,
    private readonly planning: FinancePlanningService,
    private readonly ledger: FinanceLedgerService,
  ) {}

  async get(accountId: string, requestedMonth?: string): Promise<FinanceOverview> {
    await this.categories.ensureStandard(accountId);
    return this.prisma.$transaction(async db => {
      const month = requestedMonth ?? (await this.preferences.getToday(accountId, new Date(), db)).slice(0, 7);
      const from = `${month}-01`;
      const lastDay = new Date(from);
      lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
      const periodEnd = lastDay.toISOString().slice(0, 10);
      const [tracking, categories, plan, snapshot, monthly] = await Promise.all([
        this.planning.getTracking(accountId, db), this.categories.listForLedger(accountId, db),
        this.planning.getBudget(accountId, month, db), this.planning.getSnapshot(accountId, month, db),
        this.ledger.getTotals(accountId, { from, through: periodEnd }, db),
      ]);
      const [fundSettings, cumulative, measured] = await Promise.all([
        this.planning.getFunds(accountId, db),
        tracking && tracking.startDate <= periodEnd ? this.ledger.getTotals(accountId, { through: periodEnd }, db) : null,
        snapshot && snapshot.asOfDate !== periodEnd ? this.ledger.getTotals(accountId, { through: snapshot.asOfDate }, db) : null,
      ]);
      const { incomeVnd, expenseVnd, fundDepositVnd, fundWithdrawalVnd } = monthly;
      const actuals = { incomeVnd, expenseVnd, fundDepositVnd, fundWithdrawalVnd, fundNetVnd: (BigInt(fundDepositVnd) - BigInt(fundWithdrawalVnd)).toString() };
      const fundChanges = new Map(cumulative?.fundChanges.map(item => [item.categoryId, BigInt(item.changeVnd)]));
      let fundsTotal = 0n;
      const funds: FinanceOverview['funds'] = [];
      for (const fund of fundSettings) {
        const { categoryId, openingVnd, targetVnd, archivedAt } = fund;
        const settings = { categoryId, label: fund.category.label, openingVnd: openingVnd.toString(), targetVnd: targetVnd?.toString() ?? null };
        const balance = openingVnd + (fundChanges.get(categoryId) ?? 0n);
        const target = targetVnd ?? 0n;
        const shortfall = target - balance;
        fundsTotal += balance;
        if (archivedAt) continue;
        funds.push(cumulative ? {
          ...settings, balanceVnd: balance.toString(), targetRemainingVnd: targetVnd === null ? null : (shortfall > 0n ? shortfall : 0n).toString(),
          progressRatio: target > 0n ? Number(balance) / Number(target) : null,
        } : { ...settings, balanceVnd: null, targetRemainingVnd: null, progressRatio: null });
      }
      const opening = BigInt(tracking?.outsideOpeningVnd ?? 0);
      const outside = opening + BigInt(cumulative?.outsideChangeVnd ?? 0);
      const balances = cumulative && { outsideVnd: outside.toString(), fundsVnd: fundsTotal.toString(), totalAssetsVnd: (outside + fundsTotal).toString() };
      let reconciliation: FinanceOverview['reconciliation'] = null;
      if (tracking && snapshot && cumulative) {
        const calculated = measured ? opening + BigInt(measured.outsideChangeVnd) : outside;
        reconciliation = { ...snapshot, calculatedOutsideVnd: calculated.toString(), differenceVnd: (BigInt(snapshot.actualOutsideVnd) - calculated).toString() };
      }
      return { month, periodEnd, tracking, actuals, ...summarizeBudget(categories, plan, monthly), funds, balances, reconciliation };
    }, { isolationLevel: 'RepeatableRead' });
  }
}
