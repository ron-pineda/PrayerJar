import type { Prayer } from '@/db/schema';

/**
 * The only prayer fields any public surface may send to a browser: public JSON
 * endpoints, server actions, and props handed to client components (pj-s28-17).
 *
 * This is a whitelist on purpose. Spreading a prayers row leaked authorId (the
 * author's identity, even on anonymous prayers), latitude/longitude, country,
 * groupId and churchId. A column added to the schema later stays private until
 * someone adds it here.
 *
 * Never add: authorId, latitude, longitude, country, groupId, churchId,
 * transcription, expiresAt, followUpSentAt.
 */
export type PublicPrayer = Pick<
  Prayer,
  | 'id'
  | 'content'
  | 'category'
  | 'tags'
  | 'isUrgent'
  | 'isAnonymous'
  | 'displayName'
  | 'status'
  | 'suggestedVerse'
  | 'imageUrl'
  | 'prayerCount'
  | 'createdAt'
  | 'answeredAt'
  | 'testimony'
  | 'testimonyStory'
>;

export const PUBLIC_PRAYER_FIELDS = [
  'id',
  'content',
  'category',
  'tags',
  'isUrgent',
  'isAnonymous',
  'displayName',
  'status',
  'suggestedVerse',
  'imageUrl',
  'prayerCount',
  'createdAt',
  'answeredAt',
  'testimony',
  'testimonyStory',
] as const satisfies readonly (keyof PublicPrayer)[];

export function toPublicPrayer(row: PublicPrayer): PublicPrayer {
  return {
    id: row.id,
    content: row.content,
    category: row.category,
    tags: row.tags,
    isUrgent: row.isUrgent,
    isAnonymous: row.isAnonymous,
    displayName: row.isAnonymous ? null : row.displayName,
    status: row.status,
    suggestedVerse: row.suggestedVerse,
    imageUrl: row.imageUrl,
    prayerCount: row.prayerCount,
    createdAt: row.createdAt,
    answeredAt: row.answeredAt,
    testimony: row.testimony,
    testimonyStory: row.testimonyStory,
  };
}
