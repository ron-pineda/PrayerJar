/** Who gets it and what it counts is tested against real Postgres in mail.integration.test.ts. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({ people: [] as object[], send: vi.fn() }));
vi.mock('@/db', () => ({
  db: {
    select: (fields?: object) => {
      const rows = fields ? [{ n: 2 }] : h.people;
      const chain = { from: () => chain, innerJoin: () => chain, where: () => Promise.resolve(rows) };
      return chain;
    },
  },
}));
vi.mock('@/services/email.service', () => ({ sendMorningEmail: h.send }));
vi.mock('@/services/homepage.service', () => ({ getJar: vi.fn().mockResolvedValue({ waiting: 3 }) }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { GET } from './route';

const ask = (secret?: string) =>
  GET(new NextRequest('http://localhost/api/cron/morning-email', { headers: secret ? { authorization: `Bearer ${secret}` } : {} }));
const person = (id: string) => ({ id, email: `${id}@example.invalid`, name: 'Maria Lopez' });

describe('GET /api/cron/morning-email', () => {
  beforeEach(() => { process.env.CRON_SECRET = 'test-secret'; h.send.mockReset().mockResolvedValue(undefined); h.people = []; });

  it('refuses anyone but the scheduler', async () => {
    expect((await ask()).status).toBe(401);
    expect((await ask('wrong')).status).toBe(401);
    expect(h.send).not.toHaveBeenCalled();
  });

  it('uses a first name only, and one bad address does not stop the rest', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.people = [person('a'), person('b')];
    h.send.mockRejectedValueOnce(new Error('refused'));
    expect(await (await ask('test-secret')).json()).toEqual({ sent: 1, failed: 1 });
    expect(h.send.mock.calls[1][1]).toMatchObject({ name: 'Maria', prayedYesterday: 2, waiting: 3 });
  });
});
