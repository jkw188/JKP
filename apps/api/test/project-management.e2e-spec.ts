import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, type MilestoneDto, type ProjectDto } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { MilestonesService } from '../src/project-management/milestones.service';

const path = '/projects';
const password = 'valid-us17-test-password';
const fullAccess = [Permission.ProjectRead, Permission.ProjectWrite];
const account = (role: string, permissions: string[]) => ({
  id: randomUUID(), email: `${role}-${randomUUID()}@example.com`, permissions,
});
const owner = account('owner', fullAccess);
const other = account('other', fullAccess);
const viewer = account('viewer', [Permission.ProjectRead]);
const restricted = account('restricted', [Permission.ProjectWrite, Permission.QuarterProjectRead]);
const accounts = [owner, other, viewer, restricted];

describe('US-17 Project Management', () => {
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
    await prisma.user.createMany({
      data: accounts.map(user => ({ ...user, displayName: 'US-17 tester', passwordHash })),
    });
    [ownerCookie, otherCookie, viewerCookie, restrictedCookie] = await Promise.all(accounts.map(async user => {
      const response = await client().post('/auth/login').send({ email: user.email, password }).expect(200);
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

  async function createProject(name: string, input = {}, cookie = ownerCookie): Promise<ProjectDto> {
    const { body } = await client().post(path).set('Cookie', cookie).send({ name, ...input }).expect(201);
    return body;
  }

  async function createMilestone(projectId: string, name: string, input = {}): Promise<MilestoneDto> {
    const { body } = await client().post(`${path}/${projectId}/milestones`).set('Cookie', ownerCookie)
      .send({ name, ...input }).expect(201);
    return body;
  }

  it('TC01 creates, renames, searches and reopens a project with the same ID', async () => {
    const project = await createProject('  JKP ban đầu  ', { description: 'Sprint 03', startDate: '2026-12-01' });
    expect(project).toEqual({
      id: expect.any(String), accountId: owner.id, name: 'JKP ban đầu', description: 'Sprint 03',
      status: 'PLANNED', startDate: '2026-12-01', targetDate: null,
    });
    const route = `${path}/${project.id}`;
    await client().get(route).set('Cookie', ownerCookie).expect(200, { project, milestones: [] });
    const revised = { ...project, name: 'JKP Sprint 03', status: 'ON_HOLD', targetDate: '2026-12-01' };
    await client().patch(route).set('Cookie', ownerCookie)
      .send({ name: 'JKP Sprint 03', status: 'ON_HOLD', targetDate: '2026-12-01' }).expect(200, revised);
    await client().get(path).set('Cookie', ownerCookie).query({ q: ' jkp sprint ', status: 'ON_HOLD' })
      .expect(200, { items: [revised], nextCursor: null });
    await client().get(path).set('Cookie', ownerCookie).query({ q: project.name })
      .expect(200, { items: [], nextCursor: null });
    await client().get(route).set('Cookie', ownerCookie).expect(200, { project: revised, milestones: [] });
    await client().patch(route).set('Cookie', ownerCookie).send({ description: null, targetDate: null })
      .expect(200, { ...revised, description: null, targetDate: null });
  });

  it('TC02–TC04 stores and orders milestones in their project and rejects a mismatched pair', async () => {
    const jkp = await createProject('JKP');
    const gm = await createProject('GM');
    const milestone = await createMilestone(jkp.id, '  Chốt Sprint 03 ', { dueDate: '2026-12-16', description: 'Nghiệm thu' });
    expect(milestone).toMatchObject({ projectId: jkp.id, name: 'Chốt Sprint 03', status: 'PLANNED' });
    const gmMilestone = await createMilestone(gm.id, milestone.name);
    const undated = await createMilestone(jkp.id, 'Chưa đặt hạn');
    const earliest = await createMilestone(jkp.id, 'Ngày sớm nhất', { dueDate: '2026-12-14' });
    const tied = await createMilestone(jkp.id, 'Cùng hạn', { dueDate: '2026-12-15' });
    const updated = { ...milestone, dueDate: '2026-12-15', status: 'COMPLETED' };
    const jkpMilestones = `${path}/${jkp.id}/milestones`;
    const gmMilestones = `${path}/${gm.id}/milestones`;
    await client().patch(`${jkpMilestones}/${milestone.id}`).set('Cookie', ownerCookie)
      .send({ dueDate: updated.dueDate, status: updated.status }).expect(200, updated);
    await client().patch(`${gmMilestones}/${milestone.id}`).set('Cookie', ownerCookie).send({ name: 'Sai dự án' }).expect(404);
    const sameDate = [updated, tied].sort((a, b) => a.id.localeCompare(b.id));
    const expected = [earliest, ...sameDate, undated];
    await client().get(jkpMilestones).set('Cookie', ownerCookie).expect(200, { items: expected });
    await client().get(gmMilestones).set('Cookie', ownerCookie).expect(200, { items: [gmMilestone] });
    await client().get(`${path}/${jkp.id}`).set('Cookie', ownerCookie).expect(200, { project: jkp, milestones: expected });
    const milestones = app.get(MilestonesService);
    await expect(milestones.get(owner.id, jkp.id, milestone.id)).resolves.toEqual(updated);
    await expect(milestones.get(owner.id, gm.id, milestone.id)).rejects.toMatchObject({ status: 404 });
    await client().patch(`${jkpMilestones}/${milestone.id}`).set('Cookie', ownerCookie).send({ dueDate: null })
      .expect(200, { ...updated, dueDate: null });
  });

  it('TC05 returns field errors for wrong dates, dates out of order, empty names and invalid status', async () => {
    const cases: [object, string][] = [
      [{ name: '  ' }, 'name'],
      [{ name: 'JKP', startDate: '2026-02-29' }, 'startDate'],
      [{ name: 'JKP', startDate: '2026-12-10', targetDate: '2026-12-09' }, 'targetDate'],
      [{ name: 'JKP', status: 'DONE' }, 'status'],
    ];
    for (const [input, field] of cases) {
      const { body } = await client().post(path).set('Cookie', ownerCookie).send(input).expect(400);
      expect(body).toMatchObject({ statusCode: 400, field });
    }
    const project = await createProject('Khoảng ngày', { startDate: '2026-12-10', targetDate: '2026-12-15' });
    const route = `${path}/${project.id}`;
    const reversed = await client().patch(route).set('Cookie', ownerCookie).send({ targetDate: '2026-12-09' }).expect(400);
    expect(reversed.body.field).toBe('targetDate');
    const late = await client().patch(route).set('Cookie', ownerCookie).send({ startDate: '2026-12-16' }).expect(400);
    expect(late.body.field).toBe('startDate');
    await client().patch(route).set('Cookie', ownerCookie).send({ accountId: other.id }).expect(400);
    await client().patch(route).set('Cookie', ownerCookie).send({}).expect(400);
    await client().get(route).set('Cookie', ownerCookie).expect(200, { project, milestones: [] });
    const invalidDueDate = await client().post(`${route}/milestones`).set('Cookie', ownerCookie)
      .send({ name: 'Mốc', dueDate: '15/12/2026' }).expect(400);
    expect(invalidDueDate.body.field).toBe('dueDate');
    const invalidStatus = await client().post(`${route}/milestones`).set('Cookie', ownerCookie)
      .send({ name: 'Mốc', status: 'ON_HOLD' }).expect(400);
    expect(invalidStatus.body.field).toBe('status');
  });

  it('TC06 scopes project and milestone reads and writes to the session account', async () => {
    const a = await createProject('Riêng A');
    const b = await createProject('Riêng B', {}, otherCookie);
    const milestone = await createMilestone(a.id, 'Mốc riêng A');
    const route = `${path}/${a.id}`;
    await client().get(path).set('Cookie', otherCookie).expect(200, { items: [b], nextCursor: null });
    await client().get(route).set('Cookie', otherCookie).expect(404);
    await client().patch(route).set('Cookie', otherCookie).send({ name: 'Sai tài khoản' }).expect(404);
    await client().get(`${route}/milestones`).set('Cookie', otherCookie).expect(404);
    await client().post(`${route}/milestones`).set('Cookie', otherCookie).send({ name: 'Sai tài khoản' }).expect(404);
    await client().patch(`${route}/milestones/${milestone.id}`).set('Cookie', otherCookie).send({ status: 'COMPLETED' }).expect(404);
    await client().get(route).set('Cookie', ownerCookie).expect(200, { project: a, milestones: [milestone] });
    await client().get(`${path}/invalid-id`).set('Cookie', ownerCookie).expect(404);
    await client().get(`${path}/${randomUUID()}/milestones`).set('Cookie', ownerCookie).expect(404);
  });

  it('uses session and separate read and write permissions on all routes', async () => {
    const project = await prisma.project.create({ data: { accountId: viewer.id, name: 'Quyền đọc' } });
    const milestone = await prisma.milestone.create({ data: { projectId: project.id, name: 'Mốc chỉ đọc' } });
    const detail = `${path}/${project.id}`;
    const milestones = `${detail}/milestones`;
    const actions = [
      () => client().get(path), () => client().get(detail), () => client().get(milestones),
      () => client().post(path).send({ name: 'Yêu cầu ghi' }),
      () => client().patch(detail).send({ name: 'Yêu cầu ghi' }),
      () => client().post(milestones).send({ name: 'Yêu cầu ghi' }),
      () => client().patch(`${milestones}/${milestone.id}`).send({ name: 'Yêu cầu ghi' }),
    ];
    for (const [index, action] of actions.entries()) {
      await action().expect(401);
      await action().set('Cookie', restrictedCookie).expect(403);
      await action().set('Cookie', viewerCookie).expect(index < 3 ? 200 : 403);
    }
  });

  it('paginates stable results with name and status filters and treats wildcard characters literally', async () => {
    const group = 'Pagination 100%_';
    await prisma.project.createMany({ data: Array.from({ length: 27 }, (_, index) => ({
      name: `${group}${index}`, accountId: owner.id, status: 'IN_PROGRESS',
    })) });
    await createProject('Pagination 100Xx', { status: 'IN_PROGRESS' });
    await createProject(group, { status: 'COMPLETED' });
    await createProject(group, { status: 'IN_PROGRESS' }, otherCookie);
    const query = { q: group, status: 'IN_PROGRESS' };
    const first = await client().get(path).query(query).set('Cookie', ownerCookie).expect(200);
    expect(first.body.items).toHaveLength(25);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await client().get(path).query({ ...query, cursor: first.body.nextCursor }).set('Cookie', ownerCookie).expect(200);
    expect(second.body.items).toHaveLength(2);
    expect(second.body.nextCursor).toBeNull();
    const all = [...first.body.items, ...second.body.items] as ProjectDto[];
    expect(new Set(all.map(project => project.id)).size).toBe(27);
    expect(all.every(project => project.name.startsWith(group) && project.status === 'IN_PROGRESS' && project.accountId === owner.id)).toBe(true);
    await client().get(path).query({ cursor: 'invalid' }).set('Cookie', ownerCookie).expect(400);
  });

  it('rejects one of two concurrent date changes that would create an invalid range together', async () => {
    const project = await createProject('Ngày sửa đồng thời', { startDate: '2026-12-01', targetDate: '2026-12-20' });
    const route = `${path}/${project.id}`;
    const results = await Promise.all([
      client().patch(route).set('Cookie', ownerCookie).send({ startDate: '2026-12-15' }),
      client().patch(route).set('Cookie', ownerCookie).send({ targetDate: '2026-12-05' }),
    ]);
    expect(results.map(result => result.status).sort()).toEqual([200, 400]);
    expect(results.find(result => result.status === 400)?.body.field).toMatch(/^(startDate|targetDate)$/);
    const { body } = await client().get(route).set('Cookie', ownerCookie).expect(200);
    expect(body.project.startDate <= body.project.targetDate).toBe(true);
  });

  it('documents project and milestone contracts in OpenAPI', () => {
    const config = new DocumentBuilder().addCookieAuth('jkp_session', { type: 'apiKey' }, 'session').build();
    const { paths } = SwaggerModule.createDocument(app, config);
    expect(paths[path]).toMatchObject({ get: { responses: { '200': expect.any(Object) } }, post: { responses: { '201': expect.any(Object) } } });
    expect(paths[`${path}/{projectId}`]).toHaveProperty('patch.responses.400.content.application/json.schema.properties.field');
    expect(paths[`${path}/{projectId}/milestones`]).toMatchObject({ get: { responses: { '200': expect.any(Object) } }, post: { responses: { '201': expect.any(Object) } } });
    expect(paths[`${path}/{projectId}/milestones/{milestoneId}`]).toHaveProperty('patch.responses.404');
  });
});
