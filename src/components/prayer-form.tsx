'use client';

import { useState } from 'react';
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
import { SubmissionPrompt } from './submission-prompt';
import { RateLimitCountdown } from './rate-limit-countdown';
import { PRAYER_CATEGORIES, type CategoryValue } from '@/lib/utils';

/** 'general' is not a stored category: it means "let the AI choose". */
type Category = CategoryValue | 'general';

const CATEGORIES: ReadonlyArray<{ value: Category; label: string }> = [
  { value: 'general', label: 'General' },
  ...PRAYER_CATEGORIES,
];

export function PrayerForm({
  onSuccess,
  onPendingChange,
}: {
  onSuccess?: (id: string) => void;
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
  const [postedId, setPostedId] = useState<string | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);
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
    formData.set('isAnonymous', String(isAnonymous));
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
        // onSuccess closes the dialog around this form, so it waits for them.
        setPostedId(result.prayerId);
        setHelp('posted');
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

      if (!result.showHelp) onSuccess?.(result.prayerId);
      form.reset();
      setContent('');
      setImageUrl(null);
      setAudioUrl(null);
      setCategory('general');
      setGriefLabel('');
      setGriefDate('');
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
    if (postedId) {
      setPostedId(null);
      onSuccess?.(postedId);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="content">Your prayer request</Label>
          {content === '' && (
            <SubmissionPrompt onSelect={setContent} />
          )}
          <Textarea
            id="content"
            name="content"
            placeholder="Share what's on your heart..."
            rows={5}
            required
            minLength={10}
            maxLength={1000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          <button
            type="button"
            onClick={() => setHelp('asked')}
            className="py-1 text-sm underline underline-offset-4 text-muted-foreground hover:text-foreground"
          >
            In crisis? Get help now
          </button>
        </div>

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

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Switch id="anonymous" checked={isAnonymous} onCheckedChange={setIsAnonymous} />
            <Label htmlFor="anonymous">Keep me anonymous</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="urgent" checked={isUrgent} onCheckedChange={setIsUrgent} />
            <Label htmlFor="urgent">Urgent</Label>
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {retryAfterMs !== null && (
          <RateLimitCountdown
            retryAfterMs={retryAfterMs}
            onReady={() => setRetryAfterMs(null)}
          />
        )}

        <Button type="submit" disabled={pending || retryAfterMs !== null} className="w-full">
          {pending ? 'Submitting...' : 'Add to the Prayer Jar'}
        </Button>
      </form>

      <CrisisResources context={help} onClose={closeHelp} />
    </>
  );
}
