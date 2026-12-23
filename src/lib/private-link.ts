import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The private link for someone who shared a prayer without an account. Holding
 * it is the only proof that the prayer is theirs: it opens the messages written
 * for them and lets them delete the prayer.
 *
 * The signature comes from AUTH_SECRET, so nothing is stored. Changing
 * AUTH_SECRET breaks every link already given out.
 */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function sign(id: string): string | null {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  return secret ? createHmac('sha256', secret).update(`private-prayer:v1:${id}`).digest('base64url') : null;
}

export function privateLinkPath(id: string): string | null {
  const signature = sign(id);
  return signature && `/yours/${id}.${signature}`;
}

/** The prayer id this key opens, or null. */
export function readPrivateKey(key: string): string | null {
  const [id, given, ...rest] = key.split('.');
  if (rest.length > 0 || !given || !UUID.test(id)) return null;
  const expected = sign(id);
  if (!expected) return null;
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

/**
 * A version 8 UUID, which nothing else here creates, marks a prayer whose
 * author was given a private link. It tells us someone can read a message,
 * without a new column.
 */
export function newPrivatePrayerId(): string {
  const id = crypto.randomUUID();
  return `${id.slice(0, 14)}8${id.slice(15)}`;
}

export function hasPrivateLink(id: string): boolean {
  return id[14] === '8';
}
