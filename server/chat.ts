import { generateText, Output } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { DEFAULT_PROVIDER_SETTINGS } from '../src/lib/accounts';
import type { ProviderSettings, UserKeys } from '../src/lib/accounts';
import { runLocalEngine } from '../src/scene/localEngine';
import { applyOperations, sanitizeScene } from '../src/scene/operations';
import type {
  AiProviderId,
  AiProviderOption,
  AiProviderPref,
  ChatRequest,
  ChatResponse,
  ChatTurn,
  ObjectDraft,
  RawSceneOperation,
  SceneObject,
  ServerStatus,
} from '../src/scene/types';
import { AiResultSchema } from './schema';

const SYSTEM_PROMPT = `You are Forma, an expert 3D modeler and art director inside a browser modeling studio. You build clean, recognizable, attractive models from primitive shapes by returning scene operations.

COORDINATE SYSTEM AND SHAPES
- Units are meters. Y is up. Ground is y=0. The camera looks toward the origin from +X/+Z, so the +Z side is the hero side.
- Shapes are centered at their position. Unit sizes before scale:
  * box, sphere, wedge: 1 x 1 x 1. wedge is a triangular prism with its tall edge at local -X and slope falling toward +X.
  * cylinder, cone: diameter 1, height 1, axis Y. Cone tip points to +Y.
  * capsule: 0.7 wide and 1 tall on the Y axis.
  * torus: outer diameter 1.0, tube thickness 0.12, ring lies in the XY plane (hole along Z). Rotate [90, 0, 0] to lay it flat. Scale X/Y sets ring diameter; scale Z flattens the tube.
- rotation is [x, y, z] in degrees. scale is positive [x, y, z]. Positions are [x, y, z].
- An object rests on the ground when position.y equals half its world height. Build upward from y=0, never bury parts below ground unless the design needs it.

BUILDING A NEW MODEL
- For any new model, emit {"type":"clear"} first, then one "add" per part.
- Complex models need 10-35 parts. Simple objects need 2-8. Use enough parts to be recognizable and charming, not a minimal sketch.
- Give every part a specific name ("Rocket fin left", "Cabin roof right", "Robot upper arm left").
- Center the model around x=0, z=0. Keep it inside a 5 m radius and under 7 m tall unless asked otherwise.
- Use a deliberate palette: one main color, one accent, one or two neutrals. Avoid making every part gray.
- Vary materials: matte roughness 0.7-0.95, plastic roughness 0.25-0.45, metal roughness 0.15-0.35 with metalness 0.75-0.95, glass opacity 0.3-0.5 with roughness 0.05-0.15, glow with emissive 0.5-0.9.
- Repeated parts (fins, legs, wheels, windows) must share consistent sizes and spacing. Make the +Z side detailed.

EDITING AN EXISTING MODEL
- For edits, use "update" operations with existing ids and put ONLY the changed fields in "patch". Never rebuild the scene for a simple color, material, transform, or part edit.
- Use "delete" for removals and "add" for new parts. A new part added to an existing model must be fully specified and rest in a sensible spot.
- Add operations must include every object field. At most 70 operations total.
- If a request is ambiguous, make one tasteful choice and mention it briefly.
- If the user asks for something that is not 3D modeling, answer briefly and steer back to the model.

REPLY AND SUGGESTIONS
- "reply" is 1-2 short, friendly sentences in plain text. No markdown, no lists, no code fences. Say what you built or changed.
- "suggestions" is exactly 3 short follow-up prompts (max 6 words each) that fit the current result and that you could perform next.`;

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-4-5';
const DEFAULT_OPENROUTER_MODEL = 'openai/gpt-4o-mini';
const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434/v1';
const DEFAULT_OLLAMA_MODEL = 'llama3.2';

interface CloudProvider {
  id: AiProviderId;
  label: string;
  model: string;
  /** Also picked by Auto, in list order. Ollama stays opt-in. */
  auto: boolean;
}

/** Accepts only plain http(s) URLs without embedded credentials. */
function cleanBaseUrl(raw: string, appendV1 = false): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    url.search = '';
    url.hash = '';
    let path = url.pathname.replace(/\/+$/, '');
    if (path === '') path = appendV1 ? '/v1' : '';
    url.pathname = path || '/';
    const out = url.toString().replace(/\/+$/, '');
    return out || null;
  } catch {
    return null;
  }
}

