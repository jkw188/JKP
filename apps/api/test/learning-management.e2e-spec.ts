import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, type LessonDto, type RoadmapDto, type SubjectDto } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const roadmaps = '/learning/roadmaps';
const subjectPath = (id: string) => `/learning/subjects/${id}`;
const lessonPath = (id: string) => `/learning/lessons/${id}`;
const password = 'valid-us08-test-password';
const allPermissions = [Permission.LearningRead, Permission.LearningWrite];
const roles = [allPermissions, allPermissions, [Permission.LearningRead], [Permission.LearningWrite]];
const accounts = roles.map(permissions => ({
  id: randomUUID(), email: `learning-${randomUUID()}@example.com`, permissions,
}));

function progress(completedLessons: number, totalLessons: number, progressPercent: number) {
  return { completedLessons, totalLessons, progressPercent };
}

describe('US-08 Learning Management', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let viewerCookie: string;
  let restrictedCookie: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(user => ({ ...user, displayName: 'US-08 tester', passwordHash })) });
    [ownerCookie, otherCookie, viewerCookie, restrictedCookie] = await Promise.all(accounts.map(async ({ email }) => {
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const cookie: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      return cookie[0].split(';')[0];
    }));
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(user => user.id) } } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  async function createRoadmap(title: string): Promise<RoadmapDto> {
    const { body } = await client().post(roadmaps).set('Cookie', ownerCookie).send({ title }).expect(201);
    return body;
  }

  async function createSubject(roadmapId: string, title: string, position?: number): Promise<SubjectDto> {
    const { body } = await client().post(`${roadmaps}/${roadmapId}/subjects`).set('Cookie', ownerCookie)
      .send({ title, position }).expect(201);
    return body;
  }

  async function createLesson(subjectId: string, title: string, position?: number): Promise<LessonDto> {
    const { body } = await client().post(`${subjectPath(subjectId)}/lessons`).set('Cookie', ownerCookie)
      .send({ title, position }).expect(201);
    return body;
  }

  it('TC01 preserves IDs, titles, descriptions and parent relations, with position and ID ordering', async () => {
    const roadmap = await createRoadmap('  Backend cơ bản  ');
    expect(roadmap).toMatchObject({ title: 'Backend cơ bản', accountId: accounts[0].id, description: null });
    const detail = `${roadmaps}/${roadmap.id}`;
    const renamed = { ...roadmap, title: 'Backend', description: 'Lộ trình tự học' };
    await client().patch(detail).set('Cookie', ownerCookie).send({ title: ' Backend ', description: renamed.description }).expect(200, renamed);

    const prismaSubject = await createSubject(roadmap.id, 'ORM', 4);
    const nestSubject = await createSubject(roadmap.id, 'NestJS');
    expect(nestSubject.position).toBe(5);
    const updated = { ...prismaSubject, title: 'Prisma', description: 'Dữ liệu', position: 5 };
    await client().patch(subjectPath(prismaSubject.id)).set('Cookie', ownerCookie)
      .send({ title: updated.title, description: updated.description, position: updated.position }).expect(200, updated);
    const roadmapResponse = await client().get(detail).set('Cookie', ownerCookie).expect(200);
    const orderedSubjects = [updated, nestSubject].sort((a, b) => a.id.localeCompare(b.id));
    expect(roadmapResponse.body).toEqual({
      ...renamed, progress: progress(0, 0, 0), subjects: orderedSubjects.map(subject => ({ ...subject, progress: progress(0, 0, 0) })),
    });

    const first = await createLesson(prismaSubject.id, 'Quan hệ Prisma', 2);
    const second = await createLesson(prismaSubject.id, 'Migration');
    const tied = await createLesson(prismaSubject.id, 'Truy vấn', 2);
    expect(second.position).toBe(3);
    const revised = { ...second, title: 'Prisma Migrate', description: 'Thực hành', position: 1 };
    await client().patch(lessonPath(second.id)).set('Cookie', ownerCookie)
      .send({ title: revised.title, description: revised.description, position: revised.position }).expect(200, revised);
    const subject = await client().get(subjectPath(prismaSubject.id)).set('Cookie', ownerCookie).expect(200);
    expect(subject.body.lessons).toEqual([revised, ...[first, tied].sort((a, b) => a.id.localeCompare(b.id))]);
    await client().get(subjectPath(nestSubject.id)).set('Cookie', ownerCookie)
      .expect(200, { ...nestSubject, progress: progress(0, 0, 0), lessons: [] });
  });

  it('TC02–TC05 stores notes and calculates weighted progress from current lessons', async () => {
    const roadmap = await createRoadmap('Backend');
    const prismaSubject = await createSubject(roadmap.id, 'Prisma');
    const nestSubject = await createSubject(roadmap.id, 'NestJS');
    const prismaLesson = await createLesson(prismaSubject.id, 'Quan hệ Prisma');
    const nestLesson = await createLesson(nestSubject.id, 'Controller');
    await createLesson(nestSubject.id, 'Service');
    await createLesson(nestSubject.id, 'Guard');

    async function expectRoadmapProgress(expected: ReturnType<typeof progress>) {
      const { body } = await client().get(`${roadmaps}/${roadmap.id}`).set('Cookie', ownerCookie).expect(200);
      expect(body.progress).toEqual(expected);
      const list = await client().get(roadmaps).set('Cookie', ownerCookie).expect(200);
      expect(list.body.items).toContainEqual({ ...roadmap, progress: expected });
      return body;
    }

    const completed = { status: 'COMPLETED', progressNote: 'Đã làm xong bài thực hành' };
    const revised = { ...prismaLesson, ...completed };
    await client().patch(lessonPath(prismaLesson.id)).set('Cookie', ownerCookie).send(completed).expect(200, revised);
    await client().patch(lessonPath(nestLesson.id)).set('Cookie', ownerCookie).send({ status: 'COMPLETED' }).expect(200);
    const prismaDetail = await client().get(subjectPath(prismaSubject.id)).set('Cookie', ownerCookie).expect(200);
    expect(prismaDetail.body).toEqual({ ...prismaSubject, progress: progress(1, 1, 100), lessons: [revised] });
    const nestDetail = await client().get(subjectPath(nestSubject.id)).set('Cookie', ownerCookie).expect(200);
    expect(nestDetail.body.progress).toEqual(progress(1, 3, 33));
    const detail = await expectRoadmapProgress(progress(2, 4, 50));
    expect(detail.subjects.map((subject: SubjectDto & { progress: unknown }) => subject.progress))
      .toEqual([progress(1, 1, 100), progress(1, 3, 33)]);

    await client().patch(lessonPath(prismaLesson.id)).set('Cookie', ownerCookie).send(completed).expect(200, revised);
    await expectRoadmapProgress(progress(2, 4, 50));
    await client().patch(lessonPath(prismaLesson.id)).set('Cookie', ownerCookie).send({ status: 'IN_PROGRESS' })
      .expect(200, { ...revised, status: 'IN_PROGRESS' });
    await expectRoadmapProgress(progress(1, 4, 25));
    await client().patch(lessonPath(prismaLesson.id)).set('Cookie', ownerCookie).send({ status: 'COMPLETED', progressNote: null })
      .expect(200, { ...revised, progressNote: null });
    const newLesson = await createLesson(nestSubject.id, 'Module');
    expect(newLesson).toMatchObject({ status: 'NOT_STARTED', progressNote: null, position: 4 });
    await expectRoadmapProgress(progress(2, 5, 40));
  });

  it('TC06 returns 0/0 and 0% for both levels with no lessons', async () => {
    const roadmap = await createRoadmap('Lộ trình rỗng');
    await client().get(`${roadmaps}/${roadmap.id}`).set('Cookie', ownerCookie)
      .expect(200, { ...roadmap, subjects: [], progress: progress(0, 0, 0) });
    const subject = await createSubject(roadmap.id, 'Môn rỗng');
    await client().get(subjectPath(subject.id)).set('Cookie', ownerCookie)
      .expect(200, { ...subject, lessons: [], progress: progress(0, 0, 0) });
    await client().get(`${roadmaps}/${roadmap.id}`).set('Cookie', ownerCookie)
      .expect(200, { ...roadmap, subjects: [{ ...subject, progress: progress(0, 0, 0) }], progress: progress(0, 0, 0) });
  });

  it('TC07 rejects cross-account access, invalid fields and changing parent IDs', async () => {
    const roadmap = await createRoadmap('Lộ trình riêng');
    const subject = await createSubject(roadmap.id, 'Môn riêng');
    const lesson = await createLesson(subject.id, 'Bài riêng');
    const detail = `${roadmaps}/${roadmap.id}`;
    const foreignActions = [
      client().get(detail),
      client().patch(detail).send({ title: 'Khác' }),
      client().post(`${detail}/subjects`).send({ title: 'Khác' }),
      client().get(subjectPath(subject.id)),
      client().patch(subjectPath(subject.id)).send({ title: 'Khác' }),
      client().post(`${subjectPath(subject.id)}/lessons`).send({ title: 'Khác' }),
      client().patch(lessonPath(lesson.id)).send({ status: 'COMPLETED' }),
    ];
    for (const action of foreignActions) await action.set('Cookie', otherCookie).expect(404);
    await client().get(roadmaps).set('Cookie', otherCookie).expect(200, { items: [] });
    await client().get(subjectPath(randomUUID())).set('Cookie', ownerCookie).expect(404);
    await client().get(`${roadmaps}/invalid-id`).set('Cookie', ownerCookie).expect(404);

    const invalidFields = [
      { title: '   ' }, { status: 'DONE' }, { position: 0 }, { position: -1 },
      { position: 1.5 }, { position: '1' }, { position: 2_147_483_648 },
      { subjectId: randomUUID() }, { progressNote: 4 },
    ];
    for (const input of invalidFields) {
      const response = await client().patch(lessonPath(lesson.id)).set('Cookie', ownerCookie).send(input).expect(400);
      expect(response.body).toMatchObject({ statusCode: 400, field: Object.keys(input)[0] });
    }
    await client().patch(lessonPath(lesson.id)).set('Cookie', ownerCookie).send({}).expect(400);
    await client().patch(subjectPath(subject.id)).set('Cookie', ownerCookie).send({ roadmapId: randomUUID() }).expect(400);
    await client().post(roadmaps).set('Cookie', ownerCookie).send({ title: 'Sai tài khoản', accountId: accounts[1].id }).expect(400);
    await client().post(`${subjectPath(subject.id)}/lessons`).set('Cookie', ownerCookie)
      .send({ title: 'Sai trạng thái', status: 'COMPLETED' }).expect(400);
    await client().get(subjectPath(subject.id)).set('Cookie', ownerCookie)
      .expect(200, { ...subject, progress: progress(0, 1, 0), lessons: [lesson] });
  });

  it('requires a session and separates read and write permissions on all routes', async () => {
    const roadmap = await prisma.learningRoadmap.create({ data: { accountId: accounts[2].id, title: 'Chỉ đọc' } });
    const subject = await prisma.learningSubject.create({ data: { roadmapId: roadmap.id, title: 'Chỉ đọc', position: 1 } });
    const lesson = await prisma.learningLesson.create({ data: { subjectId: subject.id, title: 'Chỉ đọc', position: 1 } });
    const detail = `${roadmaps}/${roadmap.id}`;
    const actions = [
      () => client().get(roadmaps), () => client().get(detail), () => client().get(subjectPath(subject.id)),
      () => client().post(roadmaps).send({ title: 'Yêu cầu ghi' }),
      () => client().patch(detail).send({ title: 'Yêu cầu ghi' }),
      () => client().post(`${detail}/subjects`).send({ title: 'Yêu cầu ghi' }),
      () => client().patch(subjectPath(subject.id)).send({ title: 'Yêu cầu ghi' }),
      () => client().post(`${subjectPath(subject.id)}/lessons`).send({ title: 'Yêu cầu ghi' }),
      () => client().patch(lessonPath(lesson.id)).send({ status: 'COMPLETED' }),
    ];
    for (const [index, action] of actions.entries()) {
      await action().expect(401);
      await action().set('Cookie', restrictedCookie).expect(403);
      await action().set('Cookie', viewerCookie).expect(index < 3 ? 200 : 403);
    }
  });

  it('places simultaneous appends at consecutive positions for each parent', async () => {
    const roadmap = await createRoadmap('Tạo đồng thời');
    await createSubject(roadmap.id, 'Môn đầu', 2);
    const subjects = await Promise.all(['A', 'B', 'C'].map(title => createSubject(roadmap.id, title)));
    expect(subjects.map(subject => subject.position).sort()).toEqual([3, 4, 5]);
    const subjectId = subjects[0].id;
    await createLesson(subjectId, 'Bài đầu', 4);
    const lessons = await Promise.all(['D', 'E', 'F'].map(title => createLesson(subjectId, title)));
    expect(lessons.map(lesson => lesson.position).sort()).toEqual([5, 6, 7]);
  });

  it('documents response contracts, session and validation in OpenAPI', () => {
    const config = new DocumentBuilder().addCookieAuth('jkp_session', { type: 'apiKey' }, 'session').build();
    const { paths } = SwaggerModule.createDocument(app, config);
    expect(paths[roadmaps].get).toHaveProperty('security', [{ session: [] }]);
    expect(paths[roadmaps].post).toHaveProperty('responses.201');
    expect(paths[`${roadmaps}/{roadmapId}`].get).toHaveProperty('responses.200.content.application/json.schema.properties.subjects');
    expect(paths[`${roadmaps}/{roadmapId}/subjects`].post).toHaveProperty('responses.201');
    expect(paths['/learning/subjects/{subjectId}'].get).toHaveProperty('responses.200.content.application/json.schema.properties.lessons');
    expect(paths['/learning/subjects/{subjectId}/lessons'].post).toHaveProperty('responses.201');
    const patch = paths['/learning/lessons/{lessonId}'].patch;
    expect(patch).toHaveProperty('responses.400.content.application/json.schema.properties.field');
    expect(patch).toHaveProperty('responses.404');
    expect(patch).toHaveProperty('requestBody.content.application/json.schema.properties.status.enum', ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']);
  });
});
