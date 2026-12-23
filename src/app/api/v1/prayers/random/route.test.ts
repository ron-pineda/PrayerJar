import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({ auth: vi.fn(), random: vi.fn(), prayed: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: h.auth }));
vi.mock('@/services/prayer.service', () => ({ getRandomPrayer: h.random, hasPrayedForOthers: h.prayed }));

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
});
