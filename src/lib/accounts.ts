import { sanitizeScene } from '../scene/operations';
import { buildStarterScene } from '../scene/presets';
import type { AiProviderPref, SceneObject } from '../scene/types';
import { newId } from '../scene/utils';
import type { ThemePref } from './theme';

export const ACCOUNT_STORAGE_KEY = 'forma.accounts.v1';
export const GREETING = "Hi, I'm Forma. I built a starter rocket for you. Tell me what to change, or describe something new to model.";

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  changes?: string[];
  mode?: 'local' | 'ai';
  suggestions?: string[];
}

export interface Account {
  id: string;
  name: string;
  email: string;
  color: string;
  createdAt: string;
  theme: ThemePref;
  aiProvider: AiProviderPref;
  projectName: string;
  scene: SceneObject[];
  messages: StoredMessage[];
}

export interface AccountStore {
  activeId: string;
  accounts: Account[];
}

const AVATAR_COLORS = ['#E0552E', '#2F6FD6', '#2F8F5B', '#6B4FA3', '#C2557A', '#A97A12'];
const MAX_ACCOUNTS = 12;
const MAX_STORED_MESSAGES = 80;

export function greetingMessage(): StoredMessage {
  return { id: 'greeting', role: 'assistant', content: GREETING };
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const letters = words.slice(0, 2).map((word) => (word[0] ?? '').toUpperCase()).join('');
  return letters || '?';
}

function toThemePref(value: unknown): ThemePref {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

function toAiProvider(value: unknown): AiProviderPref {
  return value === 'local' || value === 'openai' || value === 'anthropic' || value === 'auto' ? value : 'auto';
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
    out.push(message);
  }
  if (out.length === 0) return [greetingMessage()];
  if (out[0]?.role !== 'assistant') out.unshift(greetingMessage());
  return out;
}

function normalizeAccount(raw: unknown, index: number): Account | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const fallbackColor = AVATAR_COLORS[index % AVATAR_COLORS.length] ?? '#E0552E';
  return {
    id: typeof source.id === 'string' && source.id ? source.id.slice(0, 64) : newId('acct'),
    name: typeof source.name === 'string' && source.name.trim() ? source.name.trim().slice(0, 40) : 'Guest',
    email: typeof source.email === 'string' ? source.email.trim().slice(0, 80) : '',
    color: typeof source.color === 'string' && /^#[0-9a-f]{6}$/i.test(source.color) ? source.color : fallbackColor,
    createdAt: typeof source.createdAt === 'string' ? source.createdAt : new Date().toISOString(),
    theme: toThemePref(source.theme),
    aiProvider: toAiProvider(source.aiProvider),
    projectName: typeof source.projectName === 'string' && source.projectName.trim() ? source.projectName.slice(0, 40) : 'Orbit One',
    scene: Array.isArray(source.scene) ? sanitizeScene(source.scene) : buildStarterScene(),
    messages: normalizeMessages(source.messages),
  };
}

function newAccount(name: string, email: string, index: number): Account {
  return {
    id: newId('acct'),
    name,
    email,
    color: AVATAR_COLORS[index % AVATAR_COLORS.length] ?? '#E0552E',
    createdAt: new Date().toISOString(),
    theme: 'system',
    aiProvider: 'auto',
    projectName: 'Orbit One',
    scene: buildStarterScene(),
    messages: [greetingMessage()],
  };
}

/** Reads accounts from this browser. Falls back to a single local Guest account. */
export function loadStore(): AccountStore {
  try {
    const raw = window.localStorage.getItem(ACCOUNT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object') {
        const source = parsed as { activeId?: unknown; accounts?: unknown };
        const accounts: Account[] = [];
        const seen = new Set<string>();
        if (Array.isArray(source.accounts)) {
          for (const item of source.accounts.slice(0, MAX_ACCOUNTS)) {
            const account = normalizeAccount(item, accounts.length);
            if (account && !seen.has(account.id)) {
              seen.add(account.id);
              accounts.push(account);
            }
          }
        }
        if (accounts.length > 0) {
          const first = accounts[0] as Account;
          const activeId = typeof source.activeId === 'string' && accounts.some((a) => a.id === source.activeId) ? source.activeId : first.id;
          return { activeId, accounts };
        }
      }
    }
  } catch {
    // Ignore unreadable storage and start fresh.
  }
  const guest = newAccount('Guest', '', 0);
  return { activeId: guest.id, accounts: [guest] };
}

export function saveStore(store: AccountStore): void {
  try {
    window.localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage can be full or blocked; the studio still works for this session.
  }
}

export function withActiveAccount(store: AccountStore, id: string): AccountStore {
  if (!store.accounts.some((account) => account.id === id)) return store;
  return store.activeId === id ? store : { ...store, activeId: id };
}

export function updateAccount(store: AccountStore, id: string, patch: Partial<Account>): AccountStore {
  if (!store.accounts.some((account) => account.id === id)) return store;
  return {
    ...store,
    accounts: store.accounts.map((account) => (account.id === id ? { ...account, ...patch } : account)),
  };
}

export function addAccount(store: AccountStore, name: string, email: string): { store: AccountStore; account: Account } | null {
  if (store.accounts.length >= MAX_ACCOUNTS) return null;
  const account = newAccount(name, email, store.accounts.length);
  return {
    store: { activeId: account.id, accounts: [...store.accounts, account] },
    account,
  };
}
