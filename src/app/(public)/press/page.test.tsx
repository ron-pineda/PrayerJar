import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const h = vi.hoisted(() => ({ counts: [] as number[] }));
vi.mock('@/db', () => ({
  db: {
    select: () => {
      const p = Promise.resolve([{ count: h.counts.shift() }]);
      return { from: () => Object.assign(p, { where: () => p }) };
    },
  },
}));

import PressPage from './page';

const html = async (prayers: number, countries: number) => {
  h.counts = [prayers, countries, 0];
  return renderToStaticMarkup(await PressPage());
};

describe('press page shows only real numbers (pj-s28-25)', () => {
  it('leaves out stats that are zero', async () => {
    const out = await html(0, 0);
    expect(out).not.toMatch(/50\+|10,000\+|Countries|Prayers submitted/);
  });

  it('shows exact counts', async () => {
    const out = await html(12, 3);
    expect(out).toMatch(/>12<\/p>/);
    expect(out).toMatch(/>3<\/p>/);
  });

  it('makes no claim about worldwide trust', async () => {
    expect(await html(12, 0)).not.toMatch(/across the globe/i);
  });
});
