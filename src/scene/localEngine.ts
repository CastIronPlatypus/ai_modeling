import { applyOperations } from './operations';
import { findPreset, type PresetTemplate } from './presets';
import type { ChatRequest, ChatResponse, ObjectDraft, RawSceneOperation, SceneObject, ShapeKind, Vec3 } from './types';
import { clamp, normalizeHex, round } from './utils';

const DEFAULT_SUGGESTIONS = ['Build a cozy cabin in the woods', 'Build a tiny robot barista', 'Build a low-poly race car'];
const EDIT_SUGGESTIONS = ['Make it bigger', 'Make it metallic', 'Duplicate it'];
const PRESET_SUGGESTIONS: Record<string, string[]> = {
  rocket: ['Make the nose cone lime', 'Make the body metallic', 'Add a small blue sphere'],
  cabin: ['Make the roof blue', 'Make the window glass glow', 'Add a small yellow sphere'],
  robot: ['Make the head gold', 'Make the apron purple', 'Add a small red cone'],
  car: ['Make the tires matte', 'Make the chassis lime', 'Add a gold torus'],
  planet: ['Make the cloud band white', 'Make the rings metallic', 'Add a small silver sphere'],
  snowman: ['Make the scarf lime', 'Make the top hat purple', 'Add a small blue sphere'],
  chair: ['Make the seat teal', 'Make the armrests metallic', 'Add a small yellow sphere'],
  table: ['Make the top teal', 'Make the legs metallic', 'Add a small yellow sphere'],
  mug: ['Make the cup blue', 'Make the saucer metallic', 'Add a small gold sphere'],
};

const COLOR_LIST: Array<[string, string]> = [
  ['hot pink', '#FF5C8A'], ['rose gold', '#E8A598'], ['sky blue', '#6FB8E8'], ['light blue', '#8CC9F0'],
  ['dark blue', '#244E8C'], ['navy blue', '#1E3557'], ['tomato red', '#E54B3C'], ['brick red', '#B5432E'],
  ['forest green', '#2F6B4F'], ['neon green', '#A8F05A'], ['royal blue', '#2D5BD0'], ['steel blue', '#5A86A8'],
  ['crimson', '#C92A3E'], ['scarlet', '#D93A2F'], ['maroon', '#7A2635'], ['burgundy', '#6E2436'],
  ['coral', '#F26B45'], ['salmon', '#F58B72'], ['peach', '#F6B38E'], ['tangerine', '#F47A2A'],
  ['orange', '#F28C28'], ['amber', '#F2A93B'], ['golden', '#F2C14E'], ['gold', '#F2C14E'],
  ['yellow', '#F4D24B'], ['lemon', '#EFE35B'], ['cream', '#F3EEE2'], ['ivory', '#F4EFE1'],
  ['beige', '#E3D5BC'], ['sand', '#E6D7BC'], ['tan', '#D2B48C'], ['khaki', '#C3B091'],
  ['mint', '#9FE3C2'], ['emerald', '#2E9B6B'], ['green', '#3FA36C'], ['lime', '#C9E85C'],
  ['olive', '#7C8B45'], ['sage', '#9CAB8A'], ['turquoise', '#3EC6C0'], ['teal', '#2A9D8F'],
  ['aqua', '#63D2D8'], ['cyan', '#55D6E8'], ['sky', '#7CC4F2'], ['blue', '#3B78C9'],
  ['cobalt', '#2E5EAA'], ['denim', '#4B6C9E'], ['indigo', '#4B4FB8'], ['navy', '#1E3557'],
  ['lavender', '#B9A5E3'], ['violet', '#7B5EA7'], ['purple', '#7B4FB5'], ['plum', '#7D3C6E'],
  ['magenta', '#D63FA5'], ['fuchsia', '#E04CB0'], ['pink', '#E98AA7'], ['blush', '#F2B8C1'],
  ['chocolate', '#5B3B27'], ['coffee', '#6B4A35'], ['walnut', '#7A5236'], ['bronze', '#B07D4F'],
  ['copper', '#C8744A'], ['terracotta', '#D9643F'], ['brown', '#8B5E3C'], ['rust', '#B5532F'],
  ['wood', '#9A6A43'], ['black', '#1B1B19'], ['charcoal', '#2F2F2B'], ['graphite', '#3B3B38'],
  ['slate', '#5A6168'], ['silver', '#C5C8CC'], ['grey', '#8A8A84'], ['gray', '#8A8A84'],
  ['white', '#F7F4EC'], ['red', '#E5483B'], ['snow', '#F1F4F5'],
];

const COLOR_ADJECTIVES = new Set<string>(['dark', 'light', 'pale', 'bright', 'deep']);
for (const [phrase] of COLOR_LIST) for (const word of phrase.split(' ')) COLOR_ADJECTIVES.add(word);

type MaterialHit = { label: string; start: number; patch: Partial<ObjectDraft> };
const MATERIAL_RULES: Array<{ label: string; pattern: RegExp; patch: Partial<ObjectDraft> }> = [
  { label: 'glowing', pattern: /\b(glow(?:ing)?|neon|emissive|luminous|lit(?: up)?)\b/i, patch: { roughness: 0.3, metalness: 0.1, opacity: 1, emissive: 0.75 } },
  { label: 'transparent', pattern: /\b(glass|glassy|transparent|translucent|see-through|clear)\b/i, patch: { roughness: 0.08, metalness: 0.05, opacity: 0.35, emissive: 0 } },
  { label: 'rubber', pattern: /\brubber(?:y)?\b/i, patch: { roughness: 0.95, metalness: 0, opacity: 1, emissive: 0 } },
  { label: 'metallic', pattern: /\b(metal(?:lic)?|chrome|shiny|steel|polished)\b/i, patch: { roughness: 0.18, metalness: 0.9, opacity: 1, emissive: 0 } },
  { label: 'matte', pattern: /\b(matte|mat|dull|flat)\b/i, patch: { roughness: 0.9, metalness: 0.02, opacity: 1, emissive: 0 } },
  { label: 'glossy', pattern: /\b(plastic|glossy|enamel)\b/i, patch: { roughness: 0.22, metalness: 0.08, opacity: 1, emissive: 0 } },
];
const TARGET_IGNORE_WORDS = new Set<string>([
  'metal', 'metallic', 'chrome', 'shiny', 'polished', 'matte', 'mat', 'dull', 'rubber', 'rubbery',
  'transparent', 'translucent', 'see-through', 'clear', 'plastic', 'glossy', 'enamel', 'neon',
  'emissive', 'luminous', 'lit', 'finish', 'material', 'surface', 'texture', 'look', 'looks', 'like',
]);

