'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PrivateLinkBox } from './private-link-box';

/** What someone sees once their prayer is posted. */
export function PrayerKept({
  privatePath,
  onSaved,
  as: Heading = 'h1',
}: {
  privatePath: string | null;
  /** They copied their private link. */
  onSaved?: () => void;
  as?: 'h1' | 'h2';
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The form they were in is gone, so tell screen readers where they are now.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  return (
    <div className="space-y-5">
      <Heading ref={heading} tabIndex={-1} className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight outline-none sm:text-5xl">
        Your prayer is in the jar
      </Heading>
      <p className="text-lg leading-relaxed">People who come here to pray can see it now.</p>
      {privatePath ? (
        <>
          <PrivateLinkBox path={privatePath} onSaved={onSaved} />
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-base">
            <Link href={privatePath} prefetch={false} className="py-2 underline underline-offset-4">Open my prayer</Link>
            <Link href="/pray" className="py-2 underline underline-offset-4">Pray for someone else</Link>
          </div>
        </>
      ) : (
        <>
          <p className="leading-relaxed text-muted-foreground">
            What people write for you will be in{' '}
            <Link href="/my-prayers" className="text-foreground underline underline-offset-4">My Prayers</Link>.
          </p>
          <Button size="lg" className="h-12 px-6 text-base" render={<Link href="/pray" />}>Pray for someone else</Button>
        </>
      )}
    </div>
  );
}
