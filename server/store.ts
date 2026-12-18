import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type {
  AuthResponse,
  HasKeys,
  KeyProviderId,
  PublicUser,
  PublicWorkspace,
  UserKeys,
  Workspace,
} from '../src/lib/accounts';
import { createStarterWorkspace, sanitizeWorkspace } from '../src/lib/accounts';

export const SESSION_COOKIE = 'forma_session';
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,24}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const MIN_KEY = 10;
const MAX_KEY = 400;
const KEY_PROVIDERS: KeyProviderId[] = ['openai', 'anthropic', 'openrouter', 'custom'];

export interface ApiTokenRecord {
  id: string;
  name: string;
  tokenHash: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface ApiTokenSummary {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface UserRecord {
  id: string;
  username: string;
  usernameKey: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  keys: Record<KeyProviderId, string>;
  workspace: Workspace;
  tokens: ApiTokenRecord[];
}

interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: number;
}

interface Database {
  users: UserRecord[];
  sessions: SessionRecord[];
}

export type Failure = { ok: false; status: number; error: string };

let database: Database | null = null;

function dataFile(): string {
  return resolve(process.env.FORMA_DATA_FILE ?? join(process.cwd(), 'data', 'forma.json'));
}

function loadDatabase(): Database {
  if (database) return database;
  const file = dataFile();
  try {
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<Database>;
      const users = Array.isArray(parsed.users)
        ? parsed.users.filter((user): user is UserRecord => Boolean(user && typeof user === 'object' && typeof user.id === 'string' && typeof user.username === 'string'))
        : [];
      for (const user of users) {
        const storedKeys = (user.keys ?? {}) as Record<string, unknown>;
        user.keys = {
          openai: typeof storedKeys.openai === 'string' ? storedKeys.openai : '',
          anthropic: typeof storedKeys.anthropic === 'string' ? storedKeys.anthropic : '',
          openrouter: typeof storedKeys.openrouter === 'string' ? storedKeys.openrouter : '',
          custom: typeof storedKeys.custom === 'string' ? storedKeys.custom : '',
        };
        user.workspace = sanitizeWorkspace(user.workspace);
        user.tokens = Array.isArray(user.tokens)
          ? user.tokens.filter((token): token is ApiTokenRecord => Boolean(token && typeof token === 'object' && typeof token.id === 'string' && typeof token.tokenHash === 'string' && typeof token.name === 'string')).slice(0, 20)
          : [];
      }
      database = { users, sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [] };
    } else {
      database = { users: [], sessions: [] };
    }
  } catch {
    database = { users: [], sessions: [] };
  }
  pruneSessions(database);
  return database;
}

function persist(): void {
  if (!database) return;
  const file = dataFile();
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(database), { mode: 0o600 });
    renameSync(temp, file);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'forma_store_error',
        message: error instanceof Error ? error.message.slice(0, 160) : 'unknown error',
      }),
    );
  }
}

function pruneSessions(data: Database): void {
  const now = Date.now();
  data.sessions = data.sessions.filter((session) => session.expiresAt > now);
}

