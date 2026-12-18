import * as THREE from 'three';
import type { ShapeKind } from './types';

export function createGeometry(shape: ShapeKind): THREE.BufferGeometry {
  switch (shape) {
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 36, 24);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, 40);
    case 'torus':
      return new THREE.TorusGeometry(0.44, 0.06, 20, 64);
    case 'capsule':
      return new THREE.CapsuleGeometry(0.35, 0.3, 10, 24);
    case 'wedge': {
      const shape2d = new THREE.Shape();
      shape2d.moveTo(-0.5, -0.5);
      shape2d.lineTo(0.5, -0.5);
      shape2d.lineTo(-0.5, 0.5);
      shape2d.closePath();
      const geo = new THREE.ExtrudeGeometry(shape2d, { depth: 1, bevelEnabled: false, curveSegments: 1 });
      geo.translate(0, 0, -0.5);
      geo.computeVertexNormals();
      return geo;
    }
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}
