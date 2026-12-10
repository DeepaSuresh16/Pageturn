import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { configuration } from '../src/config/env.js';
import { Book, Favourite, ReadingProgress, User, connect } from '../src/models/index.js';

const origin = 'http://localhost:5173';
const tokenSecret = randomBytes(48).toString('hex');
const root = process.env.TEST_MONGODB_URI;
const provider = process.env.TEST_STORAGE_PROVIDER || 'local';
const mediaRecords = () => mongoose.connection.db.collection('pageturn_media.files');
const storedKeys = async () => provider === 'gridfs'
  ? (await mediaRecords().find({}, { projection: { _id: 1 } }).toArray()).map(file => file._id)
  : readdir(temp);
const pass = 'Reader test fixture password';
let app, temp, admin, reader, second, categoryId, pdf, cover, readerId;
const change = request => request.set('Origin', origin).set('X-PageTurn', '1');
const login = (agent, email, password = pass) => change(agent.post('/api/auth/login')).send({ email, password });
const setUp = (agent, email, extra = {}) => change(agent.post('/api/auth/register'))
  .send({ name: 'Test Reader', email, password: pass, confirmPassword: pass, ...extra });
const configFor = (uri, expiry = 900) => configuration({
  NODE_ENV: 'test', STORAGE_PROVIDER: provider, MONGODB_URI: uri, JWT_ACCESS_SECRET: tokenSecret,
  CLIENT_ORIGIN: origin, UPLOAD_DIRECTORY: temp, MAX_PDF_SIZE: 20_000, MAX_IMAGE_SIZE: 2048,
  ACCESS_TOKEN_EXPIRY: expiry,
});
const testUri = root ? new URL(root) : null;
if (testUri && !/^\/pageturn_test(?:_|$)/.test(testUri.pathname)) {
  throw new Error('TEST_MONGODB_URI must name a pageturn_test database.');
}
if (testUri) testUri.pathname += '_' + randomBytes(5).toString('hex');

async function makePdf(pages = 4) {
  const document = await PDFDocument.create();
  for (let index = 0; index < pages; index++) document.addPage().drawText('Test page ' + (index + 1));
  return Buffer.from(await document.save());
}

function upload(agent, fields = {}, pdfFile = pdf, coverFile = cover) {
  return Object.entries({
    title: 'A Book About Tests', author: 'Fixture Author', description: 'An original test fixture.',
    categoryId, isbn: '9780000000001', language: 'English', publicationYear: '2026',
    status: 'published', featured: 'true', allowDownload: 'true', ...fields,
  }).reduce((req, [key, value]) => req.field(key, value), change(agent.post('/api/books')))
    .attach('pdf', pdfFile, { filename: 'book.pdf', contentType: 'application/pdf' })
    .attach('cover', coverFile, { filename: 'cover.png', contentType: 'image/png' });
}

it('rejects missing secrets and checks the health and CSRF contracts without a database', async () => {
  expect(() => configuration({})).toThrow(/JWT_ACCESS_SECRET/);
  const local = request(createApp({ ...configFor('mongodb://127.0.0.1/pageturn_test'), STORAGE_PROVIDER: 'local' }));
  const status = await local.get('/api/health');
  expect([200, 503]).toContain(status.status);
  const invalid = await local.post('/api/auth/register').send({});
  expect(invalid.status).toBe(403);
  expect(invalid.body.code).toBe('CSRF');
});

