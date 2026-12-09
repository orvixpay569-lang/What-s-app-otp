import { useEffect, useState } from 'react';
import { AdminLoginPage } from './components/AdminLoginPage';
import { AdminPanel } from './components/AdminPanel';
import { AuthPage } from './components/AuthPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { PublicProfileView } from './components/PublicProfileView';
import { UserPanel } from './components/UserPanel';
import {
  initFirebaseAuthListener,
  loadEncryptedAdminBackupFromFirestore,
} from './lib/firebase';
import type { SiteSettings, UserAccount } from './types/gateway';

type ViewRoute =
  | { name: 'landing' }
  | { name: 'auth' }
  | { name: 'panel' }
  | { name: 'admin_login' }
  | { name: 'admin_panel' }
  | { name: 'public_profile'; slug: string };

function resolveRouteFromPath(pathname: string): ViewRoute {
  if (pathname === '/admin/login') return { name: 'admin_login' };
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return { name: 'admin_login' };
  if (pathname === '/auth') return { name: 'auth' };
  if (pathname === '/dashboard') return { name: 'panel' };
  if (pathname.startsWith('/u/')) {
    const slug = pathname.slice(3).replace(/\/+$/, '');
    if (slug) return { name: 'public_profile', slug };
  }
  return { name: 'landing' };
}

const OWNER_ADMIN_EMAILS = new Set(['pmirajmolla786@gmail.com']);

const DEFAULT_SETTINGS: SiteSettings = {
  websiteName: 'Smart WP OTP',
  logoUrl: '/assets/aistudio/file_00000000ba40821184036019682baf97_84206089.png',
  defaultExpiry: '10m',
  defaultDigits: 6,
  telegramBotTokenSet: false,
  updatedAt: new Date().toISOString(),
};

