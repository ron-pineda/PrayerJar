import * as T from 'three';
import { CAMERA, lightHome, lightWarmth, myLightHome, type Point } from '@/lib/jar-layout';

/** The 3D jar. Loaded only in the browser, after the page is already complete. */
export type JarState = {
  lights: number[];
  mine: boolean;
  shared: number;
  /** How many have prayed for the marked light. */
  mineCount: number;
  /** The marked light was already in the jar, so it does not fall in. */
  settled: boolean;
};
export type JarScene = {
  set(state: JarState): void;
  setDark(dark: boolean): void;
  setStill(still: boolean): void;
  setVisible(visible: boolean): void;
  dispose(): void;
};

type Light = { sprite: T.Sprite; warmth: number; target: number; mine: boolean; phase: number; home: T.Vector3; flight: number };

const FLIGHT_SECONDS = 2.4;
const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

function clayTexture(): T.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#c08a69';
  g.fillRect(0, 0, size, size);
  // Faint, soft bands from the wheel. No specks: the shape does the work.
  for (let y = 0; y < size; y += 3) {
    const v = random();
    g.fillStyle = v > 0.5 ? `rgba(255,222,186,${v * 0.05})` : `rgba(70,28,12,${(1 - v) * 0.06})`;
    g.fillRect(0, y, size, 3 + random() * 6);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = T.RepeatWrapping;
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function glowTexture(): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of [[0, 1], [0.13, 1], [0.2, 0.62], [0.36, 0.2], [0.65, 0.05], [1, 0]]) {
    fade.addColorStop(at, `rgba(255,255,255,${alpha})`);
  }
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}

