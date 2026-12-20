import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  Permission, planPeriodInputSchema, type ActionDto, type ActionFieldDto, type ActionGoalDto,
  type ActionStatus, type PlanPeriodInput, type PlanTrackingDto,
} from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PlanTrackingService } from '../src/action-management/plan-tracking.service';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { QuarterProjectsService } from '../src/quarterly-planning/quarter-projects.service';

const password = 'valid-action-plan-test-password';
const grants = [Permission.ActionPlanRead, Permission.ActionPlanWrite];
const targets = {
  DAY: '15–30 phút', WEEK: '1/4 cuốn', MONTH: '1 cuốn', QUARTER: '3 cuốn', YEAR: '12 cuốn', TRIENNIALLY: '36 cuốn',
};
const fixtures = [
  { periodType: 'DAY', label: 'Ngày 1', startDate: '2026-11-09', endDate: '2026-11-09' },
  { periodType: 'WEEK', label: 'Tuần 1', startDate: '2026-11-09', endDate: '2026-11-15' },
  { periodType: 'MONTH', label: 'Tháng 11', startDate: '2026-11-09', endDate: '2026-11-30' },
  { periodType: 'QUARTER', label: 'Quý 1', startDate: '2026-11-09', endDate: '2027-02-08' },
  { periodType: 'QUARTER', label: 'Quý 2', startDate: '2027-02-09', endDate: '2027-05-08' },
  { periodType: 'YEAR', label: 'Năm 1', startDate: '2026-11-09', endDate: '2027-11-08' },
  { periodType: 'TRIENNIALLY', label: '3 năm', startDate: '2026-11-09', endDate: '2029-11-08' },
] satisfies PlanPeriodInput[];
const periods = fixtures.map(period => ({ ...period, id: randomUUID() }));
const [day, week, month, quarter, nextQuarter, year, triennially] = periods;
const foreignPeriod = { ...quarter, id: randomUUID() };

function account(permissions: string[]) {
  const id = randomUUID();
  return { id, email: `action-${id}@example.com`, permissions };
}

const owner = account(grants);
const other = account(grants);
const reader = account([Permission.ActionPlanRead]);
const restricted = account([Permission.AccountRead]);
const accounts = [owner, other, reader, restricted];

