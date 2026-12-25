import { describe, it, expect } from 'vitest';
import { distance, bearing, offset, turnTo, cameraHeading } from '../src/pages/geoRules.js';
describe('location hunt maths', () => {
  const here = { lat: 12.68, lon: 78.62 };
  it('places a point and measures it back', () => {
    const east = offset(here, 30, 90);
    expect(distance(here, east)).toBeCloseTo(30, 0);
    expect(bearing(here, east)).toBeCloseTo(90, 0);
  });
  it('turns the short way round', () => {
    expect(turnTo(10, 350)).toBe(20);
    expect(turnTo(350, 10)).toBe(-20);
  });
  it('reads north and east from an upright phone', () => {
    expect(cameraHeading(0, 90, 0)).toBeCloseTo(0);
    expect(cameraHeading(270, 90, 0)).toBeCloseTo(90);
  });
});
