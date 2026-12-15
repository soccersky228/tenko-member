import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

// PINは平文保存せず scrypt でハッシュ化して保存する: scrypt:<saltHex>:<hashHex>
export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32);
  return `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`;
}
export function verifyPin(pin: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const expected = Buffer.from(parts[2], 'hex');
    const actual = scryptSync(pin, Buffer.from(parts[1], 'hex'), expected.length);
    return timingSafeEqual(actual, expected);
  } catch { return false; }
}
export function validPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin);
}
