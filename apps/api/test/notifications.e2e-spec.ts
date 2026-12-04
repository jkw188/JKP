import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { notificationListSchema, notificationPageSize, notificationReadSchema, Permission } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { configureApp } from '../src/http/configure-app';
import { OverdueNotificationWorker } from '../src/notifications/overdue-notification.worker';

const path = '/notifications';
const taskPath = '/task-assignments';
const password = 'us21-local-test-password';
const scanTime = new Date('2026-12-03T18:00:00.000Z');
const overdue = '2026-12-03';

function account(role: string, permissions: string[]) {
  return { id: randomUUID(), email: `us21-${role}-${randomUUID()}@example.com`, displayName: 'US-21 tester', permissions };
}

const owner = account('owner', [Permission.TaskAssignmentRead, Permission.TaskAssignmentWrite]);
const other = account('other', [Permission.TaskAssignmentRead]);
const restricted = account('restricted', []);
const accounts = [owner, other, restricted];
const accountIds = accounts.map(user => user.id);

describe('US-21', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let worker: OverdueNotificationWorker;
  let ownerCookie: string;
  let otherCookie: string;
  let restrictedCookie: string;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    worker = app.get(OverdueNotificationWorker);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(user => ({ ...user, passwordHash })) });
    await prisma.userPreferences.create({ data: { accountId: other.id, timeZone: 'America/Los_Angeles' } });
    [ownerCookie, otherCookie, restrictedCookie] = await Promise.all(accounts.map(async user => {
      const response = await client().post('/auth/login').send({ email: user.email, password }).expect(200);
      const cookie: unknown = response.headers['set-cookie'];
      if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
      return cookie[0].split(';')[0];
    }));
  });

  beforeEach(async () => {
    await prisma?.notification.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma?.taskAssignment.deleteMany({ where: { accountId: { in: accountIds } } });
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accountIds } } });
    } finally {
      await app?.close();
    }
  });

  function client() {
    return request(app.getHttpServer());
  }

  function task(title: string, dueDate?: string, accountId = owner.id, completedAt?: Date) {
    return prisma.taskAssignment.create({ data: {
      accountId, title, priorityGroup: 'IMPORTANT_URGENT', dueDate: dueDate ? new Date(dueDate) : null, completedAt,
    } });
  }

  async function list(cookie = ownerCookie, query = {}) {
    const response = await client().get(path).set('Cookie', cookie).query(query).expect(200);
    return notificationListSchema.parse(response.body);
  }

  it('TC01 only notifies for open overdue tasks', async () => {
    const late = await task('Task A', overdue);
    await task('Task B', '2026-12-04');
    await task('Task C');
    await task('Task D', overdue, owner.id, scanTime);

    await worker.scan(scanTime);

    const inbox = await list();
    expect(inbox.unreadCount).toBe(1);
    expect(inbox.items).toMatchObject([{
      taskId: late.id, taskTitle: 'Task A', dueDate: overdue, eventType: 'TASK_OVERDUE', readAt: null,
    }]);
    expect(await list(otherCookie)).toEqual({ items: [], unreadCount: 0, nextCursor: null });
  });

  it('TC02 applies the effective local day of each owner at the same UTC instant', async () => {
    await task('Đến hạn với tài khoản B', overdue, other.id);
    await task('Quá hạn với tài khoản A', overdue);

    await worker.scan(scanTime);
    expect((await list()).items).toHaveLength(1);
    expect((await list(otherCookie)).items).toHaveLength(0);

    await worker.scan(new Date('2026-12-04T08:00:00.000Z'));
    expect((await list(otherCookie)).items).toHaveLength(1);
  });

  it('TC03 deduplicates sequential and concurrent scans', async () => {
    await task('Đã quét', overdue);
    await worker.scan(scanTime);
    await worker.scan(scanTime);
    await task('Quét đồng thời', overdue);
    await Promise.all([worker.scan(scanTime), worker.scan(scanTime)]);

    const inbox = await list();
    expect(inbox.unreadCount).toBe(2);
    expect(inbox.items.map(item => item.taskTitle).sort()).toEqual(['Quét đồng thời', 'Đã quét']);
  });

  it('TC04 retries missing notifications after a write failure', async () => {
    await task('Thử lại', overdue);
    const write = jest.spyOn(prisma, '$executeRaw').mockRejectedValueOnce(new Error('Test write failure'));
    try {
      await expect(worker.scan(scanTime)).rejects.toThrow('Test write failure');
      expect((await list()).unreadCount).toBe(0);
      await worker.scan(scanTime);
      expect((await list()).unreadCount).toBe(1);
    } finally {
      write.mockRestore();
    }
  });

  it('TC05 keeps the original due date and title when a new due date becomes overdue', async () => {
    const source = await task('Tên ban đầu', overdue);
    await worker.scan(scanTime);
    await client().patch(`${taskPath}/${source.id}`).set('Cookie', ownerCookie)
      .send({ dueDate: '2026-12-04', title: 'Tên sau khi sửa' }).expect(200);
    await worker.scan(scanTime);
    expect((await list()).unreadCount).toBe(1);

    const nextDay = new Date('2026-12-04T18:00:00.000Z');
    await worker.scan(nextDay);
    await worker.scan(nextDay);
    const inbox = await list();
    expect(inbox.unreadCount).toBe(2);
    expect(inbox.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ taskId: source.id, dueDate: overdue, taskTitle: 'Tên ban đầu' }),
      expect.objectContaining({ taskId: source.id, dueDate: '2026-12-04', taskTitle: 'Tên sau khi sửa' }),
    ]));
  });

  it('TC06 preserves the first read timestamp, updates the counter and resolves the open task', async () => {
    const source = await task('Task từ thông báo', overdue);
    await worker.scan(scanTime);
    const [notice] = (await list(ownerCookie, { unreadOnly: true })).items;
    const markRead = () => client().put(`${path}/${notice.id}/read`).set('Cookie', ownerCookie).expect(200);
    const results = await Promise.all([markRead(), markRead()]);
    const read = notificationReadSchema.parse(results[0].body);
    expect(read.item.readAt).not.toBeNull();
    expect(read.unreadCount).toBe(0);
    expect(results[1].body).toEqual(read);
    expect((await markRead()).body).toEqual(read);
    expect((await list(ownerCookie, { unreadOnly: true })).items).toHaveLength(0);
    expect((await list()).items).toEqual([read.item]);

    const sourcePath = `${taskPath}/${read.item.taskId}`;
    await client().get(sourcePath).set('Cookie', ownerCookie).expect(200)
      .expect(({ body }) => expect(body.id).toBe(source.id));
    await client().put(`${sourcePath}/completion`).set('Cookie', ownerCookie).expect(200);
    await client().get(sourcePath).set('Cookie', ownerCookie).expect(404);
    expect((await list()).items).toEqual([read.item]);
  });

  it('TC07 enforces the session, permissions and account scope', async () => {
    const source = await task('Chỉ A được xem', overdue);
    await task('Chỉ B được xem', '2026-12-02', other.id);
    await worker.scan(scanTime);
    const [notice] = (await list()).items;
    const otherInbox = await list(otherCookie);
    expect(otherInbox.items.map(item => item.taskTitle)).toEqual(['Chỉ B được xem']);
    const readPath = `${path}/${notice.id}/read`;
    await client().get(path).expect(401);
    await client().put(readPath).expect(401);
    await client().get(path).set('Cookie', restrictedCookie).expect(403);
    await client().put(readPath).set('Cookie', restrictedCookie).expect(403);
    await client().put(readPath).set('Cookie', otherCookie).expect(404);
    await client().put(`${path}/${randomUUID()}/read`).set('Cookie', ownerCookie).expect(404);
    await client().get(`${taskPath}/${source.id}`).set('Cookie', otherCookie).expect(404);
    expect((await list()).unreadCount).toBe(1);

    await client().put(`${path}/${otherInbox.items[0].id}/read`).set('Cookie', otherCookie).expect(200);
    expect((await list(otherCookie)).unreadCount).toBe(0);
  });

  it.each(['dueDate', 'completedAt'] as const)('rechecks %s after a concurrent update to the task', async field => {
    const source = await task('Thay đổi trong lúc quét', overdue);
    let scan: Promise<number> | undefined;
    try {
      await prisma.$transaction(async tx => {
        await tx.taskAssignment.update({ where: { id: source.id }, data: { [field]: new Date('2026-12-02') } });
        scan = worker.scan(scanTime);
        const deadline = Date.now() + 2_000;
        while (Date.now() < deadline) {
          const [active] = await tx.$queryRaw<{ waiting: boolean }[]>`
            SELECT EXISTS (SELECT FROM pg_stat_activity
              WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))
                AND query LIKE '%candidates AS MATERIALIZED%') AS waiting
          `;
          if (active.waiting) return;
          await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
          await delay(20);
        }
        throw new Error('Notification scan did not wait for the task lock.');
      });
    } finally {
      await scan;
    }
    expect((await list()).items).toHaveLength(0);
    if (field === 'dueDate') {
      await worker.scan(scanTime);
      expect((await list()).items).toMatchObject([{ taskId: source.id, dueDate: '2026-12-02' }]);
    }
  });

  it('paginates timestamp ties, counts unread across all pages and validates filters', async () => {
    const count = notificationPageSize + 2;
    const createdAt = new Date('2026-12-04T00:00:00Z');
    const rows = await prisma.notification.createManyAndReturn({ data: Array.from({ length: count }, (_, index) => ({
      accountId: owner.id, eventType: 'TASK_OVERDUE', taskId: randomUUID(), taskTitle: 'Task đã thông báo',
      dueDate: new Date(overdue), createdAt, readAt: index === 0 ? createdAt : null,
    })) });
    const first = await list(ownerCookie, { unreadOnly: false });
    expect(first.items).toHaveLength(notificationPageSize);
    expect(first.unreadCount).toBe(count - 1);
    const second = await list(ownerCookie, { cursor: first.nextCursor });
    expect(second.nextCursor).toBeNull();
    expect(second.unreadCount).toBe(count - 1);
    expect([...first.items, ...second.items].map(item => item.id)).toEqual(rows.map(row => row.id).sort().reverse());
    const unread = await list(ownerCookie, { unreadOnly: true });
    expect(unread.items.every(item => item.readAt === null)).toBe(true);
    for (const query of [{ unreadOnly: '1' }, { unreadOnly: ['true', 'false'] }, { cursor: 'invalid' }, { accountId: other.id }]) {
      await client().get(path).set('Cookie', ownerCookie).query(query).expect(400);
    }
  });

  it('documents the notifications and open-task endpoints in OpenAPI', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('US-21').build());
    expect(doc.paths[path]?.get?.responses).toHaveProperty('200');
    expect(doc.paths[`${path}/{id}/read`]?.put?.responses).toHaveProperty('404');
    expect(doc.paths[`${taskPath}/{id}`]?.get?.responses).toHaveProperty('200');
  });

  it('runs when started and retries a failed scan at the next hourly tick', async () => {
    jest.useFakeTimers();
    const scan = jest.spyOn(worker, 'scan').mockRejectedValueOnce(new Error('Test write failure')).mockResolvedValue(1);
    try {
      worker.start();
      await jest.advanceTimersByTimeAsync(3_599_999);
      expect(scan).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      expect(scan).toHaveBeenCalledTimes(2);
    } finally {
      await worker.onModuleDestroy();
      jest.useRealTimers();
      scan.mockRestore();
    }
  });
});
