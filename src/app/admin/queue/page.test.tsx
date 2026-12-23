import { it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { email: 'admin@example.invalid' } }) }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/app/actions/admin.actions', () => ({ approveReportAction: vi.fn(), rejectContentAction: vi.fn(), dismissReportAction: vi.fn() }));
vi.mock('@/services/interaction.service', () => ({ getReportedMessage: vi.fn() }));
vi.mock('@/services/moderation.service', () => ({ getPendingReports: vi.fn().mockResolvedValue([{ id: 'r1', prayerId: 'p1', interactionId: null, reason: 'other' }]) }));
vi.mock('@/services/prayer.service', () => ({ getPrayerById: vi.fn().mockResolvedValue({ id: 'p1', content: 'the prayer', testimony: 'the answer', testimonyStory: 'the story' }) }));
vi.mock('@/services/your-prayer.service', () => ({ getUpdates: vi.fn().mockResolvedValue([{ id: 'u1', prayerId: 'p1', content: 'the update' }]) }));

import AdminQueuePage from './page';

it('a moderator sees everything the public can see on a reported prayer', async () => {
  vi.stubEnv('ADMIN_EMAILS', 'admin@example.invalid');
  const html = renderToStaticMarkup(await AdminQueuePage());
  for (const words of ['the prayer', 'the answer', 'the story', 'the update']) expect(html).toContain(words);
});
