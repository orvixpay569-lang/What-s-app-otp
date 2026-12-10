import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { EmailThemeId } from './emailThemes.js';

export interface StoredUser {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  passwordHash?: string;
  telegramUsername: string;
  telegramVerified: boolean;
  apiKey: string;
  webhookSecret: string;
  webhookUrl: string;
  profileSlug: string;
  activeTheme: EmailThemeId;
  defaultCampaignName?: string;
  defaultExpiry?: '10m' | '30m' | '1h' | '10h' | '24h';
  defaultDigits?: 4 | 5 | 6;
  senderDisplayName?: string;
  customSubjectTemplate?: string;
  status: 'active' | 'suspended';
  apiStatus?: 'active' | 'banned';
  emailVerified?: boolean;
  role: 'user' | 'admin';
  authProvider: 'password' | 'google';
  createdAt: string;
  updatedAt: string;
}

export interface StoredGmailSender {
  id: string;
  ownerId: string;
  title: string;
  email: string;
  method: 'oauth' | 'app_password' | 'whatsapp';
  encryptedAppPassword?: string;
  encryptedOAuthToken?: string;
  oauthConnectedAt?: string;
  isActive: boolean;
  rotationOrder: number;
  otpsSent: number;
  otpsVerified: number;
  lastUsedAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredOtpLog {
  id: string;
  ownerId: string;
  senderId: string;
  senderEmail: string;
  campaignName: string;
  recipientEmail: string;
  codeHash: string;
  maskedCode: string;
  digits: 4 | 5 | 6;
  expiryLabel: '10m' | '30m' | '1h' | '10h' | '24h';
  expiresAtMs: number;
  theme: EmailThemeId;
  status: 'sent' | 'verified' | 'expired' | 'failed';
  deliveryNote?: string;
  dispatchMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredWebhook {
  id: string;
  ownerId: string;
  ownerEmail: string;
  websiteUrl: string;
  lastStatus: string;
  lastResponseCode: number;
  lastTriggeredAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredNotification {
  id: string;
  targetUid: string;
  title: string;
  message: string;
  createdBy: string;
  createdAt: string;
}

export interface StoredSiteSettings {
  websiteName: string;
  logoUrl: string;
  defaultExpiry: '10m' | '30m' | '1h' | '10h' | '24h';
  defaultDigits: 4 | 5 | 6;
  telegramBotTokenSet: boolean;
  encryptedTelegramBotToken?: string;
  // Admin Gmail + App Password used for new user 5-digit signup OTP verification
  signupOtpSenderEmail?: string;
  signupOtpAppPasswordSet?: boolean;
  signupOtpAppPasswordHint?: string;
  encryptedSignupOtpAppPassword?: string;
  signupOtpEnabled?: boolean;
  // Legacy optional fields retained cleanly for backwards compatibility
  signupOtpApiUrl?: string;
  signupOtpApiKeySet?: boolean;
  signupOtpApiKeyHint?: string;
  encryptedSignupOtpApiKey?: string;
  updatedAt: string;
}

export interface GatewayDatabase {
  users: StoredUser[];
  gmailSenders: StoredGmailSender[];
  otpLogs: StoredOtpLog[];
  webhooks: StoredWebhook[];
  notifications: StoredNotification[];
  siteSettings: StoredSiteSettings;
  adminCredential: {
    email: string;
    passwordHash: string | null;
  };
  sealedBackups?: Record<string, string>;
}

const BUNDLED_DATA_DIR = path.resolve(process.cwd(), 'data');
const BUNDLED_STORE_PATH = path.join(BUNDLED_DATA_DIR, 'gateway-store.json');
const IS_VERCEL = Boolean(process.env.VERCEL || process.env.NOW_REGION);
const DATA_DIR = IS_VERCEL ? '/tmp/smart-otp-data' : BUNDLED_DATA_DIR;
const STORE_PATH = path.join(DATA_DIR, 'gateway-store.json');

const RUNTIME_KEY_MATERIAL = process.env.SESSION_SECRET || 'smart-otp-api-runtime-session-key-v1';
const ENCRYPTION_KEY = crypto.createHash('sha256').update(RUNTIME_KEY_MATERIAL).digest();

export function encryptSecret(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(cipherText: string): string {
  try {
    const parts = cipherText.split(':');
    if (parts.length !== 3) return '';
    const [ivHex, tagHex, encHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      ENCRYPTION_KEY,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecretHint(secret: string): string {
  const clean = secret.trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••' + clean.slice(-2);
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function signToken(
  payload: Record<string, unknown>,
  ttlMs = 30 * 24 * 60 * 60 * 1000
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: Date.now(), exp: Date.now() + ttlMs })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', ENCRYPTION_KEY)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyToken<T extends object>(token: string): T | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', ENCRYPTION_KEY)
      .update(`${header}.${body}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & {
      exp?: number;
    };
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

const DEFAULT_ADMIN_EMAIL = 'pmirajmolla786@gmail.com';
const DEFAULT_LOGO_URL = '/assets/aistudio/file_00000000ba40821184036019682baf97_84206089.png';

export const DEFAULT_DB: GatewayDatabase = {
  users: [],
  gmailSenders: [],
  otpLogs: [],
  webhooks: [],
  notifications: [
    {
      id: 'notif_welcome_1',
      targetUid: 'all',
      title: 'Welcome to Smart WP OTP',
      message:
        'Connect two or more Gmail accounts via Google OAuth or App Passwords to enable automatic round-robin OTP rotation.',
      createdBy: 'system',
      createdAt: new Date().toISOString(),
    },
  ],
  siteSettings: {
    websiteName: 'Smart WP OTP',
    logoUrl: DEFAULT_LOGO_URL,
    defaultExpiry: '10m',
    defaultDigits: 6,
    telegramBotTokenSet: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    signupOtpSenderEmail: '',
    signupOtpAppPasswordSet: false,
    signupOtpAppPasswordHint: '',
    signupOtpEnabled: false,
    updatedAt: new Date().toISOString(),
  },
  adminCredential: {
    email: DEFAULT_ADMIN_EMAIL,
    passwordHash: hashPassword('787244'),
  },
  sealedBackups: {},
};

let cachedDb: GatewayDatabase | null = null;
let cachedMtimeMs = 0;
let lastCloudSyncMs = 0;
let pendingCloudWrite: Promise<void> | null = null;

function normalizeLoadedDb(parsed: Partial<GatewayDatabase>): {
  loaded: GatewayDatabase;
  changed: boolean;
} {
  const existingAdminEmail = (parsed.adminCredential?.email || '').toLowerCase();
  const needsAdminMigration =
    !parsed.adminCredential?.passwordHash || existingAdminEmail !== DEFAULT_ADMIN_EMAIL;
  const currentLogo = parsed.siteSettings?.logoUrl;
  const needsLogoMigration = !currentLogo || currentLogo === '/logo.png';

  const rawAppPassword = parsed.siteSettings?.encryptedSignupOtpAppPassword
    ? decryptSecret(parsed.siteSettings.encryptedSignupOtpAppPassword)
    : '';
  const hasSignupGmail = Boolean(
    parsed.siteSettings?.signupOtpSenderEmail && rawAppPassword
  );
  const signupOtpEnabled =
    typeof parsed.siteSettings?.signupOtpEnabled === 'boolean'
      ? parsed.siteSettings.signupOtpEnabled
      : hasSignupGmail;

  const loaded: GatewayDatabase = {
    ...structuredClone(DEFAULT_DB),
    ...parsed,
    users: Array.isArray(parsed.users) ? parsed.users : [],
    gmailSenders: Array.isArray(parsed.gmailSenders) ? parsed.gmailSenders : [],
    otpLogs: Array.isArray(parsed.otpLogs) ? parsed.otpLogs : [],
    webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
    notifications: Array.isArray(parsed.notifications)
      ? parsed.notifications
      : structuredClone(DEFAULT_DB.notifications),
    sealedBackups:
      parsed.sealedBackups && typeof parsed.sealedBackups === 'object'
        ? parsed.sealedBackups
        : {},
    siteSettings: {
      ...DEFAULT_DB.siteSettings,
      ...(parsed.siteSettings || {}),
      logoUrl: needsLogoMigration ? DEFAULT_LOGO_URL : currentLogo!,
      telegramBotTokenSet: Boolean(
        process.env.TELEGRAM_BOT_TOKEN || parsed.siteSettings?.encryptedTelegramBotToken
      ),
      signupOtpSenderEmail: String(parsed.siteSettings?.signupOtpSenderEmail || '')
        .trim()
        .toLowerCase(),
      signupOtpAppPasswordSet: Boolean(rawAppPassword),
      signupOtpAppPasswordHint: rawAppPassword ? maskSecretHint(rawAppPassword) : '',
      signupOtpEnabled,
    },
    adminCredential: {
      email: DEFAULT_ADMIN_EMAIL,
      passwordHash: needsAdminMigration
        ? hashPassword('787244')
        : (parsed.adminCredential?.passwordHash ?? hashPassword('787244')),
    },
  };

  let dataRepaired = false;

  // Recover any user records/senders/logs/webhooks stored inside sealedBackups
  if (loaded.sealedBackups) {
    for (const [key, blob] of Object.entries(loaded.sealedBackups)) {
      if (key === 'admin_settings' || typeof blob !== 'string' || !blob) continue;
      const decrypted = decryptSecret(blob);
      if (!decrypted) continue;
      try {
        const recovered = JSON.parse(decrypted) as {
          user?: StoredUser;
          senders?: StoredGmailSender[];
          otpLogs?: StoredOtpLog[];
          webhooks?: StoredWebhook[];
        };
        if (recovered.user && recovered.user.email) {
          const emailLower = recovered.user.email.toLowerCase();
          const existsUser = loaded.users.some(
            (u) => u.uid === recovered.user!.uid || u.email.toLowerCase() === emailLower
          );
          if (!existsUser) {
            loaded.users.push({
              ...recovered.user,
              email: emailLower,
              role: emailLower === DEFAULT_ADMIN_EMAIL ? 'admin' : 'user',
            });
            dataRepaired = true;
          }
        }
        if (Array.isArray(recovered.senders)) {
          for (const s of recovered.senders) {
            if (!s?.id || !s?.email) continue;
            if (!loaded.gmailSenders.some((x) => x.id === s.id)) {
              loaded.gmailSenders.push(s);
              dataRepaired = true;
            }
          }
        }
        if (Array.isArray(recovered.otpLogs)) {
          for (const l of recovered.otpLogs) {
            if (!l?.id) continue;
            if (!loaded.otpLogs.some((x) => x.id === l.id)) {
              loaded.otpLogs.push(l);
              dataRepaired = true;
            }
          }
        }
        if (Array.isArray(recovered.webhooks)) {
          for (const w of recovered.webhooks) {
            if (!w?.id || !w?.websiteUrl) continue;
            if (!loaded.webhooks.some((x) => x.id === w.id || x.ownerId === w.ownerId)) {
              loaded.webhooks.push(w);
              dataRepaired = true;
            }
          }
        }
      } catch {
        // Ignore malformed sealed backups
      }
    }
  }

  // Strictly enforce that only pmirajmolla786@gmail.com can have role === 'admin'
  for (const u of loaded.users) {
    const emailLower = u.email.toLowerCase();
    if (emailLower !== u.email) {
      u.email = emailLower;
      dataRepaired = true;
    }
    if (emailLower === DEFAULT_ADMIN_EMAIL) {
      if (u.role !== 'admin') {
        u.role = 'admin';
        dataRepaired = true;
      }
      if (u.status !== 'active') {
        u.status = 'active';
        dataRepaired = true;
      }
    } else if (u.role === 'admin') {
      u.role = 'user';
      dataRepaired = true;
    }
    if (u.webhookUrl && !loaded.webhooks.some((w) => w.ownerId === u.uid)) {
      const now = u.updatedAt || new Date().toISOString();
      loaded.webhooks.push({
        id: `wh_${crypto.createHash('md5').update(u.uid).digest('hex').slice(0, 12)}`,
        ownerId: u.uid,
        ownerEmail: u.email,
        websiteUrl: u.webhookUrl,
        lastStatus: 'configured',
        lastResponseCode: 0,
        lastTriggeredAtMs: 0,
        createdAt: now,
        updatedAt: now,
      });
      dataRepaired = true;
    }
  }

  return {
    loaded,
    changed: needsAdminMigration || needsLogoMigration || dataRepaired,
  };
}

// ============================================================================
// Unified Cloud Persistence Drivers
// Priority: Upstash Redis / Vercel KV -> Firebase Firestore Service Account -> Local Disk
// ============================================================================

function getKvConfig(): { url: string; token: string; provider: 'vercel_kv' | 'upstash_redis' } | null {
  const upstashUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const upstashToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (upstashUrl && upstashToken) {
    return { url: upstashUrl.replace(/\/+$/, ''), token: upstashToken, provider: 'upstash_redis' };
  }
  const kvUrl = (process.env.KV_REST_API_URL || '').trim();
  const kvToken = (process.env.KV_REST_API_TOKEN || '').trim();
  if (kvUrl && kvToken) {
    return { url: kvUrl.replace(/\/+$/, ''), token: kvToken, provider: 'vercel_kv' };
  }
  return null;
}

let cachedServiceAuth: { token: string; expiresAtMs: number } | null = null;

function parseFirebaseServiceAccount(): {
  client_email: string;
  private_key: string;
  project_id: string;
} | null {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawJson) return null;
  try {
    const sa = JSON.parse(rawJson) as {
      client_email?: string;
      private_key?: string;
      project_id?: string;
    };
    if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
    return {
      client_email: sa.client_email,
      private_key: sa.private_key.replace(/\\n/g, '\n'),
      project_id: sa.project_id,
    };
  } catch {
    return null;
  }
}

export async function getFirebaseServiceAccessToken(): Promise<{
  token: string;
  projectId: string;
  databaseId: string;
} | null> {
  const sa = parseFirebaseServiceAccount();
  if (!sa) return null;

  try {
    let databaseId = '(default)';
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        firestoreDatabaseId?: string;
      };
      if (cfg.firestoreDatabaseId) databaseId = cfg.firestoreDatabaseId;
      if ((process.env.FIREBASE_DATABASE_ID || '').trim()) databaseId = process.env.FIREBASE_DATABASE_ID!.trim();
    } catch {
      // use default database
    }

    if (cachedServiceAuth && Date.now() < cachedServiceAuth.expiresAtMs - 60000) {
      return { token: cachedServiceAuth.token, projectId: sa.project_id, databaseId };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString(
      'base64url'
    );
    const claim = Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat: nowSec,
        exp: nowSec + 3600,
      })
    ).toString('base64url');
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${header}.${claim}`);
    const sig = signer.sign(sa.private_key, 'base64url');
    const jwt = `${header}.${claim}.${sig}`;

    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
    });
    if (!tokenResp.ok) return null;
    const tokenJson = (await tokenResp.json()) as { access_token?: string; expires_in?: number };
    if (!tokenJson.access_token) return null;

    cachedServiceAuth = {
      token: tokenJson.access_token,
      expiresAtMs: Date.now() + (tokenJson.expires_in || 3600) * 1000,
    };
    return { token: cachedServiceAuth.token, projectId: sa.project_id, databaseId };
  } catch {
    return null;
  }
}

export function getDatabaseDriverInfo(): {
  driver: 'upstash_redis' | 'vercel_kv' | 'firebase_firestore' | 'local_disk';
  persistentCloud: boolean;
  isVercel: boolean;
} {
  const kv = getKvConfig();
  if (kv) return { driver: kv.provider, persistentCloud: true, isVercel: IS_VERCEL };
  if (parseFirebaseServiceAccount()) {
    return { driver: 'firebase_firestore', persistentCloud: true, isVercel: IS_VERCEL };
  }
  return { driver: 'local_disk', persistentCloud: false, isVercel: IS_VERCEL };
}

export function isCloudStoreConfigured(): boolean {
  return Boolean(getKvConfig() || parseFirebaseServiceAccount());
}

function writeLocalStoreFile(db: GatewayDatabase): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
    cachedMtimeMs = fs.statSync(STORE_PATH).mtimeMs;
  } catch (err) {
    console.warn('Unable to persist store to disk:', err instanceof Error ? err.message : err);
  }
}

