import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import {
  financeCategoryGroupByType,
  type FinanceCategory,
  type FinanceExpenseCategory,
  type FinanceExpenseCategoryCreate,
  type FinanceExpenseCategoryUpdate,
  type FinanceTransactionType,
} from '@jkp/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { lockFinanceAccount } from './finance-write-lock';

const standardCategories = [
  { code: 'income', label: 'Thu nhập', group: 'INCOME' },
] as const;
const standardCodes = standardCategories.map(({ code }) => code);
const categorySelection = { id: true, code: true, label: true, group: true, archivedAt: true } as const;
const categoryOrder: Prisma.FinanceCategoryOrderByWithRelationInput[] = [{ position: 'asc' }, { id: 'asc' }];

@Injectable()
export class FinanceCategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureStandard(accountId: string) {
    const where = { accountId, code: { in: standardCodes } };
    if (await this.prisma.financeCategory.count({ where }) < standardCategories.length) {
      await this.prisma.financeCategory.createMany({
        data: standardCategories.map((category, position) => ({ ...category, accountId, position })),
        skipDuplicates: true,
      });
    }
  }

  async list(accountId: string, type?: FinanceTransactionType): Promise<FinanceCategory[]> {
    await this.ensureStandard(accountId);
    return this.listForLedger(accountId, this.prisma, type);
  }

  async listForLedger(accountId: string, db: Prisma.TransactionClient, type?: FinanceTransactionType): Promise<FinanceCategory[]> {
    const rows = await db.financeCategory.findMany({
      where: {
        accountId,
        group: type && financeCategoryGroupByType[type],
        OR: [{ code: { in: standardCodes } }, { group: 'EXPENSE' }, { fund: { isNot: null } }],
      },
      select: { ...categorySelection, fund: { select: { archivedAt: true } } },
      orderBy: categoryOrder,
    });
    return rows.map(({ archivedAt, fund, ...category }) =>
      archivedAt || fund?.archivedAt ? { ...category, archived: true } : category,
    );
  }

  async listExpenseCategories(accountId: string, db: Prisma.TransactionClient = this.prisma): Promise<FinanceExpenseCategory[]> {
    return db.financeCategory.findMany({
      where: { accountId, group: 'EXPENSE', archivedAt: null },
      select: { id: true, label: true },
      orderBy: categoryOrder,
    });
  }

  async createExpenseCategory(accountId: string, input: FinanceExpenseCategoryCreate): Promise<FinanceExpenseCategory> {
    await this.ensureStandard(accountId);
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const { _max } = await db.financeCategory.aggregate({ where: { accountId }, _max: { position: true } });
      return db.financeCategory.create({
        data: {
          accountId,
          code: randomUUID(),
          label: input.label,
          group: 'EXPENSE',
          position: (_max.position ?? -1) + 1,
        },
        select: { id: true, label: true },
      });
    });
  }

  async updateExpenseCategory(
    accountId: string,
    id: string,
    input: FinanceExpenseCategoryUpdate,
  ): Promise<FinanceExpenseCategory> {
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const existing = await db.financeCategory.findFirst({
        where: { id, accountId, group: 'EXPENSE', archivedAt: null },
        select: { id: true },
      });
      if (!existing) throw new NotFoundException('Khoản chi không khả dụng. Hãy tải lại danh mục.');
      return db.financeCategory.update({
        where: { id, accountId },
        data: { label: input.label },
        select: { id: true, label: true },
      });
    });
  }

  async removeExpenseCategory(accountId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      const existing = await db.financeCategory.findFirst({
        where: { id, accountId, group: 'EXPENSE' },
        select: { id: true, archivedAt: true },
      });
      if (!existing) throw new NotFoundException('Khoản chi không khả dụng. Hãy tải lại danh mục.');
      if (existing.archivedAt) return;
      const [usedInTx, usedInBudget] = await Promise.all([
        db.financeTransaction.findFirst({ where: { accountId, categoryId: id }, select: { id: true } }),
        db.financeBudgetAllocation.findFirst({ where: { accountId, categoryId: id }, select: { month: true } }),
      ]);
      if (usedInTx || usedInBudget) {
        await db.financeCategory.update({ where: { id, accountId }, data: { archivedAt: new Date() } });
      } else {
        await db.financeCategory.delete({ where: { id, accountId } });
      }
    });
  }

  async requireCategory(accountId: string, id: string, db: Prisma.TransactionClient = this.prisma) {
    const category = await db.financeCategory.findUnique({
      where: { id, accountId },
      select: { group: true, archivedAt: true, fund: { select: { archivedAt: true } } },
    });
    if (!category || (category.group === 'FUND' && !category.fund)) {
      throw new NotFoundException('Khoản mục không khả dụng. Hãy tải lại danh mục.');
    }
    return category;
  }
}
