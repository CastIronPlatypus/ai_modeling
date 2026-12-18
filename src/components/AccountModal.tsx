import { useEffect, useState } from 'react';
import { KeyRound, LogOut, Monitor, Moon, Sun, X } from 'lucide-react';
import type { HasKeys, KeyProviderId, ProviderSettings, PublicUser } from '../lib/accounts';
import { avatarColor, initials } from '../lib/accounts';
import type { ThemePref } from '../lib/theme';
import type { AiProviderPref, ServerStatus } from '../scene/types';

const THEME_OPTIONS: Array<{ value: ThemePref; label: string; icon: typeof Monitor }> = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

const KEY_PROVIDERS: Array<{ id: KeyProviderId; label: string }> = [
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'custom', label: 'Custom endpoint' },
];

const EMPTY_KEY_DRAFTS: Record<KeyProviderId, string> = {
  openai: '',
  anthropic: '',
  openrouter: '',
  custom: '',
};

type KeyMessage = { ok: boolean; text: string };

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
  user: PublicUser;
  theme: ThemePref;
  aiProvider: AiProviderPref;
  providerSettings: ProviderSettings;
  hasKeys: HasKeys;
  serverStatus: ServerStatus | null;
  disabled: boolean;
  onClose: () => void;
  onUpdate: (patch: { theme?: ThemePref; aiProvider?: AiProviderPref; providerSettings?: Partial<ProviderSettings> }) => void;
  onSaveKey: (provider: KeyProviderId, key: string | null) => Promise<{ ok: boolean; error?: string }>;
  onLogout: () => void;
}

