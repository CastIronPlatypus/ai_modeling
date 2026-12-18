import { useEffect, useState } from 'react';
import { Check, Monitor, Moon, Plus, Sun, X } from 'lucide-react';
import type { Account } from '../lib/accounts';
import { initials } from '../lib/accounts';
import type { ThemePref } from '../lib/theme';
import type { AiProviderPref, ServerStatus } from '../scene/types';

const THEME_OPTIONS: Array<{ value: ThemePref; label: string; icon: typeof Monitor }> = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

export function ThemePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ThemePref;
  onChange: (pref: ThemePref) => void;
  disabled?: boolean;
}) {
  return (
    <div className="theme-picker" role="radiogroup" aria-label="Theme">
      {THEME_OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={`theme-option ${active ? 'is-active' : ''}`}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            <Icon size={13} />
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface AccountModalProps {
  open: boolean;
  accounts: Account[];
  activeId: string;
  serverStatus: ServerStatus | null;
  disabled: boolean;
  onClose: () => void;
  onSwitch: (id: string) => void;
  onCreate: (name: string, email: string) => void;
  onUpdate: (patch: { name?: string; email?: string; theme?: ThemePref; aiProvider?: AiProviderPref }) => void;
}

export function AccountModal({
  open,
  accounts,
  activeId,
  serverStatus,
  disabled,
  onClose,
  onSwitch,
  onCreate,
  onUpdate,
}: AccountModalProps) {
  const active = accounts.find((account) => account.id === activeId) ?? accounts[0];
  const [profileName, setProfileName] = useState(active?.name ?? '');
  const [profileEmail, setProfileEmail] = useState(active?.email ?? '');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');

  useEffect(() => {
    if (!open) return;
    setProfileName(active?.name ?? '');
    setProfileEmail(active?.email ?? '');
  }, [open, active?.id, active?.name, active?.email]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !active) return null;

  const available = serverStatus?.available ?? [];
  const providerOptions: Array<{ id: AiProviderPref; label: string; description: string; disabled?: boolean }> = [
    {
      id: 'auto',
      label: 'Auto',
      description: serverStatus
        ? serverStatus.mode === 'ai'
          ? `Uses the server default: ${serverStatus.provider} · ${serverStatus.model}`
          : 'Uses the server default. No cloud key is set, so the local engine runs.'
        : 'Uses the server default.',
    },
    { id: 'local', label: 'Local demo engine', description: 'Built in. Works without an API key.' },
    ...(['openai', 'anthropic'] as const).map((id) => {
      const option = available.find((item) => item.id === id);
      const name = id === 'openai' ? 'OpenAI' : 'Anthropic';
      return {
        id,
        label: option?.label ?? name,
        description: option
          ? `Cloud model: ${option.model ?? name}`
          : `No ${name} key on the server. Add one in .env to use it.`,
        disabled: !option,
      };
    }),
  ];

  const saveProfile = () => {
    if (disabled) return;
    if (!profileName.trim()) return;
    onUpdate({ name: profileName, email: profileEmail });
  };

  const createAccount = () => {
    const cleanName = newName.trim();
    if (!cleanName || disabled) return;
    onCreate(cleanName, newEmail);
    setNewName('');
    setNewEmail('');
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal account-modal" role="dialog" aria-modal="true" aria-label="Accounts and settings">
        <header className="modal-head">
          <div>
            <p className="eyebrow">Account settings</p>
            <h2>Accounts, AI provider and theme</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close account settings" title="Close account settings">
            <X size={16} />
          </button>
        </header>

        <div className="account-body">
          <section className="account-section">
            <h3>Accounts</h3>
            <p className="account-section-desc">Each account has its own models, chat and settings. Accounts are stored in this browser only.</p>
            <div className="account-list">
              {accounts.map((account) => {
                const isActive = account.id === active.id;
                return (
                  <div key={account.id} className={`account-row ${isActive ? 'is-active' : ''}`}>
                    <span className="avatar" style={{ backgroundColor: account.color }} aria-hidden="true">{initials(account.name)}</span>
                    <span className="account-row-text">
                      <strong>{account.name}</strong>
                      <small>{account.email || 'Local account'}</small>
                    </span>
                    {isActive ? (
                      <span className="account-row-badge"><Check size={12} /> Active</span>
                    ) : (
                      <button type="button" className="btn-ghost" disabled={disabled} onClick={() => onSwitch(account.id)}>
                        Switch
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="account-add">
              <p className="menu-label">New account</p>
              <form
                className="form-grid"
                onSubmit={(event) => {
                  event.preventDefault();
                  createAccount();
                }}
              >
                <div className="form-field">
                  <label htmlFor="new-account-name">Name</label>
                  <input
                    id="new-account-name"
                    className="text-input"
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    placeholder="Studio name"
                    maxLength={40}
                    disabled={disabled}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="new-account-email">Email (optional)</label>
                  <input
                    id="new-account-email"
                    className="text-input"
                    type="email"
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value)}
                    placeholder="name@example.com"
                    maxLength={80}
                    disabled={disabled}
                  />
                </div>
                <div className="form-actions form-actions-full">
                  <button type="submit" className="btn-primary" disabled={disabled || !newName.trim()}>
                    <Plus size={14} /> Create account
                  </button>
                </div>
              </form>
            </div>
          </section>

          <section className="account-section">
            <h3>Profile</h3>
            <p className="account-section-desc">The name and email for the active account.</p>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                saveProfile();
              }}
            >
              <div className="form-field">
                <label htmlFor="profile-name">Name</label>
                <input
                  id="profile-name"
                  className="text-input"
                  value={profileName}
                  onChange={(event) => setProfileName(event.target.value)}
                  maxLength={40}
                  disabled={disabled}
                />
              </div>
              <div className="form-field">
                <label htmlFor="profile-email">Email</label>
                <input
                  id="profile-email"
                  className="text-input"
                  type="email"
                  value={profileEmail}
                  onChange={(event) => setProfileEmail(event.target.value)}
                  placeholder="name@example.com"
                  maxLength={80}
                  disabled={disabled}
                />
              </div>
              <div className="form-actions form-actions-full">
                <button type="submit" className="btn-ghost" disabled={disabled || !profileName.trim()}>
                  Save profile
                </button>
              </div>
            </form>
          </section>

          <section className="account-section">
            <h3>Appearance</h3>
            <p className="account-section-desc">Follow the system setting, or lock light or dark mode for this account.</p>
            <ThemePicker value={active.theme} onChange={(theme) => onUpdate({ theme })} disabled={disabled} />
          </section>

          <section className="account-section">
            <h3>AI provider</h3>
            <p className="account-section-desc">Cloud providers need an API key on the studio server (.env). Keys never reach the browser.</p>
            <div className="setting-list" role="radiogroup" aria-label="AI provider">
              {providerOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active.aiProvider === option.id}
                  className={`setting-option ${active.aiProvider === option.id ? 'is-active' : ''}`}
                  disabled={disabled || option.disabled}
                  onClick={() => onUpdate({ aiProvider: option.id })}
                >
                  <span className="setting-radio" aria-hidden="true" />
                  <span className="setting-text">
                    <strong>{option.label}</strong>
                    <small>{option.description}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <footer className="modal-footer">
          <button type="button" className="btn-primary" onClick={onClose}>Done</button>
        </footer>
      </section>
    </div>
  );
}
