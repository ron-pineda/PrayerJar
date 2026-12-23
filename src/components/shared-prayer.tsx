'use client';

import { useRouter } from 'next/navigation';
import { GuidedPrayer } from './guided-prayer';

/** Someone opened a link to one prayer. The same screen as Pray, for this person. */
export function SharedPrayer(props: Omit<React.ComponentProps<typeof GuidedPrayer>, 'onPrayForAnother' | 'onSkip' | 'takeFocus'>) {
  const router = useRouter();
  return <GuidedPrayer {...props} onPrayForAnother={() => router.push('/pray')} />;
}
