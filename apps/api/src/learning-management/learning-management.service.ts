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

function roadmapProgress(subjects: { id: string }[], counts: Map<string, LessonCounts>): LearningProgressDto {
  return progress(subjects.reduce((total, { id }) => {
    const subject = counts.get(id) ?? emptyCounts;
    return {
      completedLessons: total.completedLessons + subject.completedLessons,
      totalLessons: total.totalLessons + subject.totalLessons,
    };
  }, emptyCounts));
}

async function readSubjectCounts(db: Prisma.TransactionClient, where: Prisma.LearningLessonWhereInput) {
  const groups = await db.learningLesson.groupBy({ by: ['subjectId', 'status'], where, _count: { _all: true } });
  const counts = new Map<string, LessonCounts>();
  for (const { subjectId, status, _count } of groups) {
    const subject = counts.get(subjectId) ?? { ...emptyCounts };
    subject.totalLessons += _count._all;
    if (status === 'COMPLETED') subject.completedLessons += _count._all;
    counts.set(subjectId, subject);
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
        select: { ...roadmapFields, subjects: { select: { id: true } } },
      });
      const counts = await readSubjectCounts(tx, { subject: { roadmap: { accountId } } });
      return { items: roadmaps.map(({ subjects, ...roadmap }) => ({ ...roadmap, progress: roadmapProgress(subjects, counts) })) };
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
      const counts = await readSubjectCounts(tx, { subject: { roadmapId: id } });
      return {
        ...roadmap,
        progress: roadmapProgress(roadmap.subjects, counts),
        subjects: roadmap.subjects.map(subject => ({ ...subject, progress: progress(counts.get(subject.id) ?? emptyCounts) })),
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

  createLesson(accountId: string, subjectId: string, { position, ...input }: LessonCreate): Promise<LessonDto> {
    return this.prisma.$transaction(async tx => {
      const [subject] = await tx.$queryRaw<{ id: string }[]>`
        SELECT subject."id" FROM "LearningSubject" subject
        JOIN "LearningRoadmap" roadmap ON roadmap."id" = subject."roadmapId"
        WHERE subject."id" = ${subjectId}::uuid AND roadmap."accountId" = ${accountId}::uuid
        FOR NO KEY UPDATE OF subject`;
      if (!subject) throw new NotFoundException('Môn học không khả dụng.');
      const assigned = position ?? nextPosition(await tx.learningLesson.findFirst({
        where: { subjectId }, orderBy: { position: 'desc' }, select: { position: true },
      }));
      return tx.learningLesson.create({ data: { ...input, position: assigned, subjectId } });
    });
  }

  async updateLesson(accountId: string, id: string, data: LessonUpdate): Promise<LessonDto> {
    const [lesson] = await this.prisma.learningLesson.updateManyAndReturn({
      where: { id, subject: { roadmap: { accountId } } }, data,
    });
    if (!lesson) throw new NotFoundException('Bài học không khả dụng.');
    return lesson;
  }
}
