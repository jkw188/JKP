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

const write = [Permission.ReflectionRead, Permission.ReflectionWrite, Permission.ActionPlanRead, Permission.ActionPlanWrite];
const accounts = [write, write, [Permission.ReflectionRead], []].map(permissions => {
  const id = randomUUID();
  return { id, email: `reflection-${id}@example.com`, displayName: 'US-11 tester', permissions };
});
const route = '/reflections';
const yesterday = '2026-12-03';
const today = '2026-12-04';
const ownerInput: ReflectionSave = {
  revision: 0,
  content: 'Đã có thời gian đọc sách và ôn bài',
  rating: 4,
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
  const listWeek = (weekStart?: string, cookie = ownerCookie) =>
    client().get(`${route}/week`).set('Cookie', cookie).query(weekStart ? { weekStart } : {});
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
    await prisma.reflectionActionLink.deleteMany({ where: { accountId } });
    await prisma.actionPeriodStatus.deleteMany({ where: { accountId } });
    await prisma.actionField.deleteMany({ where: { accountId } });
    await prisma.planPeriod.deleteMany({ where: { accountId } });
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

  it('TC01 creates and reads entries and paginates by week (Monday to Sunday)', async () => {
    await getDay(yesterday).expect(200, { entryDate: yesterday, entry: null });
    const dayOne = { ...ownerInput, content: '  Được nghỉ ngơi  ', rating: 2 };
    await save('2026-11-29', ownerInput).expect(201);
    await save('2026-11-30', ownerInput).expect(201);
    await save(today, ownerInput).expect(201, { ...ownerInput, entryDate: today, revision: 1 });
    const previous = await save(yesterday, dayOne).expect(201, {
      ...dayOne, entryDate: yesterday, content: 'Được nghỉ ngơi', revision: 1,
    });
    await list().expect(200, { month: '2026-12', entryDates: [yesterday, today] });
    await listWeek().expect(200, {
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06',
      prevWeekStart: '2026-11-23',
      nextWeekStart: null,
      items: [
        { ...ownerInput, entryDate: today, revision: 1 },
        previous.body,
        { ...ownerInput, entryDate: '2026-11-30', revision: 1 },
      ],
    });
    await listWeek('2026-11-23').expect(200, {
      weekStart: '2026-11-23',
      weekEnd: '2026-11-29',
      prevWeekStart: '2026-11-16',
      nextWeekStart: '2026-11-30',
      items: [{ ...ownerInput, entryDate: '2026-11-29', revision: 1 }],
    });
    await getDay(yesterday).expect(200, { entryDate: yesterday, entry: previous.body });
  });

  it('TC02 updates only the date opened for editing', async () => {
    const previous = await save(yesterday, ownerInput).expect(201);
    const current = await save(today, { ...ownerInput, rating: 5 }).expect(201);
    const edited = { ...previous.body, content: 'Đã hoàn thành kế hoạch ôn bài' };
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
    await save(yesterday, { revision: 0, content: ' \t\n ', rating: 3 })
      .expect(201, { revision: 1, entryDate: yesterday, content: null, rating: 3 });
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
    await save(today, { revision: 1, content: '  ', rating: null })
      .expect(400).expect(({ body }) => expect(body.message).toBe('Nhập nội dung nhật ký hoặc điểm tự đánh giá.'));
    await getDay(today).expect(200, { entryDate: today, entry: body });
  });

  it('links Reflection to Action Plan, creates "Nhật ký" action with targets, and auto-marks Daily and Weekly FINISHED', async () => {
    now = new Date('2026-12-06T10:00:00Z');
    const field = await prisma.actionField.create({
      data: { accountId: accounts[0].id, name: 'Cá nhân' },
    });
    const weekDays = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
    const dayPeriods = await Promise.all(
      weekDays.map(day =>
        prisma.planPeriod.create({
          data: {
            accountId: accounts[0].id,
            periodType: 'DAY',
            label: day,
            startDate: new Date(`${day}T00:00:00.000Z`),
            endDate: new Date(`${day}T00:00:00.000Z`),
          },
        }),
      ),
    );
    const weekPeriod = await prisma.planPeriod.create({
      data: {
        accountId: accounts[0].id,
        periodType: 'WEEK',
        label: 'Tuần 1',
        startDate: new Date('2026-11-30T00:00:00.000Z'),
        endDate: new Date('2026-12-06T00:00:00.000Z'),
      },
    });

    await client().get(`${route}/action-plan-link`).set('Cookie', ownerCookie).expect(200, { link: null });
    const { body: link } = await client()
      .post(`${route}/action-plan-link`)
      .set('Cookie', ownerCookie)
      .send({ fieldId: field.id })
      .expect(201);
    expect(link).toEqual({
      actionId: expect.any(String),
      actionName: 'Nhật ký',
      fieldId: field.id,
      fieldName: 'Cá nhân',
    });

    const targets = await prisma.actionTarget.findMany({ where: { actionId: link.actionId } });
    expect(Object.fromEntries(targets.map(t => [t.periodType, t.targetText]))).toEqual({
      DAY: 'Duy trì mỗi ngày',
      WEEK: 'Duy trì 1 tuần',
      MONTH: 'Duy trì 1 tháng',
      QUARTER: 'Duy trì 1 quý',
      YEAR: 'Duy trì 1 năm',
      TRIENNIALLY: 'Duy trì 3 năm',
    });

    for (const day of weekDays.slice(0, 6)) {
      await save(day, ownerInput).expect(201);
    }
    const day0Status = await prisma.actionPeriodStatus.findUnique({
      where: { actionId_periodId: { actionId: link.actionId, periodId: dayPeriods[0].id } },
    });
    expect(day0Status?.status).toBe('FINISHED');

    const weekBefore7th = await prisma.actionPeriodStatus.findUnique({
      where: { actionId_periodId: { actionId: link.actionId, periodId: weekPeriod.id } },
    });
    expect(weekBefore7th).toBeNull();

    await save(weekDays[6], ownerInput).expect(201);
    const weekAfter7th = await prisma.actionPeriodStatus.findUnique({
      where: { actionId_periodId: { actionId: link.actionId, periodId: weekPeriod.id } },
    });
    expect(weekAfter7th?.status).toBe('FINISHED');

    await client().delete(`${route}/action-plan-link`).set('Cookie', ownerCookie).expect(204);
    await client().get(`${route}/action-plan-link`).set('Cookie', ownerCookie).expect(200, { link: null });
  });

  it.each([0, 1])('TC05 handles concurrent writes and retries at revision %i', async revision => {
    if (revision === 1) await save(today, ownerInput).expect(201);
    const inputs = [
      { ...ownerInput, revision, content: 'Bản nháp A' },
      { ...ownerInput, revision, content: 'Bản nháp B' },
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

  it('requires a session and the appropriate permissions and rejects a supplied account ID', async () => {
    await client().get(route).expect(401);
    await client().get(`${route}/week`).expect(401);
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

  it('documents the list, week, action-plan-link and date operations in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const day = document.paths[`${route}/{entryDate}`];
    expect(document.paths[route]?.get?.parameters).toContainEqual(expect.objectContaining({ name: 'month', required: false }));
    expect(document.paths[`${route}/week`]?.get?.responses?.['200']).toBeDefined();
    expect(document.paths[`${route}/action-plan-link`]?.post?.responses?.['201']).toBeDefined();
    expect(Object.keys(day?.get?.responses ?? {})).toEqual(expect.arrayContaining(['200', '400', '401', '403']));
    expect(Object.keys(day?.put?.responses ?? {})).toEqual(expect.arrayContaining(['200', '201', '400', '401', '403', '409']));
  });
});
