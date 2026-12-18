import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  Edges,
  Environment,
  GizmoHelper,
  GizmoViewport,
  Grid,
  Lightformer,
  OrbitControls,
  TransformControls,
} from '@react-three/drei';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { downloadBlob } from '../lib/download';
import type { RenderMode, SceneObject, ShapeKind, Tool, Vec3 } from '../scene/types';
import { clamp, round } from '../scene/utils';

export interface ViewportHandle {
  downloadGLB: (filename: string) => Promise<void>;
}

interface ViewportProps {
  objects: SceneObject[];
  selectedId: string | null;
  tool: Tool;
  renderMode: RenderMode;
  theme: 'light' | 'dark';
  showGrid: boolean;
  frameSignal: number;
  onSelect: (id: string | null) => void;
  onLiveTransform: (id: string, patch: { position?: Vec3; rotation?: Vec3; scale?: Vec3 }) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

export function createGeometry(shape: ShapeKind): THREE.BufferGeometry {
  switch (shape) {
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 36, 24);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, 40);
    case 'torus':
      return new THREE.TorusGeometry(0.44, 0.06, 20, 64);
    case 'capsule':
      return new THREE.CapsuleGeometry(0.35, 0.3, 10, 24);
    case 'wedge': {
      const shape2d = new THREE.Shape();
      shape2d.moveTo(-0.5, -0.5);
      shape2d.lineTo(0.5, -0.5);
      shape2d.lineTo(-0.5, 0.5);
      shape2d.closePath();
      const geo = new THREE.ExtrudeGeometry(shape2d, { depth: 1, bevelEnabled: false, curveSegments: 1 });
      geo.translate(0, 0, -0.5);
      geo.computeVertexNormals();
      return geo;
    }
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

function ShapeGeometry({ shape }: { shape: ShapeKind }) {
  const geometry = useMemo(() => createGeometry(shape), [shape]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

interface ObjectMeshProps {
  obj: SceneObject;
  selected: boolean;
  renderMode: RenderMode;
  theme: 'light' | 'dark';
  onSelect: (id: string) => void;
}

function ObjectMesh({ obj, selected, renderMode, theme, onSelect }: ObjectMeshProps) {
  const isWire = renderMode === 'wire';
  const isClay = renderMode === 'clay';
  const isLight = theme === 'light';
  const wireColor = isLight
    ? selected ? '#B45309' : '#3B5FA8'
    : selected ? '#FFFFFF' : '#8CA8FF';
  const edgeColor = isWire
    ? isLight ? '#1F355F' : '#FFFFFF'
    : isLight ? '#5F7A08' : '#D7FF4F';
  const glow = !isClay && obj.emissive > 0;

  useEffect(() => () => {
    document.body.style.cursor = '';
  }, []);

  return (
    <mesh
      name={obj.name}
      userData={{ objectId: obj.id }}
      position={obj.position}
      rotation={[THREE.MathUtils.degToRad(obj.rotation[0]), THREE.MathUtils.degToRad(obj.rotation[1]), THREE.MathUtils.degToRad(obj.rotation[2])]}
      scale={obj.scale}
      castShadow={obj.opacity > 0.8}
      receiveShadow
      onClick={(event) => {
        event.stopPropagation();
        onSelect(obj.id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      <ShapeGeometry shape={obj.shape} />
      {isWire ? (
        <meshBasicMaterial color={wireColor} wireframe />
      ) : (
        <meshStandardMaterial
          color={isClay ? '#DAD5C9' : obj.color}
          roughness={isClay ? 0.68 : obj.roughness}
          metalness={isClay ? 0.03 : obj.metalness}
          emissive={glow ? obj.color : '#000000'}
          emissiveIntensity={glow ? obj.emissive * 1.5 : 0}
          transparent={!isClay && obj.opacity < 0.999}
          opacity={isClay ? 1 : obj.opacity}
          depthWrite={obj.opacity > 0.9}
          envMapIntensity={0.9}
        />
      )}
      {selected && <Edges scale={1.012} threshold={22} color={edgeColor} />}
    </mesh>
  );
}

interface SelectionGizmoProps {
  selectedId: string | null;
  tool: Tool;
  objectsKey: string;
  onLiveTransform: ViewportProps['onLiveTransform'];
  onDragStart: ViewportProps['onDragStart'];
  onDragEnd: ViewportProps['onDragEnd'];
}

function SelectionGizmo({ selectedId, tool, objectsKey, onLiveTransform, onDragStart, onDragEnd }: SelectionGizmoProps) {
  const scene = useThree((state) => state.scene);
  const [target, setTarget] = useState<THREE.Object3D | null>(null);

  useEffect(() => {
    if (!selectedId || tool === 'select') {
      setTarget(null);
      return;
    }
    const root = scene.getObjectByName('forma-model');
    let found: THREE.Object3D | null = null;
    root?.traverse((child) => {
      if (child.userData.objectId === selectedId) found = child;
    });
    setTarget(found);
  }, [scene, selectedId, tool, objectsKey]);

  if (!target || tool === 'select') return null;

  return (
    <TransformControls
      object={target}
      mode={tool === 'move' ? 'translate' : tool === 'rotate' ? 'rotate' : 'scale'}
      size={0.72}
      space={tool === 'rotate' ? 'local' : 'world'}
      onMouseDown={onDragStart}
      onMouseUp={onDragEnd}
      onObjectChange={() => {
        if (!selectedId) return;
        onLiveTransform(selectedId, {
          position: [round(target.position.x, 2), round(target.position.y, 2), round(target.position.z, 2)],
          rotation: [
            round(THREE.MathUtils.radToDeg(target.rotation.x), 1),
            round(THREE.MathUtils.radToDeg(target.rotation.y), 1),
            round(THREE.MathUtils.radToDeg(target.rotation.z), 1),
          ],
          scale: [
            round(clamp(Math.abs(target.scale.x), 0.03, 30), 2),
            round(clamp(Math.abs(target.scale.y), 0.03, 30), 2),
            round(clamp(Math.abs(target.scale.z), 0.03, 30), 2),
          ],
        });
      }}
    />
  );
}

function CameraRig({ rootRef, frameSignal }: { rootRef: RefObject<THREE.Group | null>; frameSignal: number }) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const root = rootRef.current;
    const center = new THREE.Vector3(0, 1.5, 0);
    let radius = 2.4;
    if (root) {
      root.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(root);
      if (!box.isEmpty()) {
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        center.copy(sphere.center);
        radius = Math.max(sphere.radius, 0.9);
      }
    }
    const perspective = camera as THREE.PerspectiveCamera;
    const vHalf = (perspective.fov * Math.PI) / 360;
    const aspect = Math.max(0.35, size.width / Math.max(1, size.height));
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const fit = Math.min(vHalf, hHalf);
    const distance = clamp((radius / Math.sin(fit)) * 1.08, 4.2, 56);
    const direction = new THREE.Vector3(0.574, 0.255, 0.778).normalize();
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.near = Math.max(0.05, distance / 200);
    camera.far = Math.max(200, distance * 8);
    perspective.updateProjectionMatrix();
    controls.target.copy(center);
    controls.update();
  }, [frameSignal, size.width, size.height, camera, rootRef]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.085}
      rotateSpeed={0.75}
      zoomSpeed={0.8}
      panSpeed={0.7}
      minDistance={1.5}
      maxDistance={70}
      maxPolarAngle={Math.PI / 2 - 0.035}
      target={[0, 1.8, 0]}
    />
  );
}

interface SceneContentProps {
  objects: SceneObject[];
  selectedId: string | null;
  tool: Tool;
  renderMode: RenderMode;
  theme: 'light' | 'dark';
  showGrid: boolean;
  frameSignal: number;
  rootRef: RefObject<THREE.Group | null>;
  onSelect: ViewportProps['onSelect'];
  onLiveTransform: ViewportProps['onLiveTransform'];
  onDragStart: ViewportProps['onDragStart'];
  onDragEnd: ViewportProps['onDragEnd'];
}

function SceneContent({
  objects,
  selectedId,
  tool,
  renderMode,
  theme,
  showGrid,
  frameSignal,
  rootRef,
  onSelect,
  onLiveTransform,
  onDragStart,
  onDragEnd,
}: SceneContentProps) {
  const objectsKey = objects.map((o) => o.id).join('|');
  const isWire = renderMode === 'wire';
  const isClay = renderMode === 'clay';
  const isLight = theme === 'light';
  const gridCell = isWire
    ? isLight ? '#A9BCE0' : '#24345f'
    : isClay
      ? isLight ? '#C9C2B4' : '#6d675c'
      : isLight ? '#C9C6BA' : '#3a3a34';
  const gridSection = isWire
    ? isLight ? '#6F8CC4' : '#3d5a9c'
    : isClay
      ? isLight ? '#A79E8C' : '#938b7b'
      : isLight ? '#A6A395' : '#5a594e';

  return (
    <>
      <CameraRig rootRef={rootRef} frameSignal={frameSignal} />

      <ambientLight intensity={isLight ? 0.62 : 0.5} />
      <hemisphereLight args={isLight ? ['#ffffff', '#d8d4c8', 0.55] : ['#fff4e4', '#202014', 0.45]} />
      <directionalLight
        position={[7, 11, 8]}
        intensity={isLight ? 1.95 : 2.1}
        color="#fff1dd"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={14}
        shadow-camera-bottom={-6}
        shadow-camera-near={1}
        shadow-camera-far={45}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-7, 5, -2]} intensity={0.7} color="#9db9ff" />
      <directionalLight position={[-3, 5, -7]} intensity={1.2} color={isWire ? '#6f95ff' : '#ffb488'} />

      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={2.2} color="#fff6e8" position={[0, 6, -4]} scale={[10, 6, 1]} />
        <Lightformer form="rect" intensity={1.3} color="#ffcf9e" position={[5, 2, 4]} scale={[5, 5, 1]} />
        <Lightformer form="rect" intensity={0.9} color="#d7ff4f" position={[-6, 3, 2]} scale={[4, 4, 1]} />
      </Environment>

      {showGrid && (
        <Grid
          position={[0, 0.002, 0]}
          args={[24, 24]}
          cellSize={0.5}
          cellThickness={0.55}
          cellColor={gridCell}
          sectionSize={2}
          sectionThickness={0.8}
          sectionColor={gridSection}
          fadeDistance={32}
          fadeStrength={1.2}
          infiniteGrid
        />
      )}

      <mesh rotation-x={-Math.PI / 2} position-y={-0.012} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <shadowMaterial transparent opacity={isWire ? (isLight ? 0.12 : 0.18) : isLight ? 0.14 : 0.22} color="#000000" />
      </mesh>

      {!isWire && (
        <ContactShadows
          position={[0, 0.004, 0]}
          opacity={isLight ? (isClay ? 0.28 : 0.34) : isClay ? 0.42 : 0.55}
          scale={18}
          blur={2.4}
          far={5}
          resolution={512}
          color="#000000"
        />
      )}

      <group ref={rootRef} name="forma-model">
        {objects.map((obj) => (
          <ObjectMesh
            key={obj.id}
            obj={obj}
            selected={obj.id === selectedId}
            renderMode={renderMode}
            theme={theme}
            onSelect={(id) => onSelect(id)}
          />
        ))}
      </group>

      <SelectionGizmo
        selectedId={selectedId}
        tool={tool}
        objectsKey={objectsKey}
        onLiveTransform={onLiveTransform}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      />

      <GizmoHelper alignment="top-right" margin={[64, 80]}>
        <GizmoViewport axisColors={['#F26B45', '#C9E85C', '#5B9DFF']} labelColor="#101010" axisHeadScale={0.95} />
      </GizmoHelper>
    </>
  );
}

