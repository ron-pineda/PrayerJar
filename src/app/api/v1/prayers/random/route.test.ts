import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({ auth: vi.fn(), random: vi.fn(), prayed: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: h.auth }));
vi.mock('@/services/prayer.service', () => ({ getRandomPrayer: h.random, hasPrayedForOthers: h.prayed }));

vi.mock('@/services/your-prayer.service', () => ({ getLatestUpdate: h.update }));

import { GET } from './route';

const get = async () =>
  (await GET(new NextRequest('http://localhost/api/v1/prayers/random?category=health&urgent=1'))).json();

describe('GET /api/v1/prayers/random says why nothing was found (pj-s28-24)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.random.mockResolvedValue(null);
  });

  it('all-prayed: signed in and has prayed for the matching prayers', async () => {
    h.auth.mockResolvedValue({ user: { id: 'u1' } });
    h.prayed.mockResolvedValue(true);
    expect(await get()).toEqual({ prayer: null, reason: 'all-prayed' });
    expect(h.prayed).toHaveBeenCalledWith('health', true, 'u1');
  });

  it('empty: signed in, but nobody else has posted here', async () => {
    h.auth.mockResolvedValue({ user: { id: 'u1' } });
    h.prayed.mockResolvedValue(false);
    expect(await get()).toEqual({ prayer: null, reason: 'empty' });
  });

  it('empty: signed out', async () => {
    h.auth.mockResolvedValue(null);
    expect(await get()).toEqual({ prayer: null, reason: 'empty' });
    expect(h.prayed).not.toHaveBeenCalled();
  });

  it.each([['author-1', true], [null, false]])('says whether anyone can read a message (author %s)', async (authorId, expected) => {
    h.auth.mockResolvedValue(null);
    h.random.mockResolvedValue({ id: 'p1', authorId });
    const body = await get();
    expect(body.canReceiveMessages).toBe(expected);
    expect(JSON.stringify(body)).not.toContain('author-1');
  });

  it('sends the newest update with the prayer', async () => {
    h.auth.mockResolvedValue(null);
    h.random.mockResolvedValue({ id: 'p1', authorId: null });
    h.update.mockResolvedValue({ id: 'x', prayerId: 'p1', content: 'Better today', createdAt: new Date(0) });
    expect((await get()).latestUpdate).toEqual({ content: 'Better today', createdAt: '1970-01-01T00:00:00.000Z' });
  });

  it('skips prayers this visitor has just prayed for, ignoring anything that is not an id', async () => {
    h.auth.mockResolvedValue(null);
    const id = '0b0e3c1e-7f3a-4c0e-9a57-3f1a7c1d2e3f';
    const res = await GET(new NextRequest(`http://localhost/api/v1/prayers/random?category=any&exclude=${id},nope`));
    expect(h.random).toHaveBeenCalledWith('any', false, undefined, [id]);
    expect(await res.json()).toEqual({ prayer: null, reason: 'all-prayed' });
  });
});
