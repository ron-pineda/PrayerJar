import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ share: vi.fn(), answer: vi.fn(), remove: vi.fn(), edit: vi.fn() }));
vi.mock('@/app/actions/your-prayer.actions', () => ({ shareUpdateAction: h.share, answerPrayerAction: h.answer, removeUpdateAction: h.remove }));
vi.mock('@/app/actions/lifecycle.actions', () => ({ updatePrayerAction: h.edit, deletePrayerAction: vi.fn() }));
vi.mock('@/app/actions/report.actions', () => ({ reportMessageAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { JesusInvitation } from './jesus-invitation';
import { YourPrayer, type OwnPrayer } from './your-prayer';

const prayer: OwnPrayer = {
  id: 'p1', content: 'Please pray for my mom', displayName: 'Maria', isAnonymous: false, isUrgent: false, prayerCount: 2,
  status: 'active', createdAt: new Date(), imageUrl: null, audioUrl: null, testimony: null, isPublic: true,
};
const letter = { id: 'm1', prayerId: 'p1', message: 'Lord, be near Maria.', from: 'Ruth', createdAt: new Date() };
const show = (extra: Partial<OwnPrayer> = {}, props = {}) => render(<YourPrayer prayer={{ ...prayer, ...extra }} updates={[]} messages={[letter]} {...props} />);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  h.share.mockResolvedValue({ success: true, showHelp: false });
  h.answer.mockResolvedValue({ success: true, showHelp: false });
});
afterEach(cleanup);

describe('your prayer', () => {
  it('leads with being prayed for, and shows what people wrote', () => {
    show();
    expect(screen.getByRole('heading', { name: '2 people have prayed for you' })).toBeTruthy();
    expect(screen.getByText('Lord, be near Maria.')).toBeTruthy();
    expect(screen.getByText('Ruth')).toBeTruthy();
  });

  it('shares how they are now', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Share how you are now' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'She is home' } });
    fireEvent.click(screen.getByRole('button', { name: 'Share it' }));
    expect(await screen.findByText(/people who pray for you can read it/i)).toBeTruthy();
    expect(h.share).toHaveBeenCalledWith({ prayerId: 'p1', privateKey: undefined }, 'She is home');
  });

  it('can be answered without writing anything', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'It was answered' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark it answered' }));
    expect(await screen.findByRole('heading', { name: 'Your prayer was answered' })).toBeTruthy();
    expect(h.answer).toHaveBeenCalledWith({ prayerId: 'p1', privateKey: undefined }, '', null);
    expect(screen.queryByRole('button', { name: 'It was answered' })).toBeNull();
  });

  it('keeps their words and shows help when they were not shared', async () => {
    h.share.mockResolvedValue({ success: false, error: 'Your words were not shared.', showHelp: true });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Share how you are now' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'my words' } });
    fireEvent.click(screen.getByRole('button', { name: 'Share it' }));
    expect(await screen.findByText(/call or text 988/i)).toBeTruthy();
    expect(screen.getByText(/your words were not shared\. an automatic check/i)).toBeTruthy();
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('my words');
  });

  it('offers nothing to share when other people cannot see it', () => {
    show({ isPublic: false });
    expect(screen.queryByRole('button', { name: 'Share how you are now' })).toBeNull();
    expect(screen.getByText(/other people can't see this prayer/i)).toBeTruthy();
  });
});

describe('a prayer shared only with a group', () => {
  it('never claims strangers can see it, and offers nothing that would not work', () => {
    show({ inGroup: true, prayerCount: 0 });
    expect(screen.getByText(/people in your group can see it/i)).toBeTruthy();
    expect(screen.queryByText(/shown first/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ask someone you know to pray' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share how you are now' })).toBeNull();
    expect(screen.getByRole('button', { name: 'It was answered' })).toBeTruthy();
  });
  it('is not said to join the public answered prayers', () => {
    show({ inGroup: true, status: 'answered' });
    expect(screen.queryByRole('link', { name: 'answered prayers' })).toBeNull();
  });
});

describe('keyboard focus stays with the prayer', () => {
  it('after sharing, after not now, and after taking an update back', async () => {
    h.remove.mockResolvedValue({ success: true, showHelp: false });
    const update = { id: 'u1', prayerId: 'p1', content: 'Better', createdAt: new Date() };
    render(<YourPrayer prayer={prayer} updates={[update]} messages={[]} />);
    const open = () => fireEvent.click(screen.getByRole('button', { name: 'Share how you are now' }));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(document.activeElement?.textContent).toBe('2 people have prayed for you');
    open();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'She is home' } });
    fireEvent.click(screen.getByRole('button', { name: 'Share it' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('status')));
    expect(screen.getByRole('status').textContent).toMatch(/^Shared/);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Removed.'));
    expect(document.activeElement).toBe(screen.getByRole('status'));
  });
});

describe('the invitation to Jesus', () => {
  it('waits until someone has prayed for them', () => {
    const { rerender } = render(<JesusInvitation prayedFor={false} />);
    expect(screen.queryByText(/because of Jesus/)).toBeNull();
    rerender(<JesusInvitation prayedFor />);
    expect(screen.getByRole('link', { name: 'Who is Jesus?' }).getAttribute('href')).toBe('/know-jesus');
  });

  it('never comes back once they say not now', () => {
    const first = render(<JesusInvitation prayedFor />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/because of Jesus/)).toBeNull();
    first.unmount();
    render(<JesusInvitation prayedFor />);
    expect(screen.queryByText(/because of Jesus/)).toBeNull();
  });

  it('is not shown after an edit that worried us, and their words are kept', async () => {
    h.edit.mockResolvedValue({ success: false, error: "Your change wasn't saved.", showHelp: true });
    render(<><YourPrayer prayer={prayer} updates={[]} messages={[]} /><JesusInvitation prayedFor /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByPlaceholderText('Your prayer request...'), { target: { value: 'new words' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/call or text 988/i)).toBeTruthy();
    expect(screen.queryByText(/because of Jesus/)).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect((await screen.findByPlaceholderText('Your prayer request...') as HTMLTextAreaElement).value).toBe('new words');
  });

  it('is not shown to someone who has just seen crisis help', async () => {
    h.share.mockResolvedValue({ success: true, showHelp: true });
    render(<><YourPrayer prayer={prayer} updates={[]} messages={[]} /><JesusInvitation prayedFor /></>);
    expect(screen.getByText(/because of Jesus/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Share how you are now' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'so tired' } });
    fireEvent.click(screen.getByRole('button', { name: 'Share it' }));
    await screen.findByText(/call or text 988/i);
    expect(screen.queryByText(/because of Jesus/)).toBeNull();
  });
});
