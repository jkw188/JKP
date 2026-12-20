import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type KnowledgeStatus } from '@prisma/client';
import {
  knowledgeProficiencyBands, normalizeTechnologyKey, type KnowledgeItemCreate, type KnowledgeItemDto, type KnowledgeItemPage,
  type KnowledgeItemQuery, type KnowledgeItemUpdate, type KnowledgeProficiency, type TechnologyMappingCreate,
  type TechnologyMappingDto, type TechnologyMappingList,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

const inactiveStatuses: KnowledgeStatus[] = ['FINISHED', 'ON_HOLD'];
const mappingSelect = { id: true, accountId: true, field: true, technology: true, prefix: true } satisfies Prisma.TechnologyMappingSelect;
const itemInclude = {
  mapping: { select: mappingSelect },
  references: { orderBy: { position: 'asc' }, select: { label: true, url: true } },
} satisfies Prisma.KnowledgeItemInclude;

function proficiency(activeDays: number | null): KnowledgeProficiency {
  if (activeDays === null) return 'Days Not Provided';
  const band = knowledgeProficiencyBands.find(({ maxDays }) => maxDays === null || activeDays <= maxDays);
  return band?.proficiency ?? 'Extensive Exposure';
}

function filterByOverdue(overdue: boolean, today: string): Prisma.KnowledgeItemWhereInput {
  const date = new Date(today);
  if (overdue) return { targetDate: { lt: date }, status: { notIn: inactiveStatuses } };
  return { OR: [{ targetDate: null }, { targetDate: { gte: date } }, { status: { in: inactiveStatuses } }] };
}

function serializeItem(
  { accountId, targetDate, createdAt, updatedAt, ...item }: Prisma.KnowledgeItemGetPayload<{ include: typeof itemInclude }>,
  today: string,
): KnowledgeItemDto {
  const date = targetDate?.toISOString().slice(0, 10) ?? null;
  return {
    ...item,
    targetDate: date,
    proficiency: proficiency(item.activeDays),
    overdue: date !== null && date < today && !inactiveStatuses.includes(item.status),
  };
}

function referenceRows(references: NonNullable<KnowledgeItemCreate['references']>) {
  return references.map(({ label, url }, position) => ({ label: label || null, url, position }));
}

@Injectable()
export class KnowledgeManagementService {
  constructor(private readonly prisma: PrismaService, private readonly preferences: UserPreferencesService) {}

  async listMappings(accountId: string, field?: string): Promise<TechnologyMappingList> {
    const items = await this.prisma.technologyMapping.findMany({
      where: { accountId, fieldKey: field === undefined ? undefined : normalizeTechnologyKey(field) },
      orderBy: [{ fieldKey: 'asc' }, { technologyKey: 'asc' }],
      select: mappingSelect,
    });
    return { items };
  }

  async createMapping(accountId: string, input: TechnologyMappingCreate): Promise<TechnologyMappingDto> {
    try {
      return await this.prisma.technologyMapping.create({
        data: {
          ...input, accountId, fieldKey: normalizeTechnologyKey(input.field),
          technologyKey: normalizeTechnologyKey(input.technology), prefixKey: normalizeTechnologyKey(input.prefix),
        },
        select: mappingSelect,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Field–Technology hoặc Prefix đã tồn tại. Hãy dùng ánh xạ đã tạo.');
      }
      throw error;
    }
  }

  async listItems(accountId: string, { q, field, mappingId, status, priority, overdue, cursor, pageSize: size }: KnowledgeItemQuery): Promise<KnowledgeItemPage> {
    const pageSize = Number(size ?? 25);
    if (mappingId) await this.requireMapping(this.prisma, accountId, mappingId);
    const today = await this.preferences.getToday(accountId);
    const filters: Prisma.KnowledgeItemWhereInput[] = [];
    if (q) {
      const match = { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } as const;
      filters.push({ OR: [{ code: match }, { topic: match }, { subtopic: match }] });
    }
    if (overdue !== undefined) filters.push(filterByOverdue(overdue === 'true', today));
    if (cursor) {
      const [timestamp, id] = cursor.split('~');
      const createdAt = new Date(timestamp);
      filters.push({ OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] });
    }
    const items = await this.prisma.knowledgeItem.findMany({
      where: {
        accountId, mappingId, status, priority,
        mapping: field ? { fieldKey: normalizeTechnologyKey(field) } : undefined,
        AND: filters,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: itemInclude,
      take: pageSize + 1,
    });
    const page = items.slice(0, pageSize);
    const last = page.at(-1);
    return {
      items: page.map(item => serializeItem(item, today)),
      nextCursor: items.length > pageSize && last ? `${last.createdAt.toISOString()}~${last.id}` : null,
    };
  }

  async createItem(accountId: string, { mappingId, references, targetDate, ...input }: KnowledgeItemCreate): Promise<KnowledgeItemDto> {
    const today = await this.preferences.getToday(accountId);
    const item = await this.prisma.$transaction(async tx => {
      const [mapping] = await tx.technologyMapping.updateManyAndReturn({
        where: { accountId, id: mappingId },
        data: { lastSequence: { increment: 1 } },
        select: { prefix: true, lastSequence: true },
      });
      if (!mapping) throw new NotFoundException('Ánh xạ công nghệ không khả dụng.');
      return tx.knowledgeItem.create({
        data: {
          ...input, accountId, mappingId,
          code: `${mapping.prefix}-${String(mapping.lastSequence).padStart(3, '0')}`,
          targetDate: targetDate ? new Date(targetDate) : null,
          references: references?.length ? { create: referenceRows(references) } : undefined,
        },
        include: itemInclude,
      });
    });
    return serializeItem(item, today);
  }

  async getItem(accountId: string, id: string): Promise<KnowledgeItemDto> {
    const item = await this.prisma.knowledgeItem.findUnique({ where: { id, accountId }, include: itemInclude });
    if (!item) throw new NotFoundException('Mục kiến thức không khả dụng.');
    return serializeItem(item, await this.preferences.getToday(accountId));
  }

  async updateItem(accountId: string, id: string, { mappingId, references, targetDate, ...input }: KnowledgeItemUpdate): Promise<KnowledgeItemDto> {
    const today = await this.preferences.getToday(accountId);
    const item = await this.prisma.$transaction(async tx => {
      if (mappingId) await this.requireMapping(tx, accountId, mappingId);
      const where = { id, accountId };
      const result = await tx.knowledgeItem.updateMany({
        where,
        data: {
          ...input, mappingId,
          targetDate: typeof targetDate === 'string' ? new Date(targetDate) : targetDate,
          // Lock the item before replacing references, including when no other field changes.
          updatedAt: new Date(),
        },
      });
      if (result.count === 0) throw new NotFoundException('Mục kiến thức không khả dụng.');
      if (references !== undefined) {
        await tx.knowledgeReference.deleteMany({ where: { knowledgeItemId: id } });
        if (references.length) {
          await tx.knowledgeReference.createMany({ data: referenceRows(references).map(ref => ({ ...ref, knowledgeItemId: id })) });
        }
      }
      return tx.knowledgeItem.findUniqueOrThrow({ where, include: itemInclude });
    });
    return serializeItem(item, today);
  }

  private async requireMapping(db: Prisma.TransactionClient, accountId: string, id: string) {
    const mapping = await db.technologyMapping.findUnique({ where: { id, accountId }, select: { id: true } });
    if (!mapping) throw new NotFoundException('Ánh xạ công nghệ không khả dụng.');
  }
}
