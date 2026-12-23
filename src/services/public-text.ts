import { notifyAdmins } from '@/lib/admin-notify';
import { containsContactDetails } from '@/lib/contact-details';
import { moderateContent } from './ai.service';
import { logModerationRejection } from './moderation-log.service';

/**
 * The check for words someone adds to a prayer they already shared. Like the
 * prayer itself, they go out if the AI check is down (pj-s28-21).
 *
 * `showHelp` must reach the person whatever happens next, even when their words
 * are refused or cannot be saved: the admin email says help was offered.
 */
export async function checkPublicText(
  text: string,
  about: { userId: string | null; contentType: 'prayer' | 'testimony'; sourceRoute: string; prayerId: string },
): Promise<{ refusal: string | null; showHelp: boolean }> {
  const { safe, selfHarm } = await moderateContent(text);
  if (!safe) {
    logModerationRejection({
      userId: about.userId,
      contentType: about.contentType,
      contentSnippet: text,
      category: selfHarm ? 'selfHarm' : 'other',
      sourceRoute: about.sourceRoute,
    }).catch(() => {});
  } else if (selfHarm) {
    notifyAdmins({
      subject: '[URGENT] Words written on a prayer may be from someone in crisis',
      body: 'The automatic check was concerned by words someone added, or tried to add, to their prayer. They were offered crisis help.',
      link: `https://prayerjar.org/p/${about.prayerId}`,
    }).catch(() => {});
  }

  // After the check above, so a phone number never hides that someone is in danger.
  const refusal = !safe
    ? "Your words weren't shared because our automatic check flagged them. Please try different words."
    : containsContactDetails(text)
      ? 'To keep people safe, please leave out phone numbers, emails, links and payment details.'
      : null;
  return { refusal, showHelp: selfHarm };
}
