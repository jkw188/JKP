import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, type ActionLogCreate, type ActionLogDto, type FeatureState } from '@jkp/contracts';
import type { FeaturePolicy } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditWriterService } from '../src/audit-log/audit-writer.service';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const key = { featureCode: 'ACTION_LOG' } as const;
const policyPath = '/admin/feature-policies';
const logPath = '/action-logs';
const logDate = '2026-11-09';
const accounts = {
  admin: { id: randomUUID(), permissions: [Permission.FeatureControlRead, Permission.FeatureControlWrite, Permission.AuditReadSystem] },
  secondAdmin: { id: randomUUID(), permissions: [Permission.FeatureControlRead, Permission.FeatureControlWrite] },
  writer: { id: randomUUID(), permissions: [Permission.ActionPlanRead, Permission.ActionLogRead, Permission.ActionLogWrite, Permission.AnalyticsRead] },
  reader: { id: randomUUID(), permissions: [Permission.ActionPlanRead, Permission.ActionLogRead, Permission.FeatureControlRead] },
  noPlan: { id: randomUUID(), permissions: [Permission.ActionLogRead, Permission.ActionLogWrite] },
};
type AccountKey = keyof typeof accounts;

describe('US-12 Action Log feature control', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let previousPolicy: FeaturePolicy | null | undefined;
  let actionId: string;
  let periodId: string;
  const cookies = {} as Record<AccountKey, string>;
  const client = () => request(app.getHttpServer());
  const get = (account: AccountKey, path: string) => client().get(path).set('Cookie', cookies[account]);
  const setPolicy = (account: AccountKey, state: FeatureState, revision: number) =>
    client().put(`${policyPath}/${key.featureCode}`).set('Cookie', cookies[account]).send({ state, revision });
  const createLog = (input: ActionLogCreate) => client().post(logPath).set('Cookie', cookies.writer).send(input);
  const logInput = (): ActionLogCreate => ({
    clientRequestId: randomUUID(), actionId, logDate, title: 'Đọc sách', category: 'BOOK', content: 'Ghi chú kiểm thử',
  });
  const auditCount = () => prisma.auditEvent.count({ where: { actorAccountId: { in: [accounts.admin.id, accounts.secondAdmin.id] } } });

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    previousPolicy = await prisma.featurePolicy.findUnique({ where: key });
    const password = 'valid-us12-test-password';
    const passwordHash = await hashPassword(password);
    for (const account of Object.keys(accounts) as AccountKey[]) {
      const { id, permissions } = accounts[account];
      const email = `feature-${id}@example.com`;
      await prisma.user.create({ data: { id, email, displayName: account, passwordHash, permissions } });
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const header: unknown = response.headers['set-cookie'];
      if (!Array.isArray(header) || typeof header[0] !== 'string') throw new Error('Missing session cookie');
      cookies[account] = header[0].split(';')[0];
    }
    const accountId = accounts.writer.id;
    const field = await prisma.actionField.create({ data: { accountId, name: 'Học tập' } });
    const action = await prisma.action.create({ data: { accountId, fieldId: field.id, name: 'Đọc sách' } });
    actionId = action.id;
    const period = await prisma.planPeriod.create({ data: {
      accountId, periodType: 'DAY', label: 'Kỳ ngày',
      startDate: new Date(logDate), endDate: new Date(logDate),
    } });
    periodId = period.id;
    const quarter = await prisma.planPeriod.create({ data: {
      accountId, periodType: 'QUARTER', label: 'Kỳ quý',
      startDate: new Date(logDate), endDate: new Date('2027-02-08'),
    } });
    const project = await prisma.quarterProject.create({ data: { accountId, quarterPeriodId: quarter.id } });
    await prisma.actionLogRegistration.create({ data: { accountId, actionId, quarterProjectId: project.id } });
  });

  beforeEach(async () => {
    const baseline = { state: 'ENABLED', revision: 0, updatedAt: null, updatedByAccountId: null } as const;
    await prisma.featurePolicy.upsert({ where: key, create: { ...key, ...baseline }, update: baseline });
  });

  afterAll(async () => {
    try {
      if (!prisma) return;
      if (previousPolicy) await prisma.featurePolicy.upsert({ where: key, create: previousPolicy, update: previousPolicy });
      else if (previousPolicy === null) await prisma.featurePolicy.deleteMany({ where: key });
      await prisma.auditEvent.deleteMany({ where: { actorAccountId: { in: Object.values(accounts).map(({ id }) => id) } } });
      await prisma.user.deleteMany({ where: { id: { in: Object.values(accounts).map(({ id }) => id) } } });
    } finally {
      await app?.close();
    }
  });

  it('TC01–TC02 returns effective rights, validates policy inputs and denies unauthorized changes', async () => {
    await prisma.featurePolicy.delete({ where: key });
    const before = await auditCount();
    const initial = { ...key, state: 'ENABLED', revision: 0 };
    await get('admin', policyPath).expect(200, { items: [initial] });
    await get('reader', policyPath).expect(200, { items: [initial] });
    for (const [account, canRead, canWrite] of [
      ['writer', true, true], ['reader', true, false], ['noPlan', false, false], ['admin', false, false],
    ] as const) {
      await get(account, '/features').expect(200, { items: [{ ...key, state: 'ENABLED', canRead, canWrite }] });
    }
    await client().get('/features').expect(401);
    await client().get(policyPath).expect(401);
    await get('writer', policyPath).expect(403);
    await setPolicy('writer', 'LOCKED', 0).expect(403);
    await setPolicy('reader', 'LOCKED', 0).expect(403);
    const badUpdate = (code: string, input: object) =>
      client().put(`${policyPath}/${code}`).set('Cookie', cookies.admin).send(input);
    await badUpdate('UNKNOWN', { state: 'LOCKED', revision: 0 }).expect(404);
    await badUpdate(key.featureCode, { state: 'READ_ONLY', revision: 0 }).expect(400);
    await badUpdate(key.featureCode, { state: 'LOCKED', revision: -1 }).expect(400);
    await get('admin', policyPath).expect(200, { items: [initial] });
    expect(await auditCount()).toBe(before);
  });

  it('TC03–TC06 applies all states to log reads, writes and reports and preserves existing data', async () => {
    const saved: ActionLogDto = (await createLog(logInput()).expect(201)).body;
    const path = `${logPath}/${saved.id}`;
    const reportPath = `/reports/period-overview?periodId=${periodId}`;
    const expectBlock = async (status: number, code: string) => {
      const expectCode = (response: { body: unknown }) => expect(response.body).toMatchObject({ statusCode: status, code });
      await createLog(logInput()).expect(status).expect(expectCode);
      await client().patch(path).set('Cookie', cookies.writer).send({ title: 'Đổi tiêu đề' }).expect(status).expect(expectCode);
      await client().delete(path).set('Cookie', cookies.writer).expect(status).expect(expectCode);
    };
    await setPolicy('admin', 'LOCKED', 0).expect(200);
    await get('writer', '/features').expect(200, { items: [{ ...key, state: 'LOCKED', canRead: true, canWrite: false }] });
    await get('writer', logPath).expect(200, { items: [saved], nextCursor: null });
    await get('writer', path).expect(200, saved);
    await get('reader', path).expect(404);
    await expectBlock(423, 'FEATURE_LOCKED');
    expect((await get('writer', reportPath).expect(200)).body.actionLogs)
      .toEqual({ state: 'OK', data: { logCount: 1, actionsWithLogs: 1 } });

    await setPolicy('admin', 'DISABLED', 1).expect(200);
    await get('writer', '/features').expect(200, { items: [{ ...key, state: 'DISABLED', canRead: false, canWrite: false }] });
    for (const pathToRead of [logPath, path]) {
      await get('writer', pathToRead).expect(403)
        .expect(({ body }) => expect(body).toMatchObject({ statusCode: 403, code: 'FEATURE_DISABLED' }));
    }
    await expectBlock(403, 'FEATURE_DISABLED');
    expect((await get('writer', reportPath).expect(200)).body.actionLogs).toEqual({ state: 'UNAVAILABLE' });

    await setPolicy('admin', 'ENABLED', 2).expect(200);
    await get('writer', path).expect(200, saved);
    await client().patch(path).set('Cookie', cookies.writer).send({ note: 'Đã mở lại' }).expect(200);
    await createLog(logInput()).expect(201);
    await client().delete(path).set('Cookie', cookies.writer).expect(204);
  });

  it('TC07 resolves concurrent updates against the current revision and makes same-state requests idempotent', async () => {
    const before = await auditCount();
    const updates = await Promise.all([setPolicy('admin', 'LOCKED', 0), setPolicy('secondAdmin', 'DISABLED', 0)]);
    expect(updates.map(result => result.status).sort()).toEqual([200, 409]);
    const current = updates.find(result => result.status === 200)!.body;
    expect(current).toMatchObject({ ...key, revision: 1 });
    await setPolicy('admin', current.state, 0).expect(200, current);
    await get('admin', policyPath).expect(200, { items: [current] });
    expect(await auditCount()).toBe(before + 1);
  });

  it('TC08 exposes the committed audit and rolls back if recording the next change fails', async () => {
    const before = await auditCount();
    const committed = (await setPolicy('admin', 'LOCKED', 0).expect(200)).body;
    expect(committed).toMatchObject({ ...key, state: 'LOCKED', revision: 1, updatedByAccountId: accounts.admin.id });
    const { body } = await get('admin', '/audit-events?scope=SYSTEM&objectId=ACTION_LOG').expect(200);
    expect(body.items).toEqual(expect.arrayContaining([expect.objectContaining({
      actorAccountId: accounts.admin.id, eventType: 'FEATURE_POLICY_CHANGED',
      details: { ...key, before: 'ENABLED', after: 'LOCKED', revision: 1 },
    })]));
    const failure = jest.spyOn(app.get(AuditWriterService), 'recordFeaturePolicy')
      .mockRejectedValueOnce(new Error('Audit write failed'));
    try {
      await setPolicy('admin', 'DISABLED', 1).expect(500);
      await get('admin', policyPath).expect(200, { items: [committed] });
      expect(await auditCount()).toBe(before + 1);
    } finally {
      failure.mockRestore();
    }
  });

  it('checks the policy lock again after a concurrent change commits and rejects the waiting write', async () => {
    const writer = app.get(AuditWriterService);
    const writeAudit = writer.recordFeaturePolicy.bind(writer);
    let release!: () => void;
    let policyWritten!: () => void;
    const pendingAudit = new Promise<void>(resolve => { release = resolve; });
    const policyWrite = new Promise<void>(resolve => { policyWritten = resolve; });
    const spy = jest.spyOn(writer, 'recordFeaturePolicy').mockImplementationOnce(async (...args) => {
      policyWritten();
      await pendingAudit;
      return writeAudit(...args);
    });
    const lockRequest = setPolicy('admin', 'LOCKED', 0).then(response => response);
    const input = logInput();
    let logRequest: typeof lockRequest | undefined;
    try {
      await Promise.race([policyWrite, lockRequest.then(() => { throw new Error('Policy update did not reach audit'); })]);
      expect((await get('writer', '/features').expect(200)).body.items[0].state).toBe('ENABLED');
      logRequest = createLog(input).then(response => response);
      let waiting = false;
      for (let attempt = 0; attempt < 40 && !waiting; attempt++) {
        const [result] = await prisma.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%FROM "FeaturePolicy"%FOR SHARE%'
          ) AS waiting`;
        waiting = result.waiting;
        if (!waiting) await delay(20);
      }
      expect(waiting).toBe(true);
      release();
      expect((await lockRequest).status).toBe(200);
      expect(await logRequest).toMatchObject({ status: 423, body: { code: 'FEATURE_LOCKED' } });
      expect(await prisma.actionLogRequest.count({ where: { clientRequestId: input.clientRequestId } })).toBe(0);
    } finally {
      release();
      await Promise.allSettled([lockRequest, logRequest]);
      spy.mockRestore();
    }
  });

  it('documents US-12 endpoints and the Action Log feature responses in OpenAPI', () => {
    const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(paths['/features'].get?.responses).toHaveProperty('200');
    expect(paths[policyPath].get?.responses).toHaveProperty('403');
    const policyUpdate = paths[`${policyPath}/{code}`].put?.responses;
    expect(policyUpdate).toHaveProperty('404');
    expect(policyUpdate).toHaveProperty('409');
    expect(paths[logPath].post?.responses).toHaveProperty('423');
    expect(paths[`${logPath}/{id}`].patch?.responses).toHaveProperty('423');
    expect(paths[`${logPath}/{id}`].delete?.responses).toHaveProperty('423');
  });
});
