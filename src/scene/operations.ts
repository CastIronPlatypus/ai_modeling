import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';
import {
  MAX_OBJECTS,
  SHAPES,
  type BooleanMode,
  type Deform,
  type MeshData,
  type ObjectDraft,
  type QueryOperation,
  type RawSceneOperation,
  type SceneObject,
  type ShapeKind,
  type Vec2,
  type Vec3,
} from './types';
import { bakeMesh, objectBounds, worldGeometry, worldTrianglePositions } from './geometry';
import { clamp, newId, normalizeHex, round } from './utils';

const MAX_OPERATIONS = 90;
const MAX_MESH_NUMBERS = 300_000;
const SHAPE_SET = new Set<string>(SHAPES);

export interface ApplyResult {
  scene: SceneObject[];
  changedIds: string[];
  addedIds: string[];
  updatedIds: string[];
  deletedIds: string[];
  cleared: boolean;
  changes: string[];
  queryResults: string[];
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

function sanitizeMesh(raw: unknown): MeshData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as { positions?: unknown };
  if (!Array.isArray(source.positions)) return undefined;
  const positions: number[] = [];
  for (const entry of source.positions) {
    if (positions.length >= MAX_MESH_NUMBERS) break;
    if (typeof entry !== 'number' || !Number.isFinite(entry)) continue;
    positions.push(round(clamp(entry, -500, 500), 4));
  }
  const usable = positions.length - (positions.length % 9);
  if (usable < 9) return undefined;
  return { positions: positions.slice(0, usable) };
}

function sanitizeProfile(raw: unknown): Vec2[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const points: Vec2[] = [];
  for (const entry of raw.slice(0, 32)) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const x = typeof entry[0] === 'number' && Number.isFinite(entry[0]) ? entry[0] : NaN;
    const y = typeof entry[1] === 'number' && Number.isFinite(entry[1]) ? entry[1] : NaN;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    points.push([round(clamp(x, -5, 5), 3), round(clamp(y, -5, 5), 3)]);
  }
  return points.length >= 3 ? points : undefined;
}

function sanitizeDeform(raw: unknown): Deform | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as Record<string, unknown>;
  const deform: Deform = {};
  if (source.twist !== undefined) deform.twist = round(numberIn(source.twist, 0, -720, 720), 1);
  if (source.taper !== undefined) deform.taper = round(numberIn(source.taper, 1, 0.1, 4), 2);
  if (source.bend !== undefined) deform.bend = round(numberIn(source.bend, 0, -360, 360), 1);
  return Object.keys(deform).length > 0 ? deform : undefined;
}

function cleanGroup(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const group = value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
  return group || undefined;
}

