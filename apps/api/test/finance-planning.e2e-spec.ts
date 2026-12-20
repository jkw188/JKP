import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { financeOverviewSchema, Permission, type FinanceCategory, type FinanceTransactionType } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { UserPreferencesService } from '../src/user-preferences/user-preferences.service';

const writers = [Permission.FinanceRead, Permission.FinanceWrite];
const accounts = [writers, writers, [Permission.FinanceRead], []].map(permissions => {
  const id = randomUUID();
  return { id, email: `finance-plan-${id}@example.com`, displayName: 'US-20 tester', permissions };
});
const [owner, other] = accounts;
const november = '2026-11';
const december = '2026-12';
const tracking = { startDate: '2026-11-01', outsideOpeningVnd: '0' };
const expenseLabels = new Map([
  ['mandatory', 'Chi phí bắt buộc'], ['food', 'Ăn uống'], ['household', 'Đồ dùng sinh hoạt'],
  ['education-career', 'Học tập, nghề nghiệp'], ['health-equipment', 'Sức khỏe, thiết bị'], ['entertainment-gifts', 'Giải trí, quà tặng'],
]);
const fundLabels = new Map([
  ['emergency', 'Dự phòng khẩn cấp'], ['house', 'Mua nhà'], ['tuition', 'Học phí Đại học'], ['bike', 'Bike'], ['car', 'Car'],
]);

