/** Where the answered prayers sit in the night sky, in percent of its box. */

/** Stars on one page of sky: as many as a phone holds with room for a thumb. */
export const SKY_SIZE = 40;

const WIDTH = 320;
const HEIGHT = 560;
const FEW = 12;

/**
 * Scattered at random, but never closer than a thumb's width. Each new star
 * takes the roomiest place near the middle, so a few look gathered and many
 * look full. The seed is fixed: the server and the browser must agree.
 */
const PLACES: [number, number][] = (() => {
  const APART = 46;
  const EDGE = 26;
  const away = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let seed = 1484;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let open: [number, number][] = [];
  while (open.length < SKY_SIZE) {
    open = [];
    for (let tries = 0; tries < 4000 && open.length < SKY_SIZE; tries++) {
      const spot: [number, number] = [EDGE + random() * (WIDTH - 2 * EDGE), EDGE + random() * (HEIGHT - 2 * EDGE)];
      if (open.every((o) => away(o, spot) >= APART)) open.push(spot);
    }
  }
  const middle: [number, number] = [WIDTH * 0.5, HEIGHT * 0.42];
  const taken: [number, number][] = [];
  while (taken.length < SKY_SIZE) {
    const score = (p: [number, number]) => Math.min(110, ...taken.map((t) => away(t, p))) - 0.6 * away(p, middle);
    const best = open.reduce((a, b) => (score(b) > score(a) ? b : a));
    open.splice(open.indexOf(best), 1);
    taken.push(best);
  }
  return taken.map(([x, y]) => [Math.round((x / WIDTH) * 1000) / 10, Math.round((y / HEIGHT) * 1000) / 10]);
})();

/** `index` counts from the newest. Counting places from the oldest means a new star never moves the others. */
export function starPlace(total: number, index: number): [number, number] {
  return PLACES[(((total - 1 - index) % SKY_SIZE) + SKY_SIZE) % SKY_SIZE];
}

/** Width of the glow in rem. The first answered prayer should fill the sky. */
export function starSize(shown: number): number {
  if (shown <= 1) return 11;
  if (shown <= 5) return 7;
  if (shown <= FEW) return 5.5;
  return shown <= 24 ? 4.5 : 3.75;
}

/** People can write a short answer or, from the older form, a longer story. */
export function howAnswered(prayer: { testimony: string | null; testimonyStory: string | null }): string | null {
  return prayer.testimonyStory?.trim() || prayer.testimony?.trim() || null;
}
