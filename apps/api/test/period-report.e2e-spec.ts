import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, periodReportSchema, type PeriodType } from '@jkp/contracts';
import type { ActionStatus } from '@prisma/client';
import request from 'supertest';
import { ActionLogsService } from '../src/action-management/action-logs.service';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const reportPermissions = [
  Permission.AnalyticsRead, Permission.ActionPlanRead, Permission.ActionLogRead, Permission.QuarterProjectRead,
];
const accounts = [reportPermissions, reportPermissions, [Permission.AnalyticsRead], [Permission.ActionPlanRead]]
  .map(permissions => {
    const id = randomUUID();
    return { id, permissions, email: `us22-${id}@example.com`, displayName: 'US-22 tester' };
  });
const [owner, other, reportOnly, planOnly] = accounts;
const periodInput = (periodType: PeriodType, startDate: string, endDate = startDate) => ({
  periodType, label: `${periodType} ${startDate}`, startDate: new Date(startDate), endDate: new Date(endDate),
});
const sixStatuses: (ActionStatus | null)[] = ['FINISHED', 'FINISHED', 'PARTIAL', 'NEW', 'REST', null];
const route = '/reports/period-overview';

describe('US-22 Dashboard period report', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cookies: Record<string, string>;
  let weekId: string;
  let restWeekId: string;
  let emptyWeekId: string;
  let monthId: string;
  let dayId: string;
  let quarterId: string;
  let restrictedQuarterId: string;
  let projectId: string;
  let reviewId: string;
  let firstProductId: string;
  let secondProductId: string;
  let actionIds: string[];
  let fieldIds: string[];

  const client = () => request(app.getHttpServer());
  const read = (periodId: string, accountId = owner.id) =>
    client().get(route).query({ periodId }).set('Cookie', cookies[accountId]);
  const data = async (periodId: string, accountId = owner.id) => {
    const { body } = await read(periodId, accountId).expect(200);
    return periodReportSchema.parse(body);
  };

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const password = 'us22-test-password';
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(account => ({ ...account, passwordHash })) });
    const login = async ({ id, email }: { id: string; email: string }) => {
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const header: unknown = response.headers['set-cookie'];
      if (!Array.isArray(header) || typeof header[0] !== 'string') throw new Error('Missing session cookie');
      return [id, header[0].split(';')[0]] as const;
    };
    cookies = Object.fromEntries(await Promise.all(accounts.map(login)));

    const seedPeriod = async (accountId: string, input: ReturnType<typeof periodInput>) => {
      const period = await prisma.planPeriod.create({ data: { ...input, accountId } });
      return period.id;
    };
    [weekId, restWeekId, emptyWeekId, monthId, dayId, quarterId, restrictedQuarterId] = await Promise.all([
      seedPeriod(owner.id, periodInput('WEEK', '2026-11-09', '2026-11-15')),
      seedPeriod(owner.id, periodInput('WEEK', '2026-11-16', '2026-11-22')),
      seedPeriod(other.id, periodInput('WEEK', '2026-11-09', '2026-11-15')),
      seedPeriod(owner.id, periodInput('MONTH', '2026-11-09', '2026-11-30')),
      seedPeriod(owner.id, periodInput('DAY', '2026-11-09')),
      seedPeriod(owner.id, periodInput('QUARTER', '2026-11-09', '2027-02-08')),
      seedPeriod(reportOnly.id, periodInput('QUARTER', '2026-11-09', '2027-02-08')),
    ]);

    const fields = await prisma.actionField.createManyAndReturn({
      data: ['Học tập', 'Sức khỏe'].map(name => ({ name, accountId: owner.id })),
    });
    fieldIds = ['Học tập', 'Sức khỏe'].map(name => fields.find(field => field.name === name)!.id);
    actionIds = sixStatuses.map(() => randomUUID());
    reviewId = randomUUID();
    await prisma.action.createMany({ data: [
      ...actionIds.map((id, index) => ({
        id, accountId: owner.id, fieldId: fieldIds[index < 4 ? 0 : 1], name: `Action ${index + 1}`,
      })),
      { id: reviewId, accountId: owner.id, fieldId: fieldIds[0], name: 'Tổng hợp học tập', kind: 'FIELD_REVIEW' },
    ] });
    await prisma.actionPeriodStatus.createMany({ data: [
      ...sixStatuses.flatMap((status, index) => status
        ? [{ accountId: owner.id, actionId: actionIds[index], periodId: weekId, status }]
        : []),
      ...actionIds.map(actionId => ({ accountId: owner.id, actionId, periodId: restWeekId, status: 'REST' as const })),
      { accountId: owner.id, actionId: actionIds[0], periodId: monthId, status: 'PARTIAL' },
      { accountId: owner.id, actionId: actionIds[0], periodId: dayId, status: 'FINISHED' },
      { accountId: owner.id, actionId: actionIds[0], periodId: quarterId, status: 'NEW' },
      { accountId: owner.id, actionId: reviewId, periodId: monthId, status: 'FINISHED' },
    ] });
    await prisma.actionTarget.create({
      data: { actionId: actionIds[0], periodType: 'QUARTER', targetText: '3 cuốn' },
    });
    await prisma.actionLog.createMany({ data: ['2026-11-09', '2026-11-15', '2026-11-15', '2026-11-16'].map((date, index) => ({
      accountId: owner.id, actionId: actionIds[index === 2 ? 1 : 0], logDate: new Date(date),
      category: 'BOOK', title: `Log ${index + 1}`, content: 'Nội dung fixture',
    })) });
    const project = await prisma.quarterProject.create({
      data: { accountId: owner.id, quarterPeriodId: quarterId, code: 'JKQP001', codeNormalized: 'JKQP001',
        name: 'Dự án kiểm thử', objective: 'Đối chiếu US-22' },
    });
    projectId = project.id;
    firstProductId = randomUUID();
    secondProductId = randomUUID();
    await prisma.quarterProduct.createMany({ data: [
      { id: firstProductId, quarterProjectId: projectId, name: 'Bản demo', field: 'Học tập', progress: 'Đã gửi bản nháp' },
      { id: secondProductId, quarterProjectId: projectId, name: 'Tài liệu', field: 'Học tập' },
    ] });
    await prisma.quarterProductAction.create({ data: { quarterProductId: firstProductId, actionId: actionIds[0] } });
  });

  afterAll(async () => {
    try {
      const accountId = { in: accounts.map(account => account.id) };
      await prisma?.actionLog.deleteMany({ where: { accountId } });
      await prisma?.quarterProject.deleteMany({ where: { accountId } });
      await prisma?.user.deleteMany({ where: { id: accountId } });
    } finally {
      await app?.close();
    }
  });

  it('TC01 counts the five statuses per period and by field and excludes REST from the denominator', async () => {
    const response = await data(weekId);
    expect(response.actionSummary).toMatchObject({ state: 'OK', data: {
      total: 6, newCount: 1, partial: 1, finished: 2, rest: 1, unrecorded: 1, eligible: 5, completionPercent: 40,
      byField: expect.arrayContaining([
        expect.objectContaining({ fieldId: fieldIds[0], total: 4, eligible: 4, completionPercent: 50 }),
        expect.objectContaining({ fieldId: fieldIds[1], total: 2, eligible: 1, completionPercent: 0 }),
      ]),
      fieldReviews: [],
    } });
    expect(response.quarterProducts).toEqual({ state: 'NOT_APPLICABLE' });
  });

  it('TC02 returns a null completion rate for empty and all-REST periods', async () => {
    const empty = await data(emptyWeekId, other.id);
    expect(empty.actionSummary).toMatchObject({ state: 'OK', data: {
      total: 0, eligible: 0, completionPercent: null, byField: [], fieldReviews: [],
    } });
    expect(empty.actionLogs).toEqual({ state: 'OK', data: { logCount: 0, actionsWithLogs: 0 } });
    const rest = await data(restWeekId);
    expect(rest.actionSummary).toMatchObject({ state: 'OK', data: { total: 6, rest: 6, eligible: 0, completionPercent: null } });
  });

  it('TC03 reports FIELD_REVIEW separately and reads independent day and month statuses', async () => {
    const day = await data(dayId);
    expect(day.actionSummary).toMatchObject({ state: 'OK', data: { total: 6, finished: 1, fieldReviews: [] } });
    const month = await data(monthId);
    expect(month.actionSummary).toMatchObject({ state: 'OK', data: {
      total: 6, partial: 1, finished: 0, unrecorded: 5,
      fieldReviews: [expect.objectContaining({ itemId: reviewId, status: 'FINISHED', kind: 'FIELD_REVIEW' })],
    } });
    await client().get('/plan-tracking').query({ periodId: monthId }).set('Cookie', cookies[owner.id]).expect(200)
      .expect(({ body }) => expect(body.period.id).toBe(monthId));
  });

  it('TC04 includes both boundaries and counts multiple logs of one Action separately', async () => {
    const response = await data(weekId);
    expect(response.actionLogs).toEqual({ state: 'OK', data: { logCount: 3, actionsWithLogs: 2 } });
    await client().get('/action-logs').query({ from: response.period.startDate, to: response.period.endDate })
      .set('Cookie', cookies[owner.id]).expect(200)
      .expect(({ body }) => expect(body.items.map((item: { title: string }) => item.title).sort()).toEqual(['Log 1', 'Log 2', 'Log 3']));
  });

  it('TC05 uses the configured quarter and returns stored progress with linked and unlinked products', async () => {
    const response = await data(quarterId);
    expect(response.period).toMatchObject({ periodType: 'QUARTER', startDate: '2026-11-09', endDate: '2027-02-08' });
    expect(response.quarterProducts).toMatchObject({ state: 'OK', data: {
      productCount: 2, productsWithLinks: 1, items: expect.arrayContaining([
        expect.objectContaining({ id: firstProductId, quarterProjectId: projectId, progress: 'Đã gửi bản nháp', linkedActionCount: 1 }),
        expect.objectContaining({ id: secondProductId, progress: null, linkedActionCount: 0 }),
      ]),
    } });
  });

  it('TC06 counts each product link without inflating the Action total and resolves the original quarter data', async () => {
    const link = { quarterProductId: secondProductId, actionId: actionIds[0] };
    await prisma.quarterProductAction.create({ data: link });
    try {
      const response = await data(quarterId);
      expect(response.actionSummary).toMatchObject({ state: 'OK', data: { total: 6, newCount: 1 } });
      expect(response.quarterProducts).toMatchObject({ state: 'OK', data: { productCount: 2, productsWithLinks: 2 } });
      if (response.quarterProducts.state !== 'OK') throw new Error('Expected product report');
      for (const item of response.quarterProducts.data.items) {
        expect(item.linkedActionCount).toBe(1);
        const source = `/quarter-projects/${item.quarterProjectId}/products/${item.id}`;
        await client().get(source).set('Cookie', cookies[owner.id]).expect(200)
          .expect(({ body }) => expect(body.id).toBe(item.id));
        await client().get(`${source}/actions`).set('Cookie', cookies[owner.id]).expect(200)
          .expect(({ body }) => expect(body).toMatchObject({
            quarterPeriodId: quarterId, items: [{ actionId: actionIds[0], status: 'NEW', quarterlyTarget: '3 cuốn' }],
          }));
      }
    } finally {
      await prisma.quarterProductAction.delete({ where: { quarterProductId_actionId: link } });
    }
  });

  it('TC07 reads fresh ACTION_LOG policy and suppresses the disabled group', async () => {
    const where = { featureCode: 'ACTION_LOG' as const };
    const previous = await prisma.featurePolicy.findUnique({ where });
    const readLogs = jest.spyOn(app.get(ActionLogsService), 'summarizePeriod');
    try {
      await prisma.featurePolicy.upsert({ where, create: { ...where, state: 'DISABLED' }, update: { state: 'DISABLED' } });
      expect((await data(weekId)).actionLogs).toEqual({ state: 'UNAVAILABLE' });
      expect(readLogs).not.toHaveBeenCalled();
      await prisma.featurePolicy.update({ where, data: { state: 'LOCKED' } });
      expect((await data(weekId)).actionLogs).toEqual({ state: 'OK', data: { logCount: 3, actionsWithLogs: 2 } });
      expect(readLogs).toHaveBeenCalledTimes(1);
    } finally {
      readLogs.mockRestore();
      if (previous) await prisma.featurePolicy.update({ where, data: { state: previous.state } });
      else await prisma.featurePolicy.deleteMany({ where });
    }
  });

  it('TC08 protects the route, periods and individual source groups', async () => {
    await client().get(route).query({ periodId: weekId }).expect(401);
    await client().get(route).set('Cookie', cookies[owner.id]).expect(400);
    await read('wrong-id').expect(400);
    await read(weekId, planOnly.id).expect(403);
    await read(weekId, other.id).expect(404);
    await read(randomUUID()).expect(404);
    const restricted = await data(restrictedQuarterId, reportOnly.id);
    expect(restricted.actionSummary).toEqual({ state: 'UNAVAILABLE' });
    expect(restricted.actionLogs).toEqual({ state: 'UNAVAILABLE' });
    expect(restricted.quarterProducts).toEqual({ state: 'UNAVAILABLE' });
    await client().get('/plan-periods?type=QUARTER').set('Cookie', cookies[reportOnly.id]).expect(200)
      .expect(({ body }) => expect(body.items).toMatchObject([{ id: restrictedQuarterId }]));
    const where = { id: reportOnly.id };
    await prisma.user.update({ where, data: { permissions: [...reportOnly.permissions, Permission.ActionPlanRead] } });
    try {
      const planAccess = await data(restrictedQuarterId, reportOnly.id);
      expect(planAccess.actionSummary.state).toBe('OK');
      expect(planAccess.actionLogs).toEqual({ state: 'UNAVAILABLE' });
      expect(planAccess.quarterProducts).toEqual({ state: 'UNAVAILABLE' });
    } finally {
      await prisma.user.update({ where, data: { permissions: reportOnly.permissions } });
    }
  });

  it('TC09 returns ERROR for a failing source and keeps the other sections readable', async () => {
    const readLogs = jest.spyOn(app.get(ActionLogsService), 'summarizePeriod').mockRejectedValueOnce(new Error('Fixture'));
    try {
      const response = await data(quarterId);
      expect(response.actionLogs).toEqual({ state: 'ERROR' });
      expect(response.actionSummary.state).toBe('OK');
      expect(response.quarterProducts.state).toBe('OK');
    } finally {
      readLogs.mockRestore();
    }
  });

  it('documents the report query, response and error codes in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const operation = document.paths[route].get;
    expect(operation?.parameters).toEqual([{ in: 'query', name: 'periodId', required: true, schema: { type: 'string', format: 'uuid' } }]);
    expect(Object.keys(operation?.responses ?? {}).sort()).toEqual(['200', '400', '401', '403', '404', '500']);
  });
});
