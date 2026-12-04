import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  calendarDateFormatter, knowledgeItemDtoSchema, Permission, type KnowledgeItemCreate, type KnowledgeItemDto,
  type KnowledgeItemPage, type TechnologyMappingDto,
} from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

const technologies = '/knowledge/technologies';
const items = '/knowledge/items';
const password = 'valid-us09-test-password';
const writePermissions = [Permission.KnowledgeRead, Permission.KnowledgeWrite];
const accounts = [writePermissions, writePermissions, [Permission.KnowledgeRead], [Permission.KnowledgeWrite]]
  .map(permissions => ({ id: randomUUID(), email: `knowledge-${randomUUID()}@example.com`, permissions }));

describe('US-09 Technical Knowledge Backlog', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let readerCookie: string;
  let writeOnlyCookie: string;
  let database: TechnologyMappingDto;
  let backend: TechnologyMappingDto;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(user => ({ ...user, displayName: 'US-09 tester', passwordHash })) });
    [ownerCookie, otherCookie, readerCookie, writeOnlyCookie] = await Promise.all(accounts.map(async ({ email }) => {
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const cookie: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      return cookie[0].split(';')[0];
    }));
    database = await createMapping(' Database ', ' Prisma ', ' DB ');
    backend = await createMapping('Backend', 'NestJS', 'BE');
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(user => user.id) } } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  async function createMapping(field: string, technology: string, prefix: string, cookie = ownerCookie): Promise<TechnologyMappingDto> {
    const { body } = await client().post(technologies).set('Cookie', cookie).send({ field, technology, prefix }).expect(201);
    return body;
  }

  async function createItem(input: Partial<KnowledgeItemCreate>): Promise<KnowledgeItemDto> {
    const { body } = await client().post(items).set('Cookie', ownerCookie)
      .send({ mappingId: database.id, subtopic: 'Prisma relations', ...input }).expect(201);
    return knowledgeItemDtoSchema.parse(body);
  }

  async function search(query: Record<string, string>, cookie = ownerCookie): Promise<KnowledgeItemPage> {
    const { body } = await client().get(items).set('Cookie', cookie).query(query).expect(200);
    return body;
  }

  it('TC01–TC02 stores related details, reopens by search and preserves the code across reclassification', async () => {
    const references = [
      { label: 'Prisma', url: 'https://example.com/prisma' },
      { url: 'http://example.com/relations' },
    ];
    const item = await createItem({
      topic: 'Data Model', description: 'Quan hệ giữa hai bảng.', note: 'Kiểm tra quan hệ nhiều-nhiều.',
      relatedProject: 'JKP', priority: 'HIGH', activeDays: 4, references,
    });
    expect(item).toMatchObject({
      code: 'DB-001', mapping: database, status: 'BACKLOG', priority: 'HIGH', proficiency: 'Basic Exposure', overdue: false,
      targetDate: null, relatedProject: 'JKP', references: [references[0], { ...references[1], label: null }],
    });
    for (const q of ['db-001', 'DATA MODEL', 'Prisma relations']) {
      expect((await search({ q })).items).toEqual([item]);
    }
    await client().get(`${items}/${item.id}`).set('Cookie', ownerCookie).expect(200, item);
    const revised = { ...item, subtopic: 'NestJS providers', mappingId: backend.id, mapping: backend };
    await client().patch(`${items}/${item.id}`).set('Cookie', ownerCookie)
      .send({ subtopic: revised.subtopic, mappingId: backend.id }).expect(200, revised);
    expect((await search({ q: item.code, field: 'database' })).items).toEqual([]);
    expect((await search({ q: item.code, field: ' BACKEND ', mappingId: backend.id, status: 'BACKLOG', priority: 'HIGH' })).items)
      .toEqual([revised]);
    expect((await search({ q: item.code, priority: 'LOW' })).items).toEqual([]);
    expect((await createItem({ mappingId: backend.id })).code).toBe('BE-001');

    const nextReferences = [{ label: 'NestJS', url: 'https://example.com/nest' }];
    await client().patch(`${items}/${item.id}`).set('Cookie', ownerCookie)
      .send({ note: null, references: nextReferences }).expect(200, { ...revised, note: null, references: nextReferences });
    await client().patch(`${items}/${item.id}`).set('Cookie', ownerCookie).send({ references: [] })
      .expect(200, { ...revised, note: null, references: [] });
  });

  it('TC03–TC04 calculates every proficiency boundary and keeps Learning Status explicit', async () => {
    const item = await createItem({ status: 'IN_PROGRESS' });
    const boundaries = [
      [null, 'Days Not Provided'], [0, 'Not Started'], [1, 'Initial Exposure'], [3, 'Initial Exposure'],
      [4, 'Basic Exposure'], [10, 'Basic Exposure'], [11, 'Familiar'], [30, 'Familiar'], [31, 'Extensive Exposure'],
    ] as const;
    for (const [activeDays, proficiency] of boundaries) {
      await client().patch(`${items}/${item.id}`).set('Cookie', ownerCookie).send({ activeDays })
        .expect(200, { ...item, activeDays, proficiency });
      await client().get(`${items}/${item.id}`).set('Cookie', ownerCookie).expect(200, { ...item, activeDays, proficiency });
    }
    const invalid = [
      [{ activeDays: -1 }, 'activeDays'], [{ activeDays: 1.5 }, 'activeDays'], [{ activeDays: '4' }, 'activeDays'],
      [{ subtopic: '   ' }, 'subtopic'], [{ status: 'DONE' }, 'status'], [{ priority: 'URGENT' }, 'priority'],
      [{ targetDate: '2026-02-30' }, 'targetDate'], [{ code: 'DB-999' }, 'code'],
      [{ references: [{ url: 'ftp://example.com' }] }, 'references.0.url'],
      [{ references: [{ url: 'https://' }] }, 'references.0.url'],
    ] as const;
    for (const [input, field] of invalid) {
      const response = await client().patch(`${items}/${item.id}`).set('Cookie', ownerCookie).send(input).expect(400);
      expect(response.body).toMatchObject({ statusCode: 400, field });
    }
    await client().get(`${items}/${item.id}`).set('Cookie', ownerCookie)
      .expect(200, { ...item, activeDays: 31, proficiency: 'Extensive Exposure' });
  });

  it('TC05 filters calendar dates in the account time zone, including empty dates and inactive statuses', async () => {
    const timeZone = 'Pacific/Kiritimati';
    await prisma.userPreferences.create({ data: { accountId: accounts[0].id, timeZone } });
    const now = new Date();
    const today = calendarDateFormatter(timeZone)(now);
    const yesterday = calendarDateFormatter(timeZone)(new Date(now.getTime() - 86_400_000));
    const active = await createItem({ subtopic: 'Overdue test 1', targetDate: yesterday, status: 'PLANNED' });
    const others = await Promise.all([
      createItem({ subtopic: 'Overdue test 2', targetDate: today }),
      createItem({ subtopic: 'Overdue test 3' }),
      createItem({ subtopic: 'Overdue test 4', targetDate: yesterday, status: 'FINISHED' }),
      createItem({ subtopic: 'Overdue test 5', targetDate: yesterday, status: 'ON_HOLD' }),
    ]);
    expect(active.overdue).toBe(true);
    expect(others.every(item => !item.overdue)).toBe(true);
    expect((await search({ q: 'Overdue test', overdue: 'true' })).items).toEqual([active]);
    expect((await search({ q: 'Overdue test', overdue: 'false' })).items).toEqual(expect.arrayContaining(others));
    expect((await search({ q: 'Overdue test', overdue: 'false' })).items).toHaveLength(4);

    await prisma.userPreferences.update({ where: { accountId: accounts[0].id }, data: { timeZone: 'Pacific/Midway' } });
    expect((await search({ q: 'Overdue test', overdue: 'true' })).items).toEqual([]);
    await client().get(`${items}/${active.id}`).set('Cookie', ownerCookie).expect(200, { ...active, overdue: false });
  });

  it('TC06 scopes technologies and items, and enforces each registry unique key case-insensitively', async () => {
    expect(database).toMatchObject({ field: 'Database', technology: 'Prisma', prefix: 'DB', accountId: accounts[0].id });
    await client().get(technologies).set('Cookie', ownerCookie).query({ field: ' DATABASE ' }).expect(200, { items: [database] });
    const foreign = await createMapping('Database', 'Prisma', 'DB', otherCookie);
    await client().get(technologies).set('Cookie', otherCookie).expect(200, { items: [foreign] });

    for (const input of [
      { field: 'cơ sở dữ liệu', technology: 'Postgres', prefix: ' db ' },
      { field: ' database ', technology: 'PRISMA', prefix: 'PG' },
    ]) {
      await client().post(technologies).set('Cookie', ownerCookie).send(input).expect(409);
    }
    const item = await createItem({ subtopic: 'Mục riêng' });
    await client().post(items).set('Cookie', ownerCookie).send({ mappingId: foreign.id, subtopic: 'Không khả dụng' }).expect(404);
    await client().patch(`${items}/${item.id}`).set('Cookie', ownerCookie).send({ mappingId: foreign.id }).expect(404);
    await client().get(items).set('Cookie', otherCookie).query({ mappingId: database.id }).expect(404);
    await client().get(`${items}/${item.id}`).set('Cookie', otherCookie).expect(404);
    await client().patch(`${items}/${item.id}`).set('Cookie', otherCookie).send({ note: 'Không khả dụng' }).expect(404);
    expect((await search({}, otherCookie)).items).toEqual([]);
    await client().get(`${items}/${item.id}`).set('Cookie', ownerCookie).expect(200, item);
  });

  it('TC07 allocates consecutive unique codes to concurrent creates and serializes reference replacements', async () => {
    const generated = await Promise.all(['Đồng thời A', 'Đồng thời B'].map(subtopic => createItem({ subtopic })));
    const numbers = generated.map(item => Number(item.code.split('-')[1])).sort((a, b) => a - b);
    expect(numbers[1]).toBe(numbers[0] + 1);
    expect((await search({ q: 'Đồng thời' })).items).toEqual(expect.arrayContaining(generated));
    const [item] = generated;
    const updates = [['https://example.com/a'], ['https://example.com/b', 'https://example.com/c']]
      .map(urls => urls.map(url => ({ label: null, url })));
    await Promise.all(updates.map(references => client().patch(`${items}/${item.id}`).set('Cookie', ownerCookie)
      .send({ references }).expect(200, { ...item, references })));
    const detail = await client().get(`${items}/${item.id}`).set('Cookie', ownerCookie).expect(200);
    expect(updates).toContainEqual(detail.body.references);

    const large = await createMapping('Khác', 'Chuỗi dài', 'EXT');
    await prisma.technologyMapping.update({ where: { id: large.id }, data: { lastSequence: 999 } });
    expect((await createItem({ mappingId: large.id })).code).toBe('EXT-1000');
  });

  it('paginates filtered items without duplicates and searches literal wildcard characters', async () => {
    const now = new Date();
    await prisma.knowledgeItem.createMany({
      data: Array.from({ length: 26 }, (_, index) => ({
        accountId: accounts[0].id, mappingId: backend.id, code: `PAGE-${index}`, subtopic: `Pagination_${index}%`, createdAt: now,
      })),
    });
    const query = { q: 'Pagination_', mappingId: backend.id };
    const first = await search(query);
    expect(first.items).toHaveLength(25);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await search({ ...query, cursor: first.nextCursor! });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map(item => item.id)).size).toBe(26);
    expect((await search({ q: 'Pagination_%' })).items).toEqual([]);
    await client().get(items).set('Cookie', ownerCookie).query({ cursor: 'invalid' }).expect(400);
  });

  it('requires a session and separates read and write permissions on every route', async () => {
    const actions = [
      () => client().get(technologies), () => client().get(items), () => client().get(`${items}/${randomUUID()}`),
      () => client().post(technologies).send({ field: 'Test', technology: 'Test', prefix: 'T' }),
      () => client().post(items).send({ mappingId: database.id, subtopic: 'Test' }),
      () => client().patch(`${items}/${randomUUID()}`).send({ note: 'Test' }),
    ];
    for (const [index, action] of actions.entries()) {
      await action().expect(401);
      await action().set('Cookie', writeOnlyCookie).expect(403);
      await action().set('Cookie', readerCookie).expect(index < 2 ? 200 : index === 2 ? 404 : 403);
    }
    await client().get(`${items}/bad-id`).set('Cookie', ownerCookie).expect(404);
  });

  it('describes filters, input, derived values and authentication in the generated OpenAPI document', () => {
    const config = new DocumentBuilder().addCookieAuth('jkp_session', { type: 'apiKey' }, 'session').build();
    const { paths } = SwaggerModule.createDocument(app, config);
    expect(paths[technologies].post).toHaveProperty('responses.409');
    expect(paths[items].get).toHaveProperty('security', [{ session: [] }]);
    expect(paths[items].get?.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'overdue', in: 'query' })]));
    expect(paths[items].post).toHaveProperty('responses.201.content.application/json.schema.properties.proficiency');
    expect(paths[`${items}/{id}`].patch).toHaveProperty('requestBody.content.application/json.schema.properties.references');
  });
});
