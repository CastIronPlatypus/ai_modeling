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
import { createGeometry } from '../scene/geometry';
import type { CameraSettings, RenderMode, SceneObject, Tool, Vec3 } from '../scene/types';
import { clamp, round } from '../scene/utils';

export interface ViewportHandle {
  downloadGLB: (filename: string) => Promise<void>;
  setViewCamera: (command: { position?: Vec3; target?: Vec3; fov?: number }) => void;
  getViewCamera: () => { position: Vec3; target: Vec3; fov: number };
  captureScreenshot: () => Promise<{ dataUrl: string; width: number; height: number }>;
  renderCamera: (camera: CameraSettings, filename?: string) => Promise<{ dataUrl: string; width: number; height: number }>;
}

interface ViewportProps {
  objects: SceneObject[];
  selectedId: string | null;
  tool: Tool;
  renderMode: RenderMode;
  theme: 'light' | 'dark';
  showGrid: boolean;
  frameSignal: number;
  camera: CameraSettings;
  cameraView: boolean;
  showCamera: boolean;
  cameraSelected: boolean;
  onSelect: (id: string | null) => void;
  onSelectCamera: () => void;
  onLiveTransform: (id: string, patch: { position?: Vec3; rotation?: Vec3; scale?: Vec3 }) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

interface SceneApi {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

function ShapeGeometry({ obj }: { obj: SceneObject }) {
  const geometry = useMemo(
    () => createGeometry(obj),
    [obj.shape, obj.mesh, obj.profile, obj.depth, obj.bevel, obj.deform?.twist, obj.deform?.taper, obj.deform?.bend],
  );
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
      <ShapeGeometry obj={obj} />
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

function CameraRig({
  rootRef,
  frameSignal,
  controlsRef,
  camera,
  cameraView,
}: {
  rootRef: RefObject<THREE.Group | null>;
  frameSignal: number;
  controlsRef: RefObject<OrbitControlsImpl | null>;
  camera: CameraSettings;
  cameraView: boolean;
}) {
  const viewCamera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (cameraView) {
      controls.enabled = false;
      viewCamera.position.set(camera.position[0], camera.position[1], camera.position[2]);
      viewCamera.lookAt(camera.target[0], camera.target[1], camera.target[2]);
      const perspective = viewCamera as THREE.PerspectiveCamera;
      perspective.fov = camera.fov;
      perspective.updateProjectionMatrix();
      controls.target.set(camera.target[0], camera.target[1], camera.target[2]);
      controls.update();
      return;
    }
    controls.enabled = true;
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
    const perspective = viewCamera as THREE.PerspectiveCamera;
    const vHalf = (perspective.fov * Math.PI) / 360;
    const aspect = Math.max(0.35, size.width / Math.max(1, size.height));
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const fit = Math.min(vHalf, hHalf);
    const distance = clamp((radius / Math.sin(fit)) * 1.08, 4.2, 56);
    const direction = new THREE.Vector3(0.574, 0.255, 0.778).normalize();
    viewCamera.position.copy(center).addScaledVector(direction, distance);
    viewCamera.near = Math.max(0.05, distance / 200);
    viewCamera.far = Math.max(200, distance * 8);
    perspective.updateProjectionMatrix();
    controls.target.copy(center);
    controls.update();
  }, [frameSignal, size.width, size.height, viewCamera, rootRef, controlsRef, cameraView, camera.position, camera.target, camera.fov]);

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

interface RenderCameraHelperProps {
  camera: CameraSettings;
  selected: boolean;
  theme: 'light' | 'dark';
  onSelect: () => void;
}

function RenderCameraHelper({ camera, selected, theme, onSelect }: RenderCameraHelperProps) {
  useEffect(() => () => {
    document.body.style.cursor = '';
  }, []);
  const pose = useMemo(() => {
    const position = new THREE.Vector3(camera.position[0], camera.position[1], camera.position[2]);
    const target = new THREE.Vector3(camera.target[0], camera.target[1], camera.target[2]);
    const distance = position.distanceTo(target);
    const depth = clamp(distance * 0.16, 0.35, 1.15);
    const near = Math.max(0.02, depth * 0.08);
    const dummy = new THREE.Object3D();
    dummy.position.copy(position);
    dummy.lookAt(target);
    return { position, quaternion: dummy.quaternion.clone(), near, far: near + depth };
  }, [camera.position[0], camera.position[1], camera.position[2], camera.target[0], camera.target[1], camera.target[2]]);
  const color = theme === 'light'
    ? selected ? '#B45309' : '#3B5FA8'
    : selected ? '#FFFFFF' : '#8CA8FF';
  const helper = useMemo(() => {
    const cam = new THREE.PerspectiveCamera(camera.fov, 16 / 9, pose.near, pose.far);
    cam.position.copy(pose.position);
    cam.quaternion.copy(pose.quaternion);
    cam.updateMatrixWorld(true);
    const next = new THREE.CameraHelper(cam);
    const tint = new THREE.Color(color);
    next.setColors(tint, tint, tint, tint, tint);
    return next;
  }, [camera.fov, pose, color]);
  useEffect(() => () => {
    helper.geometry.dispose();
    const material = helper.material as THREE.Material | THREE.Material[];
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
  }, [helper]);
  return (
    <>
      <primitive object={helper} />
      <group position={pose.position} quaternion={pose.quaternion}>
        <mesh
          position={[0, 0, 0.12]}
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
          onPointerOver={(event) => {
            event.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = '';
          }}
        >
          <boxGeometry args={[0.34, 0.24, 0.22]} />
          <meshBasicMaterial color={color} wireframe toneMapped={false} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}

function SceneBridge({ apiRef }: { apiRef: RefObject<SceneApi | null> }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  useEffect(() => {
    apiRef.current = { gl, scene, camera };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, gl, scene, camera]);
  return null;
}

interface SceneContentProps {
  objects: SceneObject[];
  selectedId: string | null;
  tool: Tool;
  renderMode: RenderMode;
  theme: 'light' | 'dark';
  showGrid: boolean;
  frameSignal: number;
  camera: CameraSettings;
  cameraView: boolean;
  showCamera: boolean;
  cameraSelected: boolean;
  rootRef: RefObject<THREE.Group | null>;
  controlsRef: RefObject<OrbitControlsImpl | null>;
  apiRef: RefObject<SceneApi | null>;
  onSelect: ViewportProps['onSelect'];
  onSelectCamera: ViewportProps['onSelectCamera'];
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
  camera,
  cameraView,
  showCamera,
  cameraSelected,
  rootRef,
  controlsRef,
  apiRef,
  onSelect,
  onSelectCamera,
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
      <SceneBridge apiRef={apiRef} />
      <CameraRig rootRef={rootRef} frameSignal={frameSignal} controlsRef={controlsRef} camera={camera} cameraView={cameraView} />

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

      {!cameraView && showCamera && (
        <RenderCameraHelper camera={camera} selected={cameraSelected} theme={theme} onSelect={onSelectCamera} />
      )}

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
  { objects, selectedId, tool, renderMode, theme, showGrid, frameSignal, camera, cameraView, showCamera, cameraSelected, onSelect, onSelectCamera, onLiveTransform, onDragStart, onDragEnd },
  ref,
) {
  const rootRef = useRef<THREE.Group>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const apiRef = useRef<SceneApi | null>(null);

  useImperativeHandle(ref, () => ({
    async downloadGLB(filename: string) {
      if (objects.length === 0) throw new Error('There is nothing to export yet.');
      const clean = new THREE.Group();
      clean.name = 'forma-model';
      const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
      for (const obj of objects) {
        const geometry = createGeometry(obj);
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
    setViewCamera(command) {
      const api = apiRef.current;
      if (!api) return;
      const controls = controlsRef.current;
      const view = api.camera;
      if (command.position) view.position.set(command.position[0], command.position[1], command.position[2]);
      if (command.fov !== undefined) {
        view.fov = clamp(command.fov, 10, 100);
        view.updateProjectionMatrix();
      }
      if (command.target) {
        const target = new THREE.Vector3(command.target[0], command.target[1], command.target[2]);
        controls?.target.copy(target);
        view.lookAt(target);
      }
      view.updateMatrixWorld(true);
      controls?.update();
      api.gl.render(api.scene, view);
    },
    getViewCamera() {
      const api = apiRef.current;
      const target = controlsRef.current?.target ?? new THREE.Vector3(0, 1, 0);
      const position = api?.camera.position ?? new THREE.Vector3(6, 4, 8);
      return {
        position: [round(position.x, 2), round(position.y, 2), round(position.z, 2)],
        target: [round(target.x, 2), round(target.y, 2), round(target.z, 2)],
        fov: round(api?.camera.fov ?? 36, 1),
      };
    },
    async captureScreenshot() {
      const api = apiRef.current;
      if (!api) throw new Error('Viewport is not ready.');
      api.gl.render(api.scene, api.camera);
      const dataUrl = api.gl.domElement.toDataURL('image/png');
      return { dataUrl, width: api.gl.domElement.width, height: api.gl.domElement.height };
    },
    async renderCamera(cameraSettings: CameraSettings, filename?: string) {
      const api = apiRef.current;
      if (!api) throw new Error('Viewport is not ready.');
      const view = api.camera;
      const previousPosition = view.position.clone();
      const previousQuaternion = view.quaternion.clone();
      const previousFov = view.fov;
      view.position.set(cameraSettings.position[0], cameraSettings.position[1], cameraSettings.position[2]);
      view.fov = cameraSettings.fov;
      view.updateProjectionMatrix();
      view.lookAt(cameraSettings.target[0], cameraSettings.target[1], cameraSettings.target[2]);
      view.updateMatrixWorld(true);
      api.gl.render(api.scene, view);
      const dataUrl = api.gl.domElement.toDataURL('image/png');
      const width = api.gl.domElement.width;
      const height = api.gl.domElement.height;
      view.position.copy(previousPosition);
      view.quaternion.copy(previousQuaternion);
      view.fov = previousFov;
      view.updateProjectionMatrix();
      view.updateMatrixWorld(true);
      api.gl.render(api.scene, view);
      if (filename) {
        const blob = await (await fetch(dataUrl)).blob();
        downloadBlob(blob, filename);
      }
      return { dataUrl, width, height };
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
        camera={camera}
        cameraView={cameraView}
        showCamera={showCamera}
        cameraSelected={cameraSelected}
        rootRef={rootRef}
        controlsRef={controlsRef}
        apiRef={apiRef}
        onSelect={onSelect}
        onSelectCamera={onSelectCamera}
        onLiveTransform={onLiveTransform}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      />
    </Canvas>
  );
});