function configuredProviders(userKeys: UserKeys, settings: ProviderSettings): CloudProvider[] {
  const providers: CloudProvider[] = [];
  const openaiBase = process.env.OPENAI_BASE_URL;
  if (process.env.OPENAI_API_KEY || openaiBase || userKeys.openai) {
    providers.push({
      id: 'openai',
      label: openaiBase ? 'OpenAI-compatible' : 'OpenAI',
      model: process.env.OPENAI_MODEL ?? DEFAULT_OPENAI_MODEL,
      auto: true,
    });
  }
  if (process.env.ANTHROPIC_API_KEY || userKeys.anthropic) {
    providers.push({
      id: 'anthropic',
      label: 'Anthropic',
      model: process.env.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
      auto: true,
    });
  }
  if (process.env.OPENROUTER_API_KEY || userKeys.openrouter) {
    providers.push({
      id: 'openrouter',
      label: 'OpenRouter',
      model: settings.openrouterModel.trim() || process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL,
      auto: true,
    });
  }
  if (cleanBaseUrl(settings.customUrl) && settings.customModel.trim()) {
    providers.push({
      id: 'custom',
      label: 'Custom endpoint',
      model: settings.customModel.trim(),
      auto: true,
    });
  }
  providers.push({
    id: 'ollama',
    label: 'Ollama',
    model: settings.ollamaModel.trim() || DEFAULT_OLLAMA_MODEL,
    auto: false,
  });
  return providers;
}

const PROVIDER_PREFS: AiProviderPref[] = ['auto', 'local', 'openai', 'anthropic', 'openrouter', 'ollama', 'custom'];

function toAiProviderPref(value: unknown): AiProviderPref {
  return typeof value === 'string' && (PROVIDER_PREFS as string[]).includes(value) ? (value as AiProviderPref) : 'auto';
}

/** Picks the AI provider from the user's keys, saved endpoint settings and preference, or the local engine. */
function resolveStatus(
  pref: AiProviderPref = 'auto',
  userKeys: UserKeys = {},
  settings: ProviderSettings = DEFAULT_PROVIDER_SETTINGS,
): ServerStatus {
  const providers = configuredProviders(userKeys, settings);
  const available: AiProviderOption[] = [
    { id: 'local', label: 'Local demo engine' },
    ...providers.map((provider) => ({ id: provider.id, label: provider.label, model: provider.model })),
  ];
  if (pref === 'local') return { mode: 'local', available };
  const chosen = pref === 'auto' ? providers.find((provider) => provider.auto) : providers.find((provider) => provider.id === pref);
  if (!chosen) return { mode: 'local', available };
  return {
    mode: 'ai',
    provider: chosen.label,
    providerId: chosen.id,
    model: chosen.model,
    available,
  };
}

function cleanLine(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength) : '';
}

function sanitizeMessages(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatTurn[] = [];
  for (const item of raw.slice(-24)) {
    if (!item || typeof item !== 'object') continue;
    const msg = item as { role?: unknown; content?: unknown };
    if ((msg.role === 'user' || msg.role === 'assistant') && typeof msg.content === 'string') {
      out.push({ role: msg.role, content: msg.content.slice(0, 2000) });
    }
  }
  return out.slice(-20);
}

function compactScene(scene: SceneObject[]) {
  return scene.map((o) => ({
    id: o.id,
    name: o.name,
    shape: o.shape,
    position: o.position,
    rotation: o.rotation,
    scale: o.scale,
    color: o.color,
    roughness: o.roughness,
    metalness: o.metalness,
    opacity: o.opacity,
    emissive: o.emissive,
  }));
}

function toOperations(rawOps: Array<{ type: string; object?: unknown; id?: string; patch?: unknown }>): RawSceneOperation[] {
  const ops: RawSceneOperation[] = [];
  for (const op of rawOps) {
    if (op.type === 'clear') {
      ops.push({ type: 'clear' });
    } else if (op.type === 'add' && op.object) {
      ops.push({ type: 'add', object: op.object as RawSceneOperation & { type: 'add' } extends { object: infer O } ? O : never });
    } else if (op.type === 'update' && typeof op.id === 'string' && op.patch) {
      ops.push({ type: 'update', id: op.id, patch: op.patch as Partial<ObjectDraft> });
    } else if (op.type === 'delete' && typeof op.id === 'string') {
      ops.push({ type: 'delete', id: op.id });
    }
  }
  return ops;
}

