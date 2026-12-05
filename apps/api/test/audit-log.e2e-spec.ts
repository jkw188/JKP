import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, auditEventSchema, auditListSchema, auditPageSize, type ActionStatus } from '@jkp/contracts';
import type { FeaturePolicy, FeatureState } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditWriterService } from '../src/audit-log/audit-writer.service';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const planWrite = [Permission.ActionPlanRead, Permission.ActionPlanWrite];
const accounts = {
  admin: { id: randomUUID(), permissions: [
    ...planWrite, Permission.FeatureControlRead, Permission.FeatureControlWrite, Permission.AuditReadOwn, Permission.AuditReadSystem,
  ] },
  owner: { id: randomUUID(), permissions: [...planWrite, Permission.AuditReadOwn] },
  denied: { id: randomUUID(), permissions: [Permission.ActionPlanRead] },
  system: { id: randomUUID(), permissions: [Permission.AuditReadSystem] },
};
type AccountKey = keyof typeof accounts;
const featureCode = 'ACTION_LOG';
const featureKey = { featureCode } as const;
const policyPath = '/admin/feature-policies';
const auditPath = '/audit-events';

describe('US-23 Audit Log', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let previousPolicy: FeaturePolicy | null | undefined;
  const cookies = {} as Record<AccountKey, string>;
  const fixtures = {} as Record<'admin' | 'owner', { actionId: string; periodId: string; fieldId: string }>;

  const client = () => request(app.getHttpServer());
  const get = (account: AccountKey, path: string) => client().get(path).set('Cookie', cookies[account]);
  const read = (account: AccountKey, query: Record<string, string>) => get(account, auditPath).query(query);
  const updatePolicy = (account: AccountKey, state: FeatureState, revision: number) =>
    client().put(`${policyPath}/${featureCode}`).set('Cookie', cookies[account]).send({ state, revision });
  const updateStatus = (account: AccountKey, { actionId, periodId }: typeof fixtures.admin, status: ActionStatus | null) =>
    client().put(`/plan-tracking/${periodId}/items/${actionId}/status`).set('Cookie', cookies[account]).send({ status });
  const events = (account: AccountKey, objectId: string) =>
    prisma.auditEvent.count({ where: { actorAccountId: accounts[account].id, objectId } });

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    previousPolicy = await prisma.featurePolicy.findUnique({ where: featureKey });
    const password = 'us23-test-password';
    const passwordHash = await hashPassword(password);

    for (const key of Object.keys(accounts) as AccountKey[]) {
      const { id, permissions } = accounts[key];
      const email = `us23-${id}@example.com`;
      await prisma.user.create({ data: { id, email, displayName: 'US-23 tester', passwordHash, permissions } });
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const header: unknown = response.headers['set-cookie'];
      if (!Array.isArray(header) || typeof header[0] !== 'string') throw new Error('Missing session cookie');
      cookies[key] = header[0].split(';')[0];
    }
    for (const key of ['admin', 'owner'] as const) {
      const accountId = accounts[key].id;
      const field = await prisma.actionField.create({ data: { accountId, name: 'Lĩnh vực kiểm thử' } });
      const action = await prisma.action.create({
        data: { accountId, fieldId: field.id, name: 'Action kiểm thử', note: 'https://private.example.com/action-note' },
      });
      const period = await prisma.planPeriod.create({
        data: { accountId, label: 'Tuần mẫu', periodType: 'WEEK', startDate: new Date('2026-11-09'), endDate: new Date('2026-11-15') },
      });
      fixtures[key] = { actionId: action.id, periodId: period.id, fieldId: field.id };
    }
  });

  afterAll(async () => {
    try {
      if (!prisma) return;
      const ids = Object.values(accounts).map(account => account.id);
      const actorAccountId = { in: ids };
      await prisma.auditEvent.deleteMany({ where: { actorAccountId } });
      if (previousPolicy) {
        await prisma.featurePolicy.upsert({ where: featureKey, create: previousPolicy, update: previousPolicy });
      } else if (previousPolicy === null) {
        await prisma.featurePolicy.deleteMany({ where: featureKey });
      }
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    } finally {
      await app?.close();
    }
  });

  async function resetPolicy() {
    const policy = { ...featureKey, state: 'ENABLED' as const, revision: 0, updatedAt: null, updatedByAccountId: null };
    await prisma.featurePolicy.upsert({ where: featureKey, create: policy, update: policy });
  }

  it('TC01 records policy transitions with the session actor, UTC time, state and revision', async () => {
    await resetPolicy();
    await get('admin', policyPath).expect(200, { items: [{ featureCode, state: 'ENABLED', revision: 0 }] });
    await updatePolicy('admin', 'LOCKED', 0).expect(200).expect(({ body }) => expect(body).toMatchObject({
      featureCode, state: 'LOCKED', revision: 1, updatedByAccountId: accounts.admin.id,
    }));
    const { body } = await read('system', { scope: 'SYSTEM', eventType: 'FEATURE_POLICY_CHANGED', objectId: featureCode }).expect(200);
    const event = auditListSchema.parse(body).items[0];
    expect(event).toMatchObject({
      scope: 'SYSTEM', actorAccountId: accounts.admin.id, objectType: 'FEATURE_POLICY', objectId: featureCode,
      details: { featureCode, before: 'ENABLED', after: 'LOCKED', revision: 1 },
    });
    expect(event.occurredAt).toMatch(/Z$/);
    expect(Math.abs(Date.now() - Date.parse(event.occurredAt))).toBeLessThan(60_000);
    await get('admin', `${auditPath}/${event.id}`).expect(200, event);
  });

  it('TC02 records update and clear and keeps history when the Action is renamed and deleted', async () => {
    const { periodId, fieldId } = fixtures.admin;
    const accountId = accounts.admin.id;
    const item = await prisma.action.create({ data: { accountId, fieldId, name: 'Action riêng tư', note: 'private-note' } });
    const actionId = item.id;
    await prisma.actionPeriodStatus.create({ data: { accountId, actionId, periodId, status: 'PARTIAL' } });
    const target = { actionId, periodId, fieldId };
    await updateStatus('admin', target, 'FINISHED').expect(200);
    await updateStatus('admin', target, null).expect(200);
    await prisma.action.update({ where: { id: actionId }, data: { name: 'Tên mới' } });
    await prisma.action.delete({ where: { id: actionId } });
    const { body } = await read('admin', { scope: 'OWN', objectId: actionId.toUpperCase() }).expect(200);
    const entries = auditListSchema.parse(body).items;
    expect(entries.map(entry => entry.details)).toEqual(expect.arrayContaining([
      { itemId: actionId, periodId, before: 'PARTIAL', after: 'FINISHED' },
      { itemId: actionId, periodId, before: 'FINISHED', after: null },
    ]));
    expect(entries).toHaveLength(2);
    for (const entry of entries) await get('admin', `${auditPath}/${entry.id}`).expect(200, entry);
  });

  it('TC03 logs each real change once across concurrent requests, replays and denied writes', async () => {
    const target = fixtures.admin;
    await Promise.all([
      updateStatus('admin', target, 'NEW').expect(200),
      updateStatus('admin', target, 'NEW').expect(200),
    ]);
    await updateStatus('denied', target, 'REST').expect(403);
    await updateStatus('owner', target, 'REST').expect(404);
    expect(await events('admin', target.actionId)).toBe(1);

    const before = await events('admin', featureCode);
    await resetPolicy();
    const responses = await Promise.all([
      updatePolicy('admin', 'LOCKED', 0),
      updatePolicy('admin', 'DISABLED', 0),
    ]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    const state = responses.find(response => response.status === 200)!.body.state as FeatureState;
    await updatePolicy('admin', state, 0).expect(200);
    await updatePolicy('owner', state, 1).expect(403);
    expect(await events('admin', featureCode)).toBe(before + 1);
  });

  it('TC04 rolls back each source when PostgreSQL rejects its audit write', async () => {
    const target = fixtures.admin;
    const statusKey = { actionId: target.actionId, periodId: target.periodId };
    await resetPolicy();
    const policyBefore = await prisma.featurePolicy.findUniqueOrThrow({ where: featureKey });
    const statusBefore = await prisma.actionPeriodStatus.findUnique({ where: { actionId_periodId: statusKey } });
    const auditCount = await prisma.auditEvent.count({ where: { actorAccountId: accounts.admin.id } });
    const writer = app.get(AuditWriterService);
    const featureWrite = jest.spyOn(writer, 'recordFeaturePolicy').mockImplementationOnce((tx, _actor, details) =>
      tx.auditEvent.create({ data: {
        scope: 'SYSTEM', scopeAccountId: accounts.admin.id, actorAccountId: accounts.admin.id,
        eventType: 'FEATURE_POLICY_CHANGED', objectType: 'FEATURE_POLICY', objectId: featureCode, details,
      } }).then(() => undefined));
    const actionWrite = jest.spyOn(writer, 'recordActionStatus').mockImplementationOnce((tx, actor, details) =>
      tx.auditEvent.create({ data: {
        scope: 'OWN', scopeAccountId: accounts.owner.id, actorAccountId: actor,
        eventType: 'ACTION_PERIOD_STATUS_CHANGED', objectType: 'ACTION_PERIOD_STATUS', objectId: details.itemId, details,
      } }).then(() => undefined));
    try {
      await updatePolicy('admin', 'LOCKED', policyBefore.revision).expect(500);
      await updateStatus('admin', target, 'FINISHED').expect(500);
      expect(featureWrite).toHaveBeenCalledTimes(1);
      expect(actionWrite).toHaveBeenCalledTimes(1);
      expect(await prisma.featurePolicy.findUnique({ where: featureKey })).toEqual(policyBefore);
      expect(await prisma.actionPeriodStatus.findUnique({ where: { actionId_periodId: statusKey } })).toEqual(statusBefore);
      expect(await prisma.auditEvent.count({ where: { actorAccountId: accounts.admin.id } })).toBe(auditCount);
    } finally {
      featureWrite.mockRestore();
      actionWrite.mockRestore();
    }
  });

  it('TC05 and TC06 isolate accounts and scopes and expose only the permitted event fields', async () => {
    const { actionId, periodId } = fixtures.owner;
    await updateStatus('owner', fixtures.owner, 'PARTIAL').expect(200);
    const { body } = await read('owner', { scope: 'OWN' }).expect(200);
    const own = auditListSchema.parse(body);
    expect(own.items).toHaveLength(1);
    const [entry] = own.items;
    expect(entry).toEqual({
      id: entry.id, scope: 'OWN', scopeAccountId: accounts.owner.id, actorAccountId: accounts.owner.id,
      eventType: 'ACTION_PERIOD_STATUS_CHANGED', objectType: 'ACTION_PERIOD_STATUS', objectId: actionId,
      occurredAt: entry.occurredAt, details: { itemId: actionId, periodId, before: null, after: 'PARTIAL' },
    });
    expect(await prisma.auditEvent.findUnique({ where: { id: entry.id }, select: { details: true } }))
      .toEqual({ details: entry.details });
    expect(auditEventSchema.parse((await get('owner', `${auditPath}/${entry.id}`).expect(200)).body)).toEqual(entry);
    await get('admin', `${auditPath}/${entry.id}`).expect(404);
    await get('system', `${auditPath}/${entry.id}`).expect(404);
    await get('denied', `${auditPath}/${entry.id}`).expect(403);
    await get('owner', `${auditPath}/${randomUUID()}`).expect(404);
    await read('owner', { scope: 'SYSTEM' }).expect(403);
    await read('system', { scope: 'OWN' }).expect(403);
    await read('denied', { scope: 'OWN' }).expect(403);
    await client().get(auditPath).query({ scope: 'OWN' }).expect(401);
  });

  it('TC07 filters inclusive local dates and uses ID to break timestamp ties across pages', async () => {
    const actorAccountId = accounts.admin.id;
    const { periodId } = fixtures.admin;
    const actionId = randomUUID();
    await prisma.userPreferences.upsert({
      where: { accountId: actorAccountId }, create: { accountId: actorAccountId, timeZone: 'America/New_York' },
      update: { timeZone: 'America/New_York' },
    });
    const tied = Array.from({ length: auditPageSize + 2 }, () => randomUUID()).sort().reverse();
    const first = randomUUID();
    const last = randomUUID();
    const rows = [
      ...tied.map(id => [id, '2026-11-01T06:15:00.000Z']),
      [first, '2026-11-02T04:59:59.999Z'], [last, '2026-10-31T04:00:00.000Z'],
      [randomUUID(), '2026-10-31T03:59:59.999Z'], [randomUUID(), '2026-11-02T05:00:00.000Z'],
    ];
    await prisma.auditEvent.createMany({ data: rows.map(([id, timestamp]) => ({
      id, scope: 'OWN', scopeAccountId: actorAccountId, actorAccountId, eventType: 'ACTION_PERIOD_STATUS_CHANGED',
      objectType: 'ACTION_PERIOD_STATUS', objectId: actionId, occurredAt: new Date(timestamp),
      details: { itemId: actionId, periodId, before: 'NEW', after: 'REST' },
    })) });
    const filters = { scope: 'OWN', from: '2026-10-31', to: '2026-11-01', objectId: actionId, eventType: 'ACTION_PERIOD_STATUS_CHANGED' };
    const page1 = auditListSchema.parse((await read('admin', filters).expect(200)).body);
    expect(page1.items).toHaveLength(auditPageSize);
    expect(page1.nextCursor).toBeDefined();
    const page2 = auditListSchema.parse((await read('admin', { ...filters, cursor: page1.nextCursor! }).expect(200)).body);
    expect(page2.nextCursor).toBeUndefined();
    expect([...page1.items, ...page2.items].map(event => event.id)).toEqual([first, ...tied, last]);
    await read('admin', { ...filters, eventType: 'FEATURE_POLICY_CHANGED' }).expect(200, { items: [] });
    for (const query of [{}, { scope: 'ALL' }, { ...filters, to: '2026-10-30' }, { ...filters, cursor: 'bad' },
      { ...filters, eventType: 'OTHER' }, { ...filters, scopeAccountId: accounts.owner.id }]) {
      await get('admin', auditPath).query(query).expect(400);
    }
  });

  it('TC08 keeps feature administration separate from audit authorization and documents audit GET routes', async () => {
    const admin = accounts.admin;
    await resetPolicy();
    await updatePolicy('admin', 'LOCKED', 0).expect(200);
    const systemEntry = await prisma.auditEvent.findFirstOrThrow({ where: { scope: 'SYSTEM', actorAccountId: admin.id } });
    const current = await prisma.featurePolicy.findUniqueOrThrow({ where: featureKey });
    await prisma.user.update({ where: { id: admin.id }, data: { permissions: admin.permissions.filter(p => p !== Permission.AuditReadSystem) } });
    try {
      await updatePolicy('admin', 'ENABLED', current.revision).expect(200);
      await read('admin', { scope: 'SYSTEM' }).expect(403);
      await get('admin', `${auditPath}/${systemEntry.id}`).expect(404);
      await get('system', `${auditPath}/${systemEntry.id}`).expect(200);
      await get('system', policyPath).expect(403);
      await updatePolicy('system', 'LOCKED', current.revision + 1).expect(403);
    } finally {
      await prisma.user.update({ where: { id: admin.id }, data: { permissions: admin.permissions } });
    }
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    expect(Object.keys(document.paths[auditPath] ?? {})).toEqual(['get']);
    expect(Object.keys(document.paths[`${auditPath}/{id}`] ?? {})).toEqual(['get']);
  });
});
