import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  maxLearningPosition, type LearningProgressDto, type LearningQuarterProjectRef, type LessonCreate,
  type LessonDto, type LessonUpdate, type RoadmapCreate, type RoadmapDetailDto, type RoadmapDto,
  type RoadmapList, type RoadmapQuarterProjects, type RoadmapUpdate, type SubjectCreate,
  type SubjectDetailDto, type SubjectDto, type SubjectUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { lockLearningProductChanges, syncLearningProducts } from '../quarterly-planning/learning-products';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

type LessonCounts = Pick<LearningProgressDto, 'completedLessons' | 'totalLessons'>;
const emptyCounts: LessonCounts = { completedLessons: 0, totalLessons: 0 };
const positionOrder = [{ position: 'asc' }, { id: 'asc' }] as const;

const quarterProjectRefSelect = {
  id: true,
  code: true,
  name: true,
  quarterPeriod: { select: { label: true, startDate: true, endDate: true } },
} as const satisfies Prisma.QuarterProjectSelect;

const roadmapSelect = {
  id: true,
  accountId: true,
  title: true,
  description: true,
  quarterProjectLinks: {
    orderBy: [{ quarterProject: { quarterPeriod: { startDate: 'asc' } } }, { quarterProjectId: 'asc' }],
    select: { quarterProject: { select: quarterProjectRefSelect } },
  },
} as const satisfies Prisma.LearningRoadmapSelect;

type RawQuarterProjectRef = Prisma.QuarterProjectGetPayload<{ select: typeof quarterProjectRefSelect }>;
type RawRoadmap = Prisma.LearningRoadmapGetPayload<{ select: typeof roadmapSelect }>;

function toQuarterProjectRef(project: RawQuarterProjectRef): LearningQuarterProjectRef {
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    quarterLabel: project.quarterPeriod.label,
    startDate: project.quarterPeriod.startDate.toISOString().slice(0, 10),
    endDate: project.quarterPeriod.endDate.toISOString().slice(0, 10),
  };
}

function toRoadmapDto(roadmap: RawRoadmap): RoadmapDto {
  const quarterProjects = roadmap.quarterProjectLinks.map(link => toQuarterProjectRef(link.quarterProject));
  return {
    id: roadmap.id,
    accountId: roadmap.accountId,
    title: roadmap.title,
    description: roadmap.description,
    quarterProjectIds: quarterProjects.map(project => project.id),
    quarterProjects,
  };
}

function progress({ completedLessons, totalLessons }: LessonCounts): LearningProgressDto {
  return {
    completedLessons,
    totalLessons,
    progressPercent: totalLessons === 0 ? 0 : Math.floor(100 * completedLessons / totalLessons),
  };
}

async function readSubjectCounts(db: Prisma.TransactionClient, where: Prisma.LearningLessonWhereInput) {
  const groups = await db.learningLesson.groupBy({
    by: ['subjectId', 'status'],
    where: { ...where, subjectId: { not: null } },
    _count: { _all: true },
  });
  const counts = new Map<string, LessonCounts>();
  for (const { subjectId, status, _count } of groups) {
    if (!subjectId) continue;
    const subject = counts.get(subjectId) ?? { ...emptyCounts };
    subject.totalLessons += _count._all;
    if (status === 'COMPLETED') subject.completedLessons += _count._all;
    counts.set(subjectId, subject);
  }
  return counts;
}

async function readRoadmapCounts(db: Prisma.TransactionClient, where: Prisma.LearningLessonWhereInput) {
  const groups = await db.learningLesson.groupBy({ by: ['roadmapId', 'status'], where, _count: { _all: true } });
  const counts = new Map<string, LessonCounts>();
  for (const { roadmapId, status, _count } of groups) {
    const roadmap = counts.get(roadmapId) ?? { ...emptyCounts };
    roadmap.totalLessons += _count._all;
    if (status === 'COMPLETED') roadmap.completedLessons += _count._all;
    counts.set(roadmapId, roadmap);
  }
  return counts;
}

