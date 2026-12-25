// Location Hunt maths. Positions never leave the phone.
const R = 6371000, rad = Math.PI / 180;
export const REACH = 8;     // metres: close enough to collect
export const MAX_SPEED = 3; // m/s: faster than walking pauses the game
export function distance(a, b) {
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * R;
}
// 0 = north, 90 = east
export const bearing = (a, b) => (Math.atan2((b.lon - a.lon) * Math.cos(a.lat * rad), b.lat - a.lat) / rad + 360) % 360;
export const offset = (from, metres, deg) => ({
  lat: from.lat + (metres * Math.cos(deg * rad)) / R / rad,
  lon: from.lon + (metres * Math.sin(deg * rad)) / (R * Math.cos(from.lat * rad)) / rad,
});
export const turnTo = (target, heading) => ((target - heading + 540) % 360) - 180; // -180..180
// compass direction of the rear camera, from device orientation angles
export function cameraHeading(alpha, beta, gamma) {
  const a = alpha * rad, b = beta * rad, g = gamma * rad;
  const x = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  return (Math.atan2(x, y) / rad + 360) % 360;
}
