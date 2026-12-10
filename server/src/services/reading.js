import mongoose from 'mongoose';
import { z } from 'zod';
import { Book, Favourite, ReadingProgress } from '../models/index.js';
import { HttpError } from '../middleware/http.js';
import { bookMissing, exposeBook, published } from './catalog.js';

const populate = { path: 'bookId', match: published, populate: { path: 'categoryId', select: 'name slug' } };
const exposeProgress = (value, book) => ({
  book: exposeBook(book), currentPage: value.currentPage, bookVersion: value.bookVersion,
  status: value.status, lastReadAt: value.lastReadAt, completedAt: value.completedAt,
  positionAdjusted: value.positionAdjusted,
  percentage: Math.round(100 * value.currentPage / book.totalPages),
});

export async function favorites(userId) {
  const rows = await Favourite.find({ userId }).sort({ createdAt: -1 }).populate(populate);
  return rows.filter(row => row.bookId).map(row => exposeBook(row.bookId));
}

export async function history(userId) {
  const rows = await ReadingProgress.find({ userId }).sort({ lastReadAt: -1 }).populate(populate);
  return rows.filter(row => row.bookId).map(row => exposeProgress(row, row.bookId));
}

export async function dashboard(userId) {
  const [favoriteBooks, records] = await Promise.all([favorites(userId), history(userId)]);
  return {
    favorites: favoriteBooks, history: records,
    reading: records.filter(row => row.status === 'reading'),
    completed: records.filter(row => row.status === 'completed'),
    recent: records.slice(0, 5),
  };
}

export async function position(userId, bookId) {
  const book = await Book.findOne({ _id: bookId, ...published }).populate('categoryId', 'name slug');
  if (!book) throw bookMissing();
  const progress = await ReadingProgress.findOne({ userId, bookId });
  return progress ? exposeProgress(progress, book) : null;
}

async function withBook(bookId, callback) {
  return mongoose.connection.transaction(async session => {
    const book = await Book.findOneAndUpdate(
      { _id: bookId, ...published }, { $inc: { activityRevision: 1 } }, { returnDocument: 'after', session, timestamps: false },
    ).populate('categoryId', 'name slug');
    if (!book) throw bookMissing();
    return callback(book, session);
  });
}

export async function favorite(userId, bookId) {
  return withBook(bookId, async (_book, session) => {
    await Favourite.updateOne({ userId, bookId }, { $setOnInsert: { userId, bookId } }, { upsert: true, session });
  });
}

const progressInput = z.object({
  currentPage: z.number().int().min(1), bookVersion: z.number().int().min(1),
});
export async function savePosition(userId, bookId, input, complete = false) {
  const inputPosition = complete && !Object.keys(input ?? {}).length ? null : progressInput.parse(input);
  return withBook(bookId, async (book, session) => {
    if (inputPosition && inputPosition.bookVersion !== book.fileVersion) {
      throw new HttpError(409, 'This PDF has been replaced. Reopen it to continue.', 'BOOK_VERSION');
    }
    if (inputPosition?.currentPage > book.totalPages) {
      throw new HttpError(422, 'Page number is outside this book.', 'PAGE_RANGE');
    }
    const now = new Date();
    const update = { bookVersion: book.fileVersion, lastReadAt: now };
    if (inputPosition) Object.assign(update, { currentPage: inputPosition.currentPage, positionAdjusted: false });
    if (complete) Object.assign(update, { status: 'completed', completedAt: now });
    const record = await ReadingProgress.findOneAndUpdate({ userId, bookId }, {
      $set: update,
      $setOnInsert: { startedAt: now, ...(inputPosition ? {} : { currentPage: 1 }) },
    }, { returnDocument: 'after', upsert: true, session, runValidators: true, setDefaultsOnInsert: true });
    return exposeProgress(record, book);
  });
}