export const Viewport = forwardRef<ViewportHandle, ViewportProps>(function Viewport(
  { objects, selectedId, tool, renderMode, theme, showGrid, frameSignal, onSelect, onLiveTransform, onDragStart, onDragEnd },
  ref,
) {
  const rootRef = useRef<THREE.Group>(null);

  useImperativeHandle(ref, () => ({
    async downloadGLB(filename: string) {
      if (objects.length === 0) throw new Error('There is nothing to export yet.');
      const clean = new THREE.Group();
      clean.name = 'forma-model';
      const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
      for (const obj of objects) {
        const geometry = createGeometry(obj.shape);
        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(obj.color),
          roughness: obj.roughness,
          metalness: obj.metalness,
          transparent: obj.opacity < 0.999,
          opacity: obj.opacity,
          emissive: obj.emissive > 0 ? new THREE.Color(obj.color) : new THREE.Color(0x000000),
          emissiveIntensity: obj.emissive > 0 ? obj.emissive * 1.5 : 0,
        });
        disposables.push(geometry, material);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = obj.name;
        mesh.position.set(obj.position[0], obj.position[1], obj.position[2]);
        mesh.rotation.set(
          THREE.MathUtils.degToRad(obj.rotation[0]),
          THREE.MathUtils.degToRad(obj.rotation[1]),
          THREE.MathUtils.degToRad(obj.rotation[2]),
        );
        mesh.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
        clean.add(mesh);
      }
      try {
        const exporter = new GLTFExporter();
        const data = await exporter.parseAsync(clean, { binary: true });
        const blob = new Blob([data as ArrayBuffer], { type: 'model/gltf-binary' });
        downloadBlob(blob, filename);
      } finally {
        for (const item of disposables) item.dispose();
      }
    },
  }), [objects]);

  return (
    <Canvas
      className="studio-canvas"
      shadows
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
      camera={{ fov: 36, near: 0.1, far: 200, position: [6.4, 5.2, 8.6] }}
      onPointerMissed={() => onSelect(null)}
    >
      <SceneContent
        objects={objects}
        selectedId={selectedId}
        tool={tool}
        renderMode={renderMode}
        theme={theme}
        showGrid={showGrid}
        frameSignal={frameSignal}
        rootRef={rootRef}
        onSelect={onSelect}
        onLiveTransform={onLiveTransform}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      />
    </Canvas>
  );
});
