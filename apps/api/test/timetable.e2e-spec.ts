import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, type TimetableCreate, type TimetableItemDto, type TimetableWeekDto } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { TimetableService } from '../src/time-management/timetable/timetable.service';

const path = '/timetable';
const itemsPath = '/timetable/items';
const monday = '2026-11-30';
const sunday = '2026-12-06';
const nextMonday = '2026-12-07';
const password = 'valid-timetable-test-password';
const blockingSlot = { startMinute: 480, endMinute: 570, label: 'ENG' };
const write = [Permission.TimetableRead, Permission.TimetableWrite];
const permissions = [
  [...write, Permission.BlockingRead, Permission.BlockingWrite],
  write,
  [Permission.TimetableRead],
  [Permission.BlockingRead],
];
const accounts = permissions.map(grants => ({
  id: randomUUID(), email: `timetable-${randomUUID()}@example.com`, permissions: grants,
}));
const accountIds = accounts.map(({ id }) => id);

function newItem(fields: Partial<TimetableCreate> = {}): TimetableCreate {
  return {
    clientRequestId: randomUUID(), date: monday, title: 'Tiết học',
    startMinute: 480, endMinute: 570, ...fields,
  };
}

describe('Timetable (US-15)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner: string;
  let other: string;
  let viewer: string;
  let restricted: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({
      data: accounts.map(account => ({ ...account, displayName: 'US-15 tester', passwordHash })),
    });
    [owner, other, viewer, restricted] = await Promise.all(accounts.map(async ({ email }) => {
      const login = await client().post('/auth/login').send({ email, password }).expect(200);
      const cookies: unknown = login.headers['set-cookie'];
      if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') throw new Error('Missing session cookie');
      return cookies[0].split(';')[0];
    }));
  });

  beforeEach(async () => {
    const where = { accountId: { in: accountIds } };
    await prisma?.$transaction([
      prisma.timetableRequest.deleteMany({ where }),
      prisma.timetableItem.deleteMany({ where }),
      prisma.blockingDay.deleteMany({ where }),
      prisma.userPreferences.deleteMany({ where }),
    ]);
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accountIds } } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  function create(input: TimetableCreate, cookie = owner) {
    return client().post(itemsPath).set('Cookie', cookie).send(input);
  }

  function patch(id: string, data: object, cookie = owner) {
    return client().patch(`${itemsPath}/${id}`).set('Cookie', cookie).send(data);
  }

  function remove(id: string, cookie = owner) {
    return client().delete(`${itemsPath}/${id}`).set('Cookie', cookie);
  }

  function get(weekStart?: string, cookie = owner) {
    const api = client().get(path).set('Cookie', cookie);
    return weekStart === undefined ? api : api.query({ weekStart });
  }

  async function week(weekStart = monday, cookie = owner): Promise<TimetableWeekDto> {
    return (await get(weekStart, cookie).expect('Cache-Control', 'no-store').expect(200)).body;
  }

  it('TC01/TC02 retains all same-time items and Blocking slots in the correct day and order', async () => {
    await client().put('/blocking/week/1').set('Cookie', owner).send({ revision: 0, slots: [blockingSlot] }).expect(200);
    const sundaySlot = { ...blockingSlot, label: 'KOR' };
    await client().put('/blocking/week/7').set('Cookie', owner).send({ revision: 0, slots: [sundaySlot] }).expect(200);
    const first: TimetableItemDto = (await create(newItem({ location: 'A101', note: 'Ôn bài' })).expect(201)).body;
    const second: TimetableItemDto = (await create(newItem({ title: 'Họp nhóm' })).expect(201)).body;
    const early: TimetableItemDto = (await create(newItem({ startMinute: 0 })).expect(201)).body;
    const last: TimetableItemDto = (await create(newItem({ date: sunday, startMinute: 0, endMinute: 1440 })).expect(201)).body;
    const data = await week();
    expect(data).toMatchObject({ weekStart: monday, weekEnd: sunday, timeZone: 'Asia/Ho_Chi_Minh' });
    expect(data.blockingByDay).toEqual([
      { date: monday, weekday: 1, slots: [blockingSlot] },
      ...['01', '02', '03', '04', '05'].map((day, index) => ({ date: `2026-12-${day}`, weekday: index + 2, slots: [] })),
      { date: sunday, weekday: 7, slots: [sundaySlot] },
    ]);
    const overlapping = first.id < second.id ? [first, second] : [second, first];
    expect(data.items).toEqual([early, ...overlapping, last]);
    expect(first).toMatchObject({ title: 'Tiết học', date: monday, location: 'A101', note: 'Ôn bài' });
    expect(first).not.toHaveProperty('accountId');
    expect((await week(monday, other)).items).toEqual([]);
    expect((await week(monday, other)).blockingByDay.every(day => !day.slots.length)).toBe(true);
  });

  it('TC03/TC04 moves an item across weeks, scopes updates and deletes, and reloads saved data', async () => {
    const original = newItem({ date: sunday, location: 'A101', note: 'Ôn bài' });
    const { id } = (await create(original).expect(201)).body;
    await patch(id, { date: nextMonday, location: null }).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ id, date: nextMonday, title: 'Tiết học', location: null, note: 'Ôn bài' });
    });
    expect((await week()).items).toEqual([]);
    expect((await week(nextMonday)).items).toMatchObject([{ id, date: nextMonday }]);
    await patch(id, { title: 'Không được ghi' }, other).expect(404);
    await remove(id, other).expect(404);
    await remove(id).expect(204);
    expect((await week(nextMonday)).items).toEqual([]);
    await patch(id, { title: 'Đã xóa' }).expect(404);
    await create(original).expect(404);
    await remove(id).expect(404);
  });

  it('TC05 queries the saved dates only, including weeks crossing the year boundary', async () => {
    const wednesday = '2026-12-30';
    const { id } = (await create(newItem({ date: wednesday })).expect(201)).body;
    const data = await week('2026-12-28');
    expect(data).toMatchObject({ weekEnd: '2027-01-03', items: [{ id, date: wednesday }] });
    expect((await week('2027-01-04')).items).toEqual([]);
  });

  it('TC06 creates exactly one item for concurrent duplicates and detects changed payloads', async () => {
    const input = newItem();
    const responses = await Promise.all([create(input), create(input)]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 201]);
    const [first, second] = responses;
    expect(first.body.id).toBe(second.body.id);
    expect((await week()).items).toEqual([first.body]);
    await create({ ...input, title: 'Mục khác' }).expect(409);
    await patch(first.body.id, { title: 'Đã sửa' }).expect(200);
    await create(input).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ id: first.body.id, title: 'Đã sửa' });
    });
    await create(input, other).expect(201);
    expect((await week(monday, other)).items[0].id).not.toBe(first.body.id);
  });

  it('TC07 returns field errors for invalid Mondays and times, and accepts split items', async () => {
    for (const date of [sunday, '2026-11-31', '2026-11-3', '0000-01-01']) {
      await get(date).expect(400).expect(({ body }) => {
        expect(body.issues).toContainEqual(expect.objectContaining({ field: 'weekStart' }));
      });
    }
    await create(newItem({ date: sunday, startMinute: 1410, endMinute: 30 })).expect(400).expect(({ body }) => {
      expect(body.issues).toContainEqual(expect.objectContaining({ field: 'endMinute' }));
    });
    await create(newItem({ title: '   ' })).expect(400).expect(({ body }) => {
      expect(body.issues).toContainEqual(expect.objectContaining({ field: 'title' }));
    });
    const { id } = (await create(newItem({ date: sunday, startMinute: 1410, endMinute: 1440 })).expect(201)).body;
    await create(newItem({ date: nextMonday, startMinute: 0, endMinute: 30 })).expect(201);
    await patch(id, { endMinute: 30 }).expect(400).expect(({ body }) => {
      expect(body.issues).toContainEqual(expect.objectContaining({ field: 'endMinute' }));
    });
    await patch(id, {}).expect(400);
    expect((await week()).items).toMatchObject([{ id, startMinute: 1410, endMinute: 1440 }]);
  });

  it('serializes partial updates whose combined times would be invalid', async () => {
    const { id } = (await create(newItem()).expect(201)).body;
    const responses = await Promise.all([patch(id, { startMinute: 540 }), patch(id, { endMinute: 510 })]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 400]);
    const updated = responses.find(({ status }) => status === 200)!.body;
    expect((await week()).items).toEqual([updated]);
  });

  it('uses the account time zone at the local Sunday–Monday boundary and preserves calendar dates and times', async () => {
    const { body: item } = await create(newItem()).expect(201);
    const service = app.get(TimetableService);
    const read = service.readWeek.bind(service);
    const clock = jest.spyOn(service, 'readWeek').mockImplementation(
      (id, start, canReadBlocking) => read(id, start, canReadBlocking, new Date('2026-11-29T17:00:00Z')),
    );
    try {
      await get().expect(200).expect(({ body }) => {
        expect(body).toMatchObject({ weekStart: monday, weekEnd: sunday, timeZone: 'Asia/Ho_Chi_Minh', items: [item] });
      });
      await client().patch('/me/preferences').set('Cookie', owner).send({ timeZone: 'America/Los_Angeles' }).expect(200);
      await get().expect(200).expect(({ body }) => {
        expect(body).toMatchObject({ weekStart: '2026-11-23', weekEnd: '2026-11-29', timeZone: 'America/Los_Angeles', items: [] });
      });
      expect((await week()).items).toEqual([item]);
    } finally {
      clock.mockRestore();
    }
  });

  it('enforces session, read/write permissions, and Blocking permission independently', async () => {
    await client().get(path).expect(401);
    await client().post(itemsPath).send(newItem()).expect(401);
    await get(monday, restricted).expect(403);
    await create(newItem(), viewer).expect(403);
    const { id } = (await create(newItem()).expect(201)).body;
    await patch(id, { title: 'Sửa' }, viewer).expect(403);
    await remove(id, viewer).expect(403);
    await patch('not-an-id', { title: 'Sửa' }).expect(404);
    await client().post(itemsPath).set('Cookie', owner).send({ ...newItem(), accountId: accounts[1].id }).expect(400);
    await prisma.user.update({
      where: { id: accounts[0].id }, data: { permissions: write },
    });
    try {
      await prisma.blockingDay.create({
        data: { accountId: accounts[0].id, weekday: 1, revision: 1, slots: { create: blockingSlot } },
      });
      const data = await week();
      expect(data.items).toMatchObject([{ id }]);
      expect(data.blockingByDay[0].slots).toEqual([]);
    } finally {
      await prisma.user.update({
        where: { id: accounts[0].id }, data: { permissions: accounts[0].permissions },
      });
    }
  });

  it('documents the query, creation replay, update and deletion in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const read = document.paths[path]?.get;
    expect(read?.parameters).toContainEqual(expect.objectContaining({ in: 'query', name: 'weekStart', required: false }));
    expect(Object.keys(document.paths[itemsPath]?.post?.responses ?? {}))
      .toEqual(expect.arrayContaining(['200', '201', '400', '401', '403', '404', '409']));
    expect(document.paths[`${itemsPath}/{id}`]?.patch?.responses).toHaveProperty('200');
    expect(document.paths[`${itemsPath}/{id}`]?.delete?.responses).toHaveProperty('204');
  });
});
