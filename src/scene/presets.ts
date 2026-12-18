import type { SceneObject, ShapeKind, Vec3 } from './types';
import { darken, lighten, newId } from './utils';

type PartExtra = {
  rotation?: Vec3;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  emissive?: number;
};

function P(
  name: string,
  shape: ShapeKind,
  position: Vec3,
  scale: Vec3,
  color: string,
  extra: PartExtra = {},
): SceneObject {
  return {
    id: newId('part'),
    name,
    shape,
    position,
    rotation: extra.rotation ?? [0, 0, 0],
    scale,
    color,
    roughness: extra.roughness ?? 0.55,
    metalness: extra.metalness ?? 0.05,
    opacity: extra.opacity ?? 1,
    emissive: extra.emissive ?? 0,
  };
}

export function buildRocket(color?: string): SceneObject[] {
  const accent = color ?? '#F26B45';
  return [
    P('Rocket launch pad', 'cylinder', [0, 0.12, 0], [4.2, 0.24, 4.2], '#272722', { roughness: 0.88, metalness: 0.12 }),
    P('Rocket pad deck', 'cylinder', [0, 0.27, 0], [3.45, 0.07, 3.45], '#3A3A33', { roughness: 0.82, metalness: 0.08 }),
    P('Rocket pad ring', 'torus', [0, 0.315, 0], [3.1, 3.1, 0.6], '#E8E1D2', {
      rotation: [90, 0, 0],
      roughness: 0.4,
      metalness: 0.25,
    }),
    P('Rocket body', 'cylinder', [0, 2.08, 0], [1.24, 2.6, 1.24], '#F3EEE2', { roughness: 0.34, metalness: 0.22 }),
    P('Rocket nose cone', 'cone', [0, 3.9, 0], [1.24, 1.05, 1.24], accent, { roughness: 0.32, metalness: 0.2 }),
    P('Rocket body stripe', 'torus', [0, 1.48, 0], [1.32, 1.32, 0.42], accent, {
      rotation: [90, 0, 0],
      roughness: 0.35,
      metalness: 0.25,
    }),
    P('Rocket lower band', 'torus', [0, 0.95, 0], [1.3, 1.3, 0.36], '#D8D0BF', {
      rotation: [90, 0, 0],
      roughness: 0.35,
      metalness: 0.35,
    }),
    P('Rocket window frame', 'torus', [0, 2.62, 0.635], [0.72, 0.72, 0.5], '#22221E', {
      roughness: 0.3,
      metalness: 0.55,
    }),
    P('Rocket window glass', 'cylinder', [0, 2.62, 0.62], [0.5, 0.08, 0.5], '#82C8F0', {
      rotation: [90, 0, 0],
      roughness: 0.1,
      metalness: 0.55,
    }),
    P('Rocket fin left', 'wedge', [-0.84, 0.99, 0], [0.95, 1.3, 0.18], accent, {
      rotation: [0, 180, 0],
      roughness: 0.35,
      metalness: 0.2,
    }),
    P('Rocket fin right', 'wedge', [0.84, 0.99, 0], [0.95, 1.3, 0.18], accent, { roughness: 0.35, metalness: 0.2 }),
    P('Rocket fin back', 'wedge', [0, 0.99, -0.84], [0.95, 1.3, 0.18], accent, {
      rotation: [0, 90, 0],
      roughness: 0.35,
      metalness: 0.2,
    }),
    P('Rocket engine bell', 'cone', [0, 0.63, 0], [0.88, 0.56, 0.88], '#1E1E1B', { roughness: 0.35, metalness: 0.65 }),
    P('Rocket antenna', 'cylinder', [0, 4.55, 0], [0.035, 0.36, 0.035], '#2A2A25', { roughness: 0.35, metalness: 0.65 }),
    P('Rocket antenna tip', 'sphere', [0, 4.75, 0], [0.14, 0.14, 0.14], accent, {
      roughness: 0.25,
      metalness: 0.2,
      emissive: 0.15,
    }),
  ];
}

