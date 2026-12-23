import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ submit: vi.fn(), jar: vi.fn() }));
vi.mock('@/app/actions/prayer.actions', () => ({ submitPrayerAction: h.submit }));
vi.mock('./photo-upload', () => ({ PhotoUpload: () => null }));
vi.mock('./audio-recorder', () => ({ AudioRecorder: () => null }));
vi.mock('./jar-stage', () => ({ JarStage: (p: unknown) => { h.jar(p); return null; } }));

import { HomeShare } from './home-share';
import { SHARE_EVENT } from '@/lib/share-event';

const jar = () => h.jar.mock.lastCall![0] as { lights: number[]; mine: boolean; shared: number };
async function share() {
  const box = screen.getByLabelText(/prayer request/i) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: 'Please pray for my mom' } });
  await act(async () => { fireEvent.submit(box.form!); });
}

describe('HomeShare', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('gives a signed-out person their light and their private link', async () => {
    h.submit.mockResolvedValue({ success: true, prayerId: 'p1', showHelp: false, privatePath: '/yours/abc' });
    render(<HomeShare lights={[0, 1]} name={null} />);
    expect(jar()).toEqual({ lights: [0, 1], mine: false, shared: 0 });
    await share();
    expect(await screen.findByRole('heading', { name: /your prayer is in the jar/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy my private link/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /open my prayer/i }).getAttribute('href')).toBe('/yours/abc');
    expect(jar()).toEqual({ lights: [0, 1], mine: true, shared: 0 });
  });

  it('sends a signed-in person to My Prayers instead', async () => {
    h.submit.mockResolvedValue({ success: true, prayerId: 'p1', showHelp: false, privatePath: null });
    render(<HomeShare lights={[]} name="Maria" />);
    expect(screen.getByRole('heading', { name: /maria, what can we pray about/i })).toBeTruthy();
    await share();
    expect((await screen.findByRole('link', { name: /my prayers/i })).getAttribute('href')).toBe('/my-prayers');
    expect(screen.queryByText(/private link/i)).toBeNull();
  });

  it('opens a fresh form when Share is tapped again, and keeps the first light', async () => {
    h.submit.mockResolvedValue({ success: true, prayerId: 'p1', showHelp: false, privatePath: null });
    render(<HomeShare lights={[1]} name={null} />);
    await share();
    await screen.findByRole('heading', { name: /in the jar/i });
    await act(async () => { window.dispatchEvent(new Event(SHARE_EVENT)); });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/prayer request/i)));
    expect(jar()).toEqual({ lights: [1, 0], mine: false, shared: 1 });
  });
});
