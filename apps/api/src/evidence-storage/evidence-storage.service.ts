import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException,
  ServiceUnavailableException, type OnApplicationBootstrap, type OnModuleDestroy, type OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma, type Evidence } from '@prisma/client';
import {
  evidenceDtoSchema, type EvidenceDto, type EvidenceFileCreate, type EvidenceLinkCreate,
  type EvidenceList, type EvidenceUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { ProjectItemsService } from '../project-management/project-items.service';
import { validateEvidenceFile } from './evidence-file';

type EvidenceCreate = EvidenceLinkCreate | (EvidenceFileCreate & ReturnType<typeof validateEvidenceFile>);

const unavailable = () => new NotFoundException('Minh chứng không khả dụng.');
const storageUnavailable = () => new ServiceUnavailableException('Kho minh chứng tạm thời không khả dụng. Vui lòng thử lại.');
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const cleanupInterval = 60_000;

@Injectable()
export class EvidenceStorageService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EvidenceStorageService.name);
  private cleanupTimer?: NodeJS.Timeout;
  private pendingCleanup?: Promise<void>;

  constructor(private readonly prisma: PrismaService, private readonly projectItems: ProjectItemsService) {}

  onModuleInit() {
    this.cleanupTimer = setInterval(() => void this.runCleanup(), cleanupInterval).unref();
  }

  onApplicationBootstrap() {
    return this.runCleanup();
  }

  async onModuleDestroy() {
    clearInterval(this.cleanupTimer);
    await this.pendingCleanup;
  }

  async list(accountId: string, deliverableId: string): Promise<EvidenceList> {
    await this.projectItems.getDeliverableForEvidence(accountId, deliverableId);
    const rows = await this.prisma.evidence.findMany({
      where: { ...this.scope(accountId), deliverableId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return { items: rows.map(row => this.toDto(row)) };
  }

  async create(accountId: string, input: EvidenceCreate): Promise<{ item: EvidenceDto; created: boolean }> {
    const { deliverableId, clientRequestId, kind } = input;
    await this.projectItems.getDeliverableForEvidence(accountId, deliverableId);
    const key = { accountId, deliverableId, clientRequestId };
    const label = input.title || undefined;
    const payload = kind === 'LINK'
      ? { url: input.url }
      : {
          fileName: input.fileName, mimeType: input.mimeType, sizeBytes: input.sizeBytes,
        };
    const requestHash = sha256(JSON.stringify([kind, label, payload, kind === 'FILE' ? sha256(input.content) : null]));
    const replay = async () => {
      const existing = await this.prisma.evidence.findUnique({
        where: { accountId_deliverableId_clientRequestId: key, deliverable: { project: { accountId } } },
      });
      if (!existing) return;
      if (existing.requestHash !== requestHash) {
        throw new ConflictException('Mã yêu cầu đã được dùng với dữ liệu khác. Hãy tải lại danh sách trước khi thử lại.');
      }
      if (existing.removedAt) throw unavailable();
      return { item: this.toDto(existing), created: false };
    };

    const existing = await replay();
    if (existing) return existing;
    let row: Evidence;
    try {
      row = await this.prisma.evidence.create({
        data: {
          ...key, ...payload, kind, title: label, requestHash,
          // Prisma commits the metadata and private content together.
          ...(kind === 'FILE' ? { file: { create: { content: input.content } } } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003') throw new NotFoundException('Đầu ra không khả dụng.');
        if (error.code === 'P2002') {
          const concurrent = await replay();
          if (concurrent) return concurrent;
        }
      }
      if (kind === 'FILE') throw storageUnavailable();
      throw error;
    }
    return { item: this.toDto(row), created: true };
  }

  async readFile(accountId: string, id: string) {
    const item = this.toDto(await this.getActive(accountId, id));
    if (item.kind !== 'FILE') throw new BadRequestException('Minh chứng liên kết không có nội dung tệp.');
    const stored = await this.prisma.evidenceFile.findUnique({
      where: { storageKey: id, evidence: this.scope(accountId) },
      select: { content: true },
    }).catch(() => { throw storageUnavailable(); });
    if (!stored) {
      await this.getActive(accountId, id);
      throw storageUnavailable();
    }
    return { ...item, content: Buffer.from(stored.content) };
  }

  async update(accountId: string, id: string, input: EvidenceUpdate): Promise<EvidenceDto> {
    const item = await this.getActive(accountId, id);
    if (item.kind === 'FILE' && input.url !== undefined) {
      throw new BadRequestException({ statusCode: 400, field: 'url', message: 'Chỉ minh chứng liên kết có URL.' });
    }
    const [updated] = await this.prisma.evidence.updateManyAndReturn({
      where: { id, ...this.scope(accountId) },
      data: { title: input.title === '' ? null : input.title, url: input.url },
    });
    if (!updated) throw unavailable();
    return this.toDto(updated);
  }

  async remove(accountId: string, id: string): Promise<void> {
    const [removed] = await this.prisma.evidence.updateManyAndReturn({
      where: { id, ...this.scope(accountId) },
      data: { removedAt: new Date() },
    });
    if (!removed) throw unavailable();
    if (removed.kind === 'FILE') await this.removeStoredFiles(id);
  }

  private runCleanup() {
    this.pendingCleanup ??= this.removeStoredFiles().finally(() => { this.pendingCleanup = undefined; });
    return this.pendingCleanup;
  }

  private async removeStoredFiles(storageKey?: string) {
    try {
      await this.prisma.evidenceFile.deleteMany({ where: { storageKey, evidence: { removedAt: { not: null } } } });
    } catch {
      // removedAt persists the work across API restarts and makes repeated cleanup safe.
      this.logger.warn('Chưa thể dọn nội dung minh chứng đã gỡ. Tác vụ sẽ thử lại.');
    }
  }

  private scope(accountId: string): Prisma.EvidenceWhereInput {
    return { accountId, removedAt: null, deliverable: { project: { accountId } } };
  }

  private async getActive(accountId: string, id: string) {
    const row = await this.prisma.evidence.findFirst({ where: { id, ...this.scope(accountId) } });
    if (!row) throw unavailable();
    return row;
  }

  private toDto(row: Evidence): EvidenceDto {
    const defaultTitle = row.url ? new URL(row.url).hostname : row.fileName;
    const base = {
      id: row.id, deliverableId: row.deliverableId, kind: row.kind,
      title: row.title ?? defaultTitle, createdAt: row.createdAt.toISOString(),
    };
    return evidenceDtoSchema.parse(row.kind === 'LINK'
      ? { ...base, url: row.url }
      : { ...base, fileName: row.fileName, mimeType: row.mimeType, sizeBytes: row.sizeBytes });
  }
}
