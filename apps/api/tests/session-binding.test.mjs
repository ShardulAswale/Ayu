import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { requestSignature, requestBinding, resolvedClientIp, sessionBindingMiddleware } = require('../dist/auth/session-binding.middleware.js');
const { proxyConfiguration } = require('../dist/auth/proxy.config.js');
const { sessionCookieName, sessionCookieOptions } = require('../dist/auth/session.config.js');

const secret = 'a-secure-development-only-secret-for-tests-1234';
const config = values => ({ get: key => ({
  SESSION_SECRET: secret, NODE_ENV: 'production', PROXY_MODE: 'direct', ...values,
})[key] });
const signature = (ip, ua) => requestSignature({ ip, get: () => ua }, secret);
const signatures = (ip, ua) => requestBinding({ ip, get: () => ua }, secret);

function dispatch({ ip, agent, session = {}, mode = 'direct', cfIp, destroyFailure = null }) {
  let destroyed = false, cleared = false, nextCalled = false, error = null;
  const req = {
    ip,
    get: header => header === 'cf-connecting-ip' ? cfIp : agent,
    session: {
      userId: 'user-123',
      destroy(callback) { destroyed = true; callback(destroyFailure); },
      ...session,
    },
  };
  const res = {
    statusCode: null, body: null,
    clearCookie(name, options) {
      assert.equal(name, '__Host-ayu.sid');
      assert.equal(options.secure, true);
      assert.equal(options.sameSite, 'lax');
      cleared = true;
    },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  const values = mode === 'direct' ? {} : {
    PROXY_MODE: mode,
    TRUSTED_PROXY_CIDRS: '127.0.0.1/32',
    ...(mode === 'cloudflare' ? { CLOUDFLARE_ORIGIN_PROTECTED: 'true' } : {}),
  };
  sessionBindingMiddleware(config(values))(req, res, err => { nextCalled = true; error = err; });
  return { req, destroyed, cleared, nextCalled, error, status: res.statusCode, body: res.body };
}

test('v3 fingerprints use a real NUL separator', () => {
  const expected = createHmac('sha256', secret)
    .update('ayu-session-v3-combined').update('\0').update('198.51.100.10\0Browser A').digest('hex');
  assert.equal(signature('198.51.100.10', 'Browser A'), expected);
  const literalBackslashZero = createHmac('sha256', secret)
    .update('ayu-session-v3-combined').update('\\0').update('198.51.100.10\\0Browser A').digest('hex');
  assert.notEqual(expected, literalBackslashZero);
});

test('IP and user-agent changes are risk signals and do not revoke sessions', () => {
  const stored = { ...signatures('198.51.100.10', 'Browser A'), bindingVersion: 3 };
  const result = dispatch({ ip: '203.0.113.9', agent: 'Browser B', session: stored });
  assert.equal(result.nextCalled, true);
  assert.equal(result.destroyed, false);
  assert.ok(result.req.session.riskEventAt.client_ip_changed);
  assert.ok(result.req.session.riskEventAt.user_agent_changed);
  assert.equal(result.req.session.clientIpSignature, signatures('203.0.113.9', 'Browser B').clientIpSignature);
});

test('legacy authenticated sessions initialise v3 metadata lazily', () => {
  const result = dispatch({ ip: '198.51.100.10', agent: 'Browser A' });
  assert.equal(result.nextCalled, true);
  assert.equal(result.req.session.bindingVersion, 3);
  assert.ok(result.req.session.absoluteExpiresAt);
});

test('missing client IP records risk but does not log out a valid session', () => {
  const result = dispatch({ ip: undefined, agent: 'Browser A', session: { bindingVersion: 3 } });
  assert.equal(result.nextCalled, true);
  assert.equal(result.destroyed, false);
  assert.ok(result.req.session.riskEventAt.client_ip_unavailable);
});

test('absolute session expiry destroys server state and returns 401', () => {
  const result = dispatch({ ip: '198.51.100.10', agent: 'Browser A', session: {
    absoluteExpiresAt: new Date(Date.now() - 1000).toISOString(),
  } });
  assert.equal(result.status, 401);
  assert.equal(result.destroyed, true);
  assert.equal(result.cleared, true);
});

test('anonymous requests proceed without binding metadata', () => {
  let nextCalled = false;
  sessionBindingMiddleware(config())({ session: {}, get: () => undefined }, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('direct mode ignores Cloudflare and forwarding headers', () => {
  const req = {
    ip: '198.51.100.10',
    get: key => key === 'cf-connecting-ip' ? '203.0.113.200' : 'Browser A',
    headers: { 'x-forwarded-for': '203.0.113.201' },
  };
  assert.equal(requestSignature(req, secret), signature('198.51.100.10', 'Browser A'));
});

test('cloudflare mode uses the edge header only when origin protection is configured', () => {
  const req = { ip: '127.0.0.1', get: key => key === 'cf-connecting-ip' ? '198.51.100.10' : 'Browser A' };
  assert.equal(resolvedClientIp(req, 'cloudflare'), '198.51.100.10');
  assert.throws(() => proxyConfiguration(config({
    PROXY_MODE: 'cloudflare', TRUSTED_PROXY_CIDRS: '127.0.0.1/32', CLOUDFLARE_ORIGIN_PROTECTED: 'false',
  })), /CLOUDFLARE_ORIGIN_PROTECTED/);
});

test('proxy modes needing trusted hops fail without CIDRs', () => {
  assert.throws(() => proxyConfiguration(config({ PROXY_MODE: 'trusted-reverse-proxy' })), /TRUSTED_PROXY_CIDRS/);
  assert.throws(() => proxyConfiguration(config({ PROXY_MODE: 'invalid' })), /PROXY_MODE/);
});

test('production cookie is host-only, secure, Lax, and not partitioned', () => {
  assert.equal(sessionCookieName(true), '__Host-ayu.sid');
  const options = sessionCookieOptions(true);
  assert.deepEqual([options.secure, options.sameSite, options.httpOnly, options.path], [true, 'lax', true, '/']);
  assert.equal('partitioned' in options, false);
});

test('development cookie remains Lax and IPv4 forms normalise identically', () => {
  assert.equal(sessionCookieName(false), 'ayu.sid');
  assert.equal(sessionCookieOptions(false).sameSite, 'lax');
  assert.equal(signature('198.51.100.10', 'Browser A'), signature('::ffff:198.51.100.10', 'Browser A'));
});
