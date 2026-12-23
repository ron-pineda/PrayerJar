/* eslint-disable @next/next/no-html-link-for-pages -- plain links show exactly what the guard sees */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useLeaveGuard } from './use-leave-guard';

function Page({ message, onClick }: { message: string | null; onClick: (e: React.MouseEvent) => void }) {
  useLeaveGuard(message);
  return (
    <>
      <a href="/pray" onClick={onClick}>pray</a>
      <a href="/yours/abc" onClick={onClick}>mine</a>
      <a href="tel:988" onClick={onClick}>988</a>
      <a href="https://findahelpline.com" target="_blank" onClick={onClick}>help</a>
    </>
  );
}

describe('useLeaveGuard', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  const setup = (message: string | null, answer: boolean) => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(answer);
    const went = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(<Page message={message} onClick={went} />);
    return { ask, went };
  };

  it('asks before leaving, and stays when they say no', () => {
    const { ask, went } = setup('Not saved', false);
    fireEvent.click(screen.getByText('pray'));
    expect(ask).toHaveBeenCalledWith('Not saved');
    expect(went).not.toHaveBeenCalled();
  });

  it('lets them go when they say yes', () => {
    const { went } = setup('Not saved', true);
    fireEvent.click(screen.getByText('pray'));
    expect(went).toHaveBeenCalledTimes(1);
  });

  it('asks nothing when nothing is at risk', () => {
    const { ask, went } = setup(null, false);
    fireEvent.click(screen.getByText('pray'));
    expect(ask).not.toHaveBeenCalled();
    expect(went).toHaveBeenCalledTimes(1);
  });

  it('lets a crisis call start without a browser warning, then guards again', () => {
    vi.useFakeTimers();
    setup('Not saved', false);
    const warned = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(warned()).toBe(true);
    fireEvent.click(screen.getByText('988'));
    expect(warned()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(warned()).toBe(true);
    vi.useRealTimers();
  });

  it('never stands between someone and crisis help, or their own prayer', () => {
    const { ask, went } = setup('Not saved', false);
    for (const name of ['988', 'help', 'mine']) fireEvent.click(screen.getByText(name));
    expect(ask).not.toHaveBeenCalled();
    expect(went).toHaveBeenCalledTimes(3);
  });
});
