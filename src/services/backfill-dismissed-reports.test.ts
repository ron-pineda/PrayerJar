/**
 * Unit test for scripts/backfill-dismissed-reports.mjs (pj-s28-16).
 *
 * Only the pure classifier is exercised. The neon driver is mocked to throw,
 * and the script runs main() only when executed directly, so importing it
 * here cannot reach a database.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@neondatabase/serverless', () => ({
  neon: () => {
    throw new Error('unit test must not connect to a database');
  },
}));

import { classifyReviewed } from '../../scripts/backfill-dismissed-reports.mjs';

type Row = {
  id: string;
  prayer_id: string | null;
  interaction_id: string | null;
  prayer_status: string | null;
  interaction_has_message: boolean | null;
  audit_action: string | null;
};

const row = (over: Partial<Row>): Row => ({
  id: 'r',
  prayer_id: 'p',
  interaction_id: null,
  prayer_status: 'active',
  interaction_has_message: null,
  audit_action: null,
  ...over,
});

const ids = (rows: Row[]) => rows.map((r) => r.id);

describe('classifyReviewed (pj-s28-16)', () => {
  it("treats 'resolve_report' (Keep Content) as kept, whatever the prayer's status", () => {
    const out = classifyReviewed([
      row({ id: 'k1', audit_action: 'resolve_report' }),
      row({ id: 'k2', audit_action: 'resolve_report', prayer_status: 'expired' }),
    ]);
    expect(ids(out.keptAudited)).toEqual(['k1', 'k2']);
    expect(out.removedAudited).toHaveLength(0);
  });

  it("treats the old mislabelled 'dismiss_report' and the new 'hide_prayer' as removed", () => {
    // Plain Dismiss wrote 'dismissed', never 'reviewed', so on a reviewed
    // report 'dismiss_report' can only be Remove Content. Even if the author
    // renewed it back to active, it stays removed.
    const out = classifyReviewed([
      row({ id: 'x1', audit_action: 'dismiss_report', prayer_status: 'expired' }),
      row({ id: 'x2', audit_action: 'dismiss_report', prayer_status: 'active' }),
      row({ id: 'x3', audit_action: 'hide_prayer', prayer_status: 'expired' }),
    ]);
    expect(ids(out.removedAudited)).toEqual(['x1', 'x2', 'x3']);
    expect(out.keptAudited).toHaveLength(0);
    expect(out.unauditedLikelyKept).toHaveLength(0);
  });

  it('splits unaudited reports by whether the content is still up', () => {
    const out = classifyReviewed([
      row({ id: 'u-active', prayer_status: 'active' }),
      row({ id: 'u-answered', prayer_status: 'answered' }),
      row({ id: 'u-expired', prayer_status: 'expired' }),
      row({ id: 'u-deleted-prayer', prayer_id: null, prayer_status: null }),
      row({ id: 'u-msg', prayer_id: null, interaction_id: 'i1', interaction_has_message: true }),
      row({ id: 'u-msg-cleared', prayer_id: null, interaction_id: 'i2', interaction_has_message: false }),
    ]);
    expect(ids(out.unauditedLikelyKept)).toEqual(['u-active', 'u-answered', 'u-msg']);
    expect(ids(out.unauditedLeft)).toEqual(['u-expired', 'u-deleted-prayer', 'u-msg-cleared']);
    expect(out.keptAudited).toHaveLength(0);
  });

  it('ignores unrelated audit actions and falls back to content state', () => {
    const out = classifyReviewed([row({ id: 'o1', audit_action: 'mark_feedback_read', prayer_status: 'expired' })]);
    expect(ids(out.unauditedLeft)).toEqual(['o1']);
  });
});
