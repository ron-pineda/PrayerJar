import type { Metadata } from 'next';
import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { Button } from '@/components/ui/button';
import { HomeShare } from '@/components/home-share';
import { OnboardingOverlay } from '@/components/onboarding-overlay';
import { db } from '@/db';
import { users } from '@/db/schema';
import { auth } from '@/lib/auth';
import { getDailyVerse } from '@/lib/daily-verse';
import { firstName } from '@/lib/first-name';
import { MAX_LIGHTS } from '@/lib/jar-layout';
import { getJar, getPrayedForMeCount } from '@/services/homepage.service';

// This is the one page most likely to be someone's first result.
const TITLE = 'Prayer Jar: Share a Prayer Request or Pray for Someone';
const DESCRIPTION =
  'Bring what you are carrying, and people here can pray for you. Or pray for someone who is waiting. You do not need an account.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION },
  twitter: { title: TITLE, description: DESCRIPTION },
};

async function needsWalkthrough(userId: string) {
  const [row] = await db
    .select({ done: users.onboardingCompleted })
    .from(users)
    .where(eq(users.id, userId));
  return row ? !row.done : false;
}

function jarCaption(total: number, waiting: number) {
  if (total === 0) return 'The jar is empty. Yours would be the first light.';
  if (waiting === 0) return 'Each light is a real prayer, and every one has been prayed for.';
  return `Each light is a real prayer. ${waiting === 1 ? 'One is' : `${waiting} are`} still waiting for someone to pray.`;
}

export default async function HomePage() {
  const session = await auth();
  const userId = session?.user?.id ?? null;
  const verse = getDailyVerse();

  const [jar, prayedForMe, showOnboarding] = await Promise.all([
    getJar(MAX_LIGHTS),
    userId ? getPrayedForMeCount(userId) : 0,
    userId ? needsWalkthrough(userId) : false,
  ]);

  return (
    <main>
      <OnboardingOverlay showOnboarding={showOnboarding} />

      {prayedForMe > 0 && (
        <p className="mx-auto max-w-5xl px-5 pt-5">
          <Link href="/my-prayers" className="py-2 font-semibold text-primary underline underline-offset-4">
            People prayed for you {prayedForMe === 1 ? 'once' : `${prayedForMe} times`} this week
          </Link>
        </p>
      )}

      <HomeShare lights={jar.lights} name={userId ? firstName(session?.user?.name) : null}>
        <p className="-mt-4 max-w-md text-balance text-center text-muted-foreground">{jarCaption(jar.total, jar.waiting)}</p>
        {jar.total > 0 && (
          <Button size="lg" variant="outline" className="mt-4 h-12 px-6 text-base" render={<Link href="/pray" />}>
            Pray for someone
          </Button>
        )}
      </HomeShare>

      <section className="bg-card px-5 py-16 sm:py-24">
        <div className="mx-auto max-w-2xl space-y-8">
          <figure className="space-y-3">
            <blockquote className="font-words text-balance text-2xl leading-snug sm:text-3xl">{verse.text}</blockquote>
            <figcaption className="text-muted-foreground">{verse.reference}</figcaption>
          </figure>
          <div className="space-y-4">
            <h2 className="text-2xl font-semibold tracking-tight">People here pray because of Jesus</h2>
            <p className="text-lg leading-relaxed">
              You don&apos;t have to believe anything to ask for prayer. If you want to know more about Him, or
              find people near you, start here.
            </p>
            <div className="flex flex-wrap gap-x-8 gap-y-1 text-lg">
              <Link href="/know-jesus" className="py-2 underline underline-offset-4">Who is Jesus?</Link>
              <Link href="/find-a-church" className="py-2 underline underline-offset-4">Find a church near you</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
