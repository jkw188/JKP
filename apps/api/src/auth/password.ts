import { randomBytes, scrypt as deriveKey, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(deriveKey);
const digestLength = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, digestLength)) as Buffer;
  return `${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [salt, digest] = storedHash.split(':');
  if (!/^[a-f0-9]{32}$/.test(salt ?? '') || !/^[a-f0-9]{128}$/.test(digest ?? '')) {
    return false;
  }
  const key = (await scrypt(password, salt, digestLength)) as Buffer;
  return timingSafeEqual(key, Buffer.from(digest, 'hex'));
}

export const dummyPasswordHash = `${'0'.repeat(32)}:${'0'.repeat(128)}`;
