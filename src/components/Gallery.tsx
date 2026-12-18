import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Box, Sparkles, X } from 'lucide-react';
import type { ResolvedTheme } from '../lib/theme';
import { PRESETS, type PresetTemplate } from '../scene/presets';
import type { ShapeKind } from '../scene/types';
import { createGeometry } from './Viewport';

interface GalleryProps {
  open: boolean;
  theme: ResolvedTheme;
  onClose: () => void;
  onPick: (preset: PresetTemplate) => void;
}

function PreviewGeometry({ shape }: { shape: ShapeKind }) {
  const geometry = useMemo(() => createGeometry(shape), [shape]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

function GalleryScene({ preset, theme }: { preset: PresetTemplate; theme: ResolvedTheme }) {
  const objects = useMemo(() => preset.build(), [preset]);
  const groupRef = useRef<THREE.Group>(null);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const camera = useThree((state) => state.camera);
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
    if (controlsRef.current) {
      controlsRef.current.target.copy(sphere.center);
      controlsRef.current.update();
    }
  }, [preset, camera]);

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

      <ContactShadows
        position={[0, 0.004, 0]}
        opacity={isLight ? 0.3 : 0.48}
        scale={22}
        blur={2.4}
        far={5}
        resolution={256}
        color="#000000"
      />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enablePan={false}
        enableDamping={false}
        rotateSpeed={0.8}
        zoomSpeed={0.8}
        minDistance={1.5}
        maxDistance={80}
        maxPolarAngle={Math.PI / 2 - 0.05}
      />
    </>
  );
}

export function Gallery({ open, theme, onClose, onPick }: GalleryProps) {
  const [selectedId, setSelectedId] = useState(PRESETS[0]?.id ?? 'rocket');
  const selected = PRESETS.find((preset) => preset.id === selectedId) ?? PRESETS[0];
  const counts = useMemo<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const preset of PRESETS) out[preset.id] = preset.build().length;
    return out;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !selected) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal gallery-modal" role="dialog" aria-modal="true" aria-label="Model gallery">
        <header className="modal-head">
          <div>
            <p className="eyebrow">Model gallery</p>
            <h2>Start from a ready-made model</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close gallery" title="Close gallery">
            <X size={16} />
          </button>
        </header>

        <div className="gallery-body">
          <div className="gallery-list" role="listbox" aria-label="Models">
            {PRESETS.map((preset) => {
              const active = preset.id === selected.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`gallery-item ${active ? 'is-active' : ''}`}
                  onClick={() => setSelectedId(preset.id)}
                >
                  <span className="gallery-item-icon"><Box size={16} /></span>
                  <span className="gallery-item-text">
                    <strong>{preset.label}</strong>
                    <small>{counts[preset.id] ?? 0} parts</small>
                  </span>
                </button>
              );
            })}
            <p className="gallery-note">Built-in starter models. Load one, then edit it by hand or ask Copilot for changes.</p>
          </div>

          <div className="gallery-preview">
            <div className="gallery-stage">
              <Canvas
                className="gallery-canvas"
                dpr={[1, 1.75]}
                gl={{ antialias: true, alpha: true }}
                camera={{ fov: 36, near: 0.1, far: 200, position: [6, 5, 8] }}
              >
                <GalleryScene preset={selected} theme={theme} />
              </Canvas>
            </div>
            <div className="gallery-meta">
              <div>
                <h3>{selected.label}</h3>
                <p>{counts[selected.id] ?? 0} parts · drag to orbit · scroll to zoom</p>
              </div>
              <button type="button" className="export-btn gallery-use" onClick={() => onPick(selected)}>
                <Sparkles size={15} />
                <span>Use this model</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
