import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock('@/app/actions/prayer.actions', () => ({ submitPrayerAction: h.submit }));
vi.mock('./photo-upload', () => ({ PhotoUpload: () => null }));
vi.mock('./audio-recorder', () => ({ AudioRecorder: () => null }));

import { PrayerForm } from './prayer-form';

const WORDS = 'I do not know how to go on';
const share = () => {
  const box = screen.getByLabelText(/prayer request/i) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: WORDS } });
  fireEvent.submit(box.form!);
  return box;
};

describe('PrayerForm crisis help', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('is one tap away before anything is typed, with no AI involved', async () => {
    render(<PrayerForm />);
    fireEvent.click(screen.getByRole('button', { name: /in crisis\? get help now/i }));
    expect(await screen.findByText(/call or text 988/i)).toBeTruthy();
    expect(screen.queryByText(/not posted|prayer is in the jar/i)).toBeNull();
    expect(h.submit).not.toHaveBeenCalled();
  });

  it('says plainly when the prayer was not posted, and keeps the words', async () => {
    h.submit.mockResolvedValue({ success: false, error: 'selfHarm', selfHarm: true });
    const onSuccess = vi.fn();
    render(<PrayerForm onSuccess={onSuccess} />);
    const box = share();
    expect(await screen.findByText(/was not posted/i)).toBeTruthy();
    expect(screen.queryByText(/has been received/i)).toBeNull();
    expect(box.value).toBe(WORDS);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('shows help for a posted prayer too, and finishes only after it is closed', async () => {
    h.submit.mockResolvedValue({ success: true, prayerId: 'p1', showHelp: true, privatePath: '/yours/k' });
    const onSuccess = vi.fn();
    render(<PrayerForm onSuccess={onSuccess} />);
    share();
    expect(await screen.findByText(/your prayer is in the jar/i)).toBeTruthy();
    expect(onSuccess).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: /^close$/i })[0]);
    expect(onSuccess).toHaveBeenCalledWith('p1', '/yours/k');
  });

  it('never takes open help away because the prayer finished posting', async () => {
    let finish!: (v: unknown) => void;
    h.submit.mockReturnValue(new Promise((r) => { finish = r; }));
    const onSuccess = vi.fn();
    render(<PrayerForm onSuccess={onSuccess} />);
    share();
    fireEvent.click(screen.getByRole('button', { name: /in crisis/i }));
    await screen.findByText(/call or text 988/i);
    await act(async () => finish({ success: true, prayerId: 'p1', showHelp: false, privatePath: null }));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.getByText(/call or text 988/i)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /^close$/i })[0]);
    expect(onSuccess).toHaveBeenCalledWith('p1', null);
  });

  it('says so, keeps the words and lets go when the connection drops', async () => {
    h.submit.mockRejectedValue(new Error('network'));
    const pending = vi.fn();
    render(<PrayerForm onPendingChange={pending} />);
    const box = share();
    expect(await screen.findByText(/could not reach/i)).toBeTruthy();
    expect(box.value).toBe(WORDS);
    expect(pending).toHaveBeenLastCalledWith(false);
  });

  it('asks what to call them, and it can be left empty', async () => {
    h.submit.mockResolvedValue({ success: true, prayerId: 'p1', showHelp: false, privatePath: null });
    render(<PrayerForm />);
    fireEvent.change(screen.getByLabelText(/what should we call you/i), { target: { value: 'Maria' } });
    share();
    await vi.waitFor(() => expect(h.submit).toHaveBeenCalled());
    expect((h.submit.mock.calls[0][0] as FormData).get('displayName')).toBe('Maria');
  });

  it('lets someone say very little', () => {
    render(<PrayerForm />);
    expect((screen.getByLabelText(/prayer request/i) as HTMLTextAreaElement).minLength).toBeLessThanOrEqual(3);
  });

  it('gives the right text line for the UK', async () => {
    render(<PrayerForm />);
    fireEvent.click(screen.getByRole('button', { name: /in crisis/i }));
    expect(await screen.findByText(/85258/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/US & UK/);
  });
});
