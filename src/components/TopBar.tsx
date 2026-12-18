import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Check,
  ChevronDown,
  Download,
  Layers,
  LoaderCircle,
  Monitor,
  Moon,
  PanelLeft,
  Redo2,
  Settings,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react';
import type { Account } from '../lib/accounts';
import { initials } from '../lib/accounts';
import type { ThemePref } from '../lib/theme';
import { nextThemePref, themeLabel } from '../lib/theme';
import { ThemePicker } from './AccountModal';

interface TopBarProps {
  view: 'studio' | 'gallery';
  onBrandClick: () => void;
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
  accounts: Account[];
  activeAccount: Account;
  onSwitchAccount: (id: string) => void;
  onOpenAccountSettings: () => void;
  themePref: ThemePref;
  onThemeChange: (pref: ThemePref) => void;
}

export function TopBar({
  view,
  onBrandClick,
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
  accounts,
  activeAccount,
  onSwitchAccount,
  onOpenAccountSettings,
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
            title={`Account: ${activeAccount.name}`}
          >
            <span className="avatar" style={{ backgroundColor: activeAccount.color }} aria-hidden="true">{initials(activeAccount.name)}</span>
            <span className="account-btn-name">{activeAccount.name}</span>
            <ChevronDown size={14} className={`account-chevron ${openMenu === 'account' ? 'chevron-open' : ''}`} />
          </button>
          {openMenu === 'account' && (
            <div className="account-menu" role="menu" aria-label="Accounts and settings">
              <div className="account-menu-head">
                <strong>{activeAccount.name}</strong>
                <small>{activeAccount.email || 'Local account'}</small>
              </div>

              <p className="menu-label">Accounts</p>
              {accounts.map((account) => {
                const isActive = account.id === activeAccount.id;
                return (
                  <button
                    key={account.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    className={`account-menu-item ${isActive ? 'is-active' : ''}`}
                    disabled={busy && !isActive}
                    onClick={() => {
                      setOpenMenu(null);
                      if (!isActive) onSwitchAccount(account.id);
                    }}
                  >
                    <span className="avatar avatar-sm" style={{ backgroundColor: account.color }} aria-hidden="true">{initials(account.name)}</span>
                    <span className="account-menu-item-text">
                      <strong>{account.name}</strong>
                      <small>{account.email || 'Local account'}</small>
                    </span>
                    {isActive && <Check size={14} />}
                  </button>
                );
              })}

              <p className="menu-label menu-theme-label">Theme</p>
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
                  <small>Profile, AI provider, new account</small>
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