/** Throws if WebGL is not available. */
export function createJarScene(canvas: HTMLCanvasElement, options: { dark: boolean; still: boolean }): JarScene {
  let { dark, still } = options;
  const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  gl.setClearAlpha(0);
  gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.05;
  gl.shadowMap.enabled = true;
  gl.shadowMap.autoUpdate = false;
  gl.shadowMap.needsUpdate = true;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(CAMERA.fov, 1, 0.1, 60);
  camera.position.set(...CAMERA.position);
  camera.lookAt(...CAMERA.target);

  const map = clayTexture();
  const glow = glowTexture();
  const lathe = (profile: [number, number][], material: T.Material) => {
    const points = new T.SplineCurve(profile.map((p) => new T.Vector2(...p))).getPoints(80);
    const mesh = new T.Mesh(new T.LatheGeometry(points, 112), material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  lathe(
    [[0.02, 0], [0.5, 0], [0.64, 0.05], [1.0, 0.44], [1.2, 0.95], [1.14, 1.4], [1.03, 1.68], [1.03, 1.8], [1.07, 1.86], [1.02, 1.88]],
    new T.MeshStandardMaterial({ map, roughness: 0.82, side: T.DoubleSide }),
  );
  lathe(
    [[1.02, 1.88], [0.97, 1.85], [0.94, 1.76], [0.94, 1.66], [1.05, 1.38], [1.1, 0.95], [0.92, 0.48], [0.55, 0.13], [0.02, 0.1]],
    new T.MeshStandardMaterial({ map, color: '#dcb48f', roughness: 1, side: T.DoubleSide }),
  );

  const key = new T.DirectionalLight('#ffe3c0');
  key.position.set(-4.5, 4.4, 3.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 6;
  key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
  const fill = new T.HemisphereLight('#fff1df', '#6b4028');
  const low = new T.PointLight('#ffd49a', 0, 5, 1.5);
  low.position.set(0, 1.05, 0);
  const high = new T.PointLight('#ffe2b8', 0, 4, 1.7);
  high.position.set(0.35, 1.5, -0.35);
  scene.add(key, fill, low, high);

  const ember = new T.Color('#e0662c');
  const gold = new T.Color('#ffd29a');
  const white = new T.Color('#fff6e4');
  const lights: Light[] = [];

  function add(prayerCount: number, home: Point, mine: boolean, arrives = false) {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({ map: glow, toneMapped: false, depthWrite: false, transparent: true }),
    );
    scene.add(sprite);
    lights.push({
      sprite, mine, warmth: lightWarmth(prayerCount), target: lightWarmth(prayerCount), phase: lights.length * 1.7,
      home: new T.Vector3(...home), flight: arrives && !still ? 0 : 1,
    });
  }

  const from = new T.Vector3(0, 3.5, 0.2);
  const over = new T.Vector3(0, 3, 0.1);
  let time = 0;

  function draw(dt: number) {
    time += dt;
    key.intensity = dark ? 0.95 : 2.6;
    fill.intensity = dark ? 0.32 : 1.4;
    let sum = 0;
    for (const light of lights) {
      // Someone prayed: warm up slowly enough to notice.
      light.warmth = still ? light.target : light.warmth + (light.target - light.warmth) * Math.min(1, dt * 1.6);
      const { sprite, home, warmth, phase } = light;
      const drift = still ? 0 : 1;
      sprite.position.set(
        home.x + Math.sin(time * 0.45 + phase) * 0.025 * drift,
        home.y + Math.sin(time * 0.6 + phase * 1.3) * 0.03 * drift,
        home.z + Math.cos(time * 0.4 + phase) * 0.025 * drift,
      );
      if (light.flight < 1) {
        light.flight = still ? 1 : Math.min(1, light.flight + dt / FLIGHT_SECONDS);
        const k = ease(light.flight);
        const rest = sprite.position.clone();
        sprite.position.copy(from).multiplyScalar((1 - k) ** 2)
          .addScaledVector(over, 2 * k * (1 - k)).addScaledVector(rest, k * k);
      }
      sprite.material.opacity = Math.min(1, light.flight * 5);
      sprite.material.color.copy(ember).lerp(gold, Math.min(1, warmth * 1.15));
      if (light.mine) sprite.material.color.lerp(white, 0.75);
      const breathe = still ? 1 : 1 + 0.05 * Math.sin(time * 1.3 + phase);
      sprite.scale.setScalar((0.27 + 0.27 * warmth + (light.mine ? 0.08 : 0)) * breathe);
      sum += (0.12 + warmth) * light.flight;
    }
    // Many prayers fill the jar with light, but never wash it out.
    const warm = Math.min(sum, 7);
    low.intensity = (dark ? 0.2 : 0.22) * warm + (dark ? 0.12 : 0);
    high.intensity = 0.08 * warm;
    gl.render(scene, camera);
  }

  let visible = true;
  let frame = 0;
  let last = 0;
  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    // Drifting light does not need 60 frames a second; a phone battery notices.
    const busy = lights.some((l) => l.flight < 1);
    if (!busy && now - last < 32) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(dt);
  }
  function run() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (visible && !still) frame = requestAnimationFrame((now) => { last = now; loop(now); });
    else if (visible) draw(0);
  }

  const resize = new ResizeObserver(() => {
    const size = canvas.clientWidth;
    if (!size) return;
    gl.setSize(size, size, false);
    draw(0);
  });
  resize.observe(canvas);
  run();

  return {
    set({ lights: counts, mine, shared, mineCount, settled }) {
      const own = lights.find((l) => l.mine);
      // Sharing again turns their last light into one of the others, where it is.
      if (own && !mine) own.mine = false;
      while (lights.filter((l) => !l.mine).length < counts.length) {
        const n = lights.length;
        add(counts[n], lightHome(n), false);
      }
      if (mine && !own) add(mineCount, myLightHome(shared), true, !settled);
      if (mine && own) own.target = lightWarmth(mineCount);
      if (still) draw(0);
    },
    setDark(next) { dark = next; draw(0); },
    setStill(next) { still = next; run(); },
    setVisible(next) { visible = next; run(); },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      scene.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose();
        if (o instanceof T.Mesh || o instanceof T.Sprite) o.material.dispose();
      });
      map.dispose();
      glow.dispose();
      gl.dispose();
    },
  };
}
