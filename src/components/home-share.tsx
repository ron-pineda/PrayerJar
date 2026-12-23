'use client';

import { useEffect, useState } from 'react';
import { SHARE_EVENT } from '@/lib/share-event';
import { JarStage } from './jar-stage';
import { PrayerForm } from './prayer-form';
import { PrayerKept } from './prayer-kept';
import { LINK_NOT_SAVED, STILL_SENDING, useLeaveGuard } from './use-leave-guard';

function focusForm() {
  document.getElementById('content')?.focus();
}

export function HomeShare({
  lights,
  name,
  children,
}: {
  /** How many people prayed for each prayer in the jar. */
  lights: number[];
  name: string | null;
  /** Sits under the jar. */
  children?: React.ReactNode;
}) {
  // Kept from the first render: posting refreshes the page, and the new prayer
  // must not appear twice, once as theirs and once as one of the others.
  const [jar, setJar] = useState({ lights, mine: false, shared: 0 });
  const [kept, setKept] = useState<{ privatePath: string | null } | null>(null);
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState(false);
  useLeaveGuard(sending ? STILL_SENDING : kept?.privatePath && !saved ? LINK_NOT_SAVED : null);

  useEffect(() => {
    if (window.location.hash === '#share') focusForm();
    function onShare() {
      setKept(null);
      setJar((j) => (j.mine ? { lights: [...j.lights, 0], mine: false, shared: j.shared + 1 } : j));
      window.scrollTo({ top: 0 });
      // After the form is back on the page.
      setTimeout(focusForm);
    }
    window.addEventListener(SHARE_EVENT, onShare);
    return () => window.removeEventListener(SHARE_EVENT, onShare);
  }, []);

  function onSuccess(_id: string, privatePath: string | null) {
    setSaved(false);
    setKept({ privatePath });
    setJar((j) => ({ ...j, mine: true }));
    window.scrollTo({ top: 0 });
  }

  return (
    <section id="share" className="mx-auto grid max-w-5xl items-center gap-x-10 px-5 pt-8 lg:min-h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:pt-0">
      <div>
        {kept ? (
          <PrayerKept privatePath={kept.privatePath} onSaved={() => setSaved(true)} />
        ) : (
          <div className="space-y-5">
            <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
              {name ? `${name}, what can we pray about with you?` : 'What can we pray about with you?'}
            </h1>
            <PrayerForm onSuccess={onSuccess} onPendingChange={setSending} />
          </div>
        )}
      </div>
      <div className="flex flex-col items-center pb-10">
        <JarStage lights={jar.lights} mine={jar.mine} shared={jar.shared} />
        {children}
      </div>
    </section>
  );
}
