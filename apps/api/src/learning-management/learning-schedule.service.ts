import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type LearningSession } from '@prisma/client';
import {
  type LearningReview, type LearningReviewQuality, type LearningReviewResult, type LearningScheduleDto,
  type LearningSessionCreate, type LearningSessionDto, type LearningSessionUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';
import { legacyStateToFsrs, nextReview } from './fsrs';

type Tx = Prisma.TransactionClient;
const positionOrder = [{ position: 'asc' }, { id: 'asc' }] as const;

const dateKey = (value: Date) => value.toISOString().slice(0, 10);
const msPerDay = 86_400_000;
function daysBetween(from: Date, to: Date) {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / msPerDay));
}

function addDays(value: Date, days: number) {
  const date = new Date(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function sessionDto({ id, lessonId, completed, date }: LearningSession): LearningSessionDto {
  return { id, lessonId, completed, date: dateKey(date) };
}

function taskTitleForSession(lessonTitle: string, automatic: boolean) {
  return automatic ? `Ôn tập: ${lessonTitle}` : lessonTitle;
}

async function createLinkedTask(
  tx: Tx,
  accountId: string,
  session: LearningSession,
  lessonTitle: string,
) {
  await tx.taskAssignment.create({
    data: {
      accountId,
      title: taskTitleForSession(lessonTitle, session.generatedFromId !== null),
      priorityGroup: 'IMPORTANT_NOT_URGENT',
      dueDate: session.date,
      completedAt: session.completed ? new Date() : null,
      learningSessionId: session.id,
    },
  });
}

async function syncLinkedTaskCompletion(tx: Tx, sessionId: string, completed: boolean, dueDate?: Date) {
  if (completed) {
    await tx.taskAssignment.updateMany({
      where: { learningSessionId: sessionId, completedAt: null },
      data: { completedAt: new Date(), ...(dueDate ? { dueDate } : {}) },
    });
    if (dueDate) {
      await tx.taskAssignment.updateMany({
        where: { learningSessionId: sessionId },
        data: { dueDate },
      });
    }
  } else {
    await tx.taskAssignment.updateMany({
      where: { learningSessionId: sessionId },
      data: { completedAt: null, ...(dueDate ? { dueDate } : {}) },
    });
  }
}

function latestReview(tx: Tx, lessonId: string) {
  return tx.learningSession.findFirst({ where: { lessonId, reviewedOn: { not: null } }, orderBy: { reviewedOn: 'desc' } });
}

function stateFrom(session: LearningSession | null) {
  if (!session || session.reviewStreak == null) return undefined;
  if (session.reviewStability != null && session.reviewDifficulty != null) {
    return { stability: session.reviewStability, difficulty: session.reviewDifficulty, streak: session.reviewStreak };
  }
  if (session.reviewInterval == null || session.reviewEase == null) return undefined;
  const legacy = legacyStateToFsrs(session.reviewInterval, session.reviewEase, session.reviewStreak);
  return { stability: legacy.stability, difficulty: legacy.difficulty, streak: legacy.streak };
}

async function getSession(tx: Tx, roadmapId: string, id: string) {
  const session = await tx.learningSession.findUnique({ where: { id, lesson: { roadmapId } } });
  if (!session) throw new NotFoundException('Buổi học không khả dụng.');
  return session;
}

async function checkSlot(tx: Tx, lessonId: string, date: Date) {
  const duplicate = await tx.learningSession.findUnique({ where: { lessonId_date: { lessonId, date } }, select: { id: true } });
  if (duplicate) throw new ConflictException('Bài này đã có trong lịch ngày đã chọn.');
}

async function availableReviewDate(tx: Tx, lessonId: string, due: Date, replacedId?: string) {
  const lessonSessions = await tx.learningSession.findMany({
    where: { date: { gte: due }, lessonId, ...(replacedId ? { id: { not: replacedId } } : {}) },
    select: { date: true },
  });
  const taken = new Set(lessonSessions.map(({ date }) => dateKey(date)));

  let date = due;
  while (taken.has(dateKey(date))) date = addDays(date, 1);
  return date;
}

@Injectable()
export class LearningScheduleService {
  constructor(private readonly prisma: PrismaService, private readonly preferences: UserPreferencesService) {}

  private modify<T>(accountId: string, roadmapId: string, action: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async tx => {
      const [roadmap] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "LearningRoadmap"
        WHERE "id" = ${roadmapId}::uuid AND "accountId" = ${accountId}::uuid FOR NO KEY UPDATE`;
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      return action(tx);
    });
  }

  getSchedule(accountId: string, roadmapId: string): Promise<LearningScheduleDto> {
    return this.prisma.$transaction(async tx => {
      const roadmap = await tx.learningRoadmap.findUnique({
        where: { id: roadmapId, accountId },
        select: {
          lessons: {
            where: { subjectId: null },
            orderBy: [...positionOrder],
            select: { id: true, title: true, sessions: true },
          },
          subjects: {
            orderBy: [...positionOrder],
            select: { id: true, title: true, lessons: {
              orderBy: [...positionOrder],
              select: { id: true, title: true, sessions: true },
            } },
          },
        },
      });
      if (!roadmap) throw new NotFoundException('Lộ trình không khả dụng.');
      const sessions: LearningScheduleDto['sessions'] = [];
      const collectSessions = (lessonSessions: LearningSession[]) => {
        for (const session of lessonSessions) {
          sessions.push({
            ...sessionDto(session), automatic: session.generatedFromId !== null,
            reviewedOn: session.reviewedOn && dateKey(session.reviewedOn),
            reviewQuality: session.reviewQuality as LearningReviewQuality | null,
          });
        }
      };
      const unassignedLessons = roadmap.lessons.map(({ sessions: lessonSessions, ...lesson }) => {
        collectSessions(lessonSessions);
        return lesson;
      });
      const subjects = roadmap.subjects.map(({ lessons, ...subject }) => ({
        ...subject,
        lessons: lessons.map(({ sessions: lessonSessions, ...lesson }) => {
          collectSessions(lessonSessions);
          return lesson;
        }),
      }));
      sessions.sort((a, b) => a.date.localeCompare(b.date));
      return {
        today: await this.preferences.getToday(accountId, new Date(), tx),
        unassignedLessons,
        subjects,
        sessions,
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  createSession(accountId: string, roadmapId: string, input: LearningSessionCreate): Promise<LearningSessionDto> {
    return this.modify(accountId, roadmapId, async tx => {
      const { lessonId } = input;
      const lesson = await tx.learningLesson.findUnique({
        where: { id: lessonId, roadmapId }, select: { id: true, title: true },
      });
      if (!lesson) throw new NotFoundException('Bài học không khả dụng trong lộ trình này.');
      const date = new Date(input.date);
      await checkSlot(tx, lessonId, date);
      const created = await tx.learningSession.create({ data: { lessonId, date } });
      await createLinkedTask(tx, accountId, created, lesson.title);
      return sessionDto(created);
    });
  }

  updateSession(accountId: string, roadmapId: string, id: string, input: LearningSessionUpdate): Promise<LearningSessionDto> {
    return this.modify(accountId, roadmapId, async tx => {
      const session = await getSession(tx, roadmapId, id);
      const date = input.date === undefined ? session.date : new Date(input.date);
      const dateChanged = date.getTime() !== session.date.getTime();
      if (dateChanged) {
        if (session.reviewedOn) throw new ConflictException('Hãy bỏ đánh giá trước khi đổi ngày của buổi này.');
        if (session.generatedFromId) {
          const source = await getSession(tx, roadmapId, session.generatedFromId);
          if (source.reviewedOn && date <= source.reviewedOn) throw new BadRequestException('Chọn ngày sau lần ôn gần nhất.');
        }
        await checkSlot(tx, session.lessonId, date);
      }
      if (session.reviewedOn && input.completed === false) await this.undoReview(tx, accountId, session);
      if (!session.completed && session.generatedFromId && input.completed === true) {
        throw new BadRequestException('Chọn mức độ nhớ để hoàn thành buổi ôn.');
      }
      const updated = await tx.learningSession.update({ where: { id }, data: { date, completed: input.completed } });
      if (input.completed !== undefined) {
        await syncLinkedTaskCompletion(tx, id, input.completed, dateChanged ? date : undefined);
      } else if (dateChanged) {
        await tx.taskAssignment.updateMany({ where: { learningSessionId: id }, data: { dueDate: date } });
      }
      return sessionDto(updated);
    });
  }

  private async undoReview(tx: Tx, accountId: string, session: LearningSession) {
    const latest = await latestReview(tx, session.lessonId);
    if (latest?.id !== session.id) throw new ConflictException('Hãy bỏ đánh giá buổi gần nhất của bài này trước.');
    await tx.learningSession.deleteMany({ where: { generatedFromId: session.id, completed: false } });
    await tx.learningSession.update({ where: { id: session.id }, data: {
      completed: false, reviewedOn: null, reviewQuality: null, reviewEase: null, reviewStreak: null,
      reviewInterval: null, reviewStability: null, reviewDifficulty: null, replacedReviewDate: null,
    } });
    await syncLinkedTaskCompletion(tx, session.id, false);
    if (session.replacedReviewDate) {
      const previous = await latestReview(tx, session.lessonId);
      if (previous) {
        const lesson = await tx.learningLesson.findUniqueOrThrow({ where: { id: previous.lessonId }, select: { title: true } });
        const date = await availableReviewDate(tx, previous.lessonId, session.replacedReviewDate);
        const restored = await tx.learningSession.create({
          data: { date, lessonId: previous.lessonId, generatedFromId: previous.id },
        });
        await createLinkedTask(tx, accountId, restored, lesson.title);
      }
    }
  }

  async deleteSession(accountId: string, roadmapId: string, id: string): Promise<void> {
    return this.modify(accountId, roadmapId, async tx => {
      const session = await getSession(tx, roadmapId, id);
      if (session.reviewedOn) throw new ConflictException('Hãy bỏ đánh giá trước khi gỡ buổi học khỏi lịch.');
      await tx.learningSession.delete({ where: { id } });
    });
  }

  private async planReview(tx: Tx, accountId: string, session: LearningSession, input: LearningReview) {
    const today = await this.preferences.getToday(accountId, new Date(), tx);
    const reviewedOn = input.reviewedOn ?? today;
    if (reviewedOn > today) throw new BadRequestException('Ngày thực sự ôn không thể ở tương lai.');
    const reviewedDate = new Date(reviewedOn);
    const previous = await latestReview(tx, session.lessonId);
    if (previous?.reviewedOn && reviewedDate <= previous.reviewedOn) {
      throw new ConflictException('Chọn ngày sau lần đánh giá gần nhất của bài này.');
    }
    const replaced = await tx.learningSession.findFirst({ where: {
      lessonId: session.lessonId, generatedFromId: { not: null }, completed: false, id: { not: session.id },
    } });
    const elapsedDays = previous?.reviewedOn ? daysBetween(previous.reviewedOn, reviewedDate) : 0;
    const state = nextReview(input.quality, stateFrom(previous), elapsedDays);
    const due = addDays(reviewedDate, state.interval);
    const scheduled = await availableReviewDate(tx, session.lessonId, due, replaced?.id);
    return { reviewedDate, state, replaced, scheduled, result: { reviewedOn, dueOn: dateKey(due), scheduledOn: dateKey(scheduled) } };
  }

  previewReview(accountId: string, roadmapId: string, id: string, input: LearningReview): Promise<LearningReviewResult> {
    return this.modify(accountId, roadmapId, async tx => {
      const session = await getSession(tx, roadmapId, id);
      if (session.reviewedOn) throw new ConflictException('Buổi này đã được đánh giá. Hãy bỏ đánh giá trước khi sửa.');
      return (await this.planReview(tx, accountId, session, input)).result;
    });
  }

  rateSession(accountId: string, roadmapId: string, id: string, input: LearningReview): Promise<LearningReviewResult> {
    return this.modify(accountId, roadmapId, async tx => {
      const session = await getSession(tx, roadmapId, id);
      if (session.reviewedOn && session.reviewInterval !== null) {
        const reviewedOn = dateKey(session.reviewedOn);
        if (input.quality !== session.reviewQuality || (input.reviewedOn && input.reviewedOn !== reviewedOn)) {
          throw new ConflictException('Buổi này đã được đánh giá. Hãy bỏ đánh giá trước khi sửa.');
        }
        const next = await tx.learningSession.findUnique({ where: { generatedFromId: id }, select: { date: true } });
        return { reviewedOn, dueOn: dateKey(addDays(session.reviewedOn, session.reviewInterval)), scheduledOn: next && dateKey(next.date) };
      }

      const lesson = await tx.learningLesson.findUniqueOrThrow({ where: { id: session.lessonId }, select: { title: true } });
      const { reviewedDate, state, replaced, scheduled, result } = await this.planReview(tx, accountId, session, input);
      if (replaced) await tx.learningSession.delete({ where: { id: replaced.id } });
      await tx.learningSession.update({ where: { id }, data: {
        completed: true, reviewedOn: reviewedDate, reviewQuality: input.quality, reviewEase: state.ease,
        reviewStreak: state.streak, reviewInterval: state.interval,
        reviewStability: state.stability, reviewDifficulty: state.difficulty,
        replacedReviewDate: replaced?.date,
      } });
      await syncLinkedTaskCompletion(tx, id, true);
      const nextSession = await tx.learningSession.create({
        data: { date: scheduled, lessonId: session.lessonId, generatedFromId: id },
      });
      await createLinkedTask(tx, accountId, nextSession, lesson.title);
      return result;
    });
  }
}
