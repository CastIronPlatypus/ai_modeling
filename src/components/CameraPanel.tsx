import { Camera, Download, Eye, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { cameraAtFrame } from '../scene/camera';
import type { CameraAnimation, CameraSettings, Vec3 } from '../scene/types';

interface CameraPanelProps {
  camera: CameraSettings;
  animation: CameraAnimation;
  activeFrame: number;
  playing: boolean;
  cameraView: boolean;
  showCamera: boolean;
  disabled: boolean;
  onCameraChange: (patch: { position?: Vec3; target?: Vec3; fov?: number }) => void;
  onFrameChange: (frame: number) => void;
  onTogglePlay: () => void;
  onAnimationSettings: (patch: { fps?: number; duration?: number }) => void;
  onAddKeyframe: () => void;
  onDeleteKeyframe: () => void;
  onToggleCameraView: () => void;
  onShowCamera: () => void;
  onSetFromView: () => void;
  onRender: () => void;
  onScreenshot: () => void;
  onClearAnimation: () => void;
}

function Num({
  value,
  step,
  min,
  max,
  label,
  disabled,
  onChange,
}: {
  value: number;
  step: number;
  min: number;
  max: number;
  label: string;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <input
      className="num-field camera-num"
      type="number"
      value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
      step={step}
      min={min}
      max={max}
      aria-label={label}
      disabled={disabled}
      onChange={(event) => {
        const next = Number(event.target.value);
        if (Number.isFinite(next)) onChange(next);
      }}
    />
  );
}

function VecRow({
  label,
  values,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  values: Vec3;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (next: Vec3) => void;
}) {
  const axes = ['X', 'Y', 'Z'];
  return (
    <div className="camera-vec-row">
      <span className="camera-vec-label">{label}</span>
      {values.map((value, index) => (
        <Num
          key={axes[index]}
          value={value}
          min={min}
          max={max}
          step={step}
          label={`${label} ${axes[index]}`}
          disabled={disabled}
          onChange={(nextValue) => {
            const next = [...values] as Vec3;
            next[index] = nextValue;
            onChange(next);
          }}
        />
      ))}
    </div>
  );
}

export function CameraPanel({
  camera,
  animation,
  activeFrame,
  playing,
  cameraView,
  showCamera,
  disabled,
  onCameraChange,
  onFrameChange,
  onTogglePlay,
  onAnimationSettings,
  onAddKeyframe,
  onDeleteKeyframe,
  onToggleCameraView,
  onShowCamera,
  onSetFromView,
  onRender,
  onScreenshot,
  onClearAnimation,
}: CameraPanelProps) {
  const hasKeyAtFrame = animation.keyframes.some((key) => key.frame === activeFrame);
  const poses = animation.keyframes.length > 0 ? cameraAtFrame(animation, activeFrame, camera) : camera;

  return (
    <section className="camera-panel" aria-label="Camera and animation">
      <div className="camera-panel-head">
        <span className="camera-panel-title"><Camera size={14} /> Camera</span>
        <div className="camera-panel-actions">
          <button type="button" className={`camera-btn ${cameraView ? 'is-active' : ''}`} onClick={onToggleCameraView} disabled={disabled} title="Look through the render camera">
            <Eye size={13} /> View
          </button>
          {!showCamera && (
            <button type="button" className="camera-btn" onClick={onShowCamera} disabled={disabled} title="Show the render camera wireframe in the viewport">
              <Eye size={13} /> Show camera
            </button>
          )}
          <button type="button" className="camera-btn" onClick={onSetFromView} disabled={disabled} title="Copy the viewport camera into the render camera">
            Set from view
          </button>
          <button type="button" className="camera-btn" onClick={onScreenshot} disabled={disabled} title="Download a PNG of the current viewport">
            <Download size={13} /> Screenshot
          </button>
          <button type="button" className="camera-btn camera-render-btn" onClick={onRender} disabled={disabled} title="Render a PNG from the scene camera">
            <Camera size={13} /> Render
          </button>
        </div>
      </div>

      <div className="camera-panel-body">
        <div className="camera-pose">
          <VecRow label="Position" values={poses.position} min={-60} max={60} step={0.1} disabled={disabled} onChange={(position) => onCameraChange({ position })} />
          <VecRow label="Target" values={poses.target} min={-60} max={60} step={0.1} disabled={disabled} onChange={(target) => onCameraChange({ target })} />
          <div className="camera-vec-row">
            <span className="camera-vec-label">FOV</span>
            <Num value={poses.fov} min={10} max={100} step={1} label="Camera field of view" disabled={disabled} onChange={(fov) => onCameraChange({ fov })} />
          </div>
        </div>

        <div className="camera-timeline">
          <div className="camera-timeline-row">
            <button type="button" className="camera-icon-btn" onClick={onTogglePlay} disabled={disabled || animation.keyframes.length < 2} title={playing ? 'Pause animation' : 'Play animation'}>
              {playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <input
              className="camera-frame-slider"
              type="range"
              min={0}
              max={animation.duration}
              step={1}
              value={activeFrame}
              disabled={disabled}
              aria-label="Camera timeline frame"
              onChange={(event) => onFrameChange(Number(event.target.value))}
            />
            <span className="camera-frame-readout">{activeFrame} / {animation.duration}</span>
          </div>
          <div className="camera-timeline-row camera-timeline-actions">
            <button type="button" className="camera-btn" onClick={onAddKeyframe} disabled={disabled} title="Insert or update a camera keyframe at this frame">
              <Plus size={13} /> {hasKeyAtFrame ? 'Update key' : 'Add key'}
            </button>
            <button type="button" className="camera-btn" onClick={onDeleteKeyframe} disabled={disabled || !hasKeyAtFrame} title="Delete the keyframe at this frame">
              <Trash2 size={13} />
            </button>
            <label className="camera-inline-field">
              <span>FPS</span>
              <Num value={animation.fps} min={1} max={60} step={1} label="Animation fps" disabled={disabled} onChange={(fps) => onAnimationSettings({ fps })} />
            </label>
            <label className="camera-inline-field">
              <span>Frames</span>
              <Num value={animation.duration} min={1} max={3600} step={1} label="Animation duration in frames" disabled={disabled} onChange={(duration) => onAnimationSettings({ duration })} />
            </label>
            <button type="button" className="camera-btn" onClick={onClearAnimation} disabled={disabled || animation.keyframes.length === 0} title="Clear all camera keyframes">
              Clear
            </button>
          </div>
          {animation.keyframes.length > 0 && (
            <div className="camera-keys" aria-label="Camera keyframes">
              {animation.keyframes.map((key) => (
                <button
                  key={key.frame}
                  type="button"
                  className={`camera-key-chip ${key.frame === activeFrame ? 'is-active' : ''}`}
                  onClick={() => onFrameChange(key.frame)}
                  disabled={disabled}
                  title={`Go to frame ${key.frame}`}
                >
                  {key.frame}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
