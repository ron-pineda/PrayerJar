import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { DeletePrivatePrayer } from '@/components/delete-private-prayer';
import { PrayerMessages } from '@/components/prayer-messages';
import { PrivateLinkBox } from '@/components/private-link-box';
import { privateLinkPath, readPrivateKey } from '@/lib/private-link';
import { getMessagesForPrivatePrayer } from '@/services/interaction.service';
import { getPrivatePrayer } from '@/services/prayer.service';

// The address is the key, so it must not reach search engines or other sites.
export const metadata: Metadata = {
  title: 'Your prayer | Prayer Jar',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function YourPrayerPage({ params }: { params: Promise<{ key: string }> }) {
  const key = decodeURIComponent((await params).key);
  const id = readPrivateKey(key);
  const prayer = id ? await getPrivatePrayer(id) : null;

  if (!prayer) {
    return (
      <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
        <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight">We can&apos;t find that prayer</h1>
        <p className="text-lg leading-relaxed">
          Check that the whole link was copied. If the prayer was deleted, it is gone for good.
        </p>
        <Button size="lg" className="h-12 px-6 text-base" render={<Link href="/#share" />}>Share a prayer</Button>
      </main>
    );
  }

  const messages = await getMessagesForPrivatePrayer(prayer.id);
  const count = prayer.prayerCount;

  return (
    <main className="mx-auto max-w-xl space-y-8 px-5 py-12">
      <header className="space-y-3">
        <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
          {count === 0 ? 'Your prayer is in the jar' : `${count} ${count === 1 ? 'person has' : 'people have'} prayed for you`}
        </h1>
        {!prayer.isPublic ? (
          <p className="text-lg leading-relaxed">Other people can&apos;t see this prayer right now.</p>
        ) : count === 0 ? (
          <p className="text-lg leading-relaxed">Nobody has prayed for it yet. Prayers like yours are shown first to people who come to pray.</p>
        ) : null}
      </header>

      <blockquote className="font-words whitespace-pre-wrap break-words text-2xl leading-relaxed">{prayer.content}</blockquote>

      <PrayerMessages messages={messages} privateKey={key} />

      <section className="space-y-3 border-t pt-8">
        <PrivateLinkBox path={privateLinkPath(prayer.id)!} />
        <DeletePrivatePrayer privateKey={key} />
      </section>
    </main>
  );
}
