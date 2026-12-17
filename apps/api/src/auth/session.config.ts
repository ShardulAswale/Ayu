import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { RequestHandler } from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';

export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;
export const SESSION_ABSOLUTE_MS = 24 * 60 * 60 * 1000;

// Use a separate host-only cookie for production to avoid collisions with
// earlier non-partitioned third-party session cookies.
export function sessionCookieName(isProduction: boolean): string {
  return isProduction ? '__Host-ayu.sid' : 'ayu.sid';
}

export function sessionCookieOptions(isProduction: boolean) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax' as const,
    priority: 'high' as const,
    maxAge: SESSION_IDLE_MS,
    path: '/',
  };
}

export function sessionMiddleware(config: ConfigService): RequestHandler {
  const secret = config.get<string>('SESSION_SECRET');
  const uri = config.get<string>('MONGODB_URI');
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  if (!uri) throw new Error('MONGODB_URI is required for session storage');
  const isProduction = config.get<string>('NODE_ENV') === 'production';
  const memoryStore = config.get<string>('SESSION_STORE') === 'memory';
  if (isProduction && memoryStore) throw new Error('In-memory sessions are forbidden in production');
  // connect-mongo 6 and express-session resolve structurally compatible Store
  // declarations through different module formats; keep that cast at this
  // adapter boundary rather than weakening application session types.
  const store = memoryStore ? undefined : MongoStore.create({
    mongoUrl: uri, collectionName: 'Sessions', ttl: SESSION_IDLE_MS / 1000, autoRemove: 'native',
  }) as unknown as session.Store;
  return session({
    name: sessionCookieName(isProduction),
    secret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    genid: () => randomBytes(32).toString('hex'),
    ...(store ? { store } : {}),
    cookie: sessionCookieOptions(isProduction),
  });
}
