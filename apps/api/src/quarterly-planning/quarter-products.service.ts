import { Injectable, NotFoundException } from '@nestjs/common';
import type { ProductDto, QuarterProductCreate, QuarterProductUpdate } from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class QuarterProductsService {
  constructor(private readonly prisma: PrismaService) {}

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

  async update(
    accountId: string, projectId: string, productId: string, input: QuarterProductUpdate,
  ): Promise<ProductDto> {
    try {
      return await this.prisma.quarterProduct.update({
        where: { id: productId, quarterProjectId: projectId, quarterProject: { accountId } },
        data: input,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy sản phẩm trong dự án quý.');
      }
      throw error;
    }
  }
}