describe('US-20 finance funds and budgets', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let readerCookie: string;
  let restrictedCookie: string;
  let categories: FinanceCategory[];
  let otherCategories: FinanceCategory[];
  let now: Date;
  const client = () => request(app.getHttpServer());
  const category = (code: string) =>
    categories.find(item => item.code === code || item.label === expenseLabels.get(code) || item.label === fundLabels.get(code))!.id;
  const get = (path: string, cookie = ownerCookie) => client().get(`/finance/${path}`).set('Cookie', cookie);
  const put = (path: string, data: object, cookie = ownerCookie) => client().put(`/finance/${path}`).set('Cookie', cookie).send(data);
  const patchFund = (id: string, data: object, cookie = ownerCookie) => client().patch(`/finance/funds/${id}`).set('Cookie', cookie).send(data);
  const createFund = (data: object, cookie = ownerCookie) => client().post('/finance/funds').set('Cookie', cookie).send(data);
  const removeFund = (id: string, cookie = ownerCookie) => client().delete(`/finance/funds/${id}`).set('Cookie', cookie);
  const createExpenseCategory = (data: object, cookie = ownerCookie) => client().post('/finance/expense-categories').set('Cookie', cookie).send(data);
  const patchExpenseCategory = (id: string, data: object, cookie = ownerCookie) => client().patch(`/finance/expense-categories/${id}`).set('Cookie', cookie).send(data);
  const removeExpenseCategory = (id: string, cookie = ownerCookie) => client().delete(`/finance/expense-categories/${id}`).set('Cookie', cookie);
  const transaction = (transactionDate: string, type: FinanceTransactionType, code: string, amountVnd: string) =>
    client().post('/finance/transactions').set('Cookie', ownerCookie)
      .send({ transactionDate, type, categoryId: category(code), amountVnd, clientRequestId: randomUUID() });
  async function overview(month: string) {
    const { body } = await get(`overview?month=${month}`).expect(200);
    return financeOverviewSchema.parse(body);
  }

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
    const password = 'finance-plan-test-password';
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(account => ({ ...account, passwordHash })) });
    [ownerCookie, otherCookie, readerCookie, restrictedCookie] = await Promise.all(accounts.map(async ({ email }) => {
      const response = await client().post('/auth/login').send({ email, password }).expect(200);
      const cookies: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') throw new Error('Missing session cookie');
      return cookies[0].split(';')[0];
    }));
    await get('funds').expect(200, { items: [] });
    await get('expense-categories').expect(200, { items: [] });
    await get('categories?type=EXPENSE').expect(200, { items: [] });
    await get('categories?type=FUND_DEPOSIT').expect(200, { items: [] });
    for (const label of expenseLabels.values()) await createExpenseCategory({ label }).expect(201);
    for (const label of fundLabels.values()) await createFund({ label }).expect(201);
    await createExpenseCategory({ label: 'Ăn uống' }, otherCookie).expect(201);
    categories = (await get('categories').expect(200)).body.items;
    otherCategories = (await get('categories', otherCookie).expect(200)).body.items;
  });

  beforeEach(async () => {
    now = new Date('2026-12-04T10:00:00Z');
    const accountId = { in: [owner.id, other.id] };
    await prisma.$transaction([
      prisma.financeTransaction.deleteMany({ where: { accountId } }),
      prisma.financeBalanceSnapshot.deleteMany({ where: { accountId } }),
      prisma.financeMonthlyBudget.deleteMany({ where: { accountId } }),
      prisma.financeFund.updateMany({ where: { accountId: owner.id }, data: { openingVnd: 0n, targetVnd: null, archivedAt: null } }),
      prisma.financeCategory.deleteMany({ where: { accountId: other.id, group: 'FUND' } }),
      prisma.financeTracking.deleteMany({ where: { accountId } }),
      prisma.userPreferences.deleteMany({ where: { accountId } }),
    ]);
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(({ id }) => id) } } });
    } finally {
      await app?.close();
      jest.restoreAllMocks();
    }
  });

  async function seedFrsLedger() {
    await put('tracking', tracking).expect(200, tracking);
    await transaction('2026-11-01', 'INCOME', 'income', '9572749').expect(201);
    await transaction('2026-12-01', 'EXPENSE', 'food', '4763200').expect(201);
    await transaction('2026-12-04', 'FUND_DEPOSIT', 'tuition', '2000000').expect(201);
  }

  it('TC01 reproduces the FRS November and December control totals with synthetic ledger entries', async () => {
    await seedFrsLedger();
    const nov = await overview(november);
    expect(nov.periodEnd).toBe('2026-11-30');
    expect(nov.balances).toEqual({ outsideVnd: '9572749', fundsVnd: '0', totalAssetsVnd: '9572749' });
    const dec = await overview(december);
    expect(dec.periodEnd).toBe('2026-12-31');
    expect(dec.actuals).toEqual({ incomeVnd: '0', expenseVnd: '4763200', fundDepositVnd: '2000000', fundWithdrawalVnd: '0', fundNetVnd: '2000000' });
    expect(dec.balances).toEqual({ outsideVnd: '2809549', fundsVnd: '2000000', totalAssetsVnd: '4809549' });
    expect(dec.funds.find(item => item.categoryId === category('tuition'))?.balanceVnd).toBe('2000000');
    await get('overview').expect(200).expect(({ body }) => expect(body.month).toBe(december));
  });

  it('TC02 keeps opening balances and prior-month fund changes through transfers, edits and deletion', async () => {
    await put('tracking', { ...tracking, outsideOpeningVnd: '1000000' }).expect(200);
    await patchFund(category('tuition'), { openingVnd: '500000' }).expect(200);
    await transaction('2026-11-01', 'INCOME', 'income', '1000000').expect(201);
    await transaction('2026-11-30', 'EXPENSE', 'food', '300000').expect(201);
    await transaction('2026-11-30', 'FUND_DEPOSIT', 'tuition', '200000').expect(201);
    const { body: withdrawal } = await transaction('2026-12-01', 'FUND_WITHDRAWAL', 'tuition', '50000').expect(201);
    const nov = await overview(november);
    expect(nov.balances).toEqual({ outsideVnd: '1500000', fundsVnd: '700000', totalAssetsVnd: '2200000' });
    const dec = await overview(december);
    expect(dec.balances).toEqual({ outsideVnd: '1550000', fundsVnd: '650000', totalAssetsVnd: '2200000' });
    expect(dec.actuals.fundNetVnd).toBe('-50000');
    await client().patch(`/finance/transactions/${withdrawal.id}`).set('Cookie', ownerCookie).send({ transactionDate: '2026-11-30' }).expect(200);
    expect((await overview(november)).balances).toEqual(dec.balances);
    expect((await overview(december)).actuals.fundNetVnd).toBe('0');
    await client().delete(`/finance/transactions/${withdrawal.id}`).set('Cookie', ownerCookie).expect(204);
    expect((await overview(december)).balances).toEqual(nov.balances);
  });

  it('TC03 totals all eleven allocations and keeps the November and December budget edits independent', async () => {
    await seedFrsLedger();
    const allocations = categories.filter(item => item.group !== 'INCOME').map(({ id }) => ({
      categoryId: id, plannedVnd: id === category('tuition') ? '5000000' : '2000000',
    }));
    await put(`budgets/${december}`, { plannedIncomeVnd: '25000000', allocations }).expect(200);
    await put(`budgets/${november}`, { plannedIncomeVnd: '4000000', allocations: [{ categoryId: category('food'), plannedVnd: '1000000' }] }).expect(200);
    const dec = await overview(december);
    expect(dec.budget).toMatchObject({ totalAllocatedVnd: '25000000', unallocatedVnd: '0', remainingVnd: '18236800' });
    expect(dec.budget?.allocations).toHaveLength(11);
    expect(dec.budgetItems.find(item => item.categoryId === category('tuition'))).toMatchObject({ actualVnd: '2000000', incomeRatio: 0.2 });
    await put(`budgets/${november}`, { plannedIncomeVnd: '4000000', allocations: [{ categoryId: category('bike'), plannedVnd: '500000' }] }).expect(200);
    expect((await overview(november)).budget?.allocations).toEqual([{ categoryId: category('bike'), plannedVnd: '500000' }]);
    expect((await overview(december)).budget).toEqual(dec.budget);
  });

  it('TC04 and TC05 distinguish status boundaries, unplanned months and zero salary', async () => {
    await seedFrsLedger();
    await transaction('2026-12-04', 'EXPENSE', 'household', '500').expect(201);
    const empty = await overview(december);
    expect(empty.budget).toBeNull();
    expect(empty.budgetItems.every(item => item.plannedVnd === null && item.remainingVnd === null && item.incomeRatio === null && item.status === null)).toBe(true);
    expect(empty.budgetItems.find(item => item.categoryId === category('food'))?.actualVnd).toBe('4763200');
    await put(`budgets/${december}`, {
      plannedIncomeVnd: '0', allocations: [
        { categoryId: category('food'), plannedVnd: '4763200' },
        { categoryId: category('household'), plannedVnd: '499' },
        { categoryId: category('tuition'), plannedVnd: '1999999' },
      ],
    }).expect(200);
    const { budgetItems } = await overview(december);
    const statuses = new Map(budgetItems.map(item => [item.categoryId, item.status]));
    expect(statuses.get(category('food'))).toBe('USED_UP');
    expect(statuses.get(category('household'))).toBe('OVER_BUDGET');
    expect(statuses.get(category('tuition'))).toBe('OVER_CONTRIBUTION');
    expect(statuses.get(category('health-equipment'))).toBeNull();
    expect(budgetItems.every(item => item.incomeRatio === null)).toBe(true);
  });

  it('TC06 returns the funds created by the account and updates progress for positive, zero and cleared targets', async () => {
    await seedFrsLedger();
    await get('funds').expect(200).expect(({ body }) => expect(body.items.map(({ label }: FinanceCategory) => label))
      .toEqual(['Dự phòng khẩn cấp', 'Mua nhà', 'Học phí Đại học', 'Bike', 'Car']));
    const tuition = category('tuition');
    await patchFund(tuition, { targetVnd: '60000000' }).expect(200);
    const getTuition = async () => (await overview(december)).funds.find(item => item.categoryId === tuition)!;
    expect(await getTuition()).toMatchObject({ targetRemainingVnd: '58000000', balanceVnd: '2000000' });
    expect((await getTuition()).progressRatio).toBeCloseTo(0.033333, 6);
    await patchFund(tuition, { targetVnd: '0' }).expect(200);
    expect(await getTuition()).toMatchObject({ targetRemainingVnd: '0', progressRatio: null });
    await patchFund(tuition, { targetVnd: null }).expect(200);
    expect(await getTuition()).toMatchObject({ targetVnd: null, targetRemainingVnd: null, progressRatio: null });
  });

  it('withdraws a closed fund’s current balance once and keeps historical balances and allocations', async () => {
    await put('tracking', tracking).expect(200);
    const { body: fund } = await createFund({ label: ' Chi phí chuyến đi ', openingVnd: '500000', targetVnd: '1000000' }, otherCookie)
      .expect(201).expect(({ body }) => expect(body.label).toBe('Chi phí chuyến đi'));
    const { categoryId } = fund;
    await put('tracking', tracking, otherCookie).expect(200);
    await patchFund(categoryId, { label: 'Du lịch' }, otherCookie).expect(200).expect(({ body }) => expect(body.label).toBe('Du lịch'));
    const deposit = { transactionDate: '2026-11-20', type: 'FUND_DEPOSIT', categoryId, amountVnd: '200000', clientRequestId: randomUUID() };
    const { body: contribution } = await client().post('/finance/transactions').set('Cookie', otherCookie).send(deposit).expect(201);
    const allocations = [{ categoryId, plannedVnd: '100000' }];
    await put(`budgets/${november}`, { plannedIncomeVnd: '100000', allocations }, otherCookie).expect(200);
    await removeFund(categoryId).expect(404);
    await removeFund(categoryId, readerCookie).expect(403);
    await Promise.all([removeFund(categoryId, otherCookie).expect(204), removeFund(categoryId, otherCookie).expect(204)]);
    await get('funds', otherCookie).expect(200, { items: [] });
    await get(`overview?month=${november}`, otherCookie).expect(200).expect(({ body }) => {
      expect(body.funds).toEqual([]);
      expect(body.balances).toEqual({ outsideVnd: '-200000', fundsVnd: '700000', totalAssetsVnd: '500000' });
    });
    await get(`overview?month=${december}`, otherCookie).expect(200).expect(({ body }) => {
      expect(body.balances).toEqual({ outsideVnd: '500000', fundsVnd: '0', totalAssetsVnd: '500000' });
    });
    await get(`transactions?month=${december}&categoryId=${categoryId}`, otherCookie).expect(200).expect(({ body }) => {
      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({ type: 'FUND_WITHDRAWAL', categoryId, transactionDate: '2026-12-04', amountVnd: '700000' });
    });
    await client().delete(`/finance/transactions/${contribution.id}`).set('Cookie', otherCookie).expect(409);
    await client().post('/finance/transactions').set('Cookie', otherCookie).send({ ...deposit, clientRequestId: randomUUID() }).expect(409);
    await put(`budgets/${november}`, { plannedIncomeVnd: '200000', allocations: [] }, otherCookie)
      .expect(200, { month: november, plannedIncomeVnd: '200000', allocations });
  });

  it('closes an empty fund without creating a transaction and settles a negative balance with a deposit', async () => {
    const { body: empty } = await createFund({ label: 'Quỹ trống' }, otherCookie).expect(201);
    const { body: negative } = await createFund({ label: 'Quỹ âm', openingVnd: '-100' }, otherCookie).expect(201);
    await removeFund(empty.categoryId, otherCookie).expect(204);
    await get('transactions', otherCookie).expect(200, { items: [] });
    await removeFund(negative.categoryId, otherCookie).expect(204);
    await get('transactions', otherCookie).expect(200).expect(({ body }) => {
      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({ categoryId: negative.categoryId, type: 'FUND_DEPOSIT', amountVnd: '100' });
    });
  });

  it('TC07 and TC08 reconcile by the measurement date and distinguish absent, zero and signed differences', async () => {
    await seedFrsLedger();
    const path = `reconciliations/${december}`;
    const data = { asOfDate: '2026-12-04', actualOutsideVnd: '3066189' };
    await put(path, data).expect(200, { ...data, month: december });
    now = new Date('2026-12-05T10:00:00Z');
    await transaction('2026-12-05', 'INCOME', 'income', '20000').expect(201);
    expect((await overview(november)).reconciliation).toBeNull();
    const dec = await overview(december);
    expect(dec.balances?.outsideVnd).toBe('2829549');
    expect(dec.reconciliation).toMatchObject({ ...data, calculatedOutsideVnd: '2809549', differenceVnd: '256640' });
    await put(path, { ...data, actualOutsideVnd: '0' }).expect(200);
    expect((await overview(december)).reconciliation).toMatchObject({ actualOutsideVnd: '0', differenceVnd: '-2809549' });
    await put(path, { ...data, actualOutsideVnd: '2809549' }).expect(200);
    expect((await overview(december)).reconciliation?.differenceVnd).toBe('0');
    await put(path, { actualOutsideVnd: null }).expect(200).expect(({ body }) => expect(body).toBeNull());
    expect((await overview(december)).reconciliation).toBeNull();
  });

  it('validates month, amount, category ownership and dates without changing previously saved data', async () => {
    await get('tracking').expect(200).expect(({ body }) => expect(body).toBeNull());
    await get(`budgets/${december}`).expect(200).expect(({ body }) => expect(body).toBeNull());
    await get('overview?month=2026-13').expect(400).expect(({ body }) => expect(body.field).toBe('month'));
    await get('budgets/2026-13').expect(400).expect(({ body }) => expect(body.field).toBe('month'));
    await put('tracking', { ...tracking, outsideOpeningVnd: '1.5' }).expect(400).expect(({ body }) => expect(body.field).toBe('outsideOpeningVnd'));
    await seedFrsLedger();
    await put('tracking', { startDate: '2026-11-02', outsideOpeningVnd: '1' }).expect(409);
    await get('tracking').expect(200, tracking);
    const plan = { plannedIncomeVnd: '1', allocations: [{ categoryId: category('food'), plannedVnd: '1' }] };
    await put(`budgets/${december}`, plan).expect(200);
    for (const allocations of [
      [...plan.allocations, { categoryId: category('food').toUpperCase(), plannedVnd: '1' }],
      [{ categoryId: category('income'), plannedVnd: '1' }],
      [{ categoryId: otherCategories.find(item => item.group === 'EXPENSE')!.id, plannedVnd: '1' }],
      [{ categoryId: category('food'), plannedVnd: '-1' }],
    ]) await put(`budgets/${december}`, { ...plan, allocations }).expect(400);
    await get(`budgets/${december}`).expect(200, { ...plan, month: december });
    const snapshot = { asOfDate: '2026-12-04', actualOutsideVnd: '0' };
    await put(`reconciliations/${december}`, snapshot).expect(200);
    for (const asOfDate of ['2026-11-30', '2026-12-05', '2026-12-32']) {
      await put(`reconciliations/${december}`, { ...snapshot, asOfDate }).expect(400).expect(({ body }) => expect(body.field).toBe('asOfDate'));
    }
    await put(`reconciliations/${december}`, { ...snapshot, actualOutsideVnd: '1.5' }).expect(400)
      .expect(({ body }) => expect(body.field).toBe('actualOutsideVnd'));
    await put('reconciliations/2026-10', { asOfDate: '2026-10-31', actualOutsideVnd: '0' }).expect(400);
    expect((await overview(december)).reconciliation).toMatchObject(snapshot);
    await patchFund('invalid', { openingVnd: '0' }).expect(400).expect(({ body }) => expect(body.field).toBe('categoryId'));
    await patchFund(category('food'), { openingVnd: '0' }).expect(404);
    await patchFund(category('tuition'), { targetVnd: '-1' }).expect(400);
  });

  it('enforces account isolation and existing finance permissions', async () => {
    await seedFrsLedger();
    await patchFund(category('tuition'), { targetVnd: '60000000' }).expect(200);
    await patchFund(category('tuition'), { targetVnd: '1' }, otherCookie).expect(404);
    await get('overview', otherCookie).expect(200).expect(({ body }) => expect(body).toMatchObject({ tracking: null, balances: null, actuals: { expenseVnd: '0' } }));
    await get('overview', readerCookie).expect(200);
    await put('tracking', tracking, readerCookie).expect(403);
    await put(`budgets/${december}`, { plannedIncomeVnd: '0', allocations: [] }, readerCookie).expect(403);
    await put(`reconciliations/${december}`, { actualOutsideVnd: null }, readerCookie).expect(403);
    await patchFund(category('tuition'), { targetVnd: '1' }, readerCookie).expect(403);
    await get('overview', restrictedCookie).expect(403);
    await client().get('/finance/overview').expect(401);
  });

  it('serializes tracking changes against ledger writes and concurrent budget replacements', async () => {
    const newerTracking = { startDate: '2026-11-02', outsideOpeningVnd: '0' };
    const [entry, setting] = await Promise.all([transaction('2026-11-01', 'EXPENSE', 'food', '1'), put('tracking', newerTracking)]);
    if (entry.status === 201) expect(setting.status).toBe(409);
    else expect([entry.status, setting.status]).toEqual([400, 200]);
    const plans = ['food', 'bike'].map((code, index) => ({
      plannedIncomeVnd: String(index + 1), allocations: [{ categoryId: category(code), plannedVnd: '1' }], month: december,
    }));
    await Promise.all(plans.map(({ month, ...plan }) => put(`budgets/${month}`, plan).expect(200, { ...plan, month })));
    const { body } = await get(`budgets/${december}`).expect(200);
    expect(plans).toContainEqual(body);
  });

  it('supports expense category CRUD and paginated monthly budget listing', async () => {
    const { body: created } = await createExpenseCategory({ label: '  Đi lại  ' }, otherCookie).expect(201);
    expect(created.label).toBe('Đi lại');
    await patchExpenseCategory(created.id, { label: 'Di chuyển' }, otherCookie).expect(200, { id: created.id, label: 'Di chuyển' });
    await removeExpenseCategory(created.id, otherCookie).expect(204);
    await put(`budgets/${november}`, { plannedIncomeVnd: '10000000', allocations: [{ categoryId: category('food'), plannedVnd: '3000000' }] }).expect(200);
    await put(`budgets/${december}`, { plannedIncomeVnd: '12000000', allocations: [{ categoryId: category('food'), plannedVnd: '4000000' }] }).expect(200);
    const { body: page1 } = await get('budgets?page=1&pageSize=1').expect(200);
    expect(page1.total).toBe(2);
    expect(page1.totalPages).toBe(2);
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0]).toMatchObject({ month: december, plannedIncomeVnd: '12000000', totalAllocatedVnd: '4000000', unallocatedVnd: '8000000' });
    const { body: page2 } = await get('budgets?page=2&pageSize=1').expect(200);
    expect(page2.items[0]).toMatchObject({ month: november, plannedIncomeVnd: '10000000', totalAllocatedVnd: '3000000', unallocatedVnd: '7000000' });
  });

  it('publishes the new routes and documented error responses in OpenAPI', () => {
    const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(paths['/finance/tracking'].put?.responses?.['409']).toBeDefined();
    expect(paths['/finance/expense-categories'].get?.responses?.['200']).toBeDefined();
    expect(paths['/finance/expense-categories'].post?.responses?.['201']).toBeDefined();
    expect(paths['/finance/budgets'].get?.responses?.['200']).toBeDefined();
    expect(paths['/finance/funds'].get?.responses?.['200']).toBeDefined();
    expect(paths['/finance/funds'].post?.responses?.['201']).toBeDefined();
    expect(paths['/finance/funds/{categoryId}'].patch?.responses?.['404']).toBeDefined();
    expect(paths['/finance/funds/{categoryId}'].delete?.responses?.['204']).toBeDefined();
    expect(paths['/finance/budgets/{month}'].get?.responses?.['200']).toBeDefined();
    expect(paths['/finance/budgets/{month}'].put?.responses?.['200']).toBeDefined();
    expect(paths['/finance/reconciliations/{month}'].put?.responses?.['200']).toBeDefined();
    expect(paths['/finance/overview'].get?.responses?.['200']).toBeDefined();
  });

  it('cascades finance data during account deletion while protecting categories in use', async () => {
    await seedFrsLedger();
    const categoryId = category('bike');
    const plan = { plannedIncomeVnd: '1', allocations: [{ categoryId, plannedVnd: '1' }] };
    await put(`budgets/${december}`, plan).expect(200);
    await patchFund(categoryId, { openingVnd: '1' }).expect(200);
    await put(`reconciliations/${december}`, { asOfDate: '2026-12-04', actualOutsideVnd: '0' }).expect(200);
    await expect(prisma.financeCategory.delete({ where: { id: categoryId } })).rejects.toMatchObject({ code: 'P2003' });
    await prisma.user.delete({ where: { id: owner.id } });
    expect(await prisma.financeBudgetAllocation.count({ where: { accountId: owner.id } })).toBe(0);
    expect(await prisma.financeFund.count({ where: { accountId: owner.id } })).toBe(0);
    expect(await prisma.financeBalanceSnapshot.count({ where: { accountId: owner.id } })).toBe(0);
  });
});
