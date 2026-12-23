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
  getRandomPrayer: vi.fn(),
  searchPrayers: vi.fn(),
  markPrayerAnswered: vi.fn(),
}));
vi.mock('@/services/your-prayer.service', () => ({ getLatestUpdate: vi.fn().mockResolvedValue(null), getUpdates: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue(null) }));
// Routes must read through the services; any direct query would hit this.
vi.mock('@/db', () => ({ db: { select: vi.fn(() => { throw new Error('direct db read'); }) } }));
vi.mock('@/services/adoption.service', () => ({ getAdoptionCount: vi.fn(), isAdopted: vi.fn() }));
vi.mock('@/services/chain.service', () => ({ getChainByPrayer: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

import {
  getPublicPrayerById,
  getPrayerById,
  getRandomPrayer,
  searchPrayers,
  getTestimonyById,
} from '@/services/prayer.service';
import { GET as apiRandom } from '@/app/api/v1/prayers/random/route';
import { GET as apiSearch } from '@/app/api/v1/prayers/search/route';
import TestimonyPage from '@/app/(public)/testimony/[id]/page';
import { renderToStaticMarkup } from 'react-dom/server';
import { GET as apiGet } from '@/app/api/v1/prayers/[id]/route';
import { GET as apiTestimony } from '@/app/api/v1/prayers/[id]/testimony/route';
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

/**
 * pj-s28-17: public JSON returned the full prayers row, so authorId (the
 * author's identity, even on anonymous prayers) and latitude/longitude went
 * to anyone who asked. Each endpoint must send the whitelisted shape.
 */
const leakyRow = {
  id: 'p1',
  content: 'Please pray for my job interview',
  category: 'work',
  tags: ['work'],
  isUrgent: false,
  isAnonymous: true,
  status: 'active',
  suggestedVerse: null,
  imageUrl: null,
  prayerCount: 2,
  createdAt: new Date('2026-01-01'),
  answeredAt: null,
  testimony: null,
  testimonyStory: null,
  authorId: 'author-secret-id',
  latitude: 40.7128,
  longitude: -74.006,
  country: 'US',
  groupId: null,
  churchId: null,
  transcription: 'private transcript',
  expiresAt: new Date('2026-01-31'),
  followUpSentAt: null,
};

function expectNoPrivateFields(body: string) {
  for (const needle of [
    'authorId',
    'author-secret-id',
    'latitude',
    'longitude',
    '40.7128',
    'country',
    'groupId',
    'churchId',
    'private transcript',
    'email',
  ]) {
    expect(body).not.toContain(needle);
  }
}

describe('public prayer JSON is whitelisted (pj-s28-17)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('GET /api/v1/prayers/[id] omits authorId and coordinates', async () => {
    vi.mocked(getPublicPrayerById).mockResolvedValue(leakyRow as never);
    const res = await apiGet(new NextRequest('http://localhost/api/v1/prayers/p1'), params('p1'));
    expect(res.status).toBe(200);
    const body = await res.text();
    expectNoPrivateFields(body);
    expect(JSON.parse(body).prayer).toMatchObject({ id: 'p1', content: leakyRow.content, isAnonymous: true });
  });

  it('GET /api/v1/prayers/random omits authorId and coordinates', async () => {
    vi.mocked(getRandomPrayer).mockResolvedValue(leakyRow as never);
    const res = await apiRandom(new NextRequest('http://localhost/api/v1/prayers/random?category=any'));
    const body = await res.text();
    expectNoPrivateFields(body);
    expect(JSON.parse(body).prayer.id).toBe('p1');
  });

  it('GET /api/v1/prayers/search omits authorId and coordinates on every result', async () => {
    vi.mocked(searchPrayers).mockResolvedValue([leakyRow, { ...leakyRow, id: 'p2' }] as never);
    const res = await apiSearch(new NextRequest('http://localhost/api/v1/prayers/search?q=job'));
    const body = await res.text();
    expectNoPrivateFields(body);
    expect(JSON.parse(body).map((p: { id: string }) => p.id)).toEqual(['p1', 'p2']);
  });
});

describe('/testimony/[id] respects isAnonymous (pj-s28-17)', () => {
  beforeEach(() => vi.clearAllMocks());

  const testimony = {
    id: 't1',
    content: 'Pray for my son',
    testimonyStory: 'He came home.',
    answeredAt: new Date('2026-02-01'),
    category: 'family',
    videoUrl: null,
  };

  it('does not show "Shared by" on an anonymous prayer', async () => {
    // Even if a name slipped through, the page must not print it.
    vi.mocked(getTestimonyById).mockResolvedValue({
      prayer: { ...testimony, isAnonymous: true },
      author: { name: 'Ruth', createdAt: new Date() },
    } as never);
    const html = renderToStaticMarkup(await TestimonyPage(params('t1')));
    expect(html).not.toContain('Shared by');
    expect(html).not.toContain('Ruth');
  });

  it('shows the first name on a named prayer', async () => {
    vi.mocked(getTestimonyById).mockResolvedValue({
      prayer: { ...testimony, isAnonymous: false },
      author: { name: 'Ruth', createdAt: new Date() },
    } as never);
    const html = renderToStaticMarkup(await TestimonyPage(params('t1')));
    expect(html).toContain('Shared by');
    expect(html).toContain('Ruth');
  });
});

/**
 * pj-s28-17 (reviewer R1): GET /api/v1/prayers/[id]/testimony read by id and
 * answeredAt only, so group prayers and removed testimonies were readable, and
 * it returned the author's first name even on anonymous prayers. It now reads
 * through getTestimonyById, the same filter as the /testimony/[id] page.
 */
describe('GET /api/v1/prayers/[id]/testimony uses the public testimony read (pj-s28-17)', () => {
  beforeEach(() => vi.clearAllMocks());

  const testimonyReq = () => new NextRequest('http://localhost/api/v1/prayers/t1/testimony');

  it('404s when the testimony is not public (group, removed, not answered)', async () => {
    vi.mocked(getTestimonyById).mockResolvedValue(null as never);
    const res = await apiTestimony(testimonyReq(), params('t1'));
    expect(res.status).toBe(404);
    expect(getTestimonyById).toHaveBeenCalledWith('t1');
  });

  it('returns no author for an anonymous prayer', async () => {
    vi.mocked(getTestimonyById).mockResolvedValue({
      prayer: {
        id: 't1',
        content: 'Pray for my son',
        testimonyStory: 'He came home.',
        answeredAt: new Date('2026-02-01'),
        category: 'family',
        isAnonymous: true,
        videoUrl: null,
      },
      author: null,
    } as never);
    const res = await apiTestimony(testimonyReq(), params('t1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.author).toBeNull();
    expect(body.prayer).toEqual({
      id: 't1',
      content: 'Pray for my son',
      testimonyStory: 'He came home.',
      answeredAt: '2026-02-01T00:00:00.000Z',
      category: 'family',
    });
  });

  it('passes through the first name for a named prayer', async () => {
    vi.mocked(getTestimonyById).mockResolvedValue({
      prayer: {
        id: 't1',
        content: 'Pray for my son',
        testimonyStory: null,
        answeredAt: new Date('2026-02-01'),
        category: 'family',
        isAnonymous: false,
        videoUrl: null,
      },
      author: { name: 'Ruth', createdAt: new Date('2025-01-01') },
    } as never);
    const res = await apiTestimony(testimonyReq(), params('t1'));
    const body = await res.json();
    expect(body.author.name).toBe('Ruth');
  });
});
