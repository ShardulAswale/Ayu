import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { MfaService } = require('../dist/auth/mfa.service.js');
const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const service = new MfaService({ get: name => name === 'MFA_ENCRYPTION_KEY' ? key : undefined });

test('TOTP secret encryption is authenticated and round-trips', () => {
  const secret = service.generateSecret();
  const encrypted = service.encrypt(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(service.decrypt(encrypted), secret);
  const parts = encrypted.split('.');
  const tampered = Buffer.from(parts[3], 'base64url');
  tampered[0] ^= 1;
  parts[3] = tampered.toString('base64url');
  assert.throws(() => service.decrypt(parts.join('.')));
});

test('TOTP verification accepts the current window and rejects malformed codes', () => {
  const secret = service.generateSecret();
  const now = 1_800_000_000_000;
  const counter = Math.floor(now / 30_000);
  assert.equal(service.verify(secret, service.code(secret, counter), now), counter);
  assert.equal(service.verify(secret, '12345', now), null);
});

test('recovery codes are unique and stored as deterministic non-plaintext hashes', () => {
  const codes = service.recoveryCodes();
  assert.equal(new Set(codes).size, 10);
  const hash = service.recoveryHash(codes[0]);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(service.recoveryHash(codes[0].toLowerCase().replaceAll('-', '')), hash);
  assert.equal(hash.includes(codes[0]), false);
});
