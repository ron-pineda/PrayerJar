import { describe, it, expect, vi } from 'vitest';

vi.mock('@/db', () => ({ db: {} }));
vi.mock('@/services/your-prayer.service', () => ({ getLatestUpdate: vi.fn(), getUpdates: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/services/prayer.service', () => ({
  getPublicPrayerById: vi.fn().mockResolvedValue({ id: 'p1', content: 'private pain', category: 'health', status: 'active', prayerCount: 0 }),
  getAnsweredPrayersFiltered: vi.fn(), searchPrayers: vi.fn(), getTestimonyById: vi.fn(), getPrivatePrayer: vi.fn(), deletePrivatePrayer: vi.fn(),
}));
import sitemap from './sitemap';
import { generateMetadata } from './(public)/p/[id]/page';
import { metadata as testimony } from './(public)/testimony/[id]/page';
import { metadata as browse } from './(public)/browse/page';
import { metadata as wall } from './(public)/praise-wall/page';
import { metadata as collection } from './(public)/browse/collections/[slug]/page';
import { metadata as yours } from './(public)/yours/[key]/page';

const HIDDEN = { index: false, follow: false };

describe('pages that show what people wrote stay out of search engines', () => {
  it('a single prayer', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ id: 'p1' }) });
    expect(meta.robots).toEqual(HIDDEN);
  });
  it.each([['testimony', testimony], ['private link', yours], ['browse', browse], ['collection', collection], ['answered wall', wall]])('%s', (_n, meta) => {
    expect((meta as { robots?: unknown }).robots).toEqual(HIDDEN);
  });
  it('and the sitemap does not invite them in', async () => {
    const urls = (await sitemap()).map((r) => r.url);
    expect(urls.filter((u) => /\/(browse|praise-wall)$/.test(u))).toEqual([]);
  });
});