export default function App() {
  const [route, setRoute] = useState<ViewRoute>(() =>
    resolveRouteFromPath(window.location.pathname)
  );
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('pmirajmolla786@gmail.com');

  const navigate = (nextRoute: ViewRoute, urlPath: string) => {
    window.history.pushState({}, '', urlPath);
    setRoute(nextRoute);
  };

  const handleUserAuthenticated = (token: string, acc: UserAccount) => {
    setUserToken(token);
    setUser(acc);
    if (OWNER_ADMIN_EMAILS.has(acc.email.toLowerCase())) {
      setAdminToken(token);
      setAdminEmail(acc.email);
      navigate({ name: 'admin_panel' }, '/admin');
      return;
    }
    navigate({ name: 'panel' }, '/dashboard');
  };

  useEffect(() => {
    const onPopState = () => {
      const next = resolveRouteFromPath(window.location.pathname);
      if (next.name === 'admin_login' && adminToken) {
        setRoute({ name: 'admin_panel' });
      } else if (next.name === 'panel' && !userToken) {
        setRoute({ name: 'auth' });
      } else {
        setRoute(next);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [adminToken, userToken]);

  useEffect(() => {
    let loadedSettings: SiteSettings | null = null;
    fetch('/api/site-settings')
      .then((r) => r.json())
      .then((data: SiteSettings) => {
        if (data && data.websiteName) {
          loadedSettings = data;
          setSettings(data);
          document.title = `${data.websiteName} — Gmail OTP Gateway`;
        }
      })
      .catch(() => {});

    fetch('/api/auth/session')
      .then((r) => r.json())
      .then(
        async (sess: {
          authenticated?: boolean;
          needsRestore?: boolean;
          uid?: string;
          email?: string;
          token?: string;
          user?: UserAccount | null;
          admin?: { email: string; role: 'admin' } | null;
        }) => {
          if (!sess.authenticated || !sess.token) return;

          let resolvedUser = sess.user || null;
          let resolvedToken = sess.token;

          if (sess.needsRestore && sess.uid) {
            try {
              const emailKey = sess.email ? `smart_otp_sealed_backup_email_${sess.email.toLowerCase()}` : '';
              const sealedBlob =
                localStorage.getItem(`smart_otp_sealed_backup_${sess.uid}`) ||
                (emailKey ? localStorage.getItem(emailKey) : null);
              if (sealedBlob) {
                const restoreResp = await fetch('/api/auth/restore-backup', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${sess.token}`,
                  },
                  body: JSON.stringify({ blob: sealedBlob }),
                });
                if (restoreResp.ok) {
                  const restored = (await restoreResp.json()) as {
                    token?: string;
                    user?: UserAccount;
                  };
                  if (restored.token) resolvedToken = restored.token;
                  if (restored.user) resolvedUser = restored.user;
                }
              }
            } catch {
              // Non-fatal recovery fallback
            }
          }

          if (resolvedUser) {
            setUserToken(resolvedToken);
            setUser(resolvedUser);
          }

          if (sess.admin) {
            setAdminToken(resolvedToken);
            setAdminEmail(sess.admin.email);

            if (!loadedSettings?.signupOtpSenderEmail) {
              try {
                const localAdminBlob = localStorage.getItem('smart_otp_admin_sealed_backup');
                if (localAdminBlob) {
                  const restoreResp = await fetch('/api/admin/restore-settings-backup', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${resolvedToken}`,
                    },
                    body: JSON.stringify({ blob: localAdminBlob }),
                  });
                  if (restoreResp.ok) {
                    const restored = (await restoreResp.json()) as { settings?: SiteSettings };
                    if (restored.settings) {
                      loadedSettings = restored.settings;
                      setSettings(restored.settings);
                      document.title = `${restored.settings.websiteName} — Gmail OTP Gateway`;
                    }
                  }
                }
              } catch {
                // Non-fatal recovery fallback
              }
            }

            if (window.location.pathname.startsWith('/admin') || window.location.pathname === '/auth') {
              setRoute({ name: 'admin_panel' });
              window.history.replaceState({}, '', '/admin');
            }
          } else if (resolvedUser && (window.location.pathname === '/auth' || window.location.pathname === '/dashboard')) {
            setRoute({ name: 'panel' });
            window.history.replaceState({}, '', '/dashboard');
          }
        }
      )
      .catch(() => {});

    const unsub = initFirebaseAuthListener(async (fbUser) => {
      try {
        const email = (fbUser.email || '').toLowerCase();
        if (
          OWNER_ADMIN_EMAILS.has(email) &&
          loadedSettings &&
          !loadedSettings.signupOtpSenderEmail
        ) {
          const blob =
            (await loadEncryptedAdminBackupFromFirestore()) ||
            localStorage.getItem('smart_otp_admin_sealed_backup');
          if (blob) {
            const idToken = await fbUser.getIdToken();
            const restoreResp = await fetch('/api/admin/restore-settings-backup', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ blob, idToken }),
            });
            if (restoreResp.ok) {
              const restored = (await restoreResp.json()) as { settings?: SiteSettings };
              if (restored.settings) {
                setSettings(restored.settings);
                document.title = `${restored.settings.websiteName} — Gmail OTP Gateway`;
              }
            }
          }
        }
      } catch {
        // Non-fatal recovery
      }
    });
    return () => unsub();
  }, []);

  return (
    <ErrorBoundary>
      {route.name === 'landing' && (
        <LandingPage
          settings={settings}
          onGetStarted={() =>
            adminToken
              ? navigate({ name: 'admin_panel' }, '/admin')
              : user && userToken
                ? navigate({ name: 'panel' }, '/dashboard')
                : navigate({ name: 'auth' }, '/auth')
          }
          onOpenAdminLogin={() =>
            adminToken
              ? navigate({ name: 'admin_panel' }, '/admin')
              : navigate({ name: 'admin_login' }, '/admin/login')
          }
        />
      )}

      {route.name === 'auth' && (
        <AuthPage
          settings={settings}
          onAuthenticated={handleUserAuthenticated}
          onBackHome={() => navigate({ name: 'landing' }, '/')}
        />
      )}

      {route.name === 'panel' && userToken && user && (
        <UserPanel
          token={userToken}
          user={user}
          settings={settings}
          onUserUpdated={setUser}
          onLogout={() => {
            fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
            setUserToken(null);
            setUser(null);
            setAdminToken(null);
            navigate({ name: 'landing' }, '/');
          }}
          onViewPublicProfile={(slug) =>
            navigate({ name: 'public_profile', slug }, `/u/${slug}`)
          }
        />
      )}

      {route.name === 'panel' && (!userToken || !user) && (
        <AuthPage
          settings={settings}
          onAuthenticated={handleUserAuthenticated}
          onBackHome={() => navigate({ name: 'landing' }, '/')}
        />
      )}

      {route.name === 'admin_login' && (
        <AdminLoginPage
          settings={settings}
          onAdminAuthenticated={(token, email) => {
            setAdminToken(token);
            setAdminEmail(email);
            navigate({ name: 'admin_panel' }, '/admin');
          }}
          onBackHome={() => navigate({ name: 'landing' }, '/')}
        />
      )}

      {route.name === 'admin_panel' && adminToken && (
        <AdminPanel
          token={adminToken}
          adminEmail={adminEmail}
          settings={settings}
          onSettingsUpdated={(next) => {
            setSettings(next);
            document.title = `${next.websiteName} — Gmail OTP Gateway`;
          }}
          onOpenUserPanel={
            userToken && user ? () => navigate({ name: 'panel' }, '/dashboard') : undefined
          }
          onLogout={() => {
            fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
            setAdminToken(null);
            setUserToken(null);
            setUser(null);
            navigate({ name: 'landing' }, '/');
          }}
        />
      )}

      {route.name === 'admin_panel' && !adminToken && (
        <AdminLoginPage
          settings={settings}
          onAdminAuthenticated={(token, email) => {
            setAdminToken(token);
            setAdminEmail(email);
            navigate({ name: 'admin_panel' }, '/admin');
          }}
          onBackHome={() => navigate({ name: 'landing' }, '/')}
        />
      )}

      {route.name === 'public_profile' && (
        <PublicProfileView
          slug={route.slug}
          settings={settings}
          onBack={() =>
            userToken && user
              ? navigate({ name: 'panel' }, '/dashboard')
              : navigate({ name: 'landing' }, '/')
          }
        />
      )}
    </ErrorBoundary>
  );
}
