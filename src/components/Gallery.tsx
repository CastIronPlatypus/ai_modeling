import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Box, Ellipsis, ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { ModelDoc } from '../lib/accounts';
import type { ResolvedTheme } from '../lib/theme';
import type { SceneObject, ShapeKind } from '../scene/types';
import { createGeometry } from '../scene/geometry';

interface GalleryProps {
  models: ModelDoc[];
  activeModelId: string;
  theme: ResolvedTheme;
  busy: boolean;
  onOpenModel: (id: string) => void;
  onNewModel: () => void;
  onDeleteModel: (id: string) => void;
}

const geometryCache = new Map<ShapeKind, THREE.BufferGeometry>();

function PreviewGeometry({ shape }: { shape: ShapeKind }) {
  const geometry = useMemo(() => {
    let cached = geometryCache.get(shape);
    if (!cached) {
      cached = createGeometry(shape);
      geometryCache.set(shape, cached);
    }
    return cached;
  }, [shape]);
  return <primitive object={geometry} attach="geometry" />;
}

function ModelPreview({ objects, theme }: { objects: SceneObject[]; theme: ResolvedTheme }) {
  const groupRef = useRef<THREE.Group>(null);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const isLight = theme === 'light';

  useEffect(() => {
    const root = groupRef.current;
    if (!root) return;
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root);
    const sphere = box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2) : box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 0.8);
    const distance = radius * 3.1;
    const direction = new THREE.Vector3(0.574, 0.34, 0.778).normalize();
    camera.position.copy(sphere.center).addScaledVector(direction, distance);
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.near = Math.max(0.05, distance / 100);
    perspective.far = Math.max(200, distance * 8);
    perspective.updateProjectionMatrix();
    invalidate();
  }, [objects, camera, invalidate]);

  return (
    <>
      <ambientLight intensity={isLight ? 0.72 : 0.55} />
      <hemisphereLight args={isLight ? ['#ffffff', '#d8d4c8', 0.55] : ['#fff4e4', '#202014', 0.45]} />
      <directionalLight position={[6, 10, 7]} intensity={isLight ? 1.9 : 2.05} color="#fff1dd" />
      <directionalLight position={[-6, 4, -4]} intensity={0.8} color={isLight ? '#c9d8ff' : '#9db9ff'} />
      <directionalLight position={[-3, 4, -7]} intensity={1.0} color={isLight ? '#ffd2ad' : '#ffb488'} />

      <group ref={groupRef}>
        {objects.map((obj) => (
          <mesh
            key={obj.id}
            position={obj.position}
            rotation={[
              THREE.MathUtils.degToRad(obj.rotation[0]),
              THREE.MathUtils.degToRad(obj.rotation[1]),
              THREE.MathUtils.degToRad(obj.rotation[2]),
            ]}
            scale={obj.scale}
          >
            <PreviewGeometry shape={obj.shape} />
            <meshStandardMaterial
              color={obj.color}
              roughness={obj.roughness}
              metalness={obj.metalness}
              emissive={obj.emissive > 0 ? obj.color : '#000000'}
              emissiveIntensity={obj.emissive > 0 ? obj.emissive * 1.5 : 0}
              transparent={obj.opacity < 0.999}
              opacity={obj.opacity}
              depthWrite={obj.opacity > 0.9}
            />
          </mesh>
        ))}
      </group>
    </>
  );
}

