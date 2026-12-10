import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { HttpError } from '../middleware/http.js';
import { PendingFile } from '../models/index.js';
import { localStorage, uploadMiddleware, validateFile } from './local.js';

function gridStorage(config) {
  const db = mongoose.connection.db;
  const bucketName = 'pageturn_media';
  const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName });
  const files = db.collection(bucketName + '.files');
  const chunks = db.collection(bucketName + '.chunks');
  const remove = async key => {
    // A partially uploaded or already deleted file may only have chunks.
    await files.deleteOne({ _id: key });
    await chunks.deleteMany({ files_id: key });
  };
  return {
    upload: uploadMiddleware(config),
    remove,
    async store(file, kind) {
      const { contents, mime, totalPages } = await validateFile(config, file, kind);
      const key = randomUUID();
      const originalName = path.basename(file.originalname).slice(0, 255);
      try {
        await pipeline(Readable.from([contents]), bucket.openUploadStreamWithId(key, originalName, { metadata: { mime } }));
      } catch (error) {
        await remove(key).catch(() => {});
        throw error;
      }
      return { metadata: { provider: 'gridfs', key, originalName, mime, size: contents.length }, totalPages };
    },
    async serve(res, metadata) {
      const file = await files.findOne({ _id: metadata.key }, { projection: { length: 1 } });
      if (!file) throw new HttpError(404, 'This file is currently unavailable.', 'MEDIA_MISSING');
      res.set('Accept-Ranges', 'bytes');
      const ranges = res.req.range(file.length, { combine: true });
      if (ranges === -1 && res.req.headers.range?.startsWith('bytes=')) {
        res.set('Content-Range', 'bytes */' + file.length);
        throw new HttpError(416, 'This byte range is outside the file.', 'RANGE_NOT_SATISFIABLE');
      }
      const range = ranges?.type === 'bytes' && ranges.length === 1 ? ranges[0] : null;
      const options = range ? { start: range.start, end: range.end + 1 } : {};
      if (range) {
        res.status(206).set('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + file.length);
      }
      res.set('Content-Length', String(range ? options.end - options.start : file.length));
      if (res.req.method === 'HEAD') return res.end();
      await pipeline(bucket.openDownloadStream(metadata.key, options), res);
    },
    async drain() {
      for (const { _id } of await PendingFile.find().limit(200)) {
        try {
          await remove(_id);
          await PendingFile.deleteOne({ _id });
        } catch {
          console.error('File cleanup is pending and will be retried.');
        }
      }
    },
  };
}

export function createStorage(config) {
  return config.STORAGE_PROVIDER === 'gridfs' ? gridStorage(config) : localStorage(config);
}