function cabinWindow(side: 'left' | 'right', x: number): SceneObject[] {
  return [
    P(`Cabin window frame ${side}`, 'box', [x, 2.02, 1.36], [0.88, 0.8, 0.1], '#5B4632', { roughness: 0.7 }),
    P(`Cabin window glass ${side}`, 'box', [x, 2.02, 1.405], [0.7, 0.62, 0.06], '#FFD27A', {
      roughness: 0.25,
      metalness: 0.05,
      emissive: 0.55,
    }),
    P(`Cabin window bar vertical ${side}`, 'box', [x, 2.02, 1.46], [0.055, 0.66, 0.045], '#F2E7D2', { roughness: 0.6 }),
    P(`Cabin window bar horizontal ${side}`, 'box', [x, 2.02, 1.46], [0.74, 0.055, 0.045], '#F2E7D2', { roughness: 0.6 }),
  ];
}

function pineTree(index: number, x: number, z: number, size: number): SceneObject[] {
  return [
    P(`Cabin pine trunk ${index}`, 'cylinder', [x, 0.75 * size, z], [0.42 * size, 1.25 * size, 0.42 * size], '#6B4A35', {
      roughness: 0.9,
    }),
    P(`Cabin pine lower ${index}`, 'cone', [x, 1.85 * size, z], [1.75 * size, 1.55 * size, 1.75 * size], '#2F6B4E', {
      roughness: 0.86,
    }),
    P(`Cabin pine middle ${index}`, 'cone', [x, 2.75 * size, z], [1.4 * size, 1.35 * size, 1.4 * size], '#3A7E57', {
      roughness: 0.86,
    }),
    P(`Cabin pine top ${index}`, 'cone', [x, 3.55 * size, z], [1.0 * size, 1.2 * size, 1.0 * size], '#488F62', {
      roughness: 0.86,
    }),
  ];
}

export function buildCabin(color?: string): SceneObject[] {
  const roof = color ?? '#3C4A44';
  const door = color ? darken(color, 0.25) : '#6A4129';
  const parts: SceneObject[] = [
    P('Cabin island', 'cylinder', [0, 0.02, 0], [8.4, 0.28, 8.4], '#4E6B48', { roughness: 0.95, metalness: 0.02 }),
    P('Cabin foundation', 'box', [0, 0.38, 0], [4.0, 0.5, 3.1], '#77736A', { roughness: 0.9 }),
    P('Cabin wall', 'box', [0, 1.83, 0], [3.4, 2.4, 2.7], '#DCCBAD', { roughness: 0.82 }),
    P('Cabin roof right', 'box', [1.12, 3.68, 0], [2.75, 0.2, 3.6], roof, {
      rotation: [0, 0, -31],
      roughness: 0.75,
    }),
    P('Cabin roof left', 'box', [-1.12, 3.68, 0], [2.75, 0.2, 3.6], roof, {
      rotation: [0, 0, 31],
      roughness: 0.75,
    }),
    P('Cabin roof ridge', 'box', [0, 4.4, 0], [0.24, 0.16, 3.65], darken(roof, 0.35), { roughness: 0.7 }),
    P('Cabin chimney', 'box', [1.02, 3.95, -0.55], [0.58, 1.65, 0.58], '#8A7767', { roughness: 0.9 }),
    P('Cabin chimney cap', 'box', [1.02, 4.8, -0.55], [0.72, 0.14, 0.72], '#4A413A', { roughness: 0.85 }),
    P('Cabin smoke 1', 'sphere', [1.04, 5.15, -0.55], [0.38, 0.38, 0.38], '#DAD5CA', {
      roughness: 1,
      opacity: 0.55,
    }),
    P('Cabin smoke 2', 'sphere', [0.88, 5.55, -0.62], [0.48, 0.48, 0.48], '#DAD5CA', {
      roughness: 1,
      opacity: 0.48,
    }),
    P('Cabin smoke 3', 'sphere', [1.12, 6.02, -0.58], [0.58, 0.58, 0.58], '#DAD5CA', {
      roughness: 1,
      opacity: 0.4,
    }),
    P('Cabin door frame', 'box', [0, 1.46, 1.36], [0.98, 1.82, 0.1], '#8A6B4A', { roughness: 0.75 }),
    P('Cabin door', 'box', [0, 1.42, 1.43], [0.76, 1.62, 0.08], door, { roughness: 0.7 }),
    P('Cabin door knob', 'sphere', [0.25, 1.38, 1.49], [0.08, 0.08, 0.08], '#F2C879', { roughness: 0.25, metalness: 0.85 }),
    ...cabinWindow('left', -1.02),
    ...cabinWindow('right', 1.02),
    P('Cabin porch step', 'box', [0, 0.31, 2.08], [2.4, 0.36, 1.2], '#7C5A3C', { roughness: 0.82 }),
    P('Cabin path stone 1', 'cylinder', [0.15, 0.19, 3.03], [0.85, 0.06, 0.6], '#A29C8E', {
      rotation: [0, 12, 0],
      roughness: 0.92,
    }),
    P('Cabin path stone 2', 'cylinder', [-0.35, 0.185, 3.45], [0.72, 0.06, 0.52], '#A29C8E', {
      rotation: [0, -18, 0],
      roughness: 0.92,
    }),
    P('Cabin path stone 3', 'cylinder', [0.12, 0.18, 3.84], [0.6, 0.06, 0.45], '#A29C8E', {
      rotation: [0, 8, 0],
      roughness: 0.92,
    }),
    ...pineTree(1, -3.15, -1.5, 1.0),
    ...pineTree(2, 3.15, -1.9, 0.86),
    P('Cabin bush 1', 'sphere', [-1.98, 0.46, 1.55], [0.85, 0.65, 0.85], '#4F8156', { roughness: 0.9 }),
    P('Cabin bush 2', 'sphere', [1.98, 0.42, 1.68], [0.75, 0.55, 0.75], '#3F7250', { roughness: 0.9 }),
    P('Cabin bush 3', 'sphere', [-2.3, 0.38, 0.95], [0.6, 0.45, 0.6], '#5A8E5F', { roughness: 0.9 }),
  ];
  return parts;
}

