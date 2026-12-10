import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Category, Favourite, ReadingProgress, User } from '../models/index.js';
import { escapeRegex, HttpError, id, send } from '../middleware/http.js';
import { authentication, publicUser } from '../services/auth.js';
import { availableBook, bookService, catalogue, categories, categoryFields, deleteCategory, exposeBook } from '../services/catalog.js';
import * as reading from '../services/reading.js';
import { changeAccount, statistics } from '../services/admin.js';
import { serveMedia } from '../controllers/media.js';

export function api(config, storage) {
  const router = Router();
  const auth = authentication(config);
  const books = bookService(storage);
  const admin = [auth.required, auth.admin];
  const limiter = (limit) => rateLimit({
    windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, 'Too many attempts. Try again later.', 'RATE_LIMIT')),
  });
  router.param('id', (_req, _res, next, value) => { id.parse(value); next(); });
  router.param('bookId', (_req, _res, next, value) => { id.parse(value); next(); });

  router.get('/health', (_req, res) => {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, message: 'Database is not ready.', code: 'NOT_READY' });
    }
    send(res, { ready: true });
  });
  router.post('/auth/register', limiter(12), auth.register);
  router.post('/auth/login', limiter(25), auth.login);
  router.post('/auth/refresh', limiter(60), auth.refresh);
  router.post('/auth/logout', auth.logout);
  router.get('/auth/me', auth.required, auth.me);

  router.get('/books', auth.optional, async (req, res) =>
    send(res, await catalogue(req.query, req.user?.role === 'admin' && req.query.view === 'admin')));
  router.get('/books/:id', auth.optional, async (req, res) =>
    send(res, exposeBook(await availableBook(req.params.id, req.user))));
  router.post('/books', ...admin, storage.upload, async (req, res) =>
    send(res, await books.save({ input: req.body, files: req.files || {}, userId: req.user.id }), 201));
  router.put('/books/:id', ...admin, storage.upload, async (req, res) =>
    send(res, await books.save({ input: req.body, files: req.files || {}, bookId: req.params.id })));
  router.delete('/books/:id', ...admin, async (req, res) => {
    await books.delete(req.params.id);
    send(res);
  });
  router.get('/books/:id/cover', auth.optional, async (req, res) => {
    const book = await availableBook(req.params.id, req.user, '+coverFile');
    await serveMedia(res, storage, book.coverFile, false, book.status === 'published');
  });
  for (const action of ['read', 'download']) {
    router.get('/books/:id/' + action, auth.required, async (req, res) => {
      const book = await availableBook(req.params.id, req.user, '+pdfFile');
      if (action === 'download' && !book.allowDownload) {
        throw new HttpError(403, 'Downloads are disabled for this book.', 'DOWNLOAD_DISABLED');
      }
      const version = req.query.v;
      if (version !== undefined && version !== String(book.fileVersion)) {
        throw new HttpError(409, 'This PDF has been replaced. Reopen it to continue.', 'BOOK_VERSION');
      }
      await serveMedia(res, storage, book.pdfFile, action === 'download', false);
    });
  }

  router.get('/categories', auth.optional, async (req, res) =>
    send(res, await categories(req.user?.role === 'admin' && req.query.view === 'admin')));
  router.post('/categories', ...admin, async (req, res) => {
    const { _id, name, slug, description } = await Category.create(categoryFields(req.body));
    send(res, { _id, name, slug, description }, 201);
  });
  router.put('/categories/:id', ...admin, async (req, res) => {
    const category = await Category.findByIdAndUpdate(req.params.id, categoryFields(req.body), { returnDocument: 'after', runValidators: true });
    if (!category) throw new HttpError(404, 'Category not found.', 'CATEGORY_NOT_FOUND');
    send(res, category);
  });
  router.delete('/categories/:id', ...admin, async (req, res) => {
    await deleteCategory(req.params.id);
    send(res);
  });

  router.use(['/users/me', '/reading'], auth.required);
  router.get('/users/me', auth.me);
  router.get(['/users/me/dashboard', '/users/me/library'], async (req, res) => send(res, await reading.dashboard(req.user.id)));
  router.get('/users/me/favorites', async (req, res) => send(res, await reading.favorites(req.user.id)));
  router.put('/users/me/favorites/:bookId', async (req, res) => {
    await reading.favorite(req.user.id, req.params.bookId);
    send(res);
  });
  router.delete('/users/me/favorites/:bookId', async (req, res) => {
    await Favourite.deleteOne({ userId: req.user.id, bookId: req.params.bookId });
    send(res);
  });
  router.get(['/reading/progress', '/reading/history'], async (req, res) => send(res, await reading.history(req.user.id)));
  router.get('/reading/progress/:bookId', async (req, res) => send(res, await reading.position(req.user.id, req.params.bookId)));
  router.put('/reading/progress/:bookId', async (req, res) => send(res, await reading.savePosition(req.user.id, req.params.bookId, req.body)));
  router.put('/reading/progress/:bookId/complete', async (req, res) =>
    send(res, await reading.savePosition(req.user.id, req.params.bookId, req.body, true)));
  router.delete('/reading/progress/:bookId', async (req, res) => {
    await ReadingProgress.deleteOne({ userId: req.user.id, bookId: req.params.bookId });
    send(res);
  });

  router.use('/admin', ...admin);
  router.get(['/admin/dashboard', '/admin/statistics'], async (_req, res) => send(res, await statistics()));
  router.get('/admin/users', async (req, res) => {
    const { q, page } = z.object({
      q: z.string().trim().max(100).default(''), page: z.coerce.number().int().min(1).max(100000).default(1),
    }).parse(req.query);
    const pattern = new RegExp(escapeRegex(q), 'i');
    const filter = q ? { $or: [{ name: pattern }, { email: pattern }] } : {};
    const pageSize = 20;
    const [items, totalRecords] = await Promise.all([
      User.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize),
      User.countDocuments(filter),
    ]);
    send(res, { results: items.map(publicUser), page, pageSize, totalRecords, totalPages: Math.ceil(totalRecords / pageSize) });
  });
  router.get('/admin/users/:id', async (req, res) => {
    const account = await User.findById(req.params.id);
    if (!account) throw new HttpError(404, 'Account not found.', 'USER_NOT_FOUND');
    send(res, publicUser(account));
  });
  router.patch('/admin/users/:id/status', async (req, res) => {
    const patch = z.object({ isActive: z.boolean() }).parse(req.body);
    send(res, publicUser(await changeAccount(req.user.id, req.params.id, patch)));
  });
  router.patch('/admin/users/:id/role', async (req, res) => {
    const patch = z.object({ role: z.enum(['user', 'admin']) }).parse(req.body);
    send(res, publicUser(await changeAccount(req.user.id, req.params.id, patch)));
  });
  return router;
}