const FILLER_WORDS = new Set<string>([
  'please', 'can', 'could', 'would', 'will', 'you', 'make', 'turn', 'change', 'set', 'paint', 'color', 'colour', 'recolor',
  'recolour', 'give', 'put', 'let', 'lets', 'a', 'an', 'the', 'my', 'our', 'your', 'its', 'their', 'this', 'that', 'these',
  'those', 'it', 'them', 'to', 'into', 'in', 'on', 'at', 'for', 'of', 'with', 'from', 'more', 'very', 'bit', 'little',
  'slightly', 'kind', 'sort', 'now', 'also', 'and', 'be', 'being', 'is', 'are', 'some', 'somewhat', 'part', 'parts',
  'object', 'piece', 'one', 'all', 'every', 'each', 'entire', 'whole', 'selected', 'selection', 'thing', 'should',
  'please', 'just', 'then', 'again', 'big', 'bigger', 'large', 'larger', 'small', 'smaller', 'tiny', 'huge', 'giant',
  'tall', 'taller', 'short', 'shorter', 'wide', 'wider', 'narrow', 'narrower', 'thick', 'thicker', 'thin', 'thinner',
  'long', 'longer', 'flat', 'high', 'higher', 'low', 'lower', 'much', 'way', 'lot', 'size', 'scale',
  'look', 'looks', 'like', 'finish', 'material', 'surface', 'texture',
]);

const SHAPE_RULES: Array<[ShapeKind, RegExp]> = [
  ['sphere', /\b(sphere|ball|orb|globe)\b/i],
  ['box', /\b(box|cube|block|brick)\b/i],
  ['cylinder', /\b(cylinder|tube|drum|pillar|column)\b/i],
  ['cone', /\b(cone|pyramid|spike)\b/i],
  ['torus', /\b(torus|ring|donut|doughnut|hoop)\b/i],
  ['capsule', /\b(capsule|pill|lozenge)\b/i],
  ['wedge', /\b(wedge|ramp|prism)\b/i],
];
const SHAPE_LABELS: Record<ShapeKind, string> = { box: 'box', sphere: 'sphere', cylinder: 'cylinder', cone: 'cone', torus: 'torus', capsule: 'capsule', wedge: 'wedge', extrude: 'extrusion', mesh: 'mesh' };
const SYNONYMS: Record<string, string> = { wheel: 'tire', tyre: 'tire', ball: 'sphere', orb: 'sphere', globe: 'sphere', cube: 'box', block: 'box', brick: 'box', pyramid: 'cone', tube: 'cylinder', drum: 'cylinder', pillar: 'cylinder', column: 'cylinder', doughnut: 'torus', donut: 'torus', hoop: 'torus', ramp: 'wedge', mirror: 'window', colour: 'color', tabletop: 'top', countertop: 'top', worktop: 'top' };
const ADD_PALETTE = ['#F26B45', '#3B78C9', '#F2C14E', '#4FA36B', '#7B5EA7', '#E98AA7'];
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, pair: 2, couple: 2 };

type ColorHit = { label: string; hex: string; start: number };

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function extractColor(text: string): ColorHit | null {
  const lower = text.toLowerCase();
  const hexMatch = lower.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/);
  if (hexMatch && hexMatch.index !== undefined) {
    const hex = normalizeHex(hexMatch[0]);
    if (hex) return { label: hexMatch[0], hex, start: hexMatch.index };
  }
  const hits: ColorHit[] = [];
  for (const [word, hex] of COLOR_LIST) {
    const m = lower.match(new RegExp(`\\b${escapeRegex(word)}\\b`));
    if (m && m.index !== undefined) hits.push({ label: word, hex, start: m.index });
  }
  hits.sort((a, b) => a.start - b.start || b.label.length - a.label.length);
  const kept: ColorHit[] = [];
  for (const hit of hits) {
    if (kept.some((k) => hit.start < k.start + k.label.length && hit.start + hit.label.length > k.start)) continue;
    kept.push(hit);
  }
  return kept.length ? kept[kept.length - 1] ?? null : null;
}

function extractMaterial(text: string): MaterialHit | null {
  const hits: MaterialHit[] = [];
  for (const rule of MATERIAL_RULES) {
    const m = text.match(rule.pattern);
    if (m && m.index !== undefined) hits.push({ label: rule.label, start: m.index, patch: rule.patch });
  }
  hits.sort((a, b) => a.start - b.start || b.label.length - a.label.length);
  return hits.length ? hits[hits.length - 1] ?? null : null;
}

function singularize(token: string): string {
  if (token === 'glasses') return 'glass';
  if (token === 'chassis') return 'chassis';
  if (token.endsWith('ies') && token.length > 3) return `${token.slice(0, -3)}y`;
  if (/(?:xes|ches|shes|zes)$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 3) return token.slice(0, -1);
  return token;
}

function hasToken(name: string, token: string): boolean {
  return token.length > 0 && new RegExp(`\\b${escapeRegex(token)}\\b`, 'i').test(name);
}

function cleanTargetTokens(prefix: string): string[] {
  const normalized = prefix.toLowerCase().replace(/[’]/g, "'").replace(/'s\b/g, '').replace(/[^a-z0-9\s-]/g, ' ');
  return normalized
    .split(/[\s-]+/)
    .filter(Boolean)
    .filter((w) => !FILLER_WORDS.has(w) && !COLOR_ADJECTIVES.has(w) && !TARGET_IGNORE_WORDS.has(w));
}

function themeFor(tokens: string[], scene: SceneObject[]): { preset: PresetTemplate; objects: SceneObject[] } | null {
  if (tokens.length !== 1) return null;
  const preset = findPreset(tokens[0] ?? '');
  if (!preset) return null;
  const objects = scene.filter((o) => hasToken(o.name, preset.noun));
  return objects.length >= 3 ? { preset, objects } : null;
}

function resolveTargets(tokens: string[], scene: SceneObject[], selected: SceneObject | null, fallbackToSelected: boolean): SceneObject[] {
  if (tokens.length === 0) return selected ? [selected] : [];
  const mapped = tokens.map((t) => {
    const single = singularize(t);
    return SYNONYMS[single] ?? single;
  });
  if (!mapped.length) return selected ? [selected] : [];
  const all = scene.filter((o) => mapped.every((t) => hasToken(o.name, t)));
  if (all.length) return all;
  for (let i = mapped.length - 1; i >= 0; i -= 1) {
    const token = mapped[i];
    if (!token) continue;
    const hits = scene.filter((o) => hasToken(o.name, token));
    if (hits.length) return hits;
  }
  return fallbackToSelected && selected ? [selected] : [];
}

function localHalfExtents(shape: ShapeKind, scale: Vec3): Vec3 {
  const [sx, sy, sz] = [Math.abs(scale[0]), Math.abs(scale[1]), Math.abs(scale[2])];
  if (shape === 'capsule') return [0.35 * sx, 0.5 * sy, 0.35 * sz];
  if (shape === 'torus') return [0.5 * sx, 0.5 * sy, 0.06 * sz];
  return [0.5 * sx, 0.5 * sy, 0.5 * sz];
}

/** Half extents of an object's rotated bounding box in world space. */
function worldHalfExtents(obj: Pick<SceneObject, 'shape' | 'rotation' | 'scale'>): Vec3 {
  const d = Math.PI / 180;
  const [rx, ry, rz] = [obj.rotation[0] * d, obj.rotation[1] * d, obj.rotation[2] * d];
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(rx), Math.cos(rx), Math.sin(ry), Math.cos(ry), Math.sin(rz), Math.cos(rz)];
  const m00 = cz * cy;
  const m01 = cz * sy * sx - sz * cx;
  const m02 = cz * sy * cx + sz * sx;
  const m10 = sz * cy;
  const m11 = sz * sy * sx + cz * cx;
  const m12 = sz * sy * cx - cz * sx;
  const m20 = -sy;
  const m21 = cy * sx;
  const m22 = cy * cx;
  const [lx, ly, lz] = localHalfExtents(obj.shape, obj.scale);
  return [
    Math.abs(m00) * lx + Math.abs(m01) * ly + Math.abs(m02) * lz,
    Math.abs(m10) * lx + Math.abs(m11) * ly + Math.abs(m12) * lz,
    Math.abs(m20) * lx + Math.abs(m21) * ly + Math.abs(m22) * lz,
  ];
}