export function buildRobot(color?: string): SceneObject[] {
  const accent = color ?? '#4EA5D9';
  const accentDark = darken(accent, 0.35);
  return [
    P('Robot display pad', 'cylinder', [0, 0.08, 0], [3.2, 0.16, 3.2], '#22231F', { roughness: 0.85, metalness: 0.15 }),
    P('Robot pad ring', 'torus', [0, 0.17, 0], [2.85, 2.85, 0.45], '#E9E2D2', {
      rotation: [90, 0, 0],
      roughness: 0.4,
      metalness: 0.2,
    }),
    P('Robot foot left', 'box', [-0.42, 0.32, 0.12], [0.58, 0.3, 0.86], '#27364D', { roughness: 0.45, metalness: 0.25 }),
    P('Robot foot right', 'box', [0.42, 0.32, 0.12], [0.58, 0.3, 0.86], '#27364D', { roughness: 0.45, metalness: 0.25 }),
    P('Robot leg left', 'cylinder', [-0.42, 0.9, 0], [0.34, 0.88, 0.34], '#B8BDC4', { roughness: 0.32, metalness: 0.7 }),
    P('Robot leg right', 'cylinder', [0.42, 0.9, 0], [0.34, 0.88, 0.34], '#B8BDC4', { roughness: 0.32, metalness: 0.7 }),
    P('Robot pelvis', 'box', [0, 1.42, 0], [1.15, 0.36, 0.74], '#27364D', { roughness: 0.45, metalness: 0.25 }),
    P('Robot torso', 'box', [0, 2.14, 0], [1.42, 1.2, 0.88], accent, { roughness: 0.42, metalness: 0.25 }),
    P('Robot apron', 'box', [0, 1.95, 0.465], [0.86, 0.92, 0.07], '#F0E8D8', { roughness: 0.85 }),
    P('Robot apron pocket', 'box', [0, 1.74, 0.51], [0.42, 0.26, 0.045], '#D8C9AF', { roughness: 0.85 }),
    P('Robot neck', 'cylinder', [0, 2.8, 0], [0.34, 0.2, 0.34], '#9CA3AD', { roughness: 0.3, metalness: 0.7 }),
    P('Robot head', 'box', [0, 3.32, 0], [1.3, 0.92, 1.0], '#EDE7DA', { roughness: 0.4, metalness: 0.15 }),
    P('Robot face screen', 'box', [0, 3.34, 0.52], [0.94, 0.58, 0.07], '#162127', { roughness: 0.2, metalness: 0.3 }),
    P('Robot eye left', 'sphere', [-0.23, 3.4, 0.565], [0.13, 0.16, 0.07], '#7BE3FF', {
      roughness: 0.15,
      metalness: 0.1,
      emissive: 0.9,
    }),
    P('Robot eye right', 'sphere', [0.23, 3.4, 0.565], [0.13, 0.16, 0.07], '#7BE3FF', {
      roughness: 0.15,
      metalness: 0.1,
      emissive: 0.9,
    }),
    P('Robot mouth', 'box', [0, 3.2, 0.56], [0.25, 0.05, 0.04], '#7BE3FF', { roughness: 0.2, metalness: 0.1, emissive: 0.8 }),
    P('Robot ear left', 'cylinder', [-0.7, 3.32, 0], [0.3, 0.16, 0.3], accentDark, {
      rotation: [0, 0, 90],
      roughness: 0.4,
      metalness: 0.35,
    }),
    P('Robot ear right', 'cylinder', [0.7, 3.32, 0], [0.3, 0.16, 0.3], accentDark, {
      rotation: [0, 0, 90],
      roughness: 0.4,
      metalness: 0.35,
    }),
    P('Robot antenna', 'cylinder', [0, 3.95, 0], [0.06, 0.36, 0.06], '#9CA3AD', { roughness: 0.3, metalness: 0.7 }),
    P('Robot antenna ball', 'sphere', [0, 4.18, 0], [0.24, 0.24, 0.24], '#F26B45', {
      roughness: 0.3,
      metalness: 0.2,
      emissive: 0.2,
    }),
    P('Robot shoulder left', 'sphere', [-0.86, 2.52, 0], [0.4, 0.4, 0.4], accent, { roughness: 0.42, metalness: 0.25 }),
    P('Robot shoulder right', 'sphere', [0.86, 2.52, 0], [0.4, 0.4, 0.4], accent, { roughness: 0.42, metalness: 0.25 }),
    P('Robot upper arm left', 'cylinder', [-1.02, 2.13, 0], [0.28, 0.86, 0.28], '#D5D0C4', {
      rotation: [0, 0, -10],
      roughness: 0.4,
      metalness: 0.45,
    }),
    P('Robot upper arm right', 'cylinder', [1.02, 2.13, 0], [0.28, 0.86, 0.28], '#D5D0C4', {
      rotation: [0, 0, 10],
      roughness: 0.4,
      metalness: 0.45,
    }),
    P('Robot hand left', 'sphere', [-1.1, 1.67, 0], [0.36, 0.36, 0.36], '#27364D', { roughness: 0.4, metalness: 0.25 }),
    P('Robot hand right', 'sphere', [1.1, 1.67, 0], [0.36, 0.36, 0.36], '#27364D', { roughness: 0.4, metalness: 0.25 }),
    P('Robot coffee cup', 'cylinder', [1.1, 1.72, 0.24], [0.34, 0.36, 0.34], '#F26B45', { roughness: 0.35, metalness: 0.15 }),
    P('Robot coffee', 'cylinder', [1.1, 1.905, 0.24], [0.28, 0.025, 0.28], '#4B2E1D', { roughness: 0.3 }),
    P('Robot cup handle', 'torus', [1.265, 1.74, 0.24], [0.38, 0.38, 0.6], '#F26B45', { roughness: 0.35, metalness: 0.15 }),
    P('Robot steam 1', 'sphere', [1.06, 2.04, 0.24], [0.12, 0.16, 0.12], '#ECE8DE', {
      roughness: 1,
      opacity: 0.5,
    }),
    P('Robot steam 2', 'sphere', [1.15, 2.19, 0.22], [0.16, 0.2, 0.16], '#ECE8DE', {
      roughness: 1,
      opacity: 0.4,
    }),
  ];
}

