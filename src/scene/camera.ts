import type { CameraAnimation, CameraKeyframe, CameraSettings, Vec3 } from './types';
import { clamp, round } from './utils';

export const DEFAULT_CAMERA: CameraSettings = {
  position: [6, 4, 8],
  target: [0, 1, 0],
  fov: 36,
};

export const DEFAULT_ANIMATION: CameraAnimation = {
  fps: 24,
  duration: 120,
  keyframes: [],
};

function vec3In(value: unknown, fallback: Vec3, min = -60, max = 60): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) return [...fallback];
  return value.map((entry, index) => {
    const n = typeof entry === 'number' && Number.isFinite(entry) ? entry : NaN;
    return Number.isFinite(n) ? round(clamp(n, min, max), 2) : (fallback[index] as number);
  }) as Vec3;
}

function fovIn(value: unknown, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : NaN;
  return Number.isFinite(n) ? round(clamp(n, 10, 100), 1) : fallback;
}

export function sanitizeCamera(raw: unknown, fallback: CameraSettings = DEFAULT_CAMERA): CameraSettings {
  if (!raw || typeof raw !== 'object') return { ...fallback, position: [...fallback.position], target: [...fallback.target] };
  const source = raw as Record<string, unknown>;
  return {
    position: vec3In(source.position, fallback.position),
    target: vec3In(source.target, fallback.target),
    fov: fovIn(source.fov, fallback.fov),
  };
}

export function sanitizeKeyframe(raw: unknown, fallback: CameraSettings = DEFAULT_CAMERA): CameraKeyframe | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const frame = typeof source.frame === 'number' && Number.isFinite(source.frame) ? Math.round(clamp(source.frame, 0, 3600)) : 0;
  const camera = sanitizeCamera(source, fallback);
  const easing = source.easing === 'linear' ? 'linear' : 'smooth';
  return { frame, ...camera, easing };
}

export function sanitizeAnimation(raw: unknown, fallbackCamera: CameraSettings = DEFAULT_CAMERA): CameraAnimation {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ANIMATION, keyframes: [] };
  const source = raw as Record<string, unknown>;
  const fps = typeof source.fps === 'number' && Number.isFinite(source.fps) ? Math.round(clamp(source.fps, 1, 60)) : DEFAULT_ANIMATION.fps;
  const duration = typeof source.duration === 'number' && Number.isFinite(source.duration) ? Math.round(clamp(source.duration, 1, 3600)) : DEFAULT_ANIMATION.duration;
  const keyframes: CameraKeyframe[] = [];
  if (Array.isArray(source.keyframes)) {
    for (const item of source.keyframes.slice(0, 200)) {
      const keyframe = sanitizeKeyframe(item, fallbackCamera);
      if (!keyframe) continue;
      keyframe.frame = Math.round(clamp(keyframe.frame, 0, duration));
      const existing = keyframes.findIndex((k) => k.frame === keyframe.frame);
      if (existing >= 0) keyframes[existing] = keyframe;
      else keyframes.push(keyframe);
    }
  }
  keyframes.sort((a, b) => a.frame - b.frame);
  return { fps, duration, keyframes };
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return [round(mix(a[0], b[0], t), 3), round(mix(a[1], b[1], t), 3), round(mix(a[2], b[2], t), 3)];
}

/** Returns the camera pose at a frame, interpolating between keyframes. */
export function cameraAtFrame(animation: CameraAnimation, frame: number, fallback: CameraSettings = DEFAULT_CAMERA): CameraSettings {
  const keys = animation.keyframes;
  if (keys.length === 0) return sanitizeCamera(fallback, fallback);
  const f = clamp(frame, 0, animation.duration);
  const first = keys[0] as CameraKeyframe;
  if (f <= first.frame) return { position: [...first.position], target: [...first.target], fov: first.fov };
  const last = keys[keys.length - 1] as CameraKeyframe;
  if (f >= last.frame) return { position: [...last.position], target: [...last.target], fov: last.fov };
  let left = first;
  let right = last;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const a = keys[i] as CameraKeyframe;
    const b = keys[i + 1] as CameraKeyframe;
    if (f >= a.frame && f <= b.frame) {
      left = a;
      right = b;
      break;
    }
  }
  const span = Math.max(1, right.frame - left.frame);
  const rawT = (f - left.frame) / span;
  const t = right.easing === 'linear' ? rawT : smoothstep(rawT);
  return {
    position: mixVec(left.position, right.position, t),
    target: mixVec(left.target, right.target, t),
    fov: round(mix(left.fov, right.fov, t), 1),
  };
}

export function applyCameraPatch(camera: CameraSettings, patch: { position?: Vec3; target?: Vec3; fov?: number }): CameraSettings {
  return sanitizeCamera({
    position: patch.position ?? camera.position,
    target: patch.target ?? camera.target,
    fov: patch.fov ?? camera.fov,
  }, camera);
}

export function upsertKeyframe(
  animation: CameraAnimation,
  keyframe: { frame: number; position?: Vec3; target?: Vec3; fov?: number; easing?: 'linear' | 'smooth' },
  fallbackCamera: CameraSettings,
): CameraAnimation {
  const frame = Math.round(clamp(keyframe.frame, 0, animation.duration));
  const existing = animation.keyframes.find((k) => k.frame === frame);
  const base = existing ?? cameraAtFrame(animation, frame, fallbackCamera);
  const next: CameraKeyframe = {
    frame,
    position: keyframe.position ? vec3In(keyframe.position, base.position) : [...base.position],
    target: keyframe.target ? vec3In(keyframe.target, base.target) : [...base.target],
    fov: keyframe.fov !== undefined ? fovIn(keyframe.fov, base.fov) : base.fov,
    easing: keyframe.easing ?? existing?.easing ?? 'smooth',
  };
  const keyframes = animation.keyframes.filter((k) => k.frame !== frame);
  keyframes.push(next);
  keyframes.sort((a, b) => a.frame - b.frame);
  return { ...animation, keyframes };
}

export function applyAnimationPatch(
  animation: CameraAnimation,
  patch: { fps?: number; duration?: number; clear?: boolean },
): CameraAnimation {
  if (patch.clear) return { ...animation, keyframes: [] };
  const fps = patch.fps !== undefined && Number.isFinite(patch.fps) ? Math.round(clamp(patch.fps, 1, 60)) : animation.fps;
  const duration = patch.duration !== undefined && Number.isFinite(patch.duration) ? Math.round(clamp(patch.duration, 1, 3600)) : animation.duration;
  return {
    fps,
    duration,
    keyframes: animation.keyframes
      .map((k) => ({ ...k, frame: Math.round(clamp(k.frame, 0, duration)) }))
      .sort((a, b) => a.frame - b.frame),
  };
}
