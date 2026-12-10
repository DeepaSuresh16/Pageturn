import { z, ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message, code = 'REQUEST_FAILED') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid resource ID');
export const send = (res, data = {}, status = 200, message = 'Operation successful') =>
  res.status(status).json({ success: true, message, data });

export function errors(error, _req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    error = new HttpError(422, issue.path.length ? issue.path.join('.') + ': ' + issue.message : issue.message, 'VALIDATION');
  } else if (error.code === 11000) {
    error = new HttpError(409, 'A record with those details already exists.', 'DUPLICATE');
  } else if (error.name === 'MulterError') {
    error = new HttpError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'The upload exceeds the allowed file size or field limits.', 'UPLOAD_LIMIT');
  } else if (error.type === 'entity.parse.failed') {
    error = new HttpError(400, 'Invalid JSON request.', 'INVALID_JSON');
  }
  const candidate = error.status || 500;
  const status = candidate >= 400 && candidate <= 599 ? candidate : 500;
  if (status >= 500) console.error('Request failed:', error.name, error.code || '');
  res.removeHeader('Content-Disposition');
  res.set('Cache-Control', 'no-store');
  res.status(status).type('json').json({
    success: false,
    message: status >= 500 ? 'The server could not complete the request.' : error.message,
    code: error.code && typeof error.code === 'string' ? error.code : 'REQUEST_FAILED',
  });
}

export const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
