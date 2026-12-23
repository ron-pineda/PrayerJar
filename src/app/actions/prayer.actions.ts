'use server';

import { auth } from '@/lib/auth';
import { createPrayer, ModerationError } from '@/services/prayer.service';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { privateLinkPath } from '@/lib/private-link';
import { checkRateLimit } from '@/lib/rate-limit';
import { headers } from 'next/headers';
import { refreshActivityLevel } from '@/lib/progressive-disclosure';
import { readDisplayName } from '@/lib/display-name';
import { PRAYER_CATEGORIES, type CategoryValue } from '@/lib/utils';

const submitPrayerSchema = z.object({
  content: z.string().trim().min(3, 'Please write a few words.').max(1000),
  isUrgent: z.boolean(),
  imageUrl: z.string().url().nullable().optional(),
  audioUrl: z.string().url().nullable().optional(),
});

/**
 * 'general', missing and unknown values all mean "let the AI choose". A bad
 * category must never stop someone from posting (pj-s28-23).
 */
function chosenCategory(value: FormDataEntryValue | null): CategoryValue | undefined {
  return PRAYER_CATEGORIES.find((c) => c.value === value)?.value;
}

export type SubmitPrayerResult =
  | { success: true; prayerId: string; showHelp: boolean; /** Only for someone signed out. */ privatePath: string | null }
  | { success: false; error: string; selfHarm?: boolean; rateLimited?: boolean; retryAfterMs?: number };

export async function submitPrayerAction(
  formData: FormData
): Promise<SubmitPrayerResult> {
  const session = await auth();

  const parsed = submitPrayerSchema.safeParse({
    content: formData.get('content'),
    isUrgent: formData.get('isUrgent') === 'true',
    imageUrl: formData.get('imageUrl') || null,
    audioUrl: formData.get('audioUrl') || null,
  });

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  const called = readDisplayName(formData.get('displayName'));
  if (!called.ok) return { success: false, error: called.error };

  const headersList = await headers();
  const ip = headersList.get('x-forwarded-for') ?? 'unknown';
  const identifier = session?.user?.id ?? ip;
  const rateCheck = await checkRateLimit('submit', identifier);
  if (!rateCheck.allowed) {
    return {
      success: false,
      error: 'Too many requests. Please wait before submitting again.',
      rateLimited: true,
      retryAfterMs: rateCheck.retryAfterMs,
    };
  }

  // No link can be made without a secret, so the prayer must not claim one.
  const canSign = !session?.user?.id && privateLinkPath('') !== null;

  try {
    const prayer = await createPrayer({
      ...parsed.data,
      displayName: called.name,
      isAnonymous: called.name === null,
      category: chosenCategory(formData.get('category')),
      authorId: session?.user?.id ?? null,
      privateLink: canSign,
      imageUrl: parsed.data.imageUrl ?? null,
      audioUrl: parsed.data.audioUrl ?? null,
    });
    revalidatePath('/');
    if (session?.user?.id) {
      refreshActivityLevel(session.user.id).catch(() => {});
    }
    return {
      success: true,
      prayerId: prayer.id,
      showHelp: prayer.selfHarm,
      privatePath: canSign ? privateLinkPath(prayer.id) : null,
    };
  } catch (err) {
    if (err instanceof ModerationError) {
      if (err.selfHarm) return { success: false, error: 'selfHarm', selfHarm: true };
      return { success: false, error: "This wasn't posted because our automatic check flagged it. Please try different words." };
    }
    console.error('[submitPrayerAction]', err);
    return { success: false, error: 'Something went wrong. Please try again.' };
  }
}
