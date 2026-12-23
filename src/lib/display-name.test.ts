import { describe, it, expect } from 'vitest';
import { readDisplayName } from './display-name';

describe('the name someone asks to be called', () => {
  it.each([['  Maria ', 'Maria'], ['Mary   Ann', 'Mary Ann'], ['José', 'José'], ['', null], [null, null], ['   ', null]])('%j becomes %j', (given, kept) => {
    expect(readDisplayName(given)).toEqual({ ok: true, name: kept });
  });

  it.each(['call 555-123-4567', 'www.example.com', 'me@example.com', 'x'.repeat(31), 'a\u202Eb', '\u200B', '!!!'])('refuses %j', (given) => {
    expect(readDisplayName(given).ok).toBe(false);
  });
});