export function buildCar(color?: string): SceneObject[] {
  const accent = color ?? '#E5483B';
  const parts: SceneObject[] = [
    P('Car display base', 'cylinder', [0, 0.08, 0], [6.0, 0.16, 3.9], '#22221E', { roughness: 0.9, metalness: 0.15 }),
    P('Car base ring', 'torus', [0, 0.165, 0], [5.55, 3.6, 0.45], '#E8E1D2', {
      rotation: [90, 0, 0],
      roughness: 0.5,
      metalness: 0.2,
    }),
    P('Car chassis', 'box', [0, 0.88, 0], [3.5, 0.44, 1.36], accent, { roughness: 0.28, metalness: 0.35 }),
    P('Car nose', 'wedge', [1.95, 0.84, 0], [1.1, 0.56, 1.26], accent, { roughness: 0.28, metalness: 0.35 }),
    P('Car cabin', 'box', [-0.25, 1.3, 0], [1.5, 0.5, 1.08], '#1D2D40', { roughness: 0.12, metalness: 0.35 }),
    P('Car cabin roof', 'box', [-0.22, 1.58, 0], [1.2, 0.08, 0.96], accent, { roughness: 0.28, metalness: 0.35 }),
    P('Car racing stripe left', 'box', [0, 1.115, -0.25], [2.85, 0.03, 0.2], '#F4EEE1', { roughness: 0.4 }),
    P('Car racing stripe right', 'box', [0, 1.115, 0.25], [2.85, 0.03, 0.2], '#F4EEE1', { roughness: 0.4 }),
    P('Car spoiler post left', 'box', [-1.68, 1.12, -0.45], [0.12, 0.48, 0.12], '#262622', { roughness: 0.4, metalness: 0.4 }),
    P('Car spoiler post right', 'box', [-1.68, 1.12, 0.45], [0.12, 0.48, 0.12], '#262622', { roughness: 0.4, metalness: 0.4 }),
    P('Car spoiler wing', 'box', [-1.78, 1.4, 0], [0.52, 0.1, 1.62], accent, { roughness: 0.28, metalness: 0.35 }),
    P('Car splitter', 'box', [2.0, 0.5, 0], [0.95, 0.1, 1.52], '#262622', { roughness: 0.5, metalness: 0.3 }),
    P('Car headlight left', 'sphere', [2.27, 0.76, -0.4], [0.24, 0.18, 0.24], '#FFF1BE', {
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0.85,
    }),
    P('Car headlight right', 'sphere', [2.27, 0.76, 0.4], [0.24, 0.18, 0.24], '#FFF1BE', {
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0.85,
    }),
    P('Car taillight left', 'box', [-1.76, 1.0, -0.46], [0.06, 0.16, 0.3], '#FF4B3A', {
      roughness: 0.25,
      emissive: 0.65,
    }),
    P('Car taillight right', 'box', [-1.76, 1.0, 0.46], [0.06, 0.16, 0.3], '#FF4B3A', {
      roughness: 0.25,
      emissive: 0.65,
    }),
  ];

  const wheelSpots: Array<{ label: string; x: number; side: 1 | -1 }> = [
    { label: 'front left', x: 1.25, side: -1 },
    { label: 'front right', x: 1.25, side: 1 },
    { label: 'rear left', x: -1.25, side: -1 },
    { label: 'rear right', x: -1.25, side: 1 },
  ];

  for (const spot of wheelSpots) {
    const z = 0.72 * spot.side;
    parts.push(
      P(`Car tire ${spot.label}`, 'cylinder', [spot.x, 0.66, z], [1.0, 0.4, 1.0], '#1B1B19', {
        rotation: [90, 0, 0],
        roughness: 0.85,
        metalness: 0.04,
      }),
      P(`Car hub ${spot.label}`, 'cylinder', [spot.x, 0.66, z + 0.215 * spot.side], [0.52, 0.07, 0.52], '#C9CCD0', {
        rotation: [90, 0, 0],
        roughness: 0.25,
        metalness: 0.8,
      }),
    );
  }

  return parts;
}

