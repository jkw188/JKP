import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  ProductDto, QuarterProductCreate, QuarterProductProgress, QuarterProductProgressDto, QuarterProductUpdate,
  QuarterReportProduct,
} from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

export function quarterProductScope(accountId: string, projectId: string, productId: string) {
  return { id: productId, quarterProjectId: projectId, quarterProject: { accountId } };
}

export function quarterProductNotFound() {
  return new NotFoundException('Không tìm thấy sản phẩm trong dự án quý.');
}

@Injectable()
export class QuarterProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForPeriodReport(accountId: string, quarterPeriodId: string): Promise<QuarterReportProduct[]> {
    const products = await this.prisma.quarterProduct.findMany({
      where: { quarterProject: { accountId, quarterPeriodId } },
      orderBy: [{ field: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { actionLinks: { where: { action: { accountId, kind: 'ACTION' } } } } } },
    });
    return products.map(({ _count, ...product }) => ({ ...product, linkedActionCount: _count.actionLinks }));
  }

  async list(accountId: string, projectId: string, field?: string): Promise<ProductDto[]> {
    const project = await this.prisma.quarterProject.findUnique({
      where: { id: projectId, accountId },
      select: {
        products: {
          where: { field },
          orderBy: [{ field: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!project) throw new NotFoundException('Không tìm thấy dự án quý.');
    return project.products;
  }

  async create(accountId: string, projectId: string, input: QuarterProductCreate): Promise<ProductDto> {
    try {
      return await this.prisma.quarterProduct.create({
        data: { ...input, quarterProject: { connect: { id: projectId, accountId } } },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy dự án quý.');
      }
      throw error;
    }
  }

  async get(accountId: string, projectId: string, productId: string): Promise<ProductDto> {
    const product = await this.prisma.quarterProduct.findUnique({
      where: quarterProductScope(accountId, projectId, productId),
    });
    if (!product) throw quarterProductNotFound();
    return product;
  }

  async updateProgress(
    accountId: string, projectId: string, productId: string, input: QuarterProductProgress,
  ): Promise<QuarterProductProgressDto> {
    const { progress } = await this.update(accountId, projectId, productId, input);
    return { productId, progress };
  }

  async update(
    accountId: string, projectId: string, productId: string, input: QuarterProductUpdate | QuarterProductProgress,
  ): Promise<ProductDto> {
    try {
      return await this.prisma.quarterProduct.update({
        where: quarterProductScope(accountId, projectId, productId),
        data: input,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw quarterProductNotFound();
      }
      throw error;
    }
  }
}
