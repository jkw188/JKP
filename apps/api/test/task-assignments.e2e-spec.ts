import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  defaultTaskPageSize, Permission, taskPriorityGroupSchema, type TaskAssignmentDto, type TaskAssignmentPage,
  type TaskAssignmentSummary, type TaskPriorityGroup,
} from '@jkp/contracts';
import request from 'supertest';
import { TaskAssignmentsService } from '../src/action-management/task-assignments.service';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const path = '/task-assignments';
const [urgent, important, lessImportant, neither] = taskPriorityGroupSchema.options;
const password = 'valid-task-test-password';
const permissions = [Permission.TaskAssignmentRead, Permission.TaskAssignmentWrite];
const account = (role: string, grants: string[]) => ({
  id: randomUUID(), email: `${role}-${randomUUID()}@example.com`, permissions: grants,
});
const owner = account('owner', permissions);
const other = account('other', permissions);
const viewer = account('viewer', [Permission.TaskAssignmentRead]);
const restricted = account('restricted', []);
const accounts = [owner, other, viewer, restricted];

describe('US-03', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let viewerCookie: string;
  let restrictedCookie: string;
  let secondOwnerCookie: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({
      data: accounts.map(user => ({ ...user, displayName: 'US-03 tester', passwordHash })),
    });
    [ownerCookie, otherCookie, viewerCookie, restrictedCookie, secondOwnerCookie] =
      await Promise.all([...accounts, owner].map(async user => {
        const response = await client().post('/auth/login').send({ email: user.email, password }).expect(200);
        const cookie: unknown = response.headers['set-cookie'];
        if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
        return cookie[0].split(';')[0];
      }));
  });

  beforeEach(async () => {
    await prisma?.taskAssignment.deleteMany({ where: { accountId: { in: [owner.id, other.id] } } });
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

  async function create(
    title: string, priorityGroup: TaskPriorityGroup = urgent, dueDate?: string, cookie = ownerCookie,
  ): Promise<TaskAssignmentDto> {
    const response = await client().post(path).set('Cookie', cookie).send({ title, priorityGroup, dueDate }).expect(201);
    return response.body;
  }

  async function list(priorityGroup: TaskPriorityGroup, query = {}, cookie = ownerCookie): Promise<TaskAssignmentPage> {
    const response = await client().get(path).set('Cookie', cookie).query({ priorityGroup, ...query }).expect(200);
    return response.body;
  }

  async function summary(cookie = ownerCookie): Promise<TaskAssignmentSummary> {
    const response = await client().get(`${path}/summary`).set('Cookie', cookie).expect(200);
    return response.body;
  }

  it('TC01–TC02 creates tasks in four groups, edits and moves them while preserving omitted fields', async () => {
    for (const group of taskPriorityGroupSchema.options) {
      expect(await list(group)).toEqual({ items: [], nextCursor: null });
    }
    const first = await create('  Nội dung ban đầu  ', urgent, '2026-12-02');
    expect(first).toEqual({
      id: expect.any(String), title: 'Nội dung ban đầu', priorityGroup: urgent, dueDate: '2026-12-02', completedAt: null,
    });
    expect(await list(urgent)).toEqual({ items: [first], nextCursor: null });
    const next = await create('Task quan trọng', important);
    expect(next.dueDate).toBeNull();
    for (const group of [lessImportant, neither]) {
      const task = await create('Nội dung công việc', group, '2026-12-03');
      expect((await list(group)).items).toEqual([task]);
    }
    const edited = { ...first, title: 'Nội dung mới' };
    await client().patch(`${path}/${first.id}`).set('Cookie', ownerCookie).send({ title: edited.title }).expect(200, edited);
    const moved = { ...edited, priorityGroup: important };
    await client().patch(`${path}/${first.id}`).set('Cookie', ownerCookie)
      .send({ priorityGroup: important }).expect(200, moved);
    expect((await list(urgent)).items).toEqual([]);
    expect((await list(important)).items).toEqual(expect.arrayContaining([moved, next]));
    const cleared = { ...moved, dueDate: null };
    await client().patch(`${path}/${first.id}`).set('Cookie', ownerCookie).send({ dueDate: null }).expect(200, cleared);
    expect((await list(important)).items).toContainEqual(cleared);
  });

  it('TC03–TC04 adds a fifteenth task, moves a sixteenth and counts rows across pages', async () => {
    await Promise.all(Array.from({ length: 14 }, (_, index) => create(`Task ${index + 1}`, urgent, '2000-01-01')));
    const fifteenth = await create('Task 15', urgent, '2000-01-01');
    const fromOtherGroup = await create('Task 16', neither, '2000-01-01');
    const sixteenth = { ...fromOtherGroup, priorityGroup: urgent };
    await client().patch(`${path}/${sixteenth.id}`).set('Cookie', ownerCookie)
      .send({ priorityGroup: urgent }).expect(200, sixteenth);

    const firstPage = await list(urgent);
    expect(firstPage.items).toHaveLength(defaultTaskPageSize);
    expect(firstPage.nextCursor).toEqual(expect.any(String));
    expect(await summary()).toMatchObject({ totalOpen: 16, overdueOpen: 16 });
    const secondPage = await list(urgent, { cursor: firstPage.nextCursor });
    expect(secondPage.items).toHaveLength(2);
    expect(secondPage.nextCursor).toBeNull();
    const allTasks = [...firstPage.items, ...secondPage.items];
    expect(new Set(allTasks.map(task => task.id)).size).toBe(16);
    expect(allTasks).toEqual(expect.arrayContaining([fifteenth, sixteenth]));
    expect((await list(neither)).items).toEqual([]);

    const page = await list(urgent, { pageSize: 1 });
    await client().put(`${path}/${page.items[0].id}/completion`).set('Cookie', ownerCookie).expect(200);
    const remaining = await list(urgent, { cursor: page.nextCursor, pageSize: 100 });
    expect(remaining.items).toHaveLength(15);
    expect(remaining.nextCursor).toBeNull();
  });

  it('TC05–TC06 counts only open tasks before today and updates both counters on completion', async () => {
    const { asOfDate } = await summary();
    const today = new Date(asOfDate).getTime();
    const yesterday = new Date(today - 86_400_000).toISOString().slice(0, 10);
    const tomorrow = new Date(today + 86_400_000).toISOString().slice(0, 10);
    const late = await create('Hạn hôm qua', urgent, yesterday);
    await create('Hạn hôm nay', important, asOfDate);
    await create('Không có hạn', neither);
    expect(await summary()).toEqual({ totalOpen: 3, overdueOpen: 1, asOfDate });

    await client().put(`${path}/${late.id}/completion`).set('Cookie', ownerCookie).expect(200);
    expect(await summary()).toEqual({ totalOpen: 2, overdueOpen: 0, asOfDate });
    expect((await list(urgent)).items).toEqual([]);

    await create('Hạn ngày mai', lessImportant, tomorrow);
    expect(await summary()).toEqual({ totalOpen: 3, overdueOpen: 0, asOfDate });
  });

  it('TC07 lets simultaneous completions agree on one timestamp and rejects later edits and moves', async () => {
    const task = await create('Task để hoàn thành', urgent, '2026-12-01');
    const taskPath = `${path}/${task.id}`;
    const [first, second] = await Promise.all([ownerCookie, secondOwnerCookie].map(cookie =>
      client().put(`${taskPath}/completion`).set('Cookie', cookie).expect(200)));
    expect(first.body).toEqual({ ...task, completedAt: expect.any(String) });
    expect(second.body).toEqual(first.body);
    const stored = await prisma.taskAssignment.findUniqueOrThrow({ where: { id: task.id } });
    expect(stored.completedAt?.toISOString()).toBe(first.body.completedAt);
    await client().put(`${taskPath}/completion`).set('Cookie', ownerCookie).expect(200, first.body);
    await client().patch(taskPath).set('Cookie', secondOwnerCookie).send({ title: 'Sửa sau khi đóng' }).expect(409);
    await client().patch(taskPath).set('Cookie', secondOwnerCookie).send({ priorityGroup: important }).expect(409);
  });

  it('TC08 applies session, permissions and account scope to reads and writes', async () => {
    const owned = await create('Chỉ tài khoản sở hữu thấy');
    const foreign = await create('Task của tài khoản khác', urgent, '2000-01-01', otherCookie);
    const taskPath = `${path}/${owned.id}`;
    await client().get(`${path}/summary`).expect(401);
    await client().get(path).query({ priorityGroup: urgent }).set('Cookie', restrictedCookie).expect(403);
    expect(await summary(viewerCookie)).toMatchObject({ totalOpen: 0 });
    await client().post(path).set('Cookie', viewerCookie).send({ title: 'Chỉ đọc', priorityGroup: urgent }).expect(403);
    await client().patch(taskPath).set('Cookie', viewerCookie).send({ title: 'Chỉ đọc' }).expect(403);
    await client().put(`${taskPath}/completion`).set('Cookie', viewerCookie).expect(403);
    await client().patch(taskPath).set('Cookie', otherCookie).send({ title: 'Sửa chéo' }).expect(404);
    await client().put(`${taskPath}/completion`).set('Cookie', otherCookie).expect(404);
    await client().patch(`${path}/${randomUUID()}`).set('Cookie', ownerCookie).send({ title: 'Task không tồn tại' }).expect(404);
    expect((await list(urgent, {}, otherCookie)).items).toEqual([foreign]);
    expect((await list(urgent)).items).toEqual([owned]);
    expect(await summary()).toMatchObject({ totalOpen: 1, overdueOpen: 0 });
    expect(await summary(otherCookie)).toMatchObject({ totalOpen: 1, overdueOpen: 1 });
  });

  it('TC09 counts a due date as overdue from midnight in Asia/Ho_Chi_Minh', async () => {
    await create('Task tại ranh giới ngày', urgent, '2026-12-02');
    const service = app.get(TaskAssignmentsService);
    expect(await service.summary(owner.id, new Date('2026-12-02T16:59:59.999Z')))
      .toEqual({ totalOpen: 1, overdueOpen: 0, asOfDate: '2026-12-02' });
    expect(await service.summary(owner.id, new Date('2026-12-02T17:00:00.000Z')))
      .toEqual({ totalOpen: 1, overdueOpen: 1, asOfDate: '2026-12-03' });
  });

  it('rejects invalid fields and pagination without writing', async () => {
    const input = { title: 'Task hợp lệ', priorityGroup: urgent };
    for (const [field, value] of [['title', '  '], ['priorityGroup', 'UNKNOWN'], ['dueDate', '2026-02-30']]) {
      await client().post(path).set('Cookie', ownerCookie).send({ ...input, [field]: value }).expect(400)
        .expect(({ body }) => expect(body.field).toBe(field));
    }
    await client().post(path).set('Cookie', ownerCookie).send({ ...input, accountId: other.id }).expect(400);
    expect(await summary()).toMatchObject({ totalOpen: 0 });
    for (const query of [{}, { priorityGroup: urgent, pageSize: 101 }, { priorityGroup: urgent, cursor: 'invalid' }]) {
      await client().get(path).set('Cookie', ownerCookie).query(query).expect(400);
    }
    const task = await create(input.title);
    await client().patch(`${path}/${task.id}`).set('Cookie', ownerCookie).send({}).expect(400);
    await client().patch(`${path}/${task.id}`).set('Cookie', ownerCookie).send({ dueDate: '02/12/2026' }).expect(400);
    expect((await list(urgent)).items).toEqual([task]);
  });

  it('lists completed tasks with pagination and restores them back to open', async () => {
    const first = await create('Task hoàn thành 1', urgent, '2026-12-01');
    const second = await create('Task hoàn thành 2', important);
    const otherTask = await create('Task tài khoản khác', urgent, undefined, otherCookie);
    await client().put(`${path}/${first.id}/completion`).set('Cookie', ownerCookie).expect(200);
    await client().put(`${path}/${second.id}/completion`).set('Cookie', ownerCookie).expect(200);
    await client().put(`${path}/${otherTask.id}/completion`).set('Cookie', otherCookie).expect(200);

    const firstPage = await client().get(`${path}/completed`).set('Cookie', ownerCookie).query({ pageSize: 1 }).expect(200);
    expect(firstPage.body.total).toBe(2);
    expect(firstPage.body.items).toHaveLength(1);
    expect(firstPage.body.nextCursor).toEqual(expect.any(String));

    const secondPage = await client().get(`${path}/completed`).set('Cookie', ownerCookie)
      .query({ pageSize: 1, cursor: firstPage.body.nextCursor }).expect(200);
    expect(secondPage.body.total).toBe(2);
    expect(secondPage.body.items).toHaveLength(1);
    expect(secondPage.body.nextCursor).toBeNull();
    expect([...firstPage.body.items, ...secondPage.body.items].map((t: TaskAssignmentDto) => t.id))
      .toEqual(expect.arrayContaining([first.id, second.id]));

    await client().delete(`${path}/${first.id}/completion`).set('Cookie', viewerCookie).expect(403);
    await client().delete(`${path}/${otherTask.id}/completion`).set('Cookie', ownerCookie).expect(404);
    const restored = await client().delete(`${path}/${first.id}/completion`).set('Cookie', ownerCookie).expect(200);
    expect(restored.body).toEqual({ ...first, completedAt: null });
    expect((await list(urgent)).items).toEqual([first]);

    const afterRestore = await client().get(`${path}/completed`).set('Cookie', ownerCookie).expect(200);
    expect(afterRestore.body.total).toBe(1);
    expect(afterRestore.body.items.map((t: TaskAssignmentDto) => t.id)).toEqual([second.id]);
  });

  it('publishes board, summary and mutation endpoints in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    expect(document.paths[path]?.get?.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'priorityGroup', in: 'query', required: true }),
      expect.objectContaining({ name: 'cursor', in: 'query', required: false }),
      expect.objectContaining({ name: 'pageSize', in: 'query', required: false }),
    ]));
    expect(document.paths[path]?.post?.responses).toHaveProperty('201');
    expect(document.paths[`${path}/summary`]?.get?.responses).toHaveProperty('200');
    expect(document.paths[`${path}/completed`]?.get?.responses).toHaveProperty('200');
    expect(document.paths[`${path}/{id}`]?.patch?.responses).toHaveProperty('409');
    expect(document.paths[`${path}/{id}/completion`]?.put?.responses).toHaveProperty('200');
    expect(document.paths[`${path}/{id}/completion`]?.delete?.responses).toHaveProperty('200');
  });
});
