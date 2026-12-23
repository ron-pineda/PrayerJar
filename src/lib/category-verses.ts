import type { CategoryValue } from './utils';

export type Verse = { reference: string; text: string };

/**
 * Verses shown beside a prayer, chosen by hand and quoted word for word from
 * the World English Bible, which is in the public domain. No AI picks these.
 */
export const CATEGORY_VERSES: Record<CategoryValue, Verse[]> = {
  health: [
    { reference: 'Isaiah 41:10', text: 'Don’t you be afraid, for I am with you. Don’t be dismayed, for I am your God. I will strengthen you. Yes, I will help you. Yes, I will uphold you with the right hand of my righteousness.' },
    { reference: 'Psalm 73:26', text: 'My flesh and my heart fails, but God is the strength of my heart and my portion forever.' },
    { reference: '2 Corinthians 4:16', text: 'Therefore we don’t faint, but though our outward man is decaying, yet our inward man is renewed day by day.' },
  ],
  family: [
    { reference: 'Colossians 3:14', text: 'Above all these things, walk in love, which is the bond of perfection.' },
    { reference: '1 Peter 4:8', text: 'And above all things be earnest in your love among yourselves, for love covers a multitude of sins.' },
  ],
  financial: [
    { reference: 'Philippians 4:19', text: 'My God will supply every need of yours according to his riches in glory in Christ Jesus.' },
    { reference: 'Matthew 6:26', text: 'See the birds of the sky, that they don’t sow, neither do they reap, nor gather into barns. Your heavenly Father feeds them. Aren’t you of much more value than they?' },
  ],
  grief: [
    { reference: 'Psalm 23:4', text: 'Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me. Your rod and your staff, they comfort me.' },
    { reference: 'Matthew 5:4', text: 'Blessed are those who mourn, for they shall be comforted.' },
    { reference: 'Psalm 147:3', text: 'He heals the broken in heart, and binds up their wounds.' },
    { reference: 'Revelation 21:4', text: 'He will wipe away every tear from their eyes. Death will be no more; neither will there be mourning, nor crying, nor pain, any more. The first things have passed away.' },
  ],
  gratitude: [
    { reference: '1 Thessalonians 5:18', text: 'In everything give thanks, for this is the will of God in Christ Jesus toward you.' },
    { reference: 'James 1:17', text: 'Every good gift and every perfect gift is from above, coming down from the Father of lights, with whom can be no variation, nor turning shadow.' },
  ],
  guidance: [
    { reference: 'James 1:5', text: 'But if any of you lacks wisdom, let him ask of God, who gives to all liberally and without reproach; and it will be given to him.' },
    { reference: 'Psalm 32:8', text: 'I will instruct you and teach you in the way which you shall go. I will counsel you with my eye on you.' },
    { reference: 'Psalm 119:105', text: 'Your word is a lamp to my feet, and a light for my path.' },
  ],
  relationships: [
    { reference: 'Ephesians 4:32', text: 'And be kind to one another, tender hearted, forgiving each other, just as God also in Christ forgave you.' },
    { reference: '1 John 4:7', text: 'Beloved, let us love one another, for love is of God; and everyone who loves has been born of God, and knows God.' },
    { reference: 'Romans 12:18', text: 'If it is possible, as much as it is up to you, be at peace with all men.' },
  ],
  work_career: [
    { reference: 'Psalm 90:17', text: 'Let the favor of the Lord our God be on us; establish the work of our hands for us; yes, establish the work of our hands.' },
    { reference: '2 Corinthians 9:8', text: 'And God is able to make all grace abound to you, that you, always having all sufficiency in everything, may abound to every good work.' },
  ],
  spiritual_growth: [
    { reference: 'Mark 9:24', text: 'Immediately the father of the child cried out with tears, “I believe. Help my unbelief!”' },
    { reference: 'Psalm 51:10', text: 'Create in me a clean heart, O God. Renew a right spirit within me.' },
  ],
  other: [
    { reference: 'Matthew 11:28', text: 'Come to me, all you who labor and are heavily burdened, and I will give you rest.' },
    { reference: 'Psalm 46:1', text: 'God is our refuge and strength, a very present help in trouble.' },
    { reference: 'Philippians 4:6-7', text: 'In nothing be anxious, but in everything, by prayer and petition with thanksgiving, let your requests be made known to God. And the peace of God, which surpasses all understanding, will guard your hearts and your thoughts in Christ Jesus.' },
  ],
};

/** The same prayer always gets the same verse. */
export function verseFor(category: string, prayerId: string): Verse {
  const verses = CATEGORY_VERSES[category as CategoryValue] ?? CATEGORY_VERSES.other;
  const sum = [...prayerId].reduce((total, char) => total + char.charCodeAt(0), 0);
  return verses[sum % verses.length];
}