describe.skipIf(!root)('MongoDB integration', () => {
  beforeAll(async () => {
    temp = await mkdtemp(path.join(tmpdir(), 'pageturn-upload-tests-'));
    await connect(testUri.toString());
    app = createApp(configFor(testUri.toString()));
    admin = request.agent(app);
    reader = request.agent(app);
    second = request.agent(app);
    await User.create({ name: 'Fixture Admin', email: 'admin@example.test', role: 'admin', passwordHash: await bcrypt.hash(pass, 12) });
    expect((await login(admin, 'admin@example.test')).status).toBe(200);
    const result = await change(admin.post('/api/categories')).send({ name: 'Testing', description: 'Fixtures' });
    expect(result.status).toBe(201);
    categoryId = result.body.data._id;
    pdf = await makePdf();
    cover = await sharp({ create: { width: 14, height: 20, channels: 3, background: '#6d28d9' } }).png().toBuffer();
  }, 30_000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === testUri.pathname.slice(1)) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
    if (temp) await rm(temp, { recursive: true, force: true });
  });

  it('validates registration, normalizes email and refuses supplied admin role', async () => {
    expect((await setUp(reader, 'bad-mail')).status).toBe(422);
    expect((await setUp(reader, 'reader@example.test', { password: 'weak', confirmPassword: 'weak' })).status).toBe(422);
    expect((await setUp(reader, 'reader@example.test', { confirmPassword: 'does not match' })).status).toBe(422);
    const registered = await setUp(reader, ' Reader@Example.Test ', { role: 'admin', isActive: false });
    expect(registered.status).toBe(201);
    expect(registered.body.data).toMatchObject({ email: 'reader@example.test', role: 'user', isActive: true });
    expect(registered.body.data.passwordHash).toBeUndefined();
    readerId = registered.body.data._id;
    expect((await setUp(reader, 'READER@example.test')).status).toBe(409);
    expect((await setUp(second, 'second@example.test')).status).toBe(201);
  });

  it('signs in, rotates refresh cookies and revokes expired-access sessions at logout', async () => {
    expect((await login(reader, 'reader@example.test', 'incorrect')).status).toBe(401);
    expect((await login(reader, 'reader@example.test')).status).toBe(200);
    expect((await login(second, 'second@example.test')).status).toBe(200);
    const short = request.agent(createApp(configFor(testUri.toString(), 1)));
    const signedIn = await login(short, 'reader@example.test');
    const cookies = signedIn.headers['set-cookie'];
    expect(cookies.every(cookie => cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'))).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 1200));
    expect((await short.get('/api/auth/me')).status).toBe(401);
    const refreshed = await change(short.post('/api/auth/refresh'));
    expect(refreshed.status).toBe(200);
    const previous = cookies[1].split(';')[0];
    expect((await change(request(app).post('/api/auth/refresh')).set('Cookie', previous)).status).toBe(401);
    expect((await change(short.post('/api/auth/logout'))).status).toBe(200);
    const current = refreshed.headers['set-cookie'].map(cookie => cookie.split(';')[0]);
    expect((await request(app).get('/api/auth/me').set('Cookie', current)).status).toBe(401);
    expect((await change(request(app).post('/api/auth/refresh')).set('Cookie', current)).status).toBe(401);
  });

  it('enforces permission, last-admin protection and deactivation across existing sessions', async () => {
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
    expect((await reader.get('/api/admin/users')).status).toBe(403);
    expect((await change(reader.patch('/api/admin/users/' + readerId + '/role')).send({ role: 'admin' })).status).toBe(403);
    const owner = (await admin.get('/api/auth/me')).body.data;
    expect((await change(admin.patch('/api/admin/users/' + owner._id + '/role')).send({ role: 'user' })).body.code).toBe('LAST_ADMIN');
    expect((await change(admin.patch('/api/admin/users/' + owner._id + '/status')).send({ isActive: false })).body.code).toBe('SELF_DEACTIVATION');
    expect((await change(admin.patch('/api/admin/users/' + readerId + '/status')).send({ isActive: false })).status).toBe(200);
    expect((await reader.get('/api/auth/me')).status).toBe(401);
    expect((await change(reader.post('/api/auth/refresh'))).status).toBe(401);
    expect((await login(reader, 'reader@example.test')).status).toBe(401);
    expect((await change(admin.patch('/api/admin/users/' + readerId + '/status')).send({ isActive: true })).status).toBe(200);
    expect((await change(reader.post('/api/auth/refresh'))).status).toBe(401);
    expect((await login(reader, 'reader@example.test')).status).toBe(200);
  });

  it('rejects invalid uploads and rolls back staged files after a database validation failure', async () => {
    expect((await upload(reader)).status).toBe(403);
    expect((await change(admin.post('/api/books')).attach('pdf', pdf, { filename: 'book.zip', contentType: 'application/pdf' })).status).toBe(415);
    expect((await upload(admin, {}, Buffer.from('not a PDF'))).status).toBe(415);
    expect((await upload(admin, {}, Buffer.from('%PDF-1.7\ncorrupt\n%%EOF'))).status).toBe(422);
    expect((await upload(admin, {}, Buffer.alloc(21_000))).status).toBe(413);
    expect((await upload(admin, {}, pdf, Buffer.alloc(2049))).status).toBe(413);
    expect((await upload(admin, {}, pdf, Buffer.from('not a cover'))).status).toBe(415);
    expect((await upload(admin, { categoryId: '0123456789abcdef01234567' })).status).toBe(404);
    expect(await storedKeys()).toEqual([]);
  });

  it('covers catalogue, private reading, media ranges, replacements, and deletion end to end', async () => {
    const result = await upload(admin);
    expect(result.status).toBe(201);
    const book = result.body.data;
    const url = '/api/books/' + book._id;
    expect(book.totalPages).toBe(4);
    expect(book.pdfFile).toBeUndefined();
    const secondBook = await upload(admin, { title: 'Zoology Book', status: 'draft' });
    expect(secondBook.status).toBe(201);
    expect((await reader.get('/api/books/' + secondBook.body.data._id)).status).toBe(404);
    expect((await change(admin.put('/api/books/' + secondBook.body.data._id)).send({ status: 'published' })).body.data.allowDownload).toBe(true);

    const listing = await reader.get('/api/books').query({ q: 'fixture', category: categoryId, sort: 'title', pageSize: 1, page: 2 });
    expect(listing.body.data).toMatchObject({ page: 2, totalRecords: 2, totalPages: 2 });
    expect(listing.body.data.results[0].title).toBe('Zoology Book');
    expect((await reader.get('/api/books').query({ q: book.isbn })).body.data.totalRecords).toBe(2);
    expect((await reader.get('/api/books').query({ q: '.*' })).body.data.totalRecords).toBe(0);
    expect((await change(admin.delete('/api/categories/' + categoryId))).status).toBe(409);

    expect((await request(app).get(url + '/read')).status).toBe(401);
    expect((await reader.get(url + '/read').set('Range', 'bytes=0-15')).status).toBe(206);
    expect((await reader.get(url + '/download')).headers['content-disposition']).toMatch(/attachment/);
    expect((await change(admin.put(url)).send({ allowDownload: false })).body.data.featured).toBe(true);
    expect((await reader.get(url + '/download')).status).toBe(403);

    const position = '/api/reading/progress/' + book._id;
    const favourite = '/api/users/me/favorites/' + book._id;
    await Promise.all([change(reader.put(favourite)), change(reader.put(favourite))]);
    expect(await Favourite.countDocuments({ bookId: book._id })).toBe(1);
    expect((await change(reader.put(position)).send({ currentPage: 6, bookVersion: 1 })).status).toBe(422);
    const saved = await change(reader.put(position)).send({
      currentPage: 4, bookVersion: 1, status: 'completed', userId: (await second.get('/api/auth/me')).body.data._id,
    });
    expect(saved.body.data).toMatchObject({ currentPage: 4, percentage: 100, status: 'reading' });
    expect((await second.get(position)).body.data).toBeNull();
    expect((await change(reader.put(position + '/complete'))).body.data.status).toBe('completed');
    expect(await ReadingProgress.countDocuments({ bookId: book._id })).toBe(1);

    const before = await Book.findById(book._id).select('+pdfFile +coverFile');
    const replacement = await change(admin.put(url))
      .attach('pdf', await makePdf(2), { filename: 'replacement.pdf', contentType: 'application/pdf' })
      .attach('cover', cover, { filename: 'replacement.png', contentType: 'image/png' });
    expect(replacement.body.data).toMatchObject({ totalPages: 2, fileVersion: 2, status: 'published' });
    expect((await storedKeys()).some(key => [before.pdfFile.key, before.coverFile.key].includes(key))).toBe(false);
    expect((await reader.get(position)).body.data).toMatchObject({ currentPage: 2, bookVersion: 2, positionAdjusted: true });
    expect((await change(reader.put(position)).send({ currentPage: 1, bookVersion: 1 })).status).toBe(409);
    const updated = await Book.findById(book._id).select('+pdfFile +coverFile');
    const file = path.join(temp, updated.pdfFile.key);
    const range = await reader.get(url + '/read').set('Range', 'bytes=0-15');
    expect(range.status).toBe(206);
    expect(range.headers['content-length']).toBe('16');
    expect((await reader.head(url + '/read')).status).toBe(200);
    expect((await reader.get(url + '/read').set('Range', 'bytes=9999999-')).status).toBe(416);
    if (provider === 'gridfs') {
      const record = await mediaRecords().findOneAndDelete({ _id: updated.pdfFile.key });
      expect((await reader.get(url + '/read')).status).toBe(404);
      await mediaRecords().insertOne(record);
    } else {
      await rename(file, file + '.missing');
      expect((await reader.get(url + '/read')).status).toBe(404);
      await rename(file + '.missing', file);
    }

    // Rebuild connection and app to confirm persistence independently of process state.
    await mongoose.disconnect();
    await connect(testUri.toString());
    const restarted = createApp(configFor(testUri.toString()));
    const restored = request.agent(restarted);
    admin = request.agent(restarted);
    expect((await login(admin, 'admin@example.test')).status).toBe(200);
    expect((await login(restored, 'reader@example.test')).status).toBe(200);
    expect((await restored.get(position)).body.data.currentPage).toBe(2);
    expect((await restored.get('/api/users/me/favorites')).body.data).toHaveLength(1);
    expect((await admin.get('/api/admin/statistics')).body.data).toMatchObject({ completedRecords: 1, publishedBooks: 2 });
    expect((await change(admin.put(url)).send({ status: 'draft' })).status).toBe(200);
    expect((await reader.get(url + '/read')).status).toBe(404);
    expect((await change(admin.delete(url))).status).toBe(200);
    expect(await Favourite.countDocuments({ bookId: book._id })).toBe(0);
    expect(await ReadingProgress.countDocuments({ bookId: book._id })).toBe(0);
    expect((await storedKeys()).some(key => [updated.pdfFile.key, updated.coverFile.key].includes(key))).toBe(false);
    expect((await change(admin.delete('/api/books/' + secondBook.body.data._id))).status).toBe(200);
    expect((await change(admin.delete('/api/categories/' + categoryId))).status).toBe(200);
  }, 25_000);
});
