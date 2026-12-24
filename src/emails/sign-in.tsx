import { Layout, Line, MainButton } from './layout';

export default function SignInEmail({ url }: { url: string }) {
  return (
    <Layout preview="Your sign-in link for Prayer Jar" title="Sign in to Prayer Jar">
      <Line>This link works once, and only for a day.</Line>
      <MainButton href={url}>Sign in</MainButton>
      <Line soft>If you didn&apos;t ask for this, you can ignore it. Nobody can sign in without this email.</Line>
    </Layout>
  );
}
