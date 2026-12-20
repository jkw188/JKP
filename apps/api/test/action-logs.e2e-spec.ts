import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  actionLogPageSize, applicationDate, Permission, type ActionLogCreate, type ActionLogDto, type ActionLogList,
} from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { UserPreferencesService } from '../src/user-preferences/user-preferences.service';

const password = 'valid-action-log-test-password';
const write = [Permission.ActionPlanRead, Permission.ActionPlanWrite, Permission.ActionLogRead, Permission.ActionLogWrite];
const read = [Permission.ActionPlanRead, Permission.ActionLogRead];
const accounts = [write, write, read, [Permission.ActionPlanRead]].map(permissions => {
  const id = randomUUID();
  return { id, email: `log-${id}@example.com`, displayName: 'US-07 tester', permissions };
});
const [owner, other] = accounts;
const bookDate = '2026-11-09';
const route = '/action-logs';
const projectIds = new Map<string, string>();
const bookLog = (actionId: string, changes: Partial<ActionLogCreate> = {}): ActionLogCreate => ({
  actionId, clientRequestId: randomUUID(), logDate: bookDate, category: 'BOOK',
  title: 'Tựa sách', content: 'Ghi ý chính chương 1', source: 'https://example.com/chuong-1',
  note: 'Đọc lại phần tổng kết', ...changes,
});

