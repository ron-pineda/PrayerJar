'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { submitPrayerAction } from '@/app/actions/prayer.actions';
import { CrisisResources, type CrisisContext } from './crisis-resources';
import { PhotoUpload } from './photo-upload';
import { AudioRecorder } from './audio-recorder';
import { RateLimitCountdown } from './rate-limit-countdown';
import { MAX_NAME } from '@/lib/display-name';
import { PRAYER_CATEGORIES, type CategoryValue } from '@/lib/utils';

/** 'general' is not a stored category: it means "let the AI choose". */
type Category = CategoryValue | 'general';

const CATEGORIES: ReadonlyArray<{ value: Category; label: string }> = [
  { value: 'general', label: 'Choose for me' },
  ...PRAYER_CATEGORIES,
];

export function PrayerForm({
  onSuccess,
  onPendingChange,
}: {
  onSuccess?: (id: string, privatePath: string | null) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [pending, setPendingState] = useState(false);
  function setPending(value: boolean) {
    setPendingState(value);
    onPendingChange?.(value);
  }
  const [error, setError] = useState('');
  const [retryAfterMs, setRetryAfterMs] = useState<number | null>(null);
  const [help, setHelp] = useState<CrisisContext | null>(null);
  // Read when a slow request finishes, by which time they may have opened help.
  const helpOpen = useRef(false);
  useEffect(() => { helpOpen.current = help !== null; }, [help]);
  const [posted, setPosted] = useState<{ id: string; privatePath: string | null } | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<Category>('general');
  const [griefLabel, setGriefLabel] = useState('');
  const [griefDate, setGriefDate] = useState('');

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError('');

    const formData = new FormData(e.currentTarget);
    formData.set('isUrgent', String(isUrgent));
    formData.set('category', category);
    if (imageUrl) formData.set('imageUrl', imageUrl);
    if (audioUrl) formData.set('audioUrl', audioUrl);

    // Pending keeps the dialog open, so it must always clear, and only after
    // any crisis help is on screen.
    try {
      await submit(formData, e.target as HTMLFormElement);
    } catch (err) {
      console.error('[PrayerForm] submit failed:', err);
      setError('We could not reach the site. Please check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  async function submit(formData: FormData, form: HTMLFormElement) {
    const result = await submitPrayerAction(formData);

    if (result.success) {
      if (result.showHelp) {
        setHelp('posted');
        helpOpen.current = true; // the effect has not run yet
      }

      // If grief category and both grief fields are filled, save the anniversary date
      if (category === 'grief' && griefLabel.trim() && griefDate) {
        try {
          await fetch('/api/v1/grief-dates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prayerId: result.prayerId,
              label: griefLabel.trim(),
              anniversaryDate: griefDate,
            }),
          });
        } catch {
          // Non-blocking — grief date save failure should not block the prayer submission success
        }
      }

      form.reset();
      setContent('');
      setDisplayName('');
      setImageUrl(null);
      setAudioUrl(null);
      setCategory('general');
      setGriefLabel('');
      setGriefDate('');
      // onSuccess replaces this form, and any help showing with it. If help is
      // open, whoever opened it, wait until they close it.
      if (helpOpen.current) {
        setPosted({ id: result.prayerId, privatePath: result.privatePath });
      } else {
        onSuccess?.(result.prayerId, result.privatePath);
      }
    } else if (result.selfHarm) {
      setHelp('not-posted');
    } else if (result.rateLimited && result.retryAfterMs) {
      setRetryAfterMs(result.retryAfterMs);
    } else {
      setError(result.error);
    }
  }

  function closeHelp() {
    setHelp(null);
    if (posted) {
      setPosted(null);
      onSuccess?.(posted.id, posted.privatePath);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Label htmlFor="content" className="sr-only">Your prayer request</Label>
        <Textarea
          id="content"
          name="content"
          placeholder="Say it the way you'd tell a friend."
          rows={4}
          required
          minLength={3}
          maxLength={1000}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="font-words min-h-32 rounded-2xl bg-card px-4 py-3.5 text-lg leading-relaxed md:text-lg"
        />

        <div className="space-y-2">
          <Label htmlFor="displayName" className="text-base">
            What should we call you? <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="displayName"
            name="displayName"
            placeholder="First name or nickname"
            autoComplete="given-name"
            maxLength={MAX_NAME}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="h-12 rounded-xl bg-card px-4 text-base md:text-base"
          />
        </div>

        {error && <p role="alert" className="text-destructive">{error}</p>}
        {retryAfterMs !== null && (
          <RateLimitCountdown
            retryAfterMs={retryAfterMs}
            onReady={() => setRetryAfterMs(null)}
          />
        )}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Button type="submit" size="lg" disabled={pending || retryAfterMs !== null} className="h-12 px-6 text-base">
            {pending ? 'Putting it in the jar…' : 'Put it in the jar'}
          </Button>
          <button
            type="button"
            onClick={() => setHelp('asked')}
            className="py-3 text-base underline underline-offset-4"
          >
            In crisis? Get help now
          </button>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">
          Anyone who visits can read it and pray, and will see the name you give. We ask search engines not to
          list it. Please leave out last names and private details about other people.
        </p>

        <details className="group">
          <summary className="w-fit cursor-pointer py-2 text-base underline-offset-4 hover:underline">More choices</summary>
          <div className="space-y-5 pt-3">
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <Select name="category" items={CATEGORIES} value={category} onValueChange={(v) => setCategory((v ?? 'general') as Category)}>
                <SelectTrigger id="category" className="w-full">
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {category === 'grief' && (
              <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
                <p className="text-sm text-muted-foreground">
                  You can optionally save a date so we can send you a gentle remembrance each year.
                </p>
                <div className="space-y-2">
                  <Label htmlFor="griefLabel">What are we remembering? <span className="text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="griefLabel"
                    type="text"
                    placeholder="e.g. Dad, Baby Emma, Our marriage"
                    maxLength={255}
                    value={griefLabel}
                    onChange={(e) => setGriefLabel(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="griefDate">Anniversary date <span className="text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="griefDate"
                    type="date"
                    value={griefDate}
                    onChange={(e) => setGriefDate(e.target.value)}
                  />
                </div>
              </div>
            )}

            <PhotoUpload
              url={imageUrl}
              onUpload={setImageUrl}
              onRemove={() => setImageUrl(null)}
            />

            <AudioRecorder
              url={audioUrl}
              onUpload={setAudioUrl}
              onRemove={() => setAudioUrl(null)}
            />

            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div className="flex items-center gap-2">
                <Switch id="urgent" checked={isUrgent} onCheckedChange={setIsUrgent} />
                <Label htmlFor="urgent">This is urgent</Label>
              </div>
            </div>
          </div>
        </details>
      </form>

      <CrisisResources context={help} onClose={closeHelp} />
    </>
  );
}
