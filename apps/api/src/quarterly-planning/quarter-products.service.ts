import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ProductDto, QuarterProductCreate, QuarterProductLinkProject, QuarterProductProgress,
  QuarterProductProgressDto, QuarterProductUpdate, QuarterReportProduct,
} from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

export function quarterProductScope(accountId: string, projectId: string, productId: string) {
  return { id: productId, quarterProjectId: projectId, quarterProject: { accountId } };
}

export function quarterProductNotFound() {
  return new NotFoundException('Không tìm thấy sản phẩm trong dự án quý.');
}

const productSelect = {
  id: true,
  quarterProjectId: true,
  field: true,
  name: true,
  progress: true,
  linkedProjectId: true,
  learningSubjectId: true,
  linkedProject: { select: { name: true } },
} as const;

function serializeProduct(row: {
  id: string;
  quarterProjectId: string;
  field: string;
  name: string;
  progress: string | null;
  linkedProjectId: string | null;
  learningSubjectId: string | null;
  linkedProject: { name: string } | null;
}): ProductDto {
  return {
    id: row.id,
    quarterProjectId: row.quarterProjectId,
    field: row.field,
    name: row.linkedProject?.name ?? row.name,
    progress: row.progress,
    linkedProjectId: row.linkedProjectId,
    ...(row.learningSubjectId && { learningSubjectId: row.learningSubjectId }),
  };
}

@Injectable()
export class QuarterProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForPeriodReport(accountId: string, quarterPeriodId: string): Promise<QuarterReportProduct[]> {
    const products = await this.prisma.quarterProduct.findMany({
      where: { quarterProject: { accountId, quarterPeriodId } },
      orderBy: [{ field: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: {
        ...productSelect,
        _count: { select: { actionLinks: { where: { action: { accountId, kind: 'ACTION' } } } } },
      },
    });
    return products.map(({ _count, ...product }) => ({
      ...serializeProduct(product),
      linkedActionCount: _count.actionLinks,
    }));
  }

  async list(accountId: string, projectId: string, field?: string): Promise<ProductDto[]> {
    const project = await this.prisma.quarterProject.findUnique({
      where: { id: projectId, accountId },
      select: {
        products: {
          where: { field },
          orderBy: [{ field: 'asc' }, { name: 'asc' }, { id: 'asc' }],
          select: productSelect,
        },
      },
    });
    if (!project) throw new NotFoundException('Không tìm thấy dự án quý.');
    return project.products.map(serializeProduct);
  }

  async create(accountId: string, projectId: string, input: QuarterProductCreate): Promise<ProductDto> {
    try {
      const created = await this.prisma.quarterProduct.create({
        data: { ...input, quarterProject: { connect: { id: projectId, accountId } } },
        select: productSelect,
      });
      return serializeProduct(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy dự án quý.');
      }
      throw error;
    }
  }

  async linkProject(
    accountId: string,
    quarterProjectId: string,
    input: QuarterProductLinkProject,
  ): Promise<ProductDto> {
    const [quarterProject, project] = await Promise.all([
      this.prisma.quarterProject.findUnique({ where: { id: quarterProjectId, accountId }, select: { id: true } }),
      this.prisma.project.findUnique({ where: { id: input.linkedProjectId, accountId }, select: { id: true, name: true } }),
    ]);
    if (!quarterProject) throw new NotFoundException('Không tìm thấy dự án quý.');
    if (!project) throw new NotFoundException('Không tìm thấy dự án để liên kết.');
    try {
      const created = await this.prisma.quarterProduct.create({
        data: {
          quarterProjectId: quarterProject.id,
          field: input.field,
          name: project.name,
          linkedProjectId: project.id,
        },
        select: productSelect,
      });
      return serializeProduct(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Dự án này đã được liên kết trong dự án quý.');
      }
      throw error;
    }
  }

  async get(accountId: string, projectId: string, productId: string): Promise<ProductDto> {
    const product = await this.prisma.quarterProduct.findUnique({
      where: quarterProductScope(accountId, projectId, productId),
      select: productSelect,
    });
    if (!product) throw quarterProductNotFound();
    return serializeProduct(product);
  }

  async updateProgress(
    accountId: string, projectId: string, productId: string, input: QuarterProductProgress,
  ): Promise<QuarterProductProgressDto> {
    const { progress } = await this.update(accountId, projectId, productId, input, true);
    return { productId, progress };
  }

  async update(
    accountId: string,
    projectId: string,
    productId: string,
    input: QuarterProductUpdate | QuarterProductProgress,
    allowLinked = false,
  ): Promise<ProductDto> {
    if (!allowLinked) {
      const existing = await this.prisma.quarterProduct.findUnique({
        where: quarterProductScope(accountId, projectId, productId),
        select: { linkedProjectId: true, learningSubjectId: true },
      });
      if (!existing) throw quarterProductNotFound();
      if (existing.learningSubjectId) {
        throw new BadRequestException('Tên sản phẩm được cập nhật theo môn học trong lộ trình.');
      }
      if (existing.linkedProjectId) {
        throw new BadRequestException('Không thể chỉnh sửa trực tiếp sản phẩm liên kết từ dự án.');
      }
    }
    try {
      const updated = await this.prisma.quarterProduct.update({
        where: quarterProductScope(accountId, projectId, productId),
        data: input,
        select: productSelect,
      });
      return serializeProduct(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw quarterProductNotFound();
      }
      throw error;
    }
  }

  async remove(accountId: string, projectId: string, productId: string): Promise<void> {
    const existing = await this.prisma.quarterProduct.findUnique({
      where: quarterProductScope(accountId, projectId, productId), select: { learningSubjectId: true },
    });
    if (existing?.learningSubjectId) {
      throw new BadRequestException('Sản phẩm này được quản lý qua lộ trình học tập.');
    }
    try {
      await this.prisma.quarterProduct.delete({
        where: quarterProductScope(accountId, projectId, productId),
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw quarterProductNotFound();
      }
      throw error;
    }
  }
}
