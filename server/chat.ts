import { generateText, Output } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { DEFAULT_PROVIDER_SETTINGS } from '../src/lib/accounts';
import type { ProviderSettings, UserKeys } from '../src/lib/accounts';
import { applyOperations, sanitizeScene } from '../src/scene/operations';
import {
  applyAnimationPatch,
  applyCameraPatch,
  sanitizeAnimation,
  sanitizeCamera,
  upsertKeyframe,
} from '../src/scene/camera';
import type {
  AiProviderId,
  AiProviderOption,
  AiProviderPref,
  ChatAttachment,
  ChatRequest,
  ChatResponse,
  ChatStreamEvent,
  ChatTurn,
  RawSceneOperation,
  SceneObject,
  ServerStatus,
} from '../src/scene/types';
import { AiResultSchema } from './schema';
import { newId } from '../src/scene/utils';

const SYSTEM_PROMPT = `You are Forma, an expert 3D modeler and art director inside a browser modeling studio. You build clean, recognizable, attractive models from primitive shapes, extrusions, and CSG operations by returning scene operations.

OPERATIONS (the only actions you can take)
- Every step returns "operations": a list of JSON objects. Use only the exact forms below.
- "clear": {"type":"clear"} removes every part.
- "add": {"type":"add","object":{...}} adds one part. "object" is required and must include name, shape, position, rotation, scale, color, roughness, metalness, opacity, and emissive. It may also include profile, depth, bevel, deform, and group.
- "update": {"type":"update","id":"part_...","patch":{...}} changes only the fields in "patch". "id" and "patch" are required.
- "delete": {"type":"delete","id":"part_..."} removes one existing part.
- "query": {"type":"query","kind":"find"|"bounds"|"overlaps"|"details","ids":[...]?,"nameContains":"..."?,"shape":"..."?,"group":"..."?}. Read-only. Results arrive on the next step.
- "boolean": {"type":"boolean","op":"union"|"cut"|"intersect","targets":["base_id","tool_id"],"name":"..."?,"keepTargets":false?}. Real CSG on two parts.
- "merge": {"type":"merge","ids":["a","b"],"name":"..."?}. Joins two or more parts into one mesh without CSG.
- "mirror": {"type":"mirror","id":"part_...","axis":"x"|"y"|"z","plane":0?,"name":"..."?,"keepOriginal":true?}. Mirrors across a plane.
- "extrude": {"type":"extrude","profile":[[x,y],...],"depth":0.5,"bevel":0?,"name":"..."?,"color":"#..."?,...}. Adds an extruded 2D outline.
- "group": {"type":"group","ids":[...],"name":"..."?}. Tags parts with a shared group id.
- "ungroup": {"type":"ungroup","ids":[...]?,"group":"..."?}. Removes grouping.
- "bevel": {"type":"bevel","id":"part_...","amount":0.1}. Rounds edges on boxes, wedges, and extrusions.
- "deform": {"type":"deform","id":"part_...","twist":0?,"taper":1?,"bend":0?}. Bends, twists, or tapers a part.
- Do not put "id" or "patch" on an add. Do not put "object" on update or delete.
- Use ids exactly as shown in CURRENT SCENE. If you say you are building or changing something, the same step must include the operations that do it. Never claim progress with an empty or no-op operations list.
- If no scene change or query is needed, return "operations": [] and "done": true.

COORDINATE SYSTEM AND SHAPES
- Units are meters. Y is up. Ground is y=0. The camera looks toward the origin from +X/+Z, so the +Z side is the hero side.
- Shapes are centered at their position. Unit sizes before scale:
  * box, sphere, wedge: 1 x 1 x 1. wedge is a triangular prism with its tall edge at local -X and slope falling toward +X.
  * cylinder, cone: diameter 1, height 1, axis Y. Cone tip points to +Y.
  * capsule: 0.7 wide and 1 tall on the Y axis.
  * torus: outer diameter 1.0, tube thickness 0.12, ring lies in the XY plane (hole along Z). Rotate [90, 0, 0] to lay it flat. Scale X/Y sets ring diameter; scale Z flattens the tube.
  * extrude: a 2D profile in the XY plane extruded along Z by depth. Points are in meters and the result is centered on its bounding box.
  * mesh: baked geometry from boolean, merge, or mirror. Do not add a mesh directly.
- rotation is [x, y, z] in degrees. scale is positive [x, y, z]. Positions are [x, y, z].
- An object rests on the ground when position.y equals half its world height. Build upward from y=0, never bury parts below ground unless the design needs it.

SCENE QUERY TOOLS
- CURRENT SCENE lists every part with its main properties, but queries give exact measurements and generated ids.
- Use query "bounds" before precise fits, stacking, alignment, or cutting. Use query "overlaps" to find bounding-box overlaps. Use query "find" to locate parts by id, name, shape, or group. Use query "details" for full properties, bounds, profile, deform, bevel, and triangle count.
- A query-only step changes nothing. Set "done": false on that step so the studio calls you again with the QUERY RESULTS. Then act on the results in the next step.
- Do not repeat a query when CURRENT SCENE or QUERY RESULTS already give the answer.

ADVANCED MODELING TOOLS
- boolean cut: targets [base, tool]. The tool is subtracted from the base, leaving a hole or notch. Use it for windows, mouths, holes, wheels cutouts, and carved shapes.
- boolean union: joins two overlapping parts into one solid mesh. Use it to merge shapes into one seamless part.
- boolean intersect: keeps only the overlapping volume of two parts.
- Booleans remove both target parts and add one new mesh part by default. Set "keepTargets": true only if you want the originals kept. The result takes the style of the first target. Use names and ids from CURRENT SCENE; the next step shows the new part id.
- merge combines two or more parts into one mesh without CSG. Use it for groups of touching parts that only need one object, not a seamless solid.
- mirror copies a part across a plane. axis is the axis perpendicular to the mirror plane. plane is the coordinate of the plane and defaults to 0. keepOriginal defaults to true; set false to replace the part with its mirror. Use mirror for left/right pairs such as wings, ears, arms, and wheels.
- extrude creates a new part from a 2D outline: profile points in XY and depth along Z. The first and last points are joined automatically. Use 3-16 points, keep points inside -5..5, and avoid self-crossing outlines. Use bevel to round the edges.
- group tags related parts with a shared group id. If name is given, the group id is group_<name>; otherwise it is generated. Use query find with group to get those ids later. ungroup with ids or group to clear the tag.
- bevel rounds edges of box, wedge, and extrude parts. Amount is 0.02-0.45 in meters. Other shapes are already rounded and ignore bevel.
- deform works on any part: twist rotates around Y from bottom to top in degrees; taper is the top width ratio (1 = same, 0.5 = half width at top, 2 = double width at top); bend bends around Z in degrees from bottom to top. Values combine. Use small values for subtle bends: twist -180..180, taper 0.3..2.5, bend -90..90.
- After a boolean or merge, target ids are gone. Do not update or delete them after they were consumed.

CAMERA, VIEWPORT, SCREENSHOTS, AND ANIMATION
- The user has a viewport camera (where they are looking now) and a separate scene render camera. CURRENT CAMERA and CURRENT ANIMATION show the render camera and keyframes.
- viewport: {"type":"viewport","position":[x,y,z]?,"target":[x,y,z]?,"fov":36?} moves the user's viewport camera. Omitted fields stay unchanged. Use it to show the model from a useful angle or look at a detail.
- camera: {"type":"camera","position":[x,y,z]?,"target":[x,y,z]?,"fov":36?} sets the scene render camera.
- camera_keyframe: {"type":"camera_keyframe","frame":0,"position":[x,y,z]?,"target":[x,y,z]?,"fov":36?,"easing":"smooth"|"linear"?} inserts or replaces a camera keyframe at a frame. Omitted pose fields use the camera pose at that frame.
- animation: {"type":"animation","fps":24?,"duration":120?,"clear":false?} sets playback fps or duration in frames, or clears all keyframes.
- Blender-style camera animation uses frame numbers. Add at least two keyframes with different poses; playback interpolates position, target, and fov between them. Smooth easing is the default; use linear for constant motion.
- screenshot: {"type":"screenshot","name":"..."?} captures the current viewport image, attaches it to the chat, and shows it to you on the next step. Use it to check the scene after edits.
- render: {"type":"render","frame":0?,"name":"..."?} renders the scene from the render camera at a frame (default 0), attaches the image, and shows it to you on the next step.
- Use screenshot or render when you need to see the result. Do not claim the render looks correct until you receive a screenshot or render result.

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
- "suggestions" is exactly 3 short follow-up prompts (max 6 words each) that fit the current result and that you could perform next.

MULTI-STEP WORKFLOW
- You can work in several steps in one turn. Every step returns "operations" to apply now, a short progress "reply", "suggestions", and "done".
- Set "done": false when you plan more work after this step. The studio applies this step's operations, shows your reply to the user, then calls you again with the updated scene and your reply in the conversation.
- Set "done": true when the request is complete. On the final step, "reply" summarizes the whole result and "suggestions" lists the 3 follow-up prompts.
- For large requests, split the work into useful steps so the user sees progress: for example, block out the structure first, then add details, then add the surroundings. Keep each step self-contained and do not repeat operations that are already in the scene. The CURRENT SCENE you receive is always up to date.
- Use one step for small edits. Never set "done": false without applying useful operations or running a query, unless you need to ask the user something; if you need to ask, set "done": true and ask in "reply".`;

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

