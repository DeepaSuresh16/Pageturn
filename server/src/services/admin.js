import mongoose from 'mongoose';
import { AdminGuard, Book, Category, ReadingProgress, RefreshSession, User } from '../models/index.js';
import { HttpError } from '../middleware/http.js';
import { exposeBook, published } from './catalog.js';

const missing = () => new HttpError(404, 'Account not found.', 'USER_NOT_FOUND');

export async function changeAccount(actorId, targetId, patch) {
  return mongoose.connection.transaction(async session => {
    await AdminGuard.updateOne({ _id: 'roles' }, { $inc: { revision: 1 } }, { session });
    if (!await User.exists({ _id: actorId, role: 'admin', isActive: true }).session(session)) {
      throw new HttpError(403, 'Administrator access required.', 'FORBIDDEN');
    }
    const target = await User.findById(targetId).session(session);
    if (!target) throw missing();
    if (target.id === actorId && patch.isActive === false) {
      throw new HttpError(409, 'You cannot deactivate your own account.', 'SELF_DEACTIVATION');
    }
    if (target.isActive && target.role === 'admin' && (patch.role === 'user' || patch.isActive === false)) {
      if (await User.countDocuments({ role: 'admin', isActive: true }).session(session) <= 1) {
        throw new HttpError(409, 'Keep at least one active administrator.', 'LAST_ADMIN');
      }
    }
    const result = await User.findByIdAndUpdate(targetId, patch, { returnDocument: 'after', session, runValidators: true });
    if (patch.isActive === false) {
      await RefreshSession.updateMany({ userId: targetId, revokedAt: null }, { revokedAt: new Date() }, { session });
    }
    return result;
  });
}

export async function statistics() {
  const [publishedBooks, registeredUsers, activeUsers, categoryCount, completedRecords, uploads, popular] =
    await Promise.all([
      Book.countDocuments(published), User.countDocuments(), User.countDocuments({ isActive: true }),
      Category.countDocuments(), ReadingProgress.countDocuments({ status: 'completed' }),
      Book.find().sort({ createdAt: -1 }).limit(5),
      ReadingProgress.aggregate([
        { $group: { _id: '$bookId', readers: { $sum: 1 } } },
        { $sort: { readers: -1, _id: 1 } }, { $limit: 5 },
        { $lookup: { from: Book.collection.name, localField: '_id', foreignField: '_id', as: 'book' } },
        { $unwind: '$book' }, { $project: { readers: 1, title: '$book.title' } },
      ]),
    ]);
  return { publishedBooks, registeredUsers, activeUsers, categoryCount, completedRecords,
    recentUploads: uploads.map(exposeBook), mostRead: popular };
}
