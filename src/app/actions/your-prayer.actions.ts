'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { readPrivateKey } from '@/lib/private-link';
import { checkRateLimit } from '@/lib/rate-limit';
import { runAfter } from '@/lib/run-after';
import { isUuid } from '@/lib/uuid';
import { ourBlobUrls } from '@/services/blob-cleanup';
import { notifyPrayerAnswered } from '@/services/notification.service';
import { checkPublicText } from '@/services/public-text';
import { addUpdate, answerPrayer, removeUpdate, type Owner } from '@/services/your-prayer.service';

export type YourPrayerRef = { prayerId: string; privateKey?: string };
export type YourPrayerResult =
  | { success: true; showHelp: boolean }
  | { success: false; error: string; showHelp?: boolean };

const NOT_YOURS = { success: false, error: "We can't change this prayer. Please reload the page and try again." } as const;
const BROKEN = { success: false, error: 'Something went wrong. Please try again.' } as const;

/** A private link decides on its own: it works the same whoever is signed in. */
async function whose(ref: YourPrayerRef): Promise<{ id: string; owner: Owner; userId: string | null } | null> {
  if (ref.privateKey !== undefined) {
    const id = readPrivateKey(ref.privateKey);
    return id ? { id, owner: { privateLink: true }, userId: null } : null;
  }
  const userId = (await auth())?.user?.id;
  return userId && isUuid(ref.prayerId) ? { id: ref.prayerId, owner: { userId }, userId } : null;
}

async function change(
  ref: YourPrayerRef,
  words: string,
  contentType: 'prayer' | 'testimony',
  save: (id: string, owner: Owner) => Promise<boolean>,
): Promise<YourPrayerResult> {
  // Outside the try: help is still offered when saving fails.
  let showHelp = false;
  try {
    const yours = await whose(ref);
    if (!yours) return NOT_YOURS;
    const rate = await checkRateLimit('prayer_update', yours.userId ?? yours.id);
    if (!rate.allowed) return { success: false, error: "You've shared a lot in the last hour. Please try again later." };

    if (words) {
      const check = await checkPublicText(words, {
        userId: yours.userId, contentType, sourceRoute: 'actions/your-prayer', prayerId: yours.id,
      });
      showHelp = check.showHelp;
      if (check.refusal) return { success: false, error: check.refusal, showHelp };
    }
    if (!(await save(yours.id, yours.owner))) return { ...NOT_YOURS, showHelp };
    revalidatePath('/my-prayers');
    revalidatePath('/praise-wall');
    revalidatePath('/');
    return { success: true, showHelp };
  } catch (err) {
    console.error('[your-prayer]', err);
    return { ...BROKEN, showHelp };
  }
}

export async function shareUpdateAction(ref: YourPrayerRef, words: string): Promise<YourPrayerResult> {
  const parsed = z.string().trim().min(1, 'Please write a few words.').max(500).safeParse(words);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  return change(ref, parsed.data, 'prayer', (id, owner) => addUpdate(id, owner, parsed.data));
}

// Uploads are checked on the way in, so an address from anywhere else is not.
const answerSchema = z.object({
  story: z.string().trim().max(2000),
  imageUrl: z.string().refine((url) => ourBlobUrls([url]).length === 1, 'Please add the photo again.').nullable(),
});

export async function answerPrayerAction(ref: YourPrayerRef, story: string, imageUrl: string | null): Promise<YourPrayerResult> {
  const parsed = answerSchema.safeParse({ story, imageUrl });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const { data } = parsed;
  return change(ref, data.story, 'testimony', async (id, owner) => {
    const saved = await answerPrayer(id, owner, data.story || null, data.imageUrl);
    if (saved) runAfter('notifyPrayerAnswered', () => notifyPrayerAnswered(id));
    return saved;
  });
}

export async function removeUpdateAction(ref: YourPrayerRef, updateId: string): Promise<YourPrayerResult> {
  try {
    const yours = await whose(ref);
    if (!yours || !isUuid(updateId) || !(await removeUpdate(updateId, yours.id, yours.owner))) return NOT_YOURS;
    revalidatePath('/my-prayers');
    return { success: true, showHelp: false };
  } catch (err) {
    console.error('[your-prayer]', err);
    return BROKEN;
  }
}
