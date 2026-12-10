import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const ref = (modelName) => ({ type: Schema.Types.ObjectId, ref: modelName, required: true });
const file = new Schema({
  provider: { type: String, required: true, enum: ['local', 'gridfs'] },
  key: { type: String, required: true },
  originalName: { type: String, required: true },
  mime: { type: String, required: true },
  size: { type: Number, required: true, min: 1 },
}, { _id: false });

export const User = model('User', new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  isActive: { type: Boolean, default: true },
  lastLoginAt: Date,
}, { timestamps: true }).index({ role: 1, isActive: 1 }));

export const Category = model('Category', new Schema({
  name: { type: String, required: true, trim: true },
  normalizedName: { type: String, required: true, unique: true, select: false },
  slug: { type: String, required: true, unique: true },
  description: { type: String, default: '' },
  revision: { type: Number, default: 0, select: false },
}, { timestamps: true }));

export const Book = model('Book', new Schema({
  title: { type: String, required: true, trim: true },
  author: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  categoryId: ref('Category'),
  isbn: String,
  language: { type: String, required: true },
  publicationYear: { type: Number, required: true, min: 1, max: 2100 },
  totalPages: { type: Number, required: true, min: 1 },
  allowDownload: { type: Boolean, default: false },
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  featured: { type: Boolean, default: false },
  coverFile: { type: file, required: true, select: false },
  pdfFile: { type: file, required: true, select: false },
  uploadedBy: ref('User'),
  fileVersion: { type: Number, default: 1, min: 1 },
  activityRevision: { type: Number, default: 0, select: false },
  seedKey: { type: String, unique: true, sparse: true, select: false },
}, { timestamps: true }).index({ status: 1, createdAt: -1 })
  .index({ categoryId: 1, status: 1, createdAt: -1 }).index({ title: 1, _id: 1 }, { collation: { locale: 'en', strength: 2 } }));

export const ReadingProgress = model('ReadingProgress', new Schema({
  userId: ref('User'),
  bookId: ref('Book'),
  currentPage: { type: Number, required: true, min: 1 },
  bookVersion: { type: Number, required: true, min: 1 },
  status: { type: String, enum: ['reading', 'completed'], default: 'reading' },
  startedAt: { type: Date, default: Date.now },
  lastReadAt: { type: Date, default: Date.now },
  completedAt: Date,
  positionAdjusted: { type: Boolean, default: false },
}, { timestamps: true }).index({ userId: 1, bookId: 1 }, { unique: true }).index({ userId: 1, lastReadAt: -1 }).index({ bookId: 1, status: 1 }));

export const Favourite = model('Favourite', new Schema({
  userId: ref('User'),
  bookId: ref('Book'),
}, { timestamps: { createdAt: true, updatedAt: false } })
  .index({ userId: 1, bookId: 1 }, { unique: true }).index({ bookId: 1 }));

export const RefreshSession = model('RefreshSession', new Schema({
  userId: ref('User'),
  tokenHash: { type: String, required: true, unique: true, select: false },
  expiresAt: { type: Date, required: true, expires: 0 },
  revokedAt: { type: Date, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } }).index({ userId: 1, revokedAt: 1 }));

export const AdminGuard = model('AdminGuard', new Schema({ _id: String, revision: Number }));
export const PendingFile = model('PendingFile', new Schema({ _id: String }, { timestamps: true }));

export async function connect(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') {
    await mongoose.disconnect();
    throw new Error('MongoDB must use a replica set or sharded cluster for transactions.');
  }
  await Promise.all(Object.values(mongoose.models).map(Model => Model.init()));
  await AdminGuard.updateOne({ _id: 'roles' }, { $setOnInsert: { revision: 0 } }, { upsert: true });
}
