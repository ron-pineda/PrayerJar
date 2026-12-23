import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ answer: vi.fn() }));
vi.mock('@/app/actions/lifecycle.actions', () => ({ markAnsweredAction: h.answer, updatePrayerAction: vi.fn(), deletePrayerAction: vi.fn() }));
vi.mock('@/app/actions/report.actions', () => ({ submitReportAction: vi.fn(), reportMessageAction: vi.fn() }));
vi.mock('./prayer-card-menu', () => ({ PrayerCardMenu: ({ onMarkAnswered }: { onMarkAnswered?: () => void }) => <button onClick={onMarkAnswered}>answer</button> }));
vi.mock('./celebration-animation', () => ({ CelebrationAnimation: () => null }));

import { PrayerCard } from './prayer-card';

const prayer = {
  id: 'p1', content: 'Please pray', category: 'other', tags: [], isUrgent: false, isAnonymous: true, displayName: null, status: 'active',
  suggestedVerse: null, imageUrl: null, prayerCount: 0, createdAt: new Date(), answeredAt: null, testimony: null, testimonyStory: null,
} as const;
// jsdom has no ResizeObserver, which the card uses to measure long text.
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);

it.each([[{ success: true, showHelp: true }], [{ success: false, error: 'Please try different words.', showHelp: true }]])('a group story that worried us brings up help (%o)', async (result) => {
  h.answer.mockResolvedValue(result);
  render(<PrayerCard prayer={{ ...prayer, tags: [] }} isOwnPrayer />);
  fireEvent.click(screen.getByRole('button', { name: 'answer' }));
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'so tired' } });
  fireEvent.click(screen.getByRole('button', { name: 'Share This Testimony' }));
  expect(await screen.findByText(/call or text 988/i)).toBeTruthy();
});