export function buildPlanet(color?: string): SceneObject[] {
  const accent = color ?? '#4E8DD9';
  return [
    P('Planet core', 'sphere', [0, 2.6, 0], [3.3, 3.3, 3.3], accent, { roughness: 0.72, metalness: 0.03 }),
    P('Planet cloud band', 'sphere', [0, 2.6, 0], [3.36, 0.16, 3.36], lighten(accent, 0.35), { roughness: 0.8 }),
    P('Planet upper band', 'sphere', [0, 3.28, 0], [3.06, 0.14, 3.06], lighten(accent, 0.58), { roughness: 0.8 }),
    P('Planet lower band', 'sphere', [0, 1.95, 0], [3.13, 0.12, 3.13], '#F2C879', { roughness: 0.75 }),
    P('Planet ring outer', 'torus', [0, 2.6, 0], [6.0, 6.0, 1.2], '#F2C879', {
      rotation: [74, 0, -22],
      roughness: 0.35,
      metalness: 0.3,
    }),
    P('Planet ring inner', 'torus', [0, 2.6, 0], [4.4, 4.4, 0.85], '#E8A95C', {
      rotation: [74, 0, -22],
      roughness: 0.4,
      metalness: 0.25,
      opacity: 0.9,
    }),
    P('Planet moon calypso', 'sphere', [-3.3, 4.3, 0.4], [0.62, 0.62, 0.62], '#EFE6D2', { roughness: 0.85 }),
    P('Planet moon pip', 'sphere', [3.25, 1.35, 0.9], [0.4, 0.4, 0.4], '#E98AA7', { roughness: 0.7 }),
    P('Planet moon dot', 'sphere', [2.6, 5.25, -1.1], [0.28, 0.28, 0.28], '#C9E85C', { roughness: 0.7, emissive: 0.05 }),
  ];
}

