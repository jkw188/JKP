import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission } from '@jkp/contracts';
import request from 'supertest';
import { ActionManagementModule } from '../src/action-management/action-management.module';
import { PlanTrackingService } from '../src/action-management/plan-tracking.service';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const runId = randomUUID();
const password = 'valid-product-actions-test-password';
const accounts = {
  owner: { id: randomUUID(), permissions: Object.values(Permission) },
  other: { id: randomUUID(), permissions: Object.values(Permission) },
};
const { owner, other } = accounts;
type AccountRole = keyof typeof accounts;

const q1 = randomUUID();
const q2 = randomUUID();
const ownerFieldId = randomUUID();
const foreignFieldId = randomUUID();
const readingId = randomUUID();
const noteId = randomUUID();
const reviewId = randomUUID();
const foreignActionId = randomUUID();
const email = (role: AccountRole) => `${role}-${runId}@example.com`;
const projectsPath = '/quarter-projects';
const reading = { actionId: readingId, name: 'Đọc sách', quarterlyTarget: '3 cuốn', status: 'PARTIAL' };
const note = { actionId: noteId, name: 'Ghi chú', quarterlyTarget: null, status: null };

describe('US-14', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tracking: PlanTrackingService;
  const cookies = {} as Record<AccountRole, string>;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    tracking = app.select(ActionManagementModule).get(PlanTrackingService, { strict: true });

    const passwordHash = await hashPassword(password);
    const roles = Object.keys(accounts) as AccountRole[];
    await prisma.user.createMany({
      data: roles.map(role => ({ ...accounts[role], email: email(role), displayName: 'US-14 tester', passwordHash })),
    });
    await prisma.planPeriod.createMany({
      data: [
        { id: q1, accountId: owner.id, periodType: 'QUARTER', label: 'Quý 1',
          startDate: new Date('2026-11-09'), endDate: new Date('2027-02-08') },
        { id: q2, accountId: owner.id, periodType: 'QUARTER', label: 'Quý 2',
          startDate: new Date('2027-02-09'), endDate: new Date('2027-05-08') },
      ],
    });
    await prisma.actionField.createMany({ data: [
      { id: ownerFieldId, accountId: owner.id, name: 'Học tập' },
      { id: foreignFieldId, accountId: other.id, name: 'Tài khoản khác' },
    ] });
    await prisma.action.createMany({ data: [
      { id: readingId, accountId: owner.id, fieldId: ownerFieldId, name: reading.name },
      { id: noteId, accountId: owner.id, fieldId: ownerFieldId, name: note.name },
      { id: reviewId, accountId: owner.id, fieldId: ownerFieldId, name: 'Báo cáo tổng hợp', kind: 'FIELD_REVIEW' },
      { id: foreignActionId, accountId: other.id, fieldId: foreignFieldId, name: reading.name },
    ] });
    await prisma.actionTarget.createMany({ data: [
      { actionId: readingId, periodType: 'QUARTER', targetText: '3 cuốn' },
      { actionId: readingId, periodType: 'YEAR', targetText: '12 cuốn' },
      { actionId: noteId, periodType: 'WEEK', targetText: '1 ghi chú' },
    ] });
    await prisma.actionPeriodStatus.createMany({ data: [
      { accountId: owner.id, actionId: readingId, periodId: q1, status: 'PARTIAL' },
      { accountId: owner.id, actionId: readingId, periodId: q2, status: 'FINISHED' },
      { accountId: owner.id, actionId: noteId, periodId: q2, status: 'NEW' },
    ] });
    for (const role of roles) {
      const { headers } = await client().post('/auth/login').send({ email: email(role), password }).expect(200);
      const cookie: unknown = headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      cookies[role] = cookie[0].split(';')[0];
    }
  });

  afterAll(async () => {
    try {
      const accountIds = { in: Object.values(accounts).map(account => account.id) };
      await prisma?.auditEvent.deleteMany({ where: { actorAccountId: accountIds } });
      await prisma?.user.deleteMany({ where: { id: accountIds } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  async function fixture(code: string) {
    const { id: projectId, products: [product] } = await prisma.quarterProject.create({
      data: {
        accountId: owner.id, quarterPeriodId: q1, code, codeNormalized: code, name: 'Kế hoạch quý',
        objective: 'Theo dõi sản phẩm đầu ra',
        products: { create: { name: '01 bài review sách đã đọc trong quý', field: 'Học tập' } },
      },
      include: { products: true },
    });
    const productPath = `${projectsPath}/${projectId}/products/${product.id}`;
    return { projectId, product, productPath, actionsPath: `${productPath}/actions`, progressPath: `${productPath}/progress` };
  }

  function add(actionsPath: string, actionIds: string[]) {
    return client().post(actionsPath).set('Cookie', cookies.owner).send({ actionIds });
  }

  it('TC01, TC02 searches within the account, links two IDs and reads nullable values for Q1', async () => {
    const { actionsPath, productPath, product } = await fixture('JKQP001');
    await client().get(productPath).set('Cookie', cookies.owner).expect(200, product);
    await client().get('/action-plan/actions').set('Cookie', cookies.owner).query({ q: 'đọc sách' }).expect(200)
      .expect(({ body }) => expect(body.items.map((item: { id: string }) => item.id)).toEqual([readingId]));
    await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, { quarterPeriodId: q1, items: [] });

    const expected = { quarterPeriodId: q1, items: [reading, note] };
    for (const response of [await add(actionsPath, [readingId, noteId]).expect(200),
      await client().get(actionsPath).set('Cookie', cookies.owner).expect(200)]) {
      expect(response.body).toEqual({ ...expected, items: expect.arrayContaining(expected.items) });
      expect(response.body.items).toHaveLength(2);
    }
  });

  it('TC03 keeps one row per pair across normalized IDs, retries and overlapping requests', async () => {
    const { actionsPath, product } = await fixture('UNIQUE');
    const batches = [[readingId, noteId], [noteId, readingId], [` ${readingId.toUpperCase()} `, readingId]];
    const results = await Promise.all(batches.map(ids => add(actionsPath, ids)));
    expect(results.map(response => response.status)).toEqual([200, 200, 200]);
    await add(actionsPath, [readingId]).expect(200);
    const links = await prisma.quarterProductAction.findMany({ where: { quarterProductId: product.id } });
    expect(links.map(link => link.actionId).sort()).toEqual([readingId, noteId].sort());
  });

  it('TC04 rejects a whole batch when an Action is foreign, a review, or missing', async () => {
    const { actionsPath } = await fixture('ATOMIC');
    const expected = { quarterPeriodId: q1, items: [reading] };
    await add(actionsPath, [readingId]).expect(200, expected);
    for (const invalidId of [foreignActionId, reviewId, randomUUID()]) {
      await add(actionsPath, [noteId, invalidId]).expect(404);
      await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, expected);
    }
    for (const body of [{}, { actionIds: [] }, { actionIds: ['invalid'] }, { actionIds: [123] },
      { actionIds: readingId }, { actionIds: [noteId], quarterPeriodId: q2 }]) {
      await client().post(actionsPath).set('Cookie', cookies.owner).send(body).expect(400);
    }
    await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, expected);
  });

  it('TC05, TC11 reads live edits from Action Plan and Plan Tracking independently of concurrent progress', async () => {
    const { product, actionsPath, productPath, progressPath } = await fixture('LIVE');
    const { id: actionId } = await prisma.action.create({
      data: { accountId: owner.id, fieldId: ownerFieldId, name: 'Đọc bản nháp', targets: {
        create: { periodType: 'QUARTER', targetText: '1 bản' },
      } },
    });
    await add(actionsPath, [actionId]).expect(200, {
      quarterPeriodId: q1, items: [{ actionId, name: 'Đọc bản nháp', quarterlyTarget: '1 bản', status: null }],
    });
    const progress = 'Đã có bản nháp';
    await Promise.all([
      client().patch(`/action-plan/actions/${actionId}`).set('Cookie', cookies.owner)
        .send({ name: 'Đọc bản chỉnh sửa', targets: { QUARTER: '2 bản' } }).expect(200),
      client().put(`/plan-tracking/${q1}/items/${actionId}/status`).set('Cookie', cookies.owner)
        .send({ status: 'FINISHED' }).expect(200),
      client().patch(progressPath).set('Cookie', cookies.owner).send({ progress }).expect(200, {
        productId: product.id, progress,
      }),
    ]);
    await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, {
      quarterPeriodId: q1, items: [{ actionId, name: 'Đọc bản chỉnh sửa', quarterlyTarget: '2 bản', status: 'FINISHED' }],
    });
    await client().get(productPath).set('Cookie', cookies.owner).expect(200, { ...product, progress });
  });

  it('TC06, TC07 persists and clears progress, then detaches one Action without touching history', async () => {
    const { product, actionsPath, progressPath, productPath, projectId } = await fixture('PROGRESS');
    await add(actionsPath, [readingId, noteId]).expect(200);
    const progress = 'Đã có bản nháp';
    await client().patch(progressPath).set('Cookie', cookies.owner).send({ progress: `  ${progress}  ` })
      .expect(200, { productId: product.id, progress });
    for (const body of [{}, { progress: '' }, { progress: '   ' }, { progress: 0 }]) {
      await client().patch(progressPath).set('Cookie', cookies.owner).send(body).expect(400);
    }
    await client().get(productPath).set('Cookie', cookies.owner).expect(200, { ...product, progress });
    await client().get(`${projectsPath}/${projectId}/products`).set('Cookie', cookies.owner)
      .expect(200, { items: [{ ...product, progress }] });
    await client().patch(progressPath).set('Cookie', cookies.owner).send({ progress: null })
      .expect(200, { productId: product.id, progress: null });
    const removal = `${actionsPath}/${readingId}`;
    for (const path of [removal, removal, `${actionsPath}/${randomUUID()}`]) {
      await client().delete(path).set('Cookie', cookies.owner).expect(204);
    }
    await client().get(productPath).set('Cookie', cookies.owner).expect(200, product);
    await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, { quarterPeriodId: q1, items: [note] });
    expect(await prisma.actionPeriodStatus.findMany({
      where: { actionId: readingId }, select: { periodId: true, status: true },
    })).toEqual(expect.arrayContaining([{ periodId: q1, status: 'PARTIAL' }, { periodId: q2, status: 'FINISHED' }]));
    expect(await prisma.action.findUnique({ where: { id: readingId } })).toMatchObject({ name: reading.name });
  });

  it('TC08 checks session, permissions and parent/account scope on all operations', async () => {
    const { product, actionsPath, productPath, progressPath } = await fixture('SCOPE');
    const { projectId: wrongProjectId } = await fixture('WRONG-PARENT');
    const wrongProduct = `${projectsPath}/${wrongProjectId}/products/${product.id}`;
    const operations = [
      (path: string) => client().get(path),
      (path: string) => client().get(`${path}/actions`),
      (path: string) => client().post(`${path}/actions`).send({ actionIds: [readingId] }),
      (path: string) => client().delete(`${path}/actions/${readingId}`),
      (path: string) => client().patch(`${path}/progress`).send({ progress: 'Không được ghi' }),
    ];
    for (const operation of operations) {
      await operation(productPath).expect(401);
      await operation(productPath).set('Cookie', cookies.other).expect(404);
      await operation(wrongProduct).set('Cookie', cookies.owner).expect(404);
    }

    const readOnly = [Permission.QuarterProjectRead, Permission.ActionPlanRead];
    const quarterOnly = [Permission.QuarterProjectRead, Permission.QuarterProjectWrite];
    try {
      await prisma.user.update({ where: { id: owner.id }, data: { permissions: readOnly } });
      for (const operation of operations.slice(0, 2)) await operation(productPath).set('Cookie', cookies.owner).expect(200);
      for (const operation of operations.slice(2)) await operation(productPath).set('Cookie', cookies.owner).expect(403);

      await prisma.user.update({ where: { id: owner.id }, data: { permissions: quarterOnly } });
      await client().get(productPath).set('Cookie', cookies.owner).expect(200, product);
      for (const operation of operations.slice(1, 4)) await operation(productPath).set('Cookie', cookies.owner).expect(403);
      await client().patch(progressPath).set('Cookie', cookies.owner).send({ progress: null })
        .expect(200, { productId: product.id, progress: null });
    } finally {
      await prisma.user.update({ where: { id: owner.id }, data: { permissions: owner.permissions } });
    }
    await client().get(productPath).set('Cookie', cookies.owner).expect(200, product);
    await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, { quarterPeriodId: q1, items: [] });
  });

  it('TC09 keeps links when the project moves to Q2 and reads its statuses', async () => {
    const { projectId, actionsPath } = await fixture('CHANGE-QUARTER');
    await add(actionsPath, [readingId]).expect(200, { quarterPeriodId: q1, items: [reading] });
    await client().patch(`${projectsPath}/${projectId}`).set('Cookie', cookies.owner).send({ quarterPeriodId: q2 }).expect(200);
    await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, {
      quarterPeriodId: q2, items: [{ ...reading, status: 'FINISHED' }],
    });
  });

  it('TC10 propagates source failures and rolls back a batch if the response cannot be read', async () => {
    const { actionsPath } = await fixture('SOURCE-ERROR');
    const expected = { quarterPeriodId: q1, items: [reading] };
    await add(actionsPath, [readingId]).expect(200, expected);
    const read = tracking.getQuarterlyActions.bind(tracking);
    const source = jest.spyOn(tracking, 'getQuarterlyActions');
    try {
      source.mockRejectedValueOnce(new Error('Source unavailable'));
      await client().get(actionsPath).set('Cookie', cookies.owner).expect(500);
      await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, expected);
      source.mockImplementationOnce(read).mockRejectedValueOnce(new Error('Source unavailable after insert'));
      await add(actionsPath, [noteId]).expect(500);
      await client().get(actionsPath).set('Cookie', cookies.owner).expect(200, expected);
    } finally {
      source.mockRestore();
    }
  });

  it('documents linked Action and progress contracts in OpenAPI', () => {
    const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    const base = `${projectsPath}/{projectId}/products/{productId}`;
    expect(paths[`${base}/actions`]?.get?.responses).toHaveProperty('200');
    expect(paths[`${base}/actions`]?.post?.responses).toEqual(expect.objectContaining({
      '200': expect.any(Object), '400': expect.any(Object), '403': expect.any(Object), '404': expect.any(Object),
    }));
    expect(paths[`${base}/actions/{actionId}`]?.delete?.responses).toHaveProperty('204');
    expect(paths[`${base}/progress`]?.patch?.requestBody).toMatchObject({
      content: { 'application/json': { schema: { required: ['progress'] } } },
    });
  });
});