function hashPassword(password: string, salt = randomBytes(16).toString('hex')): { salt: string; hash: string } {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  try {
    const candidate = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

function createSession(data: Database, userId: string): string {
  const token = randomBytes(32).toString('base64url');
  data.sessions.push({
    tokenHash: hashToken(token),
    userId,
    expiresAt: Date.now() + SESSION_MAX_AGE * 1000,
  });
  const userSessions = data.sessions.filter((session) => session.userId === userId);
  if (userSessions.length > 12) {
    const oldest = userSessions.sort((a, b) => a.expiresAt - b.expiresAt)[0];
    data.sessions = data.sessions.filter((session) => session !== oldest);
  }
  return token;
}

function fail(status: number, error: string): Failure {
  return { ok: false, status, error };
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) {
      const value = rest.join('=');
      if (!value) return null;
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export function getUserFromRequest(request: Request): UserRecord | null {
  const data = loadDatabase();
  const bearer = bearerToken(request);
  if (bearer) {
    const tokenHash = hashToken(bearer);
    const user = data.users.find((item) => (item.tokens ?? []).some((token) => safeEqualHex(token.tokenHash, tokenHash)));
    if (!user) return null;
    const record = (user.tokens ?? []).find((token) => safeEqualHex(token.tokenHash, tokenHash));
    if (record) {
      const last = record.lastUsedAt ? Date.parse(record.lastUsedAt) : 0;
      if (Date.now() - last > 60_000) {
        record.lastUsedAt = new Date().toISOString();
        persist();
      }
    }
    return user;
  }
  const token = readSessionToken(request);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = data.sessions.find((item) => safeEqualHex(item.tokenHash, tokenHash) && item.expiresAt > Date.now());
  if (!session) return null;
  return data.users.find((user) => user.id === session.userId) ?? null;
}

function tokenSummary(token: ApiTokenRecord): ApiTokenSummary {
  return { id: token.id, name: token.name, createdAt: token.createdAt, ...(token.lastUsedAt ? { lastUsedAt: token.lastUsedAt } : {}) };
}

export function publicTokens(user: UserRecord): ApiTokenSummary[] {
  return (user.tokens ?? []).map(tokenSummary);
}

export function createApiToken(user: UserRecord, nameRaw: unknown): { ok: true; token: string; summary: ApiTokenSummary } | Failure {
  const name = (typeof nameRaw === 'string' ? nameRaw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '') || 'MCP token';
  const tokens = user.tokens ?? [];
  if (tokens.length >= 10) return fail(400, 'You can have at most 10 access tokens.');
  const token = `forma_${randomBytes(24).toString('base64url')}`;
  const record: ApiTokenRecord = {
    id: randomUUID(),
    name,
    tokenHash: hashToken(token),
    createdAt: new Date().toISOString(),
  };
  user.tokens = [...tokens, record];
  persist();
  return { ok: true, token, summary: tokenSummary(record) };
}

export function revokeApiToken(user: UserRecord, idRaw: unknown): { ok: true; tokens: ApiTokenSummary[] } | Failure {
  if (typeof idRaw !== 'string' || !idRaw) return fail(400, 'Token id is required.');
  const tokens = user.tokens ?? [];
  let index = -1;
  for (let i = 0; i < tokens.length; i += 1) {
    const entry = tokens[i];
    if (entry && entry.id === idRaw) { // ubs:ignore -- public token IDs, not secret values
      index = i;
      break;
    }
  }
  if (index < 0) return fail(404, 'Token not found.');
  user.tokens = tokens.filter((_, tokenIndex) => tokenIndex !== index);
  persist();
  return { ok: true, tokens: publicTokens(user) };
}

function publicUser(user: UserRecord): PublicUser {
  return { id: user.id, username: user.username };
}

function hasKeys(user: UserRecord): HasKeys {
  return {
    openai: Boolean(user.keys.openai),
    anthropic: Boolean(user.keys.anthropic),
    openrouter: Boolean(user.keys.openrouter),
    custom: Boolean(user.keys.custom),
  };
}

export function publicWorkspace(user: UserRecord): PublicWorkspace {
  return {
    ...sanitizeWorkspace(user.workspace),
    hasKeys: hasKeys(user),
  };
}

export function authPayload(user: UserRecord): AuthResponse {
  return { user: publicUser(user), workspace: publicWorkspace(user) };
}

export function getUserKeys(user: UserRecord): UserKeys {
  const keys: UserKeys = {};
  for (const provider of KEY_PROVIDERS) {
    if (user.keys[provider]) keys[provider] = user.keys[provider];
  }
  return keys;
}

export function signUp(
  usernameRaw: unknown,
  passwordRaw: unknown,
): { ok: true; user: UserRecord; token: string } | Failure {
  const username = typeof usernameRaw === 'string' ? usernameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : ''; // ubs:ignore -- type check on input, not a secret comparison
  if (!USERNAME_RE.test(username)) {
    return fail(400, 'Username must be 3 to 24 letters, numbers, underscores or dashes.');
  }
  if (password.length < MIN_PASSWORD) return fail(400, 'Password must be at least 8 characters.');
  if (password.length > MAX_PASSWORD) return fail(400, 'Password is too long.');
  const data = loadDatabase();
  const usernameKey = username.toLowerCase();
  if (data.users.some((user) => user.usernameKey === usernameKey)) {
    return fail(409, 'That username is taken.');
  }
  const { salt, hash } = hashPassword(password);
  const user: UserRecord = {
    id: randomUUID(),
    username,
    usernameKey,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
    keys: { openai: '', anthropic: '', openrouter: '', custom: '' },
    workspace: createStarterWorkspace(),
    tokens: [],
  };
  data.users.push(user);
  pruneSessions(data);
  const token = createSession(data, user.id);
  persist();
  return { ok: true, user, token };
}

export function signIn(
  usernameRaw: unknown,
  passwordRaw: unknown,
): { ok: true; user: UserRecord; token: string } | Failure {
  const username = typeof usernameRaw === 'string' ? usernameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : ''; // ubs:ignore -- type check on input, not a secret comparison
  if (!username || !password) return fail(400, 'Enter your username and password.');
  const data = loadDatabase();
  const user = data.users.find((item) => item.usernameKey === username.toLowerCase());
  const valid = user ? verifyPassword(password, user.passwordSalt, user.passwordHash) : false;
  if (!user || !valid) return fail(401, 'Wrong username or password.');
  pruneSessions(data);
  const token = createSession(data, user.id);
  persist();
  return { ok: true, user, token };
}

export function signOut(token: string | null): void {
  if (!token) return;
  const data = loadDatabase();
  const tokenHash = hashToken(token);
  const before = data.sessions.length;
  data.sessions = data.sessions.filter((session) => !safeEqualHex(session.tokenHash, tokenHash));
  if (data.sessions.length !== before) persist();
}

export function updateWorkspace(user: UserRecord, rawWorkspace: unknown): Workspace {
  const workspace = sanitizeWorkspace(rawWorkspace);
  user.workspace = workspace;
  persist();
  return workspace;
}

export function setApiKey(
  user: UserRecord,
  providerRaw: unknown,
  keyRaw: unknown,
): { ok: true; workspace: PublicWorkspace } | Failure {
  if (typeof providerRaw !== 'string' || !(KEY_PROVIDERS as string[]).includes(providerRaw)) return fail(400, 'Unknown AI provider.');
  const provider = providerRaw as KeyProviderId;
  if (keyRaw !== null && keyRaw !== undefined && typeof keyRaw !== 'string') return fail(400, 'Invalid API key.');
  const key = typeof keyRaw === 'string' ? keyRaw.trim() : '';
  if (key) {
    if (key.length < MIN_KEY && provider !== 'custom') return fail(400, 'That key looks too short.');
    if (key.length > MAX_KEY) return fail(400, 'That key is too long.');
    if (/[\u0000-\u001f\u007f\s]/.test(key)) return fail(400, 'Keys cannot contain spaces or control characters.');
  }
  user.keys[provider] = key;
  persist();
  return { ok: true, workspace: publicWorkspace(user) };
}
