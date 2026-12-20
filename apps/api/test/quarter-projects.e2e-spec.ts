import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, type ProductDto, type QuarterProjectDto } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const projectsPath = '/quarter-projects';
const password = 'valid-quarter-test-password';
const permissions = [
  Permission.QuarterProjectRead,
  Permission.QuarterProjectWrite,
  Permission.ActionPlanWrite,
  Permission.ProjectRead,
  Permission.ProjectWrite,
];
const runId = randomUUID();
const owner = { id: randomUUID(), email: `owner-${runId}@example.com`, permissions };
const other = { id: randomUUID(), email: `other-${runId}@example.com`, permissions };
const viewer = { id: randomUUID(), email: `viewer-${runId}@example.com`, permissions: [Permission.QuarterProjectRead] };
const restricted = { id: randomUUID(), email: `restricted-${runId}@example.com`, permissions: [Permission.AccountRead] };
const accounts = [owner, other, viewer, restricted];

const q1 = randomUUID();
const q2 = randomUUID();
const week = randomUUID();
const foreignQuarter = randomUUID();
const fieldId = randomUUID();
const foreignFieldId = randomUUID();
const date = (value: string) => new Date(value);
const projectInput = (code: string, quarterPeriodId: string = q1) => ({
  code, name: 'Kế hoạch quý', objective: 'Theo dõi sản phẩm quý', quarterPeriodId,
  fieldId: quarterPeriodId === foreignQuarter ? foreignFieldId : fieldId,
});
const productInput = { field: 'Content & Knowledge', name: '01 bài review sách đã đọc trong quý' };

