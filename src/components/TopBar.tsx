import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Boxes,
  ChevronDown,
  Download,
  FileBox,
  FileText,
  Layers,
  LoaderCircle,
  LogOut,
  Monitor,
  Moon,
  PanelLeft,
  Redo2,
  Settings,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react';
import type { PublicUser } from '../lib/accounts';
import { avatarColor, initials } from '../lib/accounts';
import type { ThemePref } from '../lib/theme';
import { nextThemePref, themeLabel } from '../lib/theme';
import { ThemePicker } from './AccountModal';

interface TopBarProps {
  view: 'studio' | 'gallery';
  onBrandClick: () => void;
  user: PublicUser;
  projectName: string;
  onProjectNameChange: (name: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onExportGLB: () => void;
  onExportOBJ: () => void;
  onExportSTL: () => void;
  onExportUSDA: () => void;
  onExportJSON: () => void;
  exporting: boolean;
  busy: boolean;
  onToggleScene: () => void;
  onToggleChat: () => void;
  onOpenAccountSettings: () => void;
  onLogout: () => void;
  themePref: ThemePref;
  onThemeChange: (pref: ThemePref) => void;
}

export function TopBar({
  view,
  onBrandClick,
  user,
  projectName,
  onProjectNameChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onExportGLB,
  onExportOBJ,
  onExportSTL,
  onExportUSDA,
  onExportJSON,
  exporting,
  busy,
  onToggleScene,
  onToggleChat,
  onOpenAccountSettings,
  onLogout,
  themePref,
  onThemeChange,
}: TopBarProps) {
  const [openMenu, setOpenMenu] = useState<'export' | 'account' | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(event.target as Node)) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const ThemeIcon = themePref === 'system' ? Monitor : themePref === 'light' ? Sun : Moon;
  const themeTitle = `Theme: ${themeLabel(themePref)}. Click to switch.`;

  return (
    <header className="topbar">
      <button
        type="button"
        className="brand"
        onClick={onBrandClick}
        title={view === 'gallery' ? 'Back to studio' : 'Open your models'}
        aria-label={view === 'gallery' ? 'Back to studio' : 'Open your models'}
      >
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="19" height="19" fill="none">
            <path d="M16 5.5 26 11.2v9.6L16 26.5 6 20.8v-9.6L16 5.5Z" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
            <path d="M6.4 11.4 16 17l9.6-5.6M16 17v9.2" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="brand-word">forma</span>
        <span className="brand-tag">3D</span>
      </button>

      {view === 'studio' ? (
        <>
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
        </>
      ) : (
        <span className="gallery-crumb">Your models</span>
      )}

      <div className="topbar-spacer" />

      <div className="top-actions" ref={actionsRef}>
        <button
          type="button"
          className="icon-btn theme-cycle-btn"
          onClick={() => onThemeChange(nextThemePref(themePref))}
          title={themeTitle}
          aria-label={themeTitle}
        >
          <ThemeIcon size={16} />
        </button>

        <div className="account-wrap">
          <button
            type="button"
            className="account-btn"
            onClick={() => setOpenMenu((menu) => (menu === 'account' ? null : 'account'))}
            aria-haspopup="menu"
            aria-expanded={openMenu === 'account'}
            title={`Account: ${user.username}`}
          >
            <span className="avatar" style={{ backgroundColor: avatarColor(user.username) }} aria-hidden="true">{initials(user.username)}</span>
            <span className="account-btn-name">{user.username}</span>
            <ChevronDown size={14} className={`account-chevron ${openMenu === 'account' ? 'chevron-open' : ''}`} />
          </button>
          {openMenu === 'account' && (
            <div className="account-menu" role="menu" aria-label="Account and settings">
              <div className="account-menu-head">
                <strong>{user.username}</strong>
                <small>Signed in</small>
              </div>

              <p className="menu-label">Theme</p>
              <ThemePicker value={themePref} onChange={onThemeChange} disabled={busy} />

              <div className="account-menu-divider" />
              <button
                type="button"
                role="menuitem"
                className="export-item"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenAccountSettings();
                }}
              >
                <span className="export-item-icon"><Settings size={15} /></span>
                <span>
                  <strong>Account settings</strong>
                  <small>AI keys, theme, sign out</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="export-item"
                disabled={busy}
                onClick={() => {
                  setOpenMenu(null);
                  onLogout();
                }}
              >
                <span className="export-item-icon"><LogOut size={15} /></span>
                <span>
                  <strong>Sign out</strong>
                  <small>Return to the welcome page</small>
                </span>
              </button>
            </div>
          )}
        </div>

        {view === 'studio' && (
          <>
            <button type="button" className="icon-btn topbar-toggle scene-toggle" onClick={onToggleScene} title="Scene and properties" aria-label="Toggle scene panel">
              <PanelLeft size={17} />
            </button>
            <button type="button" className="icon-btn topbar-toggle chat-toggle" onClick={onToggleChat} title="AI copilot" aria-label="Toggle copilot panel">
              <Sparkles size={17} />
            </button>

            <div className="export-wrap">
              <button
                type="button"
                className="export-btn"
                onClick={() => setOpenMenu((menu) => (menu === 'export' ? null : 'export'))}
                aria-haspopup="menu"
                aria-expanded={openMenu === 'export'}
              >
                {exporting ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
                <span>{exporting ? 'Exporting…' : 'Export'}</span>
                <ChevronDown size={14} className={openMenu === 'export' ? 'chevron-open' : ''} />
              </button>
              {openMenu === 'export' && (
                <div className="export-menu" role="menu" aria-label="Export options">
                  <button
                    type="button"
                    role="menuitem"
                    className="export-item"
                    disabled={exporting}
                    onClick={() => {
                      setOpenMenu(null);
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
                      setOpenMenu(null);
                      onExportOBJ();
                    }}
                  >
                    <span className="export-item-icon"><FileBox size={16} /></span>
                    <span>
                      <strong>OBJ model</strong>
                      <small>Geometry for 3D tools</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="export-item"
                    disabled={exporting}
                    onClick={() => {
                      setOpenMenu(null);
                      onExportSTL();
                    }}
                  >
                    <span className="export-item-icon"><Boxes size={16} /></span>
                    <span>
                      <strong>STL model</strong>
                      <small>For 3D printing</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="export-item"
                    disabled={exporting}
                    onClick={() => {
                      setOpenMenu(null);
                      onExportUSDA();
                    }}
                  >
                    <span className="export-item-icon"><FileText size={16} /></span>
                    <span>
                      <strong>USDA scene</strong>
                      <small>USD text with part colors</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="export-item"
                    disabled={exporting}
                    onClick={() => {
                      setOpenMenu(null);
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
          </>
        )}
      </div>
    </header>
  );
}
