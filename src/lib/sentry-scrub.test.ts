import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ init: h.init, replayIntegration: vi.fn() }));

const KEY = '3f0c9a51-7d1e-8b42-9c11-aabbccddeeff.c2lnbmF0dXJl';
const event = () => ({
  transaction: `GET /yours/${KEY}`,
  request: { url: `https://prayerjar.org/yours/${KEY}?a=1`, headers: { referer: `https://prayerjar.org/yours/${KEY}` } },
  contexts: { nextjs: { request_path: `/yours/${KEY}` }, trace: { data: { 'http.target': `/yours/${KEY}` } } },
  spans: [{ description: `GET /yours/${KEY}`, data: { url: `x?next=%2Fyours%2F${KEY}` } }],
  breadcrumbs: [{ data: { from: '/', to: `/yours/${KEY}` } }],
  tags: { stop: `/unsubscribe/${KEY}` },
  exception: { values: [{ value: `failed at /yours/${KEY}` }] },
});

describe.each(['server', 'edge', 'client'])('error reports from the %s', (name) => {
  beforeEach(() => { vi.resetModules(); h.init.mockClear(); });

  it('never carry the key of a private link, in any field', async () => {
    await import(`../../sentry.${name}.config.ts`);
    const options = h.init.mock.lastCall![0];
    for (const hook of ['beforeSend', 'beforeSendTransaction', 'beforeSendSpan']) {
      const sent = JSON.stringify(options[hook](event()));
      expect(sent, hook).not.toContain('c2lnbmF0dXJl');
      expect(sent, hook).toContain('/yours/[key]');
    }
  });
});

it('nobody on this site is ever screen recorded', () => {
  expect(readFileSync('sentry.client.config.ts', 'utf8')).not.toMatch(/replayIntegration|replays\w+SampleRate/);
});
