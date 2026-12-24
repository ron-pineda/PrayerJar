import { BASE_URL, Layout, Line, MainButton } from './layout';

/** Sent once, the day after someone makes an account. */
export default function Welcome2Email({ stopUrl }: { stopUrl: string }) {
  return (
    <Layout preview="It takes a minute, and you don't need the right words." title="Would you pray for someone today?" stopUrl={stopUrl}>
      <Line>We&apos;ll show you one person and what they asked for. Pray for them in your own words, or in silence.</Line>
      <Line>If you want to, write down what you prayed. They will be able to read it.</Line>
      <MainButton href={`${BASE_URL}/pray`}>Pray for someone</MainButton>
    </Layout>
  );
}
