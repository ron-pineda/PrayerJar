'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTheme } from 'next-themes';
import { lightHome, lightWarmth, myLightHome, onStage, type Point } from '@/lib/jar-layout';
import type { JarScene } from './jar-scene';

function place(point: Point): CSSProperties {
  const [x, y] = onStage(point);
  return { left: `${x}%`, top: `${y}%` };
}

function StillLight({ at, prayerCount, mine = false }: { at: Point; prayerCount: number; mine?: boolean }) {
  const warmth = lightWarmth(prayerCount);
  return (
    <span
      className="jar-light"
      data-mine={mine || undefined}
      style={{ ...place(at), width: `${8 + warmth * 9 + (mine ? 3 : 0)}%`, ['--warmth' as string]: `${Math.round(warmth * 100)}%` }}
    />
  );
}

/**
 * The jar, with one light for each number in `lights` (how many people have
 * prayed). A still picture is there from the first paint; the 3D version takes
 * its place once it has loaded, and never does on data saver or without WebGL.
 */
export function JarStage({
  lights,
  mine,
  shared = 0,
  mineCount = 0,
  label = 'Your light',
  settled = false,
}: {
  lights: number[];
  mine: boolean;
  /** How many they shared before this one, so each gets its own place. */
  shared?: number;
  /** How many have prayed for the marked light. */
  mineCount?: number;
  label?: string;
  /** The marked light was already in the jar, so it does not fall in. */
  settled?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<JarScene | null>(null);
  const [live, setLive] = useState(false);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme !== 'light';
  const latest = useRef({ lights, mine, shared, mineCount, settled, dark });

  useEffect(() => {
    latest.current = { lights, mine, shared, mineCount, settled, dark };
    scene.current?.setDark(dark);
    scene.current?.set({ lights, mine, shared, mineCount, settled });
  }, [lights, mine, shared, mineCount, settled, dark]);

  useEffect(() => {
    const element = canvas.current;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!element || saveData) return;

    let gone = false;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => scene.current?.setStill(motion.matches);
    const seen = new IntersectionObserver(([entry]) => scene.current?.setVisible(entry.isIntersecting));
    const onLost = () => setLive(false);

    async function start() {
      try {
        const { createJarScene } = await import('./jar-scene');
        if (gone || !element) return;
        const jar = createJarScene(element, { dark: latest.current.dark, still: motion.matches });
        jar.set(latest.current);
        scene.current = jar;
        seen.observe(element);
        motion.addEventListener('change', onMotion);
        element.addEventListener('webglcontextlost', onLost);
        setLive(true);
      } catch (err) {
        // The still picture stays, so the page loses nothing it needs.
        console.warn('[jar] 3D is not available:', err);
      }
    }
    // Typing comes first: wait until the browser has nothing better to do.
    const idle = window.requestIdleCallback?.(start, { timeout: 2500 });
    const timer = idle === undefined ? setTimeout(start, 600) : undefined;

    return () => {
      gone = true;
      if (idle !== undefined) window.cancelIdleCallback(idle);
      clearTimeout(timer);
      seen.disconnect();
      motion.removeEventListener('change', onMotion);
      element.removeEventListener('webglcontextlost', onLost);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  return (
    <div className="jar-stage" data-live={live || undefined} aria-hidden="true">
      <div className="jar-still">
        {lights.map((count, n) => <StillLight key={n} at={lightHome(n)} prayerCount={count} />)}
        {mine && <StillLight at={myLightHome(shared)} prayerCount={mineCount} mine />}
      </div>
      <canvas ref={canvas} />
      {mine && <span className="jar-mine-label" data-settled={settled || undefined} style={place(myLightHome(shared))}>{label}</span>}
    </div>
  );
}
