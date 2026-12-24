import type { Verse } from '@/lib/category-verses';
import { BASE_URL, Layout, Line, MainButton, Words } from './layout';

/** Real counts only, and a line is left out when there is nothing to say. */
export default function MorningEmail({ name, verse, prayedYesterday, waiting, stopUrl }: {
  name: string | null;
  verse: Verse;
  /** How many times someone prayed for them yesterday. */
  prayedYesterday: number;
  /** How many prayers nobody has prayed for yet. */
  waiting: number;
  stopUrl: string;
}) {
  return (
    <Layout preview={verse.reference} title={name ? `Good morning, ${name}` : 'Good morning'} stopUrl={stopUrl}>
      <Words large>{verse.text}</Words>
      <Line soft>{verse.reference}, World English Bible</Line>
      {prayedYesterday > 0 && (
        <Line>{prayedYesterday === 1 ? '1 person prayed for you yesterday.' : `People prayed for you ${prayedYesterday} times yesterday.`}</Line>
      )}
      <Line>
        {waiting === 0
          ? 'Would you pray for someone today?'
          : waiting === 1
            ? 'There is 1 prayer nobody has prayed for yet. Would you be the first?'
            : `There are ${waiting} prayers nobody has prayed for yet. Would you pray for one?`}
      </Line>
      <MainButton href={`${BASE_URL}/pray`}>Pray for someone</MainButton>
    </Layout>
  );
}
