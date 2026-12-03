import { sql } from 'drizzle-orm';
import { prayers, reports } from '@/db/schema';

/**
 * NOT EXISTS guard: the prayer has no report an admin actioned with "Remove
 * Content" (that button sets the report to `'reviewed'`; see
 * moderation.service.ts). Added to author-initiated status changes so
 * moderated content cannot go back on the prayer wall or the praise wall
 * (pj-s28-10), to public single-prayer reads (pj-s28-15), and to the wall
 * reads behind /pray, /browse and the homepage snippet (pj-s28-17).
 * Written as raw SQL so it correlates on the prayers row in scope.
 *
 * Lives in its own module so services that only need the guard (homepage)
 * do not import prayer.service and its AI dependencies.
 */
export const notRemovedByModeration = sql`not exists (select 1 from ${reports} where ${reports.prayerId} = ${prayers.id} and ${reports.status} = 'reviewed')`;
