import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => h.path }));
import { FeedbackWidget } from './feedback-widget';

afterEach(cleanup);

describe('the feedback button never covers what people wrote', () => {
  it.each(['/', '/pray', '/pray/health', '/yours/key', '/unsubscribe/key', '/my-prayers', '/p/abc', '/praise-wall'])('hidden on %s', (path) => {
    h.path = path;
    render(<FeedbackWidget />);
    expect(screen.queryByRole('button', { name: /feedback/i })).toBeNull();
  });
  it.each(['/about', '/press', '/give'])('shown on %s', (path) => {
    h.path = path;
    render(<FeedbackWidget />);
    expect(screen.getByRole('button', { name: /feedback/i })).toBeTruthy();
  });
});
