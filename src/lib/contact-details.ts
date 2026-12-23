/**
 * Does this text try to move someone off the site or ask for money?
 *
 * Messages go to people who are hurting, and that is who scammers look for.
 * This runs before the AI check and does not depend on it. It errs toward
 * blocking: the writer keeps their words and can take the detail out.
 */
const PATTERNS: RegExp[] = [
  /\bhttps?:\/\//i,
  /\bwww\./i,
  /\b[\w-]+\.(com|net|org|info|biz|xyz|io)\b/i,
  /\b[\w-]+\.(online|site|shop|app|link)\b/, // lower case only: "He is near.Link arms" is a sentence
  /\b[\w-]+\.[a-z]{2,4}\/\w/i, // bit.ly/abc, t.me/name
  /\bdot\s+(com|net|org)\b/i,
  /[\w.+-]+@[\w-]+\.\w/, // email
  /\w\s*[([]\s*at\s*[)\]]\s*\w/i, // name (at) gmail
  /(^|\s)@[a-z]\w+/i, // @handle
  /(^|\s)\$[a-z]\w+/i, // $cashtag
  /\b(whats\s?app|telegram|insta|instagram|snapchat|tiktok|facebook|(on|via) messenger|cash\s?app|venmo|paypal|zelle|western union|moneygram|bitcoin|gift cards?)\b/i,
  /\b\d{3}[-.\s]\d{4}\b/, // 555-1234
  /\d{8,}/, // unbroken number
  /\b0\d([-.\s]\d{2}){4}\b/, // 06 12 34 56 78
];

/** Runs of digits joined only by phone punctuation, long enough to dial. */
const DIGIT_RUN = /\+?\(?\d[\d\s().-]{7,}\d/g;

export function containsContactDetails(text: string): boolean {
  if (PATTERNS.some((p) => p.test(text))) return true;
  return (text.match(DIGIT_RUN) ?? []).some((run) => {
    if (run.replace(/\D/g, '').length < 9) return false;
    // Verses and years are also digits with spaces between ("41 10 13 2024"),
    // but they are not grouped the way people write phone numbers.
    return /^\+/.test(run) || /\d{3}\D{1,2}\d{3}\D{0,2}\d{3,4}/.test(run) || /\d{5,}/.test(run);
  });
}
