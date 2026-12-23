'use client';

import { useState } from 'react';
import { deletePrivatePrayerAction } from '@/app/actions/private-prayer.actions';
import { Button } from '@/components/ui/button';
import { orUnreachable } from '@/lib/reach';

export function DeletePrivatePrayer({ privateKey }: { privateKey: string }) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setPending(true);
    setError('');
    const result = await orUnreachable(deletePrivatePrayerAction(privateKey));
    if (result.success) {
      // Replace, so Back does not return to a link that no longer opens.
      window.location.replace('/');
      return;
    }
    setPending(false);
    setError(result.error);
  }

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="py-2 text-base underline underline-offset-4">
        Delete my prayer
      </button>
    );
  }
  return (
    <div className="space-y-3">
      <p>Delete this prayer and every message written for you? This can&apos;t be undone.</p>
      <div className="flex gap-3">
        <Button type="button" variant="destructive" size="lg" className="h-12 px-5 text-base" disabled={pending} onClick={remove}>
          {pending ? 'Deleting…' : 'Delete my prayer'}
        </Button>
        <Button type="button" variant="outline" size="lg" className="h-12 px-5 text-base" disabled={pending} onClick={() => setAsking(false)}>
          Keep it
        </Button>
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}
