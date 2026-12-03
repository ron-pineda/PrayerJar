/**
 * pj-s28-08 (reviewer R3): the privacy page told people to email us to delete
 * their account, though Settings has self-serve deletion, and said a deleted
 * prayer was gone for good while its uploaded media stayed on Vercel Blob.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PrivacyPage from './page';

const text = renderToStaticMarkup(<PrivacyPage />)
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#x27;|&apos;/g, "'")
  .replace(/\s+/g, ' ');

describe('privacy page describes deletion accurately (pj-s28-08)', () => {
  it('points to self-serve account deletion in Settings', () => {
    expect(text).toContain('You can do that yourself at any time from Settings');
    expect(text).not.toMatch(/to delete your account, contact us/i);
  });

  it('says a deleted prayer takes its photo, audio or video with it', () => {
    expect(text).toContain('deletes the photo, audio or video attached to it');
  });
});
