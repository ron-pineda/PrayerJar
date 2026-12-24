import { describe, it, expect, beforeEach } from 'vitest';
import { privateLinkPath } from './private-link';
import { readStopKey, stopEmailsPath } from './unsubscribe';

const ID = '0b0e3c1e-7f3a-4c0e-9a57-3f1a7c1d2e3f';
beforeEach(() => { process.env.AUTH_SECRET = 'test-secret'; });
const key = () => stopEmailsPath(ID)!.split('/').pop()!;

describe('the link that stops emails', () => {
  it('opens for the person it was sent to', () => expect(readStopKey(key())).toBe(ID));
  it('cannot be made up or changed', () => {
    expect(readStopKey(`${ID}.nope`)).toBeNull();
    expect(readStopKey(key().replace('0b0e', '1b0e'))).toBeNull();
    expect(readStopKey('')).toBeNull();
  });
  it('is not interchangeable with a private prayer link', () => {
    expect(readStopKey(privateLinkPath(ID)!.split('/').pop()!)).toBeNull();
  });
});
