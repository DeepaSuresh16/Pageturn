import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { z } from 'zod';
import { configuration } from '../config/env.js';
import { connect, User } from '../models/index.js';
import { email, password } from '../services/auth.js';

let mute = false;
const output = new Writable({
  write(chunk, _encoding, done) { if (!mute) process.stdout.write(chunk); done(); },
});
let prompt;
try {
  const config = configuration();
  let address = process.env.ADMIN_EMAIL;
  let name = process.env.ADMIN_NAME;
  let plain = process.env.ADMIN_PASSWORD;
  if (!address || !name || !plain) {
    if (!process.stdin.isTTY) throw new Error('Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD or use an interactive terminal.');
    prompt = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
    name ||= await prompt.question('Administrator name: ');
    address ||= await prompt.question('Administrator email: ');
    if (!plain) {
      process.stdout.write('Administrator password (hidden): ');
      mute = true;
      plain = await prompt.question('');
      mute = false;
      process.stdout.write('\n');
    }
  }
  const data = z.object({ email, name: z.string().trim().min(2).max(100), password: password.min(12) })
    .parse({ email: address, name, password: plain });
  delete process.env.ADMIN_PASSWORD;
  await connect(config.MONGODB_URI);
  await User.create({ name: data.name, email: data.email, role: 'admin', passwordHash: await bcrypt.hash(data.password, 12) });
  console.log('Administrator created.');
} catch (error) {
  console.error(error.code === 11000 ? 'An account already exists for that email. No account was changed.'
    : error.name === 'ZodError' ? 'Check the administrator name, email and password. Use 12–72 bytes for the password.'
      : 'Administrator creation failed. Check connection and environment settings.');
  process.exitCode = 1;
} finally {
  prompt?.close();
  await mongoose.disconnect();
}
