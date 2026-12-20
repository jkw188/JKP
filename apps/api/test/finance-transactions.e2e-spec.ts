import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission, type FinanceCategory, type FinanceTransactionCreate } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { FinanceLedgerService } from '../src/finance/finance-ledger.service';
import { configureApp } from '../src/http/configure-app';
import { UserPreferencesService } from '../src/user-preferences/user-preferences.service';

const write = [Permission.FinanceRead, Permission.FinanceWrite];
const accounts = [write, write, [Permission.FinanceRead], []].map(permissions => {
  const id = randomUUID();
  return { id, email: `finance-${id}@example.com`, displayName: 'US-10 tester', permissions };
});
const [owner, other] = accounts;
const route = '/finance/transactions';
const categoriesRoute = '/finance/categories';
const december = { from: '2026-12-01', through: '2026-12-31' };
const expenseLabels = new Map([
  ['mandatory', 'Chi phí bắt buộc'], ['food', 'Ăn uống'], ['household', 'Đồ dùng sinh hoạt'],
  ['education-career', 'Học tập, nghề nghiệp'], ['health-equipment', 'Sức khỏe, thiết bị'], ['entertainment-gifts', 'Giải trí, quà tặng'],
]);
const fundLabels = new Map([['tuition', 'Học phí Đại học'], ['bike', 'Bike']]);

