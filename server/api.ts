import { handleChat, resolveToolRequest } from './chat';
import { renderModelPng } from './render';
import {
  authPayload,
  clearSessionCookie,
  createApiToken,
  getUserFromRequest,
  getUserKeys,
  publicTokens,
  publicWorkspace,
  readSessionToken,
  revokeApiToken,
  sessionCookie,
  setApiKey,
  signIn,
  signOut,
  signUp,
  updateWorkspace,
} from './store';
import { addModel, deleteModel, updateModel } from '../src/lib/accounts';
import { applyOperations } from '../src/scene/operations';
import { sanitizeAnimation, sanitizeCamera } from '../src/scene/camera';
import type { RawSceneOperation } from '../src/scene/types';

const NO_STORE = { 'cache-control': 'no-store' };

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function authResponse(payload: ReturnType<typeof authPayload>, token: string): Response {
  return json(payload, 200, { 'set-cookie': sessionCookie(token) });
}

function modelSummary(model: { id: string; name: string; scene: unknown[]; updatedAt: string; camera: unknown; animation: unknown }) {
  return {
    id: model.id,
    name: model.name,
    parts: model.scene.length,
    updatedAt: model.updatedAt,
    camera: model.camera,
    animation: model.animation,
  };
}

export async function handleApi(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith('/api/')) return null;

  if (path === '/api/health') {
    return request.method === 'GET' ? json({ ok: true }) : json({ error: 'Method not allowed.' }, 405);
  }

  if (path === '/api/auth/signup') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    const body = (await readJson(request)) as { username?: unknown; password?: unknown } | null;
    if (!body) return json({ error: 'Invalid request body.' }, 400);
    const result = signUp(body.username, body.password);
    if (!result.ok) return json({ error: result.error }, result.status);
    return authResponse(authPayload(result.user), result.token);
  }

  if (path === '/api/auth/login') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    const body = (await readJson(request)) as { username?: unknown; password?: unknown } | null;
    if (!body) return json({ error: 'Invalid request body.' }, 400);
    const result = signIn(body.username, body.password);
    if (!result.ok) return json({ error: result.error }, result.status);
    return authResponse(authPayload(result.user), result.token);
  }

  if (path === '/api/auth/logout') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    signOut(readSessionToken(request));
    return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie() });
  }

  if (path === '/api/auth/me') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    return json(authPayload(user));
  }

  if (path === '/api/workspace') {
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    if (request.method === 'GET') return json({ workspace: publicWorkspace(user) });
    if (request.method === 'PUT') {
      const body = await readJson(request);
      if (!body || typeof body !== 'object') return json({ error: 'Invalid request body.' }, 400);
      updateWorkspace(user, body);
      return json({ workspace: publicWorkspace(user) });
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  if (path === '/api/workspace/keys') {
    if (request.method !== 'PUT') return json({ error: 'Method not allowed.' }, 405);
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    const body = (await readJson(request)) as { provider?: unknown; key?: unknown } | null;
    if (!body) return json({ error: 'Invalid request body.' }, 400);
    const result = setApiKey(user, body.provider, body.key);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ workspace: result.workspace });
  }

  if (path === '/api/account/tokens') {
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    if (request.method === 'GET') return json({ tokens: publicTokens(user) });
    if (request.method === 'POST') {
      const body = (await readJson(request)) as { name?: unknown } | null;
      const result = createApiToken(user, body?.name);
      if (!result.ok) return json({ error: result.error }, result.status);
      return json({ token: result.token, summary: result.summary, tokens: publicTokens(user) });
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  if (path.startsWith('/api/account/tokens/')) {
    if (request.method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405);
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    const id = decodeURIComponent(path.slice('/api/account/tokens/'.length));
    const result = revokeApiToken(user, id);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ tokens: result.tokens });
  }

  if (path === '/api/chat/tool-result') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    const body = (await readJson(request)) as { id?: unknown; result?: unknown } | null;
    if (!body || typeof body.id !== 'string') return json({ error: 'Invalid tool result.' }, 400);
    const ok = resolveToolRequest(body.id, user.id, body.result);
    return ok ? json({ ok: true }) : json({ error: 'Tool request not found.' }, 404);
  }

  if (path === '/api/chat') {
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    return handleChat(request, {
      userId: user.id,
      userKeys: getUserKeys(user),
      providerSettings: user.workspace.providerSettings,
    });
  }

  if (path === '/api/models') {
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    if (request.method === 'GET') {
      return json({ models: user.workspace.models.map(modelSummary) });
    }
    if (request.method === 'POST') {
      const body = (await readJson(request)) as { name?: unknown } | null;
      const created = addModel(user.workspace);
      if (!created) return json({ error: 'You have reached the model limit.' }, 400);
      let workspace = created.workspace;
      if (typeof body?.name === 'string' && body.name.trim()) {
        workspace = updateModel(workspace, created.model.id, { name: body.name.trim().slice(0, 40) });
      }
      updateWorkspace(user, workspace);
      const model = user.workspace.models.find((item) => item.id === created.model.id);
      return json({ model }, 201);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  if (path.startsWith('/api/models/')) {
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    const rest = path.slice('/api/models/'.length);
    const segments = rest.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
    const modelId = segments[0] ?? '';
    const action = segments[1] ?? '';
    const model = user.workspace.models.find((item) => item.id === modelId);
    if (!model) return json({ error: 'Model not found.' }, 404);

    if (!action) {
      if (request.method === 'GET') return json({ model });
      if (request.method === 'PATCH') {
        const body = (await readJson(request)) as { name?: unknown; camera?: unknown; animation?: unknown } | null;
        if (!body) return json({ error: 'Invalid request body.' }, 400);
        const patch: { name?: string; camera?: ReturnType<typeof sanitizeCamera>; animation?: ReturnType<typeof sanitizeAnimation> } = {};
        if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 40);
        const camera = body.camera !== undefined ? sanitizeCamera(body.camera, model.camera) : model.camera;
        if (body.camera !== undefined) patch.camera = camera;
        if (body.animation !== undefined) patch.animation = sanitizeAnimation(body.animation, camera);
        const workspace = updateModel(user.workspace, modelId, patch);
        updateWorkspace(user, workspace);
        return json({ model: user.workspace.models.find((item) => item.id === modelId) });
      }
      if (request.method === 'DELETE') {
        const result = deleteModel(user.workspace, modelId);
        if (!result) return json({ error: 'Model not found.' }, 404);
        updateWorkspace(user, result.workspace);
        return json({ ok: true });
      }
      return json({ error: 'Method not allowed.' }, 405);
    }

    if (action === 'operations') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      const body = (await readJson(request)) as { operations?: unknown } | null;
      if (!body || !Array.isArray(body.operations)) return json({ error: 'operations must be an array.' }, 400);
      const applied = applyOperations(model.scene, body.operations as RawSceneOperation[]);
      const workspace = updateModel(user.workspace, modelId, { scene: applied.scene });
      updateWorkspace(user, workspace);
      const updated = user.workspace.models.find((item) => item.id === modelId);
      return json({
        model: updated,
        changes: applied.changes,
        queryResults: applied.queryResults,
        addedIds: applied.addedIds,
        updatedIds: applied.updatedIds,
        deletedIds: applied.deletedIds,
      });
    }

    if (action === 'render') {
      if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      const payload = request.method === 'POST' ? ((await readJson(request)) as { frame?: unknown; width?: unknown; height?: unknown } | null) : null;
      const frameRaw = payload?.frame ?? url.searchParams.get('frame');
      const widthRaw = payload?.width ?? url.searchParams.get('width');
      const heightRaw = payload?.height ?? url.searchParams.get('height');
      const frame = typeof frameRaw === 'number' ? frameRaw : typeof frameRaw === 'string' && frameRaw.trim() ? Number(frameRaw) : 0;
      const width = typeof widthRaw === 'number' ? widthRaw : typeof widthRaw === 'string' && widthRaw.trim() ? Number(widthRaw) : 800;
      const height = typeof heightRaw === 'number' ? heightRaw : typeof heightRaw === 'string' && heightRaw.trim() ? Number(heightRaw) : 600;
      const png = renderModelPng(model, Number.isFinite(frame) ? frame : 0, Number.isFinite(width) ? width : 800, Number.isFinite(height) ? height : 600);
      const pngBody = png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer;
      return new Response(pngBody, {
        status: 200,
        headers: { 'content-type': 'image/png', 'cache-control': 'no-store' },
      });
    }

    return json({ error: 'Not found.' }, 404);
  }

  return json({ error: 'Not found.' }, 404);
}
