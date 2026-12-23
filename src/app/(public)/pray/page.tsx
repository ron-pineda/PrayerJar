import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { firstName } from '@/lib/first-name';
import { MAX_LIGHTS } from '@/lib/jar-layout';
import { getJar } from '@/services/homepage.service';
import PrayClient from './[category]/client';

export const metadata: Metadata = {
  title: 'Pray for Someone | The Prayer Jar',
  description:
    'Pray for a real person right now. PrayerJar shows you one prayer request at a time — you do not need an account to pray for someone.',
};

/** Straight to a person who needs prayer. Topics are a choice, not a step. */
export default async function PrayPage({ searchParams }: { searchParams: Promise<{ urgent?: string }> }) {
  const { urgent } = await searchParams;
  const [session, jar] = await Promise.all([auth(), getJar(MAX_LIGHTS)]);
  const urgentOnly = urgent === '1' ? '1' : undefined;

  return (
    <PrayClient
      key={urgentOnly ?? 'all'}
      category="any"
      label="Any"
      urgent={urgentOnly}
      lights={jar.lights}
      signAs={firstName(session?.user?.name)}
    />
  );
}
