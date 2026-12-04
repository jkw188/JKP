import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { blockingWeekdays, Permission, type BlockingDay, type BlockingSlot, type BlockingWeek } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { DashboardService } from '../src/dashboard/dashboard.service';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { BlockingService } from '../src/time-management/blocking/blocking.service';

const path = '/blocking/week';
const dashboardPath = '/dashboard/blocking';
const timeZone = 'Asia/Ho_Chi_Minh';
const password = 'valid-blocking-test-password';
const write = [Permission.BlockingRead, Permission.BlockingWrite];
const makeAccount = (permissions: string[]) => ({
  id: randomUUID(), email: `blocking-${randomUUID()}@example.com`, permissions,
});
const owner = makeAccount(write);
const other = makeAccount(write);
const viewer = makeAccount([Permission.BlockingRead]);
const restricted = makeAccount([]);
const accounts = [owner, other, viewer, restricted];

const english = { startMinute: 480, endMinute: 570, label: 'ENG' };
const techWork = { startMinute: 420, endMinute: 600, label: 'TECH_WORK' };
const languages = { startMinute: 630, endMinute: 750, label: 'ENG + HSK + KOR', note: 'Ôn từ vựng' };
const emptyDay = (weekday: number) => ({ weekday, revision: 0, slots: [] });

