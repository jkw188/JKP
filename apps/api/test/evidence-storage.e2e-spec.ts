import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { evidenceDtoSchema, evidenceFileLimit, Permission } from '@jkp/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/database/prisma.service';
import { EvidenceStorageService } from '../src/evidence-storage/evidence-storage.service';
import { configureApp } from '../src/http/configure-app';

const password = 'valid-us19-test-password';
const projectAccess = [Permission.ProjectRead, Permission.ProjectWrite];
const account = () => ({ id: randomUUID(), email: `us19-${randomUUID()}@example.com`, permissions: projectAccess });
const owner = account();
const other = account();
const accounts = [owner, other];
const url = 'https://docs.example.com/jkp/s03?language=vi&v=2#demo';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iZ1sAAAAASUVORK5CYII=', 'base64');

function samplePdf(padding = '') {
  let text = '%PDF-1.4\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>',
  ];
  const offsets = objects.map((object, index) => {
    const offset = text.length;
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset.toString().padStart(10, '0');
  });
  text += padding;
  return Buffer.from(text + `xref\n0 4\n0000000000 65535 f \n${offsets.map(offset => `${offset} 00000 n \n`).join('')}`
    + `trailer\n<< /Root 1 0 R /Size 4 >>\nstartxref\n${text.length}\n%%EOF\n`);
}

const pdf = samplePdf();

