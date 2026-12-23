import type { NextRequest } from 'next/server';
import { getRandomPrayer, hasPrayedForOthers } from '@/services/prayer.service';
import { auth } from '@/lib/auth';
import type { CategoryValue } from '@/db/schema';
import { toPublicPrayer } from '@/lib/public-prayer';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const category = (searchParams.get('category') ?? 'any') as CategoryValue | 'any';
  const urgentOnly = searchParams.get('urgent') === '1';
  const session = await auth();
  const userId = session?.user?.id;

  try {
    const prayer = await getRandomPrayer(category, urgentOnly, userId);
    if (!prayer) {
      const allPrayed = !!userId && (await hasPrayedForOthers(category, urgentOnly, userId));
      return Response.json({ prayer: null, reason: allPrayed ? 'all-prayed' : 'empty' }, { status: 200 });
    }
    // Public shape only: no authorId or coordinates (pj-s28-17).
    return Response.json({ prayer: toPublicPrayer(prayer) }, { status: 200 });
  } catch (err) {
    console.error('[prayers/random]', err);
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}
