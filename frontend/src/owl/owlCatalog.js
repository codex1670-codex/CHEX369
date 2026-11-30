// The companion roster. The six 2D characters (CompanionSprite.jsx) are what people pick from. Owls FLY; cats and foxes RUN.
// The old 3D owls (owlDefs.json + GLBs) stay available to the legacy engine / dev lab only (LEGACY_OWLS).
// Every companion below ALSO has a real 3D model (public/pets/<id>.glb, built by scripts/pets/). The 3D model is used when the device can
// afford it (and the person has not chosen 2D); the 2D sprite stays as the lightweight fallback. Neither is loaded until it is needed.
import defs from './owlDefs.json';
import petDefs from '../pets/petDefs.json';
import { cleanLook } from '../pets/petWardrobeData.js';

export const OWL_VERSION = defs.version;
export const PET_VERSION = petDefs.version;   // bump → new ?v= on pet GLB URLs   // bump → new ?v= on GLB URLs → service worker / browsers fetch fresh files
export const LEGACY_OWLS = defs.owls.map(({ gen, ...o }) => ({ ...o, species: 'owl', glow: !!gen.glow, url: `/owls/${o.file}?v=${defs.version}` }));

// stage: kid | teen | adult  (each animal has all three)
const mk = (id, name, species, stage, tagline, personality, ui, behave) => ({ id, name, species, stage, sprite: true, url: `/pets/${id}.glb?v=${PET_VERSION}`, tagline, personality, ui, behave, moves: species === 'owl' ? 'fly' : 'run' });
export const STAGES = ['kid', 'teen', 'adult'];
export const SPECIES = ['owl', 'cat', 'fox'];
export const OWLS = [
  mk('babyollie', 'Baby Ollie', 'owl', 'kid', 'Curious & Cheerful', 'A fluffy little owlet with huge round eyes, curious about everything and cheering you on. Flies in.',
    { a: '#ff7eb6', b: '#b98a64', belly: '#f9ebd8' }, { tempo: 1.2, expressive: 1.25, blink: 1.1, pitch: 1.45, rate: 1.1 }),
  mk('teenollie', 'Teen Ollie', 'owl', 'teen', 'Smart, Curious & Playful', 'A clever teen owl in headphones who loves learning new things and a good joke. Flies in.',
    { a: '#ff5c8a', b: '#a8744a', belly: '#f3e2c8' }, { tempo: 1.08, expressive: 1.1, blink: 1.0, pitch: 1.15, rate: 1.04 }),
  mk('ollie', 'Ollie', 'owl', 'adult', 'Wise & Supportive', 'A wise, bespectacled owl who explains things patiently and always has your back. Flies in.',
    { a: '#5b82c8', b: '#8a5a3a', belly: '#f0dcc0' }, { tempo: 0.95, expressive: 1.0, blink: 0.9, pitch: 0.9, rate: 0.96 }),
  mk('kitty', 'Kitty', 'cat', 'kid', 'Sweet & Adorable', 'A sweet little kitten with a pink bow, gentle, cuddly and endlessly playful. Runs in.',
    { a: '#ff6fa8', b: '#6f7388', belly: '#f4f4fb' }, { tempo: 1.15, expressive: 1.2, blink: 1.1, pitch: 1.4, rate: 1.08 }),
  mk('teenmimi', 'Teen Mimi', 'cat', 'teen', 'Stylish, Friendly & Creative', 'A stylish teen cat in a lilac hoodie. Friendly, creative and always up for something new. Runs in.',
    { a: '#b9a4e8', b: '#f0b13a', belly: '#fff6ee' }, { tempo: 1.05, expressive: 1.1, blink: 1.0, pitch: 1.3, rate: 1.03 }),
  mk('mimi', 'Mimi', 'cat', 'adult', 'Elegant, Calm & Caring', 'An elegant cat with a calm, caring heart. Gentle, graceful and quietly clever. Runs in.',
    { a: '#f3b9c6', b: '#c8922f', belly: '#fff0e0' }, { tempo: 0.9, expressive: 0.95, blink: 1.0, pitch: 1.2, rate: 0.98 }),
  mk('babyfoxy', 'Baby Foxy', 'fox', 'kid', 'Playful & Cheerful', 'A giggly fox cub who can never sit still and turns everything into a game. Runs in.',
    { a: '#d83a3a', b: '#f58a2c', belly: '#fff3df' }, { tempo: 1.25, expressive: 1.3, blink: 1.1, pitch: 1.5, rate: 1.12 }),
  mk('teenfoxy', 'Teen Foxy', 'fox', 'teen', 'Confident, Energetic & Adventurous', 'A confident teen fox, bold, upbeat and always chasing the next adventure. Runs in.',
    { a: '#2f6fd6', b: '#d93a3a', belly: '#fff3df' }, { tempo: 1.15, expressive: 1.2, blink: 1.0, pitch: 1.2, rate: 1.07 }),
  mk('foxy', 'Foxy', 'fox', 'adult', 'Adventurous & Intelligent', 'An adventurous, quick-witted fox who always finds a clever way through. Runs in.',
    { a: '#3be8ff', b: '#f0852a', belly: '#fff6e8' }, { tempo: 1.05, expressive: 1.1, blink: 0.9, pitch: 0.95, rate: 1.04 }),
];
export const DEFAULT_OWL = 'ollie';
export const getOwl = (id) => OWLS.find((o) => o.id === id) || LEGACY_OWLS.find((o) => o.id === id) || OWLS[0];
export const palette = (id) => (defs.owls.find((o) => o.id === id) || defs.owls[0]).gen.pal;

/** Does this companion have a real 3D model (as opposed to only the 2D sprite)? */
export const hasModel = (id) => { const o = getOwl(id); return !!o.url && o.sprite === true; };
const LOOKS = Object.fromEntries(petDefs.pets.map((p) => [p.id, cleanLook(p.look)]));
export const defaultLook = (id) => LOOKS[id] || cleanLook(null);
