import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { hasPrivateLink, newPrivatePrayerId, privateLinkPath, readPrivateKey } from './private-link';

const key = (path: string | null) => path!.replace('/yours/', '');

describe('private link', () => {
  beforeEach(() => { vi.stubEnv('AUTH_SECRET', 'test-secret'); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('opens the prayer it was made for', () => {
    const id = newPrivatePrayerId();
    expect(readPrivateKey(key(privateLinkPath(id)))).toBe(id);
  });

  it('opens nothing when changed, moved to another prayer, or signed with another secret', () => {
    const [a, b] = [newPrivatePrayerId(), newPrivatePrayerId()];
    const good = key(privateLinkPath(a));
    const signature = good.split('.')[1];
    for (const bad of ['', 'x', a, `${a}.`, `${a}.${signature.slice(1)}`, `${b}.${signature}`, `${good}x`]) {
      expect(readPrivateKey(bad)).toBeNull();
    }
    vi.stubEnv('AUTH_SECRET', 'another');
    expect(readPrivateKey(good)).toBeNull();
  });

  it('is never made without a secret', () => {
    vi.stubEnv('AUTH_SECRET', '');
    vi.stubEnv('NEXTAUTH_SECRET', '');
    expect(privateLinkPath(newPrivatePrayerId())).toBeNull();
    expect(readPrivateKey(`${newPrivatePrayerId()}.`)).toBeNull();
  });

  it('is told apart from ordinary prayers by the id alone', () => {
    expect(hasPrivateLink(newPrivatePrayerId())).toBe(true);
    for (let i = 0; i < 50; i++) expect(hasPrivateLink(crypto.randomUUID())).toBe(false);
  });
});
