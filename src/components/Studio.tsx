import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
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
import { AccountModal } from './AccountModal';
import { CameraPanel } from './CameraPanel';
import { Copilot, type UiMessage } from './Copilot';
import { Gallery } from './Gallery';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { Viewport, type ViewportHandle } from './Viewport';
import type {
  KeyProviderId,
  ModelDoc,
  ProviderSettings,
  PublicUser,
  PublicWorkspace,
  StoredMessage,
} from '../lib/accounts';
import {
  MAX_MODELS,
  addModel,
  deleteModel,
  greetingMessage,
  updateModel,
} from '../lib/accounts';
import { downloadBlob, slugify } from '../lib/download';
import { exportOBJ, exportSTL, exportUSDA } from '../lib/exporters';
import type { ResolvedTheme, ThemePref } from '../lib/theme';
import { applyTheme, resolveTheme, watchSystemTheme } from '../lib/theme';
import {
  DEFAULT_ANIMATION,
  DEFAULT_CAMERA,
  applyAnimationPatch,
  applyCameraPatch,
  cameraAtFrame,
  upsertKeyframe,
} from '../scene/camera';
import type {
  AiProviderPref,
  CameraAnimation,
  CameraSettings,
  ChatAttachment,
  ChatResponse,
  ChatStreamEvent,
  ChatTurn,
  ObjectDraft,
  RenderMode,
  SceneObject,
  ServerStatus,
  ShapeKind,
  Tool,
  Vec3,
} from '../scene/types';
import { newId, round } from '../scene/utils';

interface StudioProps {
  user: PublicUser;
  initialWorkspace: PublicWorkspace;
  onLogout: () => Promise<void> | void;
}

function workspacePayload(workspace: PublicWorkspace) {
  return {
    models: workspace.models,
    activeModelId: workspace.activeModelId,
    theme: workspace.theme,
    aiProvider: workspace.aiProvider,
    providerSettings: workspace.providerSettings,
  };
}

type PanelSide = 'left' | 'right';

const PANEL_DEFAULTS: Record<PanelSide, number> = { left: 268, right: 396 };
const PANEL_LIMITS: Record<PanelSide, { min: number; max: number }> = {
  left: { min: 200, max: 440 },
  right: { min: 280, max: 600 },
};
const MIN_STAGE_WIDTH = 320;
const PANEL_STORAGE_KEY = 'forma.panelWidths.v1';

function clampPanelWidth(side: PanelSide, value: number, otherWidth = 0): number {
  const viewport = typeof window === 'undefined' ? 1440 : window.innerWidth;
  const limits = PANEL_LIMITS[side];
  const available = viewport - otherWidth - MIN_STAGE_WIDTH;
  const max = Math.max(limits.min, Math.min(limits.max, available));
  return Math.round(Math.min(max, Math.max(limits.min, value)));
}

