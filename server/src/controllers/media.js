import { HttpError } from '../middleware/http.js';

export async function serveMedia(res, storage, metadata, download, publicCover) {
  res.type(metadata.mime);
  if (download) res.attachment('pageturn-book.pdf');
  else res.set('Content-Disposition', 'inline');
  res.set('Cross-Origin-Resource-Policy', 'same-site');
  const cache = publicCover ? 'public, max-age=300' : 'private, no-store';
  if (storage.serve) {
    res.set('Cache-Control', cache);
    return storage.serve(res, metadata);
  }
  try {
    await storage.stat(metadata.key);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new HttpError(404, 'This file is currently unavailable.', 'MEDIA_MISSING');
  }
  await new Promise((resolve, reject) => {
    res.sendFile(storage.filePath(metadata.key), { acceptRanges: true, cacheControl: false, lastModified: false,
      headers: { 'Cache-Control': cache },
    }, error => error ? reject(error) : resolve());
  });
}
