/**
 * pj-s28-08: only URLs on a Vercel Blob store are ever passed to `del`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@vercel/blob', () => ({ del: vi.fn() }));

import { del } from '@vercel/blob';
import { ourBlobUrls, deletePrayerMedia } from './blob-cleanup';

const OURS = 'https://abc123.public.blob.vercel-storage.com/videos/1.mp4';

describe('ourBlobUrls', () => {
  it('keeps public Vercel Blob URLs and drops everything else', () => {
    expect(
      ourBlobUrls([
        OURS,
        null,
        undefined,
        '',
        'not a url',
        'http://abc123.public.blob.vercel-storage.com/x.webp',
        'https://example.com/abc.public.blob.vercel-storage.com/x.webp',
        'https://abc.public.blob.vercel-storage.com.evil.example/x.webp',
        'https://lh3.googleusercontent.com/avatar.png',
      ])
    ).toEqual([OURS]);
  });

  it('refuses a store that belongs to someone else', () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_ABC123_secret');
    expect(ourBlobUrls([OURS, 'https://other9.public.blob.vercel-storage.com/x.mp4'])).toEqual([OURS]);
    vi.unstubAllEnvs();
  });

  it('removes duplicates', () => {
    expect(ourBlobUrls([OURS, OURS])).toEqual([OURS]);
  });
});

describe('deletePrayerMedia', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends every URL in one call', async () => {
    const img = 'https://abc123.public.blob.vercel-storage.com/prayers/1.webp';
    await deletePrayerMedia([
      { imageUrl: img, audioUrl: null, videoUrl: OURS },
      { imageUrl: null, audioUrl: null, videoUrl: null },
    ]);
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith([img, OURS]);
  });

  it('skips the call when there is nothing to delete', async () => {
    await deletePrayerMedia([{ imageUrl: 'https://example.com/a.png', audioUrl: null, videoUrl: null }]);
    expect(del).not.toHaveBeenCalled();
  });

  it('logs and resolves when Blob fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(del).mockRejectedValue(new Error('blob down'));
    await expect(deletePrayerMedia([{ imageUrl: OURS, audioUrl: null, videoUrl: null }])).resolves.toBeUndefined();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
