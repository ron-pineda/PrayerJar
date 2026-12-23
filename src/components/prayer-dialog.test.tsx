import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/actions/prayer.actions', () => ({ submitPrayerAction: h.submit }));
vi.mock('./photo-upload', () => ({ PhotoUpload: () => null }));
vi.mock('./audio-recorder', () => ({ AudioRecorder: () => null }));

import { PrayerDialog } from './prayer-dialog';

describe('PrayerDialog', () => {
  afterEach(cleanup);

  it('cannot be closed while a prayer is being checked, so crisis help is never lost', async () => {
    let finish!: (v: unknown) => void;
    h.submit.mockReturnValue(new Promise((r) => { finish = r; }));
    render(<PrayerDialog />);
    fireEvent.click(screen.getByRole('button', { name: /share a prayer/i }));
    const box = (await screen.findByLabelText(/prayer request/i, { selector: 'textarea' })) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'I do not know how to go on' } });
    fireEvent.submit(box.form!);
    fireEvent.click(screen.getByRole('button', { name: /^close$/i }));
    await act(async () => finish({ success: false, error: 'selfHarm', selfHarm: true }));
    expect(await screen.findByText(/was not posted/i)).toBeTruthy();
  });

  it('warns before closing over a private link nobody has saved', async () => {
    h.submit.mockResolvedValue({ success: true, prayerId: 'p1', showHelp: false, privatePath: '/yours/k' });
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<PrayerDialog />);
    fireEvent.click(screen.getByRole('button', { name: /share a prayer/i }));
    const box = (await screen.findByLabelText(/prayer request/i, { selector: 'textarea' })) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'help me' } });
    await act(async () => { fireEvent.submit(box.form!); });
    await screen.findByRole('button', { name: /copy my private link/i });
    fireEvent.click(screen.getByRole('button', { name: /^close$/i }));
    expect(ask).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /copy my private link/i })).toBeTruthy();
    ask.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: /^close$/i }));
    expect(screen.queryByRole('button', { name: /copy my private link/i })).toBeNull();
  });
});
