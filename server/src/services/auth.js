import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { User, RefreshSession } from '../models/index.js';
import { HttpError, id, send } from '../middleware/http.js';

export const email = z.string().trim().toLowerCase().email().max(254);
export const password = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72, 'Password must be at most 72 bytes');
const credentials = z.object({ email, password: z.string().min(1).max(72).refine(value => Buffer.byteLength(value) <= 72) });
const registration = credentials.extend({
  name: z.string().trim().min(2).max(100),
  password,
  confirmPassword: z.string(),
}).refine(value => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Passwords must match' });
const hash = token => createHash('sha256').update(token).digest('hex');
export const publicUser = user => ({
  _id: user.id || user._id, name: user.name, email: user.email, role: user.role,
  isActive: user.isActive, lastLoginAt: user.lastLoginAt, createdAt: user.createdAt,
});
const unauthorized = () => new HttpError(401, 'Sign in to continue.', 'AUTH_REQUIRED');

export function authentication(config) {
  const cookie = { httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'lax' };
  const refreshCookie = { ...cookie, path: '/api/auth' };
  const jwtOptions = { issuer: 'pageturn', audience: 'pageturn-web' };
  const setAccess = (res, session) => {
    const token = jwt.sign({ sid: session.id }, config.JWT_ACCESS_SECRET, {
      ...jwtOptions, subject: session.userId.toString(), expiresIn: config.ACCESS_TOKEN_EXPIRY, algorithm: 'HS256',
    });
    res.cookie('pt_access', token, { ...cookie, maxAge: config.ACCESS_TOKEN_EXPIRY * 1000 });
  };
  const setRefresh = (res, token, expiry) =>
    res.cookie('pt_refresh', token, { ...refreshCookie, expires: expiry });
  const activeSession = { revokedAt: null };

  function accessClaims(req, ignoreExpiration = false) {
    if (!req.cookies.pt_access) return null;
    let claims;
    try {
      claims = jwt.verify(req.cookies.pt_access, config.JWT_ACCESS_SECRET, { ...jwtOptions, algorithms: ['HS256'], ignoreExpiration });
    } catch {
      return null;
    }
    if (!id.safeParse(claims.sid).success || !id.safeParse(claims.sub).success) return null;
    return claims;
  }

  async function lookup(req) {
    const claims = accessClaims(req);
    if (!claims) return null;
    const session = await RefreshSession.exists({
      _id: claims.sid, userId: claims.sub, ...activeSession, expiresAt: { $gt: new Date() },
    });
    return session ? User.findOne({ _id: claims.sub, isActive: true }) : null;
  }

  return {
    optional: async (req, _res, next) => { req.user = await lookup(req); next(); },
    required: async (req, _res, next) => {
      req.user = await lookup(req);
      if (!req.user) throw unauthorized();
      next();
    },
    admin: (req, _res, next) => {
      if (req.user.role !== 'admin') throw new HttpError(403, 'Administrator access required.', 'FORBIDDEN');
      next();
    },
    register: async (req, res) => {
      const { name, email: address, password: plain } = registration.parse(req.body);
      const user = await User.create({ name, email: address, passwordHash: await bcrypt.hash(plain, 12), role: 'user' });
      send(res, publicUser(user), 201, 'Account created.');
    },
    login: async (req, res) => {
      const { email: address, password: plain } = credentials.parse(req.body);
      const user = await User.findOne({ email: address }).select('+passwordHash');
      const matches = await bcrypt.compare(plain, user?.passwordHash || '$2b$12$RPwzIHO9jFwWR9GqYn4VeO49KrAc5MLtx3bULJwL6RgC7TKVnWBPC');
      if (!matches || !user?.isActive) throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_EXPIRY * 1000);
      const session = await mongoose.connection.transaction(async databaseSession => {
        const updated = await User.updateOne({ _id: user.id, isActive: true },
          { lastLoginAt: new Date() }, { session: databaseSession });
        if (!updated.matchedCount) throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
        return (await RefreshSession.create([{ userId: user.id, tokenHash: hash(token), expiresAt }], {
          session: databaseSession,
        }))[0];
      });
      setAccess(res, session);
      setRefresh(res, token, expiresAt);
      send(res, publicUser(user));
    },
    refresh: async (req, res) => {
      const oldToken = req.cookies.pt_refresh;
      if (!oldToken) throw unauthorized();
      const token = randomBytes(32).toString('base64url');
      const session = await RefreshSession.findOneAndUpdate({
        tokenHash: hash(oldToken), ...activeSession, expiresAt: { $gt: new Date() },
      }, { tokenHash: hash(token) });
      if (!session || !await User.exists({ _id: session.userId, isActive: true })) throw unauthorized();
      setAccess(res, session);
      setRefresh(res, token, session.expiresAt);
      send(res);
    },
    logout: async (req, res) => {
      const claims = accessClaims(req, true);
      const tokens = [];
      if (req.cookies.pt_refresh) tokens.push({ tokenHash: hash(req.cookies.pt_refresh) });
      if (claims) tokens.push({ _id: claims.sid, userId: claims.sub });
      if (tokens.length) await RefreshSession.updateMany({ $or: tokens, ...activeSession }, { revokedAt: new Date() });
      res.clearCookie('pt_access', cookie);
      res.clearCookie('pt_refresh', refreshCookie);
      send(res);
    },
    me: (req, res) => send(res, publicUser(req.user)),
  };
}
