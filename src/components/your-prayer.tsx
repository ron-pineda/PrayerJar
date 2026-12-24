'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { deletePrayerAction, updatePrayerAction } from '@/app/actions/lifecycle.actions';
import { answerPrayerAction, removeUpdateAction, shareUpdateAction } from '@/app/actions/your-prayer.actions';
import type { Prayer, PrayerUpdate } from '@/db/schema';
import { orUnreachable } from '@/lib/reach';
import type { AuthorMessage } from '@/services/interaction.service';
import { CrisisResources, type CrisisContext } from './crisis-resources';
import { PhotoUpload } from './photo-upload';
import { PrayerMessages } from './prayer-messages';
import { useLeaveGuard } from './use-leave-guard';

const PrayerEditDialog = dynamic(() => import('./prayer-edit-dialog').then((m) => m.PrayerEditDialog), { ssr: false });
const PrayerDeleteDialog = dynamic(() => import('./prayer-delete-dialog').then((m) => m.PrayerDeleteDialog), { ssr: false });

export type OwnPrayer = Pick<
  Prayer,
  'id' | 'content' | 'displayName' | 'isAnonymous' | 'isUrgent' | 'prayerCount' | 'status' | 'createdAt' | 'imageUrl' | 'audioUrl' | 'testimony'
> & { /** False when it expired or was removed. */ isPublic: boolean; /** Shared with a group, so only its members see it. */ inGroup?: boolean; videoUrl?: string };

const ago = (date: Date | string) => formatDistanceToNow(new Date(date), { addSuffix: true });
const LINK = 'py-2 text-base underline underline-offset-4 disabled:opacity-50';

function headline(count: number, answered: boolean): string {
  if (answered) return 'Your prayer was answered';
  if (count === 0) return 'Your prayer is in the jar';
  return `${count} ${count === 1 ? 'person has' : 'people have'} prayed for you`;
}

/**
 * One prayer, shown to the person who asked for it: what people prayed, how
 * things are now, and whether it was answered. Their account or their private
 * link gives them the same page.
 */
