'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { addMessageAction, prayForRequestAction } from '@/app/actions/interaction.actions';
import { ReportPrayer } from '@/components/report-prayer';
import { orUnreachable } from '@/lib/reach';
import { verseFor } from '@/lib/category-verses';
import type { PublicPrayer } from '@/lib/public-prayer';
import { CrisisResources, type CrisisContext } from '@/components/crisis-resources';
import { JarStage } from './jar-stage';
import { STILL_SENDING, useLeaveGuard } from './use-leave-guard';

/** How the person said they are now. */
export type LatestUpdate = { content: string; createdAt: string };

type Stage = 'reading' | 'message' | 'done';

const HEADING = 'text-balance break-words text-4xl font-semibold leading-[1.1] tracking-tight outline-none sm:text-5xl';

/** The jar without one light of this warmth: it is drawn separately, with a label. */
function withoutOne(lights: number[], prayerCount: number): number[] {
  const at = lights.indexOf(prayerCount);
  return at === -1 ? lights : lights.filter((_, n) => n !== at);
}

function prayedSoFar(count: number, name: string | null): string {
  if (count === 0) return `Nobody has prayed for ${name ?? 'them'} yet. You can be the first.`;
  return `Prayed for ${count === 1 ? 'once' : `${count} times`} so far.`;
}

