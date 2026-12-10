import mongoose from 'mongoose';
import { readdir } from 'node:fs/promises';
import { configuration } from '../config/env.js';
import { Book, connect } from '../models/index.js';
import { createStorage } from '../storage/index.js';

try {
  const config = configuration();
  await connect(config.MONGODB_URI);
  const storage = createStorage(config);
  await storage.drain();
  if (process.argv.includes('--orphans') && config.STORAGE_PROVIDER !== 'local') {
    throw new Error('GridFS orphan scanning is not available.');
  }
  if (process.argv.includes('--orphans')) {
    const keys = await readdir(storage.directory).catch(error => error.code === 'ENOENT' ? [] : Promise.reject(error));
    for (const key of keys.filter(key => /^[0-9a-f-]{36}\.(pdf|webp)$/.test(key))) {
      const file = await storage.stat(key).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
      if (!file?.isFile() || file.mtimeMs > Date.now() - 24 * 60 * 60 * 1000) continue;
      if (!await Book.exists({ $or: [{ 'pdfFile.key': key }, { 'coverFile.key': key }] })) await storage.remove(key);
    }
  }
  console.log('Storage maintenance finished.');
} catch {
  console.error('Storage maintenance failed. Check database and storage access.');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
