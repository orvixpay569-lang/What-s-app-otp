import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import type { EmailThemeId } from './emailThemes';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/userinfo.email',
];

const app = getApps().some((a) => a.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);
const dbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = dbId ? getFirestore(app, dbId) : getFirestore(app);
export const auth = getAuth(app);

function getSecondaryLinkerAuth() {
  const existing = getApps().find((a) => a.name === 'gmail-oauth-linker');
  const linkerApp = existing || initializeApp(firebaseConfig, 'gmail-oauth-linker');
  return getAuth(linkerApp);
}

// Startup connection check
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// In-memory OAuth access token caches (never stored in localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
const oauthTokensByEmail = new Map<string, string>();

function createGoogleProvider(includeGmailScopes: boolean, loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  if (includeGmailScopes) {
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }
    provider.setCustomParameters({
      prompt: 'consent select_account',
      ...(loginHint ? { login_hint: loginHint } : {}),
    });
  } else {
    provider.setCustomParameters({ prompt: 'select_account' });
  }
  return provider;
}

export function initFirebaseAuthListener(
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthSignedOut?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      oauthTokensByEmail.clear();
      if (onAuthSignedOut) onAuthSignedOut();
    }
  });
}

function getReadableOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://smart-otp-apis-free.vercel.app';
}

export function formatOAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  const origin = getReadableOrigin();
  const hostname = origin.replace(/^https?:\/\//, '');

  if (lower.includes('unauthorized-domain') || lower.includes('auth/unauthorized-domain')) {
    return `Google OAuth domain authorization needed: add "${hostname}" under Firebase Authentication → Settings → Authorized domains (and ${origin} to Google Cloud OAuth Authorized JavaScript Origins).`;
  }
  if (lower.includes('origin_mismatch') || lower.includes('redirect_uri_mismatch')) {
    return `Google OAuth origin mismatch: add "${origin}" under Google Cloud Console → Credentials → OAuth Client (${(firebaseConfig as { oAuthClientId?: string }).oAuthClientId || 'Web Client'}) → Authorized JavaScript origins.`;
  }
  if (lower.includes('popup-blocked') || lower.includes('popup_failed_to_open')) {
    return 'Google sign-in popup was blocked by your browser. Allow popups for this site and try again.';
  }
  if (
    lower.includes('popup-closed-by-user') ||
    lower.includes('popup_closed') ||
    lower.includes('cancelled-popup-request') ||
    lower.includes('access_denied')
  ) {
    return 'Google sign-in popup was closed or access was not granted. Try again or use a 16-character App Password.';
  }
  if (lower.includes('gis_unavailable')) {
    return 'Google Identity Services could not initialize on this browser. Disable strict script blockers or connect via Gmail App Password.';
  }
  return raw || 'Google authentication failed.';
}

async function ensureGisOAuth2Loaded(timeoutMs = 4500): Promise<GoogleAccountsOAuth2 | null> {
  if (typeof window === 'undefined') return null;
  if (window.google?.accounts?.oauth2) {
    return window.google.accounts.oauth2;
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[src^="https://accounts.google.com/gsi/client"]'
  );
  if (!existingScript) {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }

  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (window.google?.accounts?.oauth2) {
      return window.google.accounts.oauth2;
    }
    await new Promise((resolve) => setTimeout(resolve, 90));
  }
  return window.google?.accounts?.oauth2 || null;
}

async function requestGisAccessToken(scopeList: string[], loginHint?: string): Promise<string> {
  const oauth2 = await ensureGisOAuth2Loaded();
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!oauth2 || !clientId) {
    throw new Error('GIS_UNAVAILABLE');
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: scopeList.join(' '),
      prompt: 'select_account',
      ...(loginHint ? { hint: loginHint } : {}),
      callback: (resp: GoogleTokenResponse) => {
        if (settled) return;
        settled = true;
        if (resp.access_token) {
          resolve(resp.access_token);
        } else {
          reject(new Error(resp.error_description || resp.error || 'OAuth consent failed.'));
        }
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        reject(new Error(err?.message || err?.type || 'GIS_POPUP_ERROR'));
      },
    });
    client.requestAccessToken({
      prompt: 'select_account',
      ...(loginHint ? { hint: loginHint } : {}),
    });
  });
}

