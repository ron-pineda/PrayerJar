import { BASE_URL, Layout, Line, MainButton, Words } from './layout';

export default function MessageEmail({ message, from, prayerId, stopUrl }: { message: string; from: string | null; prayerId: string; stopUrl: string }) {
  return (
    <Layout preview="Read what they prayed." title={`${from ?? 'Someone'} wrote a prayer for you`} stopUrl={stopUrl}>
      <Words large>{message}</Words>
      <MainButton href={`${BASE_URL}/my-prayers#${prayerId}`}>See your prayer</MainButton>
      <Line soft>This was written for you. Other visitors can&apos;t see it.</Line>
    </Layout>
  );
}