interface Bounds { min: Vec3; max: Vec3; center: Vec3; size: Vec3 }
function sceneBounds(objects: SceneObject[]): Bounds {
  if (!objects.length) return { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], size: [0, 0, 0] };
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const o of objects) {
    const h = worldHalfExtents(o);
    for (let i = 0; i < 3; i += 1) {
      min[i] = Math.min(min[i] as number, (o.position[i] as number) - (h[i] as number));
      max[i] = Math.max(max[i] as number, (o.position[i] as number) + (h[i] as number));
    }
  }
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

function rotateVector(v: Vec3, axis: 'x' | 'y' | 'z', degrees: number): Vec3 {
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [x, y, z] = v;
  if (axis === 'x') return [x, y * c - z * s, y * s + z * c];
  if (axis === 'y') return [x * c + z * s, y, -x * s + z * c];
  return [x * c - y * s, x * s + y * c, z];
}

function toDraft(obj: SceneObject): ObjectDraft {
  return {
    name: obj.name,
    shape: obj.shape,
    position: [...obj.position] as Vec3,
    rotation: [...obj.rotation] as Vec3,
    scale: [...obj.scale] as Vec3,
    color: obj.color,
    roughness: obj.roughness,
    metalness: obj.metalness,
    opacity: obj.opacity,
    emissive: obj.emissive,
  };
}

function roundVec(v: Vec3): Vec3 {
  return [round(v[0], 2), round(v[1], 2), round(v[2], 2)];
}

function uniqueName(names: Set<string>, base: string): string {
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

function parseShape(text: string): { shape: ShapeKind; index: number } | null {
  let best: { shape: ShapeKind; index: number } | null = null;
  for (const [shape, pattern] of SHAPE_RULES) {
    const m = text.match(pattern);
    if (m && m.index !== undefined && (!best || m.index < best.index)) best = { shape, index: m.index };
  }
  return best;
}

function parseCount(prefix: string): number {
  const matches = [...prefix.matchAll(/\b(\d+|one|two|three|four|five|six|seven|eight|pair|couple)\b/g)];
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const token = (matches[i]?.[1] ?? '').toLowerCase();
    const n = /^\d+$/.test(token) ? parseInt(token, 10) : NUMBER_WORDS[token] ?? 1;
    if (n >= 1) return clamp(Math.floor(n), 1, 8);
  }
  return 1;
}

function parseSize(text: string): Vec3 {
  let base = 1;
  const explicit = text.match(/\b(?:scale|size)\s*(?:of|=|:)?\s*([\d.]+)/i) ?? text.match(/\b([\d.]+)\s*x\b/i);
  if (explicit?.[1] && Number.isFinite(Number(explicit[1])) && Number(explicit[1]) > 0) {
    base = clamp(Number(explicit[1]), 0.1, 4);
  } else if (/\b(twice|double)\b/i.test(text)) base = 2;
  else if (/\btriple\b/i.test(text)) base = 3;
  else if (/\bhalf\b/i.test(text)) base = 0.5;
  else if (/\b(huge|giant|enormous|massive)\b/i.test(text)) base = 1.9;
  else if (/\b(large|big|chunky)\b/i.test(text)) base = 1.45;
  else if (/\b(tiny|mini|miniature)\b/i.test(text)) base = 0.45;
  else if (/\b(small|little|petite)\b/i.test(text)) base = 0.65;
  const mods: Vec3 = [1, 1, 1];
  if (/\b(tall|high)\b/i.test(text)) mods[1] *= 1.35;
  if (/\b(short)\b/i.test(text)) mods[1] *= 0.75;
  if (/\b(wide|broad)\b/i.test(text)) { mods[0] *= 1.25; mods[2] *= 1.25; }
  if (/\b(long)\b/i.test(text)) mods[0] *= 1.3;
  if (/\b(flat)\b/i.test(text)) mods[1] *= 0.4;
  if (/\b(thin)\b/i.test(text)) { mods[0] *= 0.75; mods[2] *= 0.75; }
  return [clamp(base * mods[0], 0.05, 5), clamp(base * mods[1], 0.05, 5), clamp(base * mods[2], 0.05, 5)];
}

interface Ctx {
  lower: string;
  scene: SceneObject[];
  selectedId: string | null;
  selected: SceneObject | null;
  color: ColorHit | null;
  material: MaterialHit | null;
}

function respond(ctx: Ctx, ops: RawSceneOperation[], text: string, suggestions: string[]): ChatResponse {
  const applied = applyOperations(ctx.scene, ops);
  let selectedId: string | null = null;
  const lastAdded = applied.addedIds[applied.addedIds.length - 1];
  if (lastAdded) selectedId = lastAdded;
  else if (ctx.selectedId && applied.updatedIds.includes(ctx.selectedId)) selectedId = ctx.selectedId;
  else if (applied.updatedIds[0] && applied.scene.some((o) => o.id === applied.updatedIds[0])) selectedId = applied.updatedIds[0];
  else if (ctx.selectedId && applied.scene.some((o) => o.id === ctx.selectedId)) selectedId = ctx.selectedId;
  return { reply: text, scene: applied.scene, changedIds: applied.changedIds, selectedId, suggestions, changes: applied.changes, mode: 'local' };
}

function presetSuggestions(preset: PresetTemplate): string[] {
  return PRESET_SUGGESTIONS[preset.id] ?? DEFAULT_SUGGESTIONS;
}

