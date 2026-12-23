import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { DeletePrivatePrayer } from '@/components/delete-private-prayer';
import { JesusInvitation } from '@/components/jesus-invitation';
import { PrivateLinkBox } from '@/components/private-link-box';
import { YourPrayer } from '@/components/your-prayer';
import { privateLinkPath, readPrivateKey } from '@/lib/private-link';
import { getMessagesForPrivatePrayer } from '@/services/interaction.service';
import { getPrivatePrayer } from '@/services/prayer.service';
import { getUpdates } from '@/services/your-prayer.service';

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

  const [messages, updates] = await Promise.all([getMessagesForPrivatePrayer(prayer.id), getUpdates([prayer.id])]);

  return (
    <main className="mx-auto max-w-xl space-y-10 px-5 py-12">
      <YourPrayer only prayer={prayer} updates={updates} messages={messages} privateKey={key} />
      <JesusInvitation prayedFor={prayer.prayerCount > 0} />
      <section className="space-y-3 border-t pt-8">
        <PrivateLinkBox path={privateLinkPath(prayer.id)!} />
        <DeletePrivatePrayer privateKey={key} />
      </section>
    </main>
  );
}
