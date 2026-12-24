'use client';

import { useState } from 'react';
import { turnOnEmailsAction } from '@/app/actions/settings.actions';
import { orUnreachable } from '@/lib/reach';

/** For accounts whose emails are off: they would not hear that someone prayed. Asking, never assuming. */
export function TurnOnEmails() {
  const [state, setState] = useState<'ask' | 'sending' | 'done'>('ask');
  const [error, setError] = useState('');

  async function turnOn() {
    setState('sending');
    setError('');
    const result = await orUnreachable(turnOnEmailsAction());
    if (!result.success) setError(result.error);
    setState(result.success ? 'done' : 'ask');
  }

  return (
    <div className="text-base leading-relaxed text-muted-foreground">
      <p role="status">
        {state === 'done' ? "Emails are on. We'll tell you when someone first prays for something you share, and when someone writes to you." : 'Your emails are off, so you only see here when someone prays for you or writes to you.'}
      </p>
      {state !== 'done' && (
        <button type="button" disabled={state === 'sending'} onClick={turnOn} className="py-2 text-foreground underline underline-offset-4 disabled:opacity-50">
          Turn on emails
        </button>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}
