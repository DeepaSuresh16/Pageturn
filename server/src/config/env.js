import { z } from 'zod';
import path from 'node:path';

const seconds = (min, max, value) => z.coerce.number().int().min(min).max(max).default(value);
const schema = z.object({
  PORT: seconds(1, 65535, 5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
  JWT_ACCESS_SECRET: z.string().min(32),
  ACCESS_TOKEN_EXPIRY: seconds(1, 3600, 900),
  REFRESH_TOKEN_EXPIRY: seconds(60, 2592000, 604800),
  CLIENT_ORIGIN: z.url().refine(value => /^https?:\/\//.test(value)),
  SERVE_CLIENT: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  STORAGE_PROVIDER: z.enum(['local', 'gridfs']).default('local'),
  UPLOAD_DIRECTORY: z.string().min(1).default('./uploads'),
  MAX_PDF_SIZE: seconds(1024, 104857600, 52428800),
  MAX_IMAGE_SIZE: seconds(1024, 10485760, 5242880),
});

export function configuration(input = process.env) {
  const result = schema.safeParse({
    ...input,
    CLIENT_ORIGIN: input.CLIENT_ORIGIN || input.RENDER_EXTERNAL_URL,
  });
  if (!result.success) {
    throw new Error('Invalid or missing settings: ' + result.error.issues.map(issue => issue.path.join('.')).join(', '));
  }
  const config = result.data;
  config.CLIENT_ORIGIN = new URL(config.CLIENT_ORIGIN).origin;
  config.UPLOAD_DIRECTORY = path.resolve(config.UPLOAD_DIRECTORY);
  if (config.NODE_ENV === 'production' && !config.CLIENT_ORIGIN.startsWith('https:')) {
    throw new Error('CLIENT_ORIGIN must use HTTPS in production');
  }
  return config;
}
