import { useEffect, useRef, useState } from 'react';
import { Box, ChevronDown, Download, Layers, LoaderCircle, PanelLeft, Redo2, Sparkles, Undo2 } from 'lucide-react';

interface TopBarProps {
  projectName: string;
  onProjectNameChange: (name: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onExportGLB: () => void;
  onExportJSON: () => void;
  exporting: boolean;
  busy: boolean;
  onToggleScene: () => void;
  onToggleChat: () => void;
}

export function TopBar({
  projectName,
  onProjectNameChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onExportGLB,
  onExportJSON,
  exporting,
  busy,
  onToggleScene,
  onToggleChat,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="topbar">
      <div className="brand" aria-label="Forma, AI 3D studio">
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="19" height="19" fill="none">
            <path d="M16 5.5 26 11.2v9.6L16 26.5 6 20.8v-9.6L16 5.5Z" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
            <path d="M6.4 11.4 16 17l9.6-5.6M16 17v9.2" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="brand-word">forma</span>
        <span className="brand-tag">3D</span>
      </div>

      <span className="topbar-divider" aria-hidden="true" />

      <input
        className="project-name"
        value={projectName}
        onChange={(event) => onProjectNameChange(event.target.value)}
        onBlur={() => {
          if (!projectName.trim()) onProjectNameChange('Untitled model');
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        maxLength={40}
        aria-label="Project name"
        spellCheck={false}
      />

      <div className="history-group" role="group" aria-label="History">
        <button type="button" className="icon-btn" onClick={onUndo} disabled={!canUndo || busy} title="Undo (Ctrl/Cmd + Z)" aria-label="Undo">
          <Undo2 size={16} />
        </button>
        <button type="button" className="icon-btn" onClick={onRedo} disabled={!canRedo || busy} title="Redo (Ctrl/Cmd + Shift + Z)" aria-label="Redo">
          <Redo2 size={16} />
        </button>
      </div>

      <div className="topbar-spacer" />

      <div className="top-actions">
        <button type="button" className="icon-btn topbar-toggle scene-toggle" onClick={onToggleScene} title="Scene and properties" aria-label="Toggle scene panel">
          <PanelLeft size={17} />
        </button>
        <button type="button" className="icon-btn topbar-toggle chat-toggle" onClick={onToggleChat} title="AI copilot" aria-label="Toggle copilot panel">
          <Sparkles size={17} />
        </button>

        <div className="export-wrap" ref={menuRef}>
          <button
            type="button"
            className="export-btn"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            {exporting ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
            <span>{exporting ? 'Exporting…' : 'Export'}</span>
            <ChevronDown size={14} className={menuOpen ? 'chevron-open' : ''} />
          </button>
          {menuOpen && (
            <div className="export-menu" role="menu" aria-label="Export options">
              <button
                type="button"
                role="menuitem"
                className="export-item"
                disabled={exporting}
                onClick={() => {
                  setMenuOpen(false);
                  onExportGLB();
                }}
              >
                <span className="export-item-icon"><Box size={16} /></span>
                <span>
                  <strong>GLB model</strong>
                  <small>For Blender, web and AR</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="export-item"
                disabled={exporting}
                onClick={() => {
                  setMenuOpen(false);
                  onExportJSON();
                }}
              >
                <span className="export-item-icon"><Layers size={16} /></span>
                <span>
                  <strong>Scene JSON</strong>
                  <small>Parts, colors and transforms</small>
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
