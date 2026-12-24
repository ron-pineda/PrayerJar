import { NextRequest, NextResponse } from 'next/server';
import { and, count, eq, gte, isNotNull, ne } from 'drizzle-orm';
import * as Sentry from '@sentry/nextjs';
import { db } from '@/db';
import { prayerInteractions, prayers, users } from '@/db/schema';
import { CATEGORY_VERSES } from '@/lib/category-verses';
import { firstName } from '@/lib/first-name';
import { sendMorningEmail } from '@/services/email.service';
import { getJar } from '@/services/homepage.service';

const DAY = 24 * 60 * 60 * 1000;
const VERSES = Object.values(CATEGORY_VERSES).flat();

/** Only for people who chose it. It carries no one else's words. */
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const people = await db
    .select()
    .from(users)
    .where(and(eq(users.notifyOnDigest, true), ne(users.emailPreference, 'off'), isNotNull(users.email)));
  if (people.length === 0) return NextResponse.json({ sent: 0, failed: 0 });

  const { waiting } = await getJar(1);
  const verse = VERSES[Math.floor(Date.now() / DAY) % VERSES.length];
  const since = new Date(Date.now() - DAY);

  let sent = 0;
  let failed = 0;
  for (const user of people) {
    try {
      const [prayed] = await db
        .select({ n: count() })
        .from(prayerInteractions)
        .innerJoin(prayers, eq(prayerInteractions.prayerId, prayers.id))
        .where(and(eq(prayers.authorId, user.id), gte(prayerInteractions.createdAt, since)));
      await sendMorningEmail({ ...user, email: user.email! }, { name: firstName(user.name), verse, prayedYesterday: Number(prayed?.n ?? 0), waiting });
      sent++;
    } catch (err) {
      failed++;
      Sentry.captureException(err);
      console.error('[morning-email] failed:', err);
    }
  }
  return NextResponse.json({ sent, failed });
}