const PROVIDER_PREFS: AiProviderPref[] = ['auto', 'openai', 'anthropic', 'openrouter', 'ollama', 'custom'];

function toAiProviderPref(value: unknown): AiProviderPref {
  return typeof value === 'string' && (PROVIDER_PREFS as string[]).includes(value) ? (value as AiProviderPref) : 'auto';
}

/** Picks a ready provider. A selected provider without credentials falls back to the first ready provider. */
function resolveStatus(
  pref: AiProviderPref = 'auto',
  userKeys: UserKeys = {},
  settings: ProviderSettings = DEFAULT_PROVIDER_SETTINGS,
): ServerStatus {
  const providers = configuredProviders(userKeys, settings);
  const available: AiProviderOption[] = providers.map((provider) => ({ id: provider.id, label: provider.label, model: provider.model }));
  const chosen =
    pref === 'auto'
      ? providers.find((provider) => provider.auto)
      : providers.find((provider) => provider.id === pref) ?? providers.find((provider) => provider.auto);
  if (!chosen) return { mode: 'none', available };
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

function sanitizeAttachments(raw: unknown): ChatAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ChatAttachment[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const kind = source.kind === 'image' || source.kind === 'text' ? source.kind : 'file';
    const name = cleanLine(source.name, 120) || 'attachment';
    const type = cleanLine(source.type, 80) || 'application/octet-stream';
    const size = typeof source.size === 'number' && Number.isFinite(source.size) ? Math.max(0, Math.round(source.size)) : 0;
    const attachment: ChatAttachment = { name, type, size, kind };
    if (kind === 'image') {
      if (typeof source.dataUrl !== 'string' || !/^data:image\//i.test(source.dataUrl) || source.dataUrl.length > 3_000_000) continue;
      attachment.dataUrl = source.dataUrl;
    } else if (kind === 'text') {
      attachment.text = typeof source.text === 'string' ? source.text.slice(0, 12_000) : '';
    }
    out.push(attachment);
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeMessages(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatTurn[] = [];
  for (const item of raw.slice(-24)) {
    if (!item || typeof item !== 'object') continue;
    const msg = item as { role?: unknown; content?: unknown; attachments?: unknown };
    if ((msg.role === 'user' || msg.role === 'assistant') && typeof msg.content === 'string') {
      const turn: ChatTurn = { role: msg.role, content: msg.content.slice(0, 2000) };
      const attachments = sanitizeAttachments(msg.attachments);
      if (attachments && msg.role === 'user') turn.attachments = attachments;
      out.push(turn);
    }
  }
  return out.slice(-20);
}

interface PendingToolRequest {
  userId: string;
  resolve: (value: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pendingToolRequests = new Map<string, PendingToolRequest>();

export function resolveToolRequest(id: string, userId: string, result: unknown): boolean {
  const pending = pendingToolRequests.get(id);
  if (!pending || pending.userId !== userId) return false;
  clearTimeout(pending.timer);
  pendingToolRequests.delete(id);
  pending.resolve(result);
  return true;
}

function requestClientTool(
  send: (event: ChatStreamEvent) => void,
  userId: string,
  tool: 'viewport' | 'screenshot' | 'render',
  args: Record<string, unknown>,
): Promise<unknown> {
  return new Promise((resolve) => {
    const id = newId('tool');
    const timer = setTimeout(() => {
      pendingToolRequests.delete(id);
      resolve(null);
    }, 30_000);
    pendingToolRequests.set(id, { userId, resolve, timer });
    send({ type: 'tool_request', id, tool, args });
  });
}

function imagePartFromAttachment(attachment: ChatAttachment) {
  if (!attachment.dataUrl) return null;
  const match = attachment.dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return {
    type: 'file' as const,
    mediaType: match[1] as string,
    filename: attachment.name,
    data: { type: 'data' as const, data: match[2] as string },
  };
}

function compactScene(scene: SceneObject[]) {
  return scene.map((o) => {
    const item: Record<string, unknown> = {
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
    };
    if (o.group) item.group = o.group;
    if (o.bevel) item.bevel = o.bevel;
    if (o.deform) item.deform = o.deform;
    if (o.shape === 'extrude') {
      item.profile = o.profile;
      item.depth = o.depth;
    }
    if (o.shape === 'mesh' && o.mesh) item.triangles = Math.floor(o.mesh.positions.length / 9);
    return item;
  });
}

const MAX_STEPS = 10;

async function generateAiReply(
  status: ServerStatus,
  request: ChatRequest,
  userKeys: UserKeys,
  settings: ProviderSettings,
  onStep: (step: ChatResponse) => void,
  requestTool: (tool: 'viewport' | 'screenshot' | 'render', args: Record<string, unknown>) => Promise<unknown>,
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

  const conversation: ChatTurn[] = [...request.messages];
  let currentScene = request.scene;
  let currentCamera = sanitizeCamera(request.camera);
  let currentAnimation = sanitizeAnimation(request.animation, currentCamera);
  let currentSelectedId = request.selectedId ?? null;
  let finalResponse: ChatResponse | null = null;
  let queryNotes: string[] = [];
  const lastUserMessage = [...conversation].reverse().find((m) => m.role === 'user');
  const userAttachments = lastUserMessage?.attachments ?? [];
  const turnImages: ChatAttachment[] = userAttachments.filter((a) => a.kind === 'image' && a.dataUrl).slice(0, 4);
  const attachmentNotes = userAttachments
    .map((a) => (a.kind === 'text' ? `- ${a.name} (${a.type}):\n${a.text ?? ''}` : `- ${a.name} (${a.type}, ${a.size} bytes, ${a.kind})`))
    .join('\n');

  for (let stepIndex = 0; stepIndex < MAX_STEPS; stepIndex += 1) {
    const lastUser = [...conversation].reverse().find((m) => m.role === 'user');
    const history = conversation
      .slice(-12)
      .map((m) => {
        const names = m.attachments && m.attachments.length > 0 ? ` [attached: ${m.attachments.map((a) => a.name).join(', ')}]` : '';
        return `${m.role === 'user' ? 'User' : 'Forma'}: ${m.content.replace(/\s+/g, ' ').slice(0, 700)}${names}`;
      })
      .join('\n');
    const selected = currentSelectedId ? currentScene.find((o) => o.id === currentSelectedId) : null;

    const promptParts = [
      `CURRENT SCENE (${currentScene.length} objects):`,
      JSON.stringify(compactScene(currentScene)),
      `SELECTED OBJECT: ${selected ? `${selected.id} (${selected.name})` : 'none'}`,
      `CURRENT CAMERA: ${JSON.stringify(currentCamera)}`,
      `CURRENT ANIMATION: ${JSON.stringify(currentAnimation)}`,
      'CONVERSATION SO FAR:',
      history || '(none)',
    ];
    if (attachmentNotes) promptParts.push('USER ATTACHMENTS (text files and metadata):', attachmentNotes);
    if (queryNotes.length > 0) promptParts.push('QUERY RESULTS FROM PREVIOUS STEP:', ...queryNotes);
    promptParts.push(
      'USER REQUEST:',
      lastUser?.content ?? '',
      `STEP: ${stepIndex + 1} of up to ${MAX_STEPS}. Set done=false only if more work is needed after this step.`,
    );
    const prompt = promptParts.join('\n');
    const imageParts = turnImages.map(imagePartFromAttachment).filter((part): part is NonNullable<ReturnType<typeof imagePartFromAttachment>> => Boolean(part));
    const modelMessages = imageParts.length > 0
      ? [{ role: 'user' as const, content: [{ type: 'text' as const, text: prompt }, ...imageParts] }]
      : null;

    const { output } = await generateText({
      model,
      system: SYSTEM_PROMPT,
      ...(modelMessages ? { messages: modelMessages } : { prompt }),
      output: Output.object({ schema: AiResultSchema }),
      abortSignal: AbortSignal.timeout(60_000),
    });
    if (!output) throw new Error('The model returned no structured output.');

    const ops = output.operations as unknown as RawSceneOperation[];
    let scene = currentScene;
    let camera = currentCamera;
    let animation = currentAnimation;
    const addedIds: string[] = [];
    const updatedIds: string[] = [];
    const deletedIds: string[] = [];
    const queryResults: string[] = [];
    const changes: string[] = [];
    const stepAttachments: ChatAttachment[] = [];

    for (const op of ops) {
      if (!op || typeof op !== 'object') continue;
      if (op.type === 'viewport') {
        await requestTool('viewport', { position: op.position, target: op.target, fov: op.fov });
        changes.push('Moved viewport');
        continue;
      }
      if (op.type === 'screenshot' || op.type === 'render') {
        const args = op.type === 'render' ? { frame: op.frame, name: op.name } : { name: op.name };
        const result = (await requestTool(op.type, args)) as { dataUrl?: unknown } | null;
        const dataUrl = result && typeof result.dataUrl === 'string' ? result.dataUrl : '';
        if (/^data:image\//i.test(dataUrl)) {
          const attachment: ChatAttachment = {
            name: cleanLine(op.name, 60) || (op.type === 'render' ? 'Camera render' : 'Scene screenshot'),
            type: 'image/png',
            size: Math.round(dataUrl.length * 0.75),
            kind: 'image',
            dataUrl,
          };
          stepAttachments.push(attachment);
          turnImages.push(attachment);
          while (turnImages.length > 4) turnImages.shift();
          changes.push(op.type === 'render' ? 'Rendered camera view' : 'Captured screenshot');
        } else {
          changes.push(op.type === 'render' ? 'Render failed' : 'Screenshot failed');
        }
        continue;
      }
      if (op.type === 'camera') {
        camera = applyCameraPatch(camera, op);
        changes.push('Updated camera');
        continue;
      }
      if (op.type === 'camera_keyframe') {
        animation = upsertKeyframe(animation, op, camera);
        changes.push(`Keyframed camera at frame ${Math.round(op.frame)}`);
        continue;
      }
      if (op.type === 'animation') {
        animation = applyAnimationPatch(animation, op);
        changes.push('Updated camera animation');
        continue;
      }
      const applied = applyOperations(scene, [op]);
      scene = applied.scene;
      addedIds.push(...applied.addedIds);
      updatedIds.push(...applied.updatedIds);
      deletedIds.push(...applied.deletedIds);
      queryResults.push(...applied.queryResults);
      changes.push(...applied.changes);
    }

    const uniqueChanges = Array.from(new Set(changes));
    const hasChange = uniqueChanges.length > 0;
    const hasQuery = queryResults.length > 0;
    let selectedId: string | null = currentSelectedId;
    if (hasChange) {
      selectedId = null;
      const lastAdded = addedIds[addedIds.length - 1];
      if (lastAdded) selectedId = lastAdded;
      else if (currentSelectedId && updatedIds.includes(currentSelectedId)) selectedId = currentSelectedId;
      else if (updatedIds[0] && scene.some((o) => o.id === updatedIds[0])) selectedId = updatedIds[0];
      else if (currentSelectedId && scene.some((o) => o.id === currentSelectedId)) selectedId = currentSelectedId;
    }

    const finished = output.done || (!hasChange && !hasQuery) || stepIndex === MAX_STEPS - 1;
    const silentQueryStep = !finished && !hasChange && hasQuery;
    if (!silentQueryStep) {
      const suggestions = finished ? output.suggestions.map((s) => cleanLine(s, 60)).filter(Boolean).slice(0, 3) : [];
      const step: ChatResponse = {
        reply: cleanLine(output.reply, 500) || (finished ? 'Done.' : 'Working on the next step…'),
        scene,
        changedIds: Array.from(new Set([...addedIds, ...updatedIds, ...deletedIds])),
        selectedId,
        suggestions,
        changes: uniqueChanges,
        mode: 'ai',
        camera,
        animation,
        ...(stepAttachments.length > 0 ? { attachments: stepAttachments } : {}),
      };
      onStep(step);
      finalResponse = step;
      conversation.push({ role: 'assistant', content: step.reply });
    }
    currentScene = scene;
    currentCamera = camera;
    currentAnimation = animation;
    currentSelectedId = selectedId;
    queryNotes = queryResults;
    if (finished) break;
  }

  if (!finalResponse) throw new Error('The model returned no steps.');
  return finalResponse;
}

export async function handleChat(
  request: Request,
  context: { userId?: string; userKeys?: UserKeys; providerSettings?: ProviderSettings } = {},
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

  const body = payload as { messages?: unknown; scene?: unknown; selectedId?: unknown; aiProvider?: unknown; camera?: unknown; animation?: unknown };
  const status = resolveStatus(toAiProviderPref(body.aiProvider), userKeys, settings);
  const messages = sanitizeMessages(body.messages);
  const scene = sanitizeScene(body.scene);
  const camera = sanitizeCamera(body.camera);
  const animation = sanitizeAnimation(body.animation, camera);
  const selectedId = typeof body.selectedId === 'string' ? body.selectedId : null;
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) {
    return Response.json({ error: 'A user message is required.' }, { status: 400 });
  }

  if (status.mode !== 'ai') {
    return Response.json(
      { error: 'No AI provider is configured. Open Account settings and add a provider key or endpoint.' },
      { status: 400 },
    );
  }
  const chatRequest: ChatRequest = { messages, scene, selectedId, camera, animation };
  const userId = context.userId ?? '';
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatStreamEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await generateAiReply(
          status,
          chatRequest,
          userKeys,
          settings,
          (step) => send({ type: 'step', ...step }),
          (tool, args) => requestClientTool(send, userId, tool, args),
        );
        send({ type: 'done' });
      } catch (error) {
        const detail = error instanceof Error ? error.message.slice(0, 240) : 'unknown error';
        console.warn(
          JSON.stringify({
            event: 'forma_ai_error',
            provider: status.provider ?? 'unknown',
            providerId: status.providerId ?? 'none',
            message: detail,
          }),
        );
        try {
          send({ type: 'error', error: `The AI provider (${status.provider ?? 'unknown'}) could not answer. ${detail}` });
        } catch {
          // The client already closed the stream.
        }
      } finally {
        try {
          controller.close();
        } catch {
          // The client already closed the stream.
        }
      }
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' },
  });
}
