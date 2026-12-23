'use server';

import { auth } from '@/lib/auth';
import { db } from '@/db';
import { prayerInteractions, prayers, reports } from '@/db/schema';
import { readPrivateKey } from '@/lib/private-link';
import { checkRateLimit } from '@/lib/rate-limit';
import { headers } from 'next/headers';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { notifyAdmins } from '@/lib/admin-notify';

const VALID_REASONS = ['spam', 'inappropriate', 'not_a_prayer', 'harassment', 'other'] as const;

const reportSchema = z.object({
  prayerId: z.string().uuid('Invalid prayer ID'),
  reason: z.enum(VALID_REASONS, { message: 'Invalid reason' }),
});

export type SubmitReportResult = { success: true } | { error: string };

export async function submitReportAction(formData: FormData): Promise<SubmitReportResult> {
  const session = await auth();

  const parsed = reportSchema.safeParse({
    prayerId: formData.get('prayerId'),
    reason: formData.get('reason'),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const { prayerId, reason } = parsed.data;

  const headersList = await headers();
  const ip = headersList.get('x-forwarded-for') ?? 'unknown';
  const identifier = session?.user?.id ?? ip;
  const rateCheck = await checkRateLimit('report', identifier);
  if (!rateCheck.allowed) {
    return { error: 'Too many reports. Please wait before reporting again.' };
  }

  // Prevent duplicate reports from the same user
  if (session?.user?.id) {
    const existing = await db
      .select({ id: reports.id })
      .from(reports)
      .where(and(eq(reports.reporterId, session.user.id), eq(reports.prayerId, prayerId)))
      .limit(1);

    if (existing.length > 0) {
      return { success: true };
    }
  }

  await db.insert(reports).values({
    reporterId: session?.user?.id ?? null,
    prayerId,
    reason,
    status: 'pending',
  });

  if (reason === 'harassment') {
    notifyAdmins({
      subject: '[Admin] Harassment report submitted',
      body: `A user submitted a harassment report against prayer ID: ${prayerId}.\n\nReview it in the admin report queue.`,
      link: 'https://prayerjar.org/admin/queue',
    }).catch(() => {});
  }

  return { success: true };
}

/** Only the person a message was written to can see it, so only they can report it. */
export async function reportMessageAction(interactionId: string, privateKey?: string): Promise<SubmitReportResult> {
  const session = await auth();
  const heldId = privateKey ? readPrivateKey(privateKey) : null;
  // With a private link, the link is the proof, even if they have since signed in.
  const userId = heldId ? null : (session?.user?.id ?? null);
  if ((!userId && !heldId) || !z.string().uuid().safeParse(interactionId).success) {
    return { error: 'Please sign in and try again.' };
  }

  const [mine] = await db
    .select({ id: prayerInteractions.id })
    .from(prayerInteractions)
    .innerJoin(prayers, eq(prayers.id, prayerInteractions.prayerId))
    .where(and(eq(prayerInteractions.id, interactionId), heldId ? and(eq(prayers.id, heldId), isNull(prayers.authorId)) : eq(prayers.authorId, userId!)))
    .limit(1);
  if (!mine) return { error: 'We could not find that message.' };

  const rateCheck = await checkRateLimit('report', userId ?? heldId!);
  if (!rateCheck.allowed) return { error: 'Too many reports. Please wait before reporting again.' };

  // interactionId only: with prayerId set as well, "Remove Content" would take
  // down the author's own prayer along with the message.
  await db.insert(reports).values({ reporterId: userId, interactionId, reason: 'message', status: 'pending' });
  notifyAdmins({
    subject: '[Admin] A message was reported',
    body: 'Someone reported a message they received after asking for prayer.',
    link: 'https://prayerjar.org/admin/queue',
  }).catch(() => {});
  return { success: true };
}
