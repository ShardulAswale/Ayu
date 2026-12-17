import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { sessionCookieName, sessionCookieOptions, SESSION_ABSOLUTE_MS } from './session.config';
import { proxyConfiguration, type ProxyMode } from './proxy.config';
import type { Request, RequestHandler } from 'express';
import type { ConfigService } from '@nestjs/config';

const RISK_EVENT_INTERVAL_MS = 60 * 60 * 1000;

export function resolvedClientIp(req: Request, mode: ProxyMode = 'direct'): string {
  const candidate = mode === 'cloudflare' ? req.get('cf-connecting-ip')?.trim() : req.ip?.trim();
  if (!candidate || !isIP(candidate)) throw new Error('Trusted client IP unavailable');
  if (candidate.startsWith('::ffff:') && isIP(candidate.slice(7)) === 4) return candidate.slice(7);
  return candidate;
}

function fingerprint(secret: string, context: string, value: string): string {
  return createHmac('sha256', secret).update(context).update('\0').update(value).digest('hex');
}

export function requestBinding(req: Request, secret: string, mode: ProxyMode = 'direct') {
  const ip = resolvedClientIp(req, mode);
  const agent = req.get('user-agent') ?? '';
  return {
    clientSignature: fingerprint(secret, 'ayu-session-v3-combined', `${ip}\0${agent}`),
    clientIpSignature: fingerprint(secret, 'ayu-session-v3-ip', ip),
    clientAgentSignature: fingerprint(secret, 'ayu-session-v3-agent', agent),
  };
}

export function requestSignature(req: Request, secret: string): string {
  return requestBinding(req, secret).clientSignature;
}

function matches(a: string | undefined, b: string): boolean {
  if (!a) return false;
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === 32 && right.length === 32 && timingSafeEqual(left, right);
}

function recordRisk(req: Request, reason: string, now: number): void {
  const last = Date.parse(req.session.riskEventAt?.[reason] || '');
  if (Number.isFinite(last) && now - last < RISK_EVENT_INTERVAL_MS) return;
  req.session.riskEventAt = { ...req.session.riskEventAt, [reason]: new Date(now).toISOString() };
  // Deliberately excludes user/session IDs, addresses, and user-agent values.
  console.warn(`[SessionSecurity] risk signal: ${reason}`);
}

export function sessionBindingMiddleware(config: ConfigService): RequestHandler {
  const secret = config.get<string>('SESSION_SECRET');
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  const proxy = proxyConfiguration(config);
  return (req, res, next) => {
    if (!req.session?.userId) return next();
    const now = Date.now();
    const absolute = Date.parse(req.session.absoluteExpiresAt || '');
    if (Number.isFinite(absolute) && absolute <= now) {
      return req.session.destroy(error => {
        if (error) return next(error);
        const production = config.get<string>('NODE_ENV') === 'production';
        res.clearCookie(sessionCookieName(production), sessionCookieOptions(production));
        res.status(401).json({ statusCode: 401, message: 'Session expired.' });
      });
    }
    if (!Number.isFinite(absolute)) {
      req.session.absoluteExpiresAt = new Date(now + SESSION_ABSOLUTE_MS).toISOString();
      req.session.authenticatedAt ||= new Date(now).toISOString();
    }

    let binding: ReturnType<typeof requestBinding>;
    try {
      binding = requestBinding(req, secret, proxy.mode);
    } catch {
      recordRisk(req, 'client_ip_unavailable', now);
      return next();
    }

    // Existing v2 sessions are upgraded lazily and remain valid.
    if (req.session.bindingVersion !== 3) {
      Object.assign(req.session, binding, { bindingVersion: 3 as const });
      return next();
    }
    if (!matches(req.session.clientIpSignature, binding.clientIpSignature)) {
      recordRisk(req, 'client_ip_changed', now);
    }
    if (!matches(req.session.clientAgentSignature, binding.clientAgentSignature)) {
      recordRisk(req, 'user_agent_changed', now);
    }
    Object.assign(req.session, binding);
    return next();
  };
}
