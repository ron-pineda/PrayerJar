/**
 * Route-level guard for public single-prayer surfaces (pj-s28-14, pj-s28-15).
 *
 * Every public surface must read through getPublicPrayerById, which returns
 * null for prayers the public may not see, and must 404 on null. These tests
 * make the service return null and check each surface 404s, and that none of
 * them falls back to the unfiltered getPrayerById.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/services/prayer.service', () => ({
  getPublicPrayerById: vi.fn(),
  getPrayerById: vi.fn(),
  getTestimonyById: vi.fn(),
  markPrayerAnswered: vi.fn(),
  renewPrayer: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue(null) }));
vi.mock('@/services/adoption.service', () => ({ getAdoptionCount: vi.fn(), isAdopted: vi.fn() }));
vi.mock('@/services/chain.service', () => ({ getChainByPrayer: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

import { getPublicPrayerById, getPrayerById } from '@/services/prayer.service';
import { GET as apiGet } from '@/app/api/v1/prayers/[id]/route';
import { GET as ogPrayer } from '@/app/api/og/prayer/[id]/route';
import { GET as ogTestimony } from '@/app/api/og/testimony/[id]/route';
import SharedPrayerPage, { generateMetadata } from '@/app/(public)/p/[id]/page';
import { NextRequest } from 'next/server';

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe('public prayer surfaces 404 when the prayer is not public', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPublicPrayerById).mockResolvedValue(null as never);
    // If any surface used the unfiltered read, it would find this row.
    vi.mocked(getPrayerById).mockResolvedValue({ id: 'g1', content: 'group secret' } as never);
  });

  it('GET /api/v1/prayers/[id]', async () => {
    const res = await apiGet(new NextRequest('http://localhost/api/v1/prayers/g1'), params('g1'));
    expect(res.status).toBe(404);
    expect(getPublicPrayerById).toHaveBeenCalledWith('g1');
  });

  it('GET /api/og/prayer/[id]', async () => {
    const res = await ogPrayer(new Request('http://localhost/api/og/prayer/g1'), params('g1'));
    expect(res.status).toBe(404);
  });

  it('GET /api/og/testimony/[id]', async () => {
    const res = await ogTestimony(new Request('http://localhost/api/og/testimony/g1'), params('g1'));
    expect(res.status).toBe(404);
  });

  it('/p/[id] page calls notFound', async () => {
    await expect(SharedPrayerPage(params('g1'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('/p/[id] metadata does not leak the content', async () => {
    const meta = await generateMetadata(params('g1'));
    expect(meta.title).toBe('Prayer Not Found');
    expect(JSON.stringify(meta)).not.toContain('group secret');
  });

  it('none of them read through the unfiltered getPrayerById', async () => {
    await apiGet(new NextRequest('http://localhost/api/v1/prayers/g1'), params('g1'));
    await ogPrayer(new Request('http://localhost/api/og/prayer/g1'), params('g1'));
    await ogTestimony(new Request('http://localhost/api/og/testimony/g1'), params('g1'));
    await generateMetadata(params('g1'));
    await SharedPrayerPage(params('g1')).catch(() => {});
    expect(getPrayerById).not.toHaveBeenCalled();
  });
});