/** Normalizes one object on top of a base, clamping every field to safe limits. */
function shaped(source: LooseDraft, base: SceneObject): SceneObject {
  const shape = shapeOf(source.shape, base.shape);
  const next: SceneObject = {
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

  const mesh = source.mesh !== undefined ? sanitizeMesh(source.mesh) : base.mesh;
  if (mesh) next.mesh = mesh;
  const profile = source.profile !== undefined ? sanitizeProfile(source.profile) : base.profile;
  if (profile) next.profile = profile;
  const depth = source.depth !== undefined ? round(numberIn(source.depth, base.depth ?? 0.5, 0.05, 5), 2) : base.depth;
  if (depth !== undefined) next.depth = depth;
  const bevel = source.bevel !== undefined ? round(numberIn(source.bevel, base.bevel ?? 0, 0, 0.45), 2) : base.bevel;
  if (bevel !== undefined) next.bevel = bevel;
  const deform = source.deform !== undefined ? sanitizeDeform(source.deform) : base.deform;
  if (deform) next.deform = deform;
  const group = source.group !== undefined ? cleanGroup(source.group) : base.group;
  if (group) next.group = group;
  return next;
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

function replaceAt(scene: SceneObject[], index: number, next: SceneObject): SceneObject[] {
  return [...scene.slice(0, index), next, ...scene.slice(index + 1)];
}

function removeIds(scene: SceneObject[], ids: string[]): SceneObject[] {
  const set = new Set(ids);
  return scene.filter((item) => !set.has(item.id));
}

function rounded(value: number, places = 3): number {
  return round(value, places);
}

function boxSummary(box: THREE.Box3) {
  const min = box.min;
  const max = box.max;
  const size = box.getSize(new THREE.Vector3());
  return {
    min: [rounded(min.x), rounded(min.y), rounded(min.z)],
    max: [rounded(max.x), rounded(max.y), rounded(max.z)],
    size: [rounded(size.x), rounded(size.y), rounded(size.z)],
  };
}

function matchesQuery(obj: SceneObject, query: QueryOperation): boolean {
  if (query.ids && query.ids.length > 0 && !query.ids.includes(obj.id)) return false;
  if (query.nameContains && !obj.name.toLowerCase().includes(query.nameContains.toLowerCase())) return false;
  if (query.shape && obj.shape !== query.shape) return false;
  if (query.group && obj.group !== query.group) return false;
  return true;
}

function runQuery(scene: SceneObject[], query: QueryOperation): string {
  const targets = scene.filter((obj) => matchesQuery(obj, query));
  if (query.kind === 'find') {
    return JSON.stringify({
      query: 'find',
      count: targets.length,
      parts: targets.slice(0, 80).map((obj) => ({
        id: obj.id,
        name: obj.name,
        shape: obj.shape,
        group: obj.group,
        position: obj.position,
        rotation: obj.rotation,
        scale: obj.scale,
        color: obj.color,
      })),
    });
  }

  if (query.kind === 'details') {
    return JSON.stringify({
      query: 'details',
      count: targets.length,
      parts: targets.slice(0, 40).map((obj) => {
        const box = objectBounds(obj);
        return {
          id: obj.id,
          name: obj.name,
          shape: obj.shape,
          position: obj.position,
          rotation: obj.rotation,
          scale: obj.scale,
          color: obj.color,
          roughness: obj.roughness,
          metalness: obj.metalness,
          opacity: obj.opacity,
          emissive: obj.emissive,
          group: obj.group,
          bevel: obj.bevel,
          deform: obj.deform,
          depth: obj.depth,
          profile: obj.profile,
          triangles: obj.mesh ? Math.floor(obj.mesh.positions.length / 9) : undefined,
          bounds: boxSummary(box),
        };
      }),
    });
  }

  if (query.kind === 'bounds') {
    if (targets.length === 0) return JSON.stringify({ query: 'bounds', count: 0, parts: [], total: null });
    const total = new THREE.Box3();
    const parts = targets.slice(0, 80).map((obj) => {
      const box = objectBounds(obj);
      total.union(box);
      return { id: obj.id, name: obj.name, ...boxSummary(box) };
    });
    return JSON.stringify({ query: 'bounds', count: targets.length, parts, total: boxSummary(total) });
  }

  const boxes = targets.slice(0, 80).map((obj) => ({ obj, box: objectBounds(obj) }));
  const pairs: Array<{ a: { id: string; name: string }; b: { id: string; name: string }; overlap: ReturnType<typeof boxSummary> }> = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const left = boxes[i];
      const right = boxes[j];
      if (!left || !right) continue;
      if (!left.box.intersectsBox(right.box)) continue;
      const overlap = left.box.clone().intersect(right.box);
      pairs.push({
        a: { id: left.obj.id, name: left.obj.name },
        b: { id: right.obj.id, name: right.obj.name },
        overlap: boxSummary(overlap),
      });
      if (pairs.length >= 80) break;
    }
    if (pairs.length >= 80) break;
  }
  return JSON.stringify({
    query: 'overlaps',
    note: 'Uses world-space bounding boxes. Touching boxes may not touch exactly.',
    count: pairs.length,
    pairs,
  });
}

function booleanConstant(mode: BooleanMode): number {
  if (mode === 'union') return ADDITION;
  if (mode === 'intersect') return INTERSECTION;
  return SUBTRACTION;
}

function meshObjectFromSource(
  source: SceneObject,
  id: string,
  name: string,
  mesh: MeshData,
  center: Vec3,
  keepGroup = false,
): SceneObject {
  const base = blankObject(id, 'mesh', name);
  return shaped(
    {
      name,
      shape: 'mesh',
      mesh,
      position: center,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: source.color,
      roughness: source.roughness,
      metalness: source.metalness,
      opacity: source.opacity,
      emissive: source.emissive,
      bevel: 0,
      deform: undefined,
      profile: undefined,
      depth: undefined,
      group: keepGroup ? source.group : undefined,
    },
    base,
  );
}

function groupIdFor(name: unknown): string {
  const clean = cleanName(name, '');
  if (!clean) return newId('group');
  const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
  return slug ? `group_${slug}` : newId('group');
}