function labelFor(targets: SceneObject[], group: boolean, themeNoun: string | null): string {
  if (group) return themeNoun ? `the ${themeNoun}` : `${targets.length} parts`;
  return targets[0]?.name ?? 'the selection';
}

function missingTarget(ctx: Ctx, tokens: string[], action: string): ChatResponse {
  if (tokens.length) return respond(ctx, [], `I couldn't find “${tokens.join(' ')}” in this scene.`, DEFAULT_SUGGESTIONS);
  return respond(ctx, [], `Select a part first, or name the part you want to ${action}.`, DEFAULT_SUGGESTIONS);
}

function pickReference(matches: SceneObject[], relation: string): SceneObject {
  if (relation === 'top') {
    const opaque = matches.filter((o) => o.opacity > 0.8);
    const pool = opaque.length ? opaque : matches;
    return pool.reduce((best, o) => (o.position[1] + worldHalfExtents(o)[1] > best.position[1] + worldHalfExtents(best)[1] ? o : best));
  }
  return matches.reduce((best, o) => {
    const h = worldHalfExtents(o);
    const bh = worldHalfExtents(best);
    return h[0] * h[2] > bh[0] * bh[2] ? o : best;
  });
}

function relationPhrase(relation: string, reference: SceneObject): string {
  if (relation === 'top') return `on top of ${reference.name}`;
  if (relation === 'left') return `to the left of ${reference.name}`;
  if (relation === 'right' || relation === 'beside') return `next to ${reference.name}`;
  if (relation === 'front') return `in front of ${reference.name}`;
  if (relation === 'behind') return `behind ${reference.name}`;
  return `below ${reference.name}`;
}

function tryAddPrimitive(ctx: Ctx, prependClear: boolean): ChatResponse | null {
  const hit = parseShape(ctx.lower);
  if (!hit) return null;
  const addIntent = /\b(add|create|place|put|insert|drop|spawn|throw in)\b/.test(ctx.lower) || /\bmake\s+(?:me\s+|us\s+)?(?:a|an|some)\b/.test(ctx.lower) || /^(?:a|an)\s+/.test(ctx.lower.trim());
  if (!addIntent && !prependClear) return null;

  const before = prependClear ? [] : ctx.scene;
  const baseScene = ctx.scene;
  const count = parseCount(ctx.lower.slice(0, hit.index));
  const scale = parseSize(ctx.lower);
  const shape = hit.shape;
  const rotation: Vec3 = shape === 'torus' ? [90, 0, 0] : [0, 0, 0];
  const mat = ctx.material?.patch ?? {};
  const names = new Set(ctx.scene.map((o) => o.name));
  const spacingX = scale[0] + 0.35;
  const spacingZ = scale[2] + 0.35;

  let relation: string | null = null;
  let reference: SceneObject | null = null;
  if (!prependClear) {
    const relationText = ctx.lower.replace(/\b(?:on|to|onto)\s+the\s+(?:ground|floor)\b/g, ' ');
    const patterns: Array<[string, RegExp]> = [
      ['left', /\b(?:to the left of|on the left(?: side)? of|left of)\s+(.+)$/i],
      ['right', /\b(?:to the right of|on the right(?: side)? of|right of)\s+(.+)$/i],
      ['top', /\b(?:on top of|on top|atop|above|over|onto|on)\s+(.+)$/i],
      ['beside', /\b(?:next to|beside|near|adjacent to)\s+(.+)$/i],
      ['front', /\b(?:in front of)\s+(.+)$/i],
      ['behind', /\b(?:behind|in back of|at the back of)\s+(.+)$/i],
      ['under', /\b(?:under|below|beneath)\s+(.+)$/i],
    ];
    for (const [kind, pattern] of patterns) {
      const m = relationText.match(pattern);
      if (!m) continue;
      relation = kind;
      const refTokens = cleanTargetTokens(m[1] ?? '');
      const refs = resolveTargets(refTokens, baseScene, ctx.selected, true);
      if (refs.length) reference = pickReference(refs, kind);
      break;
    }
  }

  const color = ctx.color;
  const colorLabel = color && !color.label.startsWith('#') ? color.label : null;
  const colorHex = color?.hex ?? ADD_PALETTE[ctx.scene.length % ADD_PALETTE.length] ?? '#F26B45';
  const refHalf = reference ? worldHalfExtents(reference) : null;
  const refBottom = reference && refHalf ? reference.position[1] - refHalf[1] : 0;
  const refTop = reference && refHalf ? reference.position[1] + refHalf[1] : 0;
  const bounds = sceneBounds(before);

  const drafts: ObjectDraft[] = [];
  for (let i = 0; i < count; i += 1) {
    const newHalf = worldHalfExtents({ shape, rotation, scale });
    const groundY = newHalf[1] + 0.01;
    const centered = i - (count - 1) / 2;
    let pos: Vec3;
    if (reference && refHalf && relation) {
      const [rx, , rz] = reference.position;
      if (relation === 'top') pos = [rx + centered * spacingX, refTop + newHalf[1] + 0.02, rz];
      else if (relation === 'left') pos = [rx - refHalf[0] - newHalf[0] - 0.25, refBottom + newHalf[1], rz + centered * spacingZ];
      else if (relation === 'right' || relation === 'beside') pos = [rx + refHalf[0] + newHalf[0] + 0.25, refBottom + newHalf[1], rz + centered * spacingZ];
      else if (relation === 'front') pos = [rx + centered * spacingX, refBottom + newHalf[1], rz + refHalf[2] + newHalf[2] + 0.25];
      else if (relation === 'behind') pos = [rx + centered * spacingX, refBottom + newHalf[1], rz - refHalf[2] - newHalf[2] - 0.25];
      else pos = [rx + centered * spacingX, Math.max(groundY, refBottom - newHalf[1] - 0.02), rz];
    } else if (before.length > 0) {
      pos = [bounds.max[0] + newHalf[0] + 0.45, groundY, bounds.max[2] - Math.min(1, bounds.size[2] * 0.25) - i * spacingZ];
    } else {
      pos = [centered * spacingX, groundY, 0];
    }
    const baseName = `${colorLabel ? `${capitalize(colorLabel)} ` : ''}${capitalize(SHAPE_LABELS[shape])}`;
    const name = uniqueName(names, count > 1 ? `${baseName} ${i + 1}` : baseName);
    names.add(name);
    drafts.push({
      name,
      shape,
      position: roundVec(pos),
      rotation,
      scale: scale.map((v) => round(v, 2)) as Vec3,
      color: colorHex,
      roughness: round(mat.roughness ?? 0.5, 2),
      metalness: round(mat.metalness ?? 0.05, 2),
      opacity: round(mat.opacity ?? 1, 2),
      emissive: round(mat.emissive ?? 0, 2),
    });
  }

  const ops: RawSceneOperation[] = [
    ...(prependClear ? [{ type: 'clear' as const }] : []),
    ...drafts.map((object) => ({ type: 'add' as const, object })),
  ];
  const noun = `${count > 1 ? `${count} ` : 'a '}${colorLabel ? `${colorLabel} ` : ''}${SHAPE_LABELS[shape]}${count > 1 ? 's' : ''}`;
  const where = reference && relation ? ` ${relationPhrase(relation, reference)}` : ' to the scene';
  return respond(ctx, ops, `Added ${noun}${where}.`, EDIT_SUGGESTIONS);
}

