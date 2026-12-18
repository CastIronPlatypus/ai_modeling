import * as THREE from 'three';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { createGeometry } from '../scene/geometry';
import type { SceneObject } from '../scene/types';

const NOTHING_TO_EXPORT = 'There is nothing to export yet.';

function withExportGroup<T>(objects: SceneObject[], run: (group: THREE.Group) => T): T {
  const group = new THREE.Group();
  group.name = 'forma-model';
  const material = new THREE.MeshBasicMaterial();
  const geometries: THREE.BufferGeometry[] = [];
  try {
    for (const obj of objects) {
      const geometry = createGeometry(obj.shape);
      geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = obj.name || 'Part';
      mesh.position.set(obj.position[0], obj.position[1], obj.position[2]);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(obj.rotation[0]),
        THREE.MathUtils.degToRad(obj.rotation[1]),
        THREE.MathUtils.degToRad(obj.rotation[2]),
      );
      mesh.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
      group.add(mesh);
    }
    group.updateMatrixWorld(true);
    return run(group);
  } finally {
    for (const geometry of geometries) geometry.dispose();
    material.dispose();
  }
}

export function exportOBJ(objects: SceneObject[]): string {
  if (objects.length === 0) throw new Error(NOTHING_TO_EXPORT);
  return `# Forma AI 3D Studio\n${withExportGroup(objects, (group) => new OBJExporter().parse(group))}`;
}

export function exportSTL(objects: SceneObject[]): ArrayBuffer {
  if (objects.length === 0) throw new Error(NOTHING_TO_EXPORT);
  const parsed = withExportGroup(objects, (group) => new STLExporter().parse(group, { binary: true }));
  if (typeof parsed === 'string') return new TextEncoder().encode(parsed).buffer as ArrayBuffer;
  return parsed.buffer.slice(parsed.byteOffset, parsed.byteOffset + parsed.byteLength) as ArrayBuffer;
}

function usdName(name: string, index: number): string {
  const cleaned = name
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `Part_${index + 1}${cleaned ? `_${cleaned}` : ''}`;
}

function usdNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.abs(value) < 0.000001 ? 0 : value;
  return rounded.toFixed(5).replace(/\.?0+$/, '') || '0';
}

function usdParens(values: number[]): string {
  return `(${values.map(usdNumber).join(', ')})`;
}

export function exportUSDA(objects: SceneObject[]): string {
  if (objects.length === 0) throw new Error(NOTHING_TO_EXPORT);
  const lines: string[] = [
    '#usda 1.0',
    '(',
    '    defaultPrim = "World"',
    '    metersPerUnit = 1',
    '    upAxis = "Y"',
    ')',
    '',
    'def Xform "World"',
    '{',
  ];
  objects.forEach((obj, index) => {
    const geometry = createGeometry(obj.shape);
    try {
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const geometryIndex = geometry.getIndex();
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(obj.position[0], obj.position[1], obj.position[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(
          THREE.MathUtils.degToRad(obj.rotation[0]),
          THREE.MathUtils.degToRad(obj.rotation[1]),
          THREE.MathUtils.degToRad(obj.rotation[2]),
        )),
        new THREE.Vector3(obj.scale[0], obj.scale[1], obj.scale[2]),
      );
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
      const point = new THREE.Vector3();
      const normalVector = new THREE.Vector3();
      const points: string[] = [];
      const normals: string[] = [];
      for (let i = 0; i < position.count; i += 1) {
        point.fromBufferAttribute(position, i).applyMatrix4(matrix);
        points.push(usdParens([point.x, point.y, point.z]));
        if (normal) {
          normalVector.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
          normals.push(usdParens([normalVector.x, normalVector.y, normalVector.z]));
        }
      }
      const faceCounts: number[] = [];
      const faceIndices: number[] = [];
      if (geometryIndex) {
        for (let i = 0; i < geometryIndex.count; i += 3) {
          faceCounts.push(3);
          faceIndices.push(geometryIndex.getX(i), geometryIndex.getX(i + 1), geometryIndex.getX(i + 2));
        }
      } else {
        for (let i = 0; i < position.count; i += 3) {
          faceCounts.push(3);
          faceIndices.push(i, i + 1, i + 2);
        }
      }
      const color = new THREE.Color(obj.color);
      lines.push(
        `    def Mesh "${usdName(obj.name, index)}"`,
        '    {',
        '        uniform token subdivisionScheme = "none"',
        '        uniform token orientation = "rightHanded"',
        `        color3f[] primvars:displayColor = [${usdParens([color.r, color.g, color.b])}] (`,
        '            interpolation = "constant"',
        '        )',
        `        int[] faceVertexCounts = [${faceCounts.join(', ')}]`,
        `        int[] faceVertexIndices = [${faceIndices.join(', ')}]`,
        `        point3f[] points = [${points.join(', ')}]`,
      );
      if (normals.length > 0) {
        lines.push(
          `        normal3f[] normals = [${normals.join(', ')}] (`,
          '            interpolation = "vertex"',
          '        )',
        );
      }
      lines.push('    }');
    } finally {
      geometry.dispose();
    }
  });
  lines.push('}', '');
  return lines.join('\n');
}
