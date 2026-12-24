// Pure AR Survival rules, kept apart from WebXR so they can be tested.
export const START = { health: 70, shield: 0, energy: 100, medkits: 0, score: 0 };
export const GOALS = { training: 3, hunt: 8, survival: 10 };
export const regen = (s) => (s.health <= 0 || s.energy >= 100 ? s : { ...s, energy: Math.min(100, s.energy + 2) });
export const spendScan = (s) => (s.health > 0 && s.energy >= 40 ? { ...s, energy: s.energy - 40 } : s);
const POINTS = { coin: 10, supply: 20, star: 100 };
export const applyCollect = (s, type) => (s.health <= 0 ? s : {
  ...s,
  health: type === 'energy' ? Math.min(100, s.health + 10) : s.health,
  shield: type === 'shield' ? Math.min(100, s.shield + 25) : s.shield,
  medkits: s.medkits + (type === 'medkit' || type === 'supply' ? 1 : 0),
  score: s.score + (POINTS[type] || 0),
});
// shield takes the drain first
export const drain = (s) => (s.health <= 0 ? s : s.shield > 0 ? { ...s, shield: s.shield - 1 } : { ...s, health: s.health - 1 });
export const spendMedkit = (s) => (s.medkits > 0 && s.health > 0 && s.health < 100 ? { ...s, medkits: s.medkits - 1 } : s);
export const finishHeal = (s) => (s.health <= 0 ? s : { ...s, health: Math.min(100, s.health + 30) });
// play area: horizontal distance from where the game began
export const outside = (start, here, radius) => Math.hypot(here.x - start.x, here.z - start.z) > radius;
