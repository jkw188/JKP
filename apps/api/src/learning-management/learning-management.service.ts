import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  maxLearningPosition, type LearningProgressDto, type LessonCreate, type LessonDto, type LessonUpdate,
  type RoadmapCreate, type RoadmapDetailDto, type RoadmapDto, type RoadmapList, type RoadmapUpdate,
  type SubjectCreate, type SubjectDetailDto, type SubjectDto, type SubjectUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';

type LessonCounts = Pick<LearningProgressDto, 'completedLessons' | 'totalLessons'>;
const emptyCounts: LessonCounts = { completedLessons: 0, totalLessons: 0 };
const positionOrder = [{ position: 'asc' }, { id: 'asc' }] as const;
const roadmapFields = { id: true, accountId: true, title: true, description: true } as const;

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
  constructor(private readonly prisma: PrismaService) {}

  listRoadmaps(accountId: string): Promise<RoadmapList> {
    return this.prisma.$transaction(async tx => {
      const roadmaps = await tx.learningRoadmap.findMany({
        where: { accountId },
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
        select: roadmapFields,
      });
      const counts = await readRoadmapCounts(tx, { roadmap: { accountId } });
      return { items: roadmaps.map(roadmap => ({ ...roadmap, progress: progress(counts.get(roadmap.id) ?? emptyCounts) })) };
    }, { isolationLevel: 'RepeatableRead' });
  }

  createRoadmap(accountId: string, input: RoadmapCreate): Promise<RoadmapDto> {
    return this.prisma.learningRoadmap.create({ data: { ...input, accountId }, select: roadmapFields });
  }

  getRoadmap(accountId: string, id: string): Promise<RoadmapDetailDto> {
    return this.prisma.$transaction(async tx => {
      const roadmap = await tx.learningRoadmap.findUnique({
        where: { id, accountId },
        select: { ...roadmapFields, subjects: { orderBy: [...positionOrder] } },
      });
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      const [roadmapCounts, subjectCounts] = await Promise.all([
        readRoadmapCounts(tx, { roadmapId: id }),
        readSubjectCounts(tx, { roadmapId: id }),
      ]);
      return {
        ...roadmap,
        progress: progress(roadmapCounts.get(id) ?? emptyCounts),
        subjects: roadmap.subjects.map(subject => ({ ...subject, progress: progress(subjectCounts.get(subject.id) ?? emptyCounts) })),
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async updateRoadmap(accountId: string, id: string, data: RoadmapUpdate): Promise<RoadmapDto> {
    const [roadmap] = await this.prisma.learningRoadmap.updateManyAndReturn({ where: { id, accountId }, data, select: roadmapFields });
    if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
    return roadmap;
  }

  createSubject(accountId: string, roadmapId: string, { position, ...input }: SubjectCreate): Promise<SubjectDto> {
    return this.prisma.$transaction(async tx => {
      // Lock the parent so simultaneous appends read the latest sibling position.
      const [roadmap] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "LearningRoadmap"
        WHERE "id" = ${roadmapId}::uuid AND "accountId" = ${accountId}::uuid
        FOR NO KEY UPDATE`;
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      const assigned = position ?? nextPosition(await tx.learningSubject.findFirst({
        where: { roadmapId }, orderBy: { position: 'desc' }, select: { position: true },
      }));
      return tx.learningSubject.create({ data: { ...input, position: assigned, roadmapId } });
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
    const [subject] = await this.prisma.learningSubject.updateManyAndReturn({ where: { id, roadmap: { accountId } }, data });
    if (!subject) throw new NotFoundException('Môn học không khả dụng.');
    return subject;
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
        select: { id: true, roadmapId: true, subjectId: true },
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
      return tx.learningLesson.update({
        where: { id },
        data: { ...data, ...(nextPos !== undefined ? { position: nextPos } : {}) },
      });
    });
  }
}
