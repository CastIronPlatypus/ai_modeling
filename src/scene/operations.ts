import {
  MAX_OBJECTS,
  SHAPES,
  type ObjectDraft,
  type RawSceneOperation,
  type SceneObject,
  type ShapeKind,
  type Vec3,
} from './types';
import { clamp, newId, normalizeHex, round } from './utils';

const MAX_OPERATIONS = 90;
const SHAPE_SET = new Set<string>(SHAPES);

export interface ApplyResult {
  scene: SceneObject[];
  changedIds: string[];
  addedIds: string[];
  updatedIds: string[];
  deletedIds: string[];
  cleared: boolean;
  changes: string[];
}

type LooseDraft = Partial<Record<keyof ObjectDraft, unknown>>;

function cleanName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const name = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 56);
  return name || fallback;
}

function shapeOf(value: unknown, fallback: ShapeKind): ShapeKind {
  return typeof value === 'string' && SHAPE_SET.has(value) ? (value as ShapeKind) : fallback;
}

function numberIn(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function tupleIn(
  value: unknown,
  fallback: Vec3,
  min: number,
  max: number,
  positive: boolean,
  places: number,
): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) return [...fallback];
  return value.map((entry, index) => {
    const n = typeof entry === 'number' ? entry : NaN;
    if (!Number.isFinite(n)) return fallback[index] as number;
    const adjusted = positive ? Math.abs(n) : n;
    return round(clamp(adjusted, min, max), places);
  }) as Vec3;
}

/** Normalizes one object on top of a base, clamping every field to safe limits. */
function shaped(source: LooseDraft, base: SceneObject): SceneObject {
  const shape = shapeOf(source.shape, base.shape);
  return {
    id: base.id,
    name: cleanName(source.name, base.name),
    shape,
    position: tupleIn(source.position, base.position, -60, 60, false, 2),
    rotation: tupleIn(source.rotation, base.rotation, -3600, 3600, false, 1),
    scale: tupleIn(source.scale, base.scale, 0.03, 30, true, 2),
    color: normalizeHex(source.color) ?? base.color,
    roughness: round(numberIn(source.roughness, base.roughness, 0, 1), 2),
    metalness: round(numberIn(source.metalness, base.metalness, 0, 1), 2),
    opacity: round(numberIn(source.opacity, base.opacity, 0.05, 1), 2),
    emissive: round(numberIn(source.emissive, base.emissive, 0, 1), 2),
  };
}

function blankObject(id: string, shape: ShapeKind, name: string): SceneObject {
  return {
    id,
    name,
    shape,
    position: [0, 0.5, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#E9E2D2',
    roughness: 0.55,
    metalness: 0.05,
    opacity: 1,
    emissive: 0,
  };
}

/** Accepts untrusted scene data from a request and returns safe objects with unique ids. */
export function sanitizeScene(raw: unknown): SceneObject[] {
  if (!Array.isArray(raw)) return [];
  const out: SceneObject[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_OBJECTS) break;
    if (!item || typeof item !== 'object') continue;
    const source = item as LooseDraft & { id?: unknown };
    const rawId = typeof source.id === 'string' ? source.id.trim().slice(0, 64) : '';
    let id = rawId || newId('part');
    if (seen.has(id)) id = newId('part');
    seen.add(id);
    const base = blankObject(id, shapeOf(source.shape, 'box'), 'Part');
    out.push(shaped(source, base));
  }
  return out;
}

function plural(count: number, word = 'part'): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function applyOperations(inputScene: SceneObject[], operations: RawSceneOperation[]): ApplyResult {
  let scene = inputScene;
  let cleared = false;
  let clearedNonEmpty = false;
  const addedIds: string[] = [];
  const updatedIds: string[] = [];
  const deletedIds: string[] = [];

  for (const op of operations.slice(0, MAX_OPERATIONS)) {
    if (!op || typeof op !== 'object') continue;

    if (op.type === 'clear') {
      if (scene.length > 0) clearedNonEmpty = true;
      cleared = true;
      scene = [];
      continue;
    }

    if (op.type === 'add') {
      if (scene.length >= MAX_OBJECTS) continue;
      const rawObject = (op.object ?? { shape: 'box' }) as LooseDraft;
      const id = newId('part');
      const base = blankObject(id, shapeOf(rawObject.shape, 'box'), 'Object');
      const next = shaped(rawObject, base);
      scene = [...scene, next];
      addedIds.push(next.id);
      continue;
    }

    if (op.type === 'delete') {
      if (typeof op.id !== 'string') continue;
      const index = scene.findIndex((item) => item.id === op.id);
      if (index === -1) continue;
      scene = [...scene.slice(0, index), ...scene.slice(index + 1)];
      deletedIds.push(op.id);
      continue;
    }

    if (op.type === 'update') {
      if (typeof op.id !== 'string' || !op.patch || typeof op.patch !== 'object') continue;
      const index = scene.findIndex((item) => item.id === op.id);
      if (index === -1) continue;
      const current = scene[index] as SceneObject;
      const next = shaped(op.patch as LooseDraft, current);
      if (JSON.stringify(next) === JSON.stringify(current)) continue;
      scene = [...scene.slice(0, index), next, ...scene.slice(index + 1)];
      updatedIds.push(next.id);
    }
  }

  const changes: string[] = [];
  if (cleared) {
    if (addedIds.length > 0) {
      changes.push(clearedNonEmpty ? `Rebuilt with ${plural(addedIds.length)}` : `Built ${plural(addedIds.length)}`);
    } else if (clearedNonEmpty) {
      changes.push('Cleared the scene');
    }
  } else {
    if (addedIds.length > 0) changes.push(`Added ${plural(addedIds.length)}`);
    if (updatedIds.length > 0) changes.push(`Edited ${plural(updatedIds.length)}`);
    if (deletedIds.length > 0) changes.push(`Removed ${plural(deletedIds.length)}`);
  }

  const changedIds = Array.from(new Set([...addedIds, ...updatedIds, ...deletedIds]));
  return { scene, changedIds, addedIds, updatedIds, deletedIds, cleared, changes };
}
