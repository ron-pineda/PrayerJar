'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { stopEmailsAction } from '@/app/actions/settings.actions';
import { Button } from '@/components/ui/button';
import { orUnreachable } from '@/lib/reach';

export function StopEmails({ stopKey }: { stopKey: string }) {
  const [state, setState] = useState<'ask' | 'sending' | 'done'>('ask');
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const done = state === 'done';

  useEffect(() => {
    if (done) heading.current?.focus();
  }, [done]);

  async function stop() {
    setState('sending');
    setError('');
    const result = await orUnreachable(stopEmailsAction(stopKey));
    if (!result.success) setError(result.error);
    setState(result.success ? 'done' : 'ask');
  }

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight outline-none">
        {done ? 'Prayer emails are off' : 'Stop emails from Prayer Jar?'}
      </h1>
      {done ? (
        <p className="text-lg leading-relaxed">
          You can still see who prayed for you on{' '}
          <Link href="/my-prayers" className="underline underline-offset-4">My prayers</Link>. To turn emails back on, go to{' '}
          <Link href="/settings" className="underline underline-offset-4">Settings</Link>.
        </p>
      ) : (
        <>
          <p className="text-lg leading-relaxed">
            We won&apos;t email you when someone prays for you or writes to you. You will still get a sign-in link when you ask for one.
          </p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button size="lg" className="h-12 px-6 text-base" disabled={state === 'sending'} onClick={stop}>
            {state === 'sending' ? 'Stopping…' : 'Stop emails'}
          </Button>
        </>
      )}
    </>
  );
}