describe('US-02', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let readerCookie: string;
  let restrictedCookie: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(user => ({ ...user, passwordHash, displayName: 'US-02 tester' })) });
    await prisma.trackingStatus.createMany({ data: [owner, other].flatMap(({ id: accountId }) => [
      { accountId, code: 'FINISHED', label: 'Hoàn thành', color: 'emerald' },
      { accountId, code: 'PARTIAL', label: 'Một phần', color: 'amber' },
      { accountId, code: 'NEW', label: 'Mới', color: 'sky' },
      { accountId, code: 'REST', label: 'Nghỉ', color: 'slate' },
    ]) });
    await prisma.planPeriod.createMany({
      data: [...periods.map(period => ({ ...period, accountId: owner.id })), { ...foreignPeriod, accountId: other.id }]
        .map(period => ({ ...period, startDate: new Date(period.startDate), endDate: new Date(period.endDate) })),
    });
    [ownerCookie, otherCookie, readerCookie, restrictedCookie] = await Promise.all(accounts.map(async user => {
      const response = await client().post('/auth/login').send({ email: user.email, password }).expect(200);
      const cookie: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      return cookie[0].split(';')[0];
    }));
  });

  afterAll(async () => {
    try {
      const accountIds = { in: accounts.map(user => user.id) };
      await prisma?.auditEvent.deleteMany({ where: { actorAccountId: accountIds } });
      await prisma?.user.deleteMany({ where: { id: accountIds } });
    } finally {
      await app?.close();
    }
  });

  const client = () => request(app.getHttpServer());
  const statusPath = (periodId: string, itemId: string) => `/plan-tracking/${periodId}/items/${itemId}/status`;

  async function createField(name: string, cookie = ownerCookie): Promise<ActionFieldDto> {
    const response = await client().post('/action-plan/fields').set('Cookie', cookie).send({ name }).expect(201);
    return response.body;
  }

  async function createAction(fieldId: string, name: string, cookie = ownerCookie): Promise<ActionDto> {
    const response = await client().post('/action-plan/actions').set('Cookie', cookie).send({ fieldId, name }).expect(201);
    return response.body;
  }

  async function tracking(periodId: string): Promise<PlanTrackingDto> {
    const response = await client().get('/plan-tracking').query({ periodId }).set('Cookie', ownerCookie).expect(200);
    return response.body;
  }

  async function setStatus(periodId: string, itemId: string, status: ActionStatus | null) {
    await client().put(statusPath(periodId, itemId)).set('Cookie', ownerCookie)
      .send({ status }).expect(200, { status, itemId, periodId });
  }

  it('TC01 stores catalog entries and returns the six exact text targets in their respective periods', async () => {
    const field = await createField('Học tập');
    const goalResponse = await client().post('/action-plan/goals').set('Cookie', ownerCookie)
      .send({ fieldId: field.id, name: 'Xây dựng thói quen' }).expect(201);
    const goal: ActionGoalDto = goalResponse.body;
    const input = {
      fieldId: field.id, name: 'Đọc sách', note: 'Ghi chú tiếng Việt', blockLabel: 'Buổi sáng', targets,
    };
    const { body: action } = await client().post('/action-plan/actions').set('Cookie', ownerCookie).send(input).expect(201);
    expect(action).toMatchObject({
      id: expect.any(String),
      fieldId: field.id,
      name: 'Đọc sách',
      note: 'Ghi chú tiếng Việt',
      targets,
    });
    expect(action).not.toHaveProperty('goalId');

    await client().get('/action-plan').set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => {
        expect(body.fields).toContainEqual(field);
        expect(body.goals).toContainEqual(goal);
        expect(body.actions).toContainEqual(action);
      });
    await client().get('/action-plan/actions').query({ q: 'đọc sách' }).set('Cookie', ownerCookie)
      .expect(200, { items: [action] });

    for (const period of periods) {
      const grid = await tracking(period.id);
      expect(grid.period).toEqual(period);
      expect(grid.items.find(item => item.itemId === action.id)).toEqual({
        fieldId: field.id, fieldName: field.name, name: action.name, itemId: action.id,
        kind: 'ACTION', targetText: targets[period.periodType], status: null,
      });
    }
    await client().patch(`/action-plan/actions/${action.id}`).set('Cookie', ownerCookie)
      .send({ targets: { WEEK: null, MONTH: 'Duy trì 7 ngày' } }).expect(200)
      .expect(({ body }) => expect(body.targets).toEqual({
        DAY: targets.DAY, MONTH: 'Duy trì 7 ngày', QUARTER: targets.QUARTER, YEAR: targets.YEAR, TRIENNIALLY: targets.TRIENNIALLY,
      }));
    expect((await tracking(week.id)).items.find(item => item.itemId === action.id)?.targetText).toBeNull();
  });

  it('TC02 and TC03 return the configured dates including the partial first month and adjacent quarters', async () => {
    for (const fixture of fixtures) expect(planPeriodInputSchema.safeParse(fixture).success).toBe(true);
    for (const selected of [day, week, month, quarter, year, triennially]) {
      await client().get('/plan-periods').query({ type: selected.periodType }).set('Cookie', ownerCookie)
        .expect(200, { items: periods.filter(item => item.periodType === selected.periodType) });
    }
    expect(planPeriodInputSchema.safeParse({ ...fixtures[0], endDate: '2026-11-10' }).success).toBe(false);
    expect(planPeriodInputSchema.safeParse({ ...fixtures[1], startDate: '2026-11-08' }).success).toBe(false);
    expect(planPeriodInputSchema.safeParse({ ...fixtures[2], endDate: '2026-12-01' }).success).toBe(false);
  });

  it('TC04, TC05 and TC10 keep exact-period statuses independent and upsert concurrent writes into one cell', async () => {
    const field = await createField('Theo dõi độc lập');
    const action = await createAction(field.id, 'Giữ lịch sử');
    const value = async (periodId: string) => (await tracking(periodId)).items.find(item => item.itemId === action.id)?.status;
    expect(await value(week.id)).toBeNull();
    await setStatus(day.id, action.id, 'NEW');
    await setStatus(week.id, action.id, 'PARTIAL');
    await setStatus(quarter.id, action.id, 'FINISHED');
    expect(await value(day.id)).toBe('NEW');
    expect(await value(week.id)).toBe('PARTIAL');
    expect(await value(quarter.id)).toBe('FINISHED');
    expect(await value(nextQuarter.id)).toBeNull();

    const sameCell = statusPath(week.id, action.id);
    await Promise.all(['NEW', 'REST'].map(status =>
      client().put(sameCell).set('Cookie', ownerCookie).send({ status }).expect(200)));
    expect(await prisma.actionPeriodStatus.count({ where: { actionId: action.id, periodId: week.id } })).toBe(1);
    for (const status of ['NEW', 'REST', null, null] as const) {
      await setStatus(week.id, action.id, status);
      expect(await value(week.id)).toBe(status);
    }
    expect(await prisma.actionPeriodStatus.count({ where: { actionId: action.id, periodId: week.id } })).toBe(0);
    expect(await value(quarter.id)).toBe('FINISHED');
  });

  it('TC06, TC07 and TC11 preserve IDs, separate field reviews and share batch quarterly data with US-14', async () => {
    const field = await createField('Nghiên cứu');
    const action = await createAction(field.id, 'Tên ban đầu');
    const untargeted = await createAction(field.id, 'Chưa có chỉ tiêu');
    const review = (await tracking(month.id)).items.find(item => item.fieldId === field.id && item.kind === 'FIELD_REVIEW');
    if (!review) throw new Error('Missing field review');
    await setStatus(month.id, review.itemId, 'REST');
    await setStatus(quarter.id, action.id, 'PARTIAL');
    await setStatus(nextQuarter.id, action.id, 'FINISHED');

    await client().patch(`/action-plan/fields/${field.id}`).set('Cookie', ownerCookie)
      .send({ name: 'Nghiên cứu và học tập' }).expect(200, { id: field.id, name: 'Nghiên cứu và học tập' });
    const actionPath = `/action-plan/actions/${action.id}`;
    await Promise.all([
      client().patch(actionPath).set('Cookie', ownerCookie).send({ name: 'Tên mới', targets: { QUARTER: '3 cuốn' } }).expect(200),
      client().patch(actionPath).set('Cookie', ownerCookie).send({ targets: { WEEK: '1/4 cuốn' } }).expect(200),
    ]);
    expect((await tracking(week.id)).items.find(item => item.itemId === action.id)?.targetText).toBe('1/4 cuốn');
    expect((await tracking(month.id)).items.find(item => item.itemId === review.itemId))
      .toEqual({ ...review, fieldName: 'Nghiên cứu và học tập', status: 'REST' });
    for (const period of [quarter, year, triennially]) {
      expect((await tracking(period.id)).items.find(item => item.itemId === review.itemId)?.status).toBeNull();
    }
    for (const period of [day, week]) {
      expect((await tracking(period.id)).items.some(item => item.itemId === review.itemId)).toBe(false);
      await client().put(statusPath(period.id, review.itemId)).set('Cookie', ownerCookie).send({ status: 'REST' }).expect(404);
    }
    await client().patch(`/action-plan/actions/${review.itemId}`).set('Cookie', ownerCookie)
      .send({ name: 'Sai loại' }).expect(404);

    const foreignField = await createField('Lĩnh vực của B', otherCookie);
    const foreignAction = await createAction(foreignField.id, 'Action của B', otherCookie);
    const project = await app.get(QuarterProjectsService).create(owner.id, {
      code: 'JKQP001', name: 'Kế hoạch quý', objective: 'Hoàn thành bài review sách', quarterPeriodId: quarter.id, fieldId: field.id,
    });
    const batch = app.get(PlanTrackingService);
    const ids = [action.id, untargeted.id, action.id, review.itemId, foreignAction.id];
    const expected = { actionId: action.id, name: 'Tên mới', quarterlyTarget: '3 cuốn', status: 'PARTIAL' };
    const items = await batch.getQuarterlyActions(owner.id, ids, project.quarterPeriodId);
    expect(items).toHaveLength(2);
    expect(items).toEqual(expect.arrayContaining([
      expected, { actionId: untargeted.id, name: untargeted.name, quarterlyTarget: null, status: null },
    ]));
    expect(await batch.getQuarterlyActions(owner.id, [action.id], nextQuarter.id))
      .toEqual([{ ...expected, status: 'FINISHED' }]);
    await expect(batch.getQuarterlyActions(owner.id, ids, week.id)).rejects.toHaveProperty('status', 400);
    await expect(batch.getQuarterlyActions(owner.id, ids, foreignPeriod.id)).rejects.toHaveProperty('status', 404);
  });

  it('TC08 and TC09 reject unknown values and enforce session, write permission and ownership', async () => {
    const field = await createField('Phân quyền');
    const action = await createAction(field.id, 'Thử quyền');
    const path = statusPath(week.id, action.id);
    await client().get('/action-plan').expect(401);
    await client().get('/plan-tracking').query({ periodId: week.id }).expect(401);
    await client().get('/plan-periods?type=WEEK').set('Cookie', restrictedCookie).expect(403);
    await client().get('/plan-periods?type=WEEK').set('Cookie', readerCookie).expect(200, { items: [] });
    await client().get('/action-plan').set('Cookie', readerCookie).expect(200, { fields: [], goals: [], actions: [] });
    await client().post('/action-plan/fields').set('Cookie', readerCookie).send({ name: 'Chặn' }).expect(403);
    await client().get('/plan-tracking').query({ periodId: week.id }).set('Cookie', readerCookie).expect(404);
    await client().put(path).set('Cookie', readerCookie).send({ status: 'NEW' }).expect(403);
    await client().put(path).set('Cookie', restrictedCookie).send({ status: 'NEW' }).expect(403);
    await client().put(path).expect(401);
    await client().put(path).set('Cookie', otherCookie).send({ status: 'NEW' }).expect(404);
    await client().put(statusPath(foreignPeriod.id, action.id)).set('Cookie', otherCookie).send({ status: 'NEW' }).expect(404);
    await client().put(statusPath(foreignPeriod.id, action.id)).set('Cookie', ownerCookie).send({ status: 'NEW' }).expect(404);
    await client().put(statusPath(week.id, randomUUID())).set('Cookie', ownerCookie).send({ status: 'NEW' }).expect(404);
    await client().get('/plan-tracking').query({ periodId: foreignPeriod.id }).set('Cookie', ownerCookie).expect(404);
    await client().get('/plan-tracking').set('Cookie', ownerCookie).expect(400);
    await client().get('/plan-periods?type=invalid').set('Cookie', ownerCookie).expect(400);
    await client().patch(`/action-plan/fields/${field.id}`).set('Cookie', otherCookie).send({ name: 'Sai' }).expect(404);
    await client().patch(`/action-plan/actions/${action.id}`).set('Cookie', otherCookie).send({ name: 'Sai' }).expect(404);
    await client().post('/action-plan/actions').set('Cookie', otherCookie).send({ fieldId: field.id, name: 'Sai' }).expect(404);
    for (const payload of [{ status: 'Q' }, { status: '#REF!' }, { status: '' }, {}]) {
      await client().put(path).set('Cookie', ownerCookie).send(payload).expect(400);
    }
    await client().patch(`/action-plan/actions/${action.id}`).set('Cookie', ownerCookie)
      .send({ targets: { invalid: 'Không dùng' } }).expect(400);
    expect((await tracking(week.id)).items.find(item => item.itemId === action.id)?.status).toBeNull();
  });

  it('links Action directly to Field while allowing Goal to link or move across Fields independently', async () => {
    const first = await createField('Lĩnh vực A');
    const second = await createField('Lĩnh vực B');
    const { body: goal } = await client().post('/action-plan/goals').set('Cookie', ownerCookie)
      .send({ fieldId: first.id, name: 'Mục tiêu' }).expect(201);
    const goalPath = `/action-plan/goals/${goal.id}`;
    const action = await createAction(first.id, 'Cùng lĩnh vực');
    const path = `/action-plan/actions/${action.id}`;
    await client().patch(path).set('Cookie', ownerCookie).send({ goalId: goal.id }).expect(400);
    await client().patch(goalPath).set('Cookie', ownerCookie).send({ name: 'Tên mục tiêu mới' })
      .expect(200, { ...goal, name: 'Tên mục tiêu mới' });
    await client().patch(goalPath).set('Cookie', ownerCookie).send({ fieldIds: [first.id, second.id] })
      .expect(200).expect(({ body }) => {
        expect(body).toEqual({ id: goal.id, name: 'Tên mục tiêu mới', fieldIds: expect.arrayContaining([first.id, second.id]) });
      });
    await client().patch(path).set('Cookie', ownerCookie).send({ fieldId: second.id })
      .expect(200, { ...action, fieldId: second.id });
    await client().patch(goalPath).set('Cookie', ownerCookie).send({ fieldId: second.id })
      .expect(200, { id: goal.id, name: 'Tên mục tiêu mới', fieldIds: [second.id] });
  });

  it('documents the Action Plan and Plan Tracking API in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    expect(document.paths['/action-plan']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/action-plan/actions']?.post?.responses).toHaveProperty('201');
    expect(document.paths['/action-plan/import']?.post?.responses).toHaveProperty('201');
    expect(document.paths['/plan-periods/schedule']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/plan-periods/schedule']?.put?.responses).toHaveProperty('200');
    expect(document.paths['/plan-tracking/matrix']?.get?.responses).toHaveProperty('200');
    expect(document.paths['/plan-tracking']?.get?.parameters)
      .toEqual(expect.arrayContaining([expect.objectContaining({ name: 'periodId', in: 'query', required: true })]));
    const operation = document.paths['/plan-tracking/{periodId}/items/{itemId}/status']?.put;
    expect(operation?.requestBody).toMatchObject({
      content: { 'application/json': { schema: { properties: { status: { nullable: true } }, required: ['status'] } } },
    });
  });

  it('configures a 3-year plan schedule, imports Excel rows idempotently, serves matrix data, and supports deletes', async () => {
    const { body: imported } = await client()
      .post('/action-plan/import')
      .set('Cookie', otherCookie)
      .send({
        items: [
          {
            fieldName: 'Sức khỏe thể chất',
            goalName: '- Khỏe mạnh\n- Vóc dáng lý tưởng',
            name: 'Thể hình',
            blockLabel: 'HEALTH',
            note: 'Chủ nhật đo InBody',
            targets: {
              TRIENNIALLY: 'Duy trì 3 năm',
              YEAR: 'Duy trì 1 năm',
              QUARTER: 'Duy trì 3 tháng',
              MONTH: 'Duy trì 1 tháng',
              WEEK: '6 buổi gym',
              DAY: 'T2–T7 gym',
            },
          },
          {
            fieldName: 'Sức khỏe thể chất',
            goalName: '- Khỏe mạnh\n- Vóc dáng lý tưởng',
            name: 'Dinh dưỡng',
            blockLabel: null,
            targets: { DAY: 'Protein 135g', TRIENNIALLY: 'Duy trì 3 năm' },
          },
          {
            fieldName: 'Sức khỏe tinh thần',
            goalName: '- Khỏe mạnh\r\n\r\n  - Thư giãn - mỗi ngày',
          },
          {
            fieldName: 'Sức khỏe tinh thần',
            goalName: 'Ngủ đủ giấc',
          },
        ],
      })
      .expect(201);

    expect(imported.summary).toEqual({
      fieldsCreated: 2,
      goalsCreated: 4,
      actionsCreated: 2,
      actionsUpdated: 0,
    });
    const physical = imported.plan.fields.find((field: ActionFieldDto) => field.name === 'Sức khỏe thể chất');
    const mental = imported.plan.fields.find((field: ActionFieldDto) => field.name === 'Sức khỏe tinh thần');
    expect(imported.plan.goals).toEqual(expect.arrayContaining([
      { id: expect.any(String), name: 'Khỏe mạnh', fieldIds: expect.arrayContaining([physical.id, mental.id]) },
      { id: expect.any(String), name: 'Vóc dáng lý tưởng', fieldIds: [physical.id] },
      { id: expect.any(String), name: 'Thư giãn - mỗi ngày', fieldIds: [mental.id] },
      { id: expect.any(String), name: 'Ngủ đủ giấc', fieldIds: [mental.id] },
    ]));

    const { body: reimported } = await client()
      .post('/action-plan/import')
      .set('Cookie', otherCookie)
      .send({
        items: [
          {
            fieldName: 'Sức khỏe thể chất',
            goalName: '- Khỏe mạnh\n- Vóc dáng lý tưởng',
            name: 'Thể hình',
            blockLabel: 'HEALTH',
            targets: { DAY: 'T2–T7 gym + CN nhảy dây' },
          },
        ],
      })
      .expect(201);
    expect(reimported.summary).toEqual({
      fieldsCreated: 0,
      goalsCreated: 0,
      actionsCreated: 0,
      actionsUpdated: 1,
    });

    const { body: schedule } = await client()
      .put('/plan-periods/schedule')
      .set('Cookie', otherCookie)
      .send({ startDate: '2026-11-09' })
      .expect(200);

    expect(schedule).toEqual({
      startDate: '2026-11-09',
      endDate: '2029-11-08',
      counts: {
        DAY: 1096,
        WEEK: 157,
        MONTH: 37,
        QUARTER: 12,
        YEAR: 3,
        TRIENNIALLY: 1,
      },
    });

    const { body: dailyMatrix } = await client()
      .get('/plan-tracking/matrix')
      .query({ type: 'DAY', from: '2026-11-09', to: '2026-11-15' })
      .set('Cookie', otherCookie)
      .expect(200);

    expect(dailyMatrix.schedule).toEqual({ startDate: '2026-11-09', endDate: '2029-11-08' });
    expect(dailyMatrix.periods).toHaveLength(7);
    expect(dailyMatrix.items.every((item: { kind: string }) => item.kind === 'ACTION')).toBe(true);

    const targetAction = dailyMatrix.items.find((item: { name: string }) => item.name === 'Thể hình');
    expect(targetAction).toMatchObject({ blockLabel: 'HEALTH', targetText: 'T2–T7 gym + CN nhảy dây' });

    const nov10 = dailyMatrix.periods.find((p: { startDate: string }) => p.startDate === '2026-11-10');
    await client()
      .put(statusPath(nov10.id, targetAction.itemId))
      .set('Cookie', otherCookie)
      .send({ status: 'FINISHED' })
      .expect(200);

    const { body: updatedSchedule } = await client()
      .put('/plan-periods/schedule')
      .set('Cookie', otherCookie)
      .send({ startDate: '2026-11-10' })
      .expect(200);
    expect(updatedSchedule.startDate).toBe('2026-11-10');
    expect(updatedSchedule.endDate).toBe('2029-11-09');

    const { body: shiftedMatrix } = await client()
      .get('/plan-tracking/matrix')
      .query({ type: 'DAY', from: '2026-11-10', to: '2026-11-10' })
      .set('Cookie', otherCookie)
      .expect(200);
    expect(shiftedMatrix.statuses).toContainEqual({
      itemId: targetAction.itemId,
      periodId: nov10.id,
      status: 'FINISHED',
    });

    const { body: triMatrix } = await client()
      .get('/plan-tracking/matrix')
      .query({ type: 'TRIENNIALLY' })
      .set('Cookie', otherCookie)
      .expect(200);
    expect(triMatrix.periods).toHaveLength(1);
    expect(triMatrix.items.some((item: { kind: string }) => item.kind === 'FIELD_REVIEW')).toBe(true);

    await client().delete(`/action-plan/actions/${targetAction.itemId}`).set('Cookie', otherCookie).expect(200);
    const { body: afterDelete } = await client().get('/action-plan').set('Cookie', otherCookie).expect(200);
    expect(afterDelete.actions.some((action: ActionDto) => action.id === targetAction.itemId)).toBe(false);
  });
});
