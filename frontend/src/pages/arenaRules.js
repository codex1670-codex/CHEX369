export const MATCH = 180; // seconds
export const zoneRadius = (t) => 22 - 18 * Math.min(1, Math.max(0, (t - 30) / (MATCH - 30)));
// a drone tag or the outer zone takes shield first, then health
export function hit(s, n) {
  const soak = Math.min(s.shield, n);
  return { ...s, shield: s.shield - soak, health: Math.max(0, s.health - (n - soak)) };
}
export const inArena = (v, limit = 24) => Math.min(limit, Math.max(-limit, v));
