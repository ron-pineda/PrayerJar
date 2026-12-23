import { containsContactDetails } from './contact-details';

export const MAX_NAME = 30;
/** Characters nobody can see, and marks that reverse the direction of nearby text. */
const HIDDEN = /[\u0000-\u001f\u007f\u200b\u2060\ufeff\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

export type DisplayName = { ok: true; name: string | null } | { ok: false; error: string };

/** What someone asked to be called. Strangers will read it, so it can't carry contact details. */
export function readDisplayName(value: unknown): DisplayName {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name) return { ok: true, name: null };
  if ([...name].length > MAX_NAME) return { ok: false, error: `Please use a name of ${MAX_NAME} letters or fewer.` };
  if (!/[\p{L}\p{N}]/u.test(name) || HIDDEN.test(name) || containsContactDetails(name)) {
    return { ok: false, error: 'Please use just a first name or nickname, without contact details.' };
  }
  return { ok: true, name };
}

/** What the content check reads: strangers see the name too. */
export function textToCheck(content: string, name: string | null | undefined): string {
  return name ? `${content}\n\nName: ${name}` : content;
}
