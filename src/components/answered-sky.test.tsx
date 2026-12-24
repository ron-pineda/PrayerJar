import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/app/actions/report.actions', () => ({ submitReportAction: vi.fn() }));
import { AnsweredSky } from './answered-sky';
import type { PublicPrayer } from '@/lib/public-prayer';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
afterEach(cleanup);

const prayer = (id: string, over: Partial<PublicPrayer> = {}): PublicPrayer => ({
  id, content: `asked ${id}`, category: 'health', tags: [], isUrgent: false, isAnonymous: false, displayName: null,
  status: 'answered', suggestedVerse: null, imageUrl: null, prayerCount: 2, createdAt: new Date('2026-01-01'),
  answeredAt: new Date('2026-02-01'), testimony: `answer ${id}`, testimonyStory: null, ...over,
});
const three = [prayer('a', { displayName: 'Maria' }), prayer('b'), prayer('c', { testimony: null })];
const star = (n: number) => within(screen.getByRole('list')).getAllByRole('link')[n];

describe('the answered sky', () => {
  it('is one star for each real answered prayer, and nothing else to open', () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    expect(within(screen.getByRole('list')).getAllByRole('link')).toHaveLength(3);
  });

  it('works as plain links before any script has loaded', () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    expect(star(0).getAttribute('href')).toBe('/p/a');
    expect(star(0).getAttribute('aria-label')).toBe("Maria's answered prayer: asked a");
    expect(star(1).getAttribute('aria-label')).toBe('Answered prayer: asked b');
  });

  it('opens what they asked and what happened', async () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    fireEvent.click(star(0));
    const box = await screen.findByRole('dialog', { name: "Maria's prayer was answered" });
    expect(within(box).getByText('asked a')).toBeTruthy();
    expect(within(box).getByText('answer a')).toBeTruthy();
    expect(within(box).getByText('2 people prayed.')).toBeTruthy();
  });

  it('links to the prayer itself, where a video or a link to share is', async () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    fireEvent.click(star(0));
    const box = await screen.findByRole('dialog');
    expect(within(box).getByRole('link', { name: 'Open its own page' }).getAttribute('href')).toBe('/p/a');
  });

  it('does not invent a story when none was written', async () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    fireEvent.click(star(2));
    const box = await screen.findByRole('dialog', { name: 'This prayer was answered' });
    expect(within(box).queryByText('What happened')).toBeNull();
  });

  it('walks from one to the next, and round to the start', async () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    fireEvent.click(star(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Read another' }));
    expect(await screen.findByText('asked c')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Read another' }));
    expect(await screen.findByText('asked a')).toBeTruthy();
  });

  it('has nothing more to read when there is only one', async () => {
    render(<AnsweredSky prayers={[three[0]]} total={1} offset={0} />);
    fireEvent.click(star(0));
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: 'Read another' })).toBeNull();
  });

  it('lets someone open the link in a new tab', () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    fireEvent.click(star(0), { ctrlKey: true });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes again', async () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} />);
    fireEvent.click(star(0));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows the star that has just arrived', () => {
    render(<AnsweredSky prayers={three} total={3} offset={0} arrived="b" />);
    expect(star(1).hasAttribute('data-arrived')).toBe(true);
    expect(star(0).hasAttribute('data-arrived')).toBe(false);
  });
});
