/**
 * Where everything sits in the jar. Shared by the still picture and the 3D
 * scene so one can replace the other without anything jumping.
 */
export type Point = [number, number, number];

/** Fixed camera on a square stage, looking down into the open jar. */
export const CAMERA: { fov: number; position: Point; target: Point } = {
  fov: 30,
  position: [0, 4.6, 5.1],
  target: [0, 1.05, 0],
};

export const MAX_LIGHTS = 40;

const MINE: Point = [0.1, 1.5, 0.16];

/**
 * Spread through the part of the jar the camera can see. Each light takes the
 * roomiest of several random spots, so few look scattered and many look full.
 * The seed is fixed: the server and the browser must agree.
 */
const HOMES: Point[] = (() => {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const homes: Point[] = [];
  while (homes.length < MAX_LIGHTS) {
    let best: Point = MINE;
    let room = -1;
    for (let tries = 0; tries < 60; tries++) {
      const spot: Point = [(random() - 0.5) * 1.5, 1.42 + random() * 0.16, -0.72 + random() * 0.86];
      if (Math.hypot(spot[0], spot[2]) > 0.78) continue;
      const space = Math.min(...[MINE, ...homes].map((h) => Math.hypot(h[0] - spot[0], (h[2] - spot[2]) * 0.8)));
      if (space > room) [best, room] = [spot, space];
    }
    homes.push(best);
  }
  return homes;
})();

export function lightHome(n: number): Point {
  return HOMES[n % MAX_LIGHTS];
}

/** The visitor's own light, near the front. `nth` is how many they shared before it. */
export function myLightHome(nth: number): Point {
  return [MINE[0] - 0.26 * (nth % 3), MINE[1], MINE[2]];
}

/** 0 is an ember that nobody has prayed for; the first prayer makes the biggest difference. */
export function lightWarmth(prayerCount: number): number {
  return prayerCount <= 0 ? 0 : Math.min(1, 0.4 + 0.12 * prayerCount);
}

/** Position on the square stage, in percent from the top left. */
export function onStage([x, y, z]: Point): [number, number] {
  const [px, py, pz] = CAMERA.position;
  const [tx, ty, tz] = CAMERA.target;
  const length = Math.hypot(tx - px, ty - py, tz - pz);
  // The camera sits straight in front of the jar, so only up and forward tilt.
  const fy = (ty - py) / length;
  const fz = (tz - pz) / length;
  const dy = y - py;
  const dz = z - pz;
  const depth = dy * fy + dz * fz;
  const up = -dy * fz + dz * fy;
  const scale = depth * Math.tan((CAMERA.fov * Math.PI) / 360);
  return [((x - px) / scale + 1) * 50, (1 - up / scale) * 50];
}
