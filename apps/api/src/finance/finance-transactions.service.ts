import { createHash } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  financeCategoryGroupByType, type FinanceTransactionCreate, type FinanceTransactionDto,
  type FinanceTransactionList, type FinanceTransactionQuery, type FinanceTransactionType, type FinanceTransactionUpdate,
} from '@jkp/contracts';
import { Prisma, type FinanceTransaction } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';
import { FinanceCategoriesService } from './finance-categories.service';
import { financeInputError } from './finance-input';
import { lockFinanceAccount } from './finance-write-lock';

const pageSize = 30;
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

function toDto(row: FinanceTransaction): FinanceTransactionDto {
  const { id, transactionDate, type, categoryId, amountVnd, description, note, deletedAt } = row;
  return {
    id, transactionDate: dateOnly(transactionDate), type, categoryId, amountVnd: amountVnd.toString(),
    description, note, deletedAt: deletedAt?.toISOString(),
  };
}

function transactionNotFound() {
  return new NotFoundException('Không tìm thấy giao dịch.');
}

@Injectable()
export class FinanceTransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
    private readonly categories: FinanceCategoriesService,
  ) {}

  async list(accountId: string, input: FinanceTransactionQuery): Promise<FinanceTransactionList> {
    const { type, categoryId, cursor } = input;
    if (categoryId) await this.categoryGroup(accountId, categoryId, type);
    const month = input.month ?? (await this.preferences.getToday(accountId)).slice(0, 7);
    const start = new Date(`${month}-01`);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    const where: Prisma.FinanceTransactionWhereInput = {
      accountId, deletedAt: null, type, categoryId, transactionDate: { gte: start, lt: end },
    };
    if (cursor) {
      const [date, id] = cursor.split('~');
      if (date.slice(0, 7) !== month) throw financeInputError('Mốc phân trang phải thuộc tháng đang xem.', 'cursor');
      const transactionDate = new Date(date);
      where.OR = [{ transactionDate: { lt: transactionDate } }, { transactionDate, id: { lt: id } }];
    }
    const rows = await this.prisma.financeTransaction.findMany({
      where, orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }], take: pageSize + 1,
    });
    const last = rows[pageSize - 1];
    return {
      items: rows.slice(0, pageSize).map(toDto),
      nextCursor: rows.length > pageSize ? `${dateOnly(last.transactionDate)}~${last.id}` : undefined,
    };
  }

  async create(accountId: string, input: FinanceTransactionCreate) {
    const { transactionDate, type, categoryId, clientRequestId, amountVnd } = input;
    const description = input.description || null;
    const note = input.note || null;
    const requestHash = createHash('sha256')
      .update(JSON.stringify([transactionDate, type, categoryId, amountVnd, description, note])).digest('hex');
    const replay = await this.replay(accountId, clientRequestId, requestHash);
    if (replay) return replay;

    try {
      return await this.prisma.$transaction(async db => {
        await lockFinanceAccount(db, accountId);
        const existing = await this.replay(accountId, clientRequestId, requestHash, db);
        if (existing) return existing;
        await this.validateDate(accountId, transactionDate, db);
        const categoryGroup = await this.categoryGroup(accountId, categoryId, type, db);
        const row = await db.financeTransaction.create({
          data: {
            accountId, transactionDate: new Date(transactionDate), type, categoryId, categoryGroup,
            amountVnd: BigInt(amountVnd), description, note, clientRequestId, requestHash,
          },
        });
        return { transaction: toDto(row), created: true };
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
      if (error.code === 'P2003') throw new NotFoundException('Khoản mục không khả dụng. Hãy tải lại danh mục.');
      if (error.code !== 'P2002') throw error;
      const existing = await this.replay(accountId, clientRequestId, requestHash);
      if (!existing) throw error;
      return existing;
    }
  }

  async update(accountId: string, id: string, input: FinanceTransactionUpdate) {
    return this.prisma.$transaction(async db => {
      await lockFinanceAccount(db, accountId);
      // Merge against the latest row so concurrent partial edits cannot save a mismatched pair.
      const [current] = await db.$queryRaw<Pick<FinanceTransaction, 'type' | 'categoryId' | 'transactionDate'>[]>`
        SELECT "type", "categoryId", "transactionDate" FROM "FinanceTransaction"
        WHERE "accountId" = CAST(${accountId} AS uuid) AND "id" = CAST(${id} AS uuid) AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      if (!current) throw transactionNotFound();
      const type = input.type ?? current.type;
      const categoryId = input.categoryId ?? current.categoryId;
      await this.validateDate(accountId, input.transactionDate ?? dateOnly(current.transactionDate), db);
      const categoryGroup = await this.categoryGroup(accountId, categoryId, type, db);
      const row = await db.financeTransaction.update({
        where: { id, accountId },
        data: {
          type, categoryId, categoryGroup,
          transactionDate: input.transactionDate === undefined ? undefined : new Date(input.transactionDate),
          amountVnd: input.amountVnd === undefined ? undefined : BigInt(input.amountVnd),
          description: input.description === '' ? null : input.description,
          note: input.note === '' ? null : input.note,
        },
      });
      return toDto(row);
    });
  }

  async remove(accountId: string, id: string) {
    const { count } = await this.prisma.financeTransaction.updateMany({
      where: { id, accountId, deletedAt: null }, data: { deletedAt: new Date() },
    });
    if (!count) throw transactionNotFound();
  }

  private async validateDate(accountId: string, date: string, db: Prisma.TransactionClient) {
    const [today, tracking] = await Promise.all([
      this.preferences.getToday(accountId, new Date(), db),
      db.financeTracking.findUnique({ where: { accountId }, select: { startDate: true } }),
    ]);
    if (date > today) throw financeInputError('Ngày giao dịch phải từ hôm nay trở về trước.', 'transactionDate');
    if (tracking && date < dateOnly(tracking.startDate)) {
      throw financeInputError('Ngày giao dịch phải từ ngày bắt đầu theo dõi trở đi.', 'transactionDate');
    }
  }

  private async categoryGroup(accountId: string, id: string, type?: FinanceTransactionType, db?: Prisma.TransactionClient) {
    const { group } = await this.categories.requireCategory(accountId, id, db);
    if (type && group !== financeCategoryGroupByType[type]) {
      throw financeInputError('Khoản mục không phù hợp với loại giao dịch.', 'categoryId');
    }
    return group;
  }

  private async replay(accountId: string, clientRequestId: string, requestHash: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await db.financeTransaction.findUnique({
      where: { accountId_clientRequestId: { accountId, clientRequestId } },
    });
    if (!row) return null;
    if (row.requestHash !== requestHash) {
      throw new ConflictException('Mã lần gửi đã dùng với nội dung khác. Hãy tải lại sổ để kiểm tra giao dịch đã lưu.');
    }
    return { transaction: toDto(row), created: false };
  }
}
