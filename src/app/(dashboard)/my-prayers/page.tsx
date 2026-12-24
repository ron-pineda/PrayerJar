import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { JesusInvitation } from '@/components/jesus-invitation';
import { YourPrayer } from '@/components/your-prayer';
import { auth } from '@/lib/auth';
import { howAnswered } from '@/lib/answered-sky';
import { ourBlobUrls } from '@/services/blob-cleanup';
import { getMessagesForAuthor } from '@/services/interaction.service';
import { getPrayersByAuthor } from '@/services/prayer.service';
import { getUpdates } from '@/services/your-prayer.service';

export const metadata: Metadata = { title: 'My Prayers | The Prayer Jar', robots: { index: false, follow: false } };

const PAGE = 'mx-auto max-w-xl px-5 py-12';
const TITLE = 'text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl';

export default async function MyPrayersPage() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return (
      <main className={`${PAGE} space-y-5`}>
        <h1 className={TITLE}>My prayers</h1>
        <p className="text-lg leading-relaxed">
          If you shared without an account, open the private link you saved. It is the only way back to that prayer.
        </p>
        <p className="text-lg leading-relaxed">If you have an account, sign in to see what people prayed for you.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Button size="lg" className="h-12 px-6 text-base" render={<Link href="/sign-in?callbackUrl=%2Fmy-prayers" />}>Sign in</Button>
          <Link href="/#share" className="py-3 text-base underline underline-offset-4">Share a prayer</Link>
        </div>
      </main>
    );
  }

  const [prayers, messages] = await Promise.all([getPrayersByAuthor(userId), getMessagesForAuthor(userId)]);
  const updates = await getUpdates(prayers.map((p) => p.id));

  if (prayers.length === 0) {
    return (
      <main className={`${PAGE} space-y-5`}>
        <h1 className={TITLE}>My prayers</h1>
        <p className="text-lg leading-relaxed">
          Nothing here yet. When you share a prayer, you&apos;ll see here how many people prayed and what they wrote to you.
        </p>
        <Button size="lg" className="h-12 px-6 text-base" render={<Link href="/#share" />}>Share a prayer</Button>
      </main>
    );
  }

  return (
    <main className={`${PAGE} space-y-12`}>
      <h1 className={TITLE}>My prayers</h1>
      <div className="space-y-14 [&>*+*]:border-t [&>*+*]:pt-14">
        {prayers.map((prayer) => (
          <YourPrayer
            key={prayer.id}
            prayer={{
              id: prayer.id, content: prayer.content, displayName: prayer.displayName, isAnonymous: prayer.isAnonymous,
              isUrgent: prayer.isUrgent, prayerCount: prayer.prayerCount, status: prayer.status, createdAt: prayer.createdAt,
              imageUrl: prayer.imageUrl, audioUrl: prayer.audioUrl, testimony: howAnswered(prayer), videoUrl: ourBlobUrls([prayer.videoUrl])[0], isPublic: prayer.isPublic, inGroup: prayer.groupId !== null,
            }}
            updates={updates.filter((u) => u.prayerId === prayer.id)}
            messages={messages.filter((m) => m.prayerId === prayer.id)}
          />
        ))}
      </div>
      <JesusInvitation prayedFor={prayers.some((p) => p.prayerCount > 0)} />
    </main>
  );
}
