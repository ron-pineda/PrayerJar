/**
 * Every link an outbound email template hard-codes must point at a page that
 * exists (pj-s28-11).
 *
 * Emails shipped links to /settings/notifications (never a route) and a
 * literal `href="{unsubscribeUrl}"` string that nothing ever substituted.
 * Neither shows up in a browser test, because nobody clicks email links in
 * CI. This scans the template source and resolves each site path against the
 * app's page.tsx files, treating `${...}` as a dynamic segment and ignoring
 * (route groups).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const EMAILS_DIR = path.resolve(__dirname);
const APP_DIR = path.resolve(__dirname, '../app');

function listFiles(dir: string, match: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, match));
    else if (match(entry.name)) out.push(full);
  }
  return out;
}

/** Page routes as segment arrays, with (group) segments removed. */
const pageRoutes: string[][] = listFiles(APP_DIR, (f) => f === 'page.tsx').map((file) =>
  path
    .relative(APP_DIR, path.dirname(file))
    .split(path.sep)
    .filter((seg) => seg && !(seg.startsWith('(') && seg.endsWith(')')))
);

function routeExists(urlPath: string): boolean {
  const segs = urlPath.split('/').filter(Boolean);
  return pageRoutes.some(
    (route) =>
      route.length === segs.length &&
      route.every((r, i) => {
        const s = segs[i];
        if (s === ':dynamic') return r.startsWith('[');
        return r === s || r.startsWith('[');
      })
  );
}

const templates = listFiles(
  EMAILS_DIR,
  (f) => f.endsWith('.tsx') && !f.includes('.test.')
);

/** Site paths linked from a template: absolute prayerjar.org links and `${BASE_URL}/...` links. */
function linkedPaths(source: string): string[] {
  const paths: string[] = [];
  const re = /(?:https:\/\/prayerjar\.org|\$\{BASE_URL\})(\/[^"'`\s?#]*)?/g;
  for (const m of source.matchAll(re)) {
    const raw = m[1] ?? '/';
    // Asset files (e.g. /email-assets/mark.png) are static files, not pages.
    if (/\.[a-z0-9]+$/i.test(raw)) continue;
    paths.push(raw.replace(/\$\{[^}]+\}/g, ':dynamic'));
  }
  return paths;
}

describe('outbound email links (pj-s28-11)', () => {
  it('finds the templates', () => {
    expect(templates.length).toBeGreaterThan(5);
  });

  it.each(templates.map((t) => [path.basename(t), t]))(
    '%s links only to routes that exist',
    (_name, file) => {
      const source = fs.readFileSync(file, 'utf8');

      // A quoted "{placeholder}" is a literal string in JSX, never substituted.
      expect(source).not.toMatch(/href="\{[^}]*\}"/);

      const missing = linkedPaths(source).filter((p) => !routeExists(p));
      expect(missing).toEqual([]);
    }
  );
});
