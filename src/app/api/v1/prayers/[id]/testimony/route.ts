import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { db } from '@/db';
import { prayers } from '@/db/schema';
import { checkPublicText } from '@/services/public-text';
import { getTestimonyById } from '@/services/prayer.service';
import { eq, and, isNotNull } from 'drizzle-orm';
import { z } from 'zod';

const putSchema = z.object({
  story: z.string().min(1).max(5000),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const parsed = putSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  // Verify prayer exists, belongs to current user, and is answered
  const [prayer] = await db
    .select({ id: prayers.id, authorId: prayers.authorId, answeredAt: prayers.answeredAt })
    .from(prayers)
    .where(
      and(
        eq(prayers.id, id),
        eq(prayers.authorId, session.user.id),
        isNotNull(prayers.answeredAt)
      )
    )
    .limit(1);

  if (!prayer) {
    return NextResponse.json(
      { error: 'Prayer not found, not yours, or not answered' },
      { status: 404 }
    );
  }

  const check = await checkPublicText(parsed.data.story, {
    userId: session.user.id, contentType: 'testimony', sourceRoute: 'api/prayers/testimony', prayerId: id,
  });
  if (check.refusal) return NextResponse.json({ error: check.refusal, showHelp: check.showHelp }, { status: 422 });

  await db
    .update(prayers)
    .set({ testimonyStory: parsed.data.story })
    .where(eq(prayers.id, id));

  return NextResponse.json({ success: true, showHelp: check.showHelp });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Same read as the /testimony/[id] page: answered, not a group prayer, not
  // removed by moderation, and no author for anonymous prayers (pj-s28-17).
  const result = await getTestimonyById(id);
  if (!result) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const { prayer, author } = result;
  return NextResponse.json({
    prayer: {
      id: prayer.id,
      content: prayer.content,
      testimonyStory: prayer.testimonyStory,
      answeredAt: prayer.answeredAt,
      category: prayer.category,
    },
    author,
  });
}
