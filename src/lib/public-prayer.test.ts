/**
 * pj-s28-17: toPublicPrayer is the whitelist every public surface sends.
 * Exact key equality means a field added to the mapper by accident (or a
 * spread of the row) fails here instead of leaking.
 */
import { describe, it, expect } from 'vitest';
import { getTableColumns } from 'drizzle-orm';
import { prayers, type Prayer } from '@/db/schema';
import { toPublicPrayer, PUBLIC_PRAYER_FIELDS } from './public-prayer';

const row: Prayer = {
  id: 'p1',
  authorId: 'author-secret-id',
  content: 'Please pray for my job interview',
  isAnonymous: true,
  displayName: 'Maria',
  isUrgent: false,
  category: 'work_career',
  tags: ['work'],
  suggestedVerse: null,
  status: 'active',
  testimony: null,
  imageUrl: null,
  prayerCount: 2,
  createdAt: new Date('2026-01-01'),
  expiresAt: new Date('2026-01-31'),
  answeredAt: null,
  testimonyStory: null,
  followUpSentAt: null,
  groupId: 'group-1',
  churchId: 'church-1',
  latitude: 40.7128,
  longitude: -74.006,
  country: 'US',
  audioUrl: null,
  transcription: 'private transcript',
  videoUrl: null,
  videoDurationSeconds: null,
};

describe('toPublicPrayer (pj-s28-17)', () => {
  it('returns exactly the whitelisted keys', () => {
    expect(Object.keys(toPublicPrayer(row)).sort()).toEqual([...PUBLIC_PRAYER_FIELDS].sort());
  });

  it('never carries author identity, coordinates or scoping ids', () => {
    const out = toPublicPrayer(row) as Record<string, unknown>;
    for (const key of ['authorId', 'latitude', 'longitude', 'country', 'groupId', 'churchId', 'transcription', 'expiresAt']) {
      expect(out).not.toHaveProperty(key);
    }
    expect(JSON.stringify(out)).not.toContain('author-secret-id');
  });

  it('gives the name someone asked to be called, unless they are now anonymous', () => {
    expect(toPublicPrayer({ ...row, isAnonymous: false }).displayName).toBe('Maria');
    expect(toPublicPrayer(row).displayName).toBeNull();
  });

  it('the fixture covers every prayers column, so the check above is complete', () => {
    expect(Object.keys(row).sort()).toEqual(Object.keys(getTableColumns(prayers)).sort());
  });
});
