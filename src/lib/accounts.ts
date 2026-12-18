import { DEFAULT_ANIMATION, DEFAULT_CAMERA, sanitizeAnimation, sanitizeCamera } from '../scene/camera';
import { sanitizeScene } from '../scene/operations';
import type { AiProviderId, AiProviderPref, CameraAnimation, CameraSettings, ChatAttachment, SceneObject } from '../scene/types';
import { newId } from '../scene/utils';
import type { ThemePref } from './theme';

export const GREETING = "Hi, I'm Forma. I built a starter rocket for you. Tell me what to change, or describe something new to model.";
export const NEW_MODEL_GREETING = 'New model started. Describe what you want to build, or add a shape from the left.';
export const MAX_MODELS = 24;

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  changes?: string[];
  mode?: 'local' | 'ai';
  suggestions?: string[];
  attachments?: ChatAttachment[];
}

export interface ModelDoc {
  id: string;
  name: string;
  scene: SceneObject[];
  messages: StoredMessage[];
  camera: CameraSettings;
  animation: CameraAnimation;
  showCamera: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderSettings {
  openrouterModel: string;
  ollamaUrl: string;
  ollamaModel: string;
  customUrl: string;
  customModel: string;
}

export const DEFAULT_PROVIDER_SETTINGS: ProviderSettings = {
  openrouterModel: 'openai/gpt-4o-mini',
  ollamaUrl: 'http://127.0.0.1:11434/v1',
  ollamaModel: 'llama3.2',
  customUrl: '',
  customModel: '',
};

export interface Workspace {
  models: ModelDoc[];
  activeModelId: string;
  theme: ThemePref;
  aiProvider: AiProviderPref;
  providerSettings: ProviderSettings;
}

export type KeyProviderId = 'openai' | 'anthropic' | 'openrouter' | 'custom';
export type UserKeys = Partial<Record<KeyProviderId, string>>;

export interface PublicUser {
  id: string;
  username: string;
}

export type HasKeys = Record<KeyProviderId, boolean>;

export interface PublicWorkspace extends Workspace {
  hasKeys: HasKeys;
}

export interface AuthResponse {
  user: PublicUser;
  workspace: PublicWorkspace;
}

const AVATAR_COLORS = ['#E0552E', '#2F6FD6', '#2F8F5B', '#6B4FA3', '#C2557A', '#A97A12'];
const MAX_STORED_MESSAGES = 80;

export function greetingMessage(): StoredMessage {
  return { id: 'greeting', role: 'assistant', content: GREETING };
}

export function newModelGreeting(): StoredMessage {
  return { id: 'greeting', role: 'assistant', content: NEW_MODEL_GREETING };
}

function uniqueModelName(models: ModelDoc[], base = 'Untitled model'): string {
  const names = new Set(models.map((model) => model.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

function createBlankModel(existing: ModelDoc[]): ModelDoc {
  const now = new Date().toISOString();
  return {
    id: newId('model'),
    name: uniqueModelName(existing),
    scene: [],
    messages: [newModelGreeting()],
    camera: { ...DEFAULT_CAMERA, position: [...DEFAULT_CAMERA.position], target: [...DEFAULT_CAMERA.target] },
    animation: { ...DEFAULT_ANIMATION, keyframes: [] },
    showCamera: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function createStarterWorkspace(): Workspace {
  return {
    models: [],
    activeModelId: '',
    theme: 'system',
    aiProvider: 'auto',
    providerSettings: { ...DEFAULT_PROVIDER_SETTINGS },
  };
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return (words[0] ?? '').slice(0, 2).toUpperCase();
  return words.slice(0, 2).map((word) => (word[0] ?? '').toUpperCase()).join('');
}

export function avatarColor(seed: string): string {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? '#E0552E';
}

function toThemePref(value: unknown): ThemePref {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

const AI_PROVIDER_IDS: AiProviderId[] = ['openai', 'anthropic', 'openrouter', 'ollama', 'custom'];

function toAiProvider(value: unknown): AiProviderPref {
  return typeof value === 'string' && (AI_PROVIDER_IDS as string[]).includes(value) ? (value as AiProviderId) : 'auto';
}

function cleanSetting(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength) : '';
}

function sanitizeProviderSettings(raw: unknown): ProviderSettings {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    openrouterModel: cleanSetting(source.openrouterModel, 120) || DEFAULT_PROVIDER_SETTINGS.openrouterModel,
    ollamaUrl: cleanSetting(source.ollamaUrl, 200) || DEFAULT_PROVIDER_SETTINGS.ollamaUrl,
    ollamaModel: cleanSetting(source.ollamaModel, 120) || DEFAULT_PROVIDER_SETTINGS.ollamaModel,
    customUrl: cleanSetting(source.customUrl, 200),
    customModel: cleanSetting(source.customModel, 120),
  };
}

function cleanStrings(value: unknown, maxItems: number, maxLength: number): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out = value
    .filter((item): item is string => typeof item === 'string')
    .slice(0, maxItems)
    .map((item) => item.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength))
    .filter(Boolean);
  return out.length > 0 ? out : undefined;
}

function normalizeAttachments(raw: unknown): ChatAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ChatAttachment[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const name = typeof source.name === 'string' ? source.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) : '';
    const type = typeof source.type === 'string' ? source.type.slice(0, 80) : 'application/octet-stream';
    const size = typeof source.size === 'number' && Number.isFinite(source.size) ? Math.max(0, Math.round(source.size)) : 0;
    const kind = source.kind === 'image' || source.kind === 'text' ? source.kind : 'file';
    const attachment: ChatAttachment = { name: name || 'attachment', type, size, kind };
    if (kind === 'image' && typeof source.dataUrl === 'string' && /^data:image\//i.test(source.dataUrl) && source.dataUrl.length <= 3_000_000) {
      attachment.dataUrl = source.dataUrl;
    } else if (kind === 'text' && typeof source.text === 'string') {
      attachment.text = source.text.slice(0, 12_000);
    } else if (kind === 'image') {
      continue;
    }
    out.push(attachment);
  }
  return out.length > 0 ? out : undefined;
}

function normalizeMessages(raw: unknown): StoredMessage[] {
  if (!Array.isArray(raw)) return [greetingMessage()];
  const out: StoredMessage[] = [];
  for (const item of raw.slice(-MAX_STORED_MESSAGES)) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    if ((source.role !== 'user' && source.role !== 'assistant') || typeof source.content !== 'string') continue;
    const message: StoredMessage = {
      id: typeof source.id === 'string' && source.id ? source.id.slice(0, 64) : newId('msg'),
      role: source.role,
      content: source.content.slice(0, 8000),
    };
    const changes = cleanStrings(source.changes, 12, 120);
    if (changes) message.changes = changes;
    if (source.mode === 'local' || source.mode === 'ai') message.mode = source.mode;
    const suggestions = cleanStrings(source.suggestions, 4, 80);
    if (suggestions) message.suggestions = suggestions;
    const attachments = normalizeAttachments(source.attachments);
    if (attachments) message.attachments = attachments;
    out.push(message);
  }
  if (out.length === 0) return [greetingMessage()];
  if (out[0]?.role !== 'assistant') out.unshift(greetingMessage());
  return out;
}