function tryDelete(ctx: Ctx): ChatResponse | null {
  const m = ctx.lower.match(/\b(?:delete|remove|erase|drop|trash|bin|get rid of)\b([\s\S]*)$/i);
  if (!m) return null;
  const tokens = cleanTargetTokens(m[1] ?? '');
  const theme = themeFor(tokens, ctx.scene);
  if (theme) {
    const ops = theme.objects.map((o) => ({ type: 'delete' as const, id: o.id }));
    return respond(ctx, ops, `Removed ${theme.objects.length} ${theme.preset.noun} parts.`, DEFAULT_SUGGESTIONS);
  }
  const targets = resolveTargets(tokens, ctx.scene, ctx.selected, false);
  if (!targets.length) {
    if (!ctx.scene.length) return respond(ctx, [], 'The scene is already empty. Describe what to build next.', DEFAULT_SUGGESTIONS);
    return missingTarget(ctx, tokens, 'remove');
  }
  const label = targets.length === 1 ? targets[0]?.name ?? 'part' : `${targets.length} parts`;
  return respond(ctx, targets.map((o) => ({ type: 'delete' as const, id: o.id })), `Removed ${label}.`, DEFAULT_SUGGESTIONS);
}

function tryDuplicate(ctx: Ctx): ChatResponse | null {
  const m = ctx.lower.match(/\b(?:duplicate|copy|clone|repeat)\b([\s\S]*)$/i);
  if (!m) return null;
  const tokens = cleanTargetTokens(m[1] ?? '');
  const theme = themeFor(tokens, ctx.scene);
  const targets = theme ? theme.objects : resolveTargets(tokens, ctx.scene, ctx.selected, false);
  if (!targets.length) return missingTarget(ctx, tokens, 'duplicate');
  const b = sceneBounds(targets);
  const offsetX = targets.length > 1 ? b.size[0] + 0.6 : 2 * (worldHalfExtents(targets[0] as SceneObject)[0]) + 0.25;
  const names = new Set(ctx.scene.map((o) => o.name));
  const ops: RawSceneOperation[] = targets.map((o) => {
    const draft = toDraft(o);
    draft.name = uniqueName(names, `${o.name} copy`);
    names.add(draft.name);
    draft.position = [round(o.position[0] + offsetX, 2), o.position[1], o.position[2]];
    return { type: 'add' as const, object: draft };
  });
  const label = targets.length === 1 ? targets[0]?.name ?? 'part' : `${targets.length} parts`;
  return respond(ctx, ops, `Duplicated ${label}.`, EDIT_SUGGESTIONS);
}

const COLOR_EDIT_VERB = /\b(paint|colou?r|recolou?r|recolor|make|turn|change|set|give|tint|dye|should be)\b/i;

function tryRecolor(ctx: Ctx): ChatResponse | null {
  if ((!ctx.color && !ctx.material) || !COLOR_EDIT_VERB.test(ctx.lower)) return null;
  const starts: number[] = [];
  if (ctx.color) starts.push(ctx.color.start);
  if (ctx.material) starts.push(ctx.material.start);
  const tokens = cleanTargetTokens(ctx.lower.slice(0, Math.min(...starts)));
  const theme = themeFor(tokens, ctx.scene);
  const color = ctx.color;
  const material = ctx.material;

  if (theme && color) {
    const built = theme.preset.build(color.hex);
    if (material) for (const part of built) if (hasToken(part.name, theme.preset.noun)) Object.assign(part, material.patch);
    const ops: RawSceneOperation[] = [
      { type: 'clear' },
      ...built.map((o) => ({ type: 'add' as const, object: toDraft(o) })),
    ];
    const tint = color.label.startsWith('#') ? color.hex : color.label;
    return respond(ctx, ops, `Rebuilt your ${theme.preset.noun} in ${tint}${material ? ` with a ${material.label} finish` : ''}.`, presetSuggestions(theme.preset));
  }
  if (theme && material) {
    const ops = theme.objects.map((o) => ({ type: 'update' as const, id: o.id, patch: { ...material.patch } }));
    return respond(ctx, ops, `Gave your ${theme.preset.noun} a ${material.label} finish.`, EDIT_SUGGESTIONS);
  }

  const targets = resolveTargets(tokens, ctx.scene, ctx.selected, false);
  if (!targets.length) {
    if (!tokens.length) return respond(ctx, [], 'Select a part first, or name the part you want to change.', DEFAULT_SUGGESTIONS);
    return respond(ctx, [], `I couldn't find “${tokens.join(' ')}” in this scene.`, DEFAULT_SUGGESTIONS);
  }
  const patch: Partial<ObjectDraft> = {};
  if (color) patch.color = color.hex;
  if (material) Object.assign(patch, material.patch);
  const ops = targets.map((o) => ({ type: 'update' as const, id: o.id, patch }));
  const label = targets.length === 1 ? targets[0]?.name ?? 'part' : `${targets.length} parts`;
  let text: string;
  if (color && material) text = `Recolored ${label} ${color.label} with a ${material.label} finish.`;
  else if (color) text = `Recolored ${label} ${color.label}.`;
  else text = `Gave ${label} a ${material?.label ?? 'new'} finish.`;
  let suggestions = EDIT_SUGGESTIONS;
  if (material?.label === 'metallic') suggestions = ['Make it matte', 'Make it bigger', 'Duplicate it'];
  else if (material?.label === 'matte') suggestions = ['Make it metallic', 'Make it bigger', 'Duplicate it'];
  return respond(ctx, ops, text, suggestions);
}

function editTargets(tokens: string[], ctx: Ctx): { targets: SceneObject[]; group: boolean; themeNoun: string | null } {
  const theme = themeFor(tokens, ctx.scene);
  if (theme) return { targets: theme.objects, group: true, themeNoun: theme.preset.noun };
  const targets = resolveTargets(tokens, ctx.scene, ctx.selected, false);
  return { targets, group: targets.length > 1, themeNoun: null };
}

