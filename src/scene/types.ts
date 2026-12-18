export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule', 'wedge', 'extrude', 'mesh'] as const;

/** Shapes the AI may add directly. Mesh results come from boolean, merge, and mirror operations. */
export const AI_SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule', 'wedge', 'extrude'] as const;

export type ShapeKind = (typeof SHAPES)[number];
export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export interface MeshData {
  /** Non-indexed triangle positions in local space, 9 numbers per triangle. */
  positions: number[];
}

export interface Deform {
  /** Twist around Y in degrees, from bottom to top. */
  twist?: number;
  /** Top width ratio. 1 keeps the same width, 0.5 narrows the top, 2 widens it. */
  taper?: number;
  /** Bend around Z in degrees, from bottom to top. */
  bend?: number;
}

export interface SceneObject {
  id: string;
  name: string;
  shape: ShapeKind;
  position: Vec3;
  /** Euler angles in degrees. */
  rotation: Vec3;
  scale: Vec3;
  color: string;
  roughness: number;
  metalness: number;
  opacity: number;
  emissive: number;
  /** Baked local geometry for boolean, merge, and mirror results. */
  mesh?: MeshData;
  /** 2D outline for an extruded shape. */
  profile?: Vec2[];
  /** Extrusion depth in meters. */
  depth?: number;
  /** Edge rounding amount in meters. Works on boxes, wedges, and extrusions. */
  bevel?: number;
  deform?: Deform;
  /** Group id shared by parts that belong together. */
  group?: string;
}

export type ObjectDraft = Omit<SceneObject, 'id'>;

export interface ObjectInput extends Partial<ObjectDraft> {
  shape: ShapeKind;
  name?: string;
}

export type BooleanMode = 'union' | 'cut' | 'intersect';
export type QueryKind = 'find' | 'bounds' | 'overlaps' | 'details';

export interface CameraSettings {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export interface CameraKeyframe {
  frame: number;
  position: Vec3;
  target: Vec3;
  fov: number;
  easing?: 'linear' | 'smooth';
}

export interface CameraAnimation {
  fps: number;
  duration: number;
  keyframes: CameraKeyframe[];
}

export interface ChatAttachment {
  name: string;
  type: string;
  size: number;
  kind: 'image' | 'text' | 'file';
  dataUrl?: string;
  text?: string;
}

export interface QueryOperation {
  type: 'query';
  kind: QueryKind;
  ids?: string[];
  nameContains?: string;
  shape?: ShapeKind;
  group?: string;
}

export type RawSceneOperation =
  | { type: 'clear' }
  | { type: 'add'; object: ObjectInput }
  | { type: 'update'; id: string; patch: Partial<ObjectDraft> }
  | { type: 'delete'; id: string }
  | { type: 'boolean'; op: BooleanMode; targets: [string, string]; name?: string; keepTargets?: boolean }
  | { type: 'merge'; ids: string[]; name?: string }
  | { type: 'mirror'; id: string; axis: 'x' | 'y' | 'z'; plane?: number; name?: string; keepOriginal?: boolean }
  | {
      type: 'extrude';
      profile: Vec2[];
      depth: number;
      bevel?: number;
      name?: string;
      color?: string;
      roughness?: number;
      metalness?: number;
      opacity?: number;
      emissive?: number;
      position?: Vec3;
      rotation?: Vec3;
      scale?: Vec3;
    }
  | { type: 'group'; ids: string[]; name?: string }
  | { type: 'ungroup'; ids?: string[]; group?: string }
  | { type: 'bevel'; id: string; amount: number }
  | { type: 'deform'; id: string; twist?: number; taper?: number; bend?: number }
  | { type: 'viewport'; position?: Vec3; target?: Vec3; fov?: number }
  | { type: 'screenshot'; name?: string }
  | { type: 'render'; frame?: number; name?: string }
  | { type: 'camera'; position?: Vec3; target?: Vec3; fov?: number }
  | { type: 'camera_keyframe'; frame: number; position?: Vec3; target?: Vec3; fov?: number; easing?: 'linear' | 'smooth' }
  | { type: 'animation'; fps?: number; duration?: number; clear?: boolean }
  | QueryOperation;

export type Tool = 'select' | 'move' | 'rotate' | 'scale';
export type RenderMode = 'studio' | 'clay' | 'wire';
export type AiProviderId = 'openai' | 'anthropic' | 'openrouter' | 'ollama' | 'custom';
export type AiProviderPref = 'auto' | AiProviderId;

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
}

export interface ChatRequest {
  messages: ChatTurn[];
  scene: SceneObject[];
  selectedId?: string | null;
  aiProvider?: AiProviderPref;
  camera?: CameraSettings;
  animation?: CameraAnimation;
}

export interface ChatResponse {
  reply: string;
  scene: SceneObject[];
  changedIds: string[];
  selectedId: string | null;
  suggestions: string[];
  changes: string[];
  mode: 'local' | 'ai';
  camera?: CameraSettings;
  animation?: CameraAnimation;
  attachments?: ChatAttachment[];
}

export interface AiProviderOption {
  id: AiProviderId;
  label: string;
  model?: string;
}

export interface ServerStatus {
  mode: 'ai' | 'none';
  provider?: string;
  providerId?: AiProviderId;
  model?: string;
  available?: AiProviderOption[];
}

export type ChatStreamEvent =
  | ({ type: 'step' } & ChatResponse)
  | { type: 'tool_request'; id: string; tool: 'viewport' | 'screenshot' | 'render'; args: Record<string, unknown> }
  | { type: 'done' }
  | { type: 'error'; error: string };

export const MAX_OBJECTS = 180;