async function fetchGoogleUserProfile(accessToken: string): Promise<{
  sub: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}> {
  const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error('Failed to retrieve Google account profile.');
  }
  const data = (await resp.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  if (!data.email) {
    throw new Error('Google account did not grant email profile permission.');
  }
  return {
    sub: data.sub || data.email.toLowerCase(),
    email: data.email.toLowerCase(),
    displayName: data.name || data.email.split('@')[0],
    emailVerified: Boolean(data.email_verified),
  };
}

export interface GoogleSignInResult {
  user: {
    uid: string;
    email: string | null;
    displayName: string | null;
    emailVerified: boolean;
  };
  idToken: string;
  googleAccessToken: string | null;
  accessToken: string | null;
  providerMode: 'firebase' | 'gis';
}

export async function googleSignIn(includeGmailScopes = true): Promise<GoogleSignInResult> {
  try {
    isSigningIn = true;
    const provider = createGoogleProvider(includeGmailScopes);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const idToken = await result.user.getIdToken();
    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
      if (result.user.email) {
        oauthTokensByEmail.set(result.user.email.toLowerCase(), credential.accessToken);
      }
    }
    return {
      user: {
        uid: result.user.uid,
        email: result.user.email,
        displayName: result.user.displayName,
        emailVerified: result.user.emailVerified,
      },
      idToken,
      googleAccessToken: credential?.accessToken || null,
      accessToken: cachedAccessToken,
      providerMode: 'firebase',
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message.toLowerCase() : '';
    const shouldTryGisFallback =
      raw.includes('unauthorized-domain') ||
      raw.includes('auth/unauthorized-domain') ||
      raw.includes('operation-not-supported');

    if (shouldTryGisFallback) {
      try {
        const scopes = includeGmailScopes
          ? ['openid', 'email', 'profile', ...SCOPES]
          : ['openid', 'email', 'profile'];
        const gisAccessToken = await requestGisAccessToken(Array.from(new Set(scopes)));
        const profile = await fetchGoogleUserProfile(gisAccessToken);

        cachedAccessToken = gisAccessToken;
        oauthTokensByEmail.set(profile.email, gisAccessToken);

        // Best-effort silent Firebase credential link so Firestore rules also work if supported
        let fbIdToken = '';
        let fbUid = `g_${profile.sub}`;
        try {
          const cred = GoogleAuthProvider.credential(null, gisAccessToken);
          const fbRes = await signInWithCredential(auth, cred);
          fbIdToken = await fbRes.user.getIdToken();
          fbUid = fbRes.user.uid;
        } catch {
          // Non-fatal: GIS token verified directly on backend server
        }

        return {
          user: {
            uid: fbUid,
            email: profile.email,
            displayName: profile.displayName,
            emailVerified: profile.emailVerified,
          },
          idToken: fbIdToken,
          googleAccessToken: gisAccessToken,
          accessToken: gisAccessToken,
          providerMode: fbIdToken ? 'firebase' : 'gis',
        };
      } catch (gisErr) {
        throw new Error(formatOAuthError(gisErr));
      }
    }
    throw new Error(formatOAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    prompt?: string;
    hint?: string;
    callback: (resp: GoogleTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => { requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void };
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

async function requestGisGmailToken(loginHint?: string): Promise<string> {
  const oauth2 = await ensureGisOAuth2Loaded();
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!oauth2 || !clientId) {
    throw new Error('GIS_UNAVAILABLE');
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(' '),
      prompt: 'consent select_account',
      ...(loginHint ? { hint: loginHint } : {}),
      callback: (resp: GoogleTokenResponse) => {
        if (settled) return;
        settled = true;
        if (resp.access_token) {
          resolve(resp.access_token);
        } else {
          reject(new Error(resp.error_description || resp.error || 'OAuth consent failed.'));
        }
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        reject(new Error(err?.message || err?.type || 'GIS_POPUP_ERROR'));
      },
    });
    client.requestAccessToken({ prompt: 'consent select_account', ...(loginHint ? { hint: loginHint } : {}) });
  });
}

