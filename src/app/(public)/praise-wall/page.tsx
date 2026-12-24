import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AnsweredSky } from '@/components/answered-sky';
import { Button } from '@/components/ui/button';
import { SKY_SIZE } from '@/lib/answered-sky';
import { getAnsweredSky } from '@/services/prayer.service';

export const metadata = {
  robots: { index: false, follow: false }, // the page shows what people wrote
  title: 'Answered Prayers | The Prayer Jar',
  description: 'Every star is a prayer someone here says was answered. Open one and read what happened.',
};

const LINK = 'inline-block py-3 text-base underline underline-offset-4';

export default async function AnsweredPrayersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; star?: string }>;
}) {
  const { page: asked, star } = await searchParams;
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(asked)) || 1));
  const { prayers, total } = await getAnsweredSky(page);
  if (prayers.length === 0 && total > 0) {
    const last = Math.ceil(total / SKY_SIZE);
    redirect(last > 1 ? `/praise-wall?page=${last}` : '/praise-wall');
  }
  const offset = (page - 1) * SKY_SIZE;

  return (
    // The sky is always night, whichever theme the rest of the site is in.
    <main className="night dark -mb-16 min-h-[calc(100svh-3.5rem)] pb-16 text-foreground md:mb-0 md:pb-0">
      <div className="mx-auto max-w-5xl px-5 pb-14 pt-10 sm:pt-14">
        <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
          {total === 0 ? 'This sky is waiting for its first star.' : total === 1 ? 'One prayer answered.' : `${total.toLocaleString('en-US')} prayers answered.`}
        </h1>
        <p className="mt-3 max-w-prose text-lg leading-relaxed">
          {total === 0
            ? 'When a prayer is answered, its light leaves the jar and stays here.'
            : total === 1
              ? 'Open the star to read what happened.'
              : 'Every star is one of them. Open one to read what happened.'}
        </p>

        {prayers.length > 0 ? (
          <AnsweredSky prayers={prayers} total={total} offset={offset} arrived={star} />
        ) : (
          <div className="night-sky" data-few aria-hidden="true" />
        )}

        {(page > 1 || offset + prayers.length < total) && (
          <nav aria-label="More answered prayers" className="flex flex-wrap gap-x-6">
            {page > 1 && <Link href={page === 2 ? '/praise-wall' : `/praise-wall?page=${page - 1}`} className={LINK}>Newer answered prayers</Link>}
            {offset + prayers.length < total && <Link href={`/praise-wall?page=${page + 1}`} className={LINK}>Older answered prayers</Link>}
          </nav>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1">
          <Button size="lg" className="h-12 px-6 text-base" render={<Link href="/pray" />}>Pray for someone</Button>
          <Link href="/#share" className={LINK}>Share a prayer</Link>
        </div>
      </div>
    </main>
  );
}
