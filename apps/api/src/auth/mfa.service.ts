import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(input: Buffer): string {
  let bits = 0, value = 0, output = '';
  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(value: string): Buffer {
  let bits = 0, accumulator = 0;
  const output: number[] = [];
  for (const character of value.toUpperCase().replace(/=|\s|-/g, '')) {
    const index = BASE32.indexOf(character);
    if (index < 0) throw new Error('Invalid base32 secret');
    accumulator = (accumulator << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((accumulator >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

@Injectable()
export class MfaService {
  constructor(private readonly config: ConfigService) {}

  private key(): Buffer {
    const configured = this.config.get<string>('MFA_ENCRYPTION_KEY') || '';
    const key = /^[a-f0-9]{64}$/i.test(configured)
      ? Buffer.from(configured, 'hex')
      : Buffer.from(configured, 'base64');
    if (key.length !== 32) throw new Error('MFA_ENCRYPTION_KEY must encode exactly 32 bytes');
    return key;
  }

  generateSecret(): string {
    return base32Encode(randomBytes(20));
  }

  provisioningUri(email: string, secret: string): string {
    const account = encodeURIComponent(`Ayu:${email}`);
    return `otpauth://totp/${account}?secret=${secret}&issuer=Ayu&algorithm=SHA1&digits=6&period=30`;
  }

  encrypt(secret: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
  }

  decrypt(value: string): string {
    const [version, iv, tag, encrypted] = value.split('.');
    if (version !== 'v1' || !iv || !tag || !encrypted) throw new Error('Unsupported MFA secret format');
    const decipher = createDecipheriv('aes-256-gcm', this.key(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8');
  }

  code(secret: string, counter: number): string {
    const message = Buffer.alloc(8);
    message.writeBigUInt64BE(BigInt(counter));
    const digest = createHmac('sha1', base32Decode(secret)).update(message).digest();
    const offset = digest[digest.length - 1] & 0x0f;
    const binary = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
    return String(binary).padStart(6, '0');
  }

  verify(secret: string, supplied: string, now = Date.now()): number | null {
    if (!/^\d{6}$/.test(supplied)) return null;
    const current = Math.floor(now / 30_000);
    for (const counter of [current - 1, current, current + 1]) {
      const expected = Buffer.from(this.code(secret, counter));
      const actual = Buffer.from(supplied);
      if (expected.length === actual.length && timingSafeEqual(expected, actual)) return counter;
    }
    return null;
  }

  recoveryCodes(count = 10): string[] {
    return Array.from({ length: count }, () => {
      const value = randomBytes(10).toString('hex').toUpperCase();
      return `${value.slice(0, 5)}-${value.slice(5, 10)}-${value.slice(10, 15)}-${value.slice(15)}`;
    });
  }

  recoveryHash(code: string): string {
    const normalized = code.replace(/[^a-z0-9]/gi, '').toUpperCase();
    return createHmac('sha256', this.key()).update('ayu-mfa-recovery\0').update(normalized).digest('hex');
  }
}
