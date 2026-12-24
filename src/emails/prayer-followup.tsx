import { BASE_URL, Layout, Line, MainButton, OtherButton, Words } from './layout';

export default function FollowupEmail({ prayer, prayerCount, prayerId, stopUrl }: { prayer: string; prayerCount: number; prayerId: string; stopUrl: string }) {
  const open = (what: 'update' | 'answered') => `${BASE_URL}/my-prayers?${what}=${prayerId}#${prayerId}`;
  return (
    <Layout preview="A few days ago you asked for prayer." title="How are you now?" stopUrl={stopUrl}>
      <Line>A few days ago you shared this:</Line>
      <Words>{prayer}</Words>
      <Line>
        {prayerCount > 0
          ? `${prayerCount === 1 ? '1 person has' : `${prayerCount} people have`} prayed for you since then.`
          : 'Your prayer is still in the jar. Prayers still waiting are the first ones shown to people who come to pray.'}
      </Line>
      <Line>Better, worse, or still waiting: if you would like to, tell the people praying for you how you are.</Line>
      <MainButton href={open('update')}>Share how you are now</MainButton>
      <OtherButton href={open('answered')}>It was answered</OtherButton>
    </Layout>
  );
}
