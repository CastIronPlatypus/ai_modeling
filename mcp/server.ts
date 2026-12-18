import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { applyAnimationPatch, upsertKeyframe } from '../src/scene/camera';
import type { CameraAnimation, CameraSettings, RawSceneOperation } from '../src/scene/types';

const FORMA_URL = (process.env.FORMA_URL ?? 'http://127.0.0.1:5173').replace(/\/+$/, '');
const FORMA_TOKEN = process.env.FORMA_TOKEN?.trim() ?? '';

if (!FORMA_TOKEN) {
  console.error('FORMA_TOKEN is required. Create an MCP token in Forma Account settings, then set FORMA_TOKEN.');
  process.exit(1);
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${FORMA_TOKEN}`);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const response = await fetch(`${FORMA_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { error?: unknown };
      if (typeof body.error === 'string') detail = body.error;
    } catch {
      // Keep the status detail.
    }
    throw new Error(detail);
  }
  return response;
}

async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await api(path, init);
  return (await response.json()) as T;
}

function textResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] };
}

function errorResult(error: unknown) {
  return { isError: true, content: [{ type: 'text' as const, text: error instanceof Error ? error.message : 'Request failed.' }] };
}

interface ModelResponse {
  model: {
    id: string;
    name: string;
    scene: unknown[];
    camera: CameraSettings;
    animation: CameraAnimation;
  };
}

const server = new McpServer({ name: 'forma', version: '1.0.0' });

server.registerTool(
  'list_models',
  {
    title: 'List Forma models',
    description: 'List the signed-in account models with part counts, camera, and animation summary.',
    inputSchema: {},
  },
  async () => {
    try {
      return textResult(await apiJson('/api/models'));
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'get_model',
  {
    title: 'Get a Forma model',
    description: 'Get one model with its full scene, camera, animation, and messages.',
    inputSchema: { model_id: z.string().min(1) },
  },
  async ({ model_id }) => {
    try {
      return textResult(await apiJson(`/api/models/${encodeURIComponent(model_id)}`));
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'create_model',
  {
    title: 'Create a Forma model',
    description: 'Create a new empty model in the signed-in account.',
    inputSchema: { name: z.string().max(40).optional() },
  },
  async ({ name }) => {
    try {
      return textResult(await apiJson('/api/models', { method: 'POST', body: JSON.stringify({ name }) }));
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'delete_model',
  {
    title: 'Delete a Forma model',
    description: 'Delete a model from the signed-in account.',
    inputSchema: { model_id: z.string().min(1) },
  },
  async ({ model_id }) => {
    try {
      return textResult(await apiJson(`/api/models/${encodeURIComponent(model_id)}`, { method: 'DELETE' }));
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'apply_operations',
  {
    title: 'Apply scene operations',
    description:
      'Apply Forma scene operations to a model. Supports clear, add, update, delete, query, boolean, merge, mirror, extrude, group, ungroup, bevel, and deform. Returns changes and query results.',
    inputSchema: {
      model_id: z.string().min(1),
      operations: z.array(z.record(z.string(), z.unknown())).min(1).max(90),
    },
  },
  async ({ model_id, operations }) => {
    try {
      const result = await apiJson(`/api/models/${encodeURIComponent(model_id)}/operations`, {
        method: 'POST',
        body: JSON.stringify({ operations: operations as RawSceneOperation[] }),
      });
      return textResult(result);
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'query_scene',
  {
    title: 'Query a Forma scene',
    description: 'Run a read-only scene query: find, bounds, overlaps, or details.',
    inputSchema: {
      model_id: z.string().min(1),
      kind: z.enum(['find', 'bounds', 'overlaps', 'details']),
      ids: z.array(z.string()).optional(),
      nameContains: z.string().optional(),
      shape: z.string().optional(),
      group: z.string().optional(),
    },
  },
  async ({ model_id, ...query }) => {
    try {
      const result = await apiJson(`/api/models/${encodeURIComponent(model_id)}/operations`, {
        method: 'POST',
        body: JSON.stringify({ operations: [{ type: 'query', ...query }] }),
      });
      return textResult(result);
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'set_camera',
  {
    title: 'Set the render camera',
    description: 'Set the scene render camera position, target, and/or field of view.',
    inputSchema: {
      model_id: z.string().min(1),
      position: z.tuple([z.number(), z.number(), z.number()]).optional(),
      target: z.tuple([z.number(), z.number(), z.number()]).optional(),
      fov: z.number().min(10).max(100).optional(),
    },
  },
  async ({ model_id, ...camera }) => {
    try {
      const result = await apiJson(`/api/models/${encodeURIComponent(model_id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ camera }),
      });
      return textResult(result);
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'set_animation',
  {
    title: 'Set camera animation settings',
    description: 'Set timeline fps or duration in frames, or clear all camera keyframes.',
    inputSchema: {
      model_id: z.string().min(1),
      fps: z.number().min(1).max(60).optional(),
      duration: z.number().min(1).max(3600).optional(),
      clear: z.boolean().optional(),
    },
  },
  async ({ model_id, ...patch }) => {
    try {
      const current = await apiJson<ModelResponse>(`/api/models/${encodeURIComponent(model_id)}`);
      const animation = applyAnimationPatch(current.model.animation, patch);
      const result = await apiJson(`/api/models/${encodeURIComponent(model_id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ animation }),
      });
      return textResult(result);
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'set_camera_keyframe',
  {
    title: 'Set a camera keyframe',
    description: 'Insert or replace a camera keyframe at a frame. Omitted pose fields use the current pose at that frame.',
    inputSchema: {
      model_id: z.string().min(1),
      frame: z.number().min(0).max(3600),
      position: z.tuple([z.number(), z.number(), z.number()]).optional(),
      target: z.tuple([z.number(), z.number(), z.number()]).optional(),
      fov: z.number().min(10).max(100).optional(),
      easing: z.enum(['linear', 'smooth']).optional(),
    },
  },
  async ({ model_id, ...keyframe }) => {
    try {
      const current = await apiJson<ModelResponse>(`/api/models/${encodeURIComponent(model_id)}`);
      const animation = upsertKeyframe(current.model.animation, keyframe, current.model.camera);
      const result = await apiJson(`/api/models/${encodeURIComponent(model_id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ animation }),
      });
      return textResult(result);
    } catch (error) {
      return errorResult(error);
    }
  },
);

server.registerTool(
  'render_model',
  {
    title: 'Render a Forma model',
    description: 'Render the model from its camera at a frame. Saves a PNG and returns the image.',
    inputSchema: {
      model_id: z.string().min(1),
      frame: z.number().min(0).max(3600).optional(),
      width: z.number().min(64).max(1600).optional(),
      height: z.number().min(64).max(1200).optional(),
      output_path: z.string().optional(),
    },
  },
  async ({ model_id, frame = 0, width = 800, height = 600, output_path }) => {
    try {
      const response = await api(
        `/api/models/${encodeURIComponent(model_id)}/render?frame=${encodeURIComponent(String(frame))}&width=${width}&height=${height}`,
      );
      const bytes = new Uint8Array(await response.arrayBuffer());
      const target = resolve(output_path ?? `renders/${model_id}-frame-${Math.round(frame)}.png`);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
      const base64 = Buffer.from(bytes).toString('base64');
      return {
        content: [
          { type: 'text' as const, text: `Saved render to ${target} (${bytes.length} bytes).` },
          { type: 'image' as const, data: base64, mimeType: 'image/png' },
        ],
      };
    } catch (error) {
      return errorResult(error);
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