export function YourPrayer({
  prayer,
  updates,
  messages,
  privateKey,
  only = false,
  begin = null,
}: {
  prayer: OwnPrayer;
  updates: PrayerUpdate[];
  messages: AuthorMessage[];
  /** Set when they came by private link instead of signing in. */
  privateKey?: string;
  /** The only thing on the page, so its heading is the page heading. */
  only?: boolean;
  /** They pressed one of the buttons in our check-in email, so open that box. */
  begin?: 'update' | 'answer' | null;
}) {
  const router = useRouter();
  const [writing, setWriting] = useState(prayer.isPublic && prayer.status !== 'answered' && !(begin === 'update' && prayer.inGroup) ? begin : null);
  const [words, setWords] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [help, setHelp] = useState<CrisisContext | null>(null);
  const [answered, setAnswered] = useState(prayer.status === 'answered');
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const [deleted, setDeleted] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const ref = { prayerId: prayer.id, privateKey };
  // Leaving while it is checked would lose any crisis help it brings up.
  useLeaveGuard(pending && writing ? 'Your words are still being sent. Leave anyway?' : null);

  useEffect(() => {
    if (writing) box.current?.focus();
  }, [writing]);

  function start(what: 'update' | 'answer') {
    setWriting(what);
    setError('');
    setNote('');
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !writing) return;
    setPending(true);
    setError('');
    const result = await orUnreachable(
      writing === 'update' ? shareUpdateAction(ref, words) : answerPrayerAction(ref, words, photo),
    );
    setPending(false);
    if (!result.success) {
      setError(result.error);
      if ('showHelp' in result && result.showHelp) setHelp('not-shared');
      return;
    }
    if (writing === 'answer') {
      setAnswered(true);
      setNote('');
      heading.current?.focus();
    } else {
      setNote('Shared. People who pray for you can read it.');
      status.current?.focus();
    }
    if (result.showHelp) setHelp('shared');
    setWriting(null);
    setWords('');
    setPhoto(null);
    router.refresh();
  }

  async function takeBack(id: string) {
    const result = await orUnreachable(removeUpdateAction(ref, id));
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    // The button they pressed is about to disappear with the update.
    setNote('Removed.');
    status.current?.focus();
    router.refresh();
  }

  async function askOthers() {
    const url = `${window.location.origin}/p/${prayer.id}`;
    try {
      if (navigator.share) await navigator.share({ text: 'Will you pray for this with me?', url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Link copied. Anyone you send it to can pray for you.');
      }
    } catch (err) {
      // Closing the share sheet is not a failure.
      if ((err as Error)?.name !== 'AbortError') window.prompt('Copy this link:', url);
    }
  }

  if (deleted) return null;
  const Heading = only ? 'h1' : 'h2';
  const open = prayer.isPublic && !answered;

  return (
    <article id={prayer.id} className="scroll-mt-20 space-y-6">
      <CrisisResources context={help} onClose={() => setHelp(null)} />

      <header className="space-y-2">
        <Heading
          ref={heading}
          tabIndex={-1}
          className={`text-balance font-semibold leading-[1.15] tracking-tight outline-none ${only ? 'text-4xl sm:text-5xl' : 'text-2xl sm:text-3xl'}`}
        >
          {headline(prayer.prayerCount, answered)}
        </Heading>
        {!prayer.isPublic ? (
          <p className="text-lg leading-relaxed">Other people can&apos;t see this prayer right now.</p>
        ) : answered && prayer.inGroup ? (
          <p className="text-lg leading-relaxed">Thank God with us. People in your group can see it.</p>
        ) : answered ? (
          <p className="text-lg leading-relaxed">
            Thank God with us. It is now with the other <Link href={`/praise-wall?star=${prayer.id}`} className="underline underline-offset-4">answered prayers</Link>.
          </p>
        ) : prayer.prayerCount === 0 ? (
          <p className="text-lg leading-relaxed">
            Nobody has prayed for it yet.{' '}
            {prayer.inGroup ? 'People in your group can see it.' : 'Prayers like yours are shown first to people who come to pray.'}
          </p>
        ) : null}
      </header>

      <div className="space-y-3">
        <blockquote className={`font-words whitespace-pre-wrap break-words leading-relaxed ${only ? 'text-2xl' : 'text-xl'}`}>
          {prayer.content}
        </blockquote>
        {prayer.imageUrl && (
          <div className="relative h-56 w-full">
            <Image src={prayer.imageUrl} alt="Shared with this prayer" fill sizes="(max-width: 768px) 100vw, 36rem" className="rounded-2xl object-cover" />
          </div>
        )}
        {prayer.audioUrl && <audio controls src={prayer.audioUrl} className="w-full" />}
        <p className="text-sm text-muted-foreground" suppressHydrationWarning>
          Shared {ago(prayer.createdAt)}{!prayer.isAnonymous && prayer.displayName ? ` as ${prayer.displayName}` : ''}
        </p>
      </div>

      {answered && prayer.testimony && (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">How it was answered</p>
          <p className="font-words whitespace-pre-wrap break-words text-lg leading-relaxed">{prayer.testimony}</p>
        </div>
      )}

      {answered && prayer.videoUrl && <video controls src={prayer.videoUrl} className="w-full rounded-2xl" />}

      {updates.length > 0 && (
        <ul aria-label="How you have been since" className="space-y-4">
          {updates.map((update) => (
            <li key={update.id} className="space-y-1">
              <p className="font-words whitespace-pre-wrap break-words text-lg leading-relaxed">{update.content}</p>
              <p className="flex items-center gap-3 text-sm text-muted-foreground">
                <span suppressHydrationWarning>You shared this {ago(update.createdAt)}</span>
                <button type="button" onClick={() => takeBack(update.id)} className="py-1 underline-offset-4 hover:underline">Remove</button>
              </p>
            </li>
          ))}
        </ul>
      )}

      <PrayerMessages messages={messages} privateKey={privateKey} />

      {writing ? (
        <form onSubmit={send} className="space-y-4">
          <Label htmlFor={`words-${prayer.id}`} className="text-lg">
            {writing === 'update' ? 'How are you now?' : 'What happened? You can leave this empty.'}
          </Label>
          <Textarea
            ref={box}
            id={`words-${prayer.id}`}
            rows={4}
            required={writing === 'update'}
            maxLength={writing === 'update' ? 500 : 2000}
            value={words}
            onChange={(e) => setWords(e.target.value)}
            placeholder={writing === 'update' ? 'Better, worse, or still waiting. All of it belongs here.' : 'Many prayers are answered in ways we did not expect.'}
            className="font-words min-h-32 rounded-2xl bg-card px-4 py-3.5 text-lg leading-relaxed md:text-lg"
          />
          {writing === 'answer' && <PhotoUpload url={photo} onUpload={setPhoto} onRemove={() => setPhoto(null)} />}
          <p className="text-sm leading-relaxed text-muted-foreground">
            {writing === 'update'
              ? 'Anyone who opens your prayer can read this.'
              : prayer.inGroup
                ? 'People in your group can read what you write here.'
                : 'Your prayer moves to the answered prayers, where anyone can read it and what you write here.'}
          </p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Button type="submit" size="lg" disabled={pending} className="h-12 px-6 text-base">
              {pending ? 'Sending…' : writing === 'update' ? 'Share it' : 'Mark it answered'}
            </Button>
            <button type="button" disabled={pending} onClick={() => { setWriting(null); heading.current?.focus({ preventScroll: true }); }} className={LINK}>Not now</button>
          </div>
        </form>
      ) : (
        open && (
          <div className="flex flex-wrap gap-3">
            {!prayer.inGroup && <Button type="button" size="lg" className="h-12 px-5 text-base" onClick={() => start('update')}>Share how you are now</Button>}
            <Button type="button" size="lg" variant="outline" className="h-12 px-5 text-base" onClick={() => start('answer')}>It was answered</Button>
          </div>
        )
      )}
      <p ref={status} role="status" tabIndex={-1} className={note ? 'outline-none' : 'sr-only'}>{note}</p>

      {privateKey === undefined && !writing && (
        <div className="flex flex-wrap gap-x-6">
          {prayer.isPublic && !prayer.inGroup && <button type="button" onClick={askOthers} className={LINK}>Ask someone you know to pray</button>}
          {open && <button type="button" onClick={() => setDialog('edit')} className={LINK}>Edit</button>}
          <button type="button" onClick={() => setDialog('delete')} className={LINK}>Delete</button>
        </div>
      )}

      {dialog === 'edit' && (
        <PrayerEditDialog
          prayer={{ content: prayer.content, isUrgent: prayer.isUrgent, displayName: (!prayer.isAnonymous && prayer.displayName) || '' }}
          open={!help} // hidden, not closed, while help is showing: their words stay
          onOpenChange={(isOpen) => { if (!isOpen) setDialog(null); }}
          onSave={async (data) => {
            const form = new FormData();
            form.set('prayerId', prayer.id);
            form.set('content', data.content);
            form.set('isUrgent', String(data.urgent));
            form.set('displayName', data.displayName);
            const result = await updatePrayerAction(form);
            if (result.showHelp) setHelp('not-shared');
            if (!result.success) throw new Error(result.error);
            router.refresh();
          }}
        />
      )}
      {dialog === 'delete' && (
        <PrayerDeleteDialog
          open
          onOpenChange={(isOpen) => { if (!isOpen) setDialog(null); }}
          onConfirm={async () => {
            const form = new FormData();
            form.set('prayerId', prayer.id);
            const result = await deletePrayerAction(form);
            if (!result.success) throw new Error(result.error);
            if (only) router.push('/my-prayers');
            else setDeleted(true);
          }}
        />
      )}
    </article>
  );
}
