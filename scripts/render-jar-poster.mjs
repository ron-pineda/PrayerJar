// Draws the still jar pictures used before 3D loads: node scripts/render-jar-poster.mjs
// Run again whenever the shape or camera in jar-scene.ts / jar-layout.ts changes.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { chromium } from 'playwright-core';

const result = await build({
  configFile: false, logLevel: 'error', resolve: { alias: { '@': path.resolve('src') } },
  build: { write: false, lib: { entry: path.resolve('src/components/jar-scene.ts'), formats: ['iife'], name: 'Jar' } },
});
const code = [result].flat()[0].output[0].code;
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
mkdirSync('public/jar', { recursive: true });
await page.setContent('<canvas style="width:900px;height:900px;display:block"></canvas>');
await page.addScriptTag({ content: code.replace(/^(var|const) Jar *=/m, 'window.Jar =') });
for (const dark of [true, false]) {
  const url = await page.evaluate(async (isDark) => {
    const canvas = document.querySelector('canvas');
    const original = canvas.getContext.bind(canvas);
    canvas.getContext = (type, options) => original(type, { ...options, preserveDrawingBuffer: true });
    window.jar ??= window.Jar.createJarScene(canvas, { dark: isDark, still: true });
    window.jar.setDark(isDark);
    await new Promise((r) => setTimeout(r, 300));
    window.jar.setDark(isDark);
    return canvas.toDataURL('image/webp', 0.86);
  }, dark);
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(`public/jar/jar-${dark ? 'dark' : 'light'}.webp`, bytes);
  console.log(dark ? 'dark' : 'light', Math.round(bytes.length / 1024), 'KB');
}
await browser.close();