function tryGround(ctx: Ctx): ChatResponse | null {
  const m = ctx.lower.match(/\b(?:put|place|set|move|drop|bring|lower)\b([\s\S]*?)\b(?:on|onto|to)\s+the\s+(?:ground|floor)\b/i);
  if (!m) return null;
  const tokens = cleanTargetTokens(m[1] ?? '');
  const { targets, group, themeNoun } = editTargets(tokens, ctx);
  if (!targets.length) return missingTarget(ctx, tokens, 'move');
  const minBottom = Math.min(...targets.map((o) => o.position[1] - worldHalfExtents(o)[1]));
  const label = labelFor(targets, group, themeNoun);
  if (Math.abs(minBottom) < 0.02) return respond(ctx, [], `${capitalize(label)} is already on the ground.`, EDIT_SUGGESTIONS);
  const ops = targets.map((o) => ({
    type: 'update' as const,
    id: o.id,
    patch: { position: [o.position[0], round(o.position[1] - minBottom, 2), o.position[2]] as Vec3 },
  }));
  return respond(ctx, ops, `Moved ${label} onto the ground.`, EDIT_SUGGESTIONS);
}

function tryMove(ctx: Ctx): ChatResponse | null {
  const m = ctx.lower.match(/\b(move|shift|raise|lower|push|pull)\b([\s\S]*)$/i);
  if (!m) return null;
  const verb = (m[1] ?? '').toLowerCase();
  const rest = m[2] ?? '';
  let dirText: string | null = null;
  let cut = rest.length;
  const dm = rest.match(/\b(up|upwards?|higher|down|downwards?|lower|left|right|forward|forwards?|ahead|back|backward|backwards?)\b/i);
  if (dm && dm.index !== undefined) { dirText = (dm[1] ?? '').toLowerCase(); cut = dm.index; }
  else if (verb === 'raise') dirText = 'up';
  else if (verb === 'lower') dirText = 'down';
  else if (verb === 'push') dirText = 'forward';
  else if (verb === 'pull') dirText = 'back';
  if (!dirText) return null;

  const tokens = cleanTargetTokens(rest.slice(0, cut));
  const { targets, group, themeNoun } = editTargets(tokens, ctx);
  if (!targets.length) return missingTarget(ctx, tokens, 'move');

  let distance = 0.5;
  const num = ctx.lower.match(/\b(\d+(?:\.\d+)?)\s*(cm|centimeters?|centimetres?|m|meters?|metres?|units?)?\b/i);
  if (num?.[1]) {
    distance = Number(num[1]) / (/^cm|centi/i.test(num[2] ?? '') ? 100 : 1);
  } else if (/\b(a bit|slightly)\b/i.test(ctx.lower)) distance = 0.25;
  else if (/\b(a lot|far|much)\b/i.test(ctx.lower)) distance = 1.5;
  distance = clamp(distance, 0.05, 20);

  let delta: Vec3;
  let dirWord: string;
  if (/^(up|upward|upwards|higher)$/.test(dirText)) { delta = [0, distance, 0]; dirWord = 'up'; }
  else if (/^(down|downward|downwards|lower)$/.test(dirText)) { delta = [0, -distance, 0]; dirWord = 'down'; }
  else if (dirText === 'left') { delta = [-distance, 0, 0]; dirWord = 'left'; }
  else if (dirText === 'right') { delta = [distance, 0, 0]; dirWord = 'right'; }
  else if (/^(forward|forwards|ahead)$/.test(dirText)) { delta = [0, 0, -distance]; dirWord = 'forward'; }
  else { delta = [0, 0, distance]; dirWord = 'back'; }

  const ops = targets.map((o) => ({
    type: 'update' as const,
    id: o.id,
    patch: { position: roundVec([o.position[0] + delta[0], o.position[1] + delta[1], o.position[2] + delta[2]]) },
  }));
  const label = labelFor(targets, group, themeNoun);
  return respond(ctx, ops, `Moved ${label} ${dirWord} by ${round(distance, 2)} m.`, ['Rotate it 45 degrees', 'Make it smaller', 'Put it on the ground']);
}

function tryRotate(ctx: Ctx): ChatResponse | null {
  const m = ctx.lower.match(/\b(rotate|turn|spin|tilt|flip|roll)\b([\s\S]*)$/i);
  if (!m) return null;
  const verb = (m[1] ?? '').toLowerCase();
  const rest = m[2] ?? '';
  let angle = verb === 'flip' ? 180 : verb === 'tilt' ? 15 : 45;
  let cut = rest.length;

  const degMatch = rest.match(/(\d+(?:\.\d+)?)\s*(?:degrees?|deg|°)/i);
  if (degMatch?.[1] && degMatch.index !== undefined) {
    angle = clamp(Number(degMatch[1]), 1, 3600);
    cut = Math.min(cut, degMatch.index);
  } else if (verb !== 'flip') {
    const nums = [...rest.matchAll(/\b(\d+(?:\.\d+)?)\b/g)];
    const last = nums[nums.length - 1];
    if (last?.[1] && last.index !== undefined && Number(last[1]) > 0 && Number(last[1]) <= 360) {
      angle = Number(last[1]);
      cut = Math.min(cut, last.index);
    }
  }

  const dirMatch = rest.match(/\b(left|right|clockwise|counter-?clockwise)\b/i);
  if (dirMatch?.index !== undefined) cut = Math.min(cut, dirMatch.index);
  const axisMatch = rest.match(/\b(?:around|about|on|over)\s+(?:the\s+)?([xyz])(?:[- ]?axis)?\b/i);
  if (axisMatch?.index !== undefined) cut = Math.min(cut, axisMatch.index);
  const tiltTail = verb === 'tilt' ? rest.match(/\b(forward|forwards|back|backward|backwards|sideways)\b/i) : null;
  if (tiltTail?.index !== undefined) cut = Math.min(cut, tiltTail.index);

  let axis: 'x' | 'y' | 'z' = verb === 'tilt' || verb === 'flip' ? 'x' : verb === 'roll' ? 'z' : 'y';
  if (axisMatch?.[1]) axis = axisMatch[1].toLowerCase() as 'x' | 'y' | 'z';
  if (/\b(right|clockwise)\b/i.test(rest)) angle = -Math.abs(angle);
  else if (/\b(left|counter-?clockwise)\b/i.test(rest)) angle = Math.abs(angle);
  if ((verb === 'tilt' || verb === 'flip') && axis !== 'y') {
    if (/\b(back|backward|backwards)\b/i.test(rest)) angle = -Math.abs(angle);
    else if (/\b(forward|forwards)\b/i.test(rest)) angle = Math.abs(angle);
  }

  const tokens = cleanTargetTokens(rest.slice(0, cut));
  const { targets, group, themeNoun } = editTargets(tokens, ctx);
  if (!targets.length) return missingTarget(ctx, tokens, 'rotate');

  const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  let ops: RawSceneOperation[];
  if (group && targets.length > 1) {
    const center = sceneBounds(targets).center;
    ops = targets.map((o) => {
      const rel: Vec3 = [o.position[0] - center[0], o.position[1] - center[1], o.position[2] - center[2]];
      const spun = rotateVector(rel, axis, angle);
      const rotation = [...o.rotation] as Vec3;
      rotation[idx] = round((rotation[idx] as number) + angle, 1);
      return {
        type: 'update' as const,
        id: o.id,
        patch: { position: roundVec([center[0] + spun[0], center[1] + spun[1], center[2] + spun[2]]), rotation },
      };
    });
  } else {
    const target = targets[0] as SceneObject;
    const rotation = [...target.rotation] as Vec3;
    rotation[idx] = round((rotation[idx] as number) + angle, 1);
    ops = [{ type: 'update', id: target.id, patch: { rotation } }];
  }
  const label = labelFor(targets, group, themeNoun);
  return respond(ctx, ops, `Rotated ${label} ${Math.abs(angle)}° around ${axis.toUpperCase()}.`, EDIT_SUGGESTIONS);
}

