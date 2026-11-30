// CHEX pets: GLB contract (what OwlEngine needs), performance budgets, wardrobe/look validation, store behaviour.
import fs from 'node:fs'; import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import defs from '../src/pets/petDefs.json';
import anchors from '../src/pets/petAnchors.json';
import { cleanLook, MAX_ACCESSORIES, bondLevel, unlocked, ACCESSORIES, COATS } from '../src/pets/petWardrobeData.js';
import { OWLS, hasModel, defaultLook } from '../src/owl/owlCatalog.js';
import { getOwlSettings, setOwlSettings, setLook, lookFor, resetLook, resetOwlSettings, addBond, getBond } from '../src/owl/owlStore.js';

const dir = path.resolve(__dirname, '../public/pets');
const json = (id) => { const b = fs.readFileSync(path.join(dir, `${id}.glb`)); const n = b.readUInt32LE(12); return JSON.parse(b.slice(20, 20 + n).toString()); };
const STATES = ['idle', 'calm', 'listen', 'think', 'speak', 'explain', 'happy', 'excited', 'surprised', 'confused', 'sleep', 'fly', 'land', 'takeoff', 'wave', 'welcome', 'celebrate', 'point', 'pointL', 'sad', 'curious'];
const FACE_BONES = ['root', 'body', 'head', 'jaw', 'tuftL', 'tuftR', 'browL', 'browR', 'eyeL', 'eyeR', 'irisL', 'irisR', 'pupilL', 'pupilR', 'lidL', 'lidR'];

describe('pet models', () => {
  it('every catalog companion has a model and a GLB on disk', () => {
    expect(defs.pets.length).toBe(9);
    for (const o of OWLS) { expect(hasModel(o.id)).toBe(true); expect(fs.existsSync(path.join(dir, `${o.id}.glb`))).toBe(true); expect(anchors[o.id]).toBeTruthy(); }
  });
  for (const p of defs.pets) it(`${p.id}: rig, clips and budgets`, () => {
    const g = json(p.id); const names = new Set(g.nodes.map((n) => n.name));
    for (const b of FACE_BONES) expect(names.has(b), `bone ${b}`).toBe(true);
    const clips = new Set(g.animations.map((a) => a.name)); for (const s of STATES) expect(clips.has(s), `clip ${s}`).toBe(true);
    const prims = g.meshes[0].primitives; expect(prims.length).toBeLessThanOrEqual(5);             // <= 5 draw calls for the pet itself
    const tris = prims.reduce((a, pr) => a + g.accessors[pr.indices].count / 3, 0); expect(tris).toBeLessThan(12000);
    expect(g.images ?? []).toHaveLength(0); expect(g.textures ?? []).toHaveLength(0);                // vertex colours only: nothing to decode / leak
    expect(g.skins[0].joints.length).toBeLessThanOrEqual(32);
  });
  it('clips never animate face bones (the expression layer owns them)', () => {
    const g = json('foxy'); const face = new Set(['eyeL', 'eyeR', 'irisL', 'irisR', 'pupilL', 'pupilR', 'lidL', 'lidR', 'browL', 'browR', 'tuftL', 'tuftR', 'jaw']);
    for (const a of g.animations) for (const c of a.channels) expect(face.has(g.nodes[c.target.node].name)).toBe(false);
  });
});

describe('looks and settings', () => {
  beforeEach(() => { localStorage.clear(); resetOwlSettings(); });
  it('cleanLook drops unknown values and caps accessories', () => {
    const l = cleanLook({ outfit: 'rocket', color: 'red', acc: ['crown', 'x', 'glasses', 'bow', 'beanie'] });
    expect(l.outfit).toBe('none'); expect(l.color).toBe('#ff6fa8'); expect(l.acc).toHaveLength(MAX_ACCESSORIES); expect(l.acc).not.toContain('x');
  });
  it('defaults come from the catalog and per-pet changes persist and reset', () => {
    expect(defaultLook('foxy').outfit).toBe('vest');
    setLook('foxy', { outfit: 'jacket', acc: ['crown'] });
    expect(lookFor('foxy').outfit).toBe('jacket'); expect(lookFor('kitty').acc).toContain('bow');   // other pets untouched
    resetLook('foxy'); expect(lookFor('foxy').outfit).toBe('vest');
  });
  it('render mode is validated', () => { setOwlSettings({ render: '2d' }); expect(getOwlSettings().render).toBe('2d'); setOwlSettings({ render: 'bogus' }); expect(getOwlSettings().render).toBe('auto'); });
  it('coats are validated and bond levels gate unlockable items', () => {
    expect(cleanLook({ coat: 'nope' }).coat).toBe('natural'); expect(cleanLook({ coat: 'ocean' }).coat).toBe('ocean');
    expect(bondLevel(0)).toBe(0); expect(bondLevel(10)).toBe(1); expect(bondLevel(400)).toBe(5);
    const crown = ACCESSORIES.find((a) => a.id === 'crown'); expect(unlocked(crown, 0)).toBe(false); expect(unlocked(crown, 220)).toBe(true);
    expect(COATS.some((c) => c.id === 'natural' && !c.level)).toBe(true);
  });
  it('bond is throttled so it cannot be farmed', () => { const a = addBond(1), b = addBond(1); expect(b).toBe(a); expect(getBond()).toBe(a); });
});
