import type { NextRequest } from 'next/server';
import { getRandomPrayer, hasPrayedForOthers } from '@/services/prayer.service';
import { auth } from '@/lib/auth';
import type { CategoryValue } from '@/db/schema';
import { hasPrivateLink } from '@/lib/private-link';
import { toPublicPrayer } from '@/lib/public-prayer';
import { isUuid } from '@/lib/uuid';
import { getLatestUpdate } from '@/services/your-prayer.service';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const category = (searchParams.get('category') ?? 'any') as CategoryValue | 'any';
  const urgentOnly = searchParams.get('urgent') === '1';
  // Prayers this visitor prayed for since opening the page.
  const exclude = (searchParams.get('exclude') ?? '').split(',').filter(isUuid).slice(-100);
  const session = await auth();
  const userId = session?.user?.id;

  try {
    const prayer = await getRandomPrayer(category, urgentOnly, userId, exclude);
    if (!prayer) {
      const allPrayed =
        exclude.length > 0 || (!!userId && (await hasPrayedForOthers(category, urgentOnly, userId)));
      return Response.json({ prayer: null, reason: allPrayed ? 'all-prayed' : 'empty' }, { status: 200 });
    }
    const update = await getLatestUpdate(prayer.id);
    // Public shape only: no authorId or coordinates (pj-s28-17).
    // Signed out and without a private link, no one could read a message.
    return Response.json(
      {
        prayer: toPublicPrayer(prayer),
        canReceiveMessages: prayer.authorId !== null || hasPrivateLink(prayer.id),
        latestUpdate: update && { content: update.content, createdAt: update.createdAt },
      },
      { status: 200 },
    );
  } catch (err) {
    console.error('[prayers/random]', err);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}
