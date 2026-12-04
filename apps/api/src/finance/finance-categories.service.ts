import { Injectable, NotFoundException } from '@nestjs/common';
import { financeCategoryGroupByType, type FinanceCategory, type FinanceTransactionType } from '@jkp/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

const standardCategories = [
  { code: 'income', label: 'Thu nhập', group: 'INCOME' },
  { code: 'mandatory', label: 'Chi phí bắt buộc', group: 'EXPENSE' },
  { code: 'food', label: 'Ăn uống', group: 'EXPENSE' },
  { code: 'household', label: 'Đồ dùng sinh hoạt', group: 'EXPENSE' },
  { code: 'education-career', label: 'Học tập, nghề nghiệp', group: 'EXPENSE' },
  { code: 'health-equipment', label: 'Sức khỏe, thiết bị', group: 'EXPENSE' },
  { code: 'entertainment-gifts', label: 'Giải trí, quà tặng', group: 'EXPENSE' },
  { code: 'emergency', label: 'Dự phòng khẩn cấp', group: 'FUND' },
  { code: 'house', label: 'Mua nhà', group: 'FUND' },
  { code: 'tuition', label: 'Học phí Đại học', group: 'FUND' },
  { code: 'bike', label: 'Bike', group: 'FUND' },
  { code: 'car', label: 'Car', group: 'FUND' },
] as const;
const standardCodes = standardCategories.map(({ code }) => code);
const categorySelection = { id: true, code: true, label: true, group: true } as const;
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
    return this.prisma.financeCategory.findMany({
      where: { accountId, group: type && financeCategoryGroupByType[type] },
      select: categorySelection,
      orderBy: categoryOrder,
    });
  }

  listStandard(accountId: string, db: Prisma.TransactionClient = this.prisma): Promise<FinanceCategory[]> {
    return db.financeCategory.findMany({
      where: { accountId, code: { in: standardCodes } },
      select: categorySelection,
      orderBy: categoryOrder,
    });
  }

  async requireCategory(accountId: string, id: string, db: Prisma.TransactionClient = this.prisma) {
    const category = await db.financeCategory.findUnique({ where: { id, accountId }, select: { group: true } });
    if (!category) throw new NotFoundException('Khoản mục không khả dụng. Hãy tải lại danh mục.');
    return category;
  }
}
