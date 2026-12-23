import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/guided-prayer', () => ({ GuidedPrayer: ({ onPrayForAnother, onSkip }: { onPrayForAnother: () => void; onSkip: () => void }) => <><button onClick={onPrayForAnother}>guided</button><button onClick={onSkip}>skip</button></> }));
vi.mock('@/components/prayer-dialog', () => ({ PrayerDialog: () => <button>Share a prayer</button> }));

import PrayByCategoryClient from './client';

const reply = (body: unknown, ok = true) => ({ ok, json: async () => body });

describe('/pray/[category] when there is no prayer to show (pj-s28-24)', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('thanks someone who has prayed for everyone', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ prayer: null, reason: 'all-prayed' })));
    render(<PrayByCategoryClient category="any" label="Any" lights={[]} signAs={null} />);
    expect(await screen.findByText(/prayed for everyone here/i)).toBeTruthy();
    expect(screen.getByText('Share a prayer')).toBeTruthy();
  });

  it('names the category and offers the others', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ prayer: null, reason: 'all-prayed' })));
    render(<PrayByCategoryClient category="health" label="Health" lights={[]} signAs={null} />);
    expect(await screen.findByText(/prayed for everyone in Health/i)).toBeTruthy();
    expect(screen.getByText('Choose another category')).toBeTruthy();
  });

  it('does not thank anyone when the category is simply empty', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ prayer: null, reason: 'empty' })));
    render(<PrayByCategoryClient category="grief" label="Grief" lights={[]} signAs={null} />);
    expect(await screen.findByText(/no one else is asking for prayer in Grief/i)).toBeTruthy();
    expect(screen.queryByText(/thank you/i)).toBeNull();
  });

  it.each([
    ['all-prayed', "You've prayed for every urgent request here. Thank you."],
    ['empty', 'No one else has an urgent request here right now.'],
  ])('with Urgent only on, %s speaks only about urgent requests', async (reason, text) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ prayer: null, reason })));
    render(<PrayByCategoryClient category="any" label="Any" lights={[]} signAs={null} urgent="1" />);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByText('See all requests')).toBeTruthy();
  });

  it('says so when loading fails, and Try again works', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({}, false)).mockResolvedValue(reply({ prayer: { id: 'p1' } }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PrayByCategoryClient category="any" label="Any" lights={[]} signAs={null} />);
    fireEvent.click(await screen.findByText('Try again'));
    expect(await screen.findByText('guided')).toBeTruthy();
  });

  it('asks for someone new each time', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ prayer: { id: 'p1' } }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PrayByCategoryClient category="any" label="Any" lights={[]} signAs={null} />);
    fireEvent.click(await screen.findByText('guided'));
    await screen.findByText('guided');
    expect(fetchMock.mock.calls[1][0]).toContain('exclude=p1');
  });

  it('never says they prayed for everyone when they passed someone by', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply({ prayer: { id: 'p1' } }))
      .mockResolvedValueOnce(reply({ prayer: null, reason: 'all-prayed' }))
      .mockResolvedValue(reply({ prayer: { id: 'p1' } }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PrayByCategoryClient category="any" label="Any" lights={[]} signAs={null} />);
    fireEvent.click(await screen.findByText('skip'));
    const back = await screen.findByRole('button', { name: /go back to the ones you passed/i });
    expect(screen.getByText('Share a prayer')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Health' })).toBeTruthy();
    fireEvent.click(back);
    expect(screen.queryByText(/prayed for everyone/i)).toBeNull();
    await screen.findByText('guided');
    expect(fetchMock.mock.calls[2][0]).not.toContain('exclude');
  });
});