async function fetchGoogleUserEmail(accessToken: string): Promise<string> {
  const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error('Failed to retrieve Google account email address.');
  }
  const data = (await resp.json()) as { email?: string };
  if (!data.email) {
    throw new Error('Google account did not grant email profile permission.');
  }
  return data.email.toLowerCase();
}

/**
 * Connects a Gmail account for sending OTPs via OAuth without replacing the user's primary Firebase session.
 * Uses Google Identity Services first (multi-account friendly), with secondary Firebase Auth popup fallback.
 */
export async function connectGmailOAuthAccount(
  loginHint?: string
): Promise<{ email: string; accessToken: string }> {
  // Path 1: Google Identity Services Token Client (clean multi-account OAuth without signing out primary user)
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (clientId) {
    try {
      const accessToken = await requestGisGmailToken(loginHint);
      const email = await fetchGoogleUserEmail(accessToken);
      cachedAccessToken = accessToken;
      oauthTokensByEmail.set(email, accessToken);
      return { email, accessToken };
    } catch (gisErr) {
      const msg = gisErr instanceof Error ? gisErr.message.toLowerCase() : '';
      // If user explicitly closed the popup, do not open a second popup immediately
      if (msg.includes('popup_closed') || msg.includes('access_denied')) {
        throw new Error(formatOAuthError(gisErr));
      }
      // Otherwise fall back to secondary Firebase Auth popup
    }
  }

  // Path 2: Secondary Firebase Auth instance (isolated from primary auth.currentUser)
  try {
    const secondaryAuth = getSecondaryLinkerAuth();
    const provider = createGoogleProvider(true, loginHint);
    const result = await signInWithPopup(secondaryAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    const email = (result.user.email || '').toLowerCase();

    if (!email) {
      throw new Error('Google account did not return an email address.');
    }
    if (!accessToken) {
      throw new Error('Google did not issue a Gmail send access token. Please allow Gmail send permissions.');
    }

    cachedAccessToken = accessToken;
    oauthTokensByEmail.set(email, accessToken);
    return { email, accessToken };
  } catch (err) {
    throw new Error(formatOAuthError(err));
  }
}

export function getCachedGmailAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCachedGmailAccessTokenForEmail(email: string): string | null {
  return oauthTokensByEmail.get(email.toLowerCase()) || null;
}

export function setCachedGmailAccessTokenForEmail(email: string, token: string): void {
  oauthTokensByEmail.set(email.toLowerCase(), token);
  cachedAccessToken = token;
}

export async function firebaseLogout(): Promise<void> {
  cachedAccessToken = null;
  oauthTokensByEmail.clear();
  await auth.signOut();
}

export async function syncUserAccountToFirestore(user: {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  telegramUsername: string;
  telegramVerified: boolean;
  apiKey: string;
  webhookSecret: string;
  webhookUrl: string;
  profileSlug: string;
  activeTheme: EmailThemeId;
  status: 'active' | 'suspended';
}): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
  const userPath = `users/${user.uid}`;
  try {
    await setDoc(
      doc(db, 'users', user.uid),
      {
        uid: user.uid,
        firstName: user.firstName.slice(0, 80),
        lastName: user.lastName.slice(0, 80),
        email: user.email.slice(0, 180),
        telegramUsername: user.telegramUsername.slice(0, 64),
        telegramVerified: Boolean(user.telegramVerified),
        apiKey: user.apiKey.slice(0, 128),
        webhookSecret: user.webhookSecret.slice(0, 128),
        webhookUrl: (user.webhookUrl || '').slice(0, 500),
        profileSlug: user.profileSlug.slice(0, 80),
        activeTheme: user.activeTheme,
        status: user.status,
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const profilePath = `public_profiles/${user.profileSlug}`;
  try {
    await setDoc(
      doc(db, 'public_profiles', user.profileSlug),
      {
        uid: user.uid,
        profileSlug: user.profileSlug,
        displayName: `${user.firstName} ${user.lastName}`.trim().slice(0, 160),
        telegramUsername: user.telegramUsername.slice(0, 64),
        telegramVerified: Boolean(user.telegramVerified),
        otpsSentCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function syncGmailSenderToFirestore(sender: {
  id: string;
  ownerId: string;
  title: string;
  email: string;
  method: 'oauth' | 'app_password';
  isActive: boolean;
  rotationOrder: number;
  otpsSent: number;
  otpsVerified: number;
  lastUsedAtMs: number;
}): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== sender.ownerId) return;
  const path = `gmail_senders/${sender.id}`;
  try {
    await setDoc(
      doc(db, 'gmail_senders', sender.id),
      {
        id: sender.id,
        ownerId: sender.ownerId,
        title: sender.title,
        email: sender.email,
        method: sender.method,
        isActive: sender.isActive,
        rotationOrder: sender.rotationOrder,
        otpsSent: sender.otpsSent,
        otpsVerified: sender.otpsVerified,
        lastUsedAtMs: sender.lastUsedAtMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveEncryptedUserBackupToFirestore(
  uid: string,
  blob: string
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !blob) return;
  try {
    await setDoc(doc(db, 'users', uid, 'gateway_backup', 'state'), {
      blob,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal backup sync warning
  }
}

export async function loadEncryptedUserBackupFromFirestore(uid: string): Promise<string | null> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return null;
  try {
    const snap = await getDocFromServer(doc(db, 'users', uid, 'gateway_backup', 'state'));
    if (snap.exists()) {
      const data = snap.data() as { blob?: string };
      return typeof data?.blob === 'string' && data.blob ? data.blob : null;
    }
  } catch {
    // Non-fatal read fallback
  }
  return null;
}

export async function saveEncryptedAdminBackupToFirestore(blob: string): Promise<void> {
  if (!auth.currentUser || !blob) return;
  try {
    await setDoc(doc(db, 'admin_backup', 'settings'), {
      blob,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal backup sync warning
  }
}

export async function loadEncryptedAdminBackupFromFirestore(): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDocFromServer(doc(db, 'admin_backup', 'settings'));
    if (snap.exists()) {
      const data = snap.data() as { blob?: string };
      return typeof data?.blob === 'string' && data.blob ? data.blob : null;
    }
  } catch {
    // Non-fatal read fallback
  }
  return null;
}

function serializeTimestampVal(v: unknown): string {
  if (v && typeof v === 'object' && 'toDate' in v && typeof (v as { toDate: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof v === 'string' && v) return v;
  return new Date().toISOString();
}

export async function loadAdminFirestoreSnapshot(): Promise<{
  users: Record<string, unknown>[];
  gmailSenders: Record<string, unknown>[];
  webhooks: Record<string, unknown>[];
  otpLogs: Record<string, unknown>[];
} | null> {
  const email = (auth.currentUser?.email || '').toLowerCase();
  if (!auth.currentUser || email !== 'pmirajmolla786@gmail.com') {
    return null;
  }

  try {
    const [usersSnap, gmailsSnap, hooksSnap, otpsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(500))),
      getDocs(query(collection(db, 'gmail_senders'), limit(500))),
      getDocs(query(collection(db, 'webhooks'), limit(500))),
      getDocs(query(collection(db, 'otp_logs'), limit(500))),
    ]);

    return {
      users: usersSnap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          uid: data.uid || d.id,
          createdAt: serializeTimestampVal(data.createdAt),
          updatedAt: serializeTimestampVal(data.updatedAt),
        };
      }),
      gmailSenders: gmailsSnap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: data.id || d.id,
          createdAt: serializeTimestampVal(data.createdAt),
          updatedAt: serializeTimestampVal(data.updatedAt),
        };
      }),
      webhooks: hooksSnap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: data.id || d.id,
          createdAt: serializeTimestampVal(data.createdAt),
          updatedAt: serializeTimestampVal(data.updatedAt),
        };
      }),
      otpLogs: otpsSnap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: data.id || d.id,
          createdAt: serializeTimestampVal(data.createdAt),
          updatedAt: serializeTimestampVal(data.updatedAt),
        };
      }),
    };
  } catch {
    return null;
  }
}
