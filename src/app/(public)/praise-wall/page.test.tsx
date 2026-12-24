import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const h = vi.hoisted(() => ({ sky: vi.fn() }));
vi.mock('@/services/prayer.service', () => ({ getAnsweredSky: h.sky }));
vi.mock('@/components/answered-sky', () => ({ AnsweredSky: () => null }));
vi.mock('next/navigation', () => ({ redirect: vi.fn((to: string) => { throw new Error(`REDIRECT ${to}`); }) }));
import AnsweredPrayersPage from './page';

const open = (page: string) => AnsweredPrayersPage({ searchParams: Promise.resolve({ page }) });

describe('a page past the last star', () => {
  it('goes to the last page that has any', async () => {
    h.sky.mockResolvedValue({ prayers: [], total: 81 });
    await expect(open('9')).rejects.toThrow('REDIRECT /praise-wall?page=3');
    h.sky.mockResolvedValue({ prayers: [], total: 40 });
    await expect(open('2')).rejects.toThrow(/REDIRECT \/praise-wall$/);
  });
  it('shows the empty sky when nothing is answered yet', async () => {
    h.sky.mockResolvedValue({ prayers: [], total: 0 });
    await expect(open('2')).resolves.toBeTruthy();
  });
});

it('no copy of what people wrote is kept for offline use', () => {
  expect(readFileSync('public/sw.js', 'utf8')).not.toContain('praise-wall');
});
