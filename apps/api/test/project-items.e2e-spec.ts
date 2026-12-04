import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  deliverableDtoSchema, Permission, projectTaskDtoSchema, type DeliverableDto, type ProjectTaskDto,
} from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { ProjectItemsService } from '../src/project-management/project-items.service';

const password = 'valid-us18-test-password';
const projectAccess = [Permission.ProjectRead, Permission.ProjectWrite];
const account = (role: string, permissions: string[]) => ({
  id: randomUUID(), email: `us18-${role}-${randomUUID()}@example.com`, permissions,
});
const owner = account('owner', [...projectAccess, Permission.TaskAssignmentRead, Permission.TaskAssignmentWrite]);
const other = account('other', projectAccess);
const viewer = account('viewer', [Permission.ProjectRead]);
const restricted = account('restricted', [Permission.ProjectWrite]);
const accounts = [owner, other, viewer, restricted];

describe('US-18 Project tasks and deliverables', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let viewerCookie: string;
  let restrictedCookie: string;
  let projectId: string;
  let otherProjectId: string;
  let milestoneId: string;
  let secondMilestoneId: string;
  let foreignMilestoneId: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(user => ({ ...user, displayName: 'US-18 tester', passwordHash })) });
    [ownerCookie, otherCookie, viewerCookie, restrictedCookie] = await Promise.all(accounts.map(async user => {
      const response = await client().post('/auth/login').send({ email: user.email, password }).expect(200);
      const cookie: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      return cookie[0].split(';')[0];
    }));
    projectId = await createProject('JKP');
    otherProjectId = await createProject('GM');
    [milestoneId, secondMilestoneId, foreignMilestoneId] = await Promise.all([
      createMilestone(projectId, 'm1'), createMilestone(projectId, 'm2'), createMilestone(otherProjectId, 'm3'),
    ]);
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

  function collection(kind: 'tasks' | 'deliverables', parentId = projectId) {
    return `/projects/${parentId}/${kind}`;
  }

  async function createProject(name: string, cookie = ownerCookie): Promise<string> {
    const { body } = await client().post('/projects').set('Cookie', cookie).send({ name }).expect(201);
    return body.id;
  }

  async function createMilestone(parentId: string, name: string): Promise<string> {
    const { body } = await client().post(`/projects/${parentId}/milestones`).set('Cookie', ownerCookie).send({ name }).expect(201);
    return body.id;
  }

  async function createTask(title: string, input = {}) {
    const { body } = await client().post(collection('tasks')).set('Cookie', ownerCookie).send({ title, ...input }).expect(201);
    return projectTaskDtoSchema.parse(body);
  }

  async function createDeliverable(title: string, input = {}, parentId = projectId, cookie = ownerCookie) {
    const { body } = await client().post(collection('deliverables', parentId)).set('Cookie', cookie).send({ title, ...input }).expect(201);
    return deliverableDtoSchema.parse(body);
  }

  it('TC01 creates a task with a past due date and reopens it after a status update', async () => {
    const task = await createTask('  Hoàn tất FRS  ', { description: 'Sprint 03', dueDate: '2020-02-29', milestoneId });
    expect(task).toEqual({
      id: expect.any(String), projectId, title: 'Hoàn tất FRS', description: 'Sprint 03',
      dueDate: '2020-02-29', milestoneId, status: 'TODO',
    });
    const updated = { ...task, status: 'DONE' };
    const path = `${collection('tasks')}/${task.id}`;
    await client().patch(path).set('Cookie', ownerCookie).send({ status: 'DONE' }).expect(200, updated);
    await client().get(path).set('Cookie', ownerCookie).expect(200, updated);
    await client().get(collection('tasks')).set('Cookie', ownerCookie)
      .query({ status: 'DONE', milestoneId }).expect(200, { items: [updated], nextCursor: null });
  });

  it('TC02 creates a deliverable without a milestone and filters by its revised status', async () => {
    const deliverable = await createDeliverable('FRS Sprint 03');
    expect(deliverable).toMatchObject({ projectId, status: 'PLANNED', milestoneId: null, dueDate: null, description: null });
    const updated = { ...deliverable, status: 'DELIVERED', dueDate: '2026-12-15' };
    const path = `${collection('deliverables')}/${deliverable.id}`;
    await client().patch(path).set('Cookie', ownerCookie)
      .send({ dueDate: updated.dueDate, status: updated.status }).expect(200, updated);
    await client().get(path).set('Cookie', ownerCookie).expect(200, updated);
    await client().get(collection('deliverables')).set('Cookie', ownerCookie)
      .query({ status: 'PLANNED' }).expect(200, { items: [], nextCursor: null });
    await client().get(collection('deliverables')).set('Cookie', ownerCookie)
      .query({ status: 'DELIVERED' }).expect(200, { items: [updated], nextCursor: null });
  });

  it.each(['tasks', 'deliverables'] as const)('TC03–TC04 changes and clears a milestone within the project for %s', async kind => {
    const item = kind === 'tasks'
      ? await createTask('Đổi mốc', { milestoneId }) : await createDeliverable('Đổi mốc', { milestoneId });
    const route = collection(kind);
    const detail = `${route}/${item.id}`;
    const moved = { ...item, milestoneId: secondMilestoneId };
    await client().patch(detail).set('Cookie', ownerCookie).send({ milestoneId: secondMilestoneId }).expect(200, moved);
    await client().get(route).set('Cookie', ownerCookie).query({ milestoneId: secondMilestoneId })
      .expect(200, { items: [moved], nextCursor: null });
    await client().patch(detail).set('Cookie', ownerCookie).send({ milestoneId: foreignMilestoneId }).expect(404);
    await client().post(route).set('Cookie', ownerCookie).send({ title: 'Sai mốc', milestoneId: foreignMilestoneId }).expect(404);
    await client().get(route).set('Cookie', ownerCookie).query({ milestoneId: foreignMilestoneId }).expect(404);
    const otherDetail = `${collection(kind, otherProjectId)}/${item.id}`;
    await client().get(otherDetail).set('Cookie', ownerCookie).expect(404);
    await client().patch(otherDetail).set('Cookie', ownerCookie).send({ title: 'Sai dự án' }).expect(404);
    await client().get(detail).set('Cookie', ownerCookie).expect(200, moved);
    await client().patch(detail).set('Cookie', ownerCookie).send({ milestoneId: null }).expect(200, { ...item, milestoneId: null });
    await client().get(route).set('Cookie', ownerCookie).query({ milestoneId: secondMilestoneId })
      .expect(200, { items: [], nextCursor: null });
  });

  it('TC05 resolves the evidence parent by deliverable ID and session account', async () => {
    const first = await createDeliverable('Đầu ra JKP');
    const second = await createDeliverable('Đầu ra GM', {}, otherProjectId);
    const service = app.get(ProjectItemsService);
    await expect(service.getDeliverableForEvidence(owner.id, first.id)).resolves.toEqual(first);
    await expect(service.getDeliverableForEvidence(owner.id, second.id)).resolves.toEqual(second);
    await expect(service.getDeliverableForEvidence(other.id, first.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.getDeliverableForEvidence(owner.id, randomUUID())).rejects.toMatchObject({ status: 404 });
  });

  it('TC06 updates a project task while preserving the matching personal task', async () => {
    const title = 'Việc cùng tên';
    const priorityGroup = 'IMPORTANT_URGENT';
    const personal = await client().post('/task-assignments').set('Cookie', ownerCookie).send({ title, priorityGroup }).expect(201);
    const task = await createTask(title);
    await client().patch(`${collection('tasks')}/${task.id}`).set('Cookie', ownerCookie)
      .send({ status: 'DONE' }).expect(200, { ...task, status: 'DONE' });
    await client().get('/task-assignments').set('Cookie', ownerCookie)
      .query({ priorityGroup }).expect(200, { items: [personal.body], nextCursor: null });
  });

  it('TC07 rejects cross-account requests and returns field errors for invalid input', async () => {
    const deliverable = await createDeliverable('Đầu ra riêng');
    const route = collection('deliverables');
    const detail = `${route}/${deliverable.id}`;
    await client().get(route).set('Cookie', otherCookie).expect(404);
    await client().post(route).set('Cookie', otherCookie).send({ title: 'Sai tài khoản' }).expect(404);
    await client().get(detail).set('Cookie', otherCookie).expect(404);
    await client().patch(detail).set('Cookie', otherCookie).send({ title: 'Sai tài khoản' }).expect(404);
    for (const [input, field] of [
      [{ title: ' ' }, 'title'],
      [{ title: 'FRS', dueDate: '2026-02-29' }, 'dueDate'],
      [{ title: 'FRS', status: 'DONE' }, 'status'],
      [{ title: 'FRS', milestoneId: 'invalid' }, 'milestoneId'],
    ] as const) {
      const { body } = await client().post(route).set('Cookie', ownerCookie).send(input).expect(400);
      expect(body).toMatchObject({ statusCode: 400, field });
    }
    const task = await createTask('Kiểm tra dữ liệu');
    const taskRoute = `${collection('tasks')}/${task.id}`;
    const { body } = await client().patch(taskRoute).set('Cookie', ownerCookie).send({ status: 'DELIVERED' }).expect(400);
    expect(body.field).toBe('status');
    await client().patch(taskRoute).set('Cookie', ownerCookie).send({ projectId: otherProjectId }).expect(400);
    await client().patch(taskRoute).set('Cookie', ownerCookie).send({}).expect(400);
    await client().get(taskRoute).set('Cookie', ownerCookie).expect(200, task);
    await client().get(`${route}/${randomUUID()}`).set('Cookie', ownerCookie).expect(404);
  });

  it.each(['tasks', 'deliverables'] as const)('requires session and applicable read or write permissions for %s', async kind => {
    const project = await prisma.project.create({ data: { accountId: viewer.id, name: 'Chỉ đọc' } });
    const data = { title: 'Chỉ đọc', projectId: project.id };
    const item = kind === 'tasks' ? await prisma.projectTask.create({ data }) : await prisma.deliverable.create({ data });
    const route = collection(kind, project.id);
    const detail = `${route}/${item.id}`;
    const actions = [
      () => client().get(route), () => client().get(detail),
      () => client().post(route).send({ title: 'Tạo' }), () => client().patch(detail).send({ title: 'Sửa' }),
    ];
    for (const [index, action] of actions.entries()) {
      await action().expect(401);
      await action().set('Cookie', restrictedCookie).expect(403);
      await action().set('Cookie', viewerCookie).expect(index < 2 ? 200 : 403);
    }
  });

  it.each(['tasks', 'deliverables'] as const)('passes date ties and undated rows across cursor boundaries for %s', async kind => {
    const parentId = await createProject('Phân trang');
    const selectedMilestone = await createMilestone(parentId, 'Mốc phân trang');
    const entry = { title: 'Kiểm tra phân trang', projectId: parentId, milestoneId: selectedMilestone, status: 'IN_PROGRESS' as const };
    const data = [
      { ...entry, dueDate: new Date('2026-12-01') },
      ...Array.from({ length: 26 }, () => ({ ...entry, dueDate: new Date('2026-12-02') })),
      ...Array.from({ length: 26 }, () => ({ ...entry, dueDate: null })),
    ];
    const rows = kind === 'tasks' ? await prisma.projectTask.createManyAndReturn({ data }) : await prisma.deliverable.createManyAndReturn({ data });
    if (kind === 'tasks') await prisma.projectTask.create({ data: { ...entry, status: 'TODO' } });
    else await prisma.deliverable.create({ data: { ...entry, milestoneId: null } });
    const expectedIds = rows.sort((a, b) =>
      (a.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
      a.id.localeCompare(b.id)).map(row => row.id);
    const route = collection(kind, parentId);
    const filters = { status: 'IN_PROGRESS', milestoneId: selectedMilestone };
    const first = await client().get(route).set('Cookie', ownerCookie).query(filters).expect(200);
    const second = await client().get(route).set('Cookie', ownerCookie).query({ ...filters, cursor: first.body.nextCursor }).expect(200);
    const third = await client().get(route).set('Cookie', ownerCookie).query({ ...filters, cursor: second.body.nextCursor }).expect(200);
    expect([first.body.items.length, second.body.items.length, third.body.items.length]).toEqual([25, 25, 3]);
    expect(third.body.nextCursor).toBeNull();
    const all: (ProjectTaskDto | DeliverableDto)[] = [...first.body.items, ...second.body.items, ...third.body.items];
    expect(all.map(item => item.id)).toEqual(expectedIds);
    const invalid = await client().get(route).set('Cookie', ownerCookie).query({ cursor: `2026-02-29~${all[0].id}` }).expect(400);
    expect(invalid.body.field).toBe('cursor');
  });

  it('enforces same-project milestones in PostgreSQL and merges concurrent partial updates', async () => {
    const task = await createTask('Ghi đồng thời', { milestoneId });
    await expect(prisma.projectTask.update({ where: { id: task.id }, data: { milestoneId: foreignMilestoneId } }))
      .rejects.toMatchObject({ code: 'P2003' });
    await expect(prisma.deliverable.create({ data: { title: 'Sai mốc', projectId, milestoneId: foreignMilestoneId } }))
      .rejects.toMatchObject({ code: 'P2003' });
    const route = `${collection('tasks')}/${task.id}`;
    await Promise.all([
      client().patch(route).set('Cookie', ownerCookie).send({ milestoneId: null }).expect(200),
      client().patch(route).set('Cookie', ownerCookie).send({ status: 'IN_PROGRESS', dueDate: '2026-12-31' }).expect(200),
    ]);
    await client().get(route).set('Cookie', ownerCookie)
      .expect(200, { ...task, milestoneId: null, status: 'IN_PROGRESS', dueDate: '2026-12-31' });
  });

  it('documents the collection and detail contracts in OpenAPI', () => {
    const config = new DocumentBuilder().addCookieAuth('jkp_session', { type: 'apiKey' }, 'session').build();
    const { paths } = SwaggerModule.createDocument(app, config);
    for (const [kind, id] of [['tasks', 'taskId'], ['deliverables', 'deliverableId']]) {
      const path = `/projects/{projectId}/${kind}`;
      expect(paths[path]).toHaveProperty('get.responses.200');
      expect(paths[path]).toHaveProperty('post.responses.201');
      expect(paths[`${path}/{${id}}`]).toHaveProperty('get.responses.200');
      expect(paths[`${path}/{${id}}`]).toHaveProperty('patch.responses.400.content.application/json.schema.properties.field');
    }
  });
});