export function buildSnowman(color?: string): SceneObject[] {
  const accent = color ?? '#E4572E';
  const snow = '#F4F6F7';
  return [
    P('Snowman snow mound', 'sphere', [0, 0.08, 0], [5.0, 0.6, 5.0], '#E9EDF0', { roughness: 0.9 }),
    P('Snowman snow base', 'sphere', [0, 1.05, 0], [1.8, 1.8, 1.8], snow, { roughness: 0.88 }),
    P('Snowman snow middle', 'sphere', [0, 2.25, 0], [1.35, 1.35, 1.35], snow, { roughness: 0.88 }),
    P('Snowman snow head', 'sphere', [0, 3.22, 0], [0.98, 0.98, 0.98], snow, { roughness: 0.88 }),
    P('Snowman scarf ring', 'torus', [0, 2.88, 0], [1.0, 1.0, 0.9], accent, {
      rotation: [90, 0, 0],
      roughness: 0.8,
    }),
    P('Snowman scarf tail', 'box', [0.32, 2.44, 0.63], [0.24, 0.68, 0.1], accent, {
      rotation: [0, 0, -8],
      roughness: 0.8,
    }),
    P('Snowman eye left', 'sphere', [-0.2, 3.35, 0.43], [0.11, 0.11, 0.08], '#1B1B19', { roughness: 0.4 }),
    P('Snowman eye right', 'sphere', [0.2, 3.35, 0.43], [0.11, 0.11, 0.08], '#1B1B19', { roughness: 0.4 }),
    P('Snowman carrot nose', 'cone', [0, 3.2, 0.62], [0.16, 0.42, 0.16], '#F28C28', {
      rotation: [90, 0, 0],
      roughness: 0.55,
    }),
    P('Snowman coal smile 1', 'sphere', [-0.15, 3.08, 0.44], [0.06, 0.06, 0.06], '#1B1B19', { roughness: 0.4 }),
    P('Snowman coal smile 2', 'sphere', [0, 3.04, 0.46], [0.065, 0.065, 0.065], '#1B1B19', { roughness: 0.4 }),
    P('Snowman coal smile 3', 'sphere', [0.15, 3.08, 0.44], [0.06, 0.06, 0.06], '#1B1B19', { roughness: 0.4 }),
    P('Snowman coal button 1', 'sphere', [0, 1.15, 0.87], [0.12, 0.12, 0.1], '#1B1B19', { roughness: 0.4 }),
    P('Snowman coal button 2', 'sphere', [0, 1.48, 0.77], [0.12, 0.12, 0.1], '#1B1B19', { roughness: 0.4 }),
    P('Snowman coal button 3', 'sphere', [0, 2.18, 0.65], [0.11, 0.11, 0.1], '#1B1B19', { roughness: 0.4 }),
    P('Snowman twig arm left', 'cylinder', [-1.05, 2.48, 0], [0.11, 1.3, 0.11], '#6B4A35', {
      rotation: [0, 0, 48],
      roughness: 0.9,
    }),
    P('Snowman twig arm right', 'cylinder', [1.05, 2.48, 0], [0.11, 1.3, 0.11], '#6B4A35', {
      rotation: [0, 0, -48],
      roughness: 0.9,
    }),
    P('Snowman top hat brim', 'cylinder', [0, 3.69, 0], [1.0, 0.07, 1.0], '#22252E', { roughness: 0.55, metalness: 0.2 }),
    P('Snowman top hat crown', 'cylinder', [0, 4.02, 0], [0.62, 0.66, 0.62], '#22252E', { roughness: 0.55, metalness: 0.2 }),
    P('Snowman hat band', 'cylinder', [0, 3.82, 0], [0.66, 0.16, 0.66], accent, { roughness: 0.75 }),
  ];
}