/** One person at a time: read, pray, then write the prayer down if you want to. */
export function GuidedPrayer({
  prayer,
  latestUpdate = null,
  canReceiveMessages,
  onPrayForAnother,
  onSkip,
  lights,
  signAs,
  takeFocus = false,
}: {
  prayer: PublicPrayer;
  latestUpdate?: LatestUpdate | null;
  /** False when the prayer was posted signed out with no private link: no one could read a message. */
  canReceiveMessages: boolean;
  onPrayForAnother: () => void;
  onSkip?: () => void;
  /** How many people prayed for each prayer in the jar, this one included. */
  lights: number[];
  /** The visitor's first name, if they are signed in. */
  signAs: string | null;
  /** They asked for this person, so move the keyboard and screen reader here. */
  takeFocus?: boolean;
}) {
  const [stage, setStage] = useState<Stage>('reading');
  const [signed, setSigned] = useState(true);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [interactionId, setInteractionId] = useState('');
  const [sent, setSent] = useState(false);
  const [help, setHelp] = useState<CrisisContext | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const name = prayer.displayName;
  const verse = verseFor(prayer.category, prayer.id);
  const starters = [
    `Lord, be near ${name ?? 'them'} today.`,
    `Father, give ${name ?? 'them'} peace and strength.`,
    `Jesus, let ${name ?? 'them'} know they are not alone.`,
  ];

  // Leaving while it is checked would lose any crisis help it brings up.
  useLeaveGuard(stage === 'message' && pending ? STILL_SENDING : null);

  // The button they pressed is gone, so take them to what replaced it.
  useEffect(() => {
    if (stage === 'reading' && !takeFocus) return;
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [stage, takeFocus]);

  // The prayer counts here. Anything they write afterwards is an extra, added
  // to this same record.
  async function handlePrayed() {
    if (pending) return;
    setPending(true);
    setError('');
    const formData = new FormData();
    formData.set('prayerId', prayer.id);
    formData.set('isAnonymous', 'true'); // until they choose, beside the message
    const result = await orUnreachable(prayForRequestAction(formData));
    setPending(false);

    if (!result.success) {
      setError(result.error);
      return;
    }
    setInteractionId(result.interactionId);
    setStage(canReceiveMessages ? 'message' : 'done');
  }

  async function handleMessageSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    const formData = new FormData();
    formData.set('message', message);
    formData.set('interactionId', interactionId);
    formData.set('isAnonymous', String(!signAs || !signed));
    const result = await orUnreachable(addMessageAction(formData));
    setPending(false);

    if (!result.success) {
      setError(result.error);
      if ('showHelp' in result && result.showHelp) setHelp('message-not-sent');
      return;
    }
    setSent(true);
    setStage('done');
    if (result.showHelp) setHelp('asked');
  }

  return (
    <div className="mx-auto grid max-w-5xl items-center gap-x-10 px-5 pt-8 pb-10 lg:min-h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:pt-0">
      <CrisisResources context={help} onClose={() => setHelp(null)} />

      {stage === 'reading' && (
        <article className="space-y-6">
          <h1 ref={heading} tabIndex={-1} className={HEADING}>Pray for {name ?? 'someone'}</h1>

          <blockquote className="font-words whitespace-pre-wrap break-words text-2xl leading-relaxed">
            {prayer.content}
          </blockquote>

          {prayer.imageUrl && (
            <div className="relative h-56 w-full">
              <Image
                src={prayer.imageUrl}
                alt="Shared with this prayer"
                fill
                sizes="(max-width: 768px) 100vw, 28rem"
                className="rounded-2xl object-cover"
              />
            </div>
          )}

          {latestUpdate && (
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground" suppressHydrationWarning>
                {name ?? 'They'} wrote again {formatDistanceToNow(new Date(latestUpdate.createdAt), { addSuffix: true })}
              </p>
              <p className="font-words whitespace-pre-wrap break-words text-lg leading-relaxed">{latestUpdate.content}</p>
            </div>
          )}

          <p className="text-muted-foreground">
            {prayer.isUrgent && <strong className="text-foreground">They marked this urgent. </strong>}
            {prayedSoFar(prayer.prayerCount, name)}
          </p>

          <div className="space-y-2">
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <Button onClick={handlePrayed} disabled={pending} size="lg" className="h-12 px-8 text-base">
                I prayed
              </Button>
              {onSkip && (
                <button type="button" onClick={onSkip} disabled={pending} className="py-3 text-base underline underline-offset-4">
                  Show me someone else
                </button>
              )}
            </div>
          </div>

          <figure className="space-y-2 border-t pt-6">
            <blockquote className="font-words text-lg leading-relaxed">{verse.text}</blockquote>
            <figcaption className="text-sm text-muted-foreground">{verse.reference}</figcaption>
          </figure>

          <ReportPrayer prayerId={prayer.id} />
        </article>
      )}

      {stage === 'message' && (
        <form onSubmit={handleMessageSubmit} className="space-y-5">
          <div className="space-y-3">
            <h1 ref={heading} tabIndex={-1} className={HEADING}>Write the prayer you prayed</h1>
            <p className="text-lg leading-relaxed">
              Your prayer is counted. If you write it down, {name ?? 'they'} can read it.
            </p>
          </div>

          <Textarea
            name="message"
            aria-label="The prayer you prayed"
            placeholder="Your own words are best."
            rows={4}
            required
            maxLength={500}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="font-words min-h-32 rounded-2xl bg-card px-4 py-3.5 text-lg leading-relaxed md:text-lg"
          />

          {!message && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Not sure how to start?</p>
              <div className="flex flex-col items-start gap-2">
                {starters.map((line) => (
                  <button
                    key={line}
                    type="button"
                    onClick={() => setMessage(`${line} `)}
                    className="font-words max-w-full break-words rounded-xl border px-4 py-2.5 text-left hover:bg-accent"
                  >
                    {line}
                  </button>
                ))}
              </div>
            </div>
          )}

          {signAs && (
            <div className="flex items-center gap-3">
              <Switch id="sign" checked={signed} onCheckedChange={setSigned} />
              <Label htmlFor="sign" className="text-base">Sign it from {signAs}</Label>
            </div>
          )}

          {error && <p role="alert" className="text-destructive">{error}</p>}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Button type="submit" size="lg" disabled={pending} className="h-12 px-8 text-base">
              {pending ? 'Sending…' : 'Send my prayer'}
            </Button>
            <button
              type="button"
              disabled={pending}
              onClick={() => { setError(''); setStage('done'); }}
              className="py-3 text-base underline underline-offset-4"
            >
              Not now
            </button>
          </div>

          <p className="text-sm leading-relaxed text-muted-foreground">
            Only {name ?? 'the person who asked'} can read it. Please leave out phone numbers, links and other contact details.
          </p>
        </form>
      )}

      {stage === 'done' && (
        <div className="space-y-5">
          <h1 ref={heading} tabIndex={-1} className={HEADING}>Thank you for praying for {name ?? 'them'}</h1>
          <p className="text-lg leading-relaxed">
            {sent ? `Your words were sent. ${name ?? 'They'} can read them now.` : 'Your prayer is counted.'}
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Button onClick={onPrayForAnother} size="lg" className="h-12 px-6 text-base">Pray for someone else</Button>
            <Link href="/#share" className="py-3 text-base underline underline-offset-4">Share a prayer of your own</Link>
          </div>
        </div>
      )}

      {/* On a phone the jar moves above the words once they have prayed, so they see the light warm. */}
      <div className={`flex justify-center ${stage === 'reading' ? '' : 'max-lg:order-first max-lg:mx-auto max-lg:-mt-6 max-lg:w-64'}`}>
        <JarStage
          lights={withoutOne(lights, prayer.prayerCount)}
          mine
          mineCount={prayer.prayerCount + (stage === 'reading' ? 0 : 1)}
          label={name ? `${name}'s light` : 'Their light'}
          settled
        />
      </div>
    </div>
  );
}
