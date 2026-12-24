import { BASE_URL, Layout, Line, MainButton } from './layout';

/**
 * To someone who prayed. It never repeats what was asked or what happened:
 * those stay on the site, where the person who shared them can delete them.
 */
export default function AnsweredEmail({ name, hasStory, prayerId, stopUrl }: { name: string | null; hasStory: boolean; prayerId: string; stopUrl: string }) {
  return (
    <Layout preview="Thank God with them." title={name ? `${name}'s prayer was answered` : 'A prayer you prayed for was answered'} stopUrl={stopUrl}>
      <Line>
        You prayed for {name ?? 'someone'}, and now they have good news to share. Thank you for praying. Thank God with them.
      </Line>
      <MainButton href={`${BASE_URL}/p/${prayerId}`}>{hasStory ? 'Read what happened' : 'See the prayer'}</MainButton>
    </Layout>
  );
}
