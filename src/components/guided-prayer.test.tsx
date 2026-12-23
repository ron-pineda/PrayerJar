import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { PublicPrayer } from '@/lib/public-prayer';

const h = vi.hoisted(() => ({ pray: vi.fn(), message: vi.fn() }));
vi.mock('@/app/actions/interaction.actions', () => ({ prayForRequestAction: h.pray, addMessageAction: h.message }));
vi.mock('@/app/actions/report.actions', () => ({ submitReportAction: vi.fn() }));
vi.mock('@/components/share-buttons', () => ({ ShareButtons: () => null }));

import { GuidedPrayer } from './guided-prayer';

const prayer = { id: 'p1', content: 'Please pray for my mom', suggestedVerse: null } as PublicPrayer;
const iPrayed = () => screen.findByRole('button', { name: /i prayed/i });

describe('GuidedPrayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.pray.mockResolvedValue({ success: true, interactionId: 'i1' });
    h.message.mockResolvedValue({ success: true });
  });
  afterEach(cleanup);

  it('can be prayed for even when it has no verse', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} />);
    expect(await iPrayed()).toBeTruthy();
  });

  it('counts the prayer once, at "I prayed", and skipping adds nothing', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} />);
    fireEvent.click(await iPrayed());
    fireEvent.click(await screen.findByRole('button', { name: /skip/i }));
    expect(await screen.findByText(/thank you for praying/i)).toBeTruthy();
    expect(h.pray).toHaveBeenCalledTimes(1);
    expect(h.message).not.toHaveBeenCalled();
    expect(screen.queryByText(/sent|delivered/i)).toBeNull();
  });

  it('sends the written prayer and only then says it was sent', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} />);
    fireEvent.click(await iPrayed());
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Lord, be near her.' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(await screen.findByText(/your words were sent/i)).toBeTruthy();
    expect(h.pray).toHaveBeenCalledTimes(1);
    expect((h.message.mock.calls[0][0] as FormData).get('interactionId')).toBe('i1');
  });

  it('does not offer to write when nobody could ever read it', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages={false} onPrayForAnother={vi.fn()} />);
    fireEvent.click(await iPrayed());
    expect(await screen.findByText(/thank you for praying/i)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows help when a refused message sounds like a crisis', async () => {
    h.message.mockResolvedValue({ success: false, error: "We couldn't send this message.", showHelp: true });
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} />);
    fireEvent.click(await iPrayed());
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'words' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(await screen.findByText(/your message was not sent/i)).toBeTruthy();
    expect(screen.getByText(/call or text 988/i)).toBeTruthy();
  });

  it('keeps their words on screen when the message is refused', async () => {
    h.message.mockResolvedValue({ success: false, error: 'Please leave out phone numbers.' });
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} />);
    fireEvent.click(await iPrayed());
    const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'call 555-123-4567' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(await screen.findByText(/leave out phone numbers/i)).toBeTruthy();
    expect(box.value).toBe('call 555-123-4567');
  });

  it('can be tried again when the connection drops', async () => {
    h.pray.mockRejectedValueOnce(new Error('network'));
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} />);
    fireEvent.click(await iPrayed());
    expect(await screen.findByText(/could not reach/i)).toBeTruthy();
    fireEvent.click(await iPrayed());
    expect(await screen.findByRole('textbox')).toBeTruthy();
  });

  it('stays put and says so when the prayer could not be saved', async () => {
    h.pray.mockResolvedValue({ success: false, error: 'Something went wrong. Please try again.' });
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} />);
    fireEvent.click(await iPrayed());
    await waitFor(() => expect(screen.getByText(/something went wrong/i)).toBeTruthy());
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
