/**
 * Audit labels for the report queue (pj-s28-15).
 *
 * "Remove Content" (rejectContentAction) logged 'dismiss_report', the same
 * label as plain "Dismiss", so the audit table could not tell a removal from a
 * dismissal. It now logs 'hide_prayer' with a note. The keep-content buttons
 * keep their labels.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const inserted: Record<string, unknown>[] = [];
vi.mock('@/db', () => ({
  db: {
    insert: vi.fn(() => ({
      values: vi.fn(async (row: Record<string, unknown>) => {
        inserted.push(row);
      }),
    })),
  },
}));
vi.mock('@/lib/admin-auth', () => ({
  requireAdmin: vi.fn().mockResolvedValue({ email: 'admin@example.org' }),
}));
vi.mock('@/services/moderation.service', () => ({
  approveReport: vi.fn(),
  rejectContent: vi.fn(),
  dismissReport: vi.fn(),
}));
vi.mock('@/services/moderation-log.service', () => ({ acknowledgeLog: vi.fn() }));
vi.mock('@/services/contact.service', () => ({ markContactRead: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { approveReportAction, rejectContentAction, dismissReportAction } from './admin.actions';
import { rejectContent } from '@/services/moderation.service';

const REPORT = '00000000-0000-0000-0000-000000000001';

function form() {
  const fd = new FormData();
  fd.set('reportId', REPORT);
  return fd;
}

describe('report queue audit labels (pj-s28-15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inserted.length = 0;
  });

  it('Remove Content logs hide_prayer, not dismiss_report', async () => {
    await rejectContentAction(form());
    expect(rejectContent).toHaveBeenCalledWith(REPORT);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      action: 'hide_prayer',
      targetType: 'report',
      targetId: REPORT,
      notes: expect.stringContaining('remove_content'),
    });
  });

  it('Dismiss Report (Keep Content) still logs resolve_report', async () => {
    await approveReportAction(form());
    expect(inserted[0]).toMatchObject({ action: 'resolve_report', targetId: REPORT });
  });

  it('Dismiss still logs dismiss_report', async () => {
    await dismissReportAction(form());
    expect(inserted[0]).toMatchObject({ action: 'dismiss_report', targetId: REPORT });
  });
});