function modifierFactors(modifier: string, fallbackBig = 1.25, fallbackSmall = 0.8): { factors: Vec3; explicit: boolean } {
  const m = modifier.toLowerCase();
  const smallerSide = /\b(smaller|shorter|narrower|skinnier|thinner|shrink|down|half)\b/.test(m);
  let scalar: number | null = null;
  const mult = m.match(/(\d+(?:\.\d+)?)\s*x\b/);
  const pct = m.match(/(\d+(?:\.\d+)?)\s*%/);
  if (mult?.[1]) scalar = Number(mult[1]);
  else if (pct?.[1]) { const p = Number(pct[1]) / 100; scalar = smallerSide ? Math.max(0.05, 1 - p) : 1 + p; }
  else if (/\b(twice|double)\b/.test(m)) scalar = 2;
  else if (/\btriple\b/.test(m)) scalar = 3;
  else if (/\bhalf\b/.test(m)) scalar = 0.5;
  else if (/\b(much|way|a lot)\b/.test(m) && /\b(bigger|larger)\b/.test(m)) scalar = 1.5;
  else if (/\b(much|way|a lot)\b/.test(m) && /\bsmaller\b/.test(m)) scalar = 0.65;
  if (scalar !== null) {
    if (smallerSide && scalar > 1 && !/\b(bigger|larger|taller|longer|wider|thicker)\b/.test(m)) scalar = 1 / scalar;
    const s = clamp(scalar, 0.05, 5);
    if (/\btaller\b/.test(m)) return { factors: [1, s, 1], explicit: true };
    if (/\bshorter\b/.test(m)) return { factors: [1, s > 1 ? 1 / s : s, 1], explicit: true };
    if (/\blonger\b/.test(m)) return { factors: [s, 1, 1], explicit: true };
    if (/\bwider\b/.test(m)) return { factors: [s, 1, s], explicit: true };
    if (/\b(narrower|skinnier|thinner)\b/.test(m)) return { factors: [s > 1 ? 1 / s : s, 1, s > 1 ? 1 / s : s], explicit: true };
    if (/\bthicker\b/.test(m)) return { factors: [s, 1, s], explicit: true };
    return { factors: [s, s, s], explicit: true };
  }
  if (/\btaller\b/.test(m)) return { factors: [1, 1.25, 1], explicit: true };
  if (/\bshorter\b/.test(m)) return { factors: [1, 0.8, 1], explicit: true };
  if (/\blonger\b/.test(m)) return { factors: [1.25, 1, 1], explicit: true };
  if (/\bwider\b/.test(m)) return { factors: [1.25, 1, 1.25], explicit: true };
  if (/\b(narrower|skinnier|thinner)\b/.test(m)) return { factors: [0.8, 1, 0.8], explicit: true };
  if (/\bthicker\b/.test(m)) return { factors: [1.25, 1, 1.25], explicit: true };
  if (/\b(bigger|larger|up|enlarge|grow)\b/.test(m)) return { factors: [fallbackBig, fallbackBig, fallbackBig], explicit: true };
  if (/\b(smaller|down|shrink)\b/.test(m)) return { factors: [fallbackSmall, fallbackSmall, fallbackSmall], explicit: true };
  return { factors: [1, 1, 1], explicit: false };
}

function tryScale(ctx: Ctx): ChatResponse | null {
  let tokens: string[] = [];
  let info: { factors: Vec3; explicit: boolean } | null = null;
  const verbMatch = ctx.lower.match(/\b(scale|resize|enlarge|shrink)\b/);
  if (verbMatch && verbMatch.index !== undefined) {
    const verb = (verbMatch[1] ?? '').toLowerCase();
    const rest = ctx.lower.slice(verbMatch.index + verbMatch[0].length);
    const tail = rest.match(/\b(?:by|to|up|down|bigger|larger|smaller|taller|shorter|wider|narrower|skinnier|thicker|thinner|longer|twice|double|triple|half|much|way|enlarge|shrink|grow)\b|\d+(?:\.\d+)?\s*(?:x|%)/i);
    const cut = tail?.index ?? rest.length;
    tokens = cleanTargetTokens(rest.slice(0, cut));
    const by = rest.match(/\b(?:by|to)\s+([\d.]+)/i);
    if (by?.[1]) {
      const s = clamp(Number(by[1]), 0.05, 5);
      info = { factors: [s, s, s], explicit: true };
    } else {
      info = modifierFactors(rest, verb === 'shrink' ? 0.8 : 1.25, verb === 'shrink' ? 0.8 : 0.8);
      if (!info.explicit) info = { factors: verb === 'shrink' ? [0.8, 0.8, 0.8] : [1.25, 1.25, 1.25], explicit: true };
    }
  } else {
    const mod = ctx.lower.match(/\b(?:(?:much|way|a lot|slightly|a bit|even)\s+)?(?:\d+(?:\.\d+)?\s*(?:x|%)\s*)?(?:bigger|larger|smaller|taller|shorter|wider|narrower|skinnier|thicker|thinner|longer|twice as (?:big|large|tall)|double(?:\s+the\s+size)?|triple(?:\s+the\s+size)?|half(?:\s+the\s+size)?)\b/i);
    if (!mod || mod.index === undefined) return null;
    tokens = cleanTargetTokens(ctx.lower.slice(0, mod.index));
    info = modifierFactors(mod[0]);
  }
  if (!info || !info.explicit) return null;

  const { targets, group, themeNoun } = editTargets(tokens, ctx);
  if (!targets.length) return missingTarget(ctx, tokens, 'resize');
  const [fx, fy, fz] = info.factors;
  let ops: RawSceneOperation[];
  if (group && targets.length > 1) {
    const center = sceneBounds(targets).center;
    ops = targets.map((o) => ({
      type: 'update' as const,
      id: o.id,
      patch: {
        position: roundVec([
          center[0] + (o.position[0] - center[0]) * fx,
          center[1] + (o.position[1] - center[1]) * fy,
          center[2] + (o.position[2] - center[2]) * fz,
        ]),
        scale: [round((o.scale[0] as number) * fx, 2), round((o.scale[1] as number) * fy, 2), round((o.scale[2] as number) * fz, 2)] as Vec3,
      },
    }));
  } else {
    const target = targets[0] as SceneObject;
    ops = [{
      type: 'update',
      id: target.id,
      patch: { scale: [round((target.scale[0] as number) * fx, 2), round((target.scale[1] as number) * fy, 2), round((target.scale[2] as number) * fz, 2)] as Vec3 },
    }];
  }
  const label = labelFor(targets, group, themeNoun);
  const uniform = fx === fy && fy === fz;
  const text = uniform
    ? `Scaled ${label} ${fx >= 1 ? 'up' : 'down'} to ${round(fx, 2)}× size.`
    : `Resized ${label} (${round(fx, 2)}×, ${round(fy, 2)}×, ${round(fz, 2)}×).`;
  return respond(ctx, ops, text, EDIT_SUGGESTIONS);
}

