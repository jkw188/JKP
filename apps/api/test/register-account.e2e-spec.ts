import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Permission } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword, verifyPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

describe('US-24', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerProjectId: string;
  const runId = randomUUID();
  const password = '  test-password-2026!  ';
  const emails = {
    owner: `owner-${runId}@example.test`,
    new: `new-${runId}@example.test`,
    invalid: `invalid-${runId}@example.test`,
    race: `race-${runId}@example.test`,
    retry: `retry-${runId}@example.test`,
  };
  const grants = Object.values(Permission).sort();

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const owner = await prisma.user.create({
      data: {
        email: emails.owner, displayName: 'Existing user', passwordHash: await hashPassword(password),
        permissions: [Permission.ProjectRead, Permission.ProjectWrite],
      },
    });
    const project = await prisma.project.create({ data: { accountId: owner.id, name: 'Private project' } });
    ownerProjectId = project.id;
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  function register(email: string, overrides: Record<string, unknown> = {}) {
    return client().post('/auth/register').send({ email, password, confirmPassword: password, ...overrides });
  }

  it('TC01, TC02 và TC08 tạo tài khoản với đủ quyền, trả dữ liệu công khai và đăng nhập theo US-13', async () => {
    const result = await register(` ${emails.new.toUpperCase()} `).expect(201);
    expect(result.headers['set-cookie']).toBeUndefined();
    const account = await prisma.user.findUniqueOrThrow({ where: { email: emails.new } });
    expect(result.body).toEqual({ account: { id: account.id, email: emails.new } });
    expect(account.active).toBe(true);
    expect(account.passwordHash).not.toBe(password);
    expect(await verifyPassword(password, account.passwordHash)).toBe(true);
    expect(await prisma.session.count({ where: { userId: account.id } })).toBe(0);
    expect([...account.permissions].sort()).toEqual(grants);
    await client().get('/auth/session').expect(401);

    const browser = request.agent(app.getHttpServer());
    const login = await browser.post('/auth/login').send({ email: emails.new, password }).expect(200);
    const session = await browser.get('/auth/session').expect(200, login.body);
    expect(session.body.userId).toBe(account.id);
    expect([...session.body.permissions].sort()).toEqual(grants);
    await browser.get('/auth/me').expect(200, session.body);

    // TC07 exercises an administrative route and preserves project ownership checks.
    const policies = await browser.get('/admin/feature-policies').expect(200);
    const policy = policies.body.items.find(({ featureCode }: { featureCode: string }) => featureCode === 'ACTION_LOG');
    expect(policy).toBeDefined();
    await browser.put('/admin/feature-policies/ACTION_LOG')
      .send({ state: policy.state, revision: policy.revision }).expect(200, policy);
    await browser.get(`/projects/${ownerProjectId}`).expect(404);
    await browser.patch(`/projects/${ownerProjectId}`).send({ name: 'Other name' }).expect(404);
    expect((await prisma.project.findUniqueOrThrow({ where: { id: ownerProjectId } })).name).toBe('Private project');
  });

  it('TC03 từ chối email chuẩn hóa trùng và giữ dữ liệu cùng quyền của tài khoản cũ', async () => {
    const where = { email: emails.owner };
    const before = await prisma.user.findUniqueOrThrow({ where });
    await register(` ${emails.owner.toUpperCase()} `).expect(409)
      .expect(({ body }) => expect(body.field).toBe('email'));
    expect(await prisma.user.findUniqueOrThrow({ where })).toEqual(before);
  });

  it('TC04 và TC08 trả 400 cho dữ liệu sai, thiếu trường hoặc có trường ngoài DTO', async () => {
    const invalid = [
      { email: 'bad-email', overrides: {}, fields: ['email'] },
      { email: emails.invalid, overrides: { password: '' }, fields: ['password'] },
      { email: emails.invalid, overrides: { password: 'short' }, fields: ['password'] },
      { email: emails.invalid, overrides: { confirmPassword: password.trim() }, fields: ['confirmPassword'] },
      { email: emails.invalid, overrides: { role: 'admin', permissions: grants }, fields: [] },
    ];
    for (const { email, overrides, fields } of invalid) {
      const result = await register(email, overrides).expect(400);
      expect(result.body.issues.map(({ field }: { field: string }) => field)).toEqual(fields);
      expect(JSON.stringify(result.body)).not.toContain(password);
    }
    const missing = await client().post('/auth/register').send({}).expect(400);
    expect(missing.body.issues).toEqual([
      { field: 'email', message: expect.any(String) },
      { field: 'password', message: expect.any(String) },
      { field: 'confirmPassword', message: expect.any(String) },
    ]);
    expect(await prisma.user.count({ where: { email: { in: ['bad-email', emails.invalid] } } })).toBe(0);
  });

  it('TC05 chỉ tạo một tài khoản khi đăng ký đồng thời cùng email chuẩn hóa', async () => {
    const results = await Promise.all([register(emails.race), register(` ${emails.race.toUpperCase()} `)]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email: emails.race } })).toBe(1);
  });

  it('TC06 rollback tài khoản khi PostgreSQL từ chối lưu quyền và cho đăng ký lại', async () => {
    const name = `us24_fail_grant_${runId.replaceAll('-', '')}`;
    const log = jest.spyOn(Logger.prototype, 'error');
    try {
      await prisma.$executeRawUnsafe(`
        CREATE FUNCTION "${name}"() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'Test permission storage failure';
        END;
        $$
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER "${name}" AFTER INSERT ON "User" FOR EACH ROW
        WHEN (NEW.email = '${emails.retry}' AND cardinality(NEW.permissions) > 0)
        EXECUTE FUNCTION "${name}"()
      `);
      const result = await register(emails.retry).expect(500);
      expect(result.body.message).toBe('Không thể tạo tài khoản. Vui lòng thử lại.');
      expect(log.mock.calls).toEqual([['Không thể tạo tài khoản và lưu quyền đăng ký.']]);
      expect(await prisma.user.findUnique({ where: { email: emails.retry } })).toBeNull();
    } finally {
      log.mockRestore();
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${name}" ON "User"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${name}"()`);
    }
    await register(emails.retry).expect(201);
    const account = await prisma.user.findUniqueOrThrow({ where: { email: emails.retry } });
    expect([...account.permissions].sort()).toEqual(grants);
  });

  it('mô tả hợp đồng đăng ký và đọc phiên trong OpenAPI', () => {
    const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(paths['/auth/register'].post?.requestBody).toMatchObject({
      content: { 'application/json': { schema: {
        additionalProperties: false, required: ['email', 'password', 'confirmPassword'],
      } } },
    });
    expect(paths['/auth/register'].post?.responses).toMatchObject({
      201: expect.any(Object), 400: expect.any(Object), 409: expect.any(Object), 500: expect.any(Object),
    });
    expect(paths['/auth/session'].get?.responses).toMatchObject({ 200: expect.any(Object), 401: expect.any(Object) });
  });
});
