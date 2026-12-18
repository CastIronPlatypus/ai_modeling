import { deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { cameraAtFrame } from '../src/scene/camera';
import { createGeometry, objectMatrix } from '../src/scene/geometry';
import type { CameraAnimation, CameraSettings, SceneObject } from '../src/scene/types';
import { clamp } from '../src/scene/utils';

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i] as number;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]));
}

function hexRgb(hex: string): [number, number, number] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#cccccc';
  return [parseInt(clean.slice(1, 3), 16), parseInt(clean.slice(3, 5), 16), parseInt(clean.slice(5, 7), 16)];
}

/** Renders a scene with a small software rasterizer and returns PNG bytes. */
export function renderScenePng(
  objects: SceneObject[],
  cameraSettings: CameraSettings,
  widthRaw = 800,
  heightRaw = 600,
): Uint8Array {
  const width = Math.round(clamp(widthRaw, 64, 1600));
  const height = Math.round(clamp(heightRaw, 64, 1200));
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const t = y / Math.max(1, height - 1);
    const r = Math.round(251 - 37 * t);
    const g = Math.round(250 - 40 * t);
    const b = Math.round(246 - 48 * t);
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  const zBuffer = new Float32Array(width * height);
  zBuffer.fill(Infinity);

  const camera = new THREE.PerspectiveCamera(cameraSettings.fov, width / height, 0.05, 500);
  camera.position.set(cameraSettings.position[0], cameraSettings.position[1], cameraSettings.position[2]);
  camera.lookAt(cameraSettings.target[0], cameraSettings.target[1], cameraSettings.target[2]);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const viewProjection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const light = new THREE.Vector3(0.45, 0.82, 0.55).normalize();
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const edgeA = new THREE.Vector3();
  const edgeB = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const clip = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];

  for (const obj of objects) {
    const geometry = createGeometry(obj);
    geometry.applyMatrix4(objectMatrix(obj));
    const position = geometry.getAttribute('position');
    const [baseR, baseG, baseB] = hexRgb(obj.color);
    const opacity = clamp(obj.opacity, 0.05, 1);
    const transparent = opacity < 0.999;
    const emissive = clamp(obj.emissive, 0, 1);

    for (let i = 0; i + 2 < position.count; i += 3) {
      v0.fromBufferAttribute(position, i);
      v1.fromBufferAttribute(position, i + 1);
      v2.fromBufferAttribute(position, i + 2);
      edgeA.subVectors(v1, v0);
      edgeB.subVectors(v2, v0);
      normal.crossVectors(edgeA, edgeB);
      if (normal.lengthSq() < 1e-12) continue;
      normal.normalize();
      const shade = 0.42 + 0.58 * Math.abs(normal.dot(light));
      const r = clamp(baseR * shade + baseR * emissive * 0.8, 0, 255);
      const g = clamp(baseG * shade + baseG * emissive * 0.8, 0, 255);
      const b = clamp(baseB * shade + baseB * emissive * 0.8, 0, 255);

      clip[0]?.set(v0.x, v0.y, v0.z, 1).applyMatrix4(viewProjection);
      clip[1]?.set(v1.x, v1.y, v1.z, 1).applyMatrix4(viewProjection);
      clip[2]?.set(v2.x, v2.y, v2.z, 1).applyMatrix4(viewProjection);
      const c0 = clip[0] as THREE.Vector4;
      const c1 = clip[1] as THREE.Vector4;
      const c2 = clip[2] as THREE.Vector4;
      if (c0.w <= 0.001 || c1.w <= 0.001 || c2.w <= 0.001) continue;

      const x0 = (c0.x / c0.w * 0.5 + 0.5) * width;
      const y0 = (1 - (c0.y / c0.w * 0.5 + 0.5)) * height;
      const z0 = c0.z / c0.w * 0.5 + 0.5;
      const x1 = (c1.x / c1.w * 0.5 + 0.5) * width;
      const y1 = (1 - (c1.y / c1.w * 0.5 + 0.5)) * height;
      const z1 = c1.z / c1.w * 0.5 + 0.5;
      const x2 = (c2.x / c2.w * 0.5 + 0.5) * width;
      const y2 = (1 - (c2.y / c2.w * 0.5 + 0.5)) * height;
      const z2 = c2.z / c2.w * 0.5 + 0.5;

      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (minX > maxX || minY > maxY) continue;
      const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(denom) < 1e-6) continue;

      for (let py = minY; py <= maxY; py += 1) {
        const sy = py + 0.5;
        for (let px = minX; px <= maxX; px += 1) {
          const sx = px + 0.5;
          const aw = ((y1 - y2) * (sx - x2) + (x2 - x1) * (sy - y2)) / denom;
          const bw = ((y2 - y0) * (sx - x2) + (x0 - x2) * (sy - y2)) / denom;
          const cw = 1 - aw - bw;
          if (aw < 0 || bw < 0 || cw < 0) continue;
          const depth = aw * z0 + bw * z1 + cw * z2;
          const pixel = py * width + px;
          if (depth >= (zBuffer[pixel] as number)) continue;
          const idx = pixel * 4;
          if (transparent) {
            rgba[idx] = Math.round((rgba[idx] as number) * (1 - opacity) + r * opacity);
            rgba[idx + 1] = Math.round((rgba[idx + 1] as number) * (1 - opacity) + g * opacity);
            rgba[idx + 2] = Math.round((rgba[idx + 2] as number) * (1 - opacity) + b * opacity);
          } else {
            zBuffer[pixel] = depth;
            rgba[idx] = Math.round(r);
            rgba[idx + 1] = Math.round(g);
            rgba[idx + 2] = Math.round(b);
          }
        }
      }
    }
    geometry.dispose();
  }

  return encodePng(width, height, rgba);
}

export function renderModelPng(
  model: { scene: SceneObject[]; camera: CameraSettings; animation: CameraAnimation },
  frame = 0,
  width = 800,
  height = 600,
): Uint8Array {
  const camera = cameraAtFrame(model.animation, frame, model.camera);
  return renderScenePng(model.scene, camera, width, height);
}