export function AccountModal({
  open,
  user,
  theme,
  aiProvider,
  providerSettings,
  hasKeys,
  serverStatus,
  disabled,
  onClose,
  onUpdate,
  onSaveKey,
  onLogout,
}: AccountModalProps) {
  const [keyDrafts, setKeyDrafts] = useState<Record<KeyProviderId, string>>({ ...EMPTY_KEY_DRAFTS });
  const [savingProvider, setSavingProvider] = useState<KeyProviderId | null>(null);
  const [keyMessages, setKeyMessages] = useState<Partial<Record<KeyProviderId, KeyMessage>>>({});

  useEffect(() => {
    if (!open) return;
    setKeyDrafts({ ...EMPTY_KEY_DRAFTS });
    setKeyMessages({});
    setSavingProvider(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const autoDescription =
    aiProvider === 'auto' && serverStatus?.mode === 'ai'
      ? `Uses the first ready provider: ${serverStatus.provider} · ${serverStatus.model}`
      : 'Uses the first provider with a key or endpoint. Add one below to start modeling.';
  const activeFallbackNote =
    serverStatus?.mode === 'ai' && aiProvider !== 'auto' && serverStatus.providerId !== aiProvider
      ? ` Messages currently use ${serverStatus.provider} · ${serverStatus.model}.`
      : '';

  const providerOptions: Array<{ id: AiProviderPref; label: string; description: string }> = [
    { id: 'auto', label: 'Auto', description: autoDescription },
    {
      id: 'openai',
      label: 'OpenAI',
      description: hasKeys.openai
        ? 'Your key is saved. This provider is ready to use.'
        : `Add your OpenAI API key below to use this provider.${aiProvider === 'openai' ? activeFallbackNote : ''}`,
    },
    {
      id: 'anthropic',
      label: 'Anthropic',
      description: hasKeys.anthropic
        ? 'Your key is saved. This provider is ready to use.'
        : `Add your Anthropic API key below to use this provider.${aiProvider === 'anthropic' ? activeFallbackNote : ''}`,
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      description: hasKeys.openrouter
        ? `Your key is saved. Model: ${providerSettings.openrouterModel || 'openai/gpt-4o-mini'}.`
        : `Add an OpenRouter key and set a model below.${aiProvider === 'openrouter' ? activeFallbackNote : ''}`,
    },
    {
      id: 'ollama',
      label: 'Ollama',
      description: `Run a model on your own machine. Endpoint: ${providerSettings.ollamaUrl || 'http://127.0.0.1:11434/v1'}.`,
    },
    {
      id: 'custom',
      label: 'Custom endpoint',
      description:
        providerSettings.customUrl && providerSettings.customModel
          ? `OpenAI-compatible endpoint. Model: ${providerSettings.customModel}.`
          : 'Connect any OpenAI-compatible endpoint. Set the URL and model below.',
    },
  ];

  const updateSetting = (field: keyof ProviderSettings, value: string) => {
    onUpdate({ providerSettings: { [field]: value } as Partial<ProviderSettings> });
  };

  const saveKey = async (provider: KeyProviderId, clear = false) => {
    if (disabled || savingProvider) return;
    const value = clear ? '' : keyDrafts[provider].trim();
    if (!clear && !value) return;
    setSavingProvider(provider);
    setKeyMessages((prev) => ({ ...prev, [provider]: undefined }));
    const result = await onSaveKey(provider, clear ? null : value);
    setSavingProvider(null);
    if (result.ok) {
      if (!clear) setKeyDrafts((prev) => ({ ...prev, [provider]: '' }));
      setKeyMessages((prev) => ({ ...prev, [provider]: { ok: true, text: clear ? 'Key removed.' : 'Key saved.' } }));
    } else {
      setKeyMessages((prev) => ({ ...prev, [provider]: { ok: false, text: result.error ?? 'Could not save the key.' } }));
    }
  };

  const renderKeyEditor = (provider: KeyProviderId, label: string) => (
    <div className="setting-key">
      <input
        className="text-input"
        type="password"
        value={keyDrafts[provider]}
        onChange={(event) => setKeyDrafts((prev) => ({ ...prev, [provider]: event.target.value }))}
        placeholder={
          hasKeys[provider]
            ? 'Key saved. Paste a new key to replace it.'
            : provider === 'custom'
              ? 'API key (optional for local endpoints)'
              : `Paste your ${label} API key`
        }
        aria-label={`${label} API key`}
        autoComplete="off"
        spellCheck={false}
        maxLength={400}
        disabled={disabled || savingProvider === provider}
      />
      <button
        type="button"
        className="btn-ghost"
        disabled={disabled || savingProvider !== null || !keyDrafts[provider].trim()}
        onClick={() => { void saveKey(provider); }}
      >
        <KeyRound size={13} />
        {savingProvider === provider ? 'Saving…' : 'Save key'}
      </button>
      {hasKeys[provider] && (
        <button
          type="button"
          className="btn-ghost btn-danger-ghost"
          disabled={disabled || savingProvider !== null}
          onClick={() => { void saveKey(provider, true); }}
        >
          Remove key
        </button>
      )}
      {keyMessages[provider] && (
        <span className={`key-message ${keyMessages[provider]?.ok ? 'is-ok' : 'is-error'}`} role="status">
          {keyMessages[provider]?.text}
        </span>
      )}
    </div>
  );

  const renderSettingInput = (field: keyof ProviderSettings, label: string, placeholder: string) => (
    <div className="setting-key">
      <input
        className="text-input"
        type={field.endsWith('Url') ? 'url' : 'text'}
        value={providerSettings[field]}
        onChange={(event) => updateSetting(field, event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        maxLength={field.endsWith('Url') ? 200 : 120}
        disabled={disabled}
      />
    </div>
  );

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal account-modal" role="dialog" aria-modal="true" aria-label="Account settings">
        <header className="modal-head">
          <div>
            <p className="eyebrow">Account settings</p>
            <h2>Account, AI provider and theme</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close account settings" title="Close account settings">
            <X size={16} />
          </button>
        </header>

        <div className="account-body">
          <section className="account-section">
            <h3>Account</h3>
            <p className="account-section-desc">Your models, gallery, theme and AI keys are saved to your account.</p>
            <div className="account-identity">
              <span className="avatar" style={{ backgroundColor: avatarColor(user.username) }} aria-hidden="true">{initials(user.username)}</span>
              <span className="account-identity-text">
                <strong>{user.username}</strong>
                <small>Signed in</small>
              </span>
              <button type="button" className="btn-ghost" disabled={disabled} onClick={onLogout}>
                <LogOut size={13} /> Sign out
              </button>
            </div>
          </section>

          <section className="account-section">
            <h3>Appearance</h3>
            <p className="account-section-desc">Follow the system setting, or lock light or dark mode for this account.</p>
            <ThemePicker value={theme} onChange={(next) => onUpdate({ theme: next })} disabled={disabled} />
          </section>

          <section className="account-section">
            <h3>AI provider</h3>
            <p className="account-section-desc">
              Choose a provider. Bring your own OpenAI, Anthropic or OpenRouter key, run a model with Ollama, or
              connect any OpenAI-compatible endpoint. Saved keys stay on the server and are never shown again.
            </p>
            <div className="setting-list" role="radiogroup" aria-label="AI provider">
              {providerOptions.map((option) => {
                const keyProvider = KEY_PROVIDERS.find((item) => item.id === option.id);
                const active = aiProvider === option.id;
                return (
                  <div key={option.id} className={`setting-card ${active ? 'is-active' : ''}`}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`setting-option ${active ? 'is-active' : ''}`}
                      disabled={disabled}
                      onClick={() => onUpdate({ aiProvider: option.id })}
                    >
                      <span className="setting-radio" aria-hidden="true" />
                      <span className="setting-text">
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </span>
                    </button>

                    {option.id === 'openrouter' && renderSettingInput('openrouterModel', 'OpenRouter model', 'Model, for example openai/gpt-4o-mini')}
                    {option.id === 'ollama' && renderSettingInput('ollamaUrl', 'Ollama endpoint', 'Endpoint, for example http://127.0.0.1:11434/v1')}
                    {option.id === 'ollama' && renderSettingInput('ollamaModel', 'Ollama model', 'Model, for example llama3.2')}
                    {option.id === 'custom' && renderSettingInput('customUrl', 'Custom endpoint', 'Endpoint, for example https://example.com/v1')}
                    {option.id === 'custom' && renderSettingInput('customModel', 'Custom model', 'Model name')}
                    {keyProvider && renderKeyEditor(keyProvider.id, keyProvider.label)}
                  </div>
                );
              })}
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
