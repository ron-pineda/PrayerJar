import { createHmac, timingSafeEqual } from 'node:crypto';
import { isUuid } from './uuid';

/**
 * The "Stop these emails" link. It works without signing in, so the signature
 * is the proof that it was sent to that person. All it can do is stop emails.
 */
function sign(userId: string): string | null {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  return secret ? createHmac('sha256', secret).update(`stop-emails:v1:${userId}`).digest('base64url') : null;
}

export function stopEmailsPath(userId: string): string | null {
  const signature = sign(userId);
  return signature && `/unsubscribe/${userId}.${signature}`;
}

/** The person this key was sent to, or null. */
export function readStopKey(key: string): string | null {
  const [id, given, ...rest] = key.split('.');
  if (rest.length > 0 || !given || !isUuid(id)) return null;
  const expected = sign(id);
  if (!expected) return null;
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}
