import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Promises and stories that were on the site and are not true. */
const UNTRUE: [string, RegExp][] = [
  ['a reply deadline nobody can keep', /(within|respond in) (one|1) business day|within 24 hours/i],
  ['review before posting', /reviewed (by AI )?before it goes live/i],
  ['the invented hospital story', /2am on a Tuesday|How a 2am moment/i],
  ['a private option that does not exist', /"Church Only"|Church Only — visible|your church only, or private|keep it private between you/i],
  ['paid church plans', /Churches can subscribe/i],
];

const files = readdirSync('src', { recursive: true })
  .map((f) => path.join('src', String(f)))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));

describe('nothing on the site claims what is not true', () => {
  it.each(UNTRUE)('no page mentions %s', (_name, claim) => {
    expect(files.filter((f) => claim.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
});
