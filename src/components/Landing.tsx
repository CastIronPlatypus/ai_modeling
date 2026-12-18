import { useRef, useState } from 'react';
import { ArrowRight, Box, Download, Lock, MessageSquare, Sparkles, UserPlus } from 'lucide-react';
import type { AuthResponse } from '../lib/accounts';

interface LandingProps {
  onAuth: (data: AuthResponse) => void;
}

type AuthMode = 'signup' | 'signin';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,24}$/;

function passwordsMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function Landing({ onAuth }: LandingProps) {
  const [mode, setMode] = useState<AuthMode>('signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const authRef = useRef<HTMLDivElement>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setConfirm('');
  };

  const start = (next: AuthMode) => {
    switchMode(next);
    authRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      if (next === 'signup') usernameRef.current?.focus();
      else passwordRef.current?.focus();
    }, 250);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    const cleanUsername = username.trim();
    if (!USERNAME_PATTERN.test(cleanUsername)) {
      setError('Username must be 3 to 24 letters, numbers, underscores or dashes.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    if (mode === 'signup' && !passwordsMatch(password, confirm)) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/auth/${mode === 'signup' ? 'signup' : 'login'}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: cleanUsername, password }),
      });
      const data = (await res.json().catch(() => null)) as (AuthResponse & { error?: string }) | null;
      if (!res.ok || !data?.user || !data.workspace) {
        setError(data?.error ?? 'Could not connect to the studio server. Try again.');
        setSubmitting(false);
        return;
      }
      onAuth(data);
    } catch {
      setError('Could not reach the studio server. Check that it is running, then try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="brand landing-brand" aria-label="Forma, AI 3D studio">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="19" height="19" fill="none">
              <path d="M16 5.5 26 11.2v9.6L16 26.5 6 20.8v-9.6L16 5.5Z" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
              <path d="M6.4 11.4 16 17l9.6-5.6M16 17v9.2" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="brand-word">forma</span>
          <span className="brand-tag">3D</span>
        </div>
        <div className="landing-nav-actions">
          <button type="button" className="landing-text-btn" onClick={() => start('signin')}>
            Sign in
          </button>
          <button type="button" className="btn-primary landing-nav-cta" onClick={() => start('signup')}>
            Create account
          </button>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-copy">
            <p className="eyebrow">AI 3D modeling studio</p>
            <h1>
              Describe it.
              <br />
              <span>Forma builds it in 3D.</span>
            </h1>
            <p className="landing-lead">
              Chat with an AI copilot to build and edit 3D models. Adjust parts by hand, keep every model in your
              gallery, and export GLB files for Blender, the web and AR.
            </p>

            <div className="landing-points">
              <div className="landing-point">
                <span className="landing-point-icon" aria-hidden="true"><MessageSquare size={16} /></span>
                <div>
                  <strong>Chat to model</strong>
                  <small>Ask for a rocket, a cabin or a race car. Then ask for changes.</small>
                </div>
              </div>
              <div className="landing-point">
                <span className="landing-point-icon" aria-hidden="true"><Box size={16} /></span>
                <div>
                  <strong>Edit by hand</strong>
                  <small>Select parts, move, rotate, scale and change colors or materials.</small>
                </div>
              </div>
              <div className="landing-point">
                <span className="landing-point-icon" aria-hidden="true"><Download size={16} /></span>
                <div>
                  <strong>Save and export</strong>
                  <small>Your models stay in your account. Export GLB, OBJ, STL, USDA or scene JSON.</small>
                </div>
              </div>
            </div>

            <div className="landing-showcase" aria-hidden="true">
              <div className="showcase-chat">
                <span className="assistant-avatar"><Sparkles size={12} /></span>
                <span>Build a cozy cabin in the woods</span>
              </div>
              <div className="showcase-chips">
                <span className="showcase-chip chip-lime">37 parts</span>
                <span className="showcase-chip">Live 3D preview</span>
                <span className="showcase-chip">GLB export</span>
              </div>
            </div>
          </div>

          <div className="auth-card" id="auth" ref={authRef}>
            <div className="auth-tabs" role="tablist" aria-label="Account">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={`auth-tab ${mode === 'signup' ? 'is-active' : ''}`}
                onClick={() => switchMode('signup')}
              >
                Create account
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={`auth-tab ${mode === 'signin' ? 'is-active' : ''}`}
                onClick={() => switchMode('signin')}
              >
                Sign in
              </button>
            </div>

            <div className="auth-card-head">
              <h2>{mode === 'signup' ? 'Start modeling free' : 'Welcome back'}</h2>
              <p>
                {mode === 'signup'
                  ? 'Pick a username and password. No email needed.'
                  : 'Sign in with your username and password.'}
              </p>
            </div>

            <form className="auth-form" onSubmit={submit} noValidate>
              <div className="form-field">
                <label htmlFor="auth-username">Username</label>
                <input
                  id="auth-username"
                  ref={usernameRef}
                  className="text-input"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  maxLength={24}
                  placeholder="3-24 letters, numbers, _ or -"
                  spellCheck={false}
                  disabled={submitting}
                />
              </div>
              <div className="form-field">
                <label htmlFor="auth-password">Password</label>
                <input
                  id="auth-password"
                  ref={passwordRef}
                  className="text-input"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  maxLength={200}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  disabled={submitting}
                />
              </div>
              {mode === 'signup' && (
                <div className="form-field">
                  <label htmlFor="auth-confirm">Confirm password</label>
                  <input
                    id="auth-confirm"
                    className="text-input"
                    type="password"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    autoComplete="new-password"
                    maxLength={200}
                    placeholder="Type it again"
                    disabled={submitting}
                  />
                </div>
              )}

              {error && <p className="auth-error" role="alert">{error}</p>}

              <button
                type="submit"
                className="btn-primary auth-submit"
                disabled={submitting || !username.trim() || !password}
              >
                {mode === 'signup' ? <UserPlus size={15} /> : <ArrowRight size={15} />}
                {submitting ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
              </button>
            </form>

            <p className="auth-foot">
              {mode === 'signup' ? 'Already have an account? ' : 'New to Forma? '}
              <button
                type="button"
                className="auth-link"
                onClick={() => switchMode(mode === 'signup' ? 'signin' : 'signup')}
              >
                {mode === 'signup' ? 'Sign in' : 'Create an account'}
              </button>
            </p>

            <p className="auth-note">
              <Lock size={12} />
              <span>Passwords are hashed. Your models are saved to your account.</span>
            </p>
          </div>
        </section>

        <section className="landing-how" aria-label="How Forma works">
          <p className="eyebrow">How it works</p>
          <div className="landing-steps">
            <article>
              <span>01</span>
              <h3>Describe your idea</h3>
              <p>Tell the copilot what to build. Forma sketches it from 3D shapes, extrusions and boolean cuts.</p>
            </article>
            <article>
              <span>02</span>
              <h3>Refine the model</h3>
              <p>Ask for edits in chat, or select parts and tune them with the 3D tools.</p>
            </article>
            <article>
              <span>03</span>
              <h3>Keep and export</h3>
              <p>Every model stays in your gallery. Download a GLB when it is ready.</p>
            </article>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Forma — AI 3D Studio</span>
        <span>Built for makers, students and designers.</span>
      </footer>
    </div>
  );
}
