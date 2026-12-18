import { useEffect, useState } from 'react';
import { Boxes, Camera, Copy, Plus, Trash2 } from 'lucide-react';
import type { ObjectDraft, SceneObject, ShapeKind, Vec3 } from '../scene/types';
import { clamp, round } from '../scene/utils';
import { ShapeGlyph } from './ShapeGlyph';

const SWATCHES = ['#F26B45', '#F2C14E', '#C9E85C', '#3FA36C', '#2A9D8F', '#3B78C9', '#7B5EA7', '#E98AA7', '#F3EEE2', '#2B2B25'];

const MATERIALS: Array<{ name: string; patch: Partial<ObjectDraft> }> = [
  { name: 'Matte', patch: { roughness: 0.9, metalness: 0.02, opacity: 1, emissive: 0 } },
  { name: 'Plastic', patch: { roughness: 0.3, metalness: 0.08, opacity: 1, emissive: 0 } },
  { name: 'Metal', patch: { roughness: 0.2, metalness: 0.85, opacity: 1, emissive: 0 } },
  { name: 'Glass', patch: { roughness: 0.08, metalness: 0.05, opacity: 0.35, emissive: 0 } },
  { name: 'Glow', patch: { roughness: 0.3, metalness: 0.08, opacity: 1, emissive: 0.75 } },
];

const SHAPE_TILES: Array<{ shape: ShapeKind; label: string }> = [
  { shape: 'box', label: 'Box' },
  { shape: 'sphere', label: 'Sphere' },
  { shape: 'cylinder', label: 'Cylinder' },
  { shape: 'cone', label: 'Cone' },
  { shape: 'torus', label: 'Torus' },
  { shape: 'capsule', label: 'Capsule' },
  { shape: 'wedge', label: 'Wedge' },
];

function activeMaterial(obj: SceneObject): string {
  if (obj.opacity < 0.8) return 'Glass';
  if (obj.emissive > 0.3) return 'Glow';
  if (obj.metalness > 0.6) return 'Metal';
  if (obj.roughness > 0.7) return 'Matte';
  return 'Plastic';
}

