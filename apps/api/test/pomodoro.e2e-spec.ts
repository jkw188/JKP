import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  Permission, pomodoroDaySchema, pomodoroTimerSchema,
  type PomodoroCommand, type PomodoroStart, type PomodoroType,
} from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { PomodoroClock } from '../src/time-management/pomodoro/pomodoro.service';

const timerPath = '/pomodoro/timer';
const sessionsPath = '/pomodoro/sessions';
const preferencesPath = '/me/preferences';
const password = 'valid-pomodoro-test-password';
const initialTime = '2026-12-02T01:00:00.000Z';
const date = '2026-12-02';
const timeZone = 'Asia/Ho_Chi_Minh';
const write = [Permission.PomodoroRead, Permission.PomodoroWrite];
const defaults = { timeZone, focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 };

function account(permissions: string[]) {
  return { id: randomUUID(), email: `pomodoro-${randomUUID()}@example.com`, permissions };
}

const owner = account(write);
const other = account(write);
const viewer = account([Permission.PomodoroRead]);
const restricted = account([]);
const accounts = [owner, other, viewer, restricted];

describe('Pomodoro (US-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let secondTabCookie: string;
  let otherCookie: string;
  let viewerCookie: string;
  let restrictedCookie: string;
  let now: number;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    jest.spyOn(app.get(PomodoroClock), 'now').mockImplementation(() => new Date(now));
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({
      data: accounts.map(data => ({ ...data, passwordHash, displayName: 'US-06 tester' })),
    });
    [ownerCookie, secondTabCookie, otherCookie, viewerCookie, restrictedCookie] = await Promise.all(
      [owner, owner, other, viewer, restricted].map(async ({ email }) => {
        const login = await client().post('/auth/login').send({ email, password }).expect(200);
        const cookies: unknown = login.headers['set-cookie'];
        if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') throw new Error('Missing session cookie');
        return cookies[0].split(';')[0];
      }),
    );
  });

  beforeEach(async () => {
    now = Date.parse(initialTime);
    const where = { accountId: { in: accounts.map(({ id }) => id) } };
    await prisma.$transaction([
      prisma.pomodoroSession.deleteMany({ where }), prisma.pomodoroTimer.deleteMany({ where }),
      prisma.userPreferences.deleteMany({ where }),
    ]);
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(({ id }) => id) } } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  function advance(minutes: number) {
    now += minutes * 60_000;
  }

  function startRequest(body: PomodoroStart, cookie = ownerCookie) {
    return client().post(sessionsPath).set('Cookie', cookie).send(body);
  }

  async function start(type: PomodoroType, cookie = ownerCookie) {
    const response = await startRequest({ type }, cookie).expect(201);
    const { activeSession } = pomodoroTimerSchema.parse(response.body);
    if (activeSession?.status !== 'RUNNING') throw new Error('Expected a running session');
    return activeSession;
  }

  function command(id: string, action: PomodoroCommand, cookie = ownerCookie) {
    return client().post(`${sessionsPath}/${id}/${action}`).set('Cookie', cookie);
  }

  async function timer(cookie = ownerCookie) {
    const response = await client().get(timerPath).set('Cookie', cookie).expect(200);
    return pomodoroTimerSchema.parse(response.body);
  }

  async function history(day?: string, cookie = ownerCookie) {
    const query = day ? { date: day } : {};
    const response = await client().get(sessionsPath).query(query).set('Cookie', cookie).expect(200);
    return pomodoroDaySchema.parse(response.body);
  }

  it('TC01 and TC02 restore a running or paused session and complete it at the resumed deadline', async () => {
    const session = await start('FOCUS');
    expect(session).toMatchObject({ durationSeconds: 1500, deadlineAt: '2026-12-02T01:25:00.000Z' });
    advance(10);
    expect(await timer(secondTabCookie)).toMatchObject({
      activeSession: session, serverNow: '2026-12-02T01:10:00.000Z', nextType: null,
    });
    const paused = pomodoroTimerSchema.parse((await command(session.id.toUpperCase(), 'pause').expect(200)).body);
    expect(paused.activeSession).toMatchObject({ status: 'PAUSED', remainingMilliseconds: 900_000, deadlineAt: null });
    advance(60);
    expect((await timer(secondTabCookie)).activeSession).toEqual(paused.activeSession);
    expect((await history()).items).toEqual([]);

    await command(session.id, 'pause', secondTabCookie).expect(409);
    const resumed = pomodoroTimerSchema.parse((await command(session.id, 'resume', secondTabCookie).expect(200)).body);
    expect(resumed.activeSession).toMatchObject({ status: 'RUNNING', deadlineAt: '2026-12-02T02:25:00.000Z' });
    advance(20);
    expect(await timer()).toMatchObject({ activeSession: null, nextType: 'SHORT_BREAK', focusInCycle: 1 });
    expect((await history()).items).toEqual([
      expect.objectContaining({ id: session.id, status: 'COMPLETED', endedAt: '2026-12-02T02:25:00.000Z' }),
    ]);
  });

  it('TC03 serializes two tabs starting and expiring a session at the deadline', async () => {
    const [engBlock, sapBlock] = await Promise.all([
      prisma.block.create({ data: { accountId: owner.id, code: 'ENG', name: 'English' } }),
      prisma.block.create({ data: { accountId: owner.id, code: 'SAP', name: 'SAP Study' } }),
    ]);
    const requests = await Promise.all([
      startRequest({ type: 'FOCUS', blockIds: [engBlock.id] }),
      startRequest({ type: 'FOCUS', blockIds: [sapBlock.id] }, secondTabCookie),
    ]);
    expect(requests.map(response => response.status).sort()).toEqual([201, 409]);
    const { activeSession } = await timer();
    expect(await prisma.pomodoroSession.count({ where: { accountId: owner.id } })).toBe(1);
    await expect(prisma.pomodoroSession.create({
      data: {
        accountId: owner.id, type: 'FOCUS', status: 'PAUSED',
        durationSeconds: 60, remainingMilliseconds: 60_000,
      },
    })).rejects.toMatchObject({ code: 'P2002' });

    advance(25);
    const [state, day] = await Promise.all([timer(secondTabCookie), history()]);
    expect(state).toMatchObject({ activeSession: null, nextType: 'SHORT_BREAK', focusInCycle: 1 });
    expect(day.items).toEqual([expect.objectContaining({ id: activeSession?.id, status: 'COMPLETED' })]);
    expect(day.focusCount).toBe(1);
    expect(await prisma.pomodoroSession.count({ where: { accountId: owner.id } })).toBe(1);
  });

  it('TC04 suggests a long break after every fourth completed focus session', async () => {
    await startRequest({ type: 'SHORT_BREAK' }).expect(409);
    for (let cycle = 1; cycle <= 4; cycle++) {
      await start('FOCUS');
      advance(25);
      const longBreak = cycle === 4;
      const type = longBreak ? 'LONG_BREAK' : 'SHORT_BREAK';
      expect(await timer()).toMatchObject({ nextType: type, focusInCycle: longBreak ? 0 : cycle });
      const rest = await start(type);
      const minutes = longBreak ? 15 : 5;
      expect(rest.durationSeconds).toBe(minutes * 60);
      advance(minutes);
      expect(await timer()).toMatchObject({ nextType: 'FOCUS', focusInCycle: longBreak ? 0 : cycle });
    }
  });

  it('TC05 counts only completed focus and preserves the cycle when focus stops early', async () => {
    const engBlock = await prisma.block.create({ data: { accountId: owner.id, code: 'ENG2', name: 'English 2' } });
    await startRequest({ type: 'FOCUS', blockIds: [engBlock.id] }).expect(201);
    advance(25);
    const rest = await start('SHORT_BREAK');
    advance(5);
    const stopped = await start('FOCUS');
    advance(1);
    const state = pomodoroTimerSchema.parse((await command(stopped.id, 'stop').expect(200)).body);
    expect(state).toMatchObject({ nextType: 'FOCUS', focusInCycle: 1 });
    const day = await history();
    expect(day).toMatchObject({ date, timeZone, focusCount: 1, focusMinutes: 25 });
    expect(day.byBlock).toEqual(expect.arrayContaining([
      expect.objectContaining({
        block: { id: engBlock.id, code: 'ENG2', name: 'English 2' },
        focusCount: 1,
        focusMinutes: 25,
      }),
    ]));
    expect(day.items).toEqual([
      expect.objectContaining({ id: stopped.id, status: 'STOPPED', blocks: [] }),
      expect.objectContaining({ id: rest.id, status: 'COMPLETED' }),
      expect.objectContaining({ type: 'FOCUS', status: 'COMPLETED', blocks: [{ id: engBlock.id, code: 'ENG2', name: 'English 2' }] }),
    ]);
  });

  it('TC06 snapshots duration and uses updated preferences only for the next session', async () => {
    await client().get(preferencesPath).set('Cookie', ownerCookie).expect(200, defaults);
    const original = await start('FOCUS');
    await client().patch(preferencesPath).set('Cookie', ownerCookie).send({ focusMinutes: 30 })
      .expect(200, { ...defaults, focusMinutes: 30 });
    expect((await timer()).activeSession).toEqual(original);
    await command(original.id, 'pause').expect(200);
    expect((await timer()).activeSession).toMatchObject({ status: 'PAUSED', durationSeconds: 1_500 });
    await command(original.id, 'resume').expect(200);
    advance(25);
    const rest = await start('SHORT_BREAK');
    expect(rest.durationSeconds).toBe(300);
    await command(rest.id, 'stop').expect(200);
    expect((await start('FOCUS')).durationSeconds).toBe(1_800);
    expect((await start('FOCUS', otherCookie)).durationSeconds).toBe(1_500);
    expect((await history()).byBlock).toEqual([
      expect.objectContaining({ block: null, focusCount: 1, focusMinutes: 25 }),
    ]);
  });

  it('TC07 attributes a completed session to the local date at endedAt', async () => {
    now = Date.parse('2026-12-02T16:50:00.000Z');
    const session = await start('FOCUS');
    advance(26);
    expect(await history()).toMatchObject({
      date: '2026-12-03', timeZone, focusCount: 1, focusMinutes: 25,
      items: [expect.objectContaining({ id: session.id, endedAt: '2026-12-02T17:15:00.000Z' })],
    });
    expect((await history('2026-12-02')).items).toEqual([]);
    await client().patch(preferencesPath).set('Cookie', ownerCookie).send({ timeZone: 'UTC' }).expect(200);
    expect(await history()).toMatchObject({ date: '2026-12-02', timeZone: 'UTC', focusCount: 1 });
    expect((await history('2026-12-03')).items).toEqual([]);
  });

  it('commits expiration even when a stale command returns 409', async () => {
    const session = await start('FOCUS');
    advance(26);
    await command(session.id, 'stop', secondTabCookie).expect(409);
    const stored = await prisma.pomodoroSession.findUniqueOrThrow({ where: { id: session.id } });
    expect(stored).toMatchObject({ status: 'COMPLETED', endedAt: new Date(session.deadlineAt) });
    expect(await timer()).toMatchObject({ nextType: 'SHORT_BREAK', focusInCycle: 1 });
  });

  it('records the actual focused time, including sessions stopped early', async () => {
    const stopped = await start('FOCUS');
    advance(4);
    await command(stopped.id, 'pause').expect(200);
    advance(30);
    await command(stopped.id, 'resume').expect(200);
    advance(3);
    await command(stopped.id, 'stop').expect(200);
    const completed = await start('FOCUS');
    advance(25);
    expect((await history()).items).toEqual([
      expect.objectContaining({ id: completed.id, status: 'COMPLETED', elapsedMilliseconds: 1_500_000 }),
      expect.objectContaining({ id: stopped.id, status: 'STOPPED', elapsedMilliseconds: 420_000 }),
    ]);
    expect((await timer()).activeSession).toBeNull();
  });

  it('continues into the next phase once, from any tab, only right after a phase completes', async () => {
    const korBlock = await prisma.block.create({ data: { accountId: owner.id, code: 'KOR', name: 'Korean' } });
    const focus = await startRequest({ type: 'FOCUS', blockIds: [korBlock.id] }).expect(201);
    const focusId = pomodoroTimerSchema.parse(focus.body).activeSession?.id ?? '';
    await command(focusId, 'continue').expect(200, (await client().get(timerPath).set('Cookie', ownerCookie)).body);
    advance(25);
    const [first, second] = await Promise.all([command(focusId, 'continue'), command(focusId, 'continue', secondTabCookie)]);
    const rest = pomodoroTimerSchema.parse(first.body).activeSession;
    expect(rest).toMatchObject({ type: 'SHORT_BREAK', status: 'RUNNING' });
    expect(pomodoroTimerSchema.parse(second.body).activeSession).toEqual(rest);
    advance(5);
    const next = pomodoroTimerSchema.parse((await command(rest?.id ?? '', 'continue').expect(200)).body);
    expect(next.activeSession).toMatchObject({
      type: 'FOCUS',
      blocks: [{ id: korBlock.id, code: 'KOR', name: 'Korean' }],
      status: 'RUNNING',
    });

    await command(next.activeSession?.id ?? '', 'stop').expect(200);
    expect(await timer()).toMatchObject({ activeSession: null });
    await command(next.activeSession?.id ?? '', 'continue').expect(200);
    expect(await timer()).toMatchObject({ activeSession: null, nextType: 'FOCUS' });

    const late = await start('FOCUS');
    advance(40);
    expect((await command(late.id, 'continue').expect(200)).body).toMatchObject({ activeSession: null, nextType: 'SHORT_BREAK' });
    await command(randomUUID(), 'continue').expect(404);
  });

  it('pauses a running focus session when tabs stop sending heartbeats and allows resuming later', async () => {
    const focus = await start('FOCUS');
    await client().post(`${timerPath}/heartbeat`).set('Cookie', ownerCookie).expect(200);
    advance(2);
    // Still within the presence window: session remains running.
    await client().post(`${timerPath}/heartbeat`).set('Cookie', ownerCookie).expect(200);
    expect((await timer()).activeSession).toMatchObject({ id: focus.id, status: 'RUNNING' });

    // No tab reports for 10 minutes (all tabs closed / computer off): pauses at the last heartbeat (2 min elapsed).
    advance(10);
    const paused = await timer();
    expect(paused.activeSession).toMatchObject({
      id: focus.id, status: 'PAUSED', remainingMilliseconds: 23 * 60_000,
    });

    // User returns and can resume the remaining 23 minutes.
    const resumed = pomodoroTimerSchema.parse((await command(focus.id, 'resume').expect(200)).body);
    expect(resumed.activeSession).toMatchObject({ id: focus.id, status: 'RUNNING' });
    advance(23);
    expect(await timer()).toMatchObject({ activeSession: null, nextType: 'SHORT_BREAK', focusInCycle: 1 });

    // Break sessions are not paused when tabs go away.
    const rest = await start('SHORT_BREAK');
    await client().post(`${timerPath}/heartbeat`).set('Cookie', ownerCookie).expect(200);
    advance(5);
    expect(await timer()).toMatchObject({ activeSession: null, nextType: 'FOCUS', focusInCycle: 1 });
    expect((await history()).items[0]).toMatchObject({ id: rest.id, status: 'COMPLETED' });
  });

  it('rejects invalid state transitions, invalid input, and requests without account access', async () => {
    const session = await start('FOCUS');
    await client().get(timerPath).expect(401);
    await client().get(sessionsPath).set('Cookie', restrictedCookie).expect(403);
    await client().get(timerPath).set('Cookie', viewerCookie).expect(200);
    await startRequest({ type: 'FOCUS' }, viewerCookie).expect(403);
    await command(session.id, 'pause', viewerCookie).expect(403);
    await command(session.id, 'pause', otherCookie).expect(404);
    await command(randomUUID(), 'stop').expect(404);
    await command(session.id, 'resume').expect(409);
    await client().post(`${sessionsPath}/${session.id}/finish`).set('Cookie', ownerCookie).expect(400);
    for (const input of [
      { type: 'BREAK' }, { type: 'FOCUS', category: 'OTHER' }, { type: 'SHORT_BREAK', category: 'ENG' },
      { type: 'FOCUS', durationSeconds: 1 }, { type: 'FOCUS', accountId: other.id },
    ]) {
      await client().post(sessionsPath).set('Cookie', ownerCookie).send(input).expect(400);
    }
    await client().get(sessionsPath).query({ date: '2026-02-30' }).set('Cookie', ownerCookie).expect(400);
    await command(session.id, 'pause').expect(200);
    await command(session.id, 'stop').expect(200);
    expect((await history(undefined, otherCookie)).items).toEqual([]);
  });

  it('US-16 TC01/TC02 returns defaults and keeps saved preferences after signing in again', async () => {
    await client().get(preferencesPath).set('Cookie', ownerCookie).expect('Cache-Control', 'no-store').expect(200, defaults);
    const updated = { timeZone: 'UTC', focusMinutes: 30, shortBreakMinutes: 7, longBreakMinutes: 20 };
    const session = request.agent(app.getHttpServer());
    await session.post('/auth/login').send({ email: owner.email, password }).expect(200);
    await session.patch(preferencesPath).send(updated).expect(200, updated);
    await session.post('/auth/logout').expect(204);
    await session.get(preferencesPath).expect(401);
    await session.post('/auth/login').send({ email: owner.email, password }).expect(200);
    await session.get(preferencesPath).expect(200, updated);
    await client().get(preferencesPath).set('Cookie', otherCookie).expect(200, defaults);
  });

  it('US-16 TC03/TC04 resets fields independently and keeps saved values after invalid input', async () => {
    await client().get(preferencesPath).expect(401);
    await client().patch(preferencesPath).send({ focusMinutes: 30 }).expect(401);
    await client().get(preferencesPath).set('Cookie', restrictedCookie).expect(200, defaults);
    const patch = (body: object) => client().patch(preferencesPath).set('Cookie', ownerCookie).send(body);
    const updated = { timeZone: 'UTC', focusMinutes: 30, shortBreakMinutes: 7, longBreakMinutes: 20 };
    await patch(updated).expect(200, updated);
    await patch({ focusMinutes: 50 }).set('Origin', 'https://example.net').expect(403);
    await patch({}).expect(400);
    await patch({ accountId: other.id }).expect(400);
    for (const [field, value] of [
      ['timeZone', 'Not/AZone'], ['timeZone', '+05:00'], ['focusMinutes', 121],
      ['longBreakMinutes', 2.5], ['shortBreakMinutes', 0], ['focusMinutes', '30'],
    ] as const) {
      await patch({ [field]: value }).expect(400).expect(({ body }) => {
        expect(body.issues).toContainEqual({ field, message: expect.any(String) });
      });
    }
    await client().get(preferencesPath).set('Cookie', ownerCookie).expect(200, updated);
    await patch({ focusMinutes: null }).expect(200, { ...updated, focusMinutes: 25 });
    await patch({ timeZone: null, focusMinutes: null, shortBreakMinutes: null, longBreakMinutes: null })
      .expect(200, defaults);
    expect(await prisma.userPreferences.findUnique({ where: { accountId: owner.id } })).toEqual({
      accountId: owner.id, timeZone: null, focusMinutes: null, shortBreakMinutes: null, longBreakMinutes: null,
    });
  });

  it('US-16 preserves concurrent first updates to separate preference fields', async () => {
    await Promise.all([
      client().patch(preferencesPath).set('Cookie', ownerCookie).send({ focusMinutes: 45 }).expect(200),
      client().patch(preferencesPath).set('Cookie', secondTabCookie).send({ timeZone: 'UTC' }).expect(200),
    ]);
    await client().get(preferencesPath).set('Cookie', ownerCookie).expect(200, {
      ...defaults, focusMinutes: 45, timeZone: 'UTC',
    });
  });

  it('US-16 documents partial and nullable preferences and validation errors in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    expect(document.paths[preferencesPath]?.get?.responses).toHaveProperty('200');
    expect(document.paths[preferencesPath]?.patch).toMatchObject({
      requestBody: { content: { 'application/json': { schema: {
        minProperties: 1, additionalProperties: false,
        properties: { focusMinutes: { type: 'integer', minimum: 1, maximum: 120, nullable: true } },
      } } } },
      responses: Object.fromEntries(['200', '400', '401', '403', '500'].map(code => [code, expect.any(Object)])),
    });
  });

  it('documents timer, history, and commands in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(document.paths[timerPath]?.get?.responses).toHaveProperty('200');
    expect(document.paths[sessionsPath]?.get?.parameters).toContainEqual(expect.objectContaining({
      name: 'date', in: 'query', required: false, schema: expect.objectContaining({ type: 'string', format: 'date' }),
    }));
    expect(document.paths[sessionsPath]?.post?.responses).toHaveProperty('201');
    const operation = document.paths[`${sessionsPath}/{id}/{command}`]?.post;
    expect(Object.keys(operation?.responses ?? {})).toEqual(expect.arrayContaining(['200', '400', '401', '403', '404', '409']));
  });
});
