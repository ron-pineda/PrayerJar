import { describe, it, expect } from 'vitest';
import { containsContactDetails } from './contact-details';

describe('containsContactDetails', () => {
  it.each([
    'Text me at 555-123-4567',
    'call (555) 123 4567',
    '+44 7700 900123',
    '555-1234',
    'write to me: helper@example.com',
    'helper (at) example dot com',
    'see https://example.com/help',
    'visit www.example.org',
    'go to blessings-now.com for help',
    'bit.ly/abc123',
    'message me on WhatsApp',
    'find me on Telegram',
    'send to $gracehelper',
    'I can help, just CashApp me',
    'use Cash App or Venmo',
    'follow @pastor_help',
    'call me 91234567',
    '06 12 34 56 78',
    'find me on messenger',
    'my insta is johnsmith99',
    'snapchat john_1',
    'john (at) gmail',
  ])('blocks %s', (text) => expect(containsContactDetails(text)).toBe(true));

  it.each([
    'Lord, be near to Maria tonight. Amen.',
    'Psalm 119:105-112 carried me through this.',
    'Read 1 Corinthians 13:4-7 and 2 Corinthians 1:3-4.',
    'My surgery was on 12/14/2024 and God held me.',
    'It has been 2023-2024 since I felt peace.',
    'I prayed at 3:30 this morning.Be strong.',
    'God bless you.In Jesus name',
    'Praying for the $1,200 rent you need.',
    'A signal of hope to you all.',
    'He is near.Link arms with them.',
    'Isaiah 41 10 13 2024',
    'God sent a messenger to Elijah.',
    'We met at church in 1998 2004 and 2011.',
  ])('allows %s', (text) => expect(containsContactDetails(text)).toBe(false));
});
