import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { PublicPrayer } from '@/lib/public-prayer';

const h = vi.hoisted(() => ({ pray: vi.fn(), message: vi.fn(), jar: vi.fn() }));
vi.mock('@/app/actions/interaction.actions', () => ({ prayForRequestAction: h.pray, addMessageAction: h.message }));
vi.mock('@/app/actions/report.actions', () => ({ submitReportAction: vi.fn() }));
vi.mock('./jar-stage', () => ({ JarStage: (p: unknown) => { h.jar(p); return null; } }));

import { GuidedPrayer } from './guided-prayer';

const prayer = { id: 'p1', content: 'Please pray for my mom', category: 'health', displayName: 'Maria', prayerCount: 0 } as PublicPrayer;
const iPrayed = () => screen.findByRole('button', { name: /i prayed/i });

describe('GuidedPrayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.pray.mockResolvedValue({ success: true, interactionId: 'i1' });
    h.message.mockResolvedValue({ success: true });
  });
  afterEach(cleanup);

  it('can be prayed for even when it has no verse', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    expect(await iPrayed()).toBeTruthy();
  });

  it('is about one person, by name, with the words of a verse', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    expect(screen.getByRole('heading', { name: 'Pray for Maria' })).toBeTruthy();
    expect(screen.getByText('Please pray for my mom')).toBeTruthy();
    expect(screen.getByText(/nobody has prayed for maria yet/i)).toBeTruthy();
    expect(screen.getByRole('figure').textContent!.length).toBeGreaterThan(40);
  });

  it('moves the reader to the new person, but leaves the first page load alone', () => {
    const first = render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0]} signAs={null} />);
    expect(document.activeElement).toBe(document.body);
    first.unmount();
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0]} signAs={null} takeFocus />);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Pray for Maria' }));
  });

  it('asks before leaving while their words are being checked, so crisis help is not lost', async () => {
    h.message.mockReturnValue(new Promise(() => {}));
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<><a href="/elsewhere">Health</a><GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0]} signAs={null} /></>);
    fireEvent.click(await iPrayed());
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'words' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    await screen.findByText('Sending…');
    fireEvent.click(screen.getByText('Health'));
    expect(ask).toHaveBeenCalled();
    ask.mockRestore();
  });

  it('shows how they are now, when they have said', () => {
    render(<GuidedPrayer prayer={prayer} latestUpdate={{ content: 'She is out of surgery', createdAt: new Date().toISOString() }} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0]} signAs={null} />);
    expect(screen.getByText('She is out of surgery')).toBeTruthy();
  });

  it('says "someone" when no name was given', async () => {
    render(<GuidedPrayer prayer={{ ...prayer, displayName: null }} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0]} signAs={null} />);
    expect(screen.getByRole('heading', { name: 'Pray for someone' })).toBeTruthy();
    fireEvent.click(await iPrayed());
    expect(await screen.findByText(/only the person who asked can read it/i)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/null|undefined/);
  });

  it('warms their own light, and shows it only once among the others', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3, 0]} signAs={null} />);
    expect(h.jar.mock.lastCall![0]).toMatchObject({ lights: [3, 0], mine: true, mineCount: 0, label: "Maria's light" });
    fireEvent.click(await iPrayed());
    await screen.findByRole('textbox');
    expect(h.jar.mock.lastCall![0]).toMatchObject({ mineCount: 1 });
  });

  it('offers a starting line, which they can change before sending', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0]} signAs={null} />);
    fireEvent.click(await iPrayed());
    fireEvent.click(await screen.findByRole('button', { name: /^lord, be near maria/i }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toMatch(/^Lord, be near Maria/);
    expect(h.message).not.toHaveBeenCalled();
  });

  it('signs with a first name only when signed in and wanted', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0]} signAs="Ruth" />);
    fireEvent.click(await iPrayed());
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Lord, be near her.' } });
    expect(screen.getByRole('switch', { name: /sign it from ruth/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    await screen.findByText(/your words were sent/i);
    expect((h.message.mock.calls[0][0] as FormData).get('isAnonymous')).toBe('false');
  });

  it('counts the prayer once, at "I prayed", and skipping adds nothing', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    fireEvent.click(await iPrayed());
    fireEvent.click(await screen.findByRole('button', { name: /not now/i }));
    expect(await screen.findByText(/thank you for praying for maria/i)).toBeTruthy();
    expect(h.pray).toHaveBeenCalledTimes(1);
    expect(h.message).not.toHaveBeenCalled();
    expect(screen.queryByText(/sent|delivered/i)).toBeNull();
  });

  it('sends the written prayer and only then says it was sent', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    fireEvent.click(await iPrayed());
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Lord, be near her.' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(await screen.findByText(/your words were sent/i)).toBeTruthy();
    expect(h.pray).toHaveBeenCalledTimes(1);
    expect((h.message.mock.calls[0][0] as FormData).get('interactionId')).toBe('i1');
  });

  it('does not offer to write when nobody could ever read it', async () => {
    render(<GuidedPrayer prayer={prayer} canReceiveMessages={false} onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    fireEvent.click(await iPrayed());
    expect(await screen.findByText(/thank you for praying for maria/i)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shows help when a refused message sounds like a crisis', async () => {
    h.message.mockResolvedValue({ success: false, error: "We couldn't send this message.", showHelp: true });
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    fireEvent.click(await iPrayed());
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'words' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(await screen.findByText(/your message was not sent/i)).toBeTruthy();
    expect(screen.getByText(/call or text 988/i)).toBeTruthy();
  });

  it('keeps their words on screen when the message is refused', async () => {
    h.message.mockResolvedValue({ success: false, error: 'Please leave out phone numbers.' });
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    fireEvent.click(await iPrayed());
    const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'call 555-123-4567' } });
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(await screen.findByText(/leave out phone numbers/i)).toBeTruthy();
    expect(box.value).toBe('call 555-123-4567');
  });

  it('can be tried again when the connection drops', async () => {
    h.pray.mockRejectedValueOnce(new Error('network'));
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    fireEvent.click(await iPrayed());
    expect(await screen.findByText(/could not reach/i)).toBeTruthy();
    fireEvent.click(await iPrayed());
    expect(await screen.findByRole('textbox')).toBeTruthy();
  });

  it('stays put and says so when the prayer could not be saved', async () => {
    h.pray.mockResolvedValue({ success: false, error: 'Something went wrong. Please try again.' });
    render(<GuidedPrayer prayer={prayer} canReceiveMessages onPrayForAnother={vi.fn()} lights={[0, 3]} signAs={null} />);
    fireEvent.click(await iPrayed());
    await waitFor(() => expect(screen.getByText(/something went wrong/i)).toBeTruthy());
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
