import type { Metadata } from 'next';
import Image from 'next/image';
import { getPublicPrayerById } from '@/services/prayer.service';
import { notFound } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PRAYER_CATEGORIES } from '@/lib/utils';
import { ShareButtons } from '@/components/share-buttons';
import { ReportPrayer } from '@/components/report-prayer';
import { PrayForButton } from '@/components/pray-for-button';
import { CheckInPulse } from '@/components/check-in-pulse';
import { AdoptPrayerButton } from '@/components/adopt-prayer-button';
import { PrayerChain } from '@/components/prayer-chain';
import { getAdoptionCount, isAdopted } from '@/services/adoption.service';
import { getChainByPrayer } from '@/services/chain.service';
import { getMessagesForAuthor } from '@/services/interaction.service';
import { PrayerMessages } from '@/components/prayer-messages';
import { auth } from '@/lib/auth';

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
  const [prayer, session] = await Promise.all([getPublicPrayerById(id), auth()]);
  if (!prayer || prayer.status === 'expired') notFound();

  const userId = session?.user?.id;
  const isOwner = !!userId && userId === prayer.authorId;
  const [adoptionCount, userAdopted, chain, messages] = await Promise.all([
    getAdoptionCount(prayer.id),
    userId ? isAdopted(userId, prayer.id) : Promise.resolve(false),
    getChainByPrayer(prayer.id),
    isOwner ? getMessagesForAuthor(userId, prayer.id) : Promise.resolve([]),
  ]);

  const categoryLabel = PRAYER_CATEGORIES.find((c) => c.value === prayer.category)?.label;

  const backHref = isOwner ? '/my-prayers' : '/browse';
  const backLabel = isOwner ? 'Back to My Prayers' : 'Back to Browse';

  return (
    <main className="max-w-lg mx-auto px-4 py-10 space-y-8">

      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        {backLabel}
      </Link>

      {isOwner ? (
        <h1 className="text-center text-3xl font-bold leading-tight tracking-tight">
          {prayer.prayerCount === 0
            ? 'Your prayer is in the jar'
            : `${prayer.prayerCount} ${prayer.prayerCount === 1 ? 'person has' : 'people have'} prayed for you`}
        </h1>
      ) : (
      <div className="text-center space-y-2">
        <p className="text-sm font-medium uppercase tracking-widest text-muted-foreground">
          Someone shared a prayer with you
        </p>
        <h1 className="text-3xl font-bold leading-tight tracking-tight">
          Will you pray for {(!prayer.isAnonymous && prayer.displayName) || 'them'}?
        </h1>
        <p className="text-muted-foreground text-base">
          This person asked Prayer Jar to carry their need before God. You can join them right now.
        </p>
      </div>
      )}

      <Card className="border-2">
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            {categoryLabel && <Badge variant="secondary">{categoryLabel}</Badge>}
            {prayer.isUrgent && <Badge variant="destructive">Urgent</Badge>}
          </div>

          <p className="text-lg leading-relaxed font-medium">{prayer.content}</p>

          {prayer.imageUrl && (
            <div className="relative w-full h-56">
              <Image
                src={prayer.imageUrl}
                alt="Prayer photo"
                fill
                sizes="(max-width: 768px) 100vw, 42rem"
                className="object-cover rounded-lg"
              />
            </div>
          )}

          {prayer.suggestedVerse && (
            <p className="text-sm text-muted-foreground italic border-l-2 border-muted pl-3">
              {prayer.suggestedVerse}
            </p>
          )}

          {!isOwner && (
            <div className="flex justify-end">
              <ReportPrayer prayerId={prayer.id} />
            </div>
          )}
        </CardContent>
      </Card>

      {isOwner && <PrayerMessages messages={messages} />}

      {isOwner ? (
        <Card className="border-amber-300/60 bg-amber-50/40 dark:bg-amber-950/20 dark:border-amber-700/40">
          <CardContent className="pt-6 pb-6 space-y-3 text-center">
            <p className="font-semibold text-foreground">This is your prayer</p>
            <p className="text-sm text-muted-foreground">
              Share the link below so others can pray for you.
            </p>
            <Button size="sm" variant="outline" render={<Link href="/my-prayers" />}>
              Manage in My Prayers
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <PrayForButton prayerId={prayer.id} initialCount={prayer.prayerCount} />

          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">Commit to pray for this daily</p>
            <AdoptPrayerButton
              prayerId={prayer.id}
              initialAdopted={userAdopted}
              initialCount={adoptionCount}
            />
          </div>

          <CheckInPulse prayerId={prayer.id} prayerCreatedAt={prayer.createdAt} />

          <PrayerChain prayerId={prayer.id} chainId={chain?.id} />
        </>
      )}

      <div className="space-y-3">
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          render={<Link href="/" />}
        >
          Submit Your Own Prayer
        </Button>
      </div>

      <div className="border-t pt-6 space-y-3">
        <ShareButtons
          url={`/p/${prayer.id}`}
          text={prayer.isAnonymous ? 'Someone needs your prayer' : 'Please pray for this request'}
          variant="bar"
        />
      </div>

      <div className="rounded-xl bg-muted/50 px-5 py-4 text-sm text-muted-foreground space-y-1">
        <p className="font-medium text-foreground">What is Prayer Jar?</p>
        <p>
          Prayer Jar is a quiet place online where people bring their real burdens — health, family,
          grief, hope — and ask others to pray. No accounts required to pray. Just you, this moment,
          and someone who needs to know they are not alone.
        </p>
        <Button
          variant="link"
          size="sm"
          className="px-0 h-auto"
          render={<Link href="/" />}
        >
          Learn more at PrayerJar.org
        </Button>
      </div>

    </main>
  );
}
