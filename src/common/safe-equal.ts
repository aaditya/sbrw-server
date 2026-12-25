import { createHash, timingSafeEqual } from 'node:crypto';

/** Compares in constant time. Hashing first gives both sides one length. */
export function safeEqual(a: string, b: string): boolean {
  const digest = (value: string): Buffer => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}
