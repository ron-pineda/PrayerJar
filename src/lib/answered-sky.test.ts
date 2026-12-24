import { describe, it, expect } from 'vitest';
import { SKY_SIZE, howAnswered, starPlace, starSize } from './answered-sky';

const all = Array.from({ length: SKY_SIZE }, (_, i) => starPlace(SKY_SIZE, i));

describe('the answered sky', () => {
  it('gives every star room for a thumb on a small phone', () => {
    const px = all.map(([x, y]) => [(x / 100) * 320, (y / 100) * 560]);
    for (let a = 0; a < px.length; a++) {
      for (let b = a + 1; b < px.length; b++) {
        expect(Math.hypot(px[a][0] - px[b][0], px[a][1] - px[b][1])).toBeGreaterThanOrEqual(44);
      }
    }
    // 22px is half a star button: none may hang over the edge.
    for (const [x, y] of px) {
      expect(Math.min(x, 320 - x, y, 560 - y)).toBeGreaterThanOrEqual(22);
    }
  });

  it('puts the first star near the middle', () => {
    const [x, y] = starPlace(1, 0);
    expect(Math.abs(x - 50)).toBeLessThan(12);
    expect(Math.abs(y - 45)).toBeLessThan(15);
  });

  it('keeps a star in its place when a newer prayer is answered', () => {
    expect(starPlace(8, 1)).toEqual(starPlace(7, 0));
  });

  it('makes the first star much larger than one among many', () => {
    expect(starSize(1)).toBeGreaterThanOrEqual(2 * starSize(40));
    expect(starSize(5)).toBeGreaterThan(starSize(40));
  });

  it('tells how it was answered, from either place it can be written', () => {
    expect(howAnswered({ testimony: 'short', testimonyStory: 'the long story' })).toBe('the long story');
    expect(howAnswered({ testimony: 'short', testimonyStory: null })).toBe('short');
    expect(howAnswered({ testimony: '  ', testimonyStory: null })).toBeNull();
  });
});
