'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { addMessage, prayForRequest, ModerationError, type MessageRefusal } from '@/services/interaction.service';
import { checkRateLimit } from '@/lib/rate-limit';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { refreshActivityLevel } from '@/lib/progressive-disclosure';

const praySchema = z.object({
  prayerId: z.string().uuid(),
  isAnonymous: z.boolean(),
});

const messageSchema = z.object({
  interactionId: z.string().uuid(),
  message: z.string().trim().min(1, 'Write a few words first, or choose Not now.').max(500),
  isAnonymous: z.boolean(),
});

const REFUSALS: Record<MessageRefusal, string> = {
  'contact-details':
    'To keep people safe, please leave out phone numbers, emails, links, usernames and payment names.',
  unavailable: "Your prayer was counted, but we can't send messages right now. Please try again in a little while.",
  moderation: "We couldn't send this message. Please try different words.",
  'not-found': "Your prayer was counted, but this message can't be added any more.",
};

export type PrayResult =
  | { success: true; interactionId: string }
  | { success: false; error: string };

export async function prayForRequestAction(formData: FormData): Promise<PrayResult> {
  const session = await auth();
  const parsed = praySchema.safeParse({
    prayerId: formData.get('prayerId'),
    isAnonymous: formData.get('isAnonymous') === 'true',
  });

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  try {
    const interaction = await prayForRequest({
      prayerId: parsed.data.prayerId,
      userId: session?.user?.id ?? null,
      isAnonymous: parsed.data.isAnonymous,
    });
    revalidatePath('/pray');
    if (session?.user?.id) {
      refreshActivityLevel(session.user.id).catch(() => {});
    }
    return { success: true, interactionId: interaction.id };
  } catch (err) {
    console.error('[prayForRequestAction]', err);
    return { success: false, error: 'Something went wrong. Please try again.' };
  }
}

export type AddMessageResult = 
  | { success: true; showHelp: boolean }
  | { success: false; error: string; showHelp?: boolean };

export async function addMessageAction(formData: FormData): Promise<AddMessageResult> {
  const session = await auth();
  const parsed = messageSchema.safeParse({
    interactionId: formData.get('interactionId'),
    message: formData.get('message'),
    isAnonymous: formData.get('isAnonymous') === 'true',
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const userId = session?.user?.id ?? null;
  const ip = (await headers()).get('x-forwarded-for') ?? 'unknown';
  const rate = await checkRateLimit('message', userId ?? ip);
  if (!rate.allowed) {
    return { success: false, error: "You've sent a lot of messages in the last hour. Please try again later." };
  }

  try {
    const { selfHarm } = await addMessage({ ...parsed.data, userId });
    return { success: true, showHelp: selfHarm };
  } catch (err) {
    if (err instanceof ModerationError) {
      return { success: false, error: REFUSALS[err.message as MessageRefusal], showHelp: err.selfHarm };
    }
    console.error('[addMessageAction]', err);
    return { success: false, error: 'Something went wrong. Please try again.' };
  }
}
