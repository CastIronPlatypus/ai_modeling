import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Deform, MeshData, SceneObject, ShapeKind, Vec2, Vec3 } from './types';
import { clamp } from './utils';

type GeometryInput = ShapeKind | SceneObject;

function profileShape(points: Vec2[]): THREE.Shape {
  const shape = new THREE.Shape();
  const first = points[0] ?? [0, 0];
  shape.moveTo(first[0], first[1]);
  for (let i = 1; i < points.length; i += 1) {
    const point = points[i] as Vec2;
    shape.lineTo(point[0], point[1]);
  }
  shape.closePath();
  return shape;
}

function centerGeometry(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (box && !box.isEmpty()) {
    const center = box.getCenter(new THREE.Vector3());
    geometry.translate(-center.x, -center.y, -center.z);
  }
  return geometry;
}

function meshGeometry(mesh: MeshData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = mesh.positions.length >= 9 ? mesh.positions : [0, 0, 0, 0, 0, 0, 0, 0, 0];
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function extrudeGeometry(profile: Vec2[], depth: number, bevel: number): THREE.BufferGeometry {
  const safeDepth = clamp(depth, 0.05, 5);
  const safeBevel = clamp(bevel, 0, Math.min(0.35, safeDepth * 0.45));
  const geometry = new THREE.ExtrudeGeometry(profileShape(profile), {
    depth: safeDepth,
    bevelEnabled: safeBevel > 0,
    bevelSize: safeBevel,
    bevelThickness: safeBevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geometry.translate(0, 0, -safeDepth / 2);
  centerGeometry(geometry);
  geometry.computeVertexNormals();
  return geometry;
}

function wedgeGeometry(bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(-0.5, 0.5);
  shape.closePath();
  const safeBevel = clamp(bevel, 0, 0.35);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: safeBevel > 0,
    bevelSize: safeBevel,
    bevelThickness: safeBevel,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -0.5);
  centerGeometry(geometry);
  geometry.computeVertexNormals();
  return geometry;
}

function applyDeform(geometry: THREE.BufferGeometry, deform: Deform | undefined): void {
  if (!deform) return;
  const twist = typeof deform.twist === 'number' && Number.isFinite(deform.twist) ? deform.twist : 0;
  const taper = typeof deform.taper === 'number' && Number.isFinite(deform.taper) ? clamp(deform.taper, 0.1, 4) : 1;
  const bend = typeof deform.bend === 'number' && Number.isFinite(deform.bend) ? deform.bend : 0;
  if (twist === 0 && taper === 1 && bend === 0) return;

  const position = geometry.getAttribute('position');
  if (!position || position.count === 0) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const height = maxY - minY;
  if (height < 1e-6) return;
  const centerY = (minY + maxY) / 2;
  const twistRad = THREE.MathUtils.degToRad(twist);
  const bendRad = THREE.MathUtils.degToRad(bend);

  for (let i = 0; i < position.count; i += 1) {
    let x = position.getX(i);
    let y = position.getY(i);
    let z = position.getZ(i);
    const t = (y - minY) / height;

    if (taper !== 1) {
      const factor = 1 + (taper - 1) * t;
      x *= factor;
      z *= factor;
    }
    if (twist !== 0) {
      const angle = twistRad * (t - 0.5);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const nx = x * cos - z * sin;
      const nz = x * sin + z * cos;
      x = nx;
      z = nz;
    }
    if (bend !== 0) {
      const angle = bendRad * (t - 0.5);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const localY = y - centerY;
      const nx = x * cos - localY * sin;
      const ny = centerY + x * sin + localY * cos;
      x = nx;
      y = ny;
    }
    position.setXYZ(i, x, y, z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
}

/** Builds local geometry for a primitive, extrusion, or baked mesh, then applies deform. */
export function createGeometry(input: GeometryInput): THREE.BufferGeometry {
  const shape: ShapeKind = typeof input === 'string' ? input : input.shape;
  const obj = typeof input === 'string' ? null : input;
  const bevel = obj ? clamp(obj.bevel ?? 0, 0, 0.45) : 0;
  let geometry: THREE.BufferGeometry;

  switch (shape) {
    case 'sphere':
      geometry = new THREE.SphereGeometry(0.5, 36, 24);
      break;
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
      break;
    case 'cone':
      geometry = new THREE.ConeGeometry(0.5, 1, 40);
      break;
    case 'torus':
      geometry = new THREE.TorusGeometry(0.44, 0.06, 20, 64);
      break;
    case 'capsule':
      geometry = new THREE.CapsuleGeometry(0.35, 0.3, 10, 24);
      break;
    case 'wedge':
      geometry = wedgeGeometry(bevel);
      break;
    case 'extrude':
      geometry = extrudeGeometry(obj?.profile ?? [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], obj?.depth ?? 0.5, bevel);
      break;
    case 'mesh':
      geometry = obj?.mesh ? meshGeometry(obj.mesh) : new THREE.BoxGeometry(1, 1, 1);
      break;
    case 'box':
    default:
      geometry = bevel > 0 ? new RoundedBoxGeometry(1, 1, 1, 4, Math.min(bevel, 0.45)) : new THREE.BoxGeometry(1, 1, 1);
      break;
  }

  if (obj?.deform) applyDeform(geometry, obj.deform);
  return geometry;
}

export function objectMatrix(obj: Pick<SceneObject, 'position' | 'rotation' | 'scale'>): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(obj.position[0], obj.position[1], obj.position[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(
      THREE.MathUtils.degToRad(obj.rotation[0]),
      THREE.MathUtils.degToRad(obj.rotation[1]),
      THREE.MathUtils.degToRad(obj.rotation[2]),
    )),
    new THREE.Vector3(obj.scale[0], obj.scale[1], obj.scale[2]),
  );
}

/** Returns a copy of the object's geometry in world space. Caller disposes it. */
export function worldGeometry(obj: SceneObject): THREE.BufferGeometry {
  const geometry = createGeometry(obj);
  geometry.applyMatrix4(objectMatrix(obj));
  return geometry;
}

export function objectBounds(obj: SceneObject): THREE.Box3 {
  const geometry = worldGeometry(obj);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox?.clone() ?? new THREE.Box3();
  geometry.dispose();
  return box;
}

/** Converts world geometry to a centered local mesh and its world pivot. */
export function bakeMesh(geometry: THREE.BufferGeometry): { mesh: MeshData; center: Vec3 } {
  const flat = geometry.getIndex() ? geometry.toNonIndexed() : geometry.clone();
  flat.computeBoundingBox();
  const box = flat.boundingBox;
  const center = box && !box.isEmpty() ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3();
  const position = flat.getAttribute('position');
  const positions: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    positions.push(
      Math.round((position.getX(i) - center.x) * 10000) / 10000,
      Math.round((position.getY(i) - center.y) * 10000) / 10000,
      Math.round((position.getZ(i) - center.z) * 10000) / 10000,
    );
  }
  flat.dispose();
  return {
    mesh: { positions },
    center: [Math.round(center.x * 10000) / 10000, Math.round(center.y * 10000) / 10000, Math.round(center.z * 10000) / 10000],
  };
}

/** Returns non-indexed world-space triangle positions. Caller disposes the geometry. */
export function worldTrianglePositions(obj: SceneObject): number[] {
  const geometry = worldGeometry(obj);
  const flat = geometry.getIndex() ? geometry.toNonIndexed() : geometry;
  const position = flat.getAttribute('position');
  const positions: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    positions.push(position.getX(i), position.getY(i), position.getZ(i));
  }
  if (flat !== geometry) flat.dispose();
  geometry.dispose();
  return positions;
}
