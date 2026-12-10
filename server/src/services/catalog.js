import mongoose from 'mongoose';
import { z } from 'zod';
import { Book, Category, Favourite, PendingFile, ReadingProgress } from '../models/index.js';
import { escapeRegex, HttpError, id } from '../middleware/http.js';

export const bool = z.union([z.boolean(), z.enum(['true', 'false']).transform(value => value === 'true')]);
const text = (max) => z.string().trim().min(1).max(max);
const bookInput = z.object({
  title: text(200), author: text(160), description: text(8000), categoryId: id,
  isbn: z.string().trim().max(20).optional(), language: text(60),
  publicationYear: z.coerce.number().int().min(1).max(2100),
  status: z.enum(['draft', 'published']).optional(),
  featured: bool.optional(), allowDownload: bool.optional(),
});
export const listing = z.object({
  q: z.string().trim().max(100).default(''), category: id.optional(),
  sort: z.enum(['recent', 'title']).default('recent'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
  featured: bool.optional(), status: z.enum(['draft', 'published']).optional(),
});
export const bookMissing = () => new HttpError(404, 'Book not found.', 'BOOK_NOT_FOUND');
const categoryMissing = () => new HttpError(404, 'Category not found.', 'CATEGORY_NOT_FOUND');
export const published = { status: 'published' };

export function exposeBook(book) {
  const data = book.toObject ? book.toObject() : book;
  const { coverFile: _cover, pdfFile: _pdf, activityRevision: _activity, seedKey: _seed, __v: _version, ...safe } = data;
  return { ...safe, coverUrl: '/api/books/' + data._id + '/cover?v=' + new Date(data.updatedAt).getTime() };
}

export async function availableBook(bookId, user, select = '') {
  const filter = { _id: bookId, ...(user?.role === 'admin' ? {} : published) };
  const book = await Book.findOne(filter).select(select).populate('categoryId', 'name slug');
  if (!book) throw bookMissing();
  return book;
}

export async function catalogue(input, adminView) {
  const { q, category, sort, page, pageSize, featured, status } = listing.parse(input);
  const filter = adminView ? status ? { status } : {} : { ...published };
  if (category) filter.categoryId = category;
  if (featured !== undefined) filter.featured = featured;
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    const matches = await Category.find({ name: pattern }).distinct('_id');
    filter.$or = [{ title: pattern }, { author: pattern }, { isbn: pattern }, { categoryId: { $in: matches } }];
  }
  const query = Book.find(filter).sort(sort === 'title' ? { title: 1, _id: 1 } : { createdAt: -1, _id: -1 });
  if (sort === 'title') query.collation({ locale: 'en', strength: 2 });
  const [items, totalRecords] = await Promise.all([
    query.skip((page - 1) * pageSize).limit(pageSize).populate('categoryId', 'name slug'),
    Book.countDocuments(filter),
  ]);
  return { results: items.map(exposeBook), page, pageSize, totalRecords, totalPages: Math.ceil(totalRecords / pageSize) };
}

// Update the parent inside the transaction to serialize association changes against deletion.
async function lockCategory(categoryId, session) {
  const result = await Category.updateOne({ _id: categoryId }, { $inc: { revision: 1 } }, { session });
  if (!result.matchedCount) throw categoryMissing();
}

