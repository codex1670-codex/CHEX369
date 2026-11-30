// Wardrobe options. Pure data (no three.js) so the settings screen can use it without loading any 3D code.
export const OUTFITS = [
  { id: 'none', label: 'No outfit', icon: '🐾' },
  { id: 'scarf', label: 'Scarf', icon: '🧣' },
  { id: 'hoodie', label: 'Hoodie', icon: '🧥' },
  { id: 'sweater', label: 'Knit sweater', icon: '🧶' },
  { id: 'jacket', label: 'Bomber jacket', icon: '🧥' },
  { id: 'blazer', label: 'Blazer', icon: '🤵', level: 3 },
  { id: 'cardigan', label: 'Cardigan', icon: '🧶', level: 2 },
  { id: 'vest', label: 'Explorer vest', icon: '🦺', level: 2 },
];
export const ACCESSORIES = [
  { id: 'glasses', label: 'Glasses', icon: '👓' },
  { id: 'headphones', label: 'Headphones', icon: '🎧' },
  { id: 'bow', label: 'Bow', icon: '🎀' },
  { id: 'beanie', label: 'Beanie', icon: '🧢' },
  { id: 'partyhat', label: 'Party hat', icon: '🎉', level: 1 },
  { id: 'crown', label: 'Crown', icon: '👑', level: 4 },
  { id: 'bowtie', label: 'Bow tie', icon: '🎩' },
  { id: 'collar', label: 'Collar & tag', icon: '🔔' },
  { id: 'bandana', label: 'Bandana', icon: '🏴' },
  { id: 'pearls', label: 'Pearl necklace', icon: '📿', level: 2 },
];
export const MAX_ACCESSORIES = 3;
export const SWATCHES = ['#ff6fa8', '#d83a3a', '#ff9a3c', '#f5c542', '#3bd68a', '#25d7ee', '#5b82c8', '#b9a4e8', '#2b2f3a', '#f4f4fb'];
export const OUTFIT_IDS = OUTFITS.map((o) => o.id);
export const ACCESSORY_IDS = ACCESSORIES.map((a) => a.id);
const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (c) => typeof c === 'string' && HEX.test(c);

/** Validate a look ({ outfit, color, acColor, acc[] }); anything unknown falls back to `base`. */
export function cleanLook(raw, base = { outfit: 'none', color: '#ff6fa8', acColor: '#f5c542', acc: [], coat: 'natural' }) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const acc = Array.isArray(r.acc) ? [...new Set(r.acc.filter((a) => ACCESSORY_IDS.includes(a)))].slice(0, MAX_ACCESSORIES) : base.acc;
  return {
    outfit: OUTFIT_IDS.includes(r.outfit) ? r.outfit : base.outfit,
    color: isHex(r.color) ? r.color : base.color,
    acColor: isHex(r.acColor) ? r.acColor : base.acColor,
    acc,
    coat: COAT_IDS.includes(r.coat) ? r.coat : (base.coat || 'natural'),
  };
}

// ---- fur / feather colour ("coats"): a hue turn + saturation / brightness multiplier applied to the pet's fur colours once at load. ----
export const COATS = [
  { id: 'natural', label: 'Natural', hue: 0, sat: 1, light: 1, sw: '#f0852a' },
  { id: 'snow', label: 'Snow', hue: 0, sat: 0.12, light: 1.35, sw: '#f4f4fb' },
  { id: 'cocoa', label: 'Cocoa', hue: -8, sat: 0.8, light: 0.62, sw: '#7a4b2a' },
  { id: 'midnight', label: 'Midnight', hue: 215, sat: 0.35, light: 0.5, sw: '#33384d', level: 2 },
  { id: 'berry', label: 'Berry', hue: 315, sat: 0.9, light: 1, sw: '#d86aa8', level: 2 },
  { id: 'ocean', label: 'Ocean', hue: 190, sat: 0.9, light: 1.05, sw: '#3ba8d8', level: 3 },
  { id: 'mint', label: 'Mint', hue: 110, sat: 0.75, light: 1.15, sw: '#6fd6a0', level: 3 },
  { id: 'galaxy', label: 'Galaxy', hue: 262, sat: 0.9, light: 0.85, sw: '#6a4bd6', level: 5 },
];
export const COAT_IDS = COATS.map((c) => c.id);
// ---- bond: the pet grows closer the more you use it (taps, chats, notifications it delivers). Levels unlock items above. ----
export const BOND_STEPS = [0, 10, 40, 100, 220, 400];   // points needed for level 0..5
export const bondLevel = (pts = 0) => { let l = 0; BOND_STEPS.forEach((n, i) => { if (pts >= n) l = i; }); return l; };
export const unlocked = (item, pts) => !item.level || bondLevel(pts) >= item.level;
