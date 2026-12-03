import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const ALGORITHM = 'aes-256-gcm';

let cachedKey: Buffer | null = null;

function getMasterKey(): Buffer {
  if (cachedKey) return cachedKey;

  const envHex = process.env.ENCRYPTION_KEY?.trim();
  if (envHex) {
    const buf = Buffer.from(envHex, 'hex');
    if (buf.length !== 32) {
      throw new Error('ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
    }
    cachedKey = buf;
    return buf;
  }

  // Local dev convenience: persist an auto-generated key inside gitignored data/
  const devKeyPath = resolve(process.cwd(), '../../data/.dev-encryption-key');
  if (existsSync(devKeyPath)) {
    cachedKey = Buffer.from(readFileSync(devKeyPath, 'utf8').trim(), 'hex');
    return cachedKey;
  }

  mkdirSync(dirname(devKeyPath), { recursive: true });
  const generated = randomBytes(32);
  writeFileSync(devKeyPath, generated.toString('hex'), { mode: 0o600 });
  cachedKey = generated;
  return generated;
}

function getSessionSigningSecret(): Buffer {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) {
    return Buffer.from(explicit, 'utf8');
  }
  // Deterministically derive a distinct signing subkey from the master key
  return createHmac('sha256', getMasterKey()).update('ledger-session-signing-v1').digest();
}

export function encryptCredentials(payload: Record<string, string>): string {
  const key = getMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptCredentials(encoded: string): Record<string, string> {
  const key = getMasterKey();
  const [ivHex, tagHex, dataHex] = encoded.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Malformed encrypted credential payload');
  }
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8')) as Record<string, string>;
}

export interface SessionPayload {
  email: string;
  name: string | null;
  exp: number; // Unix seconds
}

export function signSessionToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSessionSigningSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(
  token: string,
  nowMs: number = Date.now()
): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = createHmac('sha256', getSessionSigningSecret())
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.email || typeof parsed.exp !== 'number') return null;
    if (parsed.exp * 1000 <= nowMs) return null;
    return parsed;
  } catch {
    return null;
  }
}
