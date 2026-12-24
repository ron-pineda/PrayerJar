import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { JesusInvitation } from '@/components/jesus-invitation';
import { TurnOnEmails } from '@/components/turn-on-emails';
import { YourPrayer } from '@/components/your-prayer';
import { auth } from '@/lib/auth';
import { howAnswered } from '@/lib/answered-sky';
import { isUuid } from '@/lib/uuid';
import { ourBlobUrls } from '@/services/blob-cleanup';
import { getEmailChoice } from '@/services/email-choice.service';
import { getMessagesForAuthor } from '@/services/interaction.service';
import { getPrayersByAuthor } from '@/services/prayer.service';
import { getUpdates } from '@/services/your-prayer.service';

export const metadata: Metadata = { title: 'My Prayers | The Prayer Jar', robots: { index: false, follow: false } };

const PAGE = 'mx-auto max-w-xl px-5 py-12';
const TITLE = 'text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl';

type Search = { update?: string | string[]; answered?: string | string[] };

export default async function MyPrayersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { update, answered } = await searchParams;
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    // Someone signed out who pressed a button in our email still ends up where it promised.
    const [what, id] = isUuid(update) ? ['update', update] : ['answered', answered];
    const back = isUuid(id) ? `/my-prayers?${what}=${id}` : '/my-prayers';
    return (
      <main className={`${PAGE} space-y-5`}>
        <h1 className={TITLE}>My prayers</h1>
        <p className="text-lg leading-relaxed">
          If you shared without an account, open the private link you saved. It is the only way back to that prayer.
        </p>
        <p className="text-lg leading-relaxed">If you have an account, sign in to see what people prayed for you.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Button size="lg" className="h-12 px-6 text-base" render={<Link href={`/sign-in?callbackUrl=${encodeURIComponent(back)}`} />}>Sign in</Button>
          <Link href="/#share" className="py-3 text-base underline underline-offset-4">Share a prayer</Link>
        </div>
      </main>
    );
  }

  const [prayers, messages, email] = await Promise.all([
    getPrayersByAuthor(userId), getMessagesForAuthor(userId), getEmailChoice(userId),
  ]);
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
      <div className="space-y-4">
        <h1 className={TITLE}>My prayers</h1>
        {!email.emails && <TurnOnEmails />}
      </div>
      <div className="space-y-14 [&>*+*]:border-t [&>*+*]:pt-14">
        {prayers.map((prayer) => (
          <YourPrayer
            key={prayer.id}
            begin={update === prayer.id ? 'update' : answered === prayer.id ? 'answer' : null}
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