export function bookService(storage) {
  return {
    async save({ input, files, userId, bookId, seedKey }) {
      const patch = (bookId ? bookInput.partial() : bookInput).parse(input);
      if (!bookId && (!files.pdf?.[0] || !files.cover?.[0])) {
        throw new HttpError(422, 'A PDF and cover are required.', 'FILES_REQUIRED');
      }
      const newKeys = [];
      try {
        const newPdf = files.pdf?.[0] && await storage.store(files.pdf[0], 'pdf');
        if (newPdf) newKeys.push(newPdf.metadata.key);
        const newCover = files.cover?.[0] && await storage.store(files.cover[0], 'cover');
        if (newCover) newKeys.push(newCover.metadata.key);
        const result = await mongoose.connection.transaction(async session => {
          const current = bookId && await Book.findById(bookId).select('+pdfFile +coverFile').session(session);
          if (bookId && !current) throw bookMissing();
          if (patch.categoryId) await lockCategory(patch.categoryId, session);
          const updates = { ...patch };
          const oldKeys = [];
          if (newPdf) {
            updates.pdfFile = newPdf.metadata;
            updates.totalPages = newPdf.totalPages;
            if (current) {
              updates.fileVersion = current.fileVersion + 1;
              oldKeys.push(current.pdfFile.key);
            }
          }
          if (newCover) {
            updates.coverFile = newCover.metadata;
            if (current) oldKeys.push(current.coverFile.key);
          }
          const book = current
            ? await Book.findByIdAndUpdate(bookId, updates, { returnDocument: 'after', runValidators: true, session })
            : (await Book.create([{ ...updates, uploadedBy: userId, seedKey }], { session }))[0];
          if (current && newPdf) {
            await ReadingProgress.updateMany({ bookId }, [{ $set: {
              positionAdjusted: { $or: ['$positionAdjusted', { $gt: ['$currentPage', book.totalPages] }] },
              currentPage: { $min: ['$currentPage', book.totalPages] },
              bookVersion: book.fileVersion,
            } }], { session, updatePipeline: true });
          }
          if (oldKeys.length) await PendingFile.insertMany(oldKeys.map(_id => ({ _id })), { session });
          return book;
        });
        await storage.drain().catch(() => console.error('File cleanup will be retried.'));
        return exposeBook(result);
      } catch (error) {
        // An ambiguous commit must leave files intact until reference-based maintenance checks them.
        if (!error.hasErrorLabel?.('UnknownTransactionCommitResult')) {
          await Promise.allSettled(newKeys.map(storage.remove));
        }
        throw error;
      }
    },
    async delete(bookId) {
      await mongoose.connection.transaction(async session => {
        const book = await Book.findByIdAndDelete(bookId, { session }).select('+pdfFile +coverFile');
        if (!book) throw bookMissing();
        await ReadingProgress.deleteMany({ bookId }, { session });
        await Favourite.deleteMany({ bookId }, { session });
        await PendingFile.insertMany([book.pdfFile.key, book.coverFile.key].map(_id => ({ _id })), { session });
      });
      await storage.drain().catch(() => console.error('File cleanup will be retried.'));
    },
  };
}

const categoryInput = z.object({ name: text(60), description: z.string().trim().max(500).default('') });
export function categoryFields(input) {
  const data = categoryInput.parse(input);
  const normalizedName = data.name.normalize('NFKC').toLowerCase();
  const slug = normalizedName.normalize('NFKD').replace(/\p{Mark}/gu, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-|-$/g, '');
  if (!slug) throw new HttpError(422, 'The category name must contain a letter or number.', 'INVALID_CATEGORY');
  return { ...data, normalizedName, slug };
}

export async function categories(adminView) {
  return Category.aggregate([
    { $lookup: { from: Book.collection.name, localField: '_id', foreignField: 'categoryId',
      pipeline: [...(adminView ? [] : [{ $match: published }]), { $count: 'total' }], as: 'counts' } },
    { $project: { name: 1, slug: 1, description: 1, bookCount: { $ifNull: [{ $first: '$counts.total' }, 0] } } },
    { $sort: { name: 1 } },
  ]);
}

export async function deleteCategory(categoryId) {
  await mongoose.connection.transaction(async session => {
    await lockCategory(categoryId, session);
    if (await Book.exists({ categoryId }).session(session)) {
      throw new HttpError(409, 'Reassign all books before deleting this category.', 'CATEGORY_IN_USE');
    }
    await Category.deleteOne({ _id: categoryId }, { session });
  });
}
