import { BASE_URL, Layout, Line, MainButton, Words } from './layout';

/** Someone prayed, for the first time. */
export default function PrayedForEmail({ prayer, prayerId, stopUrl }: { prayer: string; prayerId: string; stopUrl: string }) {
  return (
    <Layout preview="You are not carrying this alone." title="Someone prayed for you" stopUrl={stopUrl}>
      <Line>A person here read what you shared, and prayed for you:</Line>
      <Words>{prayer}</Words>
      <MainButton href={`${BASE_URL}/my-prayers#${prayerId}`}>See your prayer</MainButton>
    </Layout>
  );
}
