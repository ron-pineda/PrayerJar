'use client';

import { useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { GuidedPrayer } from '@/components/guided-prayer';
import { PrayerDialog } from '@/components/prayer-dialog';
import { Button } from '@/components/ui/button';
import type { PublicPrayer } from '@/lib/public-prayer';

/** Why there is no prayer to show. Only 'all-prayed' may thank the person (pj-s28-24). */
type NoPrayer = 'all-prayed' | 'empty' | 'error';
type Found = PublicPrayer & { canReceiveMessages: boolean };

async function fetchRandomPrayer(category: string, urgent: string | undefined, prayedFor: string[]): Promise<Found | NoPrayer> {
  const params = new URLSearchParams({ category });
  if (urgent) params.set('urgent', urgent);
  if (prayedFor.length > 0) params.set('exclude', prayedFor.join(','));
  const res = await fetch(`/api/v1/prayers/random?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) return 'error';
  const data = await res.json();
  if (data.prayer) return { ...data.prayer, canReceiveMessages: data.canReceiveMessages === true };
  return data.reason === 'all-prayed' ? 'all-prayed' : 'empty';
}

export default function PrayByCategoryClient({
  category,
  label,
  urgent,
}: {
  category: string;
  label: string;
  urgent?: string;
}) {
  const router = useRouter();
  const [prayer, setPrayer] = useState<Found | 'loading' | NoPrayer>('loading');
  const [fetchKey, setFetchKey] = useState(0);
  const prayedFor = useRef<string[]>([]);

  const PrayerLoader = useCallback(() => {
    if (prayer === 'loading') {
      fetchRandomPrayer(category, urgent, prayedFor.current)
        .then(setPrayer)
        .catch(() => setPrayer('error'));
    }
    return null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey]);

  function loadAnother() {
    if (typeof prayer === 'object') prayedFor.current.push(prayer.id);
    setPrayer('loading');
    setFetchKey((k) => k + 1);
  }

  if (prayer === 'loading') {
    return (
      <>
        <PrayerLoader />
        <div className="max-w-xl mx-auto px-4 py-20 text-center">
          <p className="text-muted-foreground animate-pulse">Finding a prayer request...</p>
        </div>
      </>
    );
  }

  if (prayer === 'error') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-lg font-medium">We couldn&apos;t load a prayer just now.</p>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <Button onClick={loadAnother}>Try again</Button>
      </div>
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
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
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
      </div>
    );
  }

  return (
    <main className="max-w-xl mx-auto px-4 py-12">
      <GuidedPrayer
        prayer={prayer}
        canReceiveMessages={prayer.canReceiveMessages}
        onPrayForAnother={loadAnother}
      />
      <div className="mt-6 text-center">
        <Button variant="ghost" onClick={() => router.push('/pray')}>
          Change Category
        </Button>
      </div>
    </main>
  );
}