export function buildTable(color?: string): SceneObject[] {
  const top = color ?? '#B9794A';
  const leg = '#5B3B27';
  const parts: SceneObject[] = [
    P('Table top', 'box', [0, 1.02, 0], [3.1, 0.16, 1.8], top, { roughness: 0.55, metalness: 0.05 }),
    P('Table apron', 'box', [0, 0.9, 0], [2.8, 0.12, 1.5], darken(top, 0.25), { roughness: 0.7 }),
  ];
  const spots: Array<[string, number, number]> = [
    ['front left', -1.28, 0.68],
    ['front right', 1.28, 0.68],
    ['back left', -1.28, -0.68],
    ['back right', 1.28, -0.68],
  ];
  for (const [label, x, z] of spots) {
    parts.push(P(`Table leg ${label}`, 'box', [x, 0.45, z], [0.14, 0.9, 0.14], leg, { roughness: 0.65 }));
  }
  return parts;
}

export function buildChair(color?: string): SceneObject[] {
  const accent = color ?? '#D9643F';
  const wood = '#7A5638';
  const armWood = '#B88A5A';
  const parts: SceneObject[] = [
    P('Chair seat', 'box', [0, 1.02, 0], [1.4, 0.18, 1.38], accent, { roughness: 0.6, metalness: 0.05 }),
    P('Chair back', 'box', [0, 1.72, -0.64], [1.4, 1.3, 0.16], accent, {
      rotation: [-10, 0, 0],
      roughness: 0.6,
      metalness: 0.05,
    }),
  ];
  const spots: Array<[string, number, number]> = [
    ['front left', -0.55, 0.52],
    ['front right', 0.55, 0.52],
    ['back left', -0.55, -0.52],
    ['back right', 0.55, -0.52],
  ];
  for (const [label, x, z] of spots) {
    parts.push(P(`Chair leg ${label}`, 'cylinder', [x, 0.47, z], [0.13, 0.94, 0.13], wood, { roughness: 0.55 }));
  }
  for (const [side, x] of [['left', -0.76], ['right', 0.76]] as const) {
    parts.push(
      P(`Chair armrest ${side}`, 'box', [x, 1.4, 0], [0.16, 0.12, 1.22], armWood, { roughness: 0.55 }),
      P(`Chair arm post ${side}`, 'box', [x, 1.18, 0.47], [0.12, 0.48, 0.12], wood, { roughness: 0.6 }),
    );
  }
  return parts;
}