function NumberField({
  value,
  step,
  min,
  max,
  label,
  disabled,
  onCommit,
}: {
  value: number;
  step: number;
  min: number;
  max: number;
  label: string;
  disabled: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(round(value, 2)));

  useEffect(() => {
    setDraft(String(round(value, 2)));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(round(value, 2)));
      return;
    }
    const next = round(clamp(parsed, min, max), 2);
    setDraft(String(next));
    if (next !== round(value, 2)) onCommit(next);
  };

  return (
    <input
      className="num-field"
      type="number"
      inputMode="decimal"
      step={step}
      value={draft}
      aria-label={label}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          setDraft(String(round(value, 2)));
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function TransformRow({
  label,
  values,
  step,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  values: Vec3;
  step: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (next: Vec3) => void;
}) {
  const axes = ['X', 'Y', 'Z'];
  return (
    <div className="transform-row">
      <span className="transform-label">{label}</span>
      {values.map((value, index) => (
        <NumberField
          key={axes[index]}
          value={value}
          step={step}
          min={min}
          max={max}
          label={`${label} ${axes[index]}`}
          disabled={disabled}
          onCommit={(nextValue) => {
            const next = [...values] as Vec3;
            next[index] = nextValue;
            onChange(next);
          }}
        />
      ))}
    </div>
  );
}

function Inspector({
  obj,
  disabled,
  onUpdate,
  onDuplicate,
  onDelete,
}: {
  obj: SceneObject;
  disabled: boolean;
  onUpdate: (patch: Partial<ObjectDraft>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const material = activeMaterial(obj);
  const color = obj.color.toLowerCase();

  return (
    <section className="inspector" aria-label="Selected part properties">
      <div className="inspector-title-row">
        <div>
          <p className="eyebrow">Properties</p>
          <h3 className="inspector-name" title={obj.name}>{obj.name}</h3>
        </div>
        <span className="shape-badge">
          <ShapeGlyph shape={obj.shape} size={13} />
          {obj.shape}
        </span>
      </div>

      <div className="prop-block">
        <div className="prop-label-row">
          <span className="prop-label">Color</span>
          <span className="prop-value">{color}</span>
        </div>
        <div className="swatch-row">
          {SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              className={`swatch ${color === swatch.toLowerCase() ? 'is-active' : ''}`}
              style={{ backgroundColor: swatch }}
              disabled={disabled}
              onClick={() => onUpdate({ color: swatch })}
              aria-label={`Set color ${swatch}`}
              title={swatch}
            />
          ))}
          <label className="swatch swatch-custom" title="Custom color">
            <input
              type="color"
              value={color}
              disabled={disabled}
              onChange={(event) => onUpdate({ color: event.target.value })}
              aria-label="Custom color"
            />
          </label>
        </div>
      </div>

      <div className="prop-block">
        <span className="prop-label">Material</span>
        <div className="material-row" role="group" aria-label="Material preset">
          {MATERIALS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className={`material-chip ${material === preset.name ? 'is-active' : ''}`}
              disabled={disabled}
              onClick={() => onUpdate(preset.patch)}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      <div className="prop-block">
        <div className="axis-head">
          <span className="prop-label">Transform</span>
          <div className="axis-labels" aria-hidden="true">
            <span>X</span><span>Y</span><span>Z</span>
          </div>
        </div>
        <div className="transform-table">
          <TransformRow label="Position" values={obj.position} step={0.1} min={-60} max={60} disabled={disabled} onChange={(position) => onUpdate({ position })} />
          <TransformRow label="Rotation" values={obj.rotation} step={5} min={-3600} max={3600} disabled={disabled} onChange={(rotation) => onUpdate({ rotation })} />
          <TransformRow label="Scale" values={obj.scale} step={0.1} min={0.05} max={30} disabled={disabled} onChange={(scale) => onUpdate({ scale })} />
        </div>
      </div>

      <div className="inspector-actions">
        <button type="button" className="btn-secondary" disabled={disabled} onClick={onDuplicate}>
          <Copy size={14} /> Duplicate
        </button>
        <button type="button" className="btn-danger" disabled={disabled} onClick={onDelete}>
          <Trash2 size={14} /> Delete
        </button>
      </div>
    </section>
  );
}

interface SidebarProps {
  objects: SceneObject[];
  selectedId: string | null;
  selectedObject: SceneObject | null;
  cameraSelected: boolean;
  showCamera: boolean;
  disabled: boolean;
  open: boolean;
  onSelect: (id: string) => void;
  onSelectCamera: () => void;
  onDeleteCamera: () => void;
  onAddShape: (shape: ShapeKind) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onUpdate: (id: string, patch: Partial<ObjectDraft>) => void;
}

export function Sidebar({
  objects,
  selectedId,
  selectedObject,
  cameraSelected,
  showCamera,
  disabled,
  open,
  onSelect,
  onSelectCamera,
  onDeleteCamera,
  onAddShape,
  onDelete,
  onDuplicate,
  onUpdate,
}: SidebarProps) {
  return (
    <aside className={`left-panel ${open ? 'is-open' : ''}`} aria-label="Scene and properties">
      <div className="outliner">
        <div className="section-heading">
          <span>Scene</span>
          <span className="count-pill">{objects.length}</span>
        </div>

        {objects.length === 0 && !showCamera ? (
          <div className="outliner-empty">
            <span className="empty-badge"><Boxes size={20} /></span>
            <p>No parts yet.</p>
            <span>Add a shape below, or ask Copilot to build something.</span>
          </div>
        ) : (
          <div className="object-list" role="list">
            {showCamera && (
              <div className={`object-row camera-row ${cameraSelected ? 'is-selected' : ''}`} role="listitem">
                <button
                  type="button"
                  className="object-select"
                  onClick={onSelectCamera}
                  aria-pressed={cameraSelected}
                  title="Render camera"
                >
                  <span className="object-glyph"><Camera size={15} /></span>
                  <span className="object-name">Render camera</span>
                </button>
                <button
                  type="button"
                  className="row-delete"
                  disabled={disabled}
                  onClick={onDeleteCamera}
                  aria-label="Delete camera"
                  title="Delete camera"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}
            {objects.map((obj) => {
              const selected = obj.id === selectedId;
              return (
                <div key={obj.id} className={`object-row ${selected ? 'is-selected' : ''}`} role="listitem">
                  <button
                    type="button"
                    className="object-select"
                    onClick={() => onSelect(obj.id)}
                    aria-pressed={selected}
                    title={obj.name}
                  >
                    <span className="object-glyph"><ShapeGlyph shape={obj.shape} size={15} /></span>
                    <span className="object-name">{obj.name}</span>
                  </button>
                  <span className="object-color" style={{ backgroundColor: obj.color }} aria-hidden="true" />
                  <button
                    type="button"
                    className="row-delete"
                    disabled={disabled}
                    onClick={() => onDelete(obj.id)}
                    aria-label={`Delete ${obj.name}`}
                    title={`Delete ${obj.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedObject && (
        <Inspector
          obj={selectedObject}
          disabled={disabled}
          onUpdate={(patch) => onUpdate(selectedObject.id, patch)}
          onDuplicate={() => onDuplicate(selectedObject.id)}
          onDelete={() => onDelete(selectedObject.id)}
        />
      )}

      <div className="shape-tray">
        <div className="tray-heading">
          <span>Add a shape</span>
          <Plus size={14} />
        </div>
        <div className="shape-grid">
          {SHAPE_TILES.map((tile) => (
            <button
              key={tile.shape}
              type="button"
              className="shape-tile"
              disabled={disabled}
              onClick={() => onAddShape(tile.shape)}
              title={`Add ${tile.label.toLowerCase()}`}
            >
              <ShapeGlyph shape={tile.shape} size={20} />
              <span>{tile.label}</span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