function readStoredPanelWidths(): { left: number; right: number } {
  const fallback = { ...PANEL_DEFAULTS };
  try {
    const raw = window.localStorage.getItem(PANEL_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { left?: unknown; right?: unknown };
    const left = clampPanelWidth('left', typeof parsed.left === 'number' && Number.isFinite(parsed.left) ? parsed.left : PANEL_DEFAULTS.left);
    const right = clampPanelWidth(
      'right',
      typeof parsed.right === 'number' && Number.isFinite(parsed.right) ? parsed.right : PANEL_DEFAULTS.right,
      left,
    );
    return { left, right };
  } catch {
    return fallback;
  }
}

interface PanelResizerProps {
  side: PanelSide;
  width: number;
  resizing: boolean;
  onStart: (side: PanelSide, event: ReactPointerEvent<HTMLDivElement>) => void;
  onMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onEnd: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onNudge: (side: PanelSide, direction: number) => void;
  onReset: (side: PanelSide) => void;
}

function PanelResizer({ side, width, resizing, onStart, onMove, onEnd, onNudge, onReset }: PanelResizerProps) {
  const label = side === 'left' ? 'Resize scene panel' : 'Resize copilot panel';
  const limits = PANEL_LIMITS[side];
  return (
    <div
      className={`panel-resizer panel-resizer-${side} ${resizing ? 'is-dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize. Double-click to reset."
      onPointerDown={(event) => onStart(side, event)}
      onPointerMove={onMove}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
      onDoubleClick={() => onReset(side)}
      onKeyDown={(event: ReactKeyboardEvent<HTMLDivElement>) => {
        const grow = side === 'left' ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
        const shrink = side === 'left' ? event.key === 'ArrowLeft' : event.key === 'ArrowRight';
        if (grow || shrink) {
          event.preventDefault();
          onNudge(side, grow ? 1 : -1);
        }
      }}
    />
  );
}

const SHAPE_LABEL: Record<ShapeKind, string> = {
  box: 'Box',
  sphere: 'Sphere',
  cylinder: 'Cylinder',
  cone: 'Cone',
  torus: 'Torus',
  capsule: 'Capsule',
  wedge: 'Wedge',
  extrude: 'Extrusion',
  mesh: 'Mesh',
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

export function Studio({ user, initialWorkspace, onLogout }: StudioProps) {
  const [workspace, setWorkspace] = useState<PublicWorkspace>(initialWorkspace);
  const initialModel = initialWorkspace.models.find((model) => model.id === initialWorkspace.activeModelId) ?? initialWorkspace.models[0] ?? null;
  const [scene, setScene] = useState<SceneObject[]>(() => initialModel?.scene ?? []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [renderMode, setRenderMode] = useState<RenderMode>('studio');
  const [showGrid, setShowGrid] = useState(true);
  const [frameSignal, setFrameSignal] = useState(0);
  const [projectName, setProjectName] = useState(initialModel?.name ?? 'Untitled model');
  const [messages, setMessages] = useState<UiMessage[]>(() => (initialModel?.messages ?? []) as UiMessage[]);
  const [camera, setCamera] = useState<CameraSettings>(() => initialModel?.camera ?? { ...DEFAULT_CAMERA, position: [...DEFAULT_CAMERA.position], target: [...DEFAULT_CAMERA.target] });
  const [animation, setAnimation] = useState<CameraAnimation>(() => initialModel?.animation ?? { ...DEFAULT_ANIMATION, keyframes: [] });
  const [activeFrame, setActiveFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [cameraView, setCameraView] = useState(false);
  const [showCamera, setShowCamera] = useState(() => initialModel?.showCamera !== false);
  const [cameraSelected, setCameraSelected] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveTheme(initialWorkspace.theme));
  const [view, setView] = useState<'studio' | 'gallery'>(() => (initialModel ? 'studio' : 'gallery'));
  const [panelWidths, setPanelWidths] = useState(readStoredPanelWidths);
  const [resizingPanel, setResizingPanel] = useState<PanelSide | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [sceneOpen, setSceneOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const cameraSelectedRef = useRef(cameraSelected);
  cameraSelectedRef.current = cameraSelected;
  const showCameraRef = useRef(showCamera);
  showCameraRef.current = showCamera;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const animationRef = useRef(animation);
  animationRef.current = animation;
  const activeFrameRef = useRef(activeFrame);
  activeFrameRef.current = activeFrame;
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const projectNameRef = useRef(projectName);
  projectNameRef.current = projectName;
  const thinkingRef = useRef(false);
  const pastRef = useRef<SceneObject[][]>([]);
  const futureRef = useRef<SceneObject[][]>([]);
  const dragStartRef = useRef<SceneObject[] | null>(null);
  const exportingRef = useRef(false);
  const toastTimer = useRef<number | null>(null);
  const viewportRef = useRef<ViewportHandle>(null);
  const shellRef = useRef<HTMLElement>(null);
  const lastSavedRef = useRef(JSON.stringify(workspacePayload(initialWorkspace)));
  const lastSavedSettingsRef = useRef(JSON.stringify(initialWorkspace.providerSettings));
  const saveTimerRef = useRef<number | null>(null);
  const resizeDragRef = useRef<{ side: PanelSide; startX: number; startWidth: number } | null>(null);

  const selectedObject = useMemo(() => scene.find((o) => o.id === selectedId) ?? null, [scene, selectedId]);
  const canUndo = historyCounts.past > 0;
  const canRedo = historyCounts.future > 0;
  const shapeCount = useMemo(() => new Set(scene.map((o) => o.shape)).size, [scene]);
  const themePref = workspace.theme;
  const aiProvider = workspace.aiProvider;

  const syncHistory = useCallback(() => {
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
  }, []);

  // Keep the active model in the workspace in sync with the live studio state.
  useEffect(() => {
    setWorkspace((prev) => {
      const active = prev.models.find((model) => model.id === prev.activeModelId);
      if (!active) return prev;
      if (active.name === projectName && active.scene === scene && active.messages === (messages as StoredMessage[]) && active.camera === camera && active.animation === animation && active.showCamera === showCamera) return prev;
      return updateModel(prev, prev.activeModelId, {
        name: projectName,
        scene,
        messages: messages as StoredMessage[],
        camera,
        animation,
        showCamera,
      });
    });
  }, [scene, projectName, messages, camera, animation, showCamera]);

  // Merge the live studio state into the workspace. Returns the current workspace when nothing changed.
  const commitLive = useCallback((): PublicWorkspace => {
    const current = workspaceRef.current;
    const activeId = current.activeModelId;
    const model = current.models.find((item) => item.id === activeId);
    if (!model) return current;
    if (model.name === projectNameRef.current && model.scene === sceneRef.current && model.messages === messagesRef.current && model.camera === cameraRef.current && model.animation === animationRef.current && model.showCamera === showCameraRef.current) {
      return current;
    }
    const next = updateModel(current, activeId, {
      name: projectNameRef.current,
      scene: sceneRef.current,
      messages: messagesRef.current as StoredMessage[],
      camera: cameraRef.current,
      animation: animationRef.current,
      showCamera: showCameraRef.current,
    });
    workspaceRef.current = next;
    setWorkspace(next);
    return next;
  }, []);

  const applyWorkspace = useCallback((next: PublicWorkspace) => {
    workspaceRef.current = next;
    setWorkspace(next);
  }, []);

  const saveWorkspaceNow = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const current = commitLive();
    const serialized = JSON.stringify(workspacePayload(current));
    if (serialized === lastSavedRef.current) return;
    lastSavedRef.current = serialized;
    try {
      const res = await fetch('/api/workspace', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: serialized,
      });
      if (!res.ok) {
        lastSavedRef.current = '';
        return;
      }
      const savedSettings = JSON.stringify(current.providerSettings);
      if (savedSettings !== lastSavedSettingsRef.current) {
        lastSavedSettingsRef.current = savedSettings;
        setSettingsVersion((value) => value + 1);
      }
    } catch {
      lastSavedRef.current = '';
    }
  }, [commitLive]);

  // Save workspace edits to the account after a short pause.
  useEffect(() => {
    if (JSON.stringify(workspacePayload(workspace)) === lastSavedRef.current) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void saveWorkspaceNow();
    }, 450);
  }, [workspace, saveWorkspaceNow]);

  // Try to save pending changes when the tab closes.
  useEffect(() => {
    const flush = () => {
      const current = commitLive();
      const serialized = JSON.stringify(workspacePayload(current));
      if (serialized === lastSavedRef.current) return;
      lastSavedRef.current = serialized;
      fetch('/api/workspace', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: serialized,
        keepalive: true,
      }).catch(() => {
        // The next edit retries the save.
      });
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [commitLive]);

  // Apply the account theme and follow system changes when set to System.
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
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
  }, []);

  // Ask the server which AI mode applies to this account and provider choice.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/chat?provider=${encodeURIComponent(aiProvider)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<ServerStatus> | null) => {
        if (cancelled) return;
        if (data && (data.mode === 'ai' || data.mode === 'none')) {
          setServerStatus({
            mode: data.mode,
            provider: data.provider,
            providerId: data.providerId,
            model: data.model,
            available: Array.isArray(data.available) ? data.available : undefined,
          });
        } else {
          setServerStatus({ mode: 'none' });
        }
      })
      .catch(() => {
        if (!cancelled) setServerStatus((prev) => prev ?? { mode: 'none' });
      });
    return () => {
      cancelled = true;
    };
  }, [aiProvider, workspace.hasKeys, settingsVersion]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Remember side panel widths in this browser and keep them inside the window.
  useEffect(() => {
    try {
      window.localStorage.setItem(PANEL_STORAGE_KEY, JSON.stringify(panelWidths));
    } catch {
      // Private mode may block storage; resizing still works for this visit.
    }
  }, [panelWidths]);

  useEffect(() => {
    const onWindowResize = () => {
      setPanelWidths((prev) => {
        const left = clampPanelWidth('left', prev.left, prev.right);
        const right = clampPanelWidth('right', prev.right, left);
        return left === prev.left && right === prev.right ? prev : { left, right };
      });
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, []);

  useEffect(() => () => document.body.classList.remove('is-resizing-panels'), []);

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
    setCameraSelected(false);
    if (id && window.matchMedia('(max-width: 1040px)').matches) setSceneOpen(false);
  }, []);

  const handleSelectCamera = useCallback(() => {
    if (thinkingRef.current) return;
    setSelectedId(null);
    setCameraSelected(true);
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

  const handleDeleteCamera = useCallback(() => {
    if (thinkingRef.current) return;
    showCameraRef.current = false;
    setShowCamera(false);
    setCameraSelected(false);
    showToast('Camera deleted. Use Show camera in the Camera panel to restore it.');
  }, [showToast]);

  const handleShowCamera = useCallback(() => {
    showCameraRef.current = true;
    setShowCamera(true);
  }, []);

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

  const loadModel = useCallback((model: ModelDoc) => {
    sceneRef.current = model.scene;
    setScene(model.scene);
    projectNameRef.current = model.name;
    setProjectName(model.name);
    messagesRef.current = model.messages as UiMessage[];
    setMessages(model.messages as UiMessage[]);
    cameraRef.current = model.camera;
    setCamera(model.camera);
    animationRef.current = model.animation;
    setAnimation(model.animation);
    activeFrameRef.current = 0;
    setActiveFrame(0);
    setPlaying(false);
    setCameraView(false);
    const show = model.showCamera !== false;
    showCameraRef.current = show;
    setShowCamera(show);
    setCameraSelected(false);
    pastRef.current = [];
    futureRef.current = [];
    dragStartRef.current = null;
    syncHistory();
    setSelectedId(null);
    setTool('select');
    setFrameSignal((count) => count + 1);
  }, [syncHistory]);

  const clearModel = useCallback(() => {
    sceneRef.current = [];
    setScene([]);
    projectNameRef.current = 'Untitled model';
    setProjectName('Untitled model');
    messagesRef.current = [];
    setMessages([]);
    const resetCamera = { ...DEFAULT_CAMERA, position: [...DEFAULT_CAMERA.position] as Vec3, target: [...DEFAULT_CAMERA.target] as Vec3 };
    const resetAnimation = { ...DEFAULT_ANIMATION, keyframes: [] };
    cameraRef.current = resetCamera;
    setCamera(resetCamera);
    animationRef.current = resetAnimation;
    setAnimation(resetAnimation);
    activeFrameRef.current = 0;
    setActiveFrame(0);
    setPlaying(false);
    setCameraView(false);
    showCameraRef.current = true;
    setShowCamera(true);
    setCameraSelected(false);
    pastRef.current = [];
    futureRef.current = [];
    dragStartRef.current = null;
    syncHistory();
    setSelectedId(null);
    setTool('select');
  }, [syncHistory]);

  const handleUpdateSettings = useCallback(
    (patch: { theme?: ThemePref; aiProvider?: AiProviderPref; providerSettings?: Partial<ProviderSettings> }) => {
      if (patch.theme) {
        setWorkspace((prev) => ({ ...prev, theme: patch.theme as ThemePref }));
      }
      if (patch.aiProvider) {
        setWorkspace((prev) => ({ ...prev, aiProvider: patch.aiProvider as AiProviderPref }));
      }
      if (patch.providerSettings) {
        const settingsPatch = patch.providerSettings;
        setWorkspace((prev) => ({ ...prev, providerSettings: { ...prev.providerSettings, ...settingsPatch } }));
      }
    },
    [],
  );

  const handleSaveKey = useCallback(async (provider: KeyProviderId, key: string | null): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/workspace/keys', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider, key }),
      });
      const data = (await res.json().catch(() => null)) as { workspace?: PublicWorkspace; error?: string } | null;
      if (!res.ok || !data?.workspace) {
        return { ok: false, error: data?.error ?? 'Could not save the key.' };
      }
      const hasKeys = data.workspace.hasKeys;
      setWorkspace((prev) => ({ ...prev, hasKeys }));
      showToast(key ? 'API key saved.' : 'API key removed.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not reach the studio server.' };
    }
  }, [showToast]);

  const handleOpenGallery = useCallback(() => {
    if (thinkingRef.current) return;
    setView('gallery');
    setSceneOpen(false);
    setChatOpen(false);
  }, []);

  const handleCloseGallery = useCallback(() => {
    if (thinkingRef.current || workspaceRef.current.models.length === 0) return;
    setView('studio');
  }, []);

  const handleOpenModel = useCallback((modelId: string) => {
    if (thinkingRef.current) return;
    const live = commitLive();
    const target = live.models.find((model) => model.id === modelId);
    if (!target) return;
    applyWorkspace({ ...live, activeModelId: target.id });
    loadModel(target);
    setView('studio');
    setSceneOpen(false);
    setChatOpen(false);
  }, [applyWorkspace, commitLive, loadModel]);

  const handleNewModel = useCallback(() => {
    if (thinkingRef.current) return;
    const live = commitLive();
    const created = addModel(live);
    if (!created) {
      showToast(`You have reached the limit of ${MAX_MODELS} models.`);
      return;
    }
    applyWorkspace(created.workspace);
    loadModel(created.model);
    setView('studio');
    setSceneOpen(false);
    setChatOpen(false);
    showToast('Started a new model.');
  }, [applyWorkspace, commitLive, loadModel, showToast]);

  const handleDeleteModel = useCallback((modelId: string) => {
    if (thinkingRef.current) return;
    const live = commitLive();
    const result = deleteModel(live, modelId);
    if (!result) return;
    const removedActive = live.activeModelId === modelId;
    applyWorkspace(result.workspace);
    if (removedActive) {
      const next = result.workspace.models.find((model) => model.id === result.workspace.activeModelId) ?? result.workspace.models[0];
      if (next) loadModel(next);
      else clearModel();
    }
    showToast(`Deleted ${result.removed.name}.`);
  }, [applyWorkspace, clearModel, commitLive, loadModel, showToast]);

  const handleLogout = useCallback(async () => {
    if (thinkingRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const current = commitLive();
    const serialized = JSON.stringify(workspacePayload(current));
    if (serialized !== lastSavedRef.current) {
      lastSavedRef.current = serialized;
      try {
        await fetch('/api/workspace', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: serialized,
        });
      } catch {
        // Sign out even when the save fails.
      }
    }
    await onLogout();
  }, [commitLive, onLogout]);

  const displayCamera = useMemo(() => cameraAtFrame(animation, activeFrame, camera), [animation, activeFrame, camera]);

  useEffect(() => {
    if (!playing) return;
    if (animation.keyframes.length < 2) {
      setPlaying(false);
      return;
    }
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      acc += dt * animation.fps;
      if (acc >= 1) {
        const steps = Math.floor(acc);
        acc -= steps;
        setActiveFrame((frame) => (frame + steps) % (animation.duration + 1));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, animation.fps, animation.duration, animation.keyframes.length]);

  const handleCameraChange = useCallback((patch: { position?: Vec3; target?: Vec3; fov?: number }) => {
    const next = applyCameraPatch(cameraRef.current, patch);
    cameraRef.current = next;
    setCamera(next);
    if (animationRef.current.keyframes.length > 0) {
      const nextAnimation = upsertKeyframe(animationRef.current, { frame: activeFrameRef.current, ...patch }, next);
      animationRef.current = nextAnimation;
      setAnimation(nextAnimation);
    }
  }, []);

  const handleAnimationSettings = useCallback((patch: { fps?: number; duration?: number }) => {
    const next = applyAnimationPatch(animationRef.current, patch);
    animationRef.current = next;
    setAnimation(next);
    const frame = Math.min(activeFrameRef.current, next.duration);
    activeFrameRef.current = frame;
    setActiveFrame(frame);
  }, []);

  const handleAddKeyframe = useCallback(() => {
    const pose = cameraAtFrame(animationRef.current, activeFrameRef.current, cameraRef.current);
    const next = upsertKeyframe(animationRef.current, { frame: activeFrameRef.current, position: pose.position, target: pose.target, fov: pose.fov }, cameraRef.current);
    animationRef.current = next;
    setAnimation(next);
  }, []);

  const handleDeleteKeyframe = useCallback(() => {
    const frame = activeFrameRef.current;
    const next = { ...animationRef.current, keyframes: animationRef.current.keyframes.filter((key) => key.frame !== frame) };
    animationRef.current = next;
    setAnimation(next);
  }, []);

  const handleClearAnimation = useCallback(() => {
    const next = applyAnimationPatch(animationRef.current, { clear: true });
    animationRef.current = next;
    setAnimation(next);
    setPlaying(false);
  }, []);

  const handleSetFromView = useCallback(() => {
    const view = viewportRef.current?.getViewCamera();
    if (view) handleCameraChange(view);
  }, [handleCameraChange]);

  const handleRenderFrame = useCallback(async () => {
    try {
      const pose = cameraAtFrame(animationRef.current, activeFrameRef.current, cameraRef.current);
      await viewportRef.current?.renderCamera(pose, `${slugify(projectNameRef.current)}-frame-${activeFrameRef.current}.png`);
      showToast('Camera render downloaded.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not render the camera.');
    }
  }, [showToast]);

  const handleScreenshot = useCallback(async () => {
    try {
      const shot = await viewportRef.current?.captureScreenshot();
      if (!shot) throw new Error('Viewport is not ready.');
      const blob = await (await fetch(shot.dataUrl)).blob();
      downloadBlob(blob, `${slugify(projectNameRef.current)}-screenshot.png`);
      showToast('Screenshot downloaded.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not take a screenshot.');
    }
  }, [showToast]);

  const sendMessage = useCallback(async (text: string, attachments?: ChatAttachment[]) => {
    const clean = text.trim();
    if (!clean || thinkingRef.current) return;
    const userMessage: UiMessage = {
      id: newId('msg'),
      role: 'user',
      content: clean,
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    };
    const history: ChatTurn[] = [...messagesRef.current, userMessage]
      .filter((m) => m.id !== 'greeting')
      .map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.attachments && m.attachments.length > 0 ? { attachments: m.attachments } : {}),
      }));
    setMessages((prev) => [...prev, userMessage]);
    setThinking(true);
    thinkingRef.current = true;
    setChatOpen(false);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: history,
          scene: sceneRef.current,
          selectedId: selectedRef.current,
          aiProvider: workspaceRef.current.aiProvider,
          camera: cameraRef.current,
          animation: animationRef.current,
        }),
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
      let receivedStep = false;
      let renamed = false;
      const handleEvent = async (event: ChatStreamEvent) => {
        if (event.type === 'error') throw new Error(event.error);
        if (event.type === 'tool_request') {
          let result: unknown = { ok: false };
          try {
            if (event.tool === 'viewport') {
              viewportRef.current?.setViewCamera(event.args as { position?: Vec3; target?: Vec3; fov?: number });
              result = { ok: true, camera: viewportRef.current?.getViewCamera() };
            } else if (event.tool === 'screenshot') {
              result = await viewportRef.current?.captureScreenshot();
            } else if (event.tool === 'render') {
              const frameArg = typeof event.args.frame === 'number' ? event.args.frame : activeFrameRef.current;
              const pose = cameraAtFrame(animationRef.current, frameArg, cameraRef.current);
              result = await viewportRef.current?.renderCamera(pose);
            }
          } catch (error) {
            result = { ok: false, error: error instanceof Error ? error.message : 'Tool failed.' };
          }
          await fetch('/api/chat/tool-result', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: event.id, result }),
          }).catch(() => undefined);
          return;
        }
        if (event.type !== 'step') return;
        receivedStep = true;
        applyChatScene(event.scene);
        if (event.camera) {
          cameraRef.current = event.camera;
          setCamera(event.camera);
        }
        if (event.animation) {
          animationRef.current = event.animation;
          setAnimation(event.animation);
        }
        setSelectedId(event.selectedId);
        setCameraSelected(false);
        setMessages((prev) => [
          ...prev,
          {
            id: newId('msg'),
            role: 'assistant',
            content: event.reply,
            changes: event.changes,
            mode: event.mode,
            suggestions: event.suggestions.length > 0 ? event.suggestions : undefined,
            ...(event.attachments && event.attachments.length > 0 ? { attachments: event.attachments } : {}),
          },
        ]);
        setServerStatus((prev) => prev ?? { mode: 'ai', provider: 'AI model', model: '' });
        if (event.changes.some((change) => /^(Built|Rebuilt|Added)/.test(change))) setFrameSignal((n) => n + 1);
        if (!renamed && event.changes.some((change) => /^(Built|Rebuilt)/.test(change))) {
          renamed = true;
          setProjectName(projectNameFromPrompt(clean));
        }
      };
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('application/x-ndjson') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamError: unknown = null;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let breakLine = buffer.indexOf('\n');
            while (breakLine >= 0) {
              const line = buffer.slice(0, breakLine).trim();
              buffer = buffer.slice(breakLine + 1);
              if (line) {
                try {
                  await handleEvent(JSON.parse(line) as ChatStreamEvent);
                } catch (error) {
                  streamError = error;
                  await reader.cancel().catch(() => undefined);
                  break;
                }
              }
              breakLine = buffer.indexOf('\n');
            }
            if (streamError) break;
          }
        } finally {
          reader.releaseLock();
        }
        if (streamError) throw streamError;
        const tail = `${buffer}${decoder.decode()}`.trim();
        if (tail) await handleEvent(JSON.parse(tail) as ChatStreamEvent);
        if (!receivedStep) throw new Error('The model returned no response.');
      } else {
        const data = (await res.json()) as ChatResponse;
        await handleEvent({ type: 'step', ...data });
      }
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
  }, [applyChatScene, showToast]);

  const exportModel = useCallback(async (format: 'glb' | 'obj' | 'stl' | 'usda') => {
    if (exportingRef.current) return;
    const objects = sceneRef.current;
    if (objects.length === 0) {
      showToast('There is nothing to export yet.');
      return;
    }
    exportingRef.current = true;
    setExporting(true);
    try {
      const base = slugify(projectName);
      if (format === 'glb') {
        await viewportRef.current?.downloadGLB(`${base}.glb`);
        showToast('GLB export started.');
      } else if (format === 'obj') {
        downloadBlob(new Blob([exportOBJ(objects)], { type: 'model/obj' }), `${base}.obj`);
        showToast('OBJ export started.');
      } else if (format === 'stl') {
        downloadBlob(new Blob([exportSTL(objects)], { type: 'model/stl' }), `${base}.stl`);
        showToast('STL export started.');
      } else {
        downloadBlob(new Blob([exportUSDA(objects)], { type: 'model/vnd.usda' }), `${base}.usda`);
        showToast('USDA export started.');
      }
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
        setCameraSelected(false);
        setTool('select');
        setSceneOpen(false);
        setChatOpen(false);
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !thinkingRef.current) {
        if (cameraSelectedRef.current) {
          event.preventDefault();
          handleDeleteCamera();
        } else if (selectedRef.current) {
          event.preventDefault();
          handleDeleteObject(selectedRef.current);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountModalOpen, view, handleDeleteCamera, handleDeleteObject, redo, undo]);

  const beginPanelResize = useCallback((side: PanelSide, event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    resizeDragRef.current = { side, startX: event.clientX, startWidth: panelWidths[side] };
    setResizingPanel(side);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic events may not have an active pointer to capture.
    }
    document.body.classList.add('is-resizing-panels');
  }, [panelWidths]);

  const movePanelResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = resizeDragRef.current;
    if (!drag) return;
    const delta = event.clientX - drag.startX;
    setPanelWidths((prev) => {
      const nextWidth = drag.side === 'left' ? drag.startWidth + delta : drag.startWidth - delta;
      const otherWidth = drag.side === 'left' ? prev.right : prev.left;
      const clamped = clampPanelWidth(drag.side, nextWidth, otherWidth);
      return clamped === prev[drag.side] ? prev : { ...prev, [drag.side]: clamped };
    });
  }, []);

  const endPanelResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeDragRef.current) return;
    resizeDragRef.current = null;
    setResizingPanel(null);
    document.body.classList.remove('is-resizing-panels');
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released.
    }
  }, []);

  const nudgePanel = useCallback((side: PanelSide, direction: number) => {
    setPanelWidths((prev) => {
      const otherWidth = side === 'left' ? prev.right : prev.left;
      const next = clampPanelWidth(side, prev[side] + direction * 16, otherWidth);
      return next === prev[side] ? prev : { ...prev, [side]: next };
    });
  }, []);

  const resetPanel = useCallback((side: PanelSide) => {
    setPanelWidths((prev) => {
      const otherWidth = side === 'left' ? prev.right : prev.left;
      return { ...prev, [side]: clampPanelWidth(side, PANEL_DEFAULTS[side], otherWidth) };
    });
  }, []);

  const setQuickTool = (next: Tool) => {
    if (thinkingRef.current) return;
    setTool(next);
  };

  const showGallery = view === 'gallery' || workspace.models.length === 0;

  return (
    <div className="app">
      <TopBar
        view={showGallery ? 'gallery' : 'studio'}
        onBrandClick={showGallery ? handleCloseGallery : handleOpenGallery}
        user={user}
        projectName={projectName}
        onProjectNameChange={setProjectName}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        onExportGLB={() => { void exportModel('glb'); }}
        onExportOBJ={() => { void exportModel('obj'); }}
        onExportSTL={() => { void exportModel('stl'); }}
        onExportUSDA={() => { void exportModel('usda'); }}
        onExportJSON={exportJSON}
        exporting={exporting}
        busy={thinking}
        onToggleScene={() => { setSceneOpen((open) => !open); setChatOpen(false); }}
        onToggleChat={() => { setChatOpen((open) => !open); setSceneOpen(false); }}
        onOpenAccountSettings={() => { if (!thinkingRef.current) setAccountModalOpen(true); }}
        onLogout={() => { void handleLogout(); }}
        themePref={themePref}
        onThemeChange={(pref) => handleUpdateSettings({ theme: pref })}
      />

      {showGallery ? (
        <Gallery
          models={workspace.models}
          activeModelId={workspace.activeModelId}
          theme={resolvedTheme}
          busy={thinking}
          onOpenModel={handleOpenModel}
          onNewModel={handleNewModel}
          onDeleteModel={handleDeleteModel}
        />
      ) : (
        <div
          className="workspace"
          style={{ '--left-panel-width': `${panelWidths.left}px`, '--right-panel-width': `${panelWidths.right}px` } as CSSProperties}
        >
          <Sidebar
            objects={scene}
            selectedId={selectedId}
            selectedObject={selectedObject}
            disabled={thinking}
            open={sceneOpen}
            onSelect={handleSelect}
            cameraSelected={cameraSelected}
            showCamera={showCamera}
            onSelectCamera={handleSelectCamera}
            onDeleteCamera={handleDeleteCamera}
            onAddShape={handleAddShape}
            onDelete={handleDeleteObject}
            onDuplicate={handleDuplicateObject}
            onUpdate={handleUpdateObject}
          />

          <PanelResizer
            side="left"
            width={panelWidths.left}
            resizing={resizingPanel === 'left'}
            onStart={beginPanelResize}
            onMove={movePanelResize}
            onEnd={endPanelResize}
            onNudge={nudgePanel}
            onReset={resetPanel}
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
              camera={displayCamera}
              cameraView={cameraView}
              showCamera={showCamera}
              cameraSelected={cameraSelected}
              onSelect={handleSelect}
              onSelectCamera={handleSelectCamera}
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

            <CameraPanel
              camera={camera}
              animation={animation}
              activeFrame={activeFrame}
              playing={playing}
              cameraView={cameraView}
              showCamera={showCamera}
              disabled={thinking}
              onCameraChange={handleCameraChange}
              onFrameChange={(frame) => setActiveFrame(Math.max(0, Math.min(animation.duration, Math.round(frame))))}
              onTogglePlay={() => setPlaying((value) => !value)}
              onAnimationSettings={handleAnimationSettings}
              onAddKeyframe={handleAddKeyframe}
              onDeleteKeyframe={handleDeleteKeyframe}
              onToggleCameraView={() => setCameraView((value) => !value)}
              onSetFromView={handleSetFromView}
              onRender={() => { void handleRenderFrame(); }}
              onScreenshot={() => { void handleScreenshot(); }}
              onClearAnimation={handleClearAnimation}
              onShowCamera={handleShowCamera}
            />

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

          <PanelResizer
            side="right"
            width={panelWidths.right}
            resizing={resizingPanel === 'right'}
            onStart={beginPanelResize}
            onMove={movePanelResize}
            onEnd={endPanelResize}
            onNudge={nudgePanel}
            onReset={resetPanel}
          />

          <Copilot
            messages={messages}
            thinking={thinking}
            status={serverStatus}
            open={chatOpen}
            onSend={(text, attachments) => { void sendMessage(text, attachments); }}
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
        user={user}
        theme={themePref}
        aiProvider={aiProvider}
        providerSettings={workspace.providerSettings}
        hasKeys={workspace.hasKeys}
        serverStatus={serverStatus}
        disabled={thinking}
        onClose={() => setAccountModalOpen(false)}
        onUpdate={handleUpdateSettings}
        onSaveKey={handleSaveKey}
        onLogout={() => {
          setAccountModalOpen(false);
          void handleLogout();
        }}
      />

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