async function readFromCloud(): Promise<string> {
  const kv = getKvConfig();
  if (kv) {
    const resp = await fetch(`${kv.url}/get/smart_otp_gateway_db_v1`, {
      headers: { Authorization: `Bearer ${kv.token}` },
    });
    if (resp.ok) {
      const data = (await resp.json()) as { result?: string | null };
      if (typeof data.result === 'string' && data.result.length > 0) {
        let raw = data.result.trim();
        // Recover from legacy double-stringified JSON stored in Redis
        if (raw.startsWith('"')) {
          try {
            const unwrapped = JSON.parse(raw) as unknown;
            if (typeof unwrapped === 'string') raw = unwrapped.trim();
          } catch {
            // keep raw
          }
        }
        if (raw.startsWith('{')) {
          return raw;
        }
      }
    }
  }

  const fb = await getFirebaseServiceAccessToken();
  if (fb) {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fb.projectId)}/databases/${encodeURIComponent(fb.databaseId)}/documents/gateway_system/store_v1`;
    const resp = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${fb.token}` },
    });
    if (resp.ok) {
      const docData = (await resp.json()) as { fields?: { payload?: { stringValue?: string } } };
      if (docData.fields?.payload?.stringValue) {
        return docData.fields.payload.stringValue;
      }
    }
  }
  return '';
}

