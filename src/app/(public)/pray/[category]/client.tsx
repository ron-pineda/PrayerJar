'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GuidedPrayer, type LatestUpdate } from '@/components/guided-prayer';
import { CategoryPicker } from '@/components/category-picker';
import { PrayerDialog } from '@/components/prayer-dialog';
import { Button } from '@/components/ui/button';
import type { PublicPrayer } from '@/lib/public-prayer';

/** Why there is no prayer to show. Only 'all-prayed' may thank the person (pj-s28-24). */
type NoPrayer = 'all-prayed' | 'empty' | 'error';
type Found = PublicPrayer & { canReceiveMessages: boolean; latestUpdate: LatestUpdate | null };

async function fetchRandomPrayer(category: string, urgent: string | undefined, seen: string[]): Promise<Found | NoPrayer> {
  const params = new URLSearchParams({ category });
  if (urgent) params.set('urgent', urgent);
  if (seen.length > 0) params.set('exclude', seen.join(','));
  const res = await fetch(`/api/v1/prayers/random?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) return 'error';
  const data = await res.json();
  if (data.prayer) return { ...data.prayer, canReceiveMessages: data.canReceiveMessages === true, latestUpdate: data.latestUpdate ?? null };
  return data.reason === 'all-prayed' ? 'all-prayed' : 'empty';
}

function narrowedTo(category: string, label: string, urgent?: string): string {
  if (category === 'any') return urgent ? 'Showing urgent prayers. Change' : 'Choose a topic to pray for';
  return `Showing ${urgent ? 'urgent ' : ''}${label} prayers. Change`;
}

export default function PrayByCategoryClient({
  category,
  label,
  urgent,
  lights: initialLights,
  signAs,
}: {
  category: string;
  label: string;
  urgent?: string;
  /** How many people prayed for each prayer in the jar. */
  lights: number[];
  /** The visitor's first name, if they are signed in. */
  signAs: string | null;
}) {
  const router = useRouter();
  const [prayer, setPrayer] = useState<Found | 'loading' | NoPrayer>('loading');
  const [lights, setLights] = useState(initialLights);
  const [turn, setTurn] = useState(0);
  const prayedFor = useRef<string[]>([]);
  const passed = useRef<string[]>([]);
  const [hasPassed, setHasPassed] = useState(false);

  useEffect(() => {
    let current = true;
    fetchRandomPrayer(category, urgent, [...prayedFor.current, ...passed.current])
      .catch(() => 'error' as const)
      .then((found) => { if (current) setPrayer(found); });
    return () => { current = false; };
  }, [category, urgent, turn]);

  function next() {
    setPrayer('loading');
    setTurn((n) => n + 1);
    window.scrollTo({ top: 0 });
  }

  function prayForAnother() {
    if (typeof prayer === 'object') {
      const { id, prayerCount } = prayer;
      prayedFor.current.push(id);
      // Keep the light they just warmed as warm as they left it.
      setLights((all) => {
        const at = all.indexOf(prayerCount);
        return all.map((count, n) => (n === at ? count + 1 : count));
      });
    }
    next();
  }

  function skip() {
    if (typeof prayer === 'object') passed.current.push(prayer.id);
    setHasPassed(true);
    next();
  }

  function goBack() {
    passed.current = [];
    setHasPassed(false);
    next();
  }

  if (prayer === 'loading') {
    return (
      <main className="mx-auto max-w-5xl px-5 py-20">
        <p role="status" className="text-lg text-muted-foreground">Finding someone to pray for…</p>
      </main>
    );
  }

  if (prayer === 'error') {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-lg font-medium">We couldn&apos;t load a prayer just now.</p>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <Button onClick={next}>Try again</Button>
      </main>
    );
  }

  if (prayer === 'all-prayed' && hasPassed) {
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-semibold">That&apos;s everyone else for now.</h1>
        <p className="text-muted-foreground">Would you like to pray for someone you passed?</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" onClick={goBack}>Go back to the ones you passed</Button>
          <PrayerDialog />
        </div>
        <div className="pt-6 text-left">
          <p className="text-muted-foreground">Or choose a topic:</p>
          <CategoryPicker urgentOnly={!!urgent} />
        </div>
      </main>
    );
  }

  if (prayer === 'all-prayed' || prayer === 'empty') {
    const allPrayed = prayer === 'all-prayed';
    const narrowed = category !== 'any' || !!urgent;
    const where = category === 'any' ? 'here' : `in ${label}`;
    // With the urgent filter on, others may still be waiting, so never say "everyone".
    const headline = urgent
      ? allPrayed
        ? `You've prayed for every urgent request ${where}. Thank you.`
        : `No one else has an urgent request ${where} right now.`
      : allPrayed
        ? `You've prayed for everyone ${where}. Thank you.`
        : `No one else is asking for prayer ${where} right now.`;
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-lg font-medium">{headline}</p>
        <p className="text-muted-foreground">
          New prayers will appear as people share them. Is there something we can pray about with you?
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <PrayerDialog />
          {narrowed && (
            <Button size="lg" variant="outline" onClick={() => router.push('/pray')}>
              {urgent ? 'See all requests' : 'Choose another category'}
            </Button>
          )}
        </div>
      </main>
    );
  }

  return (
    <main>
      <GuidedPrayer
        key={turn}
        prayer={prayer}
        latestUpdate={prayer.latestUpdate}
        canReceiveMessages={prayer.canReceiveMessages}
        onPrayForAnother={prayForAnother}
        onSkip={skip}
        lights={lights}
        signAs={signAs}
        takeFocus={turn > 0}
      />
      <details className="mx-auto max-w-5xl px-5 pb-12">
        <summary className="w-fit cursor-pointer py-2 text-base underline-offset-4 hover:underline">
          {narrowedTo(category, label, urgent)}
        </summary>
        <CategoryPicker urgentOnly={!!urgent} />
      </details>
    </main>
  );
}
