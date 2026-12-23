'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { addMessageAction, prayForRequestAction } from '@/app/actions/interaction.actions';
import { ReportPrayer } from '@/components/report-prayer';
import { orUnreachable } from '@/lib/reach';
import type { PublicPrayer } from '@/lib/public-prayer';
import { ShareButtons } from '@/components/share-buttons';
import { CrisisResources, type CrisisContext } from '@/components/crisis-resources';

type Stage = 'reading' | 'message' | 'done';

export function GuidedPrayer({
  prayer,
  canReceiveMessages,
  onPrayForAnother,
}: {
  prayer: PublicPrayer;
  /** False when the prayer was posted signed out: no one could read a message. */
  canReceiveMessages: boolean;
  onPrayForAnother: () => void;
}) {
  const [stage, setStage] = useState<Stage>('reading');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [interactionId, setInteractionId] = useState('');
  const [sent, setSent] = useState(false);
  const [help, setHelp] = useState<CrisisContext | null>(null);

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
    setPending(true);
    setError('');
    const formData = new FormData(e.currentTarget);
    formData.set('interactionId', interactionId);
    formData.set('isAnonymous', String(isAnonymous));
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

  if (stage === 'done') {
    return (
      <div className="space-y-6 py-4 max-w-xl mx-auto">
        <div className="text-center space-y-2">
          <p className="text-lg font-medium">Thank you for praying! 🙏</p>
          {sent && <p className="text-muted-foreground">Your words were sent to the person who asked.</p>}
        </div>

        {prayer.suggestedVerse && (
          <p className="text-center text-sm font-medium">{prayer.suggestedVerse}</p>
        )}

        <CrisisResources context={help} onClose={() => setHelp(null)} />

        <ShareButtons
          url={`/p/${prayer.id}`}
          text="I just prayed for someone on Prayer Jar. Will you join me?"
          variant="bar"
        />
        <div className="text-center">
          <Button onClick={onPrayForAnother}>Pray for Another</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-xl mx-auto">
      <CrisisResources context={help} onClose={() => setHelp(null)} />

      {/* Prayer request */}
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground mb-2">
            {prayer.isAnonymous ? 'Anonymous' : 'Someone'} is asking for prayer:
          </p>
          <p className="text-lg leading-relaxed animate-prayer-text-in">{prayer.content}</p>
          {prayer.isUrgent && (
            <span className="inline-block mt-3 text-xs font-medium bg-red-100 text-red-700 px-2 py-0.5 rounded">
              Urgent
            </span>
          )}
          {prayer.imageUrl && (
            <div className="relative w-full h-48 mt-4">
              <Image
                src={prayer.imageUrl}
                alt="Prayer photo"
                fill
                sizes="(max-width: 768px) 100vw, 42rem"
                className="object-cover rounded-lg"
              />
            </div>
          )}

          {/* Report button — subtle, bottom-right */}
          <div className="flex justify-end mt-3">
            <ReportPrayer prayerId={prayer.id} />
          </div>
        </CardContent>
      </Card>

      {/* Guided pause + scripture */}
      {stage === 'reading' && (
        <div className="text-center py-4 space-y-3">
          <p className="text-sm text-muted-foreground italic">
            Take a moment to pause and bring this before God.
          </p>
          {prayer.suggestedVerse && (
            <p className="text-sm font-medium">
              <span className="animate-candle">🕯</span> {prayer.suggestedVerse}
            </p>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button onClick={handlePrayed} disabled={pending} size="lg" className="mt-4 active:animate-pray-ripple hover:animate-pray-ring transition-shadow">
            I Prayed for This 🙏
          </Button>
        </div>
      )}

      {/* Optional message */}
      {stage === 'message' && (
        <div className="space-y-4">
          <p className="text-center text-muted-foreground">
            Your prayer has been counted. Would you like to write the prayer you prayed?
          </p>
          <form onSubmit={handleMessageSubmit} className="space-y-3">
            <Textarea
              name="message"
              aria-label="The prayer you prayed"
              placeholder="Lord, be near them tonight..."
              rows={3}
              maxLength={500}
            />
            <div className="flex items-center gap-2">
              <Switch id="msg-anon" checked={isAnonymous} onCheckedChange={setIsAnonymous} />
              <Label htmlFor="msg-anon">Keep me anonymous</Label>
            </div>

            <p className="text-sm text-muted-foreground">
              Only the person who asked will see this. If you are signed in, they will see your first name
              unless you stay anonymous.
            </p>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex gap-3">
              <Button type="submit" disabled={pending}>
                {pending ? 'Sending...' : 'Send'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => setStage('done')}
              >
                Skip
              </Button>
            </div>
          </form>
          <Button variant="outline" onClick={onPrayForAnother} className="w-full">
            Pray for Another
          </Button>
        </div>
      )}
    </div>
  );
}