describe('US-19 Deliverable evidence', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerCookie: string;
  let otherCookie: string;
  let projectId: string;
  let deliverableId: string;

  function client() {
    return request(app.getHttpServer());
  }

  function postLink(input = {}, cookie = ownerCookie) {
    return client().post('/evidence').set('Cookie', cookie)
      .send({ deliverableId, clientRequestId: randomUUID(), kind: 'LINK', url, ...input });
  }

  function postFile(clientRequestId = randomUUID(), buffer = pdf, fileName = 'Biên bản.pdf', cookie = ownerCookie) {
    return client().post('/evidence').set('Cookie', cookie)
      .field('deliverableId', deliverableId).field('clientRequestId', clientRequestId)
      .field('kind', 'FILE').attach('file', buffer, fileName);
  }

  function list(cookie = ownerCookie, target = deliverableId) {
    return client().get('/evidence').set('Cookie', cookie).query({ deliverableId: target });
  }

  async function login(email: string) {
    const response = await client().post('/auth/login').send({ email, password }).expect(200);
    const cookie: unknown = response.headers['set-cookie'];
    if (!Array.isArray(cookie) || typeof cookie[0] !== 'string') throw new Error('Missing session cookie');
    return cookie[0].split(';')[0];
  }

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL) throw new Error('Cần TEST_DATABASE_URL của DB kiểm thử đã migrate.');
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(password);
    await prisma.user.createMany({ data: accounts.map(user => ({ ...user, displayName: 'US-19 tester', passwordHash })) });
    [ownerCookie, otherCookie] = await Promise.all(accounts.map(user => login(user.email)));
    const { body } = await client().post('/projects').set('Cookie', ownerCookie).send({ name: 'JKP' }).expect(201);
    projectId = body.id;
  });

  beforeEach(async () => {
    const { body } = await client().post(`/projects/${projectId}/deliverables`).set('Cookie', ownerCookie)
      .send({ title: 'Đầu ra Sprint 03' }).expect(201);
    deliverableId = body.id;
  });

  afterAll(async () => {
    try {
      await prisma?.user.deleteMany({ where: { id: { in: accounts.map(user => user.id) } } });
    } finally {
      await app?.close();
    }
  });

  it('TC01 stores an external URL with query and fragment, without creating any content', async () => {
    const { body } = await postLink().expect(201);
    const link = evidenceDtoSchema.parse(body);
    expect(link).toEqual({ id: expect.any(String), deliverableId, kind: 'LINK', title: 'docs.example.com', url, createdAt: expect.any(String) });
    await list().expect(200, { items: [link] });
    expect(await prisma.evidenceFile.count({ where: { storageKey: link.id } })).toBe(0);
    await client().get(`/evidence/${link.id}/content`).set('Cookie', ownerCookie).expect(400);
    const another = await prisma.deliverable.create({ data: { projectId, title: 'Đầu ra khác' } });
    await list(ownerCookie, another.id).expect(200, { items: [] });
  });

  it('TC02 lists FILE and LINK together and returns the original bytes and filename', async () => {
    const { body: link } = await postLink().expect(201);
    const { body } = await postFile().expect(201);
    const file = evidenceDtoSchema.parse(body);
    expect(file).toEqual({
      id: expect.any(String), deliverableId, kind: 'FILE', title: 'Biên bản.pdf', fileName: 'Biên bản.pdf',
      mimeType: 'application/pdf', sizeBytes: pdf.length, createdAt: expect.any(String),
    });
    const { body: evidence } = await list().expect(200);
    expect(evidence.items).toHaveLength(2);
    expect(evidence.items).toEqual(expect.arrayContaining([link, file]));
    const download = await client().get(`/evidence/${file.id}/content`).set('Cookie', ownerCookie)
      .expect(200).expect('Content-Type', 'application/pdf').expect('X-Content-Type-Options', 'nosniff');
    expect(download.headers['content-disposition']).toMatch(/^attachment;.*filename\*=UTF-8''Bi%C3%AAn%20b%E1%BA%A3n\.pdf/i);
    expect(download.body).toEqual(pdf);
    const renamed = await client().patch(`/evidence/${file.id}`).set('Cookie', ownerCookie).send({ title: 'Biên bản họp' }).expect(200);
    expect(renamed.body).toEqual({ ...file, title: 'Biên bản họp' });
  });

  it('TC03 returns field errors for invalid URLs and fields for each kind', async () => {
    for (const invalid of ['https://', 'https:///docs.example.com', 'ftp://docs.example.com', 'https://@docs.example.com', 'https://u:p@docs.example.com']) {
      const { body } = await postLink({ url: invalid }).expect(400);
      expect(body.field).toBe('url');
    }
    await postLink({ kind: 'FILE' }).expect(400);
    await postLink({ fileName: 'a.pdf' }).expect(400);
    const missing = await client().post('/evidence').set('Cookie', ownerCookie).field('deliverableId', deliverableId)
      .field('clientRequestId', randomUUID()).field('kind', 'FILE').expect(400);
    expect(missing.body.field).toBe('file');
    await client().get('/evidence').set('Cookie', ownerCookie).expect(400);
    await list().expect(200, { items: [] });
  });

  it('TC04 returns 413 for oversized files and rolls back a failed storage write before retry', async () => {
    await postFile(randomUUID(), Buffer.alloc(evidenceFileLimit + 1), 'large.png').expect(413);
    await postFile(randomUUID(), Buffer.alloc(13 * 1024 * 1024), 'large.png').expect(413);
    await list().expect(200, { items: [] });
    const legacy = (await postLink().expect(201)).body;
    const key = randomUUID();
    const create = jest.spyOn(prisma.evidence, 'create');
    create.mockImplementationOnce(({ data }) => prisma.evidence.create({
      data: { ...data, file: { create: { content: Buffer.alloc(0) } } },
    }));
    try {
      await postFile(key).expect(503);
      await list().expect(200, { items: [legacy] });
      expect(await prisma.evidence.count({ where: { deliverableId, clientRequestId: key } })).toBe(0);
      const successful = await postFile(key).expect(201);
      expect(await prisma.evidenceFile.count({ where: { storageKey: successful.body.id } })).toBe(1);
    } finally {
      create.mockRestore();
    }
  });

  it('TC05 replays identical uploads concurrently and rejects different data with the same key', async () => {
    const fileKey = randomUUID();
    const [first, second] = await Promise.all([postFile(fileKey), postFile(fileKey)]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body).toEqual(second.body);
    await postFile(fileKey).expect(200, first.body);
    await postFile(fileKey, png, 'ảnh.png').expect(409);
    await postFile(fileKey, Buffer.concat([pdf, Buffer.from(' ')]), 'Biên bản.pdf').expect(409);
    expect(await prisma.evidenceFile.count({ where: { evidence: { deliverableId } } })).toBe(1);
    const linkKey = randomUUID();
    const link = await postLink({ clientRequestId: linkKey }).expect(201);
    await postLink({ clientRequestId: linkKey }).expect(200, link.body);
    await postLink({ clientRequestId: linkKey, title: 'Đổi nhãn' }).expect(409);
    await postLink({ clientRequestId: fileKey }).expect(409);
    const { body } = await list().expect(200);
    expect(body.items).toHaveLength(2);
  });

  it('TC06 checks the parent and session permissions for list, download and every mutation', async () => {
    const { body: file } = await postFile().expect(201);
    const path = `/evidence/${file.id}`;
    await list(otherCookie).expect(404);
    await postLink({}, otherCookie).expect(404);
    await postFile(randomUUID(), pdf, 'test.pdf', otherCookie).expect(404);
    await client().get(`${path}/content`).set('Cookie', otherCookie).expect(404);
    await client().patch(path).set('Cookie', otherCookie).send({ title: 'Outside' }).expect(404);
    await client().delete(path).set('Cookie', otherCookie).expect(404);
    await client().get(`${path}/content`).expect(401);
    await client().delete(path).expect(401);
    try {
      await prisma.user.update({ where: { id: owner.id }, data: { permissions: [Permission.ProjectRead] } });
      await list().expect(200, { items: [file] });
      await client().get(`${path}/content`).set('Cookie', ownerCookie).expect(200);
      await postLink().expect(403);
      await client().patch(path).set('Cookie', ownerCookie).send({ title: 'Read only' }).expect(403);
      await client().delete(path).set('Cookie', ownerCookie).expect(403);
      await prisma.user.update({ where: { id: owner.id }, data: { permissions: [Permission.ProjectWrite] } });
      await list().expect(403);
      await postLink().expect(403);
    } finally {
      await prisma.user.update({ where: { id: owner.id }, data: { permissions: projectAccess } });
    }
  });

  it('TC07 updates LINK fields and removes the link from JKP', async () => {
    const original = (await postLink().expect(201)).body;
    const path = `/evidence/${original.id}`;
    const changes = { title: 'Sprint 03', url: 'http://example.net/updated?q=2#topic' };
    await client().patch(path).set('Cookie', ownerCookie).send(changes).expect(200, { ...original, ...changes });
    await client().patch(path).set('Cookie', ownerCookie).send({ kind: 'FILE' }).expect(400);
    await client().patch(path).set('Cookie', ownerCookie).send({ deliverableId: randomUUID() }).expect(400);
    await list().expect(200, { items: [{ ...original, ...changes }] });
    await client().delete(path).set('Cookie', ownerCookie).expect(204);
    await list().expect(200, { items: [] });
    expect(await prisma.evidenceFile.count({ where: { storageKey: original.id } })).toBe(0);
  });

  it('TC08 hides a removed FILE when immediate cleanup fails and retries the durable work', async () => {
    const key = randomUUID();
    const { body: file } = await postFile(key).expect(201);
    const path = `/evidence/${file.id}`;
    await client().patch(path).set('Cookie', ownerCookie).send({ url }).expect(400);
    const cleanup = jest.spyOn(prisma.evidenceFile, 'deleteMany').mockRejectedValueOnce(new Error('Storage temporarily unavailable'));
    try {
      await client().delete(path).set('Cookie', ownerCookie).expect(204);
      await list().expect(200, { items: [] });
      await client().get(`${path}/content`).set('Cookie', ownerCookie).expect(404);
      await postFile(key).expect(404);
      expect(await prisma.evidenceFile.count({ where: { storageKey: file.id } })).toBe(1);
      await app.get(EvidenceStorageService).onApplicationBootstrap();
      expect(await prisma.evidenceFile.count({ where: { storageKey: file.id } })).toBe(0);
    } finally {
      cleanup.mockRestore();
    }
  });

  it('TC09 rejects spoofed file contents and accepts supported files at the size boundary', async () => {
    await postFile(randomUUID(), png, 'fake.pdf').expect(415);
    await postFile(randomUUID(), Buffer.from('%PDF-1.4\nnot a document'), 'truncated.pdf').expect(415);
    await list().expect(200, { items: [] });
    const image = await postFile(randomUUID(), png, 'pixel.PNG').expect(201);
    expect(image.body.mimeType).toBe('image/png');
    const expanded = samplePdf(' '.repeat(evidenceFileLimit - pdf.length));
    const boundary = samplePdf(' '.repeat(evidenceFileLimit - pdf.length - (expanded.length - evidenceFileLimit)));
    const maximum = await postFile(randomUUID(), boundary, 'maximum.pdf').expect(201);
    expect(maximum.body.sizeBytes).toBe(evidenceFileLimit);
  }, 15_000);

  it('documents JSON and multipart bodies plus binary downloads in OpenAPI', () => {
    const config = new DocumentBuilder().addCookieAuth('jkp_session', { type: 'apiKey' }, 'session').build();
    const { paths } = SwaggerModule.createDocument(app, config);
    expect(paths['/evidence']?.post?.requestBody).toMatchObject({ content: {
      'application/json': { schema: { required: ['deliverableId', 'clientRequestId', 'kind', 'url'] } },
      'multipart/form-data': { schema: { properties: { file: { type: 'string', format: 'binary' } } } },
    } });
    expect(paths['/evidence/{id}/content']?.get?.responses[200]).toMatchObject({ content: {
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
    } });
  });
});
