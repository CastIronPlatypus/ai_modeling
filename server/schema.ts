import { z } from 'zod';
import { SHAPES } from '../src/scene/types';

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
const ColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const DraftSchema = z.object({
  name: z.string().min(1).max(60),
  shape: z.enum(SHAPES),
  position: Vec3Schema,
  rotation: Vec3Schema,
  scale: Vec3Schema,
  color: ColorSchema,
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1),
  opacity: z.number().min(0.05).max(1),
  emissive: z.number().min(0).max(1),
});

const OperationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('clear') }),
  /** Full object for "add". */
  z.object({ type: z.literal('add'), object: DraftSchema }),
  /** Target id and only the changed fields for "update". */
  z.object({ type: z.literal('update'), id: z.string(), patch: DraftSchema.partial() }),
  /** Target id for "delete". */
  z.object({ type: z.literal('delete'), id: z.string() }),
]);

export const AiResultSchema = z.object({
  reply: z.string(),
  operations: z.array(OperationSchema).max(70),
  suggestions: z.array(z.string()).max(4),
  done: z.boolean(),
});
