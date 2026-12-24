import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { render } from '@react-email/components';
import PrayedFor from './prayer-notification';
import Message from './encouragement-message';
import Answered from './prayer-answered';
import Followup from './prayer-followup';
import Morning from './morning-email';
import Welcome1 from './welcome-1';
import Welcome2 from './welcome-2';
import SignIn from './sign-in';

const stopUrl = 'https://prayerjar.org/unsubscribe/key';
const text = (el: React.ReactElement) => render(el, { plainText: true });
const verse = { text: 'Verse words.', reference: 'Psalm 1:1' };

describe('what our emails say', () => {
  it('every one that can be stopped has the stop link', async () => {
    for (const el of [
      <PrayedFor key="1" prayer="My mom" prayerId="p1" stopUrl={stopUrl} />,
      <Message key="2" message="Lord, be near." from={null} prayerId="p1" stopUrl={stopUrl} />,
      <Answered key="3" name="Maria" hasStory prayerId="p1" stopUrl={stopUrl} />,
      <Followup key="4" prayer="My mom" prayerCount={2} prayerId="p1" stopUrl={stopUrl} />,
      <Morning key="5" name={null} verse={verse} prayedYesterday={0} waiting={0} stopUrl={stopUrl} />,
      <Welcome2 key="6" stopUrl={stopUrl} />,
    ]) expect(await render(el)).toContain(stopUrl);
  });

  it('the check-in never says people prayed when nobody has', async () => {
    const none = await text(<Followup prayer="My mom" prayerCount={0} prayerId="p1" stopUrl={stopUrl} />);
    expect(none).not.toMatch(/0 people|has prayed|have prayed/);
    expect(await text(<Followup prayer="My mom" prayerCount={1} prayerId="p1" stopUrl={stopUrl} />)).toContain('1 person has prayed for you');
  });

  it('each check-in button does what it says', async () => {
    const html = await render(<Followup prayer="My mom" prayerCount={2} prayerId="p1" stopUrl={stopUrl} />);
    expect(html).toContain('/my-prayers?update=p1#p1');
    expect(html).toContain('/my-prayers?answered=p1#p1');
  });

  it('an answered prayer leaves the words on the site, so deleting it deletes them', () => {
    expect(readFileSync('src/emails/prayer-answered.tsx', 'utf8')).not.toMatch(/content|testimony/);
  });

  it('the morning email counts only what is real', async () => {
    const quiet = await text(<Morning name="Maria" verse={verse} prayedYesterday={0} waiting={0} stopUrl={stopUrl} />);
    expect(quiet).not.toMatch(/\b0\b/);
    const busy = await text(<Morning name="Maria" verse={verse} prayedYesterday={1} waiting={3} stopUrl={stopUrl} />);
    expect(busy).toContain('1 person prayed for you yesterday');
    expect(busy).toContain('3 prayers');
  });

  it('nothing sends the old look or the old words', async () => {
    const old = /4f46e5|7c3aed|submit|interced|badge|streak|community/i;
    for (const file of readdirSync('src/emails').filter((f) => f.endsWith('.tsx') && !/church|test|grief/.test(f))) {
      expect(readFileSync(`src/emails/${file}`, 'utf8'), file).not.toMatch(old);
    }
    expect(await text(<Welcome1 />)).toContain('prayerjar.org');
    expect(await text(<SignIn url="https://prayerjar.org/x" />)).toContain('https://prayerjar.org/x');
  });
});
