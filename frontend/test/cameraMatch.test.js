import { describe, it, expect } from 'vitest';
import { matchedFov, measureLight } from '../src/pages/cameraMatch.js';
describe('camera matching', () => {
  it('matches the camera angle across the screen width in landscape', () => {
    const v = matchedFov(1920, 1080, 1920, 1080, 65);
    const across = (2 * Math.atan(Math.tan((v * Math.PI) / 360) * (1920 / 1080)) * 180) / Math.PI;
    expect(across).toBeCloseTo(65, 5);
  });
  it('narrows when the video is cropped, and suits portrait', () => {
    expect(matchedFov(1920, 1080, 844, 390)).toBeLessThan(matchedFov(1920, 1080, 844, 475));
    expect(matchedFov(1080, 1920, 390, 844)).toBeCloseTo(65, 0);
  });
  it('measures brightness and tint', () => {
    expect(measureLight(new Uint8ClampedArray([0, 0, 0, 255])).level).toBe(0);
    expect(measureLight(new Uint8ClampedArray([255, 0, 0, 255])).r).toBe(1);
  });
});
