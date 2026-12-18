import { z } from 'zod';
import { AI_SHAPES, SHAPES } from '../src/scene/types';

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
const Vec2Schema = z.tuple([z.number(), z.number()]);
const ColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const ProfileSchema = z.array(Vec2Schema).min(3).max(32);

const DeformSchema = z.object({
  twist: z.number().min(-720).max(720).optional(),
  taper: z.number().min(0.1).max(4).optional(),
  bend: z.number().min(-360).max(360).optional(),
});

const DraftSchema = z.object({
  name: z.string().min(1).max(60),
  shape: z.enum(AI_SHAPES),
  position: Vec3Schema,
  rotation: Vec3Schema,
  scale: Vec3Schema,
  color: ColorSchema,
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1),
  opacity: z.number().min(0.05).max(1),
  emissive: z.number().min(0).max(1),
  profile: ProfileSchema.optional(),
  depth: z.number().min(0.05).max(5).optional(),
  bevel: z.number().min(0).max(0.45).optional(),
  deform: DeformSchema.optional(),
  group: z.string().max(48).optional(),
});

const OperationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('clear') }),
  /** Full object for "add". */
  z.object({ type: z.literal('add'), object: DraftSchema }),
  /** Target id and only the changed fields for "update". */
  z.object({ type: z.literal('update'), id: z.string(), patch: DraftSchema.partial() }),
  /** Target id for "delete". */
  z.object({ type: z.literal('delete'), id: z.string() }),
  /** Read-only scene queries. Results come back on the next step. */
  z.object({
    type: z.literal('query'),
    kind: z.enum(['find', 'bounds', 'overlaps', 'details']),
    ids: z.array(z.string()).max(80).optional(),
    nameContains: z.string().max(60).optional(),
    shape: z.enum(SHAPES).optional(),
    group: z.string().max(48).optional(),
  }),
  /** CSG on two parts. The first target is the base; the second cuts, joins, or intersects it. */
  z.object({
    type: z.literal('boolean'),
    op: z.enum(['union', 'cut', 'intersect']),
    targets: z.tuple([z.string(), z.string()]),
    name: z.string().max(60).optional(),
    keepTargets: z.boolean().optional(),
  }),
  /** Merge several parts into one mesh without CSG. */
  z.object({
    type: z.literal('merge'),
    ids: z.array(z.string()).min(2).max(24),
    name: z.string().max(60).optional(),
  }),
  /** Copy one part mirrored across a plane. keepOriginal defaults to true. */
  z.object({
    type: z.literal('mirror'),
    id: z.string(),
    axis: z.enum(['x', 'y', 'z']),
    plane: z.number().min(-60).max(60).optional(),
    name: z.string().max(60).optional(),
    keepOriginal: z.boolean().optional(),
  }),
  /** Add an extruded 2D outline. */
  z.object({
    type: z.literal('extrude'),
    profile: ProfileSchema,
    depth: z.number().min(0.05).max(5),
    bevel: z.number().min(0).max(0.45).optional(),
    name: z.string().max(60).optional(),
    color: ColorSchema.optional(),
    roughness: z.number().min(0).max(1).optional(),
    metalness: z.number().min(0).max(1).optional(),
    opacity: z.number().min(0.05).max(1).optional(),
    emissive: z.number().min(0).max(1).optional(),
    position: Vec3Schema.optional(),
    rotation: Vec3Schema.optional(),
    scale: Vec3Schema.optional(),
  }),
  z.object({
    type: z.literal('group'),
    ids: z.array(z.string()).min(1).max(80),
    name: z.string().max(48).optional(),
  }),
  z.object({
    type: z.literal('ungroup'),
    ids: z.array(z.string()).max(80).optional(),
    group: z.string().max(48).optional(),
  }),
  z.object({ type: z.literal('bevel'), id: z.string(), amount: z.number().min(0).max(0.45) }),
  z.object({
    type: z.literal('deform'),
    id: z.string(),
    twist: z.number().min(-720).max(720).optional(),
    taper: z.number().min(0.1).max(4).optional(),
    bend: z.number().min(-360).max(360).optional(),
  }),
  /** Move the user's viewport camera. */
  z.object({
    type: z.literal('viewport'),
    position: Vec3Schema.optional(),
    target: Vec3Schema.optional(),
    fov: z.number().min(10).max(100).optional(),
  }),
  /** Capture the current viewport as an image and attach it to the chat. */
  z.object({ type: z.literal('screenshot'), name: z.string().max(60).optional() }),
  /** Render from the scene camera at an optional frame. */
  z.object({ type: z.literal('render'), frame: z.number().min(0).max(3600).optional(), name: z.string().max(60).optional() }),
  /** Set the scene render camera. */
  z.object({
    type: z.literal('camera'),
    position: Vec3Schema.optional(),
    target: Vec3Schema.optional(),
    fov: z.number().min(10).max(100).optional(),
  }),
  /** Insert or replace a camera keyframe on the timeline. */
  z.object({
    type: z.literal('camera_keyframe'),
    frame: z.number().min(0).max(3600),
    position: Vec3Schema.optional(),
    target: Vec3Schema.optional(),
    fov: z.number().min(10).max(100).optional(),
    easing: z.enum(['linear', 'smooth']).optional(),
  }),
  /** Change timeline fps or duration, or clear all keyframes. */
  z.object({
    type: z.literal('animation'),
    fps: z.number().min(1).max(60).optional(),
    duration: z.number().min(1).max(3600).optional(),
    clear: z.boolean().optional(),
  }),
]);

export const AiResultSchema = z.object({
  reply: z.string(),
  operations: z.array(OperationSchema).max(70),
  suggestions: z.array(z.string()).max(4),
  done: z.boolean(),
});
