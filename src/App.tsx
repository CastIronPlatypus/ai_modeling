import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Circle,
  Crosshair,
  Grid3x3,
  Layers,
  Maximize2,
  Minimize2,
  MousePointer2,
  Move,
  RotateCw,
  Scan,
  Scaling,
  Sun,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { Copilot, type UiMessage } from './components/Copilot';
import { Gallery } from './components/Gallery';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { Viewport, type ViewportHandle } from './components/Viewport';
import type { Account, AccountStore, ModelDoc, StoredMessage } from './lib/accounts';
import {
  MAX_MODELS,
  addAccount,
  addModel,
  greetingMessage,
  loadStore,
  saveStore,
  updateAccount,
  updateModel,
  withActiveAccount,
} from './lib/accounts';
import { downloadBlob, slugify } from './lib/download';
import type { ResolvedTheme, ThemePref } from './lib/theme';
import { applyTheme, resolveTheme, watchSystemTheme } from './lib/theme';
import type {
  AiProviderPref,
  ChatResponse,
  ChatTurn,
  ObjectDraft,
  RenderMode,
  SceneObject,
  ServerStatus,
  ShapeKind,
  Tool,
  Vec3,
} from './scene/types';
import { newId, round } from './scene/utils';

const SHAPE_LABEL: Record<ShapeKind, string> = {
  box: 'Box',
  sphere: 'Sphere',
  cylinder: 'Cylinder',
  cone: 'Cone',
  torus: 'Torus',
  capsule: 'Capsule',
  wedge: 'Wedge',
};

const ADD_COLORS = ['#F26B45', '#3B78C9', '#F2C14E', '#4FA36B', '#7B5EA7', '#E98AA7'];

function uniqueName(names: Set<string>, base: string): string {
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

function createShape(shape: ShapeKind, objects: SceneObject[]): SceneObject {
  const names = new Set(objects.map((o) => o.name));
  const name = uniqueName(names, SHAPE_LABEL[shape]);
  const scale: Vec3 = shape === 'wedge' ? [1.1, 0.7, 1.1] : [1, 1, 1];
  const rotation: Vec3 = shape === 'torus' ? [90, 0, 0] : [0, 0, 0];
  const halfHeight = shape === 'torus' ? 0.06 * scale[2] : 0.5 * scale[1];

  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const obj of objects) {
    const reach = 0.5 * Math.max(Math.abs(obj.scale[0]), Math.abs(obj.scale[1]), Math.abs(obj.scale[2]));
    maxX = Math.max(maxX, obj.position[0] + reach);
    minZ = Math.min(minZ, obj.position[2] - reach);
    maxZ = Math.max(maxZ, obj.position[2] + reach);
  }
  const x = Number.isFinite(maxX) ? maxX + 0.5 * scale[0] + 0.6 : 0;
  const z = Number.isFinite(maxZ) ? (minZ + maxZ) / 2 + 0.9 : 0;

  return {
    id: newId('part'),
    name,
    shape,
    position: [round(x, 2), round(halfHeight + 0.01, 2), round(z, 2)],
    rotation,
    scale,
    color: ADD_COLORS[objects.length % ADD_COLORS.length] ?? '#F26B45',
    roughness: 0.5,
    metalness: 0.06,
    opacity: 1,
    emissive: 0,
  };
}

function projectNameFromPrompt(prompt: string): string {
  const cleaned = prompt
    .trim()
    .replace(/^(?:please\s+)?(?:can you\s+|could you\s+)?(?:start over with|from scratch with|turn this into|turn it into|remake it as|build|create|make|design|model|generate|sculpt|show me|give me)\s+/i, '')
    .replace(/^(?:a|an|the|me|us)\s+/i, '')
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Untitled model';
  const titled = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return titled.length > 34 ? `${titled.slice(0, 33).trim()}…` : titled;
}

