import { Resend } from 'resend';
import { firstName } from '@/lib/first-name';
import { render } from '@react-email/components';
import PrayedForEmail from '@/emails/prayer-notification';
import MessageEmail from '@/emails/encouragement-message';
import AnsweredEmail from '@/emails/prayer-answered';
import FollowupEmail from '@/emails/prayer-followup';
import MorningEmail from '@/emails/morning-email';
import { ChurchClaimVerifyEmail } from '@/emails/church-claim-verify';
import Welcome1Email from '@/emails/welcome-1';
import Welcome2Email from '@/emails/welcome-2';
import type { Verse } from '@/lib/category-verses';
import { quietUntil, type QuietHours } from '@/lib/quiet-hours';
import { stopEmailsPath } from '@/lib/unsubscribe';
import type { ReactElement } from 'react';
import { db } from '@/db';
import { prayerInteractions, users, welcomeDripStatus, churchAdminDripStatus } from '@/db/schema';
import ChurchWelcome1Email from '@/emails/church-welcome-1';
import ChurchWelcome2Email from '@/emails/church-welcome-2';
import ChurchWelcome3Email from '@/emails/church-welcome-3';
import { eq } from 'drizzle-orm';

const resend = new Resend(process.env.AUTH_RESEND_KEY ?? 're_placeholder');
const FROM = process.env.AUTH_EMAIL_FROM ?? 'Prayer Jar <noreply@prayerjar.org>';
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://prayerjar.org';

/** Someone with an account, and when they would rather not be disturbed. */
export type Recipient = { id: string; email: string } & Partial<QuietHours>;

/** Resend refuses more than a few emails a second, so they take turns. */
const BETWEEN_EMAILS_MS = 600;
let nextTurn = 0;
async function takeTurn() {
  const now = Date.now();
  const turn = Math.max(now, nextTurn);
  nextTurn = turn + BETWEEN_EMAILS_MS;
  if (turn > now) await new Promise((resolve) => setTimeout(resolve, turn - now));
}

/**
 * Every email to a person who prays or asks for prayer goes through here, so
 * each one can be stopped with a click and waits for the end of quiet hours.
 * Resend reports a refusal instead of throwing, so it is turned into an error.
 */
