import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, ne } from 'drizzle-orm';
import { db } from '@/db';
import { prayers, users } from '@/db/schema';
import { sendFollowupEmail } from '@/services/email.service';
import { notRemovedByModeration } from '@/services/public-visibility';

const HOUR = 60 * 60 * 1000;

/**
 * "How are you now?", once, from the third day. The window is a week wide so
 * a missed run is made up the next day. It is marked before sending, so nobody
 * can be asked twice, and unmarked if the email was refused.
 */
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = Date.now();
  const due = await db
    .select({ prayer: { id: prayers.id, content: prayers.content, prayerCount: prayers.prayerCount }, user: users })
    .from(prayers)
    .innerJoin(users, eq(users.id, prayers.authorId))
    .where(
      and(
        eq(prayers.status, 'active'),
        isNull(prayers.groupId),
        isNull(prayers.followUpSentAt),
        notRemovedByModeration,
        ne(users.emailPreference, 'off'),
        isNotNull(users.email),
        gte(prayers.createdAt, new Date(now - 7 * 24 * HOUR)),
        lte(prayers.createdAt, new Date(now - 68 * HOUR)),
      ),
    )
    .orderBy(desc(prayers.createdAt));

  // One email a person, about the newest, however many they shared.
  const byPerson = Map.groupBy(due, (row) => row.user.id);
  let sent = 0;
  let failed = 0;
  for (const rows of byPerson.values()) {
    const { user, prayer } = rows[0];
    const theirs = inArray(prayers.id, rows.map((r) => r.prayer.id));
    try {
      const claimed = await db
        .update(prayers)
        .set({ followUpSentAt: new Date() })
        .where(and(theirs, isNull(prayers.followUpSentAt)))
        .returning({ id: prayers.id });
      if (claimed.length === 0) continue; // another run has it
      await sendFollowupEmail({ ...user, email: user.email! }, prayer);
      sent++;
    } catch (err) {
      failed++;
      console.error('[prayer-followups] email failed:', err);
      await db.update(prayers).set({ followUpSentAt: null }).where(theirs).catch((e) => console.error('[prayer-followups] could not unmark, so no retry:', e));
    }
  }
  return NextResponse.json({ sent, failed });
}