export function runLocalEngine(request: ChatRequest): ChatResponse {
  const scene = Array.isArray(request.scene) ? request.scene : [];
  const requestedId = typeof request.selectedId === 'string' ? request.selectedId : null;
  const selected = requestedId ? scene.find((o) => o.id === requestedId) ?? null : null;
  const lastUser = [...(request.messages ?? [])].reverse().find((m) => m.role === 'user');
  const raw = (lastUser?.content ?? '').trim();
  const lower = raw.toLowerCase();
  const ctx: Ctx = {
    lower,
    scene,
    selectedId: selected?.id ?? null,
    selected,
    color: extractColor(raw),
    material: extractMaterial(lower),
  };

  if (!raw) return respond(ctx, [], 'Tell me what to build or change.', DEFAULT_SUGGESTIONS);
  if (/^(hi|hello|hey|yo|sup|howdy|good (morning|afternoon|evening))\b[\s!.,]*$/i.test(lower)) {
    return respond(ctx, [], "Hi! I'm Forma. Tell me what to model, or start with one of these ideas.", DEFAULT_SUGGESTIONS);
  }
  if (/\b(help|what can you do|how do (i|you)|what do you do|commands|capabilities)\b/i.test(lower)) {
    return respond(ctx, [], "I'm your 3D copilot. In local demo mode I can build nine starter models, add primitives, restyle parts, and move, rotate, scale, duplicate, or delete them. Add an AI key for freeform models.", DEFAULT_SUGGESTIONS);
  }

  const clearIntent = /\b(?:clear\s+(?:the\s+)?(?:scene|canvas|model|everything|all(?: objects)?|it)|wipe\s+(?:the\s+)?(?:scene|canvas|everything|it)|reset\s+(?:the\s+)?(?:scene|canvas|model|everything)|start over|from scratch|clean slate|fresh scene|new scene|empty (?:the\s+)?(?:scene|canvas)|remove everything|delete everything|erase everything)\b/i.test(lower)
    || /^(?:please\s+)?(?:clear|reset|restart|empty|wipe)[.!]*$/i.test(lower.trim());

  const rewrite = lower.match(/\b(?:into|as|look like)\s+([\s\S]+)$/i);
  const preset = (rewrite && findPreset(rewrite[1] ?? '')) || findPreset(lower);
  if (ctx.color && preset) {
    const keyword = preset.keywords.exec(lower)?.[0] ?? '';
    if (new RegExp(`\\b${escapeRegex(ctx.color.label)}\\b`, 'i').test(keyword)) ctx.color = null;
  }
  const shapeHit = parseShape(lower);
  const buildVerb = /\b(build|create|design|model|generate|sculpt|imagine|show me|give me|i want|i'd like|i would like|let's make|lets make|make (?:me |us )?(?:a|an|another|some|new))\b/i.test(lower);
  const editVerb = /\b(add|remove|delete|erase|duplicate|copy|move|shift|rotate|turn|spin|scale|resize|paint|colou?r|recolou?r|change|make the|make it|make this|make that|put|set|raise|lower|enlarge|shrink|tilt|flip|glow)\b/i.test(lower);
  const rewriteVerb = /\b(?:turn|convert|change|remake|reimagine|transform|make|build|create)\b[\s\S]*\b(?:into|look like)\b/i.test(lower);

  let prependClear = false;
  if (clearIntent) {
    if (preset) {
      const parts = preset.build(ctx.color?.hex);
      if (ctx.material) for (const part of parts) if (hasToken(part.name, preset.noun)) Object.assign(part, ctx.material.patch);
      const ops: RawSceneOperation[] = [{ type: 'clear' }, ...parts.map((o) => ({ type: 'add' as const, object: toDraft(o) }))];
      return respond(ctx, ops, `Rebuilt the scene as your ${preset.label.toLowerCase()} — ${parts.length} parts, ready to tweak.`, presetSuggestions(preset));
    }
    if (!shapeHit) return respond(ctx, [{ type: 'clear' }], 'Cleared the scene. What should we build next?', DEFAULT_SUGGESTIONS);
    prependClear = true;
  }

  if (!prependClear && preset && (buildVerb || rewriteVerb || !editVerb)) {
    const parts = preset.build(ctx.color?.hex);
    if (ctx.material) for (const part of parts) if (hasToken(part.name, preset.noun)) Object.assign(part, ctx.material.patch);
    const ops: RawSceneOperation[] = [{ type: 'clear' }, ...parts.map((o) => ({ type: 'add' as const, object: toDraft(o) }))];
    const tint = ctx.color && !ctx.color.label.startsWith('#') ? ` in ${ctx.color.label}` : '';
    const text = scene.length
      ? `Rebuilt the scene as your ${preset.label.toLowerCase()}${tint} — ${parts.length} parts, ready to tweak.`
      : `Built your ${preset.label.toLowerCase()}${tint} — ${parts.length} parts. Tell me what to tweak.`;
    return respond(ctx, ops, text, presetSuggestions(preset));
  }

  const added = tryAddPrimitive(ctx, prependClear);
  if (added) return added;
  if (prependClear) return respond(ctx, [{ type: 'clear' }], 'Cleared the scene. What should we build next?', DEFAULT_SUGGESTIONS);

  const editSteps = [tryDelete, tryDuplicate, tryRecolor, tryGround, tryMove, tryRotate, tryScale];
  for (const step of editSteps) {
    const result = step(ctx);
    if (result) return result;
  }

  return respond(ctx, [], "That one needs the cloud model. In local demo mode I can build starter models and edit parts directly. Try an idea below, or add an OPENAI_API_KEY for freeform prompts.", DEFAULT_SUGGESTIONS);
}