function nextPosition(last: { position: number } | null) {
  if (last?.position === maxLearningPosition) {
    throw new BadRequestException({ statusCode: 400, field: 'position', message: 'Nhập thứ tự để thêm mục.' });
  }
  return (last?.position ?? 0) + 1;
}

@Injectable()
export class LearningManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
  ) {}

  private async validateQuarterProjectIds(tx: Prisma.TransactionClient, accountId: string, rawIds?: string[]) {
    if (!rawIds || rawIds.length === 0) return [];
    const unique = [...new Set(rawIds)];
    const found = await tx.quarterProject.findMany({
      where: { accountId, id: { in: unique } },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw new BadRequestException({ statusCode: 400, field: 'quarterProjectIds', message: 'Có dự án quý không tồn tại.' });
    }
    return unique;
  }

  async listQuarterProjects(accountId: string): Promise<RoadmapQuarterProjects> {
    const [todayIso, projects] = await Promise.all([
      this.preferences.getToday(accountId),
      this.prisma.quarterProject.findMany({
        where: { accountId },
        orderBy: [{ quarterPeriod: { startDate: 'asc' } }, { codeNormalized: 'asc' }, { id: 'asc' }],
        select: quarterProjectRefSelect,
      }),
    ]);
    const today = new Date(todayIso);
    const current = projects.find(project =>
      project.quarterPeriod.startDate <= today && project.quarterPeriod.endDate >= today);
    return {
      currentProjectId: current?.id ?? null,
      items: projects.map(toQuarterProjectRef),
    };
  }

  listRoadmaps(accountId: string, quarterProjectId?: string): Promise<RoadmapList> {
    return this.prisma.$transaction(async tx => {
      const roadmaps = await tx.learningRoadmap.findMany({
        where: {
          accountId,
          ...(quarterProjectId ? { quarterProjectLinks: { some: { quarterProjectId } } } : {}),
        },
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
        select: roadmapSelect,
      });
      const counts = await readRoadmapCounts(tx, { roadmap: { accountId } });
      return {
        items: roadmaps.map(roadmap => ({
          ...toRoadmapDto(roadmap),
          progress: progress(counts.get(roadmap.id) ?? emptyCounts),
        })),
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  createRoadmap(accountId: string, { quarterProjectIds, ...input }: RoadmapCreate): Promise<RoadmapDto> {
    return this.prisma.$transaction(async tx => {
      const validIds = await this.validateQuarterProjectIds(tx, accountId, quarterProjectIds);
      const created = await tx.learningRoadmap.create({
        data: {
          ...input,
          accountId,
          ...(validIds.length > 0 && {
            quarterProjectLinks: {
              create: validIds.map(quarterProjectId => ({ quarterProjectId })),
            },
          }),
        },
        select: roadmapSelect,
      });
      return toRoadmapDto(created);
    });
  }

  getRoadmap(accountId: string, id: string): Promise<RoadmapDetailDto> {
    return this.prisma.$transaction(async tx => {
      const roadmap = await tx.learningRoadmap.findUnique({
        where: { id, accountId },
        select: { ...roadmapSelect, subjects: { orderBy: [...positionOrder] } },
      });
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      const [roadmapCounts, subjectCounts] = await Promise.all([
        readRoadmapCounts(tx, { roadmapId: id }),
        readSubjectCounts(tx, { roadmapId: id }),
      ]);
      return {
        ...toRoadmapDto(roadmap),
        progress: progress(roadmapCounts.get(id) ?? emptyCounts),
        subjects: roadmap.subjects.map(subject => ({ ...subject, progress: progress(subjectCounts.get(subject.id) ?? emptyCounts) })),
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async updateRoadmap(accountId: string, id: string, { quarterProjectIds, ...data }: RoadmapUpdate): Promise<RoadmapDto> {
    return this.prisma.$transaction(async tx => {
      if (quarterProjectIds !== undefined) await lockLearningProductChanges(tx, accountId);
      const existing = await tx.learningRoadmap.findUnique({
        where: { id, accountId },
        select: { id: true },
      });
      if (!existing) throw new NotFoundException('Lộ trình không khả dụng.');

      if (quarterProjectIds !== undefined) {
        const validIds = await this.validateQuarterProjectIds(tx, accountId, quarterProjectIds);
        await tx.quarterProjectLearningRoadmap.deleteMany({
          where: { accountId, roadmapId: id },
        });
        if (validIds.length > 0) {
          await tx.quarterProjectLearningRoadmap.createMany({
            data: validIds.map(quarterProjectId => ({ accountId, roadmapId: id, quarterProjectId })),
            skipDuplicates: true,
          });
        }
        await syncLearningProducts(tx, accountId, id);
      }

      const updated = await tx.learningRoadmap.update({
        where: { id },
        data,
        select: roadmapSelect,
      });
      return toRoadmapDto(updated);
    });
  }

  async linkQuarterProject(accountId: string, roadmapId: string, quarterProjectId: string): Promise<RoadmapDto> {
    return this.prisma.$transaction(async tx => {
      await lockLearningProductChanges(tx, accountId);
      const [roadmap, project] = await Promise.all([
        tx.learningRoadmap.findUnique({ where: { id: roadmapId, accountId }, select: { id: true } }),
        tx.quarterProject.findUnique({ where: { id: quarterProjectId, accountId }, select: { id: true } }),
      ]);
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      if (!project) throw new NotFoundException('Dự án quý không khả dụng.');

      await tx.quarterProjectLearningRoadmap.upsert({
        where: { accountId_quarterProjectId_roadmapId: { accountId, quarterProjectId, roadmapId } },
        create: { accountId, quarterProjectId, roadmapId },
        update: {},
      });
      await syncLearningProducts(tx, accountId, roadmapId);

      const updated = await tx.learningRoadmap.findUniqueOrThrow({ where: { id: roadmapId }, select: roadmapSelect });
      return toRoadmapDto(updated);
    });
  }

  async unlinkQuarterProject(accountId: string, roadmapId: string, quarterProjectId: string): Promise<RoadmapDto> {
    return this.prisma.$transaction(async tx => {
      await lockLearningProductChanges(tx, accountId);
      const roadmap = await tx.learningRoadmap.findUnique({ where: { id: roadmapId, accountId }, select: { id: true } });
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');

      await tx.quarterProjectLearningRoadmap.deleteMany({
        where: { accountId, roadmapId, quarterProjectId },
      });
      await syncLearningProducts(tx, accountId, roadmapId);

      const updated = await tx.learningRoadmap.findUniqueOrThrow({ where: { id: roadmapId }, select: roadmapSelect });
      return toRoadmapDto(updated);
    });
  }

  createSubject(accountId: string, roadmapId: string, { position, ...input }: SubjectCreate): Promise<SubjectDto> {
    return this.prisma.$transaction(async tx => {
      await lockLearningProductChanges(tx, accountId);
      const [roadmap] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "LearningRoadmap"
        WHERE "id" = ${roadmapId}::uuid AND "accountId" = ${accountId}::uuid
        FOR NO KEY UPDATE`;
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      const assigned = position ?? nextPosition(await tx.learningSubject.findFirst({
        where: { roadmapId }, orderBy: { position: 'desc' }, select: { position: true },
      }));
      const subject = await tx.learningSubject.create({ data: { ...input, position: assigned, roadmapId } });
      await syncLearningProducts(tx, accountId, roadmapId);
      return subject;
    });
  }

  async getSubject(accountId: string, id: string): Promise<SubjectDetailDto> {
    const subject = await this.prisma.learningSubject.findUnique({
      where: { id, roadmap: { accountId } },
      include: { lessons: { orderBy: [...positionOrder] } },
    });
    if (!subject) throw new NotFoundException('Môn học không khả dụng.');
    return {
      ...subject,
      progress: progress({
        completedLessons: subject.lessons.filter(lesson => lesson.status === 'COMPLETED').length,
        totalLessons: subject.lessons.length,
      }),
    };
  }

  async updateSubject(accountId: string, id: string, data: SubjectUpdate): Promise<SubjectDto> {
    return this.prisma.$transaction(async tx => {
      await lockLearningProductChanges(tx, accountId);
      const [subject] = await tx.learningSubject.updateManyAndReturn({ where: { id, roadmap: { accountId } }, data });
      if (!subject) throw new NotFoundException('Môn học không khả dụng.');
      if (data.title !== undefined) await syncLearningProducts(tx, accountId, subject.roadmapId);
      return subject;
    });
  }

  createRoadmapLesson(accountId: string, roadmapId: string, { position, ...input }: LessonCreate): Promise<LessonDto> {
    return this.prisma.$transaction(async tx => {
      const [roadmap] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "LearningRoadmap"
        WHERE "id" = ${roadmapId}::uuid AND "accountId" = ${accountId}::uuid
        FOR NO KEY UPDATE`;
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      const assigned = position ?? nextPosition(await tx.learningLesson.findFirst({
        where: { roadmapId, subjectId: null }, orderBy: { position: 'desc' }, select: { position: true },
      }));
      return tx.learningLesson.create({ data: { ...input, position: assigned, roadmapId, subjectId: null } });
    });
  }

  createLesson(accountId: string, subjectId: string, { position, ...input }: LessonCreate): Promise<LessonDto> {
    return this.prisma.$transaction(async tx => {
      const [subject] = await tx.$queryRaw<{ id: string; roadmapId: string }[]>`
        SELECT subject."id", subject."roadmapId" FROM "LearningSubject" subject
        JOIN "LearningRoadmap" roadmap ON roadmap."id" = subject."roadmapId"
        WHERE subject."id" = ${subjectId}::uuid AND roadmap."accountId" = ${accountId}::uuid
        FOR NO KEY UPDATE OF subject`;
      if (!subject) throw new NotFoundException('Môn học không khả dụng.');
      const assigned = position ?? nextPosition(await tx.learningLesson.findFirst({
        where: { subjectId }, orderBy: { position: 'desc' }, select: { position: true },
      }));
      return tx.learningLesson.create({ data: { ...input, position: assigned, roadmapId: subject.roadmapId, subjectId } });
    });
  }

  updateLesson(accountId: string, id: string, data: LessonUpdate): Promise<LessonDto> {
    return this.prisma.$transaction(async tx => {
      const lesson = await tx.learningLesson.findUnique({
        where: { id, roadmap: { accountId } },
        select: { id: true, roadmapId: true, subjectId: true, title: true },
      });
      if (!lesson) throw new NotFoundException('Bài học không khả dụng.');
      let nextPos = data.position;
      if (data.subjectId !== undefined && data.subjectId !== lesson.subjectId) {
        if (data.subjectId !== null) {
          const [target] = await tx.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "LearningSubject"
            WHERE "id" = ${data.subjectId}::uuid AND "roadmapId" = ${lesson.roadmapId}::uuid
            FOR NO KEY UPDATE`;
          if (!target) {
            throw new BadRequestException({ statusCode: 400, field: 'subjectId', message: 'Môn học không thuộc lộ trình này.' });
          }
        }
        if (nextPos === undefined) {
          nextPos = nextPosition(await tx.learningLesson.findFirst({
            where: { roadmapId: lesson.roadmapId, subjectId: data.subjectId },
            orderBy: { position: 'desc' },
            select: { position: true },
          }));
        }
      }
      const updated = await tx.learningLesson.update({
        where: { id },
        data: { ...data, ...(nextPos !== undefined ? { position: nextPos } : {}) },
      });
      if (data.title && data.title !== lesson.title) {
        await Promise.all([
          tx.taskAssignment.updateMany({
            where: { accountId, learningSession: { lessonId: id, generatedFromId: null } },
            data: { title: data.title },
          }),
          tx.taskAssignment.updateMany({
            where: { accountId, learningSession: { lessonId: id, generatedFromId: { not: null } } },
            data: { title: `Ôn tập: ${data.title}` },
          }),
        ]);
      }
      return updated;
    });
  }
}
