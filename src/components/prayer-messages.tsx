'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { reportMessageAction } from '@/app/actions/report.actions';
import type { AuthorMessage } from '@/services/interaction.service';

/** What people wrote after praying. Rendered only for the prayer's author, or whoever holds its private link. */
export function PrayerMessages({ messages, privateKey }: { messages: AuthorMessage[]; privateKey?: string }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const visible = messages.filter((m) => !hidden.includes(m.id));
  if (visible.length === 0) return null;

  async function report(id: string) {
    const result = await reportMessageAction(id, privateKey);
    if ('error' in result) {
      toast.error(result.error);
      return;
    }
    setHidden((ids) => [...ids, id]);
    toast('Hidden and reported. Thank you.');
  }

  return (
    <section aria-label="Messages from people who prayed" className="space-y-3 border-t pt-4">
      <p className="text-sm font-medium">From people who prayed for you</p>
      <ul className="space-y-3">
        {visible.map((m) => (
          <li key={m.id} className="rounded-lg bg-amber-50/70 dark:bg-amber-950/25 p-4">
            <p className="font-words text-lg leading-relaxed whitespace-pre-wrap break-words">{m.message}</p>
            <div className="mt-2 flex items-center justify-between text-sm text-muted-foreground">
              <span>{m.from ?? 'Someone who prayed for you'}</span>
              <button type="button" onClick={() => report(m.id)} className="px-2 py-1 underline-offset-4 hover:underline">
                Report
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
