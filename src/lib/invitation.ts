/**
 * When the invitation to Jesus may show. Remembered only in this browser; we
 * never record who saw it or what they did with it.
 */
const CLOSED = 'pj-invitation-closed';
const QUIET_UNTIL = 'pj-quiet-until';
const CHANGED = 'pj-invitation';
const WEEK = 7 * 24 * 60 * 60 * 1000;

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing can refuse. The worst case is seeing one quiet line again.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** They said not now, or followed it. Either way, once is enough. */
export const closeInvitation = () => remember(CLOSED, '1');

/** Someone looking at crisis help needs that, and nothing else, for a while. */
export const keepQuiet = () => remember(QUIET_UNTIL, String(Date.now() + WEEK));

export function mayInvite(): boolean {
  try {
    return !localStorage.getItem(CLOSED) && Number(localStorage.getItem(QUIET_UNTIL) ?? 0) < Date.now();
  } catch {
    return false;
  }
}

export function onInvitationChange(callback: () => void) {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}