async function pushDbToCloud(db: GatewayDatabase): Promise<void> {
  if (!isCloudStoreConfigured()) return;
  const serialized = JSON.stringify(db);
  try {
    const kv = getKvConfig();
    if (kv) {
      await fetch(`${kv.url}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kv.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['SET', 'smart_otp_gateway_db_v1', serialized]),
      });
    }

    const fb = await getFirebaseServiceAccessToken();
    if (fb) {
      const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fb.projectId)}/databases/${encodeURIComponent(fb.databaseId)}/documents/gateway_system/store_v1`;
      const resp = await fetch(docUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${fb.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            payload: { stringValue: serialized },
            updatedAt: { stringValue: new Date().toISOString() },
          },
        }),
      });
      if (!resp.ok) {
        console.warn('Firestore cloud store write status:', resp.status);
      }
    }
    lastCloudSyncMs = Date.now();
  } catch (err) {
    console.warn('Cloud store persist warning:', err instanceof Error ? err.message : err);
  }
}

export async function hydrateDbFromCloud(force = false): Promise<void> {
  if (!isCloudStoreConfigured()) return;
  if (!force && cachedDb && Date.now() - lastCloudSyncMs < 2000) return;

  try {
    const rawJson = await readFromCloud();
    if (rawJson) {
      const parsed = JSON.parse(rawJson) as Partial<GatewayDatabase>;
      const { loaded } = normalizeLoadedDb(parsed);
      cachedDb = loaded;
      lastCloudSyncMs = Date.now();
      writeLocalStoreFile(loaded);
    } else {
      const local = loadDb();
      lastCloudSyncMs = Date.now();
      await pushDbToCloud(local);
    }
  } catch (err) {
    console.warn('Cloud store hydrate warning:', err instanceof Error ? err.message : err);
  }
}

