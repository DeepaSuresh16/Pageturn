import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { HttpError } from '../middleware/http.js';
import { PendingFile } from '../models/index.js';

export function uploadMiddleware(config) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.MAX_PDF_SIZE, files: 2, fields: 11, fieldSize: 16_384, parts: 14 },
    fileFilter: (_req, file, done) => {
      const extension = path.extname(file.originalname).toLowerCase();
      const allowed = file.fieldname === 'pdf'
        ? { '.pdf': 'application/pdf' }
        : { '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
      done(allowed[extension] === file.mimetype ? null : new HttpError(415, 'Upload a PDF or a JPEG, PNG or WebP cover.', 'FILE_TYPE'), true);
    },
  }).fields([{ name: 'pdf', maxCount: 1 }, { name: 'cover', maxCount: 1 }]);
}

export async function validateFile(config, file, kind) {
  let contents = file.buffer;
  let totalPages;
  const isPdf = kind === 'pdf';
  if (isPdf) {
    if (!contents.subarray(0, 8).toString('ascii').startsWith('%PDF-')) {
      throw new HttpError(415, 'The uploaded file is not a PDF.', 'FILE_SIGNATURE');
    }
    try {
      const document = await PDFDocument.load(contents, { throwOnInvalidObject: true, updateMetadata: false });
      totalPages = document.getPageCount();
      if (!totalPages || !/%%EOF\s*$/.test(contents.subarray(-1024).toString('ascii'))) throw new Error();
    } catch {
      throw new HttpError(422, 'The PDF is corrupted, empty or encrypted.', 'INVALID_PDF');
    }
  } else {
    if (file.size > config.MAX_IMAGE_SIZE) throw new HttpError(413, 'The cover exceeds the image size limit.', 'UPLOAD_LIMIT');
    try {
      const image = sharp(contents, { limitInputPixels: 16_000_000, failOn: 'warning' });
      const { format } = await image.metadata();
      if ('image/' + format !== file.mimetype) throw new Error();
      contents = await image.rotate().resize({ width: 1200, height: 1600, fit: 'inside', withoutEnlargement: true }).webp().toBuffer();
    } catch {
      throw new HttpError(415, 'The cover is corrupted or its format is unsupported.', 'INVALID_IMAGE');
    }
  }

  return { contents, totalPages, mime: isPdf ? 'application/pdf' : 'image/webp' };
}

export function localStorage(config) {
  const directory = config.UPLOAD_DIRECTORY;
  const filePath = key => {
    if (!/^[0-9a-f-]{36}\.(pdf|webp)$/.test(key)) throw new Error('Invalid storage key');
    return path.join(directory, key);
  };
  const remove = key => rm(filePath(key), { force: true });

  return {
    directory, filePath, remove, stat: key => stat(filePath(key)),
    upload: uploadMiddleware(config),
    async store(file, kind) {
      const { contents, totalPages, mime } = await validateFile(config, file, kind);
      const isPdf = kind === 'pdf';
      const key = randomUUID() + (isPdf ? '.pdf' : '.webp');
      await mkdir(directory, { recursive: true });
      try {
        await writeFile(filePath(key), contents, { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if (error.code !== 'EEXIST') await remove(key).catch(() => {});
        throw error;
      }
      return {
        metadata: {
          provider: 'local', key, originalName: path.basename(file.originalname).slice(0, 255),
          mime, size: contents.length,
        },
        totalPages,
      };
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
