'use server';

import { auth } from '@/lib/auth';
import { db } from '@/db';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { readStopKey } from '@/lib/unsubscribe';
import { chooseEmails, stopEmails } from '@/services/email-choice.service';

const displayNameSchema = z.object({
  name: z.string().trim().min(1).max(50),
});

export async function updateDisplayNameAction(_prev: unknown, formData: FormData): Promise<{ success: boolean; error?: string }> {
  const session = await auth();
  if (!session?.user?.id) redirect('/sign-in');

  const parsed = displayNameSchema.safeParse({ name: formData.get('name') });
  if (!parsed.success) return { success: false, error: 'Name must be between 1 and 50 characters.' };

  await db
    .update(users)
    .set({ name: parsed.data.name })
    .where(eq(users.id, session.user.id));

  revalidatePath('/settings');
  revalidatePath('/profile');
  return { success: true };
}

export async function updateEmailChoiceAction(_prev: unknown, formData: FormData): Promise<{ success: boolean }> {
  const session = await auth();
  if (!session?.user?.id) redirect('/sign-in');

  await chooseEmails(session.user.id, { emails: formData.get('emails') === 'on', morning: formData.get('morning') === 'on' });
  revalidatePath('/settings');
  return { success: true };
}

type EmailResult = { success: true } | { success: false; error: string };
const FAILED = { success: false, error: 'Something went wrong. Please try again.' } as const;

/** From My Prayers. Leaves the morning email as it was: off. */
export async function turnOnEmailsAction(): Promise<EmailResult> {
  const session = await auth();
  if (!session?.user?.id) redirect('/sign-in');
  try {
    await chooseEmails(session.user.id, { emails: true, morning: false });
    return { success: true };
  } catch (err) {
    console.error('[turnOnEmails]', err);
    return FAILED;
  }
}

/** From the link in an email, without signing in. The key is the proof. */
export async function stopEmailsAction(key: string): Promise<EmailResult> {
  const userId = typeof key === 'string' ? readStopKey(key) : null;
  if (!userId) return FAILED;
  try {
    await stopEmails(userId);
    return { success: true };
  } catch (err) {
    console.error('[stopEmails]', err);
    return FAILED;
  }
}

const quietHoursSchema = z.object({
  quietHoursEnabled: z.boolean(),
  quietHoursStart: z.number().int().min(0).max(23).nullable(),
  quietHoursEnd: z.number().int().min(0).max(23).nullable(),
  quietHoursTimezone: z.string().nullable(),
});

export async function updateQuietHoursAction(_prev: unknown, formData: FormData): Promise<{ success: boolean }> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect('/sign-in');
  }

  const enabled = formData.get('quietHoursEnabled') === 'on';
  const parsed = quietHoursSchema.safeParse({
    quietHoursEnabled: enabled,
    quietHoursStart: enabled ? parseInt(formData.get('quietHoursStart') as string, 10) : null,
    quietHoursEnd: enabled ? parseInt(formData.get('quietHoursEnd') as string, 10) : null,
    quietHoursTimezone: enabled ? (formData.get('quietHoursTimezone') as string) || null : null,
  });
  if (!parsed.success) return { success: false };

  await db
    .update(users)
    .set({
      quietHoursStart: parsed.data.quietHoursStart,
      quietHoursEnd: parsed.data.quietHoursEnd,
      quietHoursTimezone: parsed.data.quietHoursTimezone,
    })
    .where(eq(users.id, session.user.id));

  revalidatePath('/settings');
  return { success: true };
}
