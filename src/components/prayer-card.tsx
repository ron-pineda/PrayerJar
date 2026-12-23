'use client';

import { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { markAnsweredAction, deletePrayerAction, updatePrayerAction } from '@/app/actions/lifecycle.actions';
import { submitReportAction } from '@/app/actions/report.actions';
import type { Prayer } from '@/db/schema';
import type { PublicPrayer } from '@/lib/public-prayer';
import { formatDistanceToNow } from 'date-fns';
import { Share2, ExternalLink, Star } from 'lucide-react';
import { CATEGORY_ICONS } from '@/lib/category-icons';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { ExpandableText } from './expandable-text';
import { AdoptPrayerButton } from './adopt-prayer-button';
import { PrayerCardMenu } from './prayer-card-menu';
import { CrisisResources, type CrisisContext } from './crisis-resources';
import { PrayerMessages } from './prayer-messages';
import type { AuthorMessage } from '@/services/interaction.service';

// Every prayer in the feed renders a card, but the dialogs and the celebration
// only ever appear for your own prayers after a click. Loading them lazily and
// mounting them only while open keeps them out of the feed's initial bundle.
const CelebrationAnimation = dynamic(
  () => import('./celebration-animation').then((m) => m.CelebrationAnimation),
  { ssr: false },
);
const PrayerEditDialog = dynamic(
  () => import('./prayer-edit-dialog').then((m) => m.PrayerEditDialog),
  { ssr: false },
);
const PrayerTestimonyDialog = dynamic(
  () => import('./prayer-testimony-dialog').then((m) => m.PrayerTestimonyDialog),
  { ssr: false },
);
const PrayerDeleteDialog = dynamic(
  () => import('./prayer-delete-dialog').then((m) => m.PrayerDeleteDialog),
  { ssr: false },
);

const STATUS_COLORS: Record<Prayer['status'], string> = {
  active: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
  answered: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  expired: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
};

interface PrayerCardProps {
  /** Your own prayer may be the full row. Anyone else's must be the public shape. */
  prayer: PublicPrayer & Partial<Pick<Prayer, 'audioUrl'>>;
  isAdopted?: boolean;
  adoptionCount?: number;
  showDelete?: boolean;
  isOwnPrayer?: boolean;
  /** Only ever passed on the author's own page. */
  messages?: AuthorMessage[];
}

export function PrayerCard({ prayer, isAdopted = false, adoptionCount = 0, showDelete = false, isOwnPrayer = false, messages = [] }: PrayerCardProps) {
  const Icon = CATEGORY_ICONS[prayer.category] ?? Star;
  const ago = formatDistanceToNow(new Date(prayer.createdAt), { addSuffix: true });

  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [localStatus, setLocalStatus] = useState<Prayer['status']>(prayer.status);
  const [showCelebration, setShowCelebration] = useState(false);
  const [countKey, setCountKey] = useState(0);
  const [deleted, setDeleted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [testimonyDialogOpen, setTestimonyDialogOpen] = useState(false);
  const [help, setHelp] = useState<CrisisContext | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const prevCountRef = useRef(prayer.prayerCount);

  useEffect(() => {
    if (prayer.prayerCount !== prevCountRef.current) {
      prevCountRef.current = prayer.prayerCount;
      setCountKey((k) => k + 1);
    }
  }, [prayer.prayerCount]);

  async function handleAdopt() {
    if (pending) return;
    setPending(true);
    try {
      const res = await fetch('/api/v1/adoptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prayerId: prayer.id }),
      });
      if (!res.ok && res.status !== 409) {
        setError('Could not adopt this prayer. Please try again.');
      } else {
        toast('Added to your adopted prayers');
      }
    } catch {
      setError('Could not adopt this prayer. Please try again.');
    } finally {
      setPending(false);
    }
  }

  async function handleReport() {
    const formData = new FormData();
    formData.set('prayerId', prayer.id);
    formData.set('reason', 'inappropriate');
    await submitReportAction(formData);
    toast('Report submitted — thank you');
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/p/${prayer.id}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy link. Try long-pressing Share.');
    }
  }

  if (deleted) return null;

  return (
    <Card className="relative animate-card-entry transition-shadow duration-300 hover:shadow-amber-500/10 hover:shadow-lg">
      {showCelebration && (
        <CelebrationAnimation onComplete={() => setShowCelebration(false)} />
      )}
      <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Icon className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <Badge variant="secondary" className="capitalize">
            {prayer.category.replace('_', ' ')}
          </Badge>
          {prayer.isUrgent && (
            <Badge variant="destructive" className="text-xs">Urgent</Badge>
          )}
          {(prayer.isAnonymous || prayer.displayName) && (
            <Badge variant="outline" className="text-xs text-muted-foreground">
              {prayer.isAnonymous ? 'Anonymous' : prayer.displayName}
            </Badge>
          )}
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[localStatus]}`}>
            {localStatus === 'active' ? 'Active' : localStatus === 'answered' ? 'Answered' : 'Expired'}
          </span>
        </div>
        <span className="text-xs text-muted-foreground shrink-0">{ago}</span>
      </CardHeader>

      <CardContent className="space-y-3">
        <ExpandableText text={prayer.content} maxLines={4} />

        {prayer.imageUrl && (
          <div className="relative w-full h-48">
            <Image
              src={prayer.imageUrl}
              alt="Prayer photo"
              fill
              sizes="(max-width: 768px) 100vw, 42rem"
              className="object-cover rounded-lg"
            />
          </div>
        )}

        {prayer.audioUrl && (
          <audio controls src={prayer.audioUrl} className="w-full mt-2" />
        )}

        {prayer.suggestedVerse && (
          <p className="text-xs text-muted-foreground italic">{prayer.suggestedVerse}</p>
        )}

        <p className="text-xs text-muted-foreground">
          <span key={countKey} className={countKey > 0 ? 'animate-count-flash inline-block' : 'inline-block'}>
            {prayer.prayerCount}
          </span>
          {' '}{prayer.prayerCount === 1 ? 'person has' : 'people have'} prayed for this
        </p>

        {error && <p className="text-xs text-destructive">{error}</p>}

        {localStatus === 'answered' && prayer.testimony && (
          <div className="border-l-4 border-amber-400 pl-3">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-1">Testimony</p>
            <p className="text-sm">{prayer.testimony}</p>
            {prayer.imageUrl && (
              <div className="relative w-full h-48 mt-2">
                <Image
                  src={prayer.imageUrl}
                  alt="Testimony photo"
                  fill
                  sizes="(max-width: 768px) 100vw, 42rem"
                  className="object-cover rounded-lg"
                />
              </div>
            )}
          </div>
        )}

        {isOwnPrayer && <PrayerMessages messages={messages} />}

        {/* Own prayer card action area */}
        {isOwnPrayer && (
          <div className="flex items-center justify-between mt-4">
            <span className="text-sm text-muted-foreground">
              {localStatus === 'answered'
                ? 'Answered'
                : localStatus === 'expired'
                ? 'Expired'
                : 'Active'}
            </span>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="ghost" onClick={handleCopyLink} className="px-2">
                <Share2 className="h-4 w-4" />
                <span className="sr-only">{copied ? 'Copied!' : 'Share Link'}</span>
              </Button>
              <PrayerCardMenu
                variant="own"
                onEdit={() => setEditDialogOpen(true)}
                onMarkAnswered={localStatus === 'active' ? () => setTestimonyDialogOpen(true) : undefined}
                onDelete={showDelete ? () => setDeleteDialogOpen(true) : undefined}
              />
            </div>
          </div>
        )}

        {/* Community prayer card action area */}
        {!isOwnPrayer && (
          <>
            {localStatus === 'active' && (
              <AdoptPrayerButton
                prayerId={prayer.id}
                initialAdopted={isAdopted}
                initialCount={adoptionCount}
              />
            )}
            <div className="flex items-center gap-2 mt-4">
              <div className="flex-1" />
              <Button size="sm" variant="ghost" onClick={handleCopyLink} className="px-2">
                <Share2 className="h-4 w-4" />
                <span className="sr-only">{copied ? 'Copied!' : 'Share Link'}</span>
              </Button>
              <Button size="sm" variant="ghost" className="px-2" render={<Link href={`/p/${prayer.id}`} />}>
                <ExternalLink className="h-4 w-4" />
                <span className="sr-only">View</span>
              </Button>
              <PrayerCardMenu
                variant="community"
                onAdopt={handleAdopt}
                onReport={handleReport}
              />
            </div>
          </>
        )}

        <CrisisResources context={help} onClose={() => setHelp(null)} />

        {/* Dialogs — own prayer only */}
        {isOwnPrayer && (
          <>
            {editDialogOpen && (
            <PrayerEditDialog
              prayer={{
                content: prayer.content,
                isUrgent: prayer.isUrgent ?? false,
                displayName: (!prayer.isAnonymous && prayer.displayName) || '',
              }}
              // Hidden, not closed, while help is showing: their words stay.
              open={!help}
              onOpenChange={setEditDialogOpen}
              onSave={async (data) => {
                const fd = new FormData();
                fd.set('prayerId', prayer.id);
                fd.set('content', data.content);
                fd.set('isUrgent', String(data.urgent));
                fd.set('displayName', data.displayName);
                const result = await updatePrayerAction(fd);
                if (result.showHelp) setHelp('not-shared');
                if (!result.success) throw new Error(result.error);
              }}
            />
            )}
            {testimonyDialogOpen && (
            <PrayerTestimonyDialog
              prayerId={prayer.id}
              open={!help}
              onOpenChange={setTestimonyDialogOpen}
              onConfirm={async (data) => {
                const fd = new FormData();
                fd.set('prayerId', prayer.id);
                if (data.testimony) fd.set('testimony', data.testimony);
                if (data.imageUrl) fd.set('imageUrl', data.imageUrl);
                if (data.videoUrl) {
                  fd.set('videoUrl', data.videoUrl);
                  if (data.videoDurationSeconds != null) {
                    fd.set('videoDurationSeconds', String(data.videoDurationSeconds));
                  }
                }
                const result = await markAnsweredAction(fd);
                if (result.showHelp) setHelp(result.success ? 'shared' : 'not-shared');
                if (!result.success) throw new Error(result.error);
                setLocalStatus('answered');
                setShowCelebration(true);
              }}
            />
            )}
            {showDelete && deleteDialogOpen && (
              <PrayerDeleteDialog
                open={deleteDialogOpen}
                onOpenChange={setDeleteDialogOpen}
                onConfirm={async () => {
                  const fd = new FormData();
                  fd.set('prayerId', prayer.id);
                  const result = await deletePrayerAction(fd);
                  if (!result.success) {
                    setError(result.error);
                    throw new Error(result.error);
                  }
                  setDeleted(true);
                }}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