export async function flushCloudStore(): Promise<void> {
  if (pendingCloudWrite) {
    try {
      await pendingCloudWrite;
    } catch {
      // logged in pushDbToCloud
    } finally {
      pendingCloudWrite = null;
    }
  }
}

export function loadDb(): GatewayDatabase {
  if (cachedDb) {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const stat = fs.statSync(STORE_PATH);
        if (stat.mtimeMs <= cachedMtimeMs) {
          return cachedDb;
        }
      } else {
        return cachedDb;
      }
    } catch {
      return cachedDb;
    }
  }

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      if (IS_VERCEL && fs.existsSync(BUNDLED_STORE_PATH)) {
        fs.copyFileSync(BUNDLED_STORE_PATH, STORE_PATH);
      } else {
        const initial = structuredClone(DEFAULT_DB);
        writeLocalStoreFile(initial);
        cachedDb = initial;
        return cachedDb;
      }
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<GatewayDatabase>;
    const { loaded, changed } = normalizeLoadedDb(parsed);
    cachedDb = loaded;
    try {
      cachedMtimeMs = fs.statSync(STORE_PATH).mtimeMs;
    } catch {
      cachedMtimeMs = Date.now();
    }
    if (changed) {
      saveDb(loaded);
    }
    return loaded;
  } catch {
    cachedDb = structuredClone(DEFAULT_DB);
    return cachedDb;
  }
}

export function saveDb(db: GatewayDatabase): void {
  cachedDb = db;
  writeLocalStoreFile(db);
  if (isCloudStoreConfigured()) {
    pendingCloudWrite = pushDbToCloud(db);
  }
}

export function sanitizeUser(user: StoredUser): Omit<StoredUser, 'passwordHash'> {
  const { passwordHash: _removed, ...rest } = user;
  return {
    ...rest,
    apiStatus: rest.apiStatus || 'active',
  };
}

export function sanitizeSender(
  sender: StoredGmailSender
): Omit<StoredGmailSender, 'encryptedAppPassword' | 'encryptedOAuthToken'> & {
  hasOAuthToken: boolean;
  hasAppPassword: boolean;
} {
  const { encryptedAppPassword, encryptedOAuthToken, ...rest } = sender;
  return {
    ...rest,
    hasOAuthToken: Boolean(encryptedOAuthToken),
    hasAppPassword: Boolean(encryptedAppPassword),
  };
}