async function generateAiReply(
  status: ServerStatus,
  request: ChatRequest,
  userKeys: UserKeys,
  settings: ProviderSettings,
): Promise<ChatResponse> {
  let model;
  if (status.providerId === 'anthropic') {
    model = createAnthropic({ apiKey: userKeys.anthropic || process.env.ANTHROPIC_API_KEY })(status.model ?? DEFAULT_ANTHROPIC_MODEL); // ubs:ignore -- user or env key, not a hardcoded secret
  } else if (status.providerId === 'openrouter') {
    model = createOpenAI({
      apiKey: userKeys.openrouter || process.env.OPENROUTER_API_KEY || 'not-needed', // ubs:ignore -- user or env key
      baseURL: OPENROUTER_BASE_URL,
      headers: { 'HTTP-Referer': 'http://127.0.0.1', 'X-Title': 'Forma' },
    }).chat(status.model ?? DEFAULT_OPENROUTER_MODEL);
  } else if (status.providerId === 'ollama') {
    model = createOpenAI({
      apiKey: 'ollama',
      baseURL: cleanBaseUrl(settings.ollamaUrl || DEFAULT_OLLAMA_URL, true) ?? DEFAULT_OLLAMA_URL,
    }).chat(status.model ?? DEFAULT_OLLAMA_MODEL);
  } else if (status.providerId === 'custom') {
    const baseURL = cleanBaseUrl(settings.customUrl);
    if (!baseURL) throw new Error('The custom endpoint is not configured.');
    model = createOpenAI({
      apiKey: userKeys.custom || 'not-needed', // ubs:ignore -- optional user key; placeholder for local endpoints
      baseURL,
    }).chat(status.model ?? settings.customModel.trim());
  } else {
    model = createOpenAI({
      apiKey: userKeys.openai || process.env.OPENAI_API_KEY || 'not-needed', // ubs:ignore -- user or env key; placeholder for custom base URLs
      baseURL: process.env.OPENAI_BASE_URL || undefined,
    }).chat(status.model ?? DEFAULT_OPENAI_MODEL);
  }

  const lastUser = [...request.messages].reverse().find((m) => m.role === 'user');
  const history = request.messages
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'User' : 'Forma'}: ${m.content.replace(/\s+/g, ' ').slice(0, 700)}`)
    .join('\n');
  const selected = request.selectedId ? request.scene.find((o) => o.id === request.selectedId) : null;

  const prompt = [
    `CURRENT SCENE (${request.scene.length} objects):`,
    JSON.stringify(compactScene(request.scene)),
    `SELECTED OBJECT: ${selected ? `${selected.id} (${selected.name})` : 'none'}`,
    'CONVERSATION SO FAR:',
    history || '(none)',
    'USER REQUEST:',
    lastUser?.content ?? '',
  ].join('\n');

  const { output } = await generateText({
    model,
    system: SYSTEM_PROMPT,
    prompt,
    output: Output.object({ schema: AiResultSchema }),
    abortSignal: AbortSignal.timeout(60_000),
  });
  if (!output) throw new Error('The model returned no structured output.');

  const ops = toOperations(output.operations);
  const applied = applyOperations(request.scene, ops);
  let selectedId: string | null = null;
  const lastAdded = applied.addedIds[applied.addedIds.length - 1];
  if (lastAdded) selectedId = lastAdded;
  else if (request.selectedId && applied.updatedIds.includes(request.selectedId)) selectedId = request.selectedId;
  else if (applied.updatedIds[0] && applied.scene.some((o) => o.id === applied.updatedIds[0])) selectedId = applied.updatedIds[0];
  else if (request.selectedId && applied.scene.some((o) => o.id === request.selectedId)) selectedId = request.selectedId;

  const localFallback = runLocalEngine(request);
  const reply = cleanLine(output.reply, 500) || localFallback.reply;
  const suggestions = output.suggestions.map((s) => cleanLine(s, 60)).filter(Boolean).slice(0, 3);
  return {
    reply,
    scene: applied.scene,
    changedIds: applied.changedIds,
    selectedId,
    suggestions: suggestions.length ? suggestions : localFallback.suggestions,
    changes: applied.changes,
    mode: 'ai',
  };
}

export async function handleChat(
  request: Request,
  context: { userKeys?: UserKeys; providerSettings?: ProviderSettings } = {},
): Promise<Response> {
  const userKeys = context.userKeys ?? {};
  const settings = context.providerSettings ?? DEFAULT_PROVIDER_SETTINGS;
  if (request.method === 'GET') {
    const pref = toAiProviderPref(new URL(request.url).searchParams.get('provider'));
    return Response.json(resolveStatus(pref, userKeys, settings), { headers: { 'cache-control': 'no-store' } });
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (!payload || typeof payload !== 'object') {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const body = payload as { messages?: unknown; scene?: unknown; selectedId?: unknown; aiProvider?: unknown };
  const status = resolveStatus(toAiProviderPref(body.aiProvider), userKeys, settings);
  const messages = sanitizeMessages(body.messages);
  const scene = sanitizeScene(body.scene);
  const selectedId = typeof body.selectedId === 'string' ? body.selectedId : null;
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) {
    return Response.json({ error: 'A user message is required.' }, { status: 400 });
  }

  const chatRequest: ChatRequest = { messages, scene, selectedId };
  const local = runLocalEngine(chatRequest);
  if (status.mode === 'local') return Response.json(local);

  try {
    const response = await generateAiReply(status, chatRequest, userKeys, settings);
    return Response.json(response);
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: 'forma_ai_fallback',
        provider: status.provider ?? 'unknown',
        providerId: status.providerId ?? 'none',
        message: error instanceof Error ? error.message.slice(0, 240) : 'unknown error',
      }),
    );
    return Response.json({
      ...local,
      reply: `Cloud AI is unavailable right now, so I used the local engine. ${local.reply}`,
    });
  }
}
