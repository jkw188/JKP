import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Permission } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';

describe('US-13', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const runId = randomUUID();
  const password = 'valid-test-password';
  const writer = { email: `writer-${runId}@example.com`, displayName: 'Writer' };
  const viewer = { email: `viewer-${runId}@example.com`, displayName: 'Viewer' };
  const restricted = { email: `restricted-${runId}@example.com`, displayName: 'Restricted' };

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: [
      { ...writer, passwordHash, permissions: [Permission.AccountRead, Permission.AccountWrite] },
      { ...viewer, passwordHash, permissions: [Permission.AccountRead] },
      { ...restricted, passwordHash, permissions: [] },
    ] });
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { email: { in: [writer.email, viewer.email, restricted.email] } } });
    } finally {
      await app?.close();
    }
  });

  function server() {
    return app.getHttpServer();
  }

  function login(email: string, secret = password) {
    return request(server()).post('/auth/login').send({ email, password: secret });
  }

  function readCookie(response: request.Response): string {
    const header: unknown = response.headers['set-cookie'];
    if (!Array.isArray(header) || typeof header[0] !== 'string') throw new Error('Missing session cookie');
    return header[0].split(';')[0];
  }

  it('validates fields and does not distinguish incorrect credentials from unknown accounts', async () => {
    await login('bad-format').expect(400);
    const bad = await login(viewer.email, 'wrong').expect(401);
    const missing = await login('missing@example.com').expect(401);
    expect(bad.body.message).toBe(missing.body.message);
    expect(bad.headers['set-cookie']).toBeUndefined();
  });

  it('normalizes email, issues an HttpOnly cookie and returns the account without secrets', async () => {
    const response = await login(` ${writer.email.toUpperCase()} `).expect(200);
    expect(response.body).toEqual({
      userId: expect.any(String), email: writer.email, displayName: 'Writer',
      permissions: [Permission.AccountRead, Permission.AccountWrite],
    });
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly.*SameSite=Lax/);
    await request(server()).get('/auth/me').set('Cookie', readCookie(response)).expect(200, response.body);
    await request(server()).get('/auth/me').expect(401);
  });

  it('checks access to the protected read API and the write permission separately', async () => {
    const viewCookie = readCookie(await login(viewer.email).expect(200));
    await request(server()).get('/account').set('Cookie', viewCookie).expect(200);
    await request(server()).patch('/account').set('Cookie', viewCookie)
      .send({ displayName: 'Blocked' }).expect(403);
    const restrictedCookie = readCookie(await login(restricted.email).expect(200));
    await request(server()).get('/account').set('Cookie', restrictedCookie).expect(403);
    await request(server()).patch('/account').send({ displayName: 'Blocked' }).expect(401);
  });

  it('updates only the account bound to the session', async () => {
    const cookie = readCookie(await login(writer.email).expect(200));
    await request(server()).patch('/account').set('Cookie', cookie)
      .send({ displayName: 'New Writer', userId: 'other' }).expect(400);
    await request(server()).patch('/account').set('Cookie', cookie)
      .send({ displayName: ' New Writer ' }).expect(200)
      .expect(({ body }) => expect(body.displayName).toBe('New Writer'));
    await request(server()).get('/auth/me').set('Cookie', cookie).expect(200)
      .expect(({ body }) => expect(body.displayName).toBe('New Writer'));
    expect((await prisma.user.findUniqueOrThrow({ where: { email: viewer.email } })).displayName).toBe('Viewer');
  });

  it('revokes on logout and rejects expired sessions', async () => {
    const session = await login(viewer.email).expect(200);
    const cookie = readCookie(session);
    const logout = await request(server()).post('/auth/logout').set('Cookie', cookie).expect(204);
    expect(logout.headers['set-cookie'][0]).toMatch(/^jkp_session=;/);
    await request(server()).get('/auth/me').set('Cookie', cookie).expect(401);

    const expiredCookie = readCookie(await login(viewer.email).expect(200));
    await prisma.session.updateMany({ where: { userId: session.body.userId }, data: { expiresAt: new Date(0) } });
    await request(server()).get('/auth/me').set('Cookie', expiredCookie).expect(401);
  });

  it('uses current grants and blocks disabled accounts', async () => {
    const cookie = readCookie(await login(restricted.email).expect(200));
    await prisma.user.update({ where: { email: restricted.email }, data: { permissions: [Permission.AccountRead] } });
    await request(server()).get('/account').set('Cookie', cookie).expect(200);
    await prisma.user.update({ where: { email: restricted.email }, data: { active: false } });
    await request(server()).get('/auth/me').set('Cookie', cookie).expect(401);
  });

  it('rejects cross-origin browser writes before authenticating', async () => {
    await request(server()).post('/auth/login').set('Origin', 'https://foreign.example')
      .send({ email: writer.email, password }).expect(403);
  });
});