describe('US-10 finance transactions', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: FinanceLedgerService;
  let ownerCookie: string;
  let otherCookie: string;
  let readerCookie: string;
  let restrictedCookie: string;
  let categories: FinanceCategory[];
  let now = new Date('2026-12-04T10:00:00Z');
  const client = () => request(app.getHttpServer());
  const category = (code: string) =>
    categories.find(item => item.code === code || item.label === expenseLabels.get(code) || item.label === fundLabels.get(code))!.id;
  const submit = (payload: object, cookie = ownerCookie) => client().post(route).set('Cookie', cookie).send(payload);
  const list = (query: object, cookie = ownerCookie) => client().get(route).set('Cookie', cookie).query(query);
  const patch = (id: string, payload: object, cookie = ownerCookie) =>
    client().patch(`${route}/${id}`).set('Cookie', cookie).send(payload);
  const remove = (id: string, cookie = ownerCookie) => client().delete(`${route}/${id}`).set('Cookie', cookie);
  const input = (overrides: Partial<FinanceTransactionCreate> = {}): FinanceTransactionCreate => ({
    clientRequestId: randomUUID(), transactionDate: '2026-12-04', type: 'EXPENSE',
    categoryId: category('food'), amountVnd: '300000', ...overrides,
  });

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    ledger = app.get(FinanceLedgerService);
    const preferences = app.get(UserPreferencesService);
    const getToday = preferences.getToday.bind(preferences);
    jest.spyOn(preferences, 'getToday').mockImplementation((accountId, _, db) => getToday(accountId, now, db));
    const password = 'finance-test-password';
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(account => ({ ...account, passwordHash })) });
    [ownerCookie, otherCookie, readerCookie, restrictedCookie] = await Promise.all(accounts.map(async ({ email }) => {
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const cookies: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') throw new Error('Missing session cookie');
      return cookies[0].split(';')[0];
    }));
    const responses = await Promise.all([
      client().get(categoriesRoute).set('Cookie', ownerCookie).expect(200),
      client().get(categoriesRoute).set('Cookie', ownerCookie).expect(200),
    ]);
    expect(responses[1].body).toEqual(responses[0].body);
    expect(responses[0].body.items.map((item: FinanceCategory) => item.label)).toEqual(['Thu nhập']);
    for (const label of expenseLabels.values()) {
      await client().post('/finance/expense-categories').set('Cookie', ownerCookie).send({ label }).expect(201);
    }
    await client().post('/finance/expense-categories').set('Cookie', otherCookie).send({ label: 'Ăn uống' }).expect(201);
    for (const label of fundLabels.values()) {
      await client().post('/finance/funds').set('Cookie', ownerCookie).send({ label }).expect(201);
    }
    categories = (await client().get(categoriesRoute).set('Cookie', ownerCookie).expect(200)).body.items;
  });

  beforeEach(async () => {
    now = new Date('2026-12-04T10:00:00Z');
    const accountId = { in: accounts.map(({ id }) => id) };
    await prisma.financeTransaction.deleteMany({ where: { accountId } });
    await prisma.financeTracking.deleteMany({ where: { accountId } });
    await prisma.userPreferences.deleteMany({ where: { accountId } });
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(({ id }) => id) } } });
    } finally {
      await app?.close();
      jest.restoreAllMocks();
    }
  });

  it('TC01 initializes the JKF catalog and records four distinct flows with exact VND totals', async () => {
    expect(categories.map(({ label }) => label)).toEqual([
      'Thu nhập', 'Chi phí bắt buộc', 'Ăn uống', 'Đồ dùng sinh hoạt', 'Học tập, nghề nghiệp',
      'Sức khỏe, thiết bị', 'Giải trí, quà tặng', 'Học phí Đại học', 'Bike',
    ]);
    const funds = categories.filter(({ group }) => group === 'FUND');
    for (const type of ['FUND_DEPOSIT', 'FUND_WITHDRAWAL']) {
      await client().get(categoriesRoute).set('Cookie', ownerCookie).query({ type }).expect(200, { items: funds });
    }
    const responses = await Promise.all([
      submit(input({ type: 'INCOME', categoryId: category('income'), amountVnd: '1000000' })).expect(201),
      submit(input({ description: ' Bữa ăn ', note: ' Trả tiền mặt ' })).expect(201),
      submit(input({ type: 'FUND_DEPOSIT', categoryId: category('tuition'), amountVnd: '200000' })).expect(201),
      submit(input({ type: 'FUND_WITHDRAWAL', categoryId: category('tuition'), amountVnd: '50000' })).expect(201),
    ]);
    await list({}).expect(200, { items: responses.map(({ body }) => body).sort((a, b) => b.id.localeCompare(a.id)) });
    expect(responses[1].body).toMatchObject({ description: 'Bữa ăn', note: 'Trả tiền mặt' });
    await list({ type: 'EXPENSE', categoryId: category('food') }).expect(200, { items: [responses[1].body] });
    expect(await ledger.getTotals(owner.id, december)).toMatchObject({
      incomeVnd: '1000000', expenseVnd: '300000', fundDepositVnd: '200000', fundWithdrawalVnd: '50000',
      outsideChangeVnd: '550000', fundChanges: [{ categoryId: category('tuition'), changeVnd: '150000' }],
    });
  });

  it('TC02 rejects mismatched categories and validates the merged PATCH', async () => {
    for (const [type, code] of [['INCOME', 'food'], ['EXPENSE', 'bike'], ['FUND_DEPOSIT', 'food']] as const) {
      await submit(input({ type, categoryId: category(code) })).expect(400)
        .expect(({ body }) => expect(body.field).toBe('categoryId'));
    }
    const { body: saved } = await submit(input()).expect(201);
    await patch(saved.id, { type: 'INCOME' }).expect(400).expect(({ body }) => expect(body.field).toBe('categoryId'));
    await patch(saved.id, { type: 'FUND_DEPOSIT', categoryId: category('bike'), description: 'Góp' }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ type: 'FUND_DEPOSIT', categoryId: category('bike') }));
    await patch(saved.id, { type: 'FUND_WITHDRAWAL', description: null }).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ type: 'FUND_WITHDRAWAL', description: null }));
    await patch(saved.id, {}).expect(400);
    await list({ type: 'EXPENSE', categoryId: category('bike') }).expect(400);
  });

  it('TC03 rejects five incomplete payloads, invalid amounts and out-of-range dates in the account time zone', async () => {
    const incompletes = (['transactionDate', 'amountVnd', 'type', 'categoryId', 'clientRequestId'] as const)
      .map(field => [field, { ...input(), [field]: undefined }] as const);
    const invalidAmounts = ['0', '-1', '1.5', '9223372036854775808', 10].map(amountVnd =>
      ['amountVnd', { ...input(), amountVnd }] as const);
    for (const [field, data] of [...incompletes, ...invalidAmounts]) {
      await submit(data).expect(400).expect(({ body }) => expect(body.field).toBe(field));
    }
    await prisma.financeTracking.create({ data: { accountId: owner.id, startDate: new Date('2026-11-01') } });
    for (const transactionDate of ['2026-02-30', '2026-10-31', '2026-12-05']) {
      await submit(input({ transactionDate })).expect(400).expect(({ body }) => expect(body.field).toBe('transactionDate'));
    }
    expect(await ledger.getTotals(owner.id, december)).toMatchObject({ expenseVnd: '0', categoryTotals: [] });
    await submit(input({ transactionDate: '2026-11-01' })).expect(201);

    now = new Date('2026-12-01T00:30:00Z');
    await prisma.userPreferences.create({ data: { accountId: owner.id, timeZone: 'America/Los_Angeles' } });
    await submit(input({ transactionDate: '2026-12-01' })).expect(400)
      .expect(({ body }) => expect(body.field).toBe('transactionDate'));
    const { body: saved } = await submit(input({ transactionDate: '2026-11-30', amountVnd: '9223372036854775807' })).expect(201);
    expect(saved.amountVnd).toBe('9223372036854775807');
    await list({}).expect(200).expect(({ body }) => expect(body.items[0]).toEqual(saved));
    expect((await ledger.getTotals(owner.id, { through: '2026-11-30' })).expenseVnd).toBe('9223372036855075807');
  });

  it('TC04–TC05 recomputes both periods and fund balances after moving or deleting a transaction', async () => {
    const { body: saved } = await submit(input({
      transactionDate: '2026-11-30', type: 'FUND_DEPOSIT', categoryId: category('tuition'), amountVnd: '2000000',
    })).expect(201);
    const november = { from: '2026-11-01', through: '2026-11-30' };
    expect((await ledger.getTotals(owner.id, november)).outsideChangeVnd).toBe('-2000000');
    const { body: moved } = await patch(saved.id, { transactionDate: '2026-12-01' }).expect(200);
    await list({ month: '2026-11' }).expect(200, { items: [] });
    await list({ month: '2026-12' }).expect(200, { items: [moved] });
    expect((await ledger.getTotals(owner.id, november)).fundDepositVnd).toBe('0');
    expect(await ledger.getTotals(owner.id, december)).toMatchObject({
      fundDepositVnd: '2000000', outsideChangeVnd: '-2000000',
      fundChanges: [{ categoryId: category('tuition'), changeVnd: '2000000' }],
    });
    await remove(saved.id).expect(204);
    await list({ month: '2026-12' }).expect(200, { items: [] });
    expect(await ledger.getTotals(owner.id, { through: december.through })).toMatchObject({
      fundDepositVnd: '0', outsideChangeVnd: '0', fundChanges: [],
    });
    await remove(saved.id).expect(404);
    await patch(saved.id, { amountVnd: '1' }).expect(404);
  });

  it('TC06 returns the existing ID on concurrent replay and keeps the original key through edit and deletion', async () => {
    const data = input();
    const responses = await Promise.all([submit(data), submit(data), submit(data)]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 200, 201]);
    const { id } = responses[0].body;
    expect(responses.every(response => response.body.id === id)).toBe(true);
    await submit({ ...data, amountVnd: '1000' }).expect(409);
    await patch(id, { amountVnd: '1234' }).expect(200);
    await submit(data).expect(200).expect(({ body }) => expect(body).toMatchObject({ id, amountVnd: '1234' }));
    await submit({ ...data, amountVnd: '1234' }).expect(409);
    await remove(id).expect(204);
    await submit(data).expect(200).expect(({ body }) => expect(body).toMatchObject({ id, deletedAt: expect.any(String) }));
    await list({}).expect(200, { items: [] });
  });

  it('TC07 reproduces December control totals from the FRS using synthetic entries', async () => {
    await prisma.financeTracking.create({ data: { accountId: owner.id, startDate: new Date('2026-11-01') } });
    await submit(input({ transactionDate: '2026-11-01', type: 'INCOME', categoryId: category('income'), amountVnd: '9572749' })).expect(201);
    await submit(input({ transactionDate: '2026-12-01', amountVnd: '4763200' })).expect(201);
    await submit(input({ type: 'FUND_DEPOSIT', categoryId: category('tuition'), amountVnd: '2000000' })).expect(201);
    expect(await ledger.getTotals(owner.id, december)).toMatchObject({
      incomeVnd: '0', expenseVnd: '4763200', fundDepositVnd: '2000000', fundWithdrawalVnd: '0',
    });
    expect(await ledger.getTotals(owner.id, { through: '2026-12-04' })).toMatchObject({
      outsideChangeVnd: '2809549', fundChanges: [{ categoryId: category('tuition'), changeVnd: '2000000' }],
    });
  });

  it('TC08 isolates category IDs, transactions and request keys by account and enforces permissions', async () => {
    const data = input();
    const { body: saved } = await submit(data).expect(201);
    await list({}, otherCookie).expect(200, { items: [] });
    await list({ categoryId: data.categoryId }, otherCookie).expect(404);
    await submit(data, otherCookie).expect(404);
    await patch(saved.id, { amountVnd: '1' }, otherCookie).expect(404);
    await remove(saved.id, otherCookie).expect(404);
    const response = await client().get(categoriesRoute).query({ type: 'EXPENSE' }).set('Cookie', otherCookie).expect(200);
    await submit({ ...data, categoryId: response.body.items[0].id }, otherCookie).expect(201);
    await list({}, readerCookie).expect(200, { items: [] });
    await submit(data, readerCookie).expect(403);
    await patch(saved.id, { amountVnd: '1' }, readerCookie).expect(403);
    await remove(saved.id, readerCookie).expect(403);
    await list({}, restrictedCookie).expect(403);
    await client().get(categoriesRoute).expect(401);
    await client().post(route).send(data).expect(401);
  });

  it('paginates by day then ID, even when the previous cursor transaction has been removed', async () => {
    const { body: older } = await submit(input({ transactionDate: '2026-12-01' })).expect(201);
    for (let index = 0; index < 31; index++) await submit(input()).expect(201);
    const { body: first } = await list({ month: '2026-12' }).expect(200);
    expect(first.items).toHaveLength(30);
    const ids: string[] = first.items.map(({ id }: { id: string }) => id);
    expect(ids).toEqual([...ids].sort().reverse());
    await remove(ids[29]).expect(204);
    const { body: next } = await list({ month: '2026-12', cursor: first.nextCursor }).expect(200);
    expect(next.items).toHaveLength(2);
    expect(ids).not.toContain(next.items[0].id);
    expect(next.items[1]).toEqual(older);
    expect(next.nextCursor).toBeUndefined();
    await list({ month: '2026-11', cursor: first.nextCursor }).expect(400);
    await list({ month: '2026-12', cursor: 'invalid' }).expect(400);
    await list({ month: '2026-13' }).expect(400);
  });

  it('documents the finance routes and replays in OpenAPI', () => {
    const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(paths[categoriesRoute].get?.responses?.['200']).toBeDefined();
    expect(Object.keys(paths[route].post?.responses ?? {})).toEqual(expect.arrayContaining(['200', '201', '400', '401', '403', '404', '409']));
    expect(paths[`${route}/{id}`].patch?.responses?.['200']).toBeDefined();
    expect(paths[`${route}/{id}`].delete?.responses?.['204']).toBeDefined();
  });
});
