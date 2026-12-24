import { BASE_URL, Layout, Line, MainButton, OtherButton } from './layout';

/** Sent once, right after someone makes an account. */
export default function Welcome1Email({ stopUrl }: { stopUrl?: string }) {
  return (
    <Layout preview="Whatever you are carrying, you can bring it here." title="Welcome. We're glad you're here." stopUrl={stopUrl}>
      <Line>Prayer Jar is a place to ask for prayer and to pray for someone else.</Line>
      <Line>
        When you share a prayer, people who come here can pray for you and write to you. We&apos;ll email you when someone first prays for it, and when someone writes to you.
      </Line>
      <MainButton href={`${BASE_URL}/`}>Share a prayer</MainButton>
      <OtherButton href={`${BASE_URL}/pray`}>Pray for someone</OtherButton>
    </Layout>
  );
}
