import { Injectable } from '@nestjs/common';
import type { FinanceTransactionType } from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

interface LedgerPeriod {
  from?: string;
  through: string;
  categoryId?: string;
}

interface CategoryTotal {
  categoryId: string;
  type: FinanceTransactionType;
  amountVnd: string;
}

@Injectable()
export class FinanceLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  // Use the same transaction as the budget, opening balances and reconciliation when building an overview.
  async getTotals(accountId: string, { from, through, categoryId }: LedgerPeriod, db: Prisma.TransactionClient = this.prisma) {
    const categoryTotals = await db.$queryRaw<CategoryTotal[]>`
      SELECT entry."categoryId", entry."type"::text, SUM(entry."amountVnd")::text AS "amountVnd"
      FROM "FinanceTransaction" AS entry
      LEFT JOIN "FinanceTracking" AS tracking ON tracking."accountId" = entry."accountId"
      WHERE entry."accountId" = CAST(${accountId} AS uuid)
        AND entry."deletedAt" IS NULL
        AND entry."transactionDate" <= CAST(${through} AS date)
        AND (tracking."startDate" IS NULL OR entry."transactionDate" >= tracking."startDate")
        ${from ? Prisma.sql`AND entry."transactionDate" >= CAST(${from} AS date)` : Prisma.empty}
        ${categoryId ? Prisma.sql`AND entry."categoryId" = CAST(${categoryId} AS uuid)` : Prisma.empty}
      GROUP BY entry."categoryId", entry."type"
      ORDER BY entry."categoryId", entry."type"
    `;
    const amounts: Record<FinanceTransactionType, bigint> = {
      INCOME: 0n, EXPENSE: 0n, FUND_DEPOSIT: 0n, FUND_WITHDRAWAL: 0n,
    };
    const fundChanges = new Map<string, bigint>();
    for (const { categoryId, type, amountVnd } of categoryTotals) {
      const amount = BigInt(amountVnd);
      amounts[type] += amount;
      if (type === 'FUND_DEPOSIT' || type === 'FUND_WITHDRAWAL') {
        const change = type === 'FUND_DEPOSIT' ? amount : -amount;
        fundChanges.set(categoryId, (fundChanges.get(categoryId) ?? 0n) + change);
      }
    }
    const { INCOME, EXPENSE, FUND_DEPOSIT, FUND_WITHDRAWAL } = amounts;
    return {
      incomeVnd: INCOME.toString(),
      expenseVnd: EXPENSE.toString(),
      fundDepositVnd: FUND_DEPOSIT.toString(),
      fundWithdrawalVnd: FUND_WITHDRAWAL.toString(),
      outsideChangeVnd: (INCOME - EXPENSE - FUND_DEPOSIT + FUND_WITHDRAWAL).toString(),
      fundChanges: Array.from(fundChanges, ([categoryId, amount]) => ({ categoryId, changeVnd: amount.toString() })),
      categoryTotals,
    };
  }
}
