import { describe, it, expect } from 'vitest';
import { PRAYER_CATEGORIES } from './utils';
import { CATEGORY_VERSES, verseFor } from './category-verses';

describe('verses beside a prayer', () => {
  it.each(PRAYER_CATEGORIES.map((c) => c.value))('%s has full words, not just a reference', (category) => {
    for (const verse of CATEGORY_VERSES[category]) {
      expect(verse.text.length).toBeGreaterThan(30);
      expect(verse.reference).toMatch(/^[1-3]? ?[A-Z][a-z]+ \d+:\d+/);
    }
  });

  it('stays the same each time a prayer is opened', () => {
    const id = crypto.randomUUID();
    expect(verseFor('grief', id)).toBe(verseFor('grief', id));
  });

  it('still works for a topic it does not know', () => {
    expect(verseFor('something-new', 'x').text).toBeTruthy();
  });
});