export default function App() {
  const [store, setStore] = useState<AccountStore>(() => loadStore());
  const activeAccount = store.accounts.find((account) => account.id === store.activeId) ?? (store.accounts[0] as Account);
  const [activeModelId, setActiveModelId] = useState(() => activeAccount.activeModelId);
  const initialModel = activeAccount.models.find((model) => model.id === activeAccount.activeModelId) ?? (activeAccount.models[0] as ModelDoc);
  const [scene, setScene] = useState<SceneObject[]>(() => initialModel.scene);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [renderMode, setRenderMode] = useState<RenderMode>('studio');
  const [showGrid, setShowGrid] = useState(true);
  const [frameSignal, setFrameSignal] = useState(0);
  const [projectName, setProjectName] = useState(initialModel.name);
  const [messages, setMessages] = useState<UiMessage[]>(() => initialModel.messages as UiMessage[]);
  const [themePref, setThemePref] = useState<ThemePref>(activeAccount.theme);
  const [aiProvider, setAiProvider] = useState<AiProviderPref>(activeAccount.aiProvider);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveTheme(activeAccount.theme));
  const [view, setView] = useState<'studio' | 'gallery'>('studio');
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [sceneOpen, setSceneOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const activeModelIdRef = useRef(activeModelId);
  activeModelIdRef.current = activeModelId;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const storeRef = useRef(store);
  storeRef.current = store;
  const projectNameRef = useRef(projectName);
  projectNameRef.current = projectName;
  const themePrefRef = useRef(themePref);
  themePrefRef.current = themePref;
  const aiProviderRef = useRef(aiProvider);
  aiProviderRef.current = aiProvider;
  const thinkingRef = useRef(false);
  const pastRef = useRef<SceneObject[][]>([]);
  const futureRef = useRef<SceneObject[][]>([]);
  const dragStartRef = useRef<SceneObject[] | null>(null);
  const exportingRef = useRef(false);
  const toastTimer = useRef<number | null>(null);
  const viewportRef = useRef<ViewportHandle>(null);
  const shellRef = useRef<HTMLElement>(null);

  const selectedObject = useMemo(() => scene.find((o) => o.id === selectedId) ?? null, [scene, selectedId]);
  const copilotStatus = useMemo<ServerStatus | null>(() => {
    if (aiProvider === 'local') return { mode: 'local', available: serverStatus?.available };
    return serverStatus;
  }, [aiProvider, serverStatus]);
  const canUndo = historyCounts.past > 0;
  const canRedo = historyCounts.future > 0;
  const shapeCount = useMemo(() => new Set(scene.map((o) => o.shape)).size, [scene]);

  const syncHistory = useCallback(() => {
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
  }, []);

  const activeAccountId = store.activeId;

  // Keep the active account and model in sync with the live studio state.
  useEffect(() => {
    setStore((prev) => {
      let next = updateAccount(prev, activeAccountId, { theme: themePref, aiProvider });
      next = updateModel(next, activeAccountId, activeModelId, {
        name: projectName,
        scene,
        messages: messages as StoredMessage[],
      });
      if (next !== prev) saveStore(next);
      return next;
    });
  }, [activeAccountId, activeModelId, scene, projectName, messages, themePref, aiProvider]);

  // Apply the resolved theme and follow system changes when set to System.
  useEffect(() => {
    const apply = () => {
      const resolved = resolveTheme(themePref);
      setResolvedTheme(resolved);
      applyTheme(resolved);
    };
    apply();
    if (themePref !== 'system') return;
    return watchSystemTheme(apply);
  }, [themePref]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/chat')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<ServerStatus> | null) => {
        if (cancelled) return;
        if (data && (data.mode === 'ai' || data.mode === 'local')) {
          setServerStatus({
            mode: data.mode,
            provider: data.provider,
            providerId: data.providerId,
            model: data.model,
            available: Array.isArray(data.available) ? data.available : undefined,
          });
        } else {
          setServerStatus({ mode: 'local' });
        }
      })
      .catch(() => {
        if (!cancelled) setServerStatus({ mode: 'local' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const commitEdit = useCallback((next: SceneObject[]) => {
    if (thinkingRef.current) return;
    const prev = sceneRef.current;
    if (JSON.stringify(prev) === JSON.stringify(next)) return;
    pastRef.current = [...pastRef.current.slice(-39), prev];
    futureRef.current = [];
    sceneRef.current = next;
    setScene(next);
    syncHistory();
  }, [syncHistory]);

  const applyChatScene = useCallback((next: SceneObject[]) => {
    const prev = sceneRef.current;
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      pastRef.current = [...pastRef.current.slice(-39), prev];
      futureRef.current = [];
    }
    sceneRef.current = next;
    setScene(next);
    syncHistory();
  }, [syncHistory]);

  const undo = useCallback(() => {
    if (thinkingRef.current) return;
    const past = pastRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1] as SceneObject[];
    dragStartRef.current = null;
    pastRef.current = past.slice(0, -1);
    futureRef.current = [...futureRef.current, sceneRef.current];
    sceneRef.current = previous;
    setScene(previous);
    setSelectedId((id) => (id && previous.some((o) => o.id === id) ? id : null));
    syncHistory();
  }, [syncHistory]);

  const redo = useCallback(() => {
    if (thinkingRef.current) return;
    const future = futureRef.current;
    if (future.length === 0) return;
    const next = future[future.length - 1] as SceneObject[];
    dragStartRef.current = null;
    futureRef.current = future.slice(0, -1);
    pastRef.current = [...pastRef.current.slice(-39), sceneRef.current];
    sceneRef.current = next;
    setScene(next);
    setSelectedId((id) => (id && next.some((o) => o.id === id) ? id : null));
    syncHistory();
  }, [syncHistory]);

  const handleDragStart = useCallback(() => {
    if (thinkingRef.current) return;
    dragStartRef.current = sceneRef.current;
  }, []);

  const handleLiveTransform = useCallback((id: string, patch: { position?: Vec3; rotation?: Vec3; scale?: Vec3 }) => {
    if (thinkingRef.current) return;
    const next = sceneRef.current.map((obj) => (obj.id === id ? { ...obj, ...patch } : obj));
    sceneRef.current = next;
    setScene(next);
  }, []);

  const handleDragEnd = useCallback(() => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || thinkingRef.current) return;
    if (JSON.stringify(start) !== JSON.stringify(sceneRef.current)) {
      pastRef.current = [...pastRef.current.slice(-39), start];
      futureRef.current = [];
      syncHistory();
    }
  }, [syncHistory]);

  const handleUpdateObject = useCallback((id: string, patch: Partial<ObjectDraft>) => {
    if (thinkingRef.current) return;
    const next = sceneRef.current.map((obj) => (obj.id === id ? { ...obj, ...patch } : obj));
    commitEdit(next);
  }, [commitEdit]);

  const handleSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id && window.matchMedia('(max-width: 1040px)').matches) setSceneOpen(false);
  }, []);

  const handleAddShape = useCallback((shape: ShapeKind) => {
    if (thinkingRef.current) return;
    if (!selectedObject && selectedRef.current) setSelectedId(null);
    const obj = createShape(shape, sceneRef.current);
    commitEdit([...sceneRef.current, obj]);
    setSelectedId(obj.id);
    setTool('move');
    setFrameSignal((n) => n + 1);
    setSceneOpen(false);
  }, [commitEdit, selectedObject]);

  const handleDeleteObject = useCallback((id: string) => {
    if (thinkingRef.current) return;
    const target = sceneRef.current.find((o) => o.id === id);
    if (!target) return;
    commitEdit(sceneRef.current.filter((o) => o.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  }, [commitEdit]);

  const handleDuplicateObject = useCallback((id: string) => {
    if (thinkingRef.current) return;
    const target = sceneRef.current.find((o) => o.id === id);
    if (!target) return;
    const names = new Set(sceneRef.current.map((o) => o.name));
    const reach = 0.5 * Math.max(Math.abs(target.scale[0]), Math.abs(target.scale[1]), Math.abs(target.scale[2]));
    const copy: SceneObject = {
      ...target,
      id: newId('part'),
      name: uniqueName(names, `${target.name} copy`),
      position: [round(target.position[0] + reach * 2 + 0.35, 2), target.position[1], target.position[2]],
      rotation: [...target.rotation],
      scale: [...target.scale],
    };
    commitEdit([...sceneRef.current, copy]);
    setSelectedId(copy.id);
    setTool('move');
    setFrameSignal((n) => n + 1);
  }, [commitEdit]);

  const resetChat = useCallback(() => {
    if (thinkingRef.current) return;
    setMessages([{ id: 'greeting', role: 'assistant', content: greetingMessage().content }]);
  }, []);

  const snapshotStore = useCallback((currentStore: AccountStore) => {
    let next = updateAccount(currentStore, currentStore.activeId, {
      theme: themePrefRef.current,
      aiProvider: aiProviderRef.current,
    });
    next = updateModel(next, next.activeId, activeModelIdRef.current, {
      name: projectNameRef.current,
      scene: sceneRef.current,
      messages: messagesRef.current as StoredMessage[],
    });
    return next;
  }, []);

  const loadModel = useCallback((model: ModelDoc) => {
    sceneRef.current = model.scene;
    setScene(model.scene);
    projectNameRef.current = model.name;
    setProjectName(model.name);
    messagesRef.current = model.messages as UiMessage[];
    setMessages(model.messages as UiMessage[]);
    activeModelIdRef.current = model.id;
    setActiveModelId(model.id);
    pastRef.current = [];
    futureRef.current = [];
    dragStartRef.current = null;
    syncHistory();
    setSelectedId(null);
    setTool('select');
    setFrameSignal((count) => count + 1);
  }, [syncHistory]);

  const activateAccount = useCallback((nextStore: AccountStore, target: Account, toastText?: string) => {
    storeRef.current = nextStore;
    setStore(nextStore);
    saveStore(nextStore);
    const model = target.models.find((item) => item.id === target.activeModelId) ?? (target.models[0] as ModelDoc);
    if (model) loadModel(model);
    themePrefRef.current = target.theme;
    setThemePref(target.theme);
    aiProviderRef.current = target.aiProvider;
    setAiProvider(target.aiProvider);
    if (toastText) showToast(toastText);
  }, [loadModel, showToast]);

  const handleSwitchAccount = useCallback((id: string) => {
    if (thinkingRef.current) return;
    const currentStore = storeRef.current;
    if (id === currentStore.activeId) return;
    const saved = snapshotStore(currentStore);
    const target = saved.accounts.find((account) => account.id === id);
    if (!target) return;
    activateAccount(withActiveAccount(saved, id), target, `Switched to ${target.name}.`);
  }, [activateAccount, snapshotStore]);

  const handleCreateAccount = useCallback((name: string, email: string) => {
    if (thinkingRef.current) return;
    const cleanName = name.trim().slice(0, 40);
    if (!cleanName) return;
    const saved = snapshotStore(storeRef.current);
    const created = addAccount(saved, cleanName, email.trim().slice(0, 80));
    if (!created) {
      showToast('This browser is at the account limit.');
      return;
    }
    activateAccount(created.store, created.account, `Created account ${created.account.name}.`);
  }, [activateAccount, showToast, snapshotStore]);

  const handleUpdateAccount = useCallback((patch: { name?: string; email?: string; theme?: ThemePref; aiProvider?: AiProviderPref }) => {
    if (thinkingRef.current) return;
    const profile: { name?: string; email?: string } = {};
    if (patch.name !== undefined && patch.name.trim()) profile.name = patch.name.trim().slice(0, 40);
    if (patch.email !== undefined) profile.email = patch.email.trim().slice(0, 80);
    if (profile.name !== undefined || profile.email !== undefined) {
      const saved = snapshotStore(storeRef.current);
      const nextStore = updateAccount(saved, saved.activeId, profile);
      storeRef.current = nextStore;
      setStore(nextStore);
      saveStore(nextStore);
      showToast('Profile saved.');
    }
    if (patch.theme) {
      themePrefRef.current = patch.theme;
      setThemePref(patch.theme);
    }
    if (patch.aiProvider) {
      aiProviderRef.current = patch.aiProvider;
      setAiProvider(patch.aiProvider);
    }
  }, [showToast, snapshotStore]);

  const handleOpenGallery = useCallback(() => {
    if (thinkingRef.current) return;
    setView('gallery');
    setSceneOpen(false);
    setChatOpen(false);
  }, []);

  const handleCloseGallery = useCallback(() => {
    if (thinkingRef.current) return;
    setView('studio');
  }, []);

  const handleOpenModel = useCallback((modelId: string) => {
    if (thinkingRef.current) return;
    const saved = snapshotStore(storeRef.current);
    const account = saved.accounts.find((item) => item.id === saved.activeId);
    const target = account?.models.find((model) => model.id === modelId);
    if (!account || !target) return;
    const nextStore: AccountStore = {
      ...saved,
      accounts: saved.accounts.map((item) => (item.id === account.id ? { ...item, activeModelId: target.id } : item)),
    };
    storeRef.current = nextStore;
    setStore(nextStore);
    saveStore(nextStore);
    loadModel(target);
    setView('studio');
    setSceneOpen(false);
    setChatOpen(false);
  }, [loadModel, snapshotStore]);

  const handleNewModel = useCallback(() => {
    if (thinkingRef.current) return;
    const saved = snapshotStore(storeRef.current);
    const created = addModel(saved, saved.activeId);
    if (!created) {
      showToast(`This account has reached the limit of ${MAX_MODELS} models.`);
      return;
    }
    storeRef.current = created.store;
    setStore(created.store);
    saveStore(created.store);
    loadModel(created.model);
    setView('studio');
    setSceneOpen(false);
    setChatOpen(false);
    showToast('Started a new model.');
  }, [loadModel, showToast, snapshotStore]);

  const sendMessage = useCallback(async (text: string) => {
    const clean = text.trim();
    if (!clean || thinkingRef.current) return;
    const userMessage: UiMessage = { id: newId('msg'), role: 'user', content: clean };
    const history: ChatTurn[] = [...messagesRef.current, userMessage]
      .filter((m) => m.id !== 'greeting')
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMessage]);
    setThinking(true);
    thinkingRef.current = true;
    setChatOpen(false);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history, scene: sceneRef.current, selectedId: selectedRef.current, aiProvider: aiProviderRef.current }),
      });
      if (!res.ok) {
        let detail = 'The studio server refused the request.';
        try {
          const body = (await res.json()) as { error?: unknown };
          if (typeof body.error === 'string') detail = body.error;
        } catch {
          // Keep the default detail.
        }
        throw new Error(detail);
      }
      const data = (await res.json()) as ChatResponse;
      applyChatScene(data.scene);
      setSelectedId(data.selectedId);
      setMessages((prev) => [
        ...prev,
        { id: newId('msg'), role: 'assistant', content: data.reply, changes: data.changes, mode: data.mode, suggestions: data.suggestions },
      ]);
      setServerStatus((prev) => {
        if (data.mode === 'local' && prev?.mode === 'ai') {
          return { ...prev, mode: 'local', provider: undefined, providerId: undefined, model: undefined };
        }
        return prev ?? { mode: data.mode };
      });
      if (data.changes.some((change) => /^(Built|Rebuilt|Added)/.test(change))) setFrameSignal((n) => n + 1);
      if (data.changes.some((change) => /^(Built|Rebuilt)/.test(change))) setProjectName(projectNameFromPrompt(clean));
    } catch (error) {
      const content = error instanceof Error && error.message !== 'Failed to fetch'
        ? error.message
        : 'I could not reach the studio server. Check that it is running, then try again.';
      setMessages((prev) => [
        ...prev,
        { id: newId('msg'), role: 'assistant', content: `Something went wrong: ${content}` },
      ]);
    } finally {
      thinkingRef.current = false;
      setThinking(false);
    }
  }, [applyChatScene]);

  const exportGLB = useCallback(async () => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      await viewportRef.current?.downloadGLB(`${slugify(projectName)}.glb`);
      showToast('GLB export started.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not export the model.');
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }, [projectName, showToast]);

  const exportJSON = useCallback(() => {
    const payload = {
      name: projectName.trim() || 'Untitled model',
      generator: 'Forma AI 3D Studio',
      units: 'meters',
      exportedAt: new Date().toISOString(),
      objects: sceneRef.current,
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `${slugify(projectName)}.json`);
    showToast('Scene JSON downloaded.');
  }, [projectName, showToast]);

  const toggleFullscreen = useCallback(async () => {
    const el = shellRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      showToast('Fullscreen is not available here.');
    }
  }, [showToast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (accountModalOpen) {
        if (event.key === 'Escape') setAccountModalOpen(false);
        return;
      }
      if (view === 'gallery') {
        if (event.key === 'Escape') setView('studio');
        return;
      }
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable));
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && !typing && (key === 'z' || key === 'y')) {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) redo();
        else undo();
        return;
      }
      if (typing || mod || event.altKey) return;

      if (key === 'v' || key === 'g' || key === 'r' || key === 's') {
        if (thinkingRef.current) return;
        event.preventDefault();
        setTool(key === 'v' ? 'select' : key === 'g' ? 'move' : key === 'r' ? 'rotate' : 'scale');
        return;
      }
      if (event.key === 'Escape') {
        setSelectedId(null);
        setTool('select');
        setSceneOpen(false);
        setChatOpen(false);
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedRef.current && !thinkingRef.current) {
        event.preventDefault();
        handleDeleteObject(selectedRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountModalOpen, view, handleDeleteObject, redo, undo]);

  const setQuickTool = (next: Tool) => {
    if (thinkingRef.current) return;
    setTool(next);
  };

  return (
    <div className="app">
      <TopBar
        view={view}
        onBrandClick={view === 'gallery' ? handleCloseGallery : handleOpenGallery}
        projectName={projectName}
        onProjectNameChange={setProjectName}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        onExportGLB={() => { void exportGLB(); }}
        onExportJSON={exportJSON}
        exporting={exporting}
        busy={thinking}
        onToggleScene={() => { setSceneOpen((open) => !open); setChatOpen(false); }}
        onToggleChat={() => { setChatOpen((open) => !open); setSceneOpen(false); }}
        accounts={store.accounts}
        activeAccount={activeAccount}
        onSwitchAccount={handleSwitchAccount}
        onOpenAccountSettings={() => { if (!thinkingRef.current) setAccountModalOpen(true); }}
        themePref={themePref}
        onThemeChange={(pref) => handleUpdateAccount({ theme: pref })}
      />

      {view === 'gallery' ? (
        <Gallery
          models={activeAccount.models}
          activeModelId={activeModelId}
          theme={resolvedTheme}
          busy={thinking}
          onOpenModel={handleOpenModel}
          onNewModel={handleNewModel}
        />
      ) : (
      <div className="workspace">
        <Sidebar
          objects={scene}
          selectedId={selectedId}
          selectedObject={selectedObject}
          disabled={thinking}
          open={sceneOpen}
          onSelect={handleSelect}
          onAddShape={handleAddShape}
          onDelete={handleDeleteObject}
          onDuplicate={handleDuplicateObject}
          onUpdate={handleUpdateObject}
        />

        <main className={`viewport-shell mode-${renderMode}`} ref={shellRef}>
          <Viewport
            ref={viewportRef}
            objects={scene}
            selectedId={selectedId}
            tool={tool}
            renderMode={renderMode}
            theme={resolvedTheme}
            showGrid={showGrid}
            frameSignal={frameSignal}
            onSelect={handleSelect}
            onLiveTransform={handleLiveTransform}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          />

          {scene.length === 0 && (
            <div className="empty-canvas">
              <span className="empty-canvas-icon"><Boxes size={26} /></span>
              <h3>An empty stage</h3>
              <p>Add a shape from the left, or ask Copilot to build something.</p>
            </div>
          )}

          <div className="viewport-toolbar" role="toolbar" aria-label="Transform tools">
            <button type="button" className={tool === 'select' ? 'is-active' : ''} onClick={() => setQuickTool('select')} disabled={thinking} title="Select (V)">
              <MousePointer2 size={15} /><span>Select</span><kbd>V</kbd>
            </button>
            <button type="button" className={tool === 'move' ? 'is-active' : ''} onClick={() => setQuickTool('move')} disabled={thinking} title="Move (G)">
              <Move size={15} /><span>Move</span><kbd>G</kbd>
            </button>
            <button type="button" className={tool === 'rotate' ? 'is-active' : ''} onClick={() => setQuickTool('rotate')} disabled={thinking} title="Rotate (R)">
              <RotateCw size={15} /><span>Rotate</span><kbd>R</kbd>
            </button>
            <button type="button" className={tool === 'scale' ? 'is-active' : ''} onClick={() => setQuickTool('scale')} disabled={thinking} title="Scale (S)">
              <Scaling size={15} /><span>Scale</span><kbd>S</kbd>
            </button>
          </div>

          <div className="viewport-stats">
            <Layers size={13} />
            <span>{scene.length} {scene.length === 1 ? 'part' : 'parts'}</span>
            <i />
            <span>{shapeCount} {shapeCount === 1 ? 'shape' : 'shapes'}</span>
          </div>

          <div className="viewport-hint" aria-hidden="true">
            Drag to orbit <span>·</span> Scroll to zoom <span>·</span> Click to select
          </div>

          <div className="viewport-viewbar" role="toolbar" aria-label="View options">
            <button type="button" className={renderMode === 'studio' ? 'is-active' : ''} onClick={() => setRenderMode('studio')} title="Studio shading" aria-label="Studio shading">
              <Sun size={15} />
            </button>
            <button type="button" className={renderMode === 'clay' ? 'is-active' : ''} onClick={() => setRenderMode('clay')} title="Clay shading" aria-label="Clay shading">
              <Circle size={15} />
            </button>
            <button type="button" className={renderMode === 'wire' ? 'is-active' : ''} onClick={() => setRenderMode('wire')} title="Blueprint wireframe" aria-label="Blueprint wireframe">
              <Scan size={15} />
            </button>
            <span className="viewbar-divider" />
            <button type="button" className={showGrid ? 'is-active' : ''} onClick={() => setShowGrid((value) => !value)} title="Toggle grid" aria-label="Toggle grid">
              <Grid3x3 size={15} />
            </button>
            <button type="button" onClick={() => setFrameSignal((n) => n + 1)} title="Fit model in view" aria-label="Fit model in view">
              <Crosshair size={15} />
            </button>
            <button type="button" onClick={() => { void toggleFullscreen(); }} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'} aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </div>
        </main>

        <Copilot
          messages={messages}
          thinking={thinking}
          status={copilotStatus}
          open={chatOpen}
          onSend={(text) => { void sendMessage(text); }}
          onResetChat={resetChat}
          onClose={() => setChatOpen(false)}
        />

        {(sceneOpen || chatOpen) && (
          <button
            type="button"
            className="drawer-backdrop"
            aria-label="Close open panel"
            onClick={() => { setSceneOpen(false); setChatOpen(false); }}
          />
        )}
      </div>
      )}

      <AccountModal
        open={accountModalOpen}
        accounts={store.accounts}
        activeId={store.activeId}
        serverStatus={serverStatus}
        disabled={thinking}
        onClose={() => setAccountModalOpen(false)}
        onSwitch={handleSwitchAccount}
        onCreate={handleCreateAccount}
        onUpdate={handleUpdateAccount}
      />

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
