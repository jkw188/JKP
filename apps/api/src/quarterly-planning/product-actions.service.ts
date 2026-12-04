import { Injectable, NotFoundException } from '@nestjs/common';
import type { ProductActionsDto, ProductActionsInput } from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PlanTrackingService } from '../action-management/plan-tracking.service';
import { PrismaService } from '../database/prisma.service';
import { quarterProductNotFound, quarterProductScope } from './quarter-products.service';

async function requireProduct(db: Prisma.TransactionClient, accountId: string, projectId: string, productId: string) {
  const product = await db.quarterProduct.findUnique({
    where: quarterProductScope(accountId, projectId, productId),
    select: { quarterProject: { select: { quarterPeriodId: true } } },
  });
  if (!product) throw quarterProductNotFound();
  return product.quarterProject.quarterPeriodId;
}

@Injectable()
export class ProductActionsService {
  constructor(private readonly prisma: PrismaService, private readonly tracking: PlanTrackingService) {}

  async list(accountId: string, projectId: string, productId: string): Promise<ProductActionsDto> {
    const quarterPeriodId = await requireProduct(this.prisma, accountId, projectId, productId);
    return this.readLinks(this.prisma, accountId, productId, quarterPeriodId);
  }

  async add(accountId: string, projectId: string, productId: string, input: ProductActionsInput): Promise<ProductActionsDto> {
    // Acquire unique keys in the same order when requests overlap.
    const actionIds = [...new Set(input.actionIds)].sort();
    try {
      return await this.prisma.$transaction(async db => {
        const quarterPeriodId = await requireProduct(db, accountId, projectId, productId);
        const eligible = await this.tracking.getQuarterlyActions(accountId, actionIds, quarterPeriodId, db);
        if (eligible.length !== actionIds.length) throw new NotFoundException('Không tìm thấy một hoặc nhiều Action.');

        await db.quarterProductAction.createMany({
          data: actionIds.map(actionId => ({ quarterProductId: productId, actionId })),
          skipDuplicates: true,
        });
        return this.readLinks(db, accountId, productId, quarterPeriodId);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new NotFoundException('Không tìm thấy sản phẩm hoặc Action cần liên kết.');
      }
      throw error;
    }
  }

  async remove(accountId: string, projectId: string, productId: string, actionId: string): Promise<void> {
    await this.prisma.$transaction(async db => {
      await requireProduct(db, accountId, projectId, productId);
      await db.quarterProductAction.deleteMany({ where: { quarterProductId: productId, actionId } });
    });
  }

  private async readLinks(
    db: Prisma.TransactionClient, accountId: string, productId: string, quarterPeriodId: string,
  ): Promise<ProductActionsDto> {
    const links = await db.quarterProductAction.findMany({
      where: { quarterProductId: productId },
      select: { actionId: true },
    });
    const items = await this.tracking.getQuarterlyActions(accountId, links.map(link => link.actionId), quarterPeriodId, db);
    return { quarterPeriodId, items };
  }
}