export function Gallery({ models, activeModelId, theme, busy, onOpenModel, onNewModel, onDeleteModel }: GalleryProps) {
  const [menuId, setMenuId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ModelDoc | null>(null);
  const sorted = useMemo(
    () => [...models].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)),
    [models],
  );

  useEffect(() => {
    if (!menuId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.model-menu-wrap')) setMenuId(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuId(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuId]);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingDelete(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete]);

  const confirmDelete = () => {
    if (!pendingDelete || busy) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setMenuId(null);
    onDeleteModel(target.id);
  };

  return (
    <>
      <main className="gallery-view" aria-label="Your models">
        <div className="gallery-inner">
          <header className="gallery-head">
            <div>
              <p className="eyebrow">Model gallery</p>
              <h1>Your models</h1>
              <p className="gallery-sub">Open a model to keep working on it, or start a new one.</p>
            </div>
          </header>

          <div className="gallery-grid">
            <button
              type="button"
              className="new-model-card"
              onClick={onNewModel}
              disabled={busy}
              title="Start a new model"
              aria-label="Start a new model"
            >
              <span className="new-model-plus" aria-hidden="true"><Plus size={38} strokeWidth={2.4} /></span>
              <span className="new-model-title">New model</span>
              <span className="new-model-sub">Start with an empty stage</span>
            </button>

            {sorted.map((model) => {
              const active = model.id === activeModelId;
              const menuOpen = menuId === model.id;
              return (
                <article key={model.id} className={`model-card ${active ? 'is-active' : ''} ${menuOpen ? 'has-menu' : ''}`}>
                  <button
                    type="button"
                    className="model-card-open"
                    onClick={() => onOpenModel(model.id)}
                    disabled={busy}
                    title={`Open ${model.name}`}
                    aria-label={`Open ${model.name} in the studio`}
                  >
                    <span className="model-card-stage">
                      <Canvas
                        key={theme}
                        className="model-card-canvas"
                        frameloop="demand"
                        dpr={[1, 1.5]}
                        gl={{ antialias: true, alpha: true }}
                        camera={{ fov: 36, near: 0.1, far: 200, position: [6, 5, 8] }}
                      >
                        <ModelPreview objects={model.scene} theme={theme} />
                      </Canvas>
                      {model.scene.length === 0 && (
                        <span className="model-card-empty" aria-hidden="true"><Box size={22} /></span>
                      )}
                    </span>
                    <span className="model-card-meta">
                      <strong>{model.name}</strong>
                      <small>
                        {model.scene.length} {model.scene.length === 1 ? 'part' : 'parts'}
                        {active ? ' · Open in studio' : ''}
                      </small>
                    </span>
                  </button>

                  <div className="model-menu-wrap">
                    <button
                      type="button"
                      className="model-menu-btn"
                      aria-label={`Actions for ${model.name}`}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      title="Model actions"
                      disabled={busy}
                      onClick={() => setMenuId((current) => (current === model.id ? null : model.id))}
                    >
                      <Ellipsis size={17} />
                    </button>
                    {menuOpen && (
                      <div className="model-menu" role="menu" aria-label={`Actions for ${model.name}`}>
                        <button
                          type="button"
                          role="menuitem"
                          className="model-menu-item"
                          onClick={() => {
                            setMenuId(null);
                            onOpenModel(model.id);
                          }}
                        >
                          <ExternalLink size={14} />
                          <span>Open in studio</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="model-menu-item is-danger"
                          disabled={busy}
                          title="Delete this model"
                          onClick={() => {
                            setMenuId(null);
                            setPendingDelete(model);
                          }}
                        >
                          <Trash2 size={14} />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {models.length === 0 && (
            <p className="gallery-empty">No models yet. Click New model to start one.</p>
          )}
        </div>
      </main>

      {pendingDelete && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingDelete(null);
          }}
        >
          <section className="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-delete-title" aria-describedby="confirm-delete-desc">
            <div className="confirm-body">
              <span className="confirm-icon" aria-hidden="true"><Trash2 size={18} /></span>
              <h2 id="confirm-delete-title">Delete this model?</h2>
              <p id="confirm-delete-desc">
                “{pendingDelete.name}” will be removed from your gallery. You cannot undo this.
              </p>
            </div>
            <div className="confirm-actions">
              <button type="button" className="btn-ghost" onClick={() => setPendingDelete(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={confirmDelete} disabled={busy}>
                <Trash2 size={14} />
                Delete model
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
