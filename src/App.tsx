import { useCallback, useEffect, useState } from 'react';
import { Landing } from './components/Landing';
import { Studio } from './components/Studio';
import type { AuthResponse, PublicUser, PublicWorkspace } from './lib/accounts';
import { applyTheme, resolveTheme, watchSystemTheme } from './lib/theme';

type SessionState =
  | { status: 'loading' }
  | { status: 'anon' }
  | { status: 'authed'; user: PublicUser; workspace: PublicWorkspace };

export default function App() {
  const [session, setSession] = useState<SessionState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) throw new Error('Not signed in.');
        const data = (await res.json()) as AuthResponse;
        if (!cancelled && data.user && data.workspace) {
          setSession({ status: 'authed', user: data.user, workspace: data.workspace });
        }
      })
      .catch(() => {
        if (!cancelled) setSession({ status: 'anon' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The landing page follows the system theme. The studio applies the account theme.
  useEffect(() => {
    if (session.status === 'authed') return;
    const apply = () => applyTheme(resolveTheme('system'));
    apply();
    return watchSystemTheme(apply);
  }, [session.status]);

  const handleAuth = useCallback((data: AuthResponse) => {
    setSession({ status: 'authed', user: data.user, workspace: data.workspace });
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // The local session is cleared either way.
    }
    setSession({ status: 'anon' });
  }, []);

  if (session.status === 'loading') {
    return (
      <div className="app-loading" role="status">
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="19" height="19" fill="none">
            <path d="M16 5.5 26 11.2v9.6L16 26.5 6 20.8v-9.6L16 5.5Z" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
            <path d="M6.4 11.4 16 17l9.6-5.6M16 17v9.2" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
          </svg>
        </span>
        <span>Loading Forma…</span>
      </div>
    );
  }

  if (session.status === 'anon') {
    return <Landing onAuth={handleAuth} />;
  }

  return (
    <Studio
      key={session.user.id}
      user={session.user}
      initialWorkspace={session.workspace}
      onLogout={handleLogout}
    />
  );
}