describe('US-01', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let viewerCookie: string;
  let restrictedCookie: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({
      data: accounts.map(account => ({ ...account, displayName: 'US-01 tester', passwordHash })),
    });
    await prisma.actionField.createMany({ data: [
      { id: fieldId, accountId: owner.id, name: 'Học tập' },
      { id: foreignFieldId, accountId: other.id, name: 'Lĩnh vực của B' },
    ] });
    await prisma.planPeriod.createMany({
      data: [
        { id: q1, accountId: owner.id, periodType: 'QUARTER', label: 'Quý 1',
          startDate: date('2026-11-09'), endDate: date('2027-02-08') },
        { id: q2, accountId: owner.id, periodType: 'QUARTER', label: 'Quý 2',
          startDate: date('2027-02-09'), endDate: date('2027-05-08') },
        { id: week, accountId: owner.id, periodType: 'WEEK', label: 'Tuần 1',
          startDate: date('2026-11-09'), endDate: date('2026-11-15') },
        { id: foreignQuarter, accountId: other.id, periodType: 'QUARTER', label: 'Quý của B',
          startDate: date('2026-11-09'), endDate: date('2027-02-08') },
      ],
    });
    [ownerCookie, otherCookie, viewerCookie, restrictedCookie] = await Promise.all(accounts.map(async account => {
      const response = await client().post('/auth/login').send({ email: account.email, password }).expect(200);
      const cookie: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      return cookie[0].split(';')[0];
    }));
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

  async function createProject(code: string, cookie = ownerCookie, period = q1): Promise<QuarterProjectDto> {
    const response = await client().post(projectsPath).set('Cookie', cookie).send(projectInput(code, period)).expect(201);
    return response.body;
  }

  async function createProduct(project: QuarterProjectDto, input = productInput): Promise<ProductDto> {
    const response = await client().post(`${projectsPath}/${project.id}/products`).set('Cookie', ownerCookie)
      .send(input).expect(201);
    return response.body;
  }

  it('TC01 reads the two owned quarters and persists the JKQP001 objective and calendar dates', async () => {
    await client().get('/plan-periods?type=QUARTER').set('Cookie', ownerCookie).expect(200, {
      items: [
        { id: q1, periodType: 'QUARTER', label: 'Quý 1', startDate: '2026-11-09', endDate: '2027-02-08' },
        { id: q2, periodType: 'QUARTER', label: 'Quý 2', startDate: '2027-02-09', endDate: '2027-05-08' },
      ],
    });
    const project = await createProject(' JKQP001 ');
    expect(project).toEqual({
      ...projectInput('JKQP001'), id: expect.any(String), quarterLabel: 'Quý 1',
      startDate: '2026-11-09', endDate: '2027-02-08',
      fieldName: 'Học tập', status: 'LINKED', threeYearPlan: null,
    });
    await client().get(`${projectsPath}/${project.id}`).set('Cookie', ownerCookie).expect(200, project);
    await client().get(projectsPath).set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => expect(body.items).toContainEqual(project));
  });

  it('TC02, TC03, TC08 creates, edits and filters products without crossing projects', async () => {
    const project = await createProject('PRODUCTS');
    const second = await createProject('PRODUCTS-OTHER');
    const product = await createProduct(project);
    expect(product).toEqual({
      id: expect.any(String),
      quarterProjectId: project.id,
      ...productInput,
      progress: null,
      linkedProjectId: null,
    });
    const health = await createProduct(project, { field: 'Sức khỏe', name: 'Tập 12 buổi' });
    await createProduct(second, { ...productInput, name: 'Chỉ thuộc dự án khác' });
    const products = `${projectsPath}/${project.id}/products`;
    await client().get(products).set('Cookie', ownerCookie)
      .query({ field: ` ${product.field} ` }).expect(200, { items: [product] });
    await client().get(products).set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => expect(body.items).toEqual(expect.arrayContaining([product, health])))
      .expect(({ body }) => expect(body.items).toHaveLength(2));
    await client().patch(`${projectsPath}/${second.id}/products/${product.id}`).set('Cookie', ownerCookie)
      .send({ name: 'Sai dự án' }).expect(404);
    await client().get(products).set('Cookie', ownerCookie)
      .query({ field: product.field }).expect(200, { items: [product] });
    const saved = { ...product, field: 'Học tập', name: 'Viết bài review sách' };
    await client().patch(`${products}/${product.id}`).set('Cookie', ownerCookie)
      .send({ field: saved.field, name: saved.name }).expect(200, saved);
    await client().get(products).set('Cookie', ownerCookie).query({ field: saved.field }).expect(200, { items: [saved] });
    await client().get(products).set('Cookie', ownerCookie).query({ field: product.field }).expect(200, { items: [] });

    await prisma.quarterProduct.update({ where: { id: product.id }, data: { progress: 'Đã lên dàn ý' } });
    await client().patch(`${products}/${product.id}`).set('Cookie', ownerCookie)
      .send({ name: 'Hoàn thiện bài review' }).expect(200, { ...saved, name: 'Hoàn thiện bài review', progress: 'Đã lên dàn ý' });
  });

  it('TC04, TC09 enforces case-insensitive per-account code uniqueness at the database', async () => {
    const attempts = await Promise.all([' RACE ', 'race'].map(code =>
      client().post(projectsPath).set('Cookie', ownerCookie).send(projectInput(code))));
    expect(attempts.map(result => result.status).sort()).toEqual([201, 409]);
    expect(await prisma.quarterProject.count({ where: { accountId: owner.id, codeNormalized: 'RACE' } })).toBe(1);
    await createProject('race', otherCookie, foreignQuarter);
    const project = await createProject('PATCH-CODE');
    await client().patch(`${projectsPath}/${project.id}`).set('Cookie', ownerCookie).send({ code: ' RaCe ' }).expect(409);
    await client().get(`${projectsPath}/${project.id}`).set('Cookie', ownerCookie).expect(200, project);
    await client().patch(`${projectsPath}/${project.id}`).set('Cookie', ownerCookie)
      .send({ code: 'patch-code' }).expect(200, { ...project, code: 'patch-code' });
  });

  it('TC05 rejects invalid inputs, wrong period types and inaccessible periods', async () => {
    for (const field of ['code', 'name', 'objective', 'quarterPeriodId', 'fieldId']) {
      await client().post(projectsPath).set('Cookie', ownerCookie)
        .send({ ...projectInput('INVALID'), [field]: ' ' }).expect(400);
    }
    for (const [periodId, status] of [[week, 400], [foreignQuarter, 404], [randomUUID(), 404]] as const) {
      await client().post(projectsPath).set('Cookie', ownerCookie).send(projectInput('INVALID', periodId)).expect(status)
        .expect(({ body }) => expect(body.field).toBe('quarterPeriodId'));
    }
    await client().post(projectsPath).set('Cookie', ownerCookie)
      .send({ ...projectInput('INVALID'), startDate: '2027-01-01' }).expect(400);
    expect(await prisma.quarterProject.count({ where: { accountId: owner.id, codeNormalized: 'INVALID' } })).toBe(0);

    await client().get('/plan-periods?type=invalid').set('Cookie', ownerCookie).expect(400);
    const project = await createProject('INVALID-PRODUCT');
    const products = `${projectsPath}/${project.id}/products`;
    const product = await createProduct(project);
    await client().post(products).set('Cookie', ownerCookie).send({ ...productInput, field: '  ' }).expect(400);
    await client().post(products).set('Cookie', ownerCookie).send({ ...productInput, name: '  ' }).expect(400);
    for (const invalid of [{}, { progress: '20%' }]) {
      await client().patch(`${products}/${product.id}`).set('Cookie', ownerCookie).send(invalid).expect(400);
    }
    await client().get(products).set('Cookie', ownerCookie).expect(200, { items: [product] });
  });

  it('creates all quarters for each plan and links a scheduled row to an owned field', async () => {
    const createPlan = (startDate: string) => client().post('/plan-periods/schedule')
      .set('Cookie', ownerCookie).send({ startDate });
    await createPlan('2030-01-01').expect(201);
    await createPlan('2033-01-01').expect(201);
    await createPlan('2033-01-01').expect(201);
    await createPlan('2032-01-01').expect(409);
    const { body } = await client().get(projectsPath).set('Cookie', ownerCookie).expect(200);
    const projects = (body.items as QuarterProjectDto[]).filter(project => project.threeYearPlan);
    expect(projects).toHaveLength(24);
    expect(projects.every(project => project.status === 'UNLINKED' && !project.code && !project.fieldId)).toBe(true);
    const first = projects.find(project => project.startDate === '2030-01-01')!;
    expect(first.threeYearPlan?.startDate).toBe('2030-01-01');
    expect(first.endDate).toBe('2030-03-31');
    const path = `${projectsPath}/${first.id}/link`;
    const input = projectInput('SCHEDULED', first.quarterPeriodId);
    await client().post(path).set('Cookie', ownerCookie).send({ ...input, fieldId: foreignFieldId }).expect(400);
    await client().post(path).set('Cookie', ownerCookie).send(input).expect(201)
      .expect(({ body }) => expect(body).toMatchObject({ id: first.id, status: 'LINKED', fieldId }));
    await client().post(path).set('Cookie', ownerCookie).send(input).expect(409);
    const latest = projects.find(project => project.startDate === '2033-01-01')!;
    await client().put('/plan-periods/schedule').set('Cookie', ownerCookie).send({ startDate: '2033-04-01' }).expect(200);
    await client().get(`${projectsPath}/${latest.id}`).set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ startDate: '2033-04-01', quarterLabel: 'Quý 1' }));
    await client().get(`${projectsPath}/${first.id}`).set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ startDate: '2030-01-01', status: 'LINKED', fieldId }));
  });

  it('TC06 changes quarter and dates while preserving project and product IDs', async () => {
    const project = await createProject('CHANGE-QUARTER');
    const product = await createProduct(project);
    const path = `${projectsPath}/${project.id}`;
    const changes = { name: 'Mục tiêu mới', objective: 'Hoàn thành đầu ra', quarterPeriodId: q2 };
    const updated = {
      ...project, ...changes, quarterLabel: 'Quý 2', startDate: '2027-02-09', endDate: '2027-05-08',
    };
    await client().patch(path).set('Cookie', ownerCookie).send(changes).expect(200, updated);
    await client().patch(path).set('Cookie', ownerCookie).send({ quarterPeriodId: week }).expect(400);
    await client().patch(path).set('Cookie', ownerCookie).send({ quarterPeriodId: foreignQuarter }).expect(404);
    await client().patch(path).set('Cookie', ownerCookie).send({}).expect(400);
    await client().get(path).set('Cookie', ownerCookie).expect(200, updated);
    await client().get(`${path}/products`).set('Cookie', ownerCookie).expect(200, { items: [product] });
  });

  it('TC07 enforces the session, separate read/write grants and the owner on each endpoint', async () => {
    const project = await createProject('PERMISSIONS');
    const path = `${projectsPath}/${project.id}`;
    const product = await createProduct(project);
    await client().get(projectsPath).expect(401);
    await client().get('/plan-periods?type=QUARTER').set('Cookie', restrictedCookie).expect(403);
    await client().get(projectsPath).set('Cookie', restrictedCookie).expect(403);
    await client().get(projectsPath).set('Cookie', viewerCookie).expect(200, { items: [] });
    await client().post(projectsPath).set('Cookie', viewerCookie).send(projectInput('BLOCKED')).expect(403);
    await client().patch(path).set('Cookie', viewerCookie).send({ name: 'Blocked' }).expect(403);
    await client().post(`${path}/products`).set('Cookie', viewerCookie).send(productInput).expect(403);
    await client().patch(`${path}/products/${product.id}`).set('Cookie', viewerCookie).send(productInput).expect(403);
    await client().get(projectsPath).set('Cookie', otherCookie).expect(200)
      .expect(({ body }) => expect(body.items.map((item: QuarterProjectDto) => item.id)).not.toContain(project.id));
    await client().get(path).set('Cookie', otherCookie).expect(404);
    await client().patch(path).set('Cookie', otherCookie).send({ quarterPeriodId: q1 }).expect(404);
    await client().get(`${path}/products`).set('Cookie', otherCookie).expect(404);
    await client().post(`${path}/products`).set('Cookie', otherCookie).send(productInput).expect(404);
    await client().patch(`${path}/products/${product.id}`).set('Cookie', otherCookie).send({ name: 'Blocked' }).expect(404);
    await client().get(path).set('Cookie', ownerCookie).expect(200, project);
    await client().get(`${path}/products`).set('Cookie', ownerCookie).expect(200, { items: [product] });
  });

  it('links a project as a quarter product, syncs renames, blocks direct edits, and unlinks cleanly', async () => {
    const quarterProject = await createProject('LINKED-PROJ');
    const { body: proj } = await client().post('/projects').set('Cookie', ownerCookie)
      .send({ name: 'Dự án Website' }).expect(201);
    const products = `${projectsPath}/${quarterProject.id}/products`;
    const { body: linked } = await client().post(`${products}/link-project`).set('Cookie', ownerCookie)
      .send({ field: 'Học tập', linkedProjectId: proj.id }).expect(201);
    expect(linked).toEqual({
      id: expect.any(String),
      quarterProjectId: quarterProject.id,
      field: 'Học tập',
      name: 'Dự án Website',
      progress: null,
      linkedProjectId: proj.id,
    });
    await client().post(`${products}/link-project`).set('Cookie', ownerCookie)
      .send({ field: 'Học tập', linkedProjectId: proj.id }).expect(409);
    await client().patch(`${products}/${linked.id}`).set('Cookie', ownerCookie)
      .send({ name: 'Không được sửa' }).expect(400);
    await client().patch(`/projects/${proj.id}`).set('Cookie', ownerCookie)
      .send({ name: 'Dự án Website v2' }).expect(200);
    await client().get(`${products}/${linked.id}`).set('Cookie', ownerCookie)
      .expect(200, { ...linked, name: 'Dự án Website v2' });
    await client().delete(`${products}/${linked.id}`).set('Cookie', ownerCookie).expect(204);
    await client().get(products).set('Cookie', ownerCookie).expect(200, { items: [] });
  });

  it('documents the endpoints, parameters and response schema in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    expect(document.paths['/plan-periods']?.get?.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'type', in: 'query', required: true }),
    ]));
    expect(document.paths['/quarter-projects']?.post?.responses).toHaveProperty('409');
    expect(document.paths['/quarter-projects/{projectId}/products/{productId}']?.patch?.parameters)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'projectId', in: 'path', required: true }),
        expect.objectContaining({ name: 'productId', in: 'path', required: true }),
      ]));
  });
});
