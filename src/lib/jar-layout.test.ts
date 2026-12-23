import { describe, it, expect } from 'vitest';
import { PerspectiveCamera } from 'three';
import { CAMERA, lightHome, lightWarmth, MAX_LIGHTS, onStage } from './jar-layout';

describe('jar layout', () => {
  it('puts still lights exactly where the 3D ones will be', () => {
    const cam = new PerspectiveCamera(CAMERA.fov, 1, 0.1, 60);
    cam.position.set(...CAMERA.position);
    cam.lookAt(...CAMERA.target);
    cam.updateMatrixWorld();
    for (const n of [0, 5, 20]) {
      const home = lightHome(n);
      const v = cam.position.clone().set(...home).project(cam);
      const [x, y] = onStage(home);
      expect(x).toBeCloseTo(((v.x + 1) / 2) * 100, 3);
      expect(y).toBeCloseTo(((1 - v.y) / 2) * 100, 3);
    }
  });

  it('keeps every light on the stage', () => {
    for (let n = 0; n < MAX_LIGHTS; n++) {
      for (const p of onStage(lightHome(n))) { expect(p).toBeGreaterThan(15); expect(p).toBeLessThan(85); }
    }
  });

  it('is an ember until someone prays, then clearly warmer', () => {
    expect(lightWarmth(0)).toBe(0);
    expect(lightWarmth(1)).toBeGreaterThan(0.4);
    expect(lightWarmth(500)).toBe(1);
  });
});
