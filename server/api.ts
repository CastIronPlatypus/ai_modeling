import { handleChat } from './chat';
import {
  authPayload,
  clearSessionCookie,
  getUserFromRequest,
  getUserKeys,
  publicWorkspace,
  readSessionToken,
  sessionCookie,
  setApiKey,
  signIn,
  signOut,
  signUp,
  updateWorkspace,
} from './store';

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

  if (path === '/api/chat') {
    const user = getUserFromRequest(request);
    if (!user) return json({ error: 'Not signed in.' }, 401);
    return handleChat(request, { userKeys: getUserKeys(user), providerSettings: user.workspace.providerSettings });
  }

  return json({ error: 'Not found.' }, 404);
}
