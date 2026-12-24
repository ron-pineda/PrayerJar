/**
 * The address of a private link is its key (see private-link.ts). Error reports
 * carry addresses in many places, so every string in them is cleaned.
 */
const PRIVATE_LINK = /(\/|%2F)(yours|unsubscribe)(\/|%2F)[^\s"'?#&/]+/gi;

export function scrubPrivateLinks<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value === 'string') return value.replace(PRIVATE_LINK, '/$2/[key]') as T;
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  const fields = value as Record<string, unknown>;
  for (const name of Object.keys(fields)) {
    const clean = scrubPrivateLinks(fields[name], seen);
    if (clean !== fields[name]) fields[name] = clean;
  }
  return value;
}

/** Spread into every Sentry.init. */
export const scrubHooks = {
  beforeSend: <T>(event: T): T => scrubPrivateLinks(event),
  beforeSendTransaction: <T>(event: T): T => scrubPrivateLinks(event),
  beforeSendSpan: <T>(span: T): T => scrubPrivateLinks(span),
};