function normalizeModel(raw: unknown, fallbackName: string): ModelDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const now = new Date().toISOString();
  const createdAt = typeof source.createdAt === 'string' ? source.createdAt : now;
  const camera = sanitizeCamera(source.camera);
  return {
    id: typeof source.id === 'string' && source.id ? source.id.slice(0, 64) : newId('model'),
    name: typeof source.name === 'string' && source.name.trim() ? source.name.trim().slice(0, 40) : fallbackName,
    scene: Array.isArray(source.scene) ? sanitizeScene(source.scene) : [],
    messages: normalizeMessages(source.messages),
    camera,
    animation: sanitizeAnimation(source.animation, camera),
    showCamera: source.showCamera !== false,
    createdAt,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : createdAt,
  };
}

/** Validates and cleans a workspace from storage or the network. */
export function sanitizeWorkspace(raw: unknown): Workspace {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const models: ModelDoc[] = [];
  const seen = new Set<string>();
  if (Array.isArray(source.models)) {
    for (const item of source.models.slice(0, MAX_MODELS)) {
      const model = normalizeModel(item, `Model ${models.length + 1}`);
      if (model && !seen.has(model.id)) {
        seen.add(model.id);
        models.push(model);
      }
    }
  }
  const activeModelId = typeof source.activeModelId === 'string' && models.some((model) => model.id === source.activeModelId)
    ? source.activeModelId
    : models[0]?.id ?? '';
  return {
    models,
    activeModelId,
    theme: toThemePref(source.theme),
    aiProvider: toAiProvider(source.aiProvider),
    providerSettings: sanitizeProviderSettings(source.providerSettings),
  };
}

export function updateModel<T extends Workspace>(
  workspace: T,
  modelId: string,
  patch: Partial<Pick<ModelDoc, 'name' | 'scene' | 'messages' | 'camera' | 'animation' | 'showCamera'>>,
): T {
  if (!workspace.models.some((model) => model.id === modelId)) return workspace;
  const updatedAt = new Date().toISOString();
  return {
    ...workspace,
    models: workspace.models.map((model) => (model.id === modelId ? { ...model, ...patch, updatedAt } : model)),
  } as T;
}

export function addModel<T extends Workspace>(workspace: T): { workspace: T; model: ModelDoc } | null {
  if (workspace.models.length >= MAX_MODELS) return null;
  const model = createBlankModel(workspace.models);
  return {
    workspace: {
      ...workspace,
      models: [...workspace.models, model],
      activeModelId: model.id,
    } as T,
    model,
  };
}

export function deleteModel<T extends Workspace>(
  workspace: T,
  modelId: string,
): { workspace: T; removed: ModelDoc } | null {
  const removed = workspace.models.find((model) => model.id === modelId);
  if (!removed) return null;
  const models = workspace.models.filter((model) => model.id !== modelId);
  let activeModelId = workspace.activeModelId;
  if (activeModelId === modelId) {
    const next = [...models].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0];
    activeModelId = next?.id ?? '';
  }
  return {
    workspace: { ...workspace, models, activeModelId } as T,
    removed,
  };
}
