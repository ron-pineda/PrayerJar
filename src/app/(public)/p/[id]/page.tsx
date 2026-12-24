import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { JesusInvitation } from '@/components/jesus-invitation';
import { ReportPrayer } from '@/components/report-prayer';
import { SharedPrayer } from '@/components/shared-prayer';
import { YourPrayer } from '@/components/your-prayer';
import { howAnswered } from '@/lib/answered-sky';
import { auth } from '@/lib/auth';
import { firstName } from '@/lib/first-name';
import { MAX_LIGHTS } from '@/lib/jar-layout';
import { hasPrivateLink } from '@/lib/private-link';
import { toPublicPrayer } from '@/lib/public-prayer';
import { PRAYER_CATEGORIES } from '@/lib/utils';
import { getJar } from '@/services/homepage.service';
import { ourBlobUrls } from '@/services/blob-cleanup';
import { getMessagesForAuthor } from '@/services/interaction.service';
import { getPublicPrayerById } from '@/services/prayer.service';
import { getLatestUpdate, getUpdates } from '@/services/your-prayer.service';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const prayer = await getPublicPrayerById(id);
  if (!prayer) return { title: 'Prayer Not Found' };

  const categoryLabel = PRAYER_CATEGORIES.find((c) => c.value === prayer.category)?.label;
  const truncatedContent = prayer.content.slice(0, 120);

  const ogUrl = prayer.status === 'answered'
    ? `/api/og/card/answered?text=${encodeURIComponent(truncatedContent)}&category=${encodeURIComponent(categoryLabel ?? '')}`
    : `/api/og/card/prayer?text=${encodeURIComponent(truncatedContent)}&category=${encodeURIComponent(categoryLabel ?? '')}&count=${prayer.prayerCount}`;

  return {
    robots: { index: false, follow: false },
    title: 'A Prayer Request | Prayer Jar',
    description: prayer.content.slice(0, 155),
    openGraph: {
      title: 'A Prayer Request | Prayer Jar',
      description: prayer.content.slice(0, 155),
      images: [{ url: ogUrl, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'A Prayer Request | Prayer Jar',
      description: prayer.content.slice(0, 155),
      images: [ogUrl],
    },
  };
}

export default async function SharedPrayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [row, session] = await Promise.all([getPublicPrayerById(id), auth()]);
  if (!row) notFound();

  const [video] = ourBlobUrls([row.videoUrl]);
  const userId = session?.user?.id;
  if (userId && userId === row.authorId) {
    const [messages, updates] = await Promise.all([getMessagesForAuthor(userId, row.id), getUpdates([row.id])]);
    return (
      <main className="mx-auto max-w-xl space-y-10 px-5 py-12">
        <YourPrayer
          only
          prayer={{ ...toPublicPrayer(row), displayName: row.displayName, audioUrl: row.audioUrl, testimony: howAnswered(row), videoUrl: video, isPublic: true }}
          updates={updates}
          messages={messages}
        />
        <JesusInvitation prayedFor={row.prayerCount > 0} />
        <Link href="/my-prayers" className="inline-block py-2 text-base underline underline-offset-4">All your prayers</Link>
      </main>
    );
  }

  const prayer = toPublicPrayer(row);
  const story = howAnswered(prayer);

  if (prayer.status === 'answered') {
    return (
      <main className="mx-auto max-w-xl space-y-8 px-5 py-12">
        <h1 className="text-balance break-words text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
          {prayer.displayName ? `${prayer.displayName}'s prayer was answered` : 'This prayer was answered'}
        </h1>
        <blockquote className="font-words whitespace-pre-wrap break-words text-2xl leading-relaxed">{prayer.content}</blockquote>
        {story && (
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">What happened</p>
            <p className="font-words whitespace-pre-wrap break-words text-lg leading-relaxed">{story}</p>
          </div>
        )}
        {prayer.imageUrl && (
          <div className="relative h-64 w-full">
            <Image src={prayer.imageUrl} alt="Shared with this prayer" fill sizes="(max-width: 640px) 100vw, 36rem" className="rounded-2xl object-cover" />
          </div>
        )}
        {video && <video controls src={video} className="w-full rounded-2xl" />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Button size="lg" className="h-12 px-6 text-base" render={<Link href="/pray" />}>Pray for someone</Button>
          <Link href="/praise-wall" className="py-3 text-base underline underline-offset-4">More answered prayers</Link>
        </div>
        <ReportPrayer prayerId={prayer.id} />
      </main>
    );
  }

  const [jar, update] = await Promise.all([getJar(MAX_LIGHTS), getLatestUpdate(prayer.id)]);
  return (
    <main>
      <SharedPrayer
        prayer={prayer}
        latestUpdate={update && { content: update.content, createdAt: update.createdAt.toISOString() }}
        canReceiveMessages={row.authorId !== null || hasPrivateLink(row.id)}
        lights={jar.lights}
        signAs={firstName(session?.user?.name)}
      />
    </main>
  );
}
