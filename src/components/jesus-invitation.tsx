'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { closeInvitation, mayInvite, onInvitationChange } from '@/lib/invitation';

/** One quiet line, only after someone has prayed for them. Never a condition, never repeated. */
export function JesusInvitation({ prayedFor }: { prayedFor: boolean }) {
  const allowed = useSyncExternalStore(onInvitationChange, mayInvite, () => false);
  if (!prayedFor || !allowed) return null;

  return (
    <aside aria-label="About Jesus" className="space-y-2 rounded-2xl bg-card p-6">
      <p className="text-lg leading-relaxed">
        People here pray because of Jesus. Would you like to know more about Him?
      </p>
      <div className="flex flex-wrap gap-x-6">
        <Link href="/know-jesus" onClick={closeInvitation} className="py-2 text-base underline underline-offset-4">
          Who is Jesus?
        </Link>
        <button type="button" onClick={closeInvitation} className="py-2 text-base text-muted-foreground underline-offset-4 hover:underline">
          Not now
        </button>
      </div>
    </aside>
  );
}