export function applyOperations(inputScene: SceneObject[], operations: RawSceneOperation[]): ApplyResult {
  let scene = inputScene;
  let cleared = false;
  let clearedNonEmpty = false;
  const addedIds: string[] = [];
  const updatedIds: string[] = [];
  const deletedIds: string[] = [];
  const extraChanges: string[] = [];
  const queryResults: string[] = [];
  const evaluator = new Evaluator();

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
      const shape = shapeOf(rawObject.shape, 'box');
      if (shape === 'mesh' && !rawObject.mesh) continue;
      const id = newId('part');
      const base = blankObject(id, shape, 'Object');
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
      scene = replaceAt(scene, index, next);
      updatedIds.push(next.id);
      continue;
    }

    if (op.type === 'query') {
      queryResults.push(runQuery(scene, op));
      continue;
    }

    if (op.type === 'boolean') {
      if (!Array.isArray(op.targets) || op.targets.length !== 2) continue;
      const [firstId, secondId] = op.targets;
      if (firstId === secondId) continue;
      const first = scene.find((item) => item.id === firstId);
      const second = scene.find((item) => item.id === secondId);
      if (!first || !second) continue;
      if (scene.length >= MAX_OBJECTS && op.keepTargets) continue;
      const geoA = worldGeometry(first);
      const geoB = worldGeometry(second);
      const brushA = new Brush(geoA);
      const brushB = new Brush(geoB);
      brushA.updateMatrixWorld();
      brushB.updateMatrixWorld();
      let resultGeometry: THREE.BufferGeometry | null = null;
      try {
        const result = evaluator.evaluate(brushA, brushB, booleanConstant(op.op));
        resultGeometry = result.geometry;
        const baked = bakeMesh(resultGeometry);
        if (baked.mesh.positions.length < 9) continue;
        const name = cleanName(op.name, `${first.name} ${op.op} ${second.name}`.slice(0, 56));
        const next = meshObjectFromSource(first, newId('part'), name, baked.mesh, baked.center);
        if (!op.keepTargets) {
          scene = removeIds(scene, [first.id, second.id]);
          deletedIds.push(first.id, second.id);
        }
        scene = [...scene, next];
        addedIds.push(next.id);
        extraChanges.push(`Applied ${op.op} to ${plural(2)}`);
      } finally {
        geoA.dispose();
        geoB.dispose();
        resultGeometry?.dispose();
      }
      continue;
    }

    if (op.type === 'merge') {
      if (!Array.isArray(op.ids)) continue;
      const ids = Array.from(new Set(op.ids.filter((id): id is string => typeof id === 'string')));
      if (ids.length < 2) continue;
      const sources = ids.map((id) => scene.find((item) => item.id === id)).filter((item): item is SceneObject => Boolean(item));
      if (sources.length < 2) continue;
      const positions: number[] = [];
      for (const source of sources) positions.push(...worldTrianglePositions(source));
      if (positions.length < 9) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      const baked = bakeMesh(geometry);
      geometry.dispose();
      const first = sources[0] as SceneObject;
      const name = cleanName(op.name, 'Merged part');
      const next = meshObjectFromSource(first, newId('part'), name, baked.mesh, baked.center);
      const sourceIds = sources.map((item) => item.id);
      scene = removeIds(scene, sourceIds);
      deletedIds.push(...sourceIds);
      scene = [...scene, next];
      addedIds.push(next.id);
      extraChanges.push(`Merged ${plural(sources.length)}`);
      continue;
    }

    if (op.type === 'mirror') {
      if (typeof op.id !== 'string') continue;
      const index = scene.findIndex((item) => item.id === op.id);
      if (index === -1) continue;
      const source = scene[index] as SceneObject;
      const axis = op.axis === 'y' || op.axis === 'z' ? op.axis : 'x';
      const plane = typeof op.plane === 'number' && Number.isFinite(op.plane) ? clamp(op.plane, -60, 60) : 0;
      const geometry = worldGeometry(source);
      const flat = geometry.getIndex() ? geometry.toNonIndexed() : geometry;
      const position = flat.getAttribute('position');
      const positions: number[] = [];
      for (let i = 0; i < position.count; i += 1) {
        let x = position.getX(i);
        let y = position.getY(i);
        let z = position.getZ(i);
        if (axis === 'x') x = 2 * plane - x;
        else if (axis === 'y') y = 2 * plane - y;
        else z = 2 * plane - z;
        positions.push(x, y, z);
      }
      for (let i = 0; i + 8 < positions.length; i += 9) {
        for (let k = 0; k < 3; k += 1) {
          const a = i + 3 + k;
          const b = i + 6 + k;
          const temp = positions[a] as number;
          positions[a] = positions[b] as number;
          positions[b] = temp;
        }
      }
      if (flat !== geometry) flat.dispose();
      geometry.dispose();
      const mirroredGeometry = new THREE.BufferGeometry();
      mirroredGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      const baked = bakeMesh(mirroredGeometry);
      mirroredGeometry.dispose();
      if (baked.mesh.positions.length < 9) continue;
      const keepOriginal = op.keepOriginal !== false;
      const name = cleanName(op.name, keepOriginal ? `${source.name} mirror` : source.name);
      const next = meshObjectFromSource(source, keepOriginal ? newId('part') : source.id, name, baked.mesh, baked.center, true);
      if (keepOriginal) {
        if (scene.length >= MAX_OBJECTS) continue;
        scene = [...scene, next];
        addedIds.push(next.id);
      } else {
        scene = replaceAt(scene, index, next);
        updatedIds.push(next.id);
      }
      extraChanges.push(`Mirrored ${source.name}`);
      continue;
    }

    if (op.type === 'extrude') {
      if (scene.length >= MAX_OBJECTS) continue;
      const profile = sanitizeProfile(op.profile);
      if (!profile) continue;
      const id = newId('part');
      const base = blankObject(id, 'extrude', 'Extruded shape');
      const draft: LooseDraft = {
        name: op.name ?? base.name,
        shape: 'extrude',
        profile,
        depth: op.depth,
        bevel: op.bevel ?? 0,
        color: op.color ?? base.color,
        roughness: op.roughness ?? base.roughness,
        metalness: op.metalness ?? base.metalness,
        opacity: op.opacity ?? base.opacity,
        emissive: op.emissive ?? base.emissive,
        position: op.position ?? [0, 0, 0],
        rotation: op.rotation ?? [0, 0, 0],
        scale: op.scale ?? [1, 1, 1],
      };
      let next = shaped(draft, base);
      if (!op.position) {
        const box = objectBounds(next);
        const height = box.isEmpty() ? 1 : box.getSize(new THREE.Vector3()).y;
        next = { ...next, position: [0, round(height / 2, 2), 0] };
      }
      scene = [...scene, next];
      addedIds.push(next.id);
      extraChanges.push(`Extruded ${next.name}`);
      continue;
    }

    if (op.type === 'group') {
      if (!Array.isArray(op.ids)) continue;
      const ids = new Set(op.ids.filter((id): id is string => typeof id === 'string'));
      if (ids.size === 0) continue;
      const groupId = groupIdFor(op.name);
      let count = 0;
      scene = scene.map((item) => {
        if (!ids.has(item.id) || item.group === groupId) return item;
        count += 1;
        updatedIds.push(item.id);
        return { ...item, group: groupId };
      });
      if (count > 0) extraChanges.push(`Grouped ${plural(count)} as ${groupId}`);
      continue;
    }

    if (op.type === 'ungroup') {
      const ids = new Set(Array.isArray(op.ids) ? op.ids.filter((id): id is string => typeof id === 'string') : []);
      const group = cleanGroup(op.group);
      if (ids.size === 0 && !group) continue;
      let count = 0;
      scene = scene.map((item) => {
        const match = ids.size > 0 ? ids.has(item.id) : item.group === group;
        if (!match || !item.group) return item;
        if (group && item.group !== group) return item;
        count += 1;
        updatedIds.push(item.id);
        const next = { ...item };
        delete next.group;
        return next;
      });
      if (count > 0) extraChanges.push(`Ungrouped ${plural(count)}`);
      continue;
    }

    if (op.type === 'bevel') {
      if (typeof op.id !== 'string') continue;
      const index = scene.findIndex((item) => item.id === op.id);
      if (index === -1) continue;
      const current = scene[index] as SceneObject;
      const amount = round(numberIn(op.amount, 0, 0, 0.45), 2);
      if ((current.bevel ?? 0) === amount) continue;
      const next = shaped({ ...current, bevel: amount }, current);
      scene = replaceAt(scene, index, next);
      updatedIds.push(next.id);
      extraChanges.push(`Bevelled ${current.name}`);
      continue;
    }

    if (op.type === 'deform') {
      if (typeof op.id !== 'string') continue;
      const index = scene.findIndex((item) => item.id === op.id);
      if (index === -1) continue;
      const current = scene[index] as SceneObject;
      const merged: Deform = { ...(current.deform ?? {}) };
      if (op.twist !== undefined) merged.twist = op.twist;
      if (op.taper !== undefined) merged.taper = op.taper;
      if (op.bend !== undefined) merged.bend = op.bend;
      const next = shaped({ ...current, deform: merged }, current);
      if (JSON.stringify(next) === JSON.stringify(current)) continue;
      scene = replaceAt(scene, index, next);
      updatedIds.push(next.id);
      extraChanges.push(`Deformed ${current.name}`);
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
  changes.push(...extraChanges);

  const changedIds = Array.from(new Set([...addedIds, ...updatedIds, ...deletedIds]));
  return { scene, changedIds, addedIds, updatedIds, deletedIds, cleared, changes, queryResults };
}
