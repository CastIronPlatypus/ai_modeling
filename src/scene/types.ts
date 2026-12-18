export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule', 'wedge'] as const;

export type ShapeKind = (typeof SHAPES)[number];

export type Vec3 = [number, number, number];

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
}

export type ObjectDraft = Omit<SceneObject, 'id'>;

export interface ObjectInput extends Partial<ObjectDraft> {
  shape: ShapeKind;
  name?: string;
}

export type RawSceneOperation =
  | { type: 'clear' }
  | { type: 'add'; object: ObjectInput }
  | { type: 'update'; id: string; patch: Partial<ObjectDraft> }
  | { type: 'delete'; id: string };

export type Tool = 'select' | 'move' | 'rotate' | 'scale';
export type RenderMode = 'studio' | 'clay' | 'wire';
export type AiProviderId = 'openai' | 'anthropic' | 'openrouter' | 'ollama' | 'custom';
export type AiProviderPref = 'auto' | AiProviderId;

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatTurn[];
  scene: SceneObject[];
  selectedId?: string | null;
  aiProvider?: AiProviderPref;
}

export interface ChatResponse {
  reply: string;
  scene: SceneObject[];
  changedIds: string[];
  selectedId: string | null;
  suggestions: string[];
  changes: string[];
  mode: 'local' | 'ai';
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
  | { type: 'done' }
  | { type: 'error'; error: string };

export const MAX_OBJECTS = 180;
