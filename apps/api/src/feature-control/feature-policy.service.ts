import { ConflictException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Permission, featureCodeSchema, type EffectiveFeature, type FeaturePolicyUpdate, type SessionUser } from '@jkp/contracts';
import { Prisma, type FeatureCode, type FeaturePolicy, type FeatureState } from '@prisma/client';
import { AuditWriterService } from '../audit-log/audit-writer.service';
import { PrismaService } from '../database/prisma.service';

function toDto(featureCode: FeatureCode, policy?: FeaturePolicy) {
  return {
    featureCode,
    state: policy?.state ?? 'ENABLED',
    revision: policy?.revision ?? 0,
    updatedAt: policy?.updatedAt?.toISOString(),
    updatedByAccountId: policy?.updatedByAccountId ?? undefined,
  };
}

function assertState(state: FeatureState, access: 'read' | 'write') {
  if (state === 'DISABLED') {
    throw new HttpException({
      statusCode: HttpStatus.FORBIDDEN, code: 'FEATURE_DISABLED', message: 'Action Log đang tắt.',
    }, HttpStatus.FORBIDDEN);
  }
  if (state === 'LOCKED' && access === 'write') {
    throw new HttpException({
      statusCode: HttpStatus.LOCKED, code: 'FEATURE_LOCKED', message: 'Action Log đang khóa và chỉ cho phép đọc.',
    }, HttpStatus.LOCKED);
  }
}

@Injectable()
export class FeaturePolicyService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditWriterService) {}

  private async getState(featureCode: FeatureCode): Promise<FeatureState> {
    const policy = await this.prisma.featurePolicy.findUnique({
      where: { featureCode }, select: { state: true },
    });
    return policy?.state ?? 'ENABLED';
  }

  async actionLogAccess(user: SessionUser): Promise<EffectiveFeature> {
    const featureCode = 'ACTION_LOG';
    const state = await this.getState(featureCode);
    const canRead = state !== 'DISABLED' && user.permissions.includes(Permission.ActionPlanRead)
      && user.permissions.includes(Permission.ActionLogRead);
    return { featureCode, state, canRead, canWrite: canRead && state === 'ENABLED'
      && user.permissions.includes(Permission.ActionLogWrite) };
  }

  async assertActionLogReadable() {
    assertState(await this.getState('ACTION_LOG'), 'read');
  }

  async withActionLogWrite<T>(write: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async tx => {
      // Share the policy row lock with other log writers and exclude a policy update until commit.
      const readState = () => tx.$queryRaw<{ state: FeatureState }[]>`
        SELECT "state" FROM "FeaturePolicy" WHERE "featureCode" = 'ACTION_LOG' FOR SHARE`;
      let [current] = await readState();
      if (!current) {
        await tx.featurePolicy.createMany({ data: { featureCode: 'ACTION_LOG' }, skipDuplicates: true });
        [current] = await readState();
      }
      assertState(current.state, 'write');
      return write(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async list() {
    const policies = await this.prisma.featurePolicy.findMany();
    return featureCodeSchema.options.map(code => toDto(code, policies.find(policy => policy.featureCode === code)));
  }

  async update(featureCode: FeatureCode, input: FeaturePolicyUpdate, actorAccountId: string) {
    return this.prisma.$transaction(async tx => {
      await tx.featurePolicy.createMany({ data: { featureCode }, skipDuplicates: true });
      const [current] = await tx.$queryRaw<FeaturePolicy[]>`
        SELECT "featureCode", "state", "revision", "updatedAt", "updatedByAccountId"
        FROM "FeaturePolicy" WHERE "featureCode" = ${featureCode}::"FeatureCode" FOR UPDATE`;

      if (input.state === current.state) return toDto(featureCode, current);
      if (input.revision !== current.revision) {
        throw new ConflictException('Cấu hình đã thay đổi. Tải lại trước khi lưu.');
      }
      const updated = await tx.featurePolicy.update({
        where: { featureCode },
        data: { state: input.state, revision: { increment: 1 }, updatedAt: new Date(), updatedByAccountId: actorAccountId },
      });
      await this.audit.recordFeaturePolicy(tx, actorAccountId, {
        featureCode, before: current.state, after: updated.state, revision: updated.revision,
      });
      return toDto(featureCode, updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