async function sendTo(to: Recipient, subject: string, template: (stopUrl: string) => ReactElement) {
  const path = stopEmailsPath(to.id);
  if (!path) throw new Error('AUTH_SECRET is not set, so emails would have no stop link');
  const email = template(`${BASE_URL}${path}`);
  const later = quietUntil({ quietHoursStart: to.quietHoursStart ?? null, quietHoursEnd: to.quietHoursEnd ?? null, quietHoursTimezone: to.quietHoursTimezone ?? null });
  await takeTurn();
  const { error } = await resend.emails.send({
    from: FROM,
    to: to.email,
    subject,
    html: await render(email),
    text: await render(email, { plainText: true }),
    headers: {
      'List-Unsubscribe': `<${BASE_URL}/api${path}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    ...(later ? { scheduledAt: later.toISOString() } : {}),
  });
  if (error) throw new Error(`email refused: ${error.message}`);
}

/** Enough to recognise their own prayer. */
const opening = (words: string) => (words.length > 200 ? `${words.slice(0, 200).trimEnd()}…` : words);

export async function sendPrayedForEmail(to: Recipient, prayer: { id: string; content: string }) {
  await sendTo(to, 'Someone prayed for you', (stopUrl) => PrayedForEmail({ prayer: opening(prayer.content), prayerId: prayer.id, stopUrl }));
}

export async function sendMessageEmail(to: Recipient, interactionId: string) {
  const [row] = await db
    .select({ message: prayerInteractions.message, hidden: prayerInteractions.isAnonymous, prayerId: prayerInteractions.prayerId, name: users.name })
    .from(prayerInteractions)
    .leftJoin(users, eq(users.id, prayerInteractions.userId))
    .where(eq(prayerInteractions.id, interactionId))
    .limit(1);
  if (!row?.message) return;
  const { message, prayerId } = row;
  const from = row.hidden ? null : firstName(row.name);
  await sendTo(to, `${from ?? 'Someone'} wrote a prayer for you`, (stopUrl) => MessageEmail({ message, from, prayerId, stopUrl }));
}

export async function sendAnsweredEmail(to: Recipient, prayer: { id: string; name: string | null; hasStory: boolean }) {
  await sendTo(
    to,
    prayer.name ? `${prayer.name}'s prayer was answered` : 'A prayer you prayed for was answered',
    (stopUrl) => AnsweredEmail({ name: prayer.name, hasStory: prayer.hasStory, prayerId: prayer.id, stopUrl }),
  );
}

export async function sendFollowupEmail(to: Recipient, prayer: { id: string; content: string; prayerCount: number }) {
  await sendTo(to, 'How are you now?', (stopUrl) => FollowupEmail({ prayer: opening(prayer.content), prayerCount: prayer.prayerCount, prayerId: prayer.id, stopUrl }));
}

export async function sendMorningEmail(to: Recipient, today: { name: string | null; verse: Verse; prayedYesterday: number; waiting: number }) {
  await sendTo(to, today.name ? `Good morning, ${today.name}` : 'Good morning', (stopUrl) => MorningEmail({ ...today, stopUrl }));
}

export async function sendClaimVerificationEmail(
  email: string,
  { claimerName, role, verifyUrl }: { claimerName: string; role: string; verifyUrl: string }
) {
  const html = await render(ChurchClaimVerifyEmail({ claimerName, role, verifyUrl }));

  await resend.emails.send({
    from: FROM,
    to: email,
    subject: "Verify your church listing on The Prayer Jar",
    html,
  });
}

export async function sendWelcome1Email(userId: string, email: string) {
  // First, so that a refused email here does not cost them the second one too.
  await db.insert(welcomeDripStatus).values({ userId }).onConflictDoNothing();
  await sendTo({ id: userId, email }, "Welcome. We're glad you're here.", (stopUrl) => Welcome1Email({ stopUrl }));
  await db.update(welcomeDripStatus).set({ email1SentAt: new Date() }).where(eq(welcomeDripStatus.userId, userId));
}

export async function sendWelcome2Email(to: Recipient) {
  await sendTo(to, 'Would you pray for someone today?', (stopUrl) => Welcome2Email({ stopUrl }));
  await db.update(welcomeDripStatus).set({ email2SentAt: new Date() }).where(eq(welcomeDripStatus.userId, to.id));
}

export async function sendChurchWelcome1Email(
  churchId: string,
  adminUserId: string,
  adminEmail: string,
  churchSlug: string,
  adminName?: string,
) {
  // Insert row first so the church is tracked even if send fails
  await db
    .insert(churchAdminDripStatus)
    .values({ churchId, adminUserId })
    .onConflictDoNothing();

  const html = await render(ChurchWelcome1Email({ churchSlug, adminName }));

  await resend.emails.send({
    from: FROM,
    to: adminEmail,
    subject: 'Your church is live on PrayerJar',
    html,
  });

  await db
    .update(churchAdminDripStatus)
    .set({ email1SentAt: new Date() })
    .where(eq(churchAdminDripStatus.churchId, churchId));
}

export async function sendChurchWelcome2Email(
  churchId: string,
  adminEmail: string,
  churchSlug: string,
) {
  const html = await render(ChurchWelcome2Email({ churchSlug }));

  await resend.emails.send({
    from: FROM,
    to: adminEmail,
    subject: 'Your prayer wall is waiting',
    html,
  });

  await db
    .update(churchAdminDripStatus)
    .set({ email2SentAt: new Date() })
    .where(eq(churchAdminDripStatus.churchId, churchId));
}

export async function sendChurchWelcome3Email(
  churchId: string,
  adminEmail: string,
  churchSlug: string,
) {
  const html = await render(ChurchWelcome3Email({ churchSlug }));

  await resend.emails.send({
    from: FROM,
    to: adminEmail,
    subject: 'Quick wins before Sunday',
    html,
  });

  await db
    .update(churchAdminDripStatus)
    .set({ email3SentAt: new Date() })
    .where(eq(churchAdminDripStatus.churchId, churchId));
}
