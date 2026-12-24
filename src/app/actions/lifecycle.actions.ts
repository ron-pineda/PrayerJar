'use server';

import { auth } from '@/lib/auth';
import { readDisplayName, textToCheck } from '@/lib/display-name';
import { markPrayerAnswered, deletePrayer, updatePrayer } from '@/services/prayer.service';
import { runAfter } from '@/lib/run-after';
import { notifyPrayerAnswered } from '@/services/notification.service';
import { ourBlobUrls } from '@/services/blob-cleanup';
import { moderateContent } from '@/services/ai.service';
import { checkPublicText } from '@/services/public-text';
import { logModerationRejection } from '@/services/moderation-log.service';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

// Uploads are checked on the way in, so a file from anywhere else is not.
const ownUpload = z.string().refine((url) => ourBlobUrls([url]).length === 1, 'Please add the file again.');

const answeredSchema = z.object({
  prayerId: z.string().uuid(),
  testimony: z.string().max(2000).optional(),
  imageUrl: ownUpload.nullable().optional(),
  videoUrl: ownUpload.nullable().optional(),
  videoDurationSeconds: z.coerce.number().int().min(0).nullable().optional(),
});

/** `showHelp`: their words made the automatic check worry about them. */
export type LifecycleResult =
  | { success: true; showHelp?: boolean }
  | { success: false; error: string; showHelp?: boolean };

export async function markAnsweredAction(formData: FormData): Promise<LifecycleResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: 'You must be signed in.' };
  }

  const parsed = answeredSchema.safeParse({
    prayerId: formData.get('prayerId'),
    testimony: formData.get('testimony') || undefined,
    imageUrl: formData.get('imageUrl') || null,
    videoUrl: formData.get('videoUrl') || null,
    videoDurationSeconds: formData.get('videoDurationSeconds') || null,
  });

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  let showHelp = false;
  if (parsed.data.testimony) {
    const check = await checkPublicText(parsed.data.testimony, {
      userId: session.user.id, contentType: 'testimony', sourceRoute: 'actions/lifecycle.markAnswered', prayerId: parsed.data.prayerId,
    });
    showHelp = check.showHelp;
    if (check.refusal) return { success: false, error: check.refusal, showHelp };
  }

  let updated: boolean;
  try {
    updated = Boolean(await markPrayerAnswered(
      parsed.data.prayerId,
      session.user.id,
      parsed.data.testimony,
      parsed.data.imageUrl ?? undefined,
      parsed.data.videoUrl ?? undefined,
      parsed.data.videoDurationSeconds ?? undefined
    ));
  } catch (err) {
    console.error('[markAnsweredAction] save failed:', err);
    return { success: false, error: 'Something went wrong. Please try again.', showHelp };
  }

  if (!updated) {
    return { success: false, error: 'Prayer not found or you do not own it.', showHelp };
  }

  runAfter('notifyPrayerAnswered', () => notifyPrayerAnswered(parsed.data.prayerId));
  revalidatePath('/my-prayers');
  revalidatePath('/praise-wall');
  return { success: true, showHelp };
}

export async function updatePrayerAction(formData: FormData): Promise<LifecycleResult> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, error: 'You must be signed in.' };

  const parsed = z.object({
    prayerId: z.string().uuid(),
    content: z.string().trim().min(3).max(1000),
    isUrgent: z.boolean(),
  }).safeParse({
    prayerId: formData.get('prayerId'),
    content: formData.get('content'),
    isUrgent: formData.get('isUrgent') === 'true',
  });

  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const called = readDisplayName(formData.get('displayName'));
  if (!called.ok) return { success: false, error: called.error };

  const moderation = await moderateContent(textToCheck(parsed.data.content, called.name));
  if (moderation.selfHarm) {
    logModerationRejection({
      userId: session.user.id,
      contentType: 'prayer',
      contentSnippet: parsed.data.content,
      category: 'selfHarm',
      sourceRoute: 'actions/lifecycle.updatePrayer',
    }).catch(() => {});
    return {
      success: false,
      showHelp: true,
      error:
        "Your change wasn't saved. If you are in crisis, please reach someone now: call or text 988 in the US, or visit findahelpline.com.",
    };
  }
  if (!moderation.safe) {
    logModerationRejection({
      userId: session.user.id,
      contentType: 'prayer',
      contentSnippet: parsed.data.content,
      category: 'other',
      sourceRoute: 'actions/lifecycle.updatePrayer',
    }).catch(() => {});
    return { success: false, error: 'Your message was flagged by our content filter. Please revise and try again.' };
  }

  const updated = await updatePrayer(parsed.data.prayerId, session.user.id, {
    content: parsed.data.content,
    isUrgent: parsed.data.isUrgent,
    displayName: called.name,
    isAnonymous: called.name === null,
  });

  if (!updated) return { success: false, error: 'Prayer not found or you do not own it.' };

  revalidatePath('/my-prayers');
  return { success: true };
}

export async function deletePrayerAction(formData: FormData): Promise<LifecycleResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: 'You must be signed in.' };
  }

  const prayerId = formData.get('prayerId');
  if (typeof prayerId !== 'string' || !prayerId) {
    return { success: false, error: 'Invalid prayer ID.' };
  }

  let deleted: boolean;
  try {
    deleted = await deletePrayer(prayerId, session.user.id);
  } catch (err) {
    console.error('[deletePrayerAction] delete failed:', err);
    return {
      success: false,
      error: 'We could not delete this prayer. Nothing was removed. Please try again.',
    };
  }
  if (!deleted) {
    return { success: false, error: 'Prayer not found or you do not own it.' };
  }

  revalidatePath('/my-prayers');
  return { success: true };
}
