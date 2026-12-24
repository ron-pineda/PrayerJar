'use client';

import { useRef, useState, type CSSProperties } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ReportPrayer } from '@/components/report-prayer';
import { howAnswered, starPlace, starSize } from '@/lib/answered-sky';
import { lightWarmth } from '@/lib/jar-layout';
import type { PublicPrayer } from '@/lib/public-prayer';

const answeredIn = (date: Date | string) =>
  new Date(date).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * One star for each answered prayer. The stars are links, so they work before
 * the page's script loads; after that they open the story over the sky.
 */
export function AnsweredSky({
  prayers,
  total,
  offset,
  arrived,
}: {
  prayers: PublicPrayer[];
  total: number;
  /** How many newer ones come before these. */
  offset: number;
  /** The prayer someone has just marked answered. Its star rises into place. */
  arrived?: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const prayer = prayers[at];
  const story = howAnswered(prayer);

  function another() {
    setAt((at + 1) % prayers.length);
    if (box.current) box.current.scrollTop = 0;
    title.current?.focus();
  }

  return (
    <>
      <ul aria-label="Answered prayers" className="night-sky" data-few={prayers.length <= 12 || undefined}>
        {prayers.map((p, i) => {
          const [x, y] = starPlace(total, offset + i);
          return (
            <li key={p.id} style={{ left: `${x}%`, top: `${y}%` }}>
              <a
                href={`/p/${p.id}`}
                aria-label={`${p.displayName ? `${p.displayName}'s answered prayer` : 'Answered prayer'}: ${p.content.slice(0, 60)}`}
                className="night-star"
                data-arrived={p.id === arrived || undefined}
                style={{
                  '--size': `${starSize(prayers.length) * (0.75 + 0.35 * lightWarmth(p.prayerCount))}rem`,
                  '--wait': `${-(i * 1.7) % 6}s`,
                } as CSSProperties}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  setAt(i);
                  setOpen(true);
                }}
              />
            </li>
          );
        })}
      </ul>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          ref={box}
          showCloseButton={false}
          initialFocus={title}
          className="night-story dark top-auto bottom-4 max-h-[80svh] translate-y-0 content-start gap-5 overflow-y-auto rounded-3xl p-6 text-base sm:bottom-10 sm:max-w-xl sm:p-8"
        >
          <DialogTitle ref={title} tabIndex={-1} className="text-balance break-words text-2xl font-semibold leading-tight outline-none">
            {prayer.displayName ? `${prayer.displayName}'s prayer was answered` : 'This prayer was answered'}
          </DialogTitle>
          <blockquote className="font-words whitespace-pre-wrap break-words text-lg leading-relaxed">{prayer.content}</blockquote>
          {story && (
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">What happened</p>
              <p className="font-words whitespace-pre-wrap break-words text-xl leading-relaxed">{story}</p>
            </div>
          )}
          {prayer.imageUrl && (
            <div className="relative h-56 w-full">
              <Image src={prayer.imageUrl} alt="Shared with this prayer" fill sizes="(max-width: 640px) 100vw, 36rem" className="rounded-2xl object-cover" />
            </div>
          )}
          <div className="text-sm text-muted-foreground">
            {prayer.prayerCount > 0 && <p>{prayer.prayerCount === 1 ? '1 person prayed.' : `${prayer.prayerCount} people prayed.`}</p>}
            {prayer.answeredAt && <p>{`Answered in ${answeredIn(prayer.answeredAt)}`}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {prayers.length > 1 && (
              <Button type="button" size="lg" className="h-12 px-6 text-base" onClick={another}>Read another</Button>
            )}
            <DialogClose render={<Button size="lg" variant="outline" className="h-12 px-6 text-base" />}>Close</DialogClose>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <a href={`/p/${prayer.id}`} className="py-2 text-base underline underline-offset-4">Open its own page</a>
            <ReportPrayer key={prayer.id} prayerId={prayer.id} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