describe('US-07', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let readerCookie: string;
  let restrictedCookie: string;
  const client = () => request(app.getHttpServer());

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(user => ({ ...user, passwordHash })) });
    await prisma.trackingStatus.create({
      data: { accountId: owner.id, code: 'PARTIAL', label: 'Một phần', color: 'amber' },
    });
    const today = new Date(applicationDate());
    for (const account of [owner, other]) {
      const period = await prisma.planPeriod.create({ data: {
        accountId: account.id, periodType: 'QUARTER', label: 'Quý hiện tại',
        startDate: today, endDate: new Date(+today + 89 * 86_400_000),
      } });
      const project = await prisma.quarterProject.create({ data: {
        accountId: account.id, quarterPeriodId: period.id,
      } });
      projectIds.set(account.id, project.id);
    }
    [ownerCookie, otherCookie, readerCookie, restrictedCookie] = await Promise.all(accounts.map(async user => {
      const response = await client().post('/auth/login').send({ email: user.email, password }).expect(200);
      const cookie: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      return cookie[0].split(';')[0];
    }));
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(({ id }) => id) } } });
    } finally {
      await app?.close();
    }
  });

  async function action(accountId = owner.id, registered = true) {
    const field = await prisma.actionField.create({ data: { accountId, name: 'Học tập' } });
    const item = await prisma.action.create({ data: { accountId, fieldId: field.id, name: 'Đọc sách' } });
    if (registered) {
      const quarterProjectId = projectIds.get(accountId);
      await prisma.actionLogRegistration.create({
        data: {
          accountId,
          actionId: item.id,
          quarterProjectId,
          ...(quarterProjectId ? { quarterLinks: { create: { quarterProjectId } } } : {}),
        },
      });
    }
    return item;
  }

  const create = (input: ActionLogCreate, cookie = ownerCookie) => client().post(route).set('Cookie', cookie).send(input);
  const list = (query: object, cookie = ownerCookie) => client().get(route).query(query).set('Cookie', cookie);

  it('TC01–TC02 saves the workbook fields and applies inclusive filters after editing the day and category', async () => {
    const item = await action();
    const input = bookLog(item.id, { title: '  Tựa sách  ', content: '  Ghi ý chính chương 1  ' });
    const { body: log }: { body: ActionLogDto } = await create(input).expect(201);
    expect(log).toEqual({
      id: expect.any(String), actionId: item.id, actionName: item.name, logDate: input.logDate, category: 'BOOK',
      title: 'Tựa sách', content: 'Ghi ý chính chương 1', source: input.source, note: input.note,
      quarterProjectId: projectIds.get(owner.id), customValues: {},
    });
    await client().get(`${route}/${log.id}`).set('Cookie', ownerCookie).expect(200, log);
    await list({ actionId: item.id, from: bookDate, to: bookDate, category: 'BOOK' })
      .expect(200, { items: [log], nextCursor: null });
    const adjacentDate = '2026-11-10';
    await list({ actionId: item.id, from: adjacentDate, to: adjacentDate }).expect(200, { items: [], nextCursor: null });
    const changes = { logDate: adjacentDate, category: 'PODCAST', source: 'https://example.com/tap-10', note: null };
    const updated = { ...log, ...changes };
    await client().patch(`${route}/${log.id}`).set('Cookie', ownerCookie).send(changes).expect(200, updated);
    await list({ actionId: item.id, to: bookDate }).expect(200, { items: [], nextCursor: null });
    await list({ actionId: item.id, from: bookDate, to: adjacentDate, category: 'PODCAST' })
      .expect(200, { items: [updated], nextCursor: null });
  });

  it('TC03–TC04 keeps multiple logs through an Action rename and leaves Daily unchanged through CRUD', async () => {
    const item = await action();
    const date = new Date(bookDate);
    const period = await prisma.planPeriod.create({
      data: { accountId: owner.id, periodType: 'DAY', startDate: date, endDate: date, label: 'Ngày 1' },
    });
    await client().put(`/plan-tracking/${period.id}/items/${item.id}/status`).set('Cookie', ownerCookie)
      .send({ status: 'PARTIAL' }).expect(200);
    const first = await create(bookLog(item.id)).expect(201);
    const second = await create(bookLog(item.id, { title: 'Bản ghi tiếp theo' })).expect(201);
    expect(first.body.id).not.toBe(second.body.id);
    const name = 'Đọc và ghi chú sách';
    await client().patch(`/action-plan/actions/${item.id}`).set('Cookie', ownerCookie).send({ name }).expect(200);
    await expect(prisma.action.delete({ where: { id: item.id } })).rejects.toHaveProperty('code', 'P2003');
    const { body }: { body: ActionLogList } = await list({ actionId: item.id }).expect(200);
    expect(body.items).toEqual(expect.arrayContaining([
      { ...first.body, actionName: name }, { ...second.body, actionName: name },
    ]));
    expect(body.items).toHaveLength(2);
    await client().patch(`${route}/${first.body.id}`).set('Cookie', ownerCookie).send({ note: 'Đã cập nhật' }).expect(200);
    await client().delete(`${route}/${first.body.id}`).set('Cookie', ownerCookie).expect(204);
    await client().get(`${route}/${first.body.id}`).set('Cookie', ownerCookie).expect(404);
    await list({ actionId: item.id }).expect(200, { items: [{ ...second.body, actionName: name }], nextCursor: null });
    await client().get('/plan-tracking').query({ periodId: period.id }).set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => expect(body.items).toContainEqual(expect.objectContaining({ itemId: item.id, status: 'PARTIAL' })));
  });

  it('TC05 handles concurrent retries, payload conflicts, edits and retries after deletion', async () => {
    const item = await action();
    const input = bookLog(item.id, { source: undefined, note: undefined });
    const results = await Promise.all([create(input), create({ ...input, note: ' ' })]);
    expect(results.map(result => result.status).sort()).toEqual([200, 201]);
    const { body: log } = results[0];
    expect(results[1].body).toEqual(log);
    await list({ actionId: item.id }).expect(200, { items: [log], nextCursor: null });
    await create({ ...input, title: 'Nội dung khác' }).expect(409);
    await client().patch(`${route}/${log.id}`).set('Cookie', ownerCookie).send({ title: 'Tiêu đề đã sửa' }).expect(200);
    await create(input).expect(200, { ...log, title: 'Tiêu đề đã sửa' });
    await client().delete(`${route}/${log.id}`).set('Cookie', ownerCookie).expect(204);
    await create(input).expect(404);
    await list({ actionId: item.id }).expect(200, { items: [], nextCursor: null });
  });

  it('TC06–TC07 enforces account scope, permissions and structured validation', async () => {
    const item = await action();
    const input = bookLog(item.id);
    const { body: log } = await create(input).expect(201);
    const foreign = await action(other.id);
    const path = `${route}/${log.id}`;
    const { id: reviewId } = await prisma.action.create({
      data: { accountId: owner.id, fieldId: item.fieldId, name: 'Báo cáo tổng hợp', kind: 'FIELD_REVIEW' },
    });
    await client().get(route).expect(401);
    await list({}, restrictedCookie).expect(403);
    await list({}, readerCookie).expect(200, { items: [], nextCursor: null });
    await create(input, readerCookie).expect(403);
    await client().patch(path).set('Cookie', readerCookie).send({ title: 'Sửa' }).expect(403);
    await client().delete(path).set('Cookie', readerCookie).expect(403);
    await create(input, otherCookie).expect(404);
    await create(bookLog(reviewId)).expect(404);
    await create({ ...input, actionId: foreign.id }, otherCookie).expect(201);
    await list({}, otherCookie).expect(200)
      .expect(({ body }) => expect(body.items.map((item: ActionLogDto) => item.actionId)).toEqual([foreign.id]));
    await list({ actionId: item.id }, otherCookie).expect(404);
    await client().get(path).set('Cookie', otherCookie).expect(404);
    await client().patch(path).set('Cookie', otherCookie).send({ title: 'Sửa' }).expect(404);
    await client().delete(path).set('Cookie', otherCookie).expect(404);
    await client().get(`${route}/invalid`).set('Cookie', ownerCookie).expect(404);
    await list({ from: '2026-11-10', to: bookDate }).expect(400);
    await list({ category: 'TECH EXPLORE' }).expect(400);
    await list({ cursor: 'invalid' }).expect(400);
    await client().patch(path).set('Cookie', ownerCookie).send({ actionId: foreign.id }).expect(400);
    const tomorrow = new Date(`${applicationDate()}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    for (const [field, value] of [
      ['content', '  '], ['source', 'Nội dung dạng văn bản'], ['logDate', tomorrow.toISOString().slice(0, 10)], ['logDate', '2026-11-31'],
      ['category', 'INVALID'],
    ]) {
      await client().post(route).set('Cookie', ownerCookie).send({ ...input, [field]: value }).expect(400)
        .expect(({ body }) => expect(body.issues).toContainEqual({ field, message: expect.any(String) }));
    }
  });

  it('requires registration, defaults to the current project and saves individual custom cells', async () => {
    const item = await action(owner.id, false);
    const foreign = await action(other.id);
    const path = `${route}/registrations/${item.id}`;
    const register = (body: object, cookie = ownerCookie) => client().put(path).set('Cookie', cookie).send(body);
    const input = { actionId: item.id, clientRequestId: randomUUID(), title: 'Nhật ký' };
    await create(input).expect(404);
    await register({}, readerCookie).expect(403);
    await register({}, otherCookie).expect(404);
    await register({ quarterProjectId: projectIds.get(other.id) }).expect(404);
    const today = jest.spyOn(app.get(UserPreferencesService), 'getToday').mockResolvedValueOnce('1900-01-01');
    try {
      await register({}).expect(400)
        .expect(({ body }) => expect(body.code).toBe('QUARTER_PROJECT_REQUIRED'));
    } finally {
      today.mockRestore();
    }
    await register({}).expect(200, {
      actionId: item.id,
      actionName: item.name,
      quarterProjectId: projectIds.get(owner.id),
      quarterProjectIds: [projectIds.get(owner.id)],
      fields: [],
    });
    await client().get(`${route}/registrations`).set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => expect(body.items.map((tab: { actionId: string }) => tab.actionId)).toContain(item.id));
    const { body: field } = await client().post(`${path}/fields`).set('Cookie', ownerCookie)
      .send({ label: 'Tác giả' }).expect(201);
    const { body: foreignField } = await client().post(`${route}/registrations/${foreign.id}/fields`)
      .set('Cookie', otherCookie).send({ label: 'Trường của B' }).expect(201);
    const { body: log } = await create(input).expect(201);
    expect(log).toMatchObject({ title: input.title, content: '', category: null, quarterProjectId: projectIds.get(owner.id) });
    const patch = (fieldId: string, value: string) => client().patch(`${route}/${log.id}`).set('Cookie', ownerCookie)
      .send({ customCell: { fieldId, value } });
    await patch(foreignField.id, 'Sai trường').expect(404);
    await patch(field.id, 'Nguyễn Văn A').expect(200)
      .expect(({ body }) => expect(body.customValues).toEqual({ [field.id]: 'Nguyễn Văn A' }));
    await client().patch(`${route}/${log.id}`).set('Cookie', ownerCookie).send({ source: 'javascript:alert(1)' }).expect(400);
    await create(input).expect(200)
      .expect(({ body }) => expect(body.customValues).toEqual({ [field.id]: 'Nguyễn Văn A' }));
  });

  it('uses date, creation time and ID to paginate ties after the cursor log was removed', async () => {
    const item = await action();
    const firstTime = new Date('2026-11-09T00:00:00.000Z');
    const secondTime = new Date('2026-11-09T00:00:00.001Z');
    const count = actionLogPageSize + 2;
    const rows = Array.from({ length: count }, (_, index) => ({
      id: randomUUID(), accountId: owner.id, actionId: item.id, category: 'TECH_EXPLORE' as const,
      logDate: new Date(index === 0 ? '2026-11-10' : bookDate),
      createdAt: index < 2 ? firstTime : secondTime, title: `Log ${index}`, content: 'Nội dung',
    }));
    await prisma.actionLog.createMany({ data: rows });
    const sorted = rows.sort((a, b) => +b.logDate - +a.logDate || +b.createdAt - +a.createdAt || b.id.localeCompare(a.id));
    const query = { actionId: item.id, category: 'TECH_EXPLORE' };
    const { body: first }: { body: ActionLogList } = await list(query).expect(200);
    expect(first.items.map(({ id }) => id)).toEqual(sorted.slice(0, actionLogPageSize).map(({ id }) => id));
    const lastId = first.items.at(-1)?.id;
    await client().delete(`${route}/${lastId}`).set('Cookie', ownerCookie).expect(204);
    const { body: next }: { body: ActionLogList } = await list({ ...query, cursor: first.nextCursor }).expect(200);
    expect(next.items.map(({ id }) => id)).toEqual(sorted.slice(actionLogPageSize).map(({ id }) => id));
    expect(next.nextCursor).toBeNull();
  });

  it('US-16 validates Action Log dates by account and preserves saved dates and retries after a time zone change', async () => {
    const item = await action();
    const otherItem = await action(other.id);
    const preferences = app.get(UserPreferencesService);
    const getToday = preferences.getToday.bind(preferences);
    const clock = jest.spyOn(preferences, 'getToday').mockImplementation(
      id => getToday(id, new Date('2026-11-29T17:00:00Z')),
    );
    try {
      const input = bookLog(item.id, { logDate: '2026-11-30' });
      const { body: log } = await create(input).expect(201);
      await client().patch('/me/preferences').set('Cookie', ownerCookie).send({ timeZone: 'UTC' }).expect(200);
      await create(input).expect(200, log);
      await create({ ...input, clientRequestId: randomUUID() }).expect(400)
        .expect(({ body }) => expect(body.issues).toContainEqual({ field: 'logDate', message: expect.any(String) }));
      await create(bookLog(otherItem.id, { logDate: input.logDate }), otherCookie).expect(201);
      await client().patch(`${route}/${log.id}`).set('Cookie', ownerCookie).send({ logDate: '2026-12-01' }).expect(400);
      await client().patch(`${route}/${log.id}`).set('Cookie', ownerCookie)
        .send({ note: 'Đã cập nhật' }).expect(200, { ...log, note: 'Đã cập nhật' });
    } finally {
      clock.mockRestore();
      await prisma.userPreferences.deleteMany({ where: { accountId: owner.id } });
    }
  });

  it('publishes the Action Log routes and uses the local day at the UTC boundary', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    const paths = document.paths;
    expect(paths[route]?.get?.parameters).toEqual(expect.arrayContaining(
      ['actionId', 'from', 'to', 'category', 'cursor'].map(name => expect.objectContaining({ name })),
    ));
    for (const status of ['200', '201', '400', '401', '403', '404', '409']) {
      expect(paths[route]?.post?.responses).toHaveProperty(status);
    }
    expect(paths[`${route}/{id}`]?.delete?.responses).toHaveProperty('204');
    expect(applicationDate(new Date('2026-11-09T16:59:59Z'))).toBe('2026-11-09');
    expect(applicationDate(new Date('2026-11-09T17:00:00Z'))).toBe('2026-11-10');
  });
});
