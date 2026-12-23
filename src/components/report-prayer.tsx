'use client';

import { useState } from 'react';
import { Flag } from 'lucide-react';
import { submitReportAction } from '@/app/actions/report.actions';

const REASONS = [
  { value: 'spam', label: 'Spam' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'not_a_prayer', label: 'Not a prayer request' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'other', label: 'Other' },
];

export function ReportPrayer({ prayerId }: { prayerId: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');

  async function handleReport(reason: string) {
    setOpen(false);
    const formData = new FormData();
    formData.set('prayerId', prayerId);
    formData.set('reason', reason);
    const result = await submitReportAction(formData);
    setNote('error' in result ? result.error : 'Thanks for reporting');
  }

  if (note) return <span className="text-sm text-muted-foreground" role="status">{note}</span>;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 py-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Report this prayer"
      >
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        Report
      </button>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1 text-sm text-muted-foreground">
      <span>Why are you reporting this?</span>
      {REASONS.map(({ value, label }) => (
        <button key={value} type="button" onClick={() => handleReport(value)} className="py-1 hover:text-foreground">
          {label}
        </button>
      ))}
      <button type="button" onClick={() => setOpen(false)} className="py-1 hover:text-foreground">
        Cancel
      </button>
    </div>
  );
}
