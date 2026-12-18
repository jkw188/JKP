import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  blockingWeekdays, Permission, type Block, type BlockingDay, type BlockingImport, type BlockingImportResult,
  type BlockingScheduleUpdate,
  type BlockingSlot, type BlockingWeek,
} from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { DashboardService } from '../src/dashboard/dashboard.service';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { BlockingService } from '../src/time-management/blocking/blocking.service';
import { TodayBlockingService } from '../src/time-management/blocking/today-blocking.service';

const path = '/blocking/week';
const schedulePath = '/blocking/schedule';
const importPath = '/blocking/schedule/import';
const blocksPath = '/blocking/blocks';
const dashboardPath = '/dashboard/blocking';
const currentDashboardPath = '/dashboard/blocking/current';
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
    await prisma?.block.deleteMany({ where: { accountId: { in: [owner.id, other.id] } } });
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

  describe('Block catalog and weekly editing', () => {
    const focus = { code: 'focus', name: 'Tập trung', description: 'Công việc ưu tiên' };
    const create = (cookie = ownerCookie) => client().post(blocksPath).set('Cookie', cookie).send(focus);
    const update = (input: BlockingScheduleUpdate, cookie = ownerCookie) =>
      client().put(schedulePath).set('Cookie', cookie).send(input);

    it('normalizes a new code, scopes the catalog, and uses the block name for existing readers', async () => {
      const block: Block = (await create().expect(201)).body;
      expect(block).toEqual({ ...focus, id: expect.any(String), code: 'FOCUS' });
      await create().expect(409);
      const otherBlock: Block = (await create(otherCookie).expect(201)).body;
      expect(otherBlock.id).not.toBe(block.id);
      await client().get(blocksPath).set('Cookie', ownerCookie).expect(200, [block]);
      await client().get(blocksPath).set('Cookie', otherCookie).expect(200, [otherBlock]);

      const slot = { startMinute: 480, endMinute: 540, blockId: block.id, note: 'Ghi chú' };
      await update({ days: [{ weekday: 7, revision: 0, slots: [slot] }, { weekday: 1, revision: 0, slots: [slot] }] })
        .expect(200, { days: [
          { weekday: 1, revision: 1, slots: [slot] }, { weekday: 7, revision: 1, slots: [slot] },
        ] });
      const schedule = await client().get(schedulePath).set('Cookie', ownerCookie).expect(200);
      expect(schedule.body.days).toHaveLength(7);
      expect(schedule.body.days[6]).toEqual({ weekday: 7, revision: 1, slots: [slot] });
      expect((await week()).days[0].slots).toEqual([
        { startMinute: 480, endMinute: 540, label: block.name, note: 'Ghi chú' },
      ]);
    });

    it('rejects unauthorized requests, foreign block IDs, duplicate weekdays, and overlapping rows', async () => {
      const { id }: Block = (await create(otherCookie).expect(201)).body;
      const slot = { startMinute: 480, endMinute: 540, blockId: id };
      const day = { weekday: 1, revision: 0, slots: [slot] } as const;
      const payload = { days: [{ ...day, slots: [slot] }] };
      await client().get(blocksPath).expect(401);
      await client().get(schedulePath).set('Cookie', restrictedCookie).expect(403);
      await create(viewerCookie).expect(403);
      await update(payload, viewerCookie).expect(403);
      await update(payload).expect(400).expect(({ body }) => {
        expect(body.issues).toContainEqual(expect.objectContaining({ weekday: 1, index: 0, field: 'blockId' }));
      });
      await update({ days: [...payload.days, ...payload.days] }).expect(400);
      const own: Block = (await create().expect(201)).body;
      await update({ days: [{ ...day, slots: [
        { ...slot, blockId: own.id }, { ...slot, blockId: own.id, startMinute: 510 },
      ] }] }).expect(422).expect(({ body }) => {
        expect(body.issues).toHaveLength(2);
        expect(body.issues[1]).toMatchObject({ weekday: 1, index: 1, field: 'startMinute' });
      });
      expect(await week()).toEqual({ days: blockingWeekdays.map(emptyDay) });
    });

    it('updates a catalog block in place and protects it from deletion while the schedule uses it', async () => {
      const { id }: Block = (await create().expect(201)).body;
      const itemPath = `${blocksPath}/${id}`;
      const renamed = { code: 'focused', name: 'Tập trung sâu', description: '' };
      const slot = { startMinute: 480, endMinute: 540, blockId: id, note: 'Ghi chú' };
      const day: BlockingScheduleUpdate['days'][number] = { weekday: 1, revision: 0, slots: [slot] };
      await update({ days: [day] }).expect(200);
      await client().put(itemPath).set('Cookie', ownerCookie).send(renamed).expect(200, {
        ...renamed, id, code: 'FOCUSED', description: null,
      });
      const schedule = await client().get(schedulePath).set('Cookie', ownerCookie).expect(200);
      expect(schedule.body.days[0]).toEqual({ ...day, revision: 1 });
      expect((await week()).days[0].slots).toEqual([
        { startMinute: 480, endMinute: 540, label: renamed.name, note: slot.note },
      ]);

      await client().delete(itemPath).set('Cookie', ownerCookie).expect(409);
      await update({ days: [{ ...day, revision: 1, slots: [] }] }).expect(200);
      await client().delete(itemPath).set('Cookie', ownerCookie).expect(204);
      await client().get(blocksPath).set('Cookie', ownerCookie).expect(200, []);
      await client().delete(itemPath).set('Cookie', ownerCookie).expect(404);
    });

    it('validates catalog edits and limits edits and deletes to the owning writer', async () => {
      const { id }: Block = (await create().expect(201)).body;
      const itemPath = `${blocksPath}/${id}`;
      const edit = (cookie = ownerCookie) => client().put(itemPath).set('Cookie', cookie);
      const spare = { code: 'SPARE', name: 'Dự phòng' };
      await client().post(blocksPath).set('Cookie', ownerCookie).send(spare).expect(201);

      await client().put(itemPath).send(focus).expect(401);
      await client().delete(itemPath).expect(401);
      await edit(viewerCookie).send(focus).expect(403);
      await client().delete(itemPath).set('Cookie', viewerCookie).expect(403);
      await edit(otherCookie).send(focus).expect(404);
      await client().delete(itemPath).set('Cookie', otherCookie).expect(404);
      await edit().send({ ...focus, code: 'bad code' }).expect(400);
      await edit().send({ ...focus, code: spare.code }).expect(409);
      await edit().send({ ...focus, name: spare.name }).expect(409);
    });

    it('rolls back earlier days when a later day has a conflicting revision', async () => {
      await put(7, 0, [english]).expect(200);
      const block: Block = (await create().expect(201)).body;
      const slots = [{ startMinute: 480, endMinute: 540, blockId: block.id }];
      await update({ days: [{ weekday: 1, revision: 0, slots }, { weekday: 7, revision: 0, slots }] }).expect(409);
      const saved = await week();
      expect(saved.days[0]).toEqual(emptyDay(1));
      expect(saved.days[6]).toEqual({ weekday: 7, revision: 1, slots: [english] });
    });
  });

  describe('Excel import', () => {
    const catalog = [
      { code: 'ENG', name: 'Tiếng Anh', description: 'Luyện nghe' },
      { code: 'NEW', name: 'Khối mới' },
      { code: 'ENG_HSK_KOR', name: 'ENG + HSK + KOR', createOnly: true },
    ];
    const englishTime = { startMinute: 480, endMinute: 555, blockCode: 'eng' };
    const languageTime = { startMinute: 555, endMinute: 600, blockCode: 'ENG_HSK_KOR', note: 'Ôn tập' };
    function importWeek(input: BlockingImport, cookie = ownerCookie) {
      return client().put(importPath).set('Cookie', cookie).send(input);
    }

    function draft(revision = 0): BlockingImport {
      return {
        blocks: catalog,
        days: blockingWeekdays.map(weekday => ({
          weekday, revision: weekday === 1 ? revision : 0,
          slots: weekday === 1 ? [englishTime, languageTime] : [],
        })),
      };
    }

    it('updates existing blocks and times and creates new ones within the importing account', async () => {
      await put(1, 0, [{ ...english, note: 'Ghi chú cũ' }, { ...techWork, endMinute: english.startMinute }]).expect(200);
      const legacy = await prisma.block.findUniqueOrThrow({ where: { accountId_name: { accountId: owner.id, name: 'ENG' } } });
      const foreign = await prisma.block.create({ data: { accountId: other.id, code: 'ENG', name: 'Khối tài khoản khác' } });

      const result: BlockingImportResult = (await importWeek(draft(1)).expect(200)).body;
      expect(result.blocks).toEqual(expect.arrayContaining([
        { id: legacy.id, ...catalog[0] },
        { id: expect.any(String), ...catalog[1], description: null },
        { id: expect.any(String), code: 'ENG_HSK_KOR', name: 'ENG + HSK + KOR', description: null },
      ]));
      expect(result.schedule.days[0]).toMatchObject({
        weekday: 1, revision: 2,
        slots: [
          { startMinute: 480, endMinute: 555, blockId: legacy.id },
          { startMinute: 555, endMinute: 600, blockId: expect.any(String), note: 'Ôn tập' },
        ],
      });
      expect((await week()).days[0].slots).toEqual([
        { startMinute: 480, endMinute: 555, label: 'Tiếng Anh' },
        { startMinute: 555, endMinute: 600, label: 'ENG + HSK + KOR', note: 'Ôn tập' },
      ]);
      expect(result.schedule.days.slice(1)).toEqual(blockingWeekdays.slice(1).map(emptyDay));
      await client().get(blocksPath).set('Cookie', otherCookie).expect(200, [{
        id: foreign.id, code: foreign.code, name: foreign.name, description: null,
      }]);

      const catalogOnly = draft(2);
      catalogOnly.blocks = [
        { code: 'ENG', name: 'Tiếng Anh nâng cao', description: '' },
        { code: 'ENG_HSK_KOR', name: 'Tên suy ra khác', createOnly: true },
      ];
      const edited: BlockingImportResult = (await importWeek(catalogOnly).expect(200)).body;
      expect(edited.schedule).toEqual(result.schedule);
      expect(edited.blocks).toContainEqual({ id: legacy.id, code: 'ENG', name: 'Tiếng Anh nâng cao', description: null });
      expect(edited.blocks).toContainEqual(expect.objectContaining({ code: 'ENG_HSK_KOR', name: 'ENG + HSK + KOR' }));
      await importWeek(catalogOnly).expect(200, edited);
    });

    it('enforces permissions, rejects invalid rows, and rolls back the catalog and earlier days on failure', async () => {
      await client().put(importPath).send(draft()).expect(401);
      await importWeek(draft(), viewerCookie).expect(403);
      const duplicates = draft();
      duplicates.blocks = [...catalog, { code: 'eng', name: 'Mã trùng' }];
      await importWeek(duplicates).expect(400);
      const overlaps = draft();
      overlaps.days[0].slots.push({ ...englishTime, startMinute: 500 });
      await importWeek(overlaps).expect(422);

      const missing = draft();
      missing.days[6].slots = [{ ...englishTime, blockCode: 'OUTSIDE' }];
      await prisma.block.create({ data: { accountId: other.id, code: 'OUTSIDE', name: 'Khối bên ngoài' } });
      await importWeek(missing).expect(400);
      expect(await week()).toEqual({ days: blockingWeekdays.map(emptyDay) });
      await client().get(blocksPath).set('Cookie', ownerCookie).expect(200, []);

      const duplicateName = draft();
      duplicateName.blocks = [...catalog, { code: 'ZZZ', name: catalog[0].name }];
      await importWeek(duplicateName).expect(409);
      await client().get(blocksPath).set('Cookie', ownerCookie).expect(200, []);
    });

    it('commits only one import when both requests use the same schedule revision', async () => {
      const edited = draft();
      edited.blocks = [...catalog, { code: 'SECOND', name: 'Khối từ lần nhập thứ hai' }];
      const results = await Promise.all([importWeek(draft()), importWeek(edited, secondTabCookie)]);
      expect(results.map(response => response.status).sort()).toEqual([200, 409]);
      await importWeek(draft()).expect(409).expect(({ body }) => expect(body.code).toBe('BLOCKING_STALE'));
      const winner = results.find(response => response.status === 200)?.body as BlockingImportResult;
      await client().get(blocksPath).set('Cookie', ownerCookie).expect(200, winner.blocks);
      await client().get(schedulePath).set('Cookie', ownerCookie).expect(200, winner.schedule);
    });
  });

  describe('Today blocking', () => {
    const todayPath = '/blocking/today';
    const todaySlot = (blockId: string) => ({ startMinute: 480, endMinute: 540, blockId });

    async function createBlock(code: string, cookie = ownerCookie) {
      const response = await client().post(blocksPath).set('Cookie', cookie).send({ code, name: code }).expect(201);
      return response.body as Block;
    }

    it('overrides only today and leaves the default schedule untouched, then resets', async () => {
      const block = await createBlock('TODAYX');
      const initial = await client().get(todayPath).set('Cookie', ownerCookie).expect(200);
      expect(initial.body).toMatchObject({ customized: false, slots: [] });
      const saved = await client().put(todayPath).set('Cookie', ownerCookie)
        .send({ slots: [todaySlot(block.id)] }).expect(200);
      expect(saved.body).toMatchObject({ customized: true, slots: [todaySlot(block.id)] });
      const schedule = await client().get(schedulePath).set('Cookie', ownerCookie).expect(200);
      expect((schedule.body as { days: { slots: unknown[] }[] }).days.every(day => day.slots.length === 0)).toBe(true);
      const dashboardToday = await client().get(dashboardPath).set('Cookie', ownerCookie).expect(200);
      expect((dashboardToday.body as { slots: unknown[] }).slots).toHaveLength(1);
      const reset = await client().delete(todayPath).set('Cookie', ownerCookie).expect(200);
      expect(reset.body).toMatchObject({ customized: false, slots: [] });
    });

    it('rejects overlaps, foreign blocks, viewers and anonymous callers', async () => {
      const mine = await createBlock('TODAYM');
      const foreign = await createBlock('TODAYF', otherCookie);
      await client().put(todayPath).set('Cookie', ownerCookie)
        .send({ slots: [todaySlot(mine.id), { ...todaySlot(mine.id), startMinute: 500 }] }).expect(422);
      await client().put(todayPath).set('Cookie', ownerCookie).send({ slots: [todaySlot(foreign.id)] }).expect(400);
      await client().put(todayPath).set('Cookie', viewerCookie).send({ slots: [] }).expect(403);
      await client().get(todayPath).set('Cookie', viewerCookie).expect(200);
      await client().get(todayPath).expect(401);
    });
  });

  describe('Dashboard (US-05)', () => {
    function dashboard(date?: string, cookie = ownerCookie) {
      const api = client().get(dashboardPath).set('Cookie', cookie);
      return date === undefined ? api : api.query({ date });
    }

    function currentDashboard(cookie = ownerCookie) {
      return client().get(currentDashboardPath).set('Cookie', cookie);
    }

    it('returns only the active slot and switches at adjacent slot boundaries', async () => {
      const next = { ...languages, startMinute: english.endMinute };
      await put(1, 0, [english, next]).expect(200);
      const service = app.get(DashboardService);
      const read = service.readCurrentBlocking.bind(service);
      let now = new Date();
      const clock = jest.spyOn(service, 'readCurrentBlocking').mockImplementation(id => read(id, now));
      try {
        for (const [time, slot, upcoming] of [
          ['00:59:59', null, [english, next]], ['01:00:00', english, [next]], ['02:29:59', english, [next]],
          ['02:30:00', next, []], ['05:30:00', null, []],
        ] as const) {
          now = new Date(`2026-11-30T${time}Z`);
          await currentDashboard().expect('Cache-Control', 'no-store').expect(200, { slot, upcoming });
        }
      } finally {
        clock.mockRestore();
      }
    });

    it('selects both the weekday and the hour from the account timezone across midnight', async () => {
      const late = { startMinute: 1380, endMinute: 1440, label: 'Chủ nhật' };
      const early = { startMinute: 0, endMinute: 60, label: 'Thứ Hai' };
      await put(7, 0, [late]).expect(200);
      await put(1, 0, [early]).expect(200);
      await put(7, 0, [{ ...late, startMinute: 1020, endMinute: 1080 }], otherCookie).expect(200);
      await client().patch('/me/preferences').set('Cookie', otherCookie).send({ timeZone: 'UTC' }).expect(200);
      const service = app.get(DashboardService);
      const read = service.readCurrentBlocking.bind(service);
      let now = new Date('2026-11-29T16:59:59Z');
      const clock = jest.spyOn(service, 'readCurrentBlocking').mockImplementation(id => read(id, now));
      try {
        await currentDashboard().expect(200, { slot: late, upcoming: [] });
        now = new Date('2026-11-29T17:00:00Z');
        await currentDashboard().expect(200, { slot: early, upcoming: [] });
        await currentDashboard(otherCookie).expect(200, { slot: { ...late, startMinute: 1020, endMinute: 1080 }, upcoming: [] });
      } finally {
        clock.mockRestore();
        await prisma.userPreferences.deleteMany({ where: { accountId: other.id } });
      }
    });

    it('requires Blocking read access for the current slot and returns null for a day with no slots', async () => {
      await client().get(currentDashboardPath).expect(401);
      await currentDashboard(restrictedCookie).expect(403);
      await currentDashboard(viewerCookie).expect(200, { slot: null, upcoming: [] });
      const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
      expect(Object.keys(document.paths[currentDashboardPath]?.get?.responses ?? {}))
        .toEqual(expect.arrayContaining(['200', '401', '403', '500']));
    });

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
      const readDay = jest.spyOn(app.get(TodayBlockingService), 'readLabelled').mockRejectedValueOnce(new Error('Database unavailable'));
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
