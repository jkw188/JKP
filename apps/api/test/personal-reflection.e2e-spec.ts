import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, type ReflectionSave } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { UserPreferencesService } from '../src/user-preferences/user-preferences.service';

const write = [Permission.ReflectionRead, Permission.ReflectionWrite];
const accounts = [write, write, [Permission.ReflectionRead], []].map(permissions => {
  const id = randomUUID();
  return { id, email: `reflection-${id}@example.com`, displayName: 'US-11 tester', permissions };
});
const route = '/reflections';
const yesterday = '2026-12-03';
const today = '2026-12-04';
const ownerInput: ReflectionSave = {
  revision: 0, gratitudeText: 'Đã có thời gian đọc sách', reflectionText: 'Muốn dành thêm thời gian ôn bài', rating: 4,
};

describe('US-11 personal reflection', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let readerCookie: string;
  let restrictedCookie: string;
  let now: Date;
  const accountIds = accounts.map(({ id }) => id);
  const client = () => request(app.getHttpServer());
  const getDay = (date: string, cookie = ownerCookie) => client().get(`${route}/${date}`).set('Cookie', cookie);
  const list = (month?: string, cookie = ownerCookie) => client().get(route).set('Cookie', cookie).query(month ? { month } : {});
  const save = (date: string, input: object, cookie = ownerCookie) =>
    client().put(`${route}/${date}`).set('Cookie', cookie).send(input);

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const preferences = app.get(UserPreferencesService);
    const getToday = preferences.getToday.bind(preferences);
    jest.spyOn(preferences, 'getToday').mockImplementation((accountId, _, db) => getToday(accountId, now, db));
    const password = 'reflection-test-password';
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(account => ({ ...account, passwordHash })) });
    [ownerCookie, otherCookie, readerCookie, restrictedCookie] = await Promise.all(accounts.map(async ({ email }) => {
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const cookies: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') throw new Error('Missing session cookie');
      return cookies[0].split(';')[0];
    }));
  });

  beforeEach(async () => {
    now = new Date('2026-12-04T10:00:00Z');
    if (!prisma) return;
    const accountId = { in: accountIds };
    await prisma.dailyReflection.deleteMany({ where: { accountId } });
    await prisma.userPreferences.deleteMany({ where: { accountId } });
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accountIds } } });
    } finally {
      await app?.close();
      jest.restoreAllMocks();
    }
  });

  it('TC01 creates and reads two days and lists only recorded dates within the requested month', async () => {
    await getDay(yesterday).expect(200, { entryDate: yesterday, entry: null });
    const dayOne = { ...ownerInput, gratitudeText: '  Được nghỉ ngơi  ', rating: 2 };
    await save('2026-11-30', ownerInput).expect(201);
    await save(today, ownerInput).expect(201, { ...ownerInput, entryDate: today, revision: 1 });
    const previous = await save(yesterday, dayOne).expect(201, {
      ...dayOne, entryDate: yesterday, gratitudeText: 'Được nghỉ ngơi', revision: 1,
    });
    await list().expect(200, { month: '2026-12', entryDates: [yesterday, today] });
    await list('2026-11').expect(200, { month: '2026-11', entryDates: ['2026-11-30'] });
    await getDay(yesterday).expect(200, { entryDate: yesterday, entry: previous.body });
    await getDay(today).expect(200, { entryDate: today, entry: { ...ownerInput, entryDate: today, revision: 1 } });
  });

  it('TC02 updates only the date opened for editing', async () => {
    const previous = await save(yesterday, ownerInput).expect(201);
    const current = await save(today, { ...ownerInput, rating: 5 }).expect(201);
    const edited = { ...previous.body, reflectionText: 'Đã hoàn thành kế hoạch ôn bài' };
    const { entryDate, ...input } = edited;
    await save(entryDate, input).expect(200, { ...edited, revision: 2 });
    await getDay(yesterday).expect(200, { entryDate: yesterday, entry: { ...edited, revision: 2 } });
    await getDay(today).expect(200, { entryDate: today, entry: current.body });
  });

  it('TC03 stores a nullable rating and accepts a rating as the only content', async () => {
    const textOnly = { ...ownerInput, rating: null };
    await save(today, textOnly).expect(201, { ...textOnly, entryDate: today, revision: 1 });
    const rated = { ...textOnly, rating: 5, revision: 1 };
    await save(today, rated).expect(200, { ...rated, entryDate: today, revision: 2 });
    const cleared = { ...textOnly, revision: 3, entryDate: today };
    await save(today, { ...textOnly, revision: 2 }).expect(200, cleared);
    await getDay(today).expect(200, { entryDate: today, entry: cleared });
    await save(yesterday, { revision: 0, gratitudeText: null, reflectionText: ' \t\n ', rating: 3 })
      .expect(201, { revision: 1, entryDate: yesterday, gratitudeText: null, reflectionText: null, rating: 3 });
  });

  it('TC04 rejects invalid ratings, dates, months and empty content without changing the entry', async () => {
    const { body } = await save(today, ownerInput).expect(201);
    for (const rating of [0, 6, 2.5, '5']) {
      await save(today, { ...ownerInput, rating, revision: 1 }).expect(400)
        .expect(({ body }) => expect(body.field).toBe('rating'));
    }
    for (const date of ['2026-12-05', '2026-02-30', '2026-1-01', '0000-01-01']) {
      await save(date, ownerInput).expect(400).expect(({ body }) => expect(body.field).toBe('entryDate'));
      await getDay(date).expect(400);
    }
    for (const month of ['2026-13', '2026-1', '0000-12']) await list(month).expect(400);
    await client().get(`${route}?month=2026-12&month=2026-11`).set('Cookie', ownerCookie).expect(400);
    await save(today, { revision: 1, gratitudeText: '  ', reflectionText: '\t\n', rating: null })
      .expect(400).expect(({ body }) => expect(body.message).toBe('Nhập điều biết ơn, tự đánh giá hoặc chọn điểm.'));
    await getDay(today).expect(200, { entryDate: today, entry: body });
  });

  it.each([0, 1])('TC05 handles concurrent writes and retries at revision %i', async revision => {
    if (revision === 1) await save(today, ownerInput).expect(201);
    const inputs = [
      { ...ownerInput, revision, reflectionText: 'Bản nháp A' },
      { ...ownerInput, revision, reflectionText: 'Bản nháp B' },
    ];
    const results = await Promise.all(inputs.map(input => save(today, input)));
    const success = revision === 0 ? 201 : 200;
    expect(results.map(result => result.status).sort()).toEqual([success, 409]);
    const winner = results.findIndex(result => result.status === success);
    const saved = results[winner].body;
    expect(saved.revision).toBe(revision + 1);
    await save(today, inputs[winner]).expect(200, saved);
    await save(today, inputs[1 - winner]).expect(409);
    await getDay(today).expect(200, { entryDate: today, entry: saved });
    expect(await prisma.dailyReflection.count({ where: { accountId: accounts[0].id } })).toBe(1);
  });

  it('TC06 uses the local calendar at UTC rollover and keeps persisted dates when changing the time zone', async () => {
    now = new Date('2026-11-30T17:00:00Z');
    const december = '2026-12-01';
    await client().patch('/me/preferences').set('Cookie', otherCookie).send({ timeZone: 'UTC' }).expect(200);
    await list().expect(200, { month: '2026-12', entryDates: [] });
    await list(undefined, otherCookie).expect(200, { month: '2026-11', entryDates: [] });
    await save(december, ownerInput, otherCookie).expect(400);
    const { body } = await save(december, ownerInput).expect(201);
    await client().patch('/me/preferences').set('Cookie', ownerCookie).send({ timeZone: 'UTC' }).expect(200);
    await list('2026-12').expect(200, { month: '2026-12', entryDates: [december] });
    now = new Date('2026-12-01T00:00:00Z');
    await getDay(december).expect(200, { entryDate: december, entry: body });
  });

  it('TC07 isolates the same day in two accounts and returns only the owner’s monthly dates', async () => {
    const first = await save(today, ownerInput).expect(201);
    await getDay(today, otherCookie).expect(200, { entryDate: today, entry: null });
    await list(undefined, otherCookie).expect(200, { month: '2026-12', entryDates: [] });
    const otherInput = { ...ownerInput, gratitudeText: 'Nội dung riêng của B', rating: 1 };
    await save(today, otherInput, otherCookie).expect(201);
    const different = { ...otherInput, reflectionText: 'Đã cập nhật', revision: 1 };
    const second = await save(today, different, otherCookie).expect(200);
    await getDay(today, otherCookie).expect(200, { entryDate: today, entry: second.body });
    await getDay(today).expect(200, { entryDate: today, entry: first.body });
  });

  it('requires a session and the appropriate permissions and rejects a supplied account ID', async () => {
    await client().get(route).expect(401);
    await client().get(`${route}/${today}`).expect(401);
    await client().put(`${route}/${today}`).send(ownerInput).expect(401);
    await list(undefined, restrictedCookie).expect(403);
    await getDay(today, restrictedCookie).expect(403);
    await save(today, ownerInput, restrictedCookie).expect(403);
    await getDay(today, readerCookie).expect(200, { entryDate: today, entry: null });
    await save(today, ownerInput, readerCookie).expect(403);
    await save(today, { ...ownerInput, accountId: accounts[1].id }).expect(400);
    await list().expect(200, { month: '2026-12', entryDates: [] });
  });

  it('documents the list and date operations in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const day = document.paths[`${route}/{entryDate}`];
    expect(document.paths[route]?.get?.parameters).toContainEqual(expect.objectContaining({ name: 'month', required: false }));
    expect(Object.keys(day?.get?.responses ?? {})).toEqual(expect.arrayContaining(['200', '400', '401', '403']));
    expect(Object.keys(day?.put?.responses ?? {})).toEqual(expect.arrayContaining(['200', '201', '400', '401', '403', '409']));
  });
});