describe('Blocking (US-04, US-05)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let viewerCookie: string;
  let restrictedCookie: string;
  let secondTabCookie: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({
      data: accounts.map(account => ({ ...account, passwordHash, displayName: 'US-04 tester' })),
    });
    [ownerCookie, otherCookie, viewerCookie, restrictedCookie, secondTabCookie] = await Promise.all(
      [...accounts, owner].map(async account => {
        const login = await client().post('/auth/login').send({ email: account.email, password }).expect(200);
        const cookies: unknown = login.headers['set-cookie'];
        if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') throw new Error('Missing session cookie');
        return cookies[0].split(';')[0];
      }),
    );
  });

  beforeEach(async () => {
    await prisma?.blockingDay.deleteMany({ where: { accountId: { in: [owner.id, other.id] } } });
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(account => account.id) } } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  function put(weekday: number | string, revision: number, slots: BlockingSlot[], cookie = ownerCookie) {
    return client().put(`${path}/${weekday}`).set('Cookie', cookie).send({ revision, slots });
  }

  async function week(cookie = ownerCookie): Promise<BlockingWeek> {
    return (await client().get(path).set('Cookie', cookie).expect(200)).body;
  }

  it('TC01 returns seven ISO days and changes only the saved day, including label and note', async () => {
    expect(await week()).toEqual({ days: blockingWeekdays.map(emptyDay) });
    const monday = await put(1, 0, [english]).expect(200);
    const tuesday = await put(2, 0, [english]).expect(200);
    const sunday = await put(7, 0, [techWork, languages]).expect(200);
    expect(monday.body).toEqual({ weekday: 1, revision: 1, slots: [english] });
    const reserve = { ...english, label: 'RESERVE', note: 'Giữ giờ' };
    const edited = { weekday: 1, revision: 2, slots: [reserve] };
    await put(1, 1, [{ ...reserve, label: '  RESERVE  ' }]).expect(200, edited);
    expect((await week()).days).toEqual([
      edited, tuesday.body, emptyDay(3), emptyDay(4), emptyDay(5), emptyDay(6), sunday.body,
    ]);
    expect(await app.get(BlockingService).readDay(owner.id, 7)).toEqual({
      weekday: 7, revision: 1, slots: [techWork, languages],
    });
  });

  it('TC02 sorts adjacent slots entered in reverse order', async () => {
    const first = { startMinute: 900, endMinute: 1080, label: 'ENG' };
    const second = { startMinute: 1080, endMinute: 1260, label: 'TECH_WORK' };
    const expected = { weekday: 1, revision: 1, slots: [first, second] };
    await put(1, 0, [second, first]).expect(200, expected);
    expect((await week()).days[0]).toEqual(expected);
  });

  it('TC03 reports all overlapping input rows and keeps the saved revision and slots', async () => {
    const saved = (await put(1, 0, [english]).expect(200)).body;
    const inside = { startMinute: 540, endMinute: 600, label: 'HSK' };
    const adjacent = { startMinute: 630, endMinute: 660, label: 'RESERVE' };
    const enclosing = { startMinute: 480, endMinute: 630, label: 'KOR' };
    await put(1, 1, [inside, adjacent, english, enclosing]).expect(422).expect(({ body }) => {
      expect(body.issues.map((issue: { index: number }) => issue.index)).toEqual([0, 2, 3]);
    });
    expect((await week()).days[0]).toEqual(saved);
  });

  it('TC04 rejects a cross-midnight row and accepts the split across Sunday and Monday', async () => {
    const overnight = { startMinute: 1380, endMinute: 60, label: 'RESERVE' };
    await put(7, 0, [overnight]).expect(400).expect(({ body }) => {
      expect(body.issues).toContainEqual(expect.objectContaining({ index: 0, field: 'endMinute' }));
    });
    const sunday = { ...overnight, endMinute: 1440 };
    const monday = { ...overnight, startMinute: 0 };
    await put(7, 0, [sunday]).expect(200);
    await put(1, 0, [monday]).expect(200);
    const { days } = await week();
    expect(days[6]).toEqual({ weekday: 7, revision: 1, slots: [sunday] });
    expect(days[0]).toEqual({ weekday: 1, revision: 1, slots: [monday] });
  });

  it.each([0, 1])('TC05 lets exactly one concurrent write succeed at revision %i', async revision => {
    if (revision === 1) await put(1, 0, [techWork]).expect(200);
    const responses = await Promise.all([
      put(1, revision, [english]),
      put(1, revision, [languages], secondTabCookie),
    ]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    const winner: BlockingDay = responses.find(response => response.status === 200)?.body;
    expect(winner.revision).toBe(revision + 1);
    expect((await week()).days[0]).toEqual(winner);
    await put(1, revision, []).expect(409);
    expect((await week()).days[0]).toEqual(winner);
  });

  it('TC06 keeps an empty saved day and exposes the same snapshot to both read methods', async () => {
    const monday = (await put(1, 0, [english]).expect(200)).body;
    await put(7, 0, [techWork, languages]).expect(200);
    const cleared = { weekday: 7, revision: 2, slots: [] };
    await put(7, 1, []).expect(200, cleared);
    await put(7, 0, [techWork]).expect(409);
    const snapshot = await week();
    const blocking = app.get(BlockingService);
    expect(await blocking.readDay(owner.id, 7)).toEqual(cleared);
    expect(await blocking.readDay(owner.id, 4)).toEqual(emptyDay(4));
    expect(snapshot.days[0]).toEqual(monday);
    expect(snapshot.days[6]).toEqual(cleared);
    expect(await blocking.readWeek(owner.id)).toEqual(snapshot);
  });

  it('TC07 isolates matching weekdays and revisions across accounts', async () => {
    const monday = (await put(1, 0, [english]).expect(200)).body;
    const otherMonday = (await put(1, 0, [techWork], otherCookie).expect(200)).body;
    expect((await week()).days[0]).toEqual(monday);
    expect((await week(otherCookie)).days[0]).toEqual(otherMonday);
    await put(1, 1, [], otherCookie).expect(200);
    expect((await week()).days[0]).toEqual(monday);
    expect((await week(otherCookie)).days[0].slots).toEqual([]);
  });

  it('checks session, distinct read and write permissions, and malformed input before writing', async () => {
    await client().get(path).expect(401);
    await client().put(`${path}/1`).send({ revision: 0, slots: [english] }).expect(401);
    await client().get(path).set('Cookie', restrictedCookie).expect(403);
    await put(1, 0, [english], viewerCookie).expect(403);
    expect((await week(viewerCookie)).days[0]).toEqual(emptyDay(1));
    for (const weekday of [0, 8, '01', '1.5', 'monday']) await put(weekday, 0, [english]).expect(400);
    for (const invalid of [
      { ...english, startMinute: -1 }, { ...english, endMinute: 1441 }, { ...english, startMinute: 1440 },
      { ...english, startMinute: 480.5 }, { ...english, label: '   ' },
    ]) await put(1, 0, [invalid]).expect(400);
    await put(1, -1, [english]).expect(400);
    await put(1, 2_147_483_647, [english]).expect(409);
    await client().put(`${path}/1`).set('Cookie', ownerCookie)
      .send({ revision: 0, slots: [english], accountId: other.id }).expect(400);
    expect(await week()).toEqual({ days: blockingWeekdays.map(emptyDay) });
  });

  it('documents the authenticated week and day operations in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    expect(document.paths[path]?.get?.responses).toHaveProperty('200');
    const update = document.paths[`${path}/{weekday}`]?.put;
    expect(Object.keys(update?.responses ?? {})).toEqual(expect.arrayContaining(['200', '400', '401', '403', '409', '422']));
    expect(update?.parameters).toContainEqual(expect.objectContaining({
      in: 'path', name: 'weekday', required: true, schema: expect.objectContaining({ enum: blockingWeekdays }),
    }));
  });

  describe('Dashboard (US-05)', () => {
    function dashboard(date?: string, cookie = ownerCookie) {
      const api = client().get(dashboardPath).set('Cookie', cookie);
      return date === undefined ? api : api.query({ date });
    }

    it('TC01/TC02 use the correct Sunday and Monday templates, sorted with notes intact', async () => {
      await put(7, 0, [languages, techWork]).expect(200);
      await put(1, 0, [english]).expect(200);
      const sunday = { date: '2026-11-29', weekday: 7, timeZone, slots: [techWork, languages] };
      await dashboard(sunday.date).expect('Cache-Control', 'no-store').expect(200, sunday);
      await dashboard('2026-11-30').expect(200, { date: '2026-11-30', weekday: 1, timeZone, slots: [english] });
      await dashboard(sunday.date).expect(200, sunday);
    });

    it('TC03 switches templates at local midnight while UTC is still Sunday', async () => {
      await put(7, 0, [techWork]).expect(200);
      await put(1, 0, [english]).expect(200);
      const service = app.get(DashboardService);
      const readBlocking = service.readBlocking.bind(service);
      const clock = jest.spyOn(service, 'readBlocking')
        .mockImplementationOnce((accountId, date) => readBlocking(accountId, date, new Date('2026-11-29T16:59:59Z')))
        .mockImplementationOnce((accountId, date) => readBlocking(accountId, date, new Date('2026-11-29T17:00:00Z')));
      try {
        await dashboard().expect(200, { date: '2026-11-29', weekday: 7, timeZone, slots: [techWork] });
        await dashboard().expect(200, { date: '2026-11-30', weekday: 1, timeZone, slots: [english] });
      } finally {
        clock.mockRestore();
      }
    });

    it('TC04 accepts an empty Tuesday and leap day, and rejects malformed and impossible dates', async () => {
      await dashboard('2026-12-01').expect(200, { date: '2026-12-01', weekday: 2, timeZone, slots: [] });
      await dashboard('2028-02-29').expect(200, { date: '2028-02-29', weekday: 2, timeZone, slots: [] });
      for (const date of ['', '2026-11-31', '2026-02-29', '2026-1-01', '0000-01-01', '2026-12-01T00:00:00Z']) {
        await dashboard(date).expect(400).expect(({ body }) => expect(body.field).toBe('date'));
      }
      await client().get(`${dashboardPath}?date=2026-11-29&date=2026-11-30`).set('Cookie', ownerCookie).expect(400);
    });

    it('US-16 TC05 uses each account’s local day and preserves a selected day and its Blocking hours', async () => {
      await put(7, 0, [techWork]).expect(200);
      await put(1, 0, [english], otherCookie).expect(200);
      const service = app.get(DashboardService);
      const read = service.readBlocking.bind(service);
      const clock = jest.spyOn(service, 'readBlocking').mockImplementation(
        (id, date) => read(id, date, new Date('2026-11-29T17:00:00Z')),
      );
      try {
        await client().patch('/me/preferences').set('Cookie', ownerCookie).send({ timeZone: 'UTC' }).expect(200);
        const sunday = { date: '2026-11-29', weekday: 7, timeZone: 'UTC', slots: [techWork] };
        await dashboard().expect(200, sunday);
        await dashboard(undefined, otherCookie).expect(200, {
          date: '2026-11-30', weekday: 1, timeZone, slots: [english],
        });
        await client().patch('/me/preferences').set('Cookie', ownerCookie).send({ timeZone: null }).expect(200);
        await dashboard(sunday.date).expect(200, { ...sunday, timeZone });
      } finally {
        clock.mockRestore();
        await prisma.userPreferences.deleteMany({ where: { accountId: owner.id } });
      }
    });

    it('TC05 reads the latest saved Monday template and only the current account\'s slots', async () => {
      const date = '2026-11-30';
      const edited = { ...english, label: 'RESERVE', note: 'Giữ giờ' };
      await put(1, 0, [english]).expect(200);
      await put(1, 0, [techWork], otherCookie).expect(200);
      await dashboard(date).expect(200, { date, weekday: 1, timeZone, slots: [english] });
      await put(1, 1, [edited]).expect(200);
      await dashboard(date).expect(200, { date, weekday: 1, timeZone, slots: [edited] });
      await dashboard(date, otherCookie).expect(200, { date, weekday: 1, timeZone, slots: [techWork] });
    });

    it('enforces the session and Blocking read permission and surfaces upstream errors', async () => {
      const date = '2026-11-30';
      await client().get(dashboardPath).expect(401);
      await dashboard(date, restrictedCookie).expect(403);
      await dashboard(date, viewerCookie).expect(200, { date, weekday: 1, timeZone, slots: [] });
      const readDay = jest.spyOn(app.get(BlockingService), 'readDay').mockRejectedValueOnce(new Error('Database unavailable'));
      try {
        await dashboard(date).expect(500);
      } finally {
        readDay.mockRestore();
      }
    });

    it('documents the optional date, response and errors in OpenAPI', () => {
      const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
      const operation = document.paths[dashboardPath]?.get;
      expect(operation?.parameters).toContainEqual(expect.objectContaining({
        in: 'query', name: 'date', required: false, schema: { type: 'string', format: 'date' },
      }));
      expect(Object.keys(operation?.responses ?? {})).toEqual(expect.arrayContaining(['200', '400', '401', '403', '500']));
    });
  });
});
