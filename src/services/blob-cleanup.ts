import { del } from '@vercel/blob';

/**
 * Photos, audio and video attached to prayers live on Vercel Blob
 * (/api/upload, /api/upload/audio, /api/upload/video, all `access: 'public'`).
 * Deleting the prayer row used to leave the file there, so a deleted prayer's
 * media stayed reachable by URL (pj-s28-08).
 */

// Public Vercel Blob URLs look like https://<store-id>.public.blob.vercel-storage.com/<path>.
const BLOB_HOST = '.public.blob.vercel-storage.com';

/** Our own store, named in its token. Anyone can open a store, so only ours counts. */
function isOurHost(host: string): boolean {
  const store = process.env.BLOB_READ_WRITE_TOKEN?.match(/^vercel_blob_rw_([a-z0-9]+)_/i)?.[1];
  return store ? host === `${store.toLowerCase()}${BLOB_HOST}` : host.endsWith(BLOB_HOST);
}

/** The URLs that point at our Vercel Blob store; anything else is ignored. */
export function ourBlobUrls(urls: ReadonlyArray<string | null | undefined>): string[] {
  const ours = new Set<string>();
  for (const raw of urls) {
    if (!raw) continue;
    try {
      const url = new URL(raw);
      if (url.protocol === 'https:' && isOurHost(url.hostname)) ours.add(raw);
    } catch {
      // Not a URL: nothing to delete.
    }
  }
  return [...ours];
}

/** Media URL columns of the prayers that were just deleted. */
export type PrayerMediaRow = {
  imageUrl: string | null;
  audioUrl: string | null;
  videoUrl: string | null;
};

/**
 * Best-effort removal of deleted prayers' media from Vercel Blob. Call only
 * after the database delete succeeded, with the rows it actually deleted.
 * Never throws: the prayer is already gone, so a Blob failure is logged and
 * the user's action still succeeds.
 */
export async function deletePrayerMedia(rows: ReadonlyArray<PrayerMediaRow>): Promise<void> {
  const urls = ourBlobUrls(rows.flatMap((r) => [r.imageUrl, r.audioUrl, r.videoUrl]));
  if (urls.length === 0) return;
  try {
    await del(urls);
  } catch (err) {
    console.error('[deletePrayerMedia] Vercel Blob delete failed; files left in place:', urls, err);
  }
}