export function buildMug(color?: string): SceneObject[] {
  const accent = color ?? '#F26B45';
  return [
    P('Mug saucer', 'cylinder', [0, 0.06, 0], [3.0, 0.12, 3.0], '#2A2A25', { roughness: 0.4, metalness: 0.15 }),
    P('Mug cup', 'cylinder', [0, 0.85, 0], [1.9, 1.55, 1.9], accent, { roughness: 0.3, metalness: 0.15 }),
    P('Mug rim', 'torus', [0, 1.63, 0], [1.95, 1.95, 0.8], lighten(accent, 0.15), {
      rotation: [90, 0, 0],
      roughness: 0.3,
      metalness: 0.15,
    }),
    P('Mug coffee', 'cylinder', [0, 1.6, 0], [1.72, 0.04, 1.72], '#4B2E1D', { roughness: 0.25 }),
    P('Mug handle', 'torus', [1.08, 0.92, 0], [0.9, 1.05, 0.8], accent, { roughness: 0.3, metalness: 0.15 }),
    P('Mug steam 1', 'sphere', [-0.2, 2.15, 0], [0.3, 0.42, 0.3], '#EDE9DF', { roughness: 1, opacity: 0.45 }),
    P('Mug steam 2', 'sphere', [0.12, 2.62, 0.05], [0.38, 0.5, 0.38], '#EDE9DF', { roughness: 1, opacity: 0.38 }),
    P('Mug steam 3', 'sphere', [0.02, 3.15, -0.02], [0.28, 0.4, 0.28], '#EDE9DF', { roughness: 1, opacity: 0.3 }),
  ];
}

export interface PresetTemplate {
  id: string;
  label: string;
  noun: string;
  keywords: RegExp;
  build: (color?: string) => SceneObject[];
}

export const PRESETS: PresetTemplate[] = [
  {
    id: 'rocket',
    label: 'Retro rocket',
    noun: 'rocket',
    keywords: /\b(rocket|spaceship|spacecraft|starship|missile|lunar lander)\b/i,
    build: buildRocket,
  },
  {
    id: 'cabin',
    label: 'Cozy cabin',
    noun: 'cabin',
    keywords: /\b(cabin|house|cottage|home|hut|chalet|lodge)\b/i,
    build: buildCabin,
  },
  {
    id: 'robot',
    label: 'Robot barista',
    noun: 'robot',
    keywords: /\b(robot|bot|android|droid|barista)\b/i,
    build: buildRobot,
  },
  {
    id: 'car',
    label: 'Low-poly race car',
    noun: 'car',
    keywords: /\b(car|racecar|vehicle|truck|sedan|convertible)\b/i,
    build: buildCar,
  },
  {
    id: 'planet',
    label: 'Ringed planet',
    noun: 'planet',
    keywords: /\b(planet|saturn|jupiter|galaxy|solar system|orb)\b/i,
    build: buildPlanet,
  },
  {
    id: 'snowman',
    label: 'Snowman',
    noun: 'snowman',
    keywords: /\b(snowman|snowmen|snow man)\b/i,
    build: buildSnowman,
  },
  {
    id: 'chair',
    label: 'Armchair',
    noun: 'chair',
    keywords: /\b(chair|armchair)\b/i,
    build: buildChair,
  },
  {
    id: 'table',
    label: 'Modern table',
    noun: 'table',
    keywords: /\b(table|desk)\b/i,
    build: buildTable,
  },
  {
    id: 'mug',
    label: 'Coffee mug',
    noun: 'mug',
    keywords: /\b(mug|cup|tea|latte|espresso|coffee(?!\s+table))\b/i,
    build: buildMug,
  },
];

export function findPreset(text: string): PresetTemplate | undefined {
  let best: { preset: PresetTemplate; index: number } | undefined;
  for (const preset of PRESETS) {
    const match = preset.keywords.exec(text);
    if (match && match.index !== undefined && (!best || match.index < best.index)) {
      best = { preset, index: match.index };
    }
  }
  return best?.preset;
}

export function buildStarterScene(): SceneObject[] {
  return buildRocket();
}
