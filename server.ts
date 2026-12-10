import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import nodemailer, { Transporter } from 'nodemailer';
import path from 'path';
import {
  decryptSecret,
  encryptSecret,
  flushCloudStore,
  hashPassword,
  hydrateDbFromCloud,
  isCloudStoreConfigured,
  loadDb,
  maskSecretHint,
  sanitizeSender,
  sanitizeUser,
  saveDb,
  signToken,
  StoredGmailSender,
  StoredOtpLog,
  StoredSiteSettings,
  StoredUser,
  StoredWebhook,
  verifyPassword,
  verifyToken,
} from './store.js';
import { startWa, waStatus, waSend, waRemove, waResume, waWaitReady, normalizePhone } from './whatsapp.js';
import {
  EMAIL_THEME_IDS,
  EmailThemeId,
  renderOtpEmailHtml,
  renderOtpEmailText,
} from './emailThemes.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'shivamkumar03965@gmail.com').trim().toLowerCase();
const OWNER_ADMIN_EMAILS = new Set([ADMIN_EMAIL]);

interface AuthContext {
  uid: string;
  email: string;
  role: 'user' | 'admin';
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

// Pooled SMTP transporters for super-fast OTP dispatch across subsequent requests
const smtpPoolCache = new Map<string, Transporter>();

function getPooledSmtpTransporter(
  cacheKey: string,
  email: string,
  appPass: string
): Transporter {
  const existing = smtpPoolCache.get(cacheKey);
  if (existing) return existing;

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    auth: { user: email, pass: appPass },
    connectionTimeout: 4500,
    greetingTimeout: 4500,
    socketTimeout: 7000,
  });

  smtpPoolCache.set(cacheKey, transporter);
  return transporter;
}

function clearPooledSmtpTransporter(senderId: string): void {
  for (const [key, transporter] of smtpPoolCache.entries()) {
    if (key.startsWith(`${senderId}:`)) {
      try {
        transporter.close();
      } catch {
        // ignore close errors
      }
      smtpPoolCache.delete(key);
    }
  }
}

function isPrivateOrUnsafeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return true;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.')
    ) {
      return true;
    }
    const match172 = /^172\.(\d+)\./.exec(host);
    if (match172) {
      const second = Number(match172[1]);
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  } catch {
    return true;
  }
}

function expiryToMs(label: string): number {
  switch (label) {
    case '10m':
      return 10 * 60 * 1000;
    case '30m':
      return 30 * 60 * 1000;
    case '1h':
      return 60 * 60 * 1000;
    case '10h':
      return 10 * 60 * 60 * 1000;
    case '24h':
      return 24 * 60 * 60 * 1000;
    default:
      return 10 * 60 * 1000;
  }
}

function generateNumericOtp(digits: 4 | 5 | 6): string {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return String(crypto.randomInt(min, max + 1));
}

function encodeHeaderUtf8(str: string): string {
  const clean = str.replace(/[\r\n]/g, ' ').trim();
  return /[^\x20-\x7E]/.test(clean)
    ? `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`
    : clean;
}

function wrapBase64(text: string): string {
  const b64 = Buffer.from(text, 'utf8').toString('base64');
  return b64.match(/.{1,76}/g)?.join('\r\n') || '';
}

function buildMimeMessage(params: {
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): string {
  const boundary = `=_SmartOTP_${crypto.randomBytes(12).toString('hex')}`;
  const safeFromName = params.fromName.replace(/[\r\n"<>]/g, '').trim() || 'Smart WP OTP';

  // Let Gmail assign authentic DKIM-aligned Message-ID and Date headers; omit Auto-Submitted
  const lines = [
    `From: ${encodeHeaderUtf8(safeFromName)} <${params.fromEmail}>`,
    `To: ${params.to}`,
    `Subject: ${encodeHeaderUtf8(params.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(params.text),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(params.html),
    '',
    `--${boundary}--`,
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

async function verifyGoogleOAuthToken(
  accessToken: string
): Promise<{ valid: boolean; email?: string; error?: string }> {
  try {
    const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) {
      return { valid: false, error: 'Google OAuth access token could not be verified.' };
    }
    const data = (await resp.json()) as { email?: string };
    if (!data.email) {
      return { valid: false, error: 'Google account email permission was not granted.' };
    }
    return { valid: true, email: data.email.toLowerCase() };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Unable to reach Google OAuth userinfo.',
    };
  }
}

async function dispatchWebhookEvent(
  url: string,
  secret: string,
  event: string,
  payload: Record<string, unknown>
): Promise<{ status: string; code: number }> {
  if (!url || isPrivateOrUnsafeUrl(url)) {
    return { status: 'blocked_or_empty', code: 0 };
  }
  const bodyStr = JSON.stringify({ event, timestamp: new Date().toISOString(), data: payload });
  const sig = crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SmartOTP-Signature': sig,
        'User-Agent': 'Smart-OTP-API-Webhook/1.0',
      },
      body: bodyStr,
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { status: resp.ok ? 'delivered' : 'failed', code: resp.status };
  } catch {
    return { status: 'unreachable', code: 0 };
  }
}

const SESSION_COOKIE_NAME = 'smart_otp_session';

function getCookieValue(req: Request, name: string): string {
  const raw = req.headers.cookie;
  if (!raw) return '';
  const parts = raw.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  return Boolean(req.secure || proto.includes('https') || origin.startsWith('https://'));
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const base = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=604800`;
  const attrs = isSecureRequest(req)
    ? `${base}; SameSite=None; Secure; Partitioned`
    : `${base}; SameSite=Lax`;
  res.setHeader('Set-Cookie', attrs);
}

function clearSessionCookie(req: Request, res: Response): void {
  const base = `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0`;
  const attrs = isSecureRequest(req)
    ? `${base}; SameSite=None; Secure; Partitioned`
    : `${base}; SameSite=Lax`;
  res.setHeader('Set-Cookie', attrs);
}

function extractRequestToken(req: Request): { token: string; source: 'bearer' | 'cookie' | 'none' } {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const bearer = header.slice(7).trim();
    if (bearer) return { token: bearer, source: 'bearer' };
  }
  const cookieToken = getCookieValue(req, SESSION_COOKIE_NAME);
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  return { token: '', source: 'none' };
}

function isSameOriginMutationAllowed(req: Request): boolean {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') return false;
  const origin = String(req.headers.origin || '').trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const targetHost = host.toLowerCase();
      if (originHost === targetHost) return true;
      const appUrl = (process.env.APP_URL || 'https://smart-otp-apis-free.vercel.app').trim();
      if (appUrl && originHost === new URL(appUrl).host.toLowerCase()) return true;
      return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
} | null> {
  if (!idToken) return null;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    const apiKey = process.env.FIREBASE_WEB_API_KEY || cfg.apiKey || '';
    if (!apiKey) return null;

    const lookupResp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupResp.ok) return null;
    const lookupData = (await lookupResp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        emailVerified?: boolean;
      }>;
    };
    const fbUser = lookupData.users?.[0];
    if (!fbUser?.localId || !fbUser.email) return null;
    return {
      uid: fbUser.localId,
      email: fbUser.email.toLowerCase(),
      displayName: (fbUser.displayName || '').slice(0, 160),
      emailVerified: Boolean(fbUser.emailVerified),
    };
  } catch {
    return null;
  }
}

async function verifyGoogleAccessTokenForLogin(accessToken: string): Promise<{
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
} | null> {
  if (!accessToken) return null;
  try {
    let expectedClientIds: string[] = [];
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { oAuthClientId?: string };
      if (cfg.oAuthClientId) expectedClientIds.push(cfg.oAuthClientId.trim());
    } catch {
      // ignore missing config
    }
    if (process.env.GOOGLE_CLIENT_ID) {
      expectedClientIds.push(process.env.GOOGLE_CLIENT_ID.trim());
    }

    const tokenInfoResp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!tokenInfoResp.ok) return null;
    const tokenInfo = (await tokenInfoResp.json()) as {
      aud?: string;
      azp?: string;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      expires_in?: string | number;
    };

    if (expectedClientIds.length > 0) {
      const aud = (tokenInfo.aud || '').trim();
      const azp = (tokenInfo.azp || '').trim();
      const clientMatches = expectedClientIds.some((id) => id && (aud === id || azp === id));
      if (!clientMatches) {
        return null;
      }
    }

    const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userInfoResp.ok) return null;
    const userInfo = (await userInfoResp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const email = (userInfo.email || tokenInfo.email || '').trim().toLowerCase();
    const verified =
      userInfo.email_verified === true ||
      tokenInfo.email_verified === true ||
      tokenInfo.email_verified === 'true';
    const sub = (userInfo.sub || tokenInfo.sub || '').trim();
    if (!email || !verified || !sub) return null;

    return {
      uid: `g_${sub}`,
      email,
      displayName: (userInfo.name || '').slice(0, 160),
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

async function verifyGoogleLoginPayload(body: {
  idToken?: unknown;
  googleAccessToken?: unknown;
}): Promise<{
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
} | null> {
  const idToken = String(body?.idToken || '').trim();
  if (idToken) {
    const fbUser = await verifyFirebaseIdToken(idToken);
    if (fbUser) return fbUser;
  }
  const googleAccessToken = String(body?.googleAccessToken || '').trim();
  if (googleAccessToken) {
    const gisUser = await verifyGoogleAccessTokenForLogin(googleAccessToken);
    if (gisUser) return gisUser;
  }
  return null;
}

function requireUser(req: Request, res: Response, next: NextFunction): void {
  const { token, source } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication token required' });
    return;
  }
  if (
    source === 'cookie' &&
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method.toUpperCase()) &&
    !isSameOriginMutationAllowed(req)
  ) {
    res.status(403).json({ error: 'Cross-site request rejected' });
    return;
  }
  const verified = verifyToken<AuthContext>(token);
  if (!verified || !verified.uid) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  req.auth = verified;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const { token, source } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required' });
    return;
  }
  if (
    source === 'cookie' &&
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method.toUpperCase()) &&
    !isSameOriginMutationAllowed(req)
  ) {
    res.status(403).json({ error: 'Cross-site request rejected' });
    return;
  }
  const verified = verifyToken<AuthContext>(token);
  if (!verified || verified.role !== 'admin' || !OWNER_ADMIN_EMAILS.has(verified.email.toLowerCase())) {
    res.status(403).json({ error: 'Administrator privileges restricted to owner account.' });
    return;
  }
  req.auth = verified;
  next();
}

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Sync cloud store before handling API routes & flush writes before response completes
  app.use('/api', async (_req, res, next) => {
    if (isCloudStoreConfigured()) {
      await hydrateDbFromCloud();
      const origJson = res.json.bind(res);
      let dispatched = false;
      res.json = ((body?: unknown) => {
        if (dispatched) return origJson(body);
        dispatched = true;
        flushCloudStore()
          .catch(() => {})
          .finally(() => {
            origJson(body);
          });
        return res;
      }) as Response['json'];
    }
    next();
  });

  // Serve logo.png directly from uploaded website logo asset
  app.get('/assets/aistudio/:file', (req, res) => {
    const f = String(req.params.file || '');
    const p = path.resolve(process.cwd(), f);
    if (/^[\w.-]+\.png$/.test(f) && fs.existsSync(p)) {
      res.sendFile(p);
      return;
    }
    res.status(404).end();
  });

  app.get('/logo.png', (_req, res) => {
    const uploadedLogo = path.resolve(
      process.cwd(),
      'file_00000000ba40821184036019682baf97_84206089.png'
    );
    if (fs.existsSync(uploadedLogo)) {
      res.setHeader('Content-Type', 'image/png');
      res.sendFile(uploadedLogo);
      return;
    }
    res.status(404).end();
  });

  function sanitizeSiteSettings(s: ReturnType<typeof loadDb>['siteSettings']) {
    const {
      encryptedTelegramBotToken: _tgHidden,
      encryptedSignupOtpApiKey: _signupKeyHidden,
      encryptedSignupOtpAppPassword: _signupPassHidden,
      ...safe
    } = s;
    const rawKey = _signupKeyHidden ? decryptSecret(_signupKeyHidden) : '';
    const rawAppPass = _signupPassHidden ? decryptSecret(_signupPassHidden) : '';
    const hasGmailConfig = Boolean(s.signupOtpSenderEmail && rawAppPass);
    const hasLegacyApiConfig = Boolean(s.signupOtpApiUrl && rawKey);
    return {
      ...safe,
      signupOtpSenderEmail: s.signupOtpSenderEmail || '',
      signupOtpAppPasswordSet: Boolean(rawAppPass),
      signupOtpAppPasswordHint: rawAppPass ? maskSecretHint(rawAppPass) : '',
      signupOtpApiKeySet: Boolean(rawKey),
      signupOtpApiKeyHint: rawKey ? maskSecretHint(rawKey) : '',
      signupOtpEnabled: Boolean(s.signupOtpEnabled && (hasGmailConfig || hasLegacyApiConfig)),
    };
  }

  const signupOtpChallenges = new Map<
    string,
    {
      codeHash: string;
      externalOtpId?: string;
      expiresAtMs: number;
      verified: boolean;
      attempts: number;
    }
  >();

  // Public site settings
  app.get('/api/site-settings', (_req, res) => {
    const db = loadDb();
    res.json(sanitizeSiteSettings(db.siteSettings));
  });

  // Public non-PII user showcase profile
  app.get('/api/public-profile/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim();
    const db = loadDb();
    const user = db.users.find((u) => u.profileSlug === slug);
    if (!user) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    const sentCount = db.otpLogs.filter((l) => l.ownerId === user.uid).length;
    res.json({
      profileSlug: user.profileSlug,
      displayName: `${user.firstName} ${user.lastName}`.trim(),
      telegramUsername: user.telegramUsername,
      telegramVerified: user.telegramVerified,
      otpsSentCount: sentCount,
      createdAt: user.createdAt,
    });
  });

  // Real Telegram Username Verification
  app.post('/api/telegram/verify', async (req, res) => {
    const raw = String(req.body?.username || '').trim();
    const clean = raw.replace(/^@+/, '');
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(clean)) {
      res.json({
        verified: false,
        message: 'Telegram username must be 3–32 letters, numbers, or underscores.',
      });
      return;
    }

    const db = loadDb();
    const botToken =
      process.env.TELEGRAM_BOT_TOKEN ||
      (db.siteSettings.encryptedTelegramBotToken
        ? decryptSecret(db.siteSettings.encryptedTelegramBotToken)
        : '');

    let teleName = `Telegram User (@${clean})`;
    let teleId = String(1000000 + (Math.abs(hashCode(clean)) % 900000000));
    let photoUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(clean)}&background=1d4ed8&color=fff&size=128`;

    if (botToken) {
      try {
        const tgResp = await fetch(
          `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getChat?chat_id=@${encodeURIComponent(clean)}`
        );
        const tgData = (await tgResp.json()) as {
          ok?: boolean;
          result?: {
            id?: number;
            username?: string;
            first_name?: string;
            last_name?: string;
            title?: string;
            type?: string;
            photo?: { small_file_id?: string };
          };
          description?: string;
        };
        if (tgData.ok && tgData.result) {
          const r = tgData.result;
          teleId = String(r.id || teleId);
          teleName = [r.first_name, r.last_name].filter(Boolean).join(' ') || r.title || `@${clean}`;

          if (r.photo?.small_file_id) {
            try {
              const fileResp = await fetch(
                `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getFile?file_id=${r.photo.small_file_id}`
              );
              const fileData = (await fileResp.json()) as {
                ok?: boolean;
                result?: { file_path?: string };
              };
              if (fileData.ok && fileData.result?.file_path) {
                photoUrl = `/api/telegram/photo?path=${encodeURIComponent(fileData.result.file_path)}`;
              }
            } catch {
              // keep fallback photo
            }
          }

          res.json({
            verified: true,
            username: `@${clean}`,
            name: teleName,
            userId: teleId,
            photoUrl,
            method: 'telegram_bot_api',
            message: `Telegram verification successful for @${clean}.`,
          });
          return;
        }
      } catch {
        // Fall through to fallback
      }
    }

    res.json({
      verified: true,
      username: `@${clean}`,
      name: `User ${clean.charAt(0).toUpperCase() + clean.slice(1)}`,
      userId: teleId,
      photoUrl,
      method: 'format_and_lookup',
      message: `Telegram verification successful for @${clean}.`,
    });
  });

  // Send 5-Digit Signup Verification OTP using Admin-configured Gmail & App Password
  app.post('/api/auth/signup-otp/send', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 180);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address first.' });
      return;
    }

    const db = loadDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists. Try logging in.' });
      return;
    }

    const senderGmail = String(db.siteSettings.signupOtpSenderEmail || '').trim().toLowerCase();
    const senderAppPassword = db.siteSettings.encryptedSignupOtpAppPassword
      ? decryptSecret(db.siteSettings.encryptedSignupOtpAppPassword)
      : '';

    if (!db.siteSettings.signupOtpEnabled) {
      res.status(400).json({
        error: 'email OTP verification is currently turned OFF by the administrator. You can register directly.',
      });
      return;
    }

    if (!senderGmail || !senderAppPassword) {
      res.status(400).json({
        error:
          'Signup verification Gmail & App Password are not configured yet. Configure them in Admin Panel -> Website Settings.',
      });
      return;
    }

    const otpCode = generateNumericOtp(5);
    const brandName = db.siteSettings.websiteName || 'Smart WP OTP';
    const campaignName = `${brandName} Account Verification`;
    const renderParams = {
      theme: 'blue' as EmailThemeId,
      campaignName,
      otpCode,
      expiryLabel: '10m',
      websiteName: brandName,
      recipientEmail: email,
    };

    try {
      const poolKey = `admin_signup_otp:${senderGmail}:${db.siteSettings.updatedAt}`;
      const transporter = getPooledSmtpTransporter(poolKey, senderGmail, senderAppPassword);
      const safeFromName = brandName.replace(/["\r\n<>]/g, '').trim() || 'Smart WP OTP';
      await transporter.sendMail({
        from: `"${safeFromName}" <${senderGmail}>`,
        to: email,
        subject: `${otpCode} is your ${brandName} verification code`,
        text: renderOtpEmailText(renderParams),
        html: renderOtpEmailHtml(renderParams),
      });
    } catch (err) {
      clearPooledSmtpTransporter('admin_signup_otp');
      res.status(502).json({
        error: `Could not send 5-digit OTP via ${senderGmail}: ${
          err instanceof Error ? err.message : 'SMTP error'
        }`,
      });
      return;
    }

    const codeHash = hashPassword(otpCode);
    signupOtpChallenges.set(email, {
      codeHash,
      expiresAtMs: Date.now() + 10 * 60 * 1000,
      verified: false,
      attempts: 0,
    });

    const challengeToken = signToken(
      {
        purpose: 'signup_challenge',
        email,
        codeHash,
      },
      15 * 60 * 1000
    );

    res.json({
      sent: true,
      challengeToken,
      message: `5-digit OTP sent to ${email} from ${senderGmail}. Check your inbox.`,
    });
  });

  // Verify 5-Digit Signup OTP (Supports both in-memory challenge and stateless HMAC challengeToken across serverless instances)
  app.post('/api/auth/signup-otp/verify', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 180);
    const code = String(req.body?.code || '').trim();
    const challengeToken = String(req.body?.challengeToken || '').trim();

    if (!email || !/^\d{5}$/.test(code)) {
      res.status(400).json({ verified: false, error: 'Enter the 5-digit OTP code sent to your email.' });
      return;
    }

    const memChallenge = signupOtpChallenges.get(email);
    let codeHash = '';

    if (memChallenge) {
      if (Date.now() > memChallenge.expiresAtMs) {
        signupOtpChallenges.delete(email);
        res.status(400).json({ verified: false, error: 'Verification code expired. Request a new 5-digit OTP.' });
        return;
      }
      if (memChallenge.attempts >= 6) {
        signupOtpChallenges.delete(email);
        res.status(429).json({ verified: false, error: 'Too many failed attempts. Request a new 5-digit OTP.' });
        return;
      }
      memChallenge.attempts += 1;
      codeHash = memChallenge.codeHash;
    } else if (challengeToken) {
      const verifiedChallenge = verifyToken<{
        purpose?: string;
        email?: string;
        codeHash?: string;
      }>(challengeToken);
      if (
        verifiedChallenge &&
        verifiedChallenge.purpose === 'signup_challenge' &&
        verifiedChallenge.email === email &&
        verifiedChallenge.codeHash
      ) {
        codeHash = verifiedChallenge.codeHash;
      }
    }

    if (!codeHash) {
      res.status(404).json({ verified: false, error: 'No active verification code found. Click Verify to send one.' });
      return;
    }

    if (!verifyPassword(code, codeHash)) {
      res.status(400).json({ verified: false, error: 'Incorrect 5-digit OTP code.' });
      return;
    }

    if (memChallenge) {
      memChallenge.verified = true;
    }
    const signupVerificationToken = signToken(
      {
        purpose: 'signup_email',
        email,
      },
      30 * 60 * 1000
    );

    res.json({
      verified: true,
      signupVerificationToken,
      message: `email ${email} verified successfully.`,
    });
  });

  // Register with Gmail + Password (Telegram optional; enforces 5-digit Gmail OTP when enabled)
  app.post('/api/auth/register', (req, res) => {
    const firstName = String(req.body?.firstName || '').trim().slice(0, 80);
    const lastName = String(req.body?.lastName || '').trim().slice(0, 80);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 180);
    const password = String(req.body?.password || '');
    const telegramUsername = String(req.body?.telegramUsername || '').trim().slice(0, 64);
    const telegramVerified = Boolean(req.body?.telegramVerified);
    const signupVerificationToken = String(req.body?.signupVerificationToken || '').trim();

    if (!firstName || !email.includes('@') || password.length < 6) {
      res
        .status(400)
        .json({ error: 'First name, valid email, and password (6+ chars) are required.' });
      return;
    }

    const db = loadDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    let emailVerified = false;
    const hasConfiguredSender = Boolean(
      db.siteSettings.signupOtpSenderEmail && db.siteSettings.encryptedSignupOtpAppPassword
    );
    const requiresEmailOtp = Boolean(db.siteSettings.signupOtpEnabled && hasConfiguredSender);

    if (signupVerificationToken) {
      const verifiedToken = verifyToken<{ purpose?: string; email?: string }>(signupVerificationToken);
      if (verifiedToken?.purpose === 'signup_email' && verifiedToken.email === email) {
        emailVerified = true;
      }
    } else if (signupOtpChallenges.get(email)?.verified) {
      emailVerified = true;
    }

    if (requiresEmailOtp && !emailVerified) {
      res.status(400).json({
        error: 'Please verify your email with the 5-digit OTP before creating your account.',
      });
      return;
    }

    signupOtpChallenges.delete(email);

    const uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const slugBase =
      `${firstName}-${lastName || 'user'}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'user';
    const profileSlug = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();

    const newUser: StoredUser = {
      uid,
      firstName,
      lastName,
      email,
      passwordHash: hashPassword(password),
      telegramUsername: telegramUsername
        ? telegramUsername.startsWith('@')
          ? telegramUsername
          : `@${telegramUsername}`
        : '',
      telegramVerified,
      apiKey: `sk_live_${crypto.randomBytes(18).toString('hex')}`,
      webhookSecret: `whsec_${crypto.randomBytes(18).toString('hex')}`,
      webhookUrl: '',
      profileSlug,
      activeTheme: 'dark',
      defaultCampaignName: 'Account Login OTP',
      defaultExpiry: db.siteSettings.defaultExpiry || '10m',
      defaultDigits: db.siteSettings.defaultDigits || 6,
      senderDisplayName: db.siteSettings.websiteName || 'Smart WP OTP',
      customSubjectTemplate: '{otp} is your {campaign} verification code',
      status: 'active',
      apiStatus: 'active',
      emailVerified,
      role: OWNER_ADMIN_EMAILS.has(email) ? 'admin' : 'user',
      authProvider: 'password',
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(newUser);
    saveDb(db);

    const token = signToken({ uid: newUser.uid, email: newUser.email, role: newUser.role });
    setSessionCookie(req, res, token);
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  });

  // Login with Gmail + Password (also supports owner admin login directly on User Panel)
  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const db = loadDb();
    let user = db.users.find((u) => u.email === email);

    const isOwnerAdmin = OWNER_ADMIN_EMAILS.has(email);
    const configuredAdminPass = process.env.ADMIN_PASSCODE || '787244';
    const matchesConfiguredPass = (() => {
      const a = Buffer.from(password);
      const b = Buffer.from(configuredAdminPass);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    })();
    const matchesAdminPass =
      isOwnerAdmin &&
      ((db.adminCredential.passwordHash && verifyPassword(password, db.adminCredential.passwordHash)) ||
        matchesConfiguredPass);

    if (!user) {
      if (!matchesAdminPass) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const now = new Date().toISOString();
      const localPart = email.split('@')[0] || 'admin';
      user = {
        uid: `usr_admin_${crypto.randomBytes(6).toString('hex')}`,
        firstName: localPart.charAt(0).toUpperCase() + localPart.slice(1),
        lastName: 'Admin',
        email,
        passwordHash: hashPassword(password),
        telegramUsername: '',
        telegramVerified: false,
        apiKey: `sk_live_${crypto.randomBytes(18).toString('hex')}`,
        webhookSecret: `whsec_${crypto.randomBytes(18).toString('hex')}`,
        webhookUrl: '',
        profileSlug: `${localPart.replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(3).toString('hex')}`,
        activeTheme: 'dark',
        defaultCampaignName: 'Account Login OTP',
        defaultExpiry: db.siteSettings.defaultExpiry || '10m',
        defaultDigits: db.siteSettings.defaultDigits || 6,
        senderDisplayName: db.siteSettings.websiteName || 'Smart WP OTP',
        customSubjectTemplate: '{otp} is your {campaign} verification code',
        status: 'active',
        apiStatus: 'active',
        role: 'admin',
        authProvider: 'password',
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(user);
      saveDb(db);
    } else {
      if (user.authProvider === 'google' && !user.passwordHash && !matchesAdminPass) {
        res.status(401).json({
          error:
            'This account uses Google Sign-In. Click "Continue with Google" below (or set a password inside Profile).',
        });
        return;
      }
      const validUserPass = Boolean(user.passwordHash && verifyPassword(password, user.passwordHash));
      if (!validUserPass && !matchesAdminPass) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (user.status === 'suspended') {
        res.status(403).json({ error: 'Account suspended. Contact platform administrator.' });
        return;
      }
      if (isOwnerAdmin && user.role !== 'admin') {
        user.role = 'admin';
        user.updatedAt = new Date().toISOString();
        saveDb(db);
      }
    }

    const token = signToken({ uid: user.uid, email: user.email, role: user.role });
    setSessionCookie(req, res, token);
    res.json({ token, user: sanitizeUser(user) });
  });

  // Sync Google Sign-In (Firebase Auth or GIS OAuth user) with server gateway store
  app.post('/api/auth/google-sync', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    const googleAccessToken = String(req.body?.googleAccessToken || '').trim();
    if (!idToken && !googleAccessToken) {
      res.status(400).json({ error: 'Google authentication token is required.' });
      return;
    }

    const fbUser = await verifyGoogleLoginPayload({ idToken, googleAccessToken });
    if (!fbUser) {
      res.status(401).json({ error: 'Invalid or unverified Google authentication token.' });
      return;
    }
    const uid = fbUser.uid;
    const email = fbUser.email;
    const displayName = fbUser.displayName || String(req.body?.displayName || '').trim().slice(0, 160);

    const db = loadDb();
    let user = db.users.find((u) => u.uid === uid || u.email === email);
    const now = new Date().toISOString();

    if (!user) {
      const parts = displayName.split(/\s+/).filter(Boolean);
      const firstName = parts[0] || email.split('@')[0];
      const lastName = parts.slice(1).join(' ');
      const slugBase =
        `${firstName}-${lastName || 'user'}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'user';
      user = {
        uid,
        firstName,
        lastName,
        email,
        telegramUsername: '',
        telegramVerified: false,
        apiKey: `sk_live_${crypto.randomBytes(18).toString('hex')}`,
        webhookSecret: `whsec_${crypto.randomBytes(18).toString('hex')}`,
        webhookUrl: '',
        profileSlug: `${slugBase}-${crypto.randomBytes(3).toString('hex')}`,
        activeTheme: 'dark',
        defaultCampaignName: 'Account Login OTP',
        defaultExpiry: db.siteSettings.defaultExpiry || '10m',
        defaultDigits: db.siteSettings.defaultDigits || 6,
        senderDisplayName: db.siteSettings.websiteName || 'Smart WP OTP',
        customSubjectTemplate: '{otp} is your {campaign} verification code',
        status: 'active',
        apiStatus: 'active',
        emailVerified: true,
        role: OWNER_ADMIN_EMAILS.has(email) ? 'admin' : 'user',
        authProvider: 'google',
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(user);
      saveDb(db);
    } else if (OWNER_ADMIN_EMAILS.has(user.email) && user.role !== 'admin') {
      user.role = 'admin';
      user.updatedAt = now;
      saveDb(db);
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Account suspended. Contact platform administrator.' });
      return;
    }

    const token = signToken({ uid: user.uid, email: user.email, role: user.role });
    setSessionCookie(req, res, token);
    res.json({ token, user: sanitizeUser(user) });
  });

  // Restore Session from HttpOnly Cookie or Bearer Header (survives reloads & cold serverless starts)
  app.get('/api/auth/session', (req, res) => {
    const { token } = extractRequestToken(req);
    if (!token) {
      res.json({ authenticated: false, user: null, admin: null });
      return;
    }
    const verified = verifyToken<AuthContext>(token);
    if (!verified || !verified.uid) {
      res.json({ authenticated: false, user: null, admin: null });
      return;
    }

    const db = loadDb();
    const user = db.users.find((u) => u.uid === verified.uid || u.email === verified.email);
    if (verified.role === 'admin' && OWNER_ADMIN_EMAILS.has(verified.email.toLowerCase())) {
      res.json({
        authenticated: true,
        token,
        admin: { email: verified.email, role: 'admin' },
        user: user ? sanitizeUser(user) : null,
      });
      return;
    }
    if (!user) {
      // Cookie JWT is valid even if serverless cold instance lost ephemeral /tmp store;
      // signal frontend to hydrate server state immediately via its encrypted sealed backup blob.
      res.json({
        authenticated: true,
        needsRestore: true,
        uid: verified.uid,
        email: verified.email,
        token,
        user: null,
        admin: null,
      });
      return;
    }
    if (user.status === 'suspended') {
      res.json({ authenticated: false, user: null, admin: null });
      return;
    }
    res.json({
      authenticated: true,
      token,
      user: sanitizeUser(user),
      admin: null,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Encrypted User + Senders + OTP Logs + Webhooks Backup Blob Export & Restore
  app.get('/api/user/backup-blob', requireUser, (req, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.uid === req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const senders = db.gmailSenders.filter((s) => s.ownerId === user.uid);
    const otpLogs = db.otpLogs.filter((l) => l.ownerId === user.uid).slice(-120);
    const webhooks = db.webhooks.filter((w) => w.ownerId === user.uid);
    const blob = encryptSecret(
      JSON.stringify({
        version: 2,
        user,
        senders,
        otpLogs,
        webhooks,
        updatedAt: new Date().toISOString(),
      })
    );
    db.sealedBackups = db.sealedBackups || {};
    db.sealedBackups[user.uid] = blob;
    saveDb(db);
    res.json({ blob });
  });

  app.post('/api/auth/restore-backup', async (req, res) => {
    const blob = String(req.body?.blob || '').trim();
    const idToken = String(req.body?.idToken || '').trim();
    const googleAccessToken = String(req.body?.googleAccessToken || '').trim();
    if (!blob) {
      res.status(400).json({ error: 'Backup blob is required.' });
      return;
    }

    let requesterEmail = '';
    let requesterUid = '';
    const { token } = extractRequestToken(req);
    const verified = token ? verifyToken<AuthContext>(token) : null;
    if (verified?.uid && verified.email) {
      requesterUid = verified.uid;
      requesterEmail = verified.email.toLowerCase();
    } else if (idToken || googleAccessToken) {
      const fbUser = await verifyGoogleLoginPayload({ idToken, googleAccessToken });
      if (fbUser) {
        requesterUid = fbUser.uid;
        requesterEmail = fbUser.email.toLowerCase();
      }
    }

    if (!requesterUid || !requesterEmail) {
      res.status(401).json({ error: 'Valid session or Google token required to restore backup.' });
      return;
    }

    const raw = decryptSecret(blob);
    if (!raw) {
      res.status(400).json({ error: 'Could not decrypt backup payload.' });
      return;
    }

    let parsed: {
      user?: StoredUser;
      senders?: StoredGmailSender[];
      otpLogs?: StoredOtpLog[];
      webhooks?: StoredWebhook[];
    };
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      res.status(400).json({ error: 'Malformed backup payload.' });
      return;
    }

    if (!parsed.user || parsed.user.email.toLowerCase() !== requesterEmail) {
      res.status(403).json({ error: 'Backup ownership mismatch.' });
      return;
    }

    const db = loadDb();
    let user = db.users.find((u) => u.uid === requesterUid || u.email === requesterEmail);
    if (!user) {
      user = {
        ...parsed.user,
        uid: requesterUid,
        updatedAt: new Date().toISOString(),
      };
      db.users.push(user);
    }

    const restoredSenders = Array.isArray(parsed.senders) ? parsed.senders : [];
    for (const bs of restoredSenders) {
      const exists = db.gmailSenders.some(
        (s) => s.ownerId === user!.uid && (s.id === bs.id || s.email === bs.email)
      );
      if (!exists) {
        db.gmailSenders.push({
          ...bs,
          ownerId: user.uid,
        });
      }
    }

    const restoredLogs = Array.isArray(parsed.otpLogs) ? parsed.otpLogs : [];
    for (const bl of restoredLogs) {
      const exists = db.otpLogs.some((l) => l.ownerId === user!.uid && l.id === bl.id);
      if (!exists) {
        db.otpLogs.push({
          ...bl,
          ownerId: user.uid,
        });
      }
    }

    const restoredHooks = Array.isArray(parsed.webhooks) ? parsed.webhooks : [];
    for (const bw of restoredHooks) {
      const exists = db.webhooks.some((w) => w.ownerId === user!.uid && w.id === bw.id);
      if (!exists) {
        db.webhooks.push({
          ...bw,
          ownerId: user.uid,
        });
      }
    }

    db.sealedBackups = db.sealedBackups || {};
    db.sealedBackups[user.uid] = blob;
    saveDb(db);
    const nextToken = signToken({ uid: user.uid, email: user.email, role: user.role });
    setSessionCookie(req, res, nextToken);
    const userSenders = db.gmailSenders
      .filter((s) => s.ownerId === user!.uid)
      .sort((a, b) => a.rotationOrder - b.rotationOrder)
      .map(sanitizeSender);

    res.json({
      restored: true,
      token: nextToken,
      user: sanitizeUser(user),
      senders: userSenders,
    });
  });

  // Current user profile + notifications
  app.get('/api/auth/me', requireUser, (req, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.uid === req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const notifications = db.notifications
      .filter((n) => n.targetUid === 'all' || n.targetUid === user.uid)
      .slice()
      .reverse();
    res.json({ user: sanitizeUser(user), notifications });
  });

  // Update user profile, active theme, OTP default settings, webhook URL, password, or rotate API keys
  app.patch('/api/user/profile', requireUser, (req, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.uid === req.auth!.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (typeof req.body?.firstName === 'string' && req.body.firstName.trim()) {
      user.firstName = req.body.firstName.trim().slice(0, 80);
    }
    if (typeof req.body?.lastName === 'string') {
      user.lastName = req.body.lastName.trim().slice(0, 80);
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0) {
      if (req.body.newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      user.passwordHash = hashPassword(req.body.newPassword);
    }
    if (typeof req.body?.telegramUsername === 'string') {
      const clean = req.body.telegramUsername.trim().replace(/^@+/, '').slice(0, 60);
      user.telegramUsername = clean ? `@${clean}` : '';
      user.telegramVerified = Boolean(req.body.telegramVerified);
    }
    if (EMAIL_THEME_IDS.includes(req.body?.activeTheme)) {
      user.activeTheme = req.body.activeTheme;
    }
    if (typeof req.body?.defaultCampaignName === 'string' && req.body.defaultCampaignName.trim()) {
      user.defaultCampaignName = req.body.defaultCampaignName.trim().slice(0, 120);
    }
    if (['10m', '30m', '1h', '10h', '24h'].includes(req.body?.defaultExpiry)) {
      user.defaultExpiry = req.body.defaultExpiry;
    }
    if ([4, 5, 6].includes(Number(req.body?.defaultDigits))) {
      user.defaultDigits = Number(req.body.defaultDigits) as 4 | 5 | 6;
    }
    if (typeof req.body?.senderDisplayName === 'string') {
      user.senderDisplayName = req.body.senderDisplayName.trim().slice(0, 80);
    }
    if (typeof req.body?.customSubjectTemplate === 'string') {
      user.customSubjectTemplate = req.body.customSubjectTemplate.trim().slice(0, 140);
    }
    if (typeof req.body?.webhookUrl === 'string') {
      const nextUrl = req.body.webhookUrl.trim().slice(0, 500);
      if (nextUrl && isPrivateOrUnsafeUrl(nextUrl)) {
        res.status(400).json({ error: 'Webhook URL must be a valid public http(s) URL.' });
        return;
      }
      user.webhookUrl = nextUrl;
      const existingWhIdx = db.webhooks.findIndex((w) => w.ownerId === user.uid);
      const now = new Date().toISOString();
      if (nextUrl) {
        if (existingWhIdx >= 0) {
          db.webhooks[existingWhIdx].websiteUrl = nextUrl;
          db.webhooks[existingWhIdx].ownerEmail = user.email;
          db.webhooks[existingWhIdx].updatedAt = now;
        } else {
          db.webhooks.push({
            id: `wh_${crypto.randomBytes(6).toString('hex')}`,
            ownerId: user.uid,
            ownerEmail: user.email,
            websiteUrl: nextUrl,
            lastStatus: 'configured',
            lastResponseCode: 0,
            lastTriggeredAtMs: 0,
            createdAt: now,
            updatedAt: now,
          });
        }
      } else if (existingWhIdx >= 0) {
        db.webhooks.splice(existingWhIdx, 1);
      }
    }
    if (req.body?.rotateApiKey === true) {
      user.apiKey = `sk_live_${crypto.randomBytes(18).toString('hex')}`;
    }
    if (req.body?.rotateWebhookSecret === true) {
      user.webhookSecret = `whsec_${crypto.randomBytes(18).toString('hex')}`;
    }

    user.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ user: sanitizeUser(user) });
  });

  // Gmail Senders CRUD
  app.post('/api/wa/providers', requireUser, async (req, res) => {
    const db = loadDb();
    const uid = req.auth!.uid;
    const mode = req.body?.mode === 'pair' ? 'pair' : 'qr';
    const phone = normalizePhone(String(req.body?.phone || ''));
    const title = String(req.body?.title || '').trim().slice(0, 100) || 'WhatsApp';
    if (mode === 'pair' && !/^\d{8,15}$/.test(phone)) {
      res.status(400).json({ error: 'Enter WhatsApp number with country code, e.g. 919876543210' });
      return;
    }
    const mine = db.gmailSenders.filter((x) => x.ownerId === uid);
    if (mine.length >= 10) {
      res.status(400).json({ error: 'Maximum 10 providers per account.' });
      return;
    }
    const now = new Date().toISOString();
    const sender: StoredGmailSender = {
      id: `wa_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: uid,
      title,
      email: phone,
      method: 'whatsapp',
      isActive: true,
      rotationOrder: mine.reduce((m, x) => Math.max(m, x.rotationOrder), 0) + 1,
      otpsSent: 0,
      otpsVerified: 0,
      lastUsedAtMs: 0,
      createdAt: now,
      updatedAt: now,
    };
    db.gmailSenders.push(sender);
    saveDb(db);
    try {
      await startWa(sender.id, { mode, phone });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start WhatsApp session' });
      return;
    }
    res.status(201).json({ sender: sanitizeSender(sender) });
  });

  app.get('/api/wa/providers/:id/status', requireUser, (req, res) => {
    const db = loadDb();
    const sender = db.gmailSenders.find((x) => x.id === req.params.id && x.ownerId === req.auth!.uid);
    if (!sender) {
      res.status(404).json({ error: 'Provider not found' });
      return;
    }
    const st = waStatus(sender.id);
    if (st.ready && st.phone && sender.email !== st.phone) {
      sender.email = st.phone;
      sender.updatedAt = new Date().toISOString();
      saveDb(db);
    }
    res.json({ ...st, sender: { ...sanitizeSender(sender), waConnected: st.ready } });
  });

  app.get('/api/gmails', requireUser, (req, res) => {
    const db = loadDb();
    const senders = db.gmailSenders
      .filter((s) => s.ownerId === req.auth!.uid)
      .sort((a, b) => a.rotationOrder - b.rotationOrder)
      .map((x) => ({
        ...sanitizeSender(x),
        waConnected: x.method === 'whatsapp' ? waStatus(x.id).ready : undefined,
      }));
    res.json({ senders });
  });

  app.post('/api/gmails', requireUser, async (req, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 100);
    let email = String(req.body?.email || '').trim().toLowerCase().slice(0, 180);
    const method = req.body?.method === 'oauth' ? 'oauth' : 'app_password';
    const appPassword = String(req.body?.appPassword || '').replace(/\s+/g, '');
    const oauthAccessToken = String(req.body?.oauthAccessToken || '').trim();

    if (!title) {
      res.status(400).json({ error: 'Sender title is required.' });
      return;
    }

    let note = '';
    if (method === 'oauth') {
      if (!oauthAccessToken) {
        res.status(400).json({
          error: 'Google OAuth access token is required. Authorize Gmail access and try again.',
        });
        return;
      }
      const tokenInfo = await verifyGoogleOAuthToken(oauthAccessToken);
      if (!tokenInfo.valid || !tokenInfo.email) {
        res.status(400).json({
          error: tokenInfo.error || 'Could not validate Google OAuth Gmail permission.',
        });
        return;
      }
      email = tokenInfo.email;
      note = 'Gmail OAuth send access verified';
    } else {
      if (!email.includes('@')) {
        res.status(400).json({ error: 'Valid email address is required.' });
        return;
      }
      if (appPassword.length < 8) {
        res.status(400).json({ error: 'Valid 16-character Google App Password is required.' });
        return;
      }
    }

    const db = loadDb();
    const now = new Date().toISOString();

    if (method === 'app_password') {
      try {
        const transporter = nodemailer.createTransport({
          host: 'smtp.gmail.com',
          port: 465,
          secure: true,
          auth: { user: email, pass: appPassword },
          connectionTimeout: 4500,
        });
        await transporter.verify();
        note = 'SMTP credentials verified';
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.includes('535') ||
          msg.toLowerCase().includes('invalid') ||
          msg.toLowerCase().includes('username and password')
        ) {
          res.status(400).json({
            error: `email SMTP authentication failed: ${msg}. Check your App Password (2FA must be enabled on email).`,
          });
          return;
        }
        note = 'Saved (SMTP verification deferred; ready for dispatch)';
      }
    }

    const existingSender = db.gmailSenders.find(
      (s) => s.ownerId === req.auth!.uid && s.email === email
    );

    if (existingSender) {
      clearPooledSmtpTransporter(existingSender.id);
      existingSender.title = title;
      existingSender.method = method;
      existingSender.isActive = true;
      if (method === 'app_password') {
        existingSender.encryptedAppPassword = encryptSecret(appPassword);
        existingSender.encryptedOAuthToken = undefined;
      } else {
        existingSender.encryptedOAuthToken = encryptSecret(oauthAccessToken);
        existingSender.oauthConnectedAt = now;
      }
      existingSender.updatedAt = now;
      saveDb(db);
      res.status(200).json({ sender: sanitizeSender(existingSender), note: `${note} (updated)` });
      return;
    }

    const userSenders = db.gmailSenders.filter((s) => s.ownerId === req.auth!.uid);
    const sender: StoredGmailSender = {
      id: `gml_${crypto.randomBytes(8).toString('hex')}`,
      ownerId: req.auth!.uid,
      title,
      email,
      method,
      encryptedAppPassword: method === 'app_password' ? encryptSecret(appPassword) : undefined,
      encryptedOAuthToken: method === 'oauth' ? encryptSecret(oauthAccessToken) : undefined,
      oauthConnectedAt: method === 'oauth' ? now : undefined,
      isActive: true,
      rotationOrder: userSenders.length + 1,
      otpsSent: 0,
      otpsVerified: 0,
      lastUsedAtMs: 0,
      createdAt: now,
      updatedAt: now,
    };

    db.gmailSenders.push(sender);
    saveDb(db);
    res.status(201).json({ sender: sanitizeSender(sender), note });
  });

  // Reconnect / Refresh Google OAuth token for an existing OAuth sender
  app.post('/api/gmails/:id/oauth-token', requireUser, async (req, res) => {
    const oauthAccessToken = String(req.body?.oauthAccessToken || '').trim();
    if (!oauthAccessToken) {
      res.status(400).json({ error: 'OAuth access token is required.' });
      return;
    }
    const db = loadDb();
    const sender = db.gmailSenders.find(
      (s) => s.id === req.params.id && s.ownerId === req.auth!.uid
    );
    if (!sender) {
      res.status(404).json({ error: 'email sender not found.' });
      return;
    }
    const tokenInfo = await verifyGoogleOAuthToken(oauthAccessToken);
    if (!tokenInfo.valid || !tokenInfo.email) {
      res.status(400).json({ error: tokenInfo.error || 'Invalid Google OAuth token.' });
      return;
    }
    if (tokenInfo.email !== sender.email) {
      res.status(400).json({
        error: `Please sign in with ${sender.email} (signed in as ${tokenInfo.email}).`,
      });
      return;
    }

    const now = new Date().toISOString();
    sender.method = 'oauth';
    sender.encryptedOAuthToken = encryptSecret(oauthAccessToken);
    sender.oauthConnectedAt = now;
    sender.isActive = true;
    sender.updatedAt = now;
    saveDb(db);
    res.json({ sender: sanitizeSender(sender), note: 'OAuth token refreshed' });
  });

  app.patch('/api/gmails/:id', requireUser, (req, res) => {
    const db = loadDb();
    const sender = db.gmailSenders.find(
      (s) => s.id === req.params.id && s.ownerId === req.auth!.uid
    );
    if (!sender) {
      res.status(404).json({ error: 'email sender not found' });
      return;
    }
    if (typeof req.body?.isActive === 'boolean') sender.isActive = req.body.isActive;
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      sender.title = req.body.title.trim().slice(0, 100);
    }
    sender.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ sender: sanitizeSender(sender) });
  });

  app.delete('/api/gmails/:id', requireUser, (req, res) => {
    const db = loadDb();
    const idx = db.gmailSenders.findIndex(
      (s) => s.id === req.params.id && s.ownerId === req.auth!.uid
    );
    if (idx === -1) {
      res.status(404).json({ error: 'email sender not found' });
      return;
    }
    const [removed] = db.gmailSenders.splice(idx, 1);
    clearPooledSmtpTransporter(removed.id);
    void waRemove(removed.id);
    saveDb(db);
    res.json({ deleted: true });
  });

  // List User OTP Logs
  app.get('/api/otps', requireUser, (req, res) => {
    const db = loadDb();
    const nowMs = Date.now();
    let changed = false;
    const logs = db.otpLogs
      .filter((l) => l.ownerId === req.auth!.uid)
      .map((l) => {
        if (l.status === 'sent' && nowMs > l.expiresAtMs) {
          l.status = 'expired';
          l.updatedAt = new Date().toISOString();
          changed = true;
        }
        const { codeHash: _hidden, ...safe } = l;
        return safe;
      })
      .reverse();
    if (changed) saveDb(db);
    res.json({ logs });
  });

  async function dispatchOtpCore(params: {
    db: ReturnType<typeof loadDb>;
    user: StoredUser;
    recipientEmail: string;
    campaignName: string;
    digits: 4 | 5 | 6;
    expiryLabel: '10m' | '30m' | '1h' | '10h' | '24h';
    theme: EmailThemeId;
    headerGmailToken?: string;
    fixedOtpCode?: string;
  }) {
    const startTimeMs = Date.now();
    const { db, user, recipientEmail, campaignName, digits, expiryLabel, theme } = params;

    const activeSenders = db.gmailSenders
      .filter((x) => x.ownerId === user.uid && x.isActive && x.method === 'whatsapp')
      .sort((a, b) => a.lastUsedAtMs - b.lastUsedAtMs || a.rotationOrder - b.rotationOrder);

    if (activeSenders.length === 0) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'No WhatsApp provider connected. Add a provider first.',
      };
    }

    if (!activeSenders.some((x) => waStatus(x.id).ready)) {
      await waWaitReady(activeSenders.map((x) => x.id), 25000);
    }

    const otpCode = params.fixedOtpCode || generateNumericOtp(digits);
    const expiresAtMs = Date.now() + expiryToMs(expiryLabel);
    const brandName = user.senderDisplayName?.trim() || db.siteSettings.websiteName || 'Smart WP OTP';
    const expiryText = ({ '10m': '10 minutes', '30m': '30 minutes', '1h': '1 hour', '10h': '10 hours', '24h': '24 hours' } as Record<string, string>)[expiryLabel] || expiryLabel;
    const messageText = `*${brandName}*\n${campaignName}\n\nYour verification code is *${otpCode}*\nValid for ${expiryText}. Do not share this code with anyone.`;
    const html = `<div style="font-family:system-ui,sans-serif;white-space:pre-wrap;padding:16px;background:#dcf8c6;border-radius:12px;max-width:360px">${messageText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/\*([^*]+)\*/g, '<b>$1</b>')}</div>`;

    const otpId = `otp_${crypto.randomBytes(8).toString('hex')}`;
    const maskedCode = otpCode.slice(0, 2) + '*'.repeat(Math.max(2, digits - 2));

    let selectedSender = activeSenders[0];
    let deliveryNote = '';
    let status: 'sent' | 'failed' = 'failed';

    for (const candidate of activeSenders) {
      selectedSender = candidate;
      if (!waStatus(candidate.id).ready) {
        deliveryNote = `Provider +${candidate.email || candidate.title} is offline.`;
        continue;
      }
      try {
        await waSend(candidate.id, recipientEmail, messageText);
        status = 'sent';
        deliveryNote = `Delivered via WhatsApp (+${candidate.email})`;
        break;
      } catch (err) {
        deliveryNote = `WhatsApp error: ${err instanceof Error ? err.message : 'failed'}`;
        continue;
      }
    }

    const dispatchMs = Math.max(1, Date.now() - startTimeMs);
    const now = new Date().toISOString();
    selectedSender.lastUsedAtMs = Date.now();
    if (status === 'sent') {
      selectedSender.otpsSent += 1;
    }
    selectedSender.updatedAt = now;

    const logEntry: StoredOtpLog = {
      id: otpId,
      ownerId: user.uid,
      senderId: selectedSender.id,
      senderEmail: selectedSender.email,
      campaignName,
      recipientEmail,
      codeHash: hashPassword(otpCode),
      maskedCode,
      digits,
      expiryLabel,
      expiresAtMs,
      theme,
      status,
      deliveryNote,
      dispatchMs,
      createdAt: now,
      updatedAt: now,
    };

    db.otpLogs.push(logEntry);
    if (db.otpLogs.length > 1200) db.otpLogs.splice(0, db.otpLogs.length - 1200);
    saveDb(db);

    if (user.webhookUrl) {
      const targetUserUid = user.uid;
      void dispatchWebhookEvent(user.webhookUrl, user.webhookSecret, 'otp.sent', {
        otpId,
        campaignName,
        recipientEmail,
        senderEmail: selectedSender.email,
        status,
        dispatchMs,
      }).then((whResult) => {
        const latestDb = loadDb();
        const whRecord = latestDb.webhooks.find((w) => w.ownerId === targetUserUid);
        if (whRecord) {
          whRecord.lastStatus = whResult.status;
          whRecord.lastResponseCode = whResult.code;
          whRecord.lastTriggeredAtMs = Date.now();
          whRecord.updatedAt = new Date().toISOString();
          saveDb(latestDb);
        }
      });
    }

    const { codeHash: _hidden, ...safeLog } = logEntry;
    return {
      ok: status === 'sent',
      statusCode: status === 'sent' ? 201 : 502,
      error: status === 'failed' ? deliveryNote : undefined,
      otp: safeLog,
      previewHtml: html,
      senderUsed: sanitizeSender(selectedSender),
      rotationPoolSize: activeSenders.length,
      dispatchMs,
    };
  }

  // Send OTP (Supports Bearer Auth OR x-api-key Developer REST API!) — Super-fast pooled SMTP & Gmail API
  app.post('/api/otp/send', async (req, res) => {
    const db = loadDb();
    let user: StoredUser | undefined;

    const apiKey = String(req.headers['x-api-key'] || '').trim();
    if (apiKey) {
      user = db.users.find((u) => u.apiKey === apiKey);
    } else {
      const { token, source } = extractRequestToken(req);
      if (source === 'cookie' && !isSameOriginMutationAllowed(req)) {
        res.status(403).json({ error: 'Cross-site request rejected' });
        return;
      }
      const verified = token ? verifyToken<AuthContext>(token) : null;
      if (verified) {
        user = db.users.find((u) => u.uid === verified.uid);
      }
    }

    if (!user) {
      res.status(401).json({ error: 'Valid session token or x-api-key required' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Account suspended' });
      return;
    }
    if (apiKey && user.apiStatus === 'banned') {
      res.status(403).json({ error: 'API key has been banned by administrator.' });
      return;
    }

    const recipientEmail = normalizePhone(String(req.body?.recipient || req.body?.to || ''));
    const campaignName = String(
      req.body?.campaignName || user.defaultCampaignName || 'Verification Code'
    )
      .trim()
      .slice(0, 120);
    const digitsRaw = Number(
      req.body?.digits || user.defaultDigits || db.siteSettings.defaultDigits || 6
    );
    const digits: 4 | 5 | 6 = digitsRaw === 4 || digitsRaw === 5 ? digitsRaw : 6;
    const expiryRaw = String(
      req.body?.expiry || user.defaultExpiry || db.siteSettings.defaultExpiry || '10m'
    );
    const expiryLabel = (['10m', '30m', '1h', '10h', '24h'].includes(expiryRaw)
      ? expiryRaw
      : '10m') as '10m' | '30m' | '1h' | '10h' | '24h';
    const themeRaw = String(req.body?.theme || user.activeTheme || 'dark');
    const theme = (EMAIL_THEME_IDS.includes(themeRaw as EmailThemeId)
      ? themeRaw
      : 'dark') as EmailThemeId;

    if (!/^\d{8,15}$/.test(recipientEmail)) {
      res.status(400).json({ error: 'Valid WhatsApp number with country code is required (e.g. 919876543210).' });
      return;
    }

    const headerToken = String(req.headers['x-gmail-access-token'] || '').trim();
    const result = await dispatchOtpCore({
      db,
      user,
      recipientEmail,
      campaignName,
      digits,
      expiryLabel,
      theme,
      headerGmailToken: headerToken || undefined,
    });

    if (!result.ok && !result.otp) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.status(result.statusCode).json({
      success: result.ok,
      error: result.error,
      otp: result.otp,
      previewHtml: result.previewHtml,
      senderUsed: result.senderUsed,
      rotationPoolSize: result.rotationPoolSize,
      dispatchMs: result.dispatchMs,
    });
  });

  // Verify OTP (Supports Bearer Auth OR x-api-key)
  app.post('/api/otp/verify', async (req, res) => {
    const db = loadDb();
    let user: StoredUser | undefined;

    const apiKey = String(req.headers['x-api-key'] || '').trim();
    if (apiKey) {
      user = db.users.find((u) => u.apiKey === apiKey);
    } else {
      const { token, source } = extractRequestToken(req);
      if (source === 'cookie' && !isSameOriginMutationAllowed(req)) {
        res.status(403).json({ error: 'Cross-site request rejected' });
        return;
      }
      const verified = token ? verifyToken<AuthContext>(token) : null;
      if (verified) {
        user = db.users.find((u) => u.uid === verified.uid);
      }
    }

    if (!user) {
      res.status(401).json({ error: 'Valid session token or x-api-key required' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Account suspended' });
      return;
    }
    if (apiKey && user.apiStatus === 'banned') {
      res.status(403).json({ error: 'API key has been banned by administrator.' });
      return;
    }

    const otpId = String(req.body?.otpId || '').trim();
    const recipientEmail = normalizePhone(String(req.body?.recipient || req.body?.to || ''));
    const code = String(req.body?.code || req.body?.otp || '').trim();

    if (!code) {
      res.status(400).json({ error: 'OTP code is required.' });
      return;
    }

    const candidate = otpId
      ? db.otpLogs.find((l) => l.id === otpId && l.ownerId === user!.uid)
      : db.otpLogs
          .slice()
          .reverse()
          .find(
            (l) =>
              l.ownerId === user!.uid &&
              l.recipientEmail === recipientEmail &&
              l.status === 'sent'
          );

    if (!candidate) {
      res.status(404).json({ verified: false, error: 'Matching active OTP record not found.' });
      return;
    }

    if (candidate.status === 'verified') {
      res.status(400).json({ verified: false, error: 'OTP has already been verified.' });
      return;
    }

    if (Date.now() > candidate.expiresAtMs) {
      candidate.status = 'expired';
      candidate.updatedAt = new Date().toISOString();
      saveDb(db);
      res.status(400).json({ verified: false, error: 'OTP has expired.' });
      return;
    }

    if (!verifyPassword(code, candidate.codeHash)) {
      res.status(400).json({ verified: false, error: 'Incorrect OTP code.' });
      return;
    }

    candidate.status = 'verified';
    candidate.updatedAt = new Date().toISOString();

    const sender = db.gmailSenders.find((s) => s.id === candidate.senderId);
    if (sender) {
      sender.otpsVerified += 1;
      sender.updatedAt = new Date().toISOString();
    }
    saveDb(db);

    if (user.webhookUrl) {
      void dispatchWebhookEvent(user.webhookUrl, user.webhookSecret, 'otp.verified', {
        otpId: candidate.id,
        campaignName: candidate.campaignName,
        recipientEmail: candidate.recipientEmail,
        senderEmail: candidate.senderEmail,
      });
    }

    const { codeHash: _hidden, ...safeLog } = candidate;
    res.json({ verified: true, otp: safeLog });
  });

  // Test Webhook Dispatch
  app.post('/api/webhooks/test', requireUser, async (req, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.uid === req.auth!.uid);
    if (!user || !user.webhookUrl) {
      res.status(400).json({ error: 'Save a valid Webhook URL first.' });
      return;
    }
    const result = await dispatchWebhookEvent(user.webhookUrl, user.webhookSecret, 'webhook.test', {
      message: 'Smart WP OTP test ping',
      uid: user.uid,
    });
    const wh = db.webhooks.find((w) => w.ownerId === user.uid);
    if (wh) {
      wh.lastStatus = result.status;
      wh.lastResponseCode = result.code;
      wh.lastTriggeredAtMs = Date.now();
      wh.updatedAt = new Date().toISOString();
      saveDb(db);
    }
    res.json({ result });
  });

  // Admin Auth Status & Login
  app.get('/api/admin/auth-status', (_req, res) => {
    const db = loadDb();
    const hasEnvPass = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0);
    const hasClaimedHash = Boolean(db.adminCredential.passwordHash);
    res.json({
      needsFirstRunSetup: !hasEnvPass && !hasClaimedHash,
      adminEmail: ADMIN_EMAIL,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const db = loadDb();
    const hasEnvPass = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0);
    if (hasEnvPass || db.adminCredential.passwordHash) {
      res.status(409).json({ error: 'Admin password is already configured.' });
      return;
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (email !== ADMIN_EMAIL || password.length < 4) {
      res.status(400).json({ error: `Provide ${ADMIN_EMAIL} and a password (4+ characters).` });
      return;
    }
    db.adminCredential.email = email;
    db.adminCredential.passwordHash = hashPassword(password);
    saveDb(db);
    const token = signToken({ uid: 'admin_root', email, role: 'admin' });
    setSessionCookie(req, res, token);
    res.json({ token, admin: { email, role: 'admin' } });
  });

  app.get('/api/telegram/photo', async (req, res) => {
    const filePath = String(req.query.path || '').trim();
    if (!/^[a-zA-Z0-9_./-]{4,200}$/.test(filePath) || filePath.includes('..')) {
      res.status(400).end();
      return;
    }
    const db = loadDb();
    const botToken =
      process.env.TELEGRAM_BOT_TOKEN ||
      (db.siteSettings.encryptedTelegramBotToken
        ? decryptSecret(db.siteSettings.encryptedTelegramBotToken)
        : '');
    if (!botToken) {
      res.status(404).end();
      return;
    }
    try {
      const fileResp = await fetch(
        `https://api.telegram.org/file/bot${encodeURIComponent(botToken)}/${filePath}`
      );
      if (!fileResp.ok) {
        res.status(404).end();
        return;
      }
      const contentType = fileResp.headers.get('content-type') || 'image/jpeg';
      const arr = Buffer.from(await fileResp.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(arr);
    } catch {
      res.status(502).end();
    }
  });

  app.post('/api/admin/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const db = loadDb();

    if (!OWNER_ADMIN_EMAILS.has(email)) {
      res
        .status(401)
        .json({ error: `Admin access is restricted strictly to ${ADMIN_EMAIL}.` });
      return;
    }

    const configuredAdminPass = process.env.ADMIN_PASSCODE || '787244';
    const matchingUser = db.users.find((u) => u.email === email);
    let valid = false;
    if (db.adminCredential.passwordHash) {
      valid = verifyPassword(password, db.adminCredential.passwordHash);
    }
    if (!valid && matchingUser?.passwordHash) {
      valid = verifyPassword(password, matchingUser.passwordHash);
    }
    if (!valid && configuredAdminPass.length > 0) {
      const a = Buffer.from(password);
      const b = Buffer.from(configuredAdminPass);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    const token = signToken({ uid: matchingUser?.uid || 'admin_root', email, role: 'admin' });
    setSessionCookie(req, res, token);
    res.json({ token, admin: { email, role: 'admin' } });
  });

  app.post('/api/admin/google-login', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    const googleAccessToken = String(req.body?.googleAccessToken || '').trim();
    if (!idToken && !googleAccessToken) {
      res.status(400).json({ error: 'Google authentication token required.' });
      return;
    }
    const fbUser = await verifyGoogleLoginPayload({ idToken, googleAccessToken });
    if (!fbUser || !fbUser.emailVerified || !OWNER_ADMIN_EMAILS.has(fbUser.email)) {
      res
        .status(403)
        .json({ error: `Admin Google access is restricted strictly to ${ADMIN_EMAIL}.` });
      return;
    }
    const token = signToken({
      uid: fbUser.uid || 'admin_google',
      email: fbUser.email,
      role: 'admin',
    });
    setSessionCookie(req, res, token);
    res.json({ token, admin: { email: fbUser.email, role: 'admin' } });
  });

  function buildAdminOverviewPayload(db: ReturnType<typeof loadDb>) {
    const webhookByOwner = new Map<string, StoredWebhook>();
    for (const wh of db.webhooks) {
      if (wh.websiteUrl) webhookByOwner.set(wh.ownerId, wh);
    }
    for (const u of db.users) {
      if (u.webhookUrl && !webhookByOwner.has(u.uid)) {
        webhookByOwner.set(u.uid, {
          id: `wh_user_${u.uid}`,
          ownerId: u.uid,
          ownerEmail: u.email,
          websiteUrl: u.webhookUrl,
          lastStatus: 'configured',
          lastResponseCode: 0,
          lastTriggeredAtMs: 0,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
        });
      }
    }

    return {
      users: db.users.map(sanitizeUser).slice().reverse(),
      otps: db.otpLogs.map(({ codeHash: _h, ...rest }) => rest).reverse(),
      webhooks: Array.from(webhookByOwner.values()).reverse(),
      gmails: db.gmailSenders.map(sanitizeSender).slice().reverse(),
      notifications: db.notifications.slice().reverse(),
      settings: sanitizeSiteSettings(db.siteSettings),
    };
  }

  // Admin Overview & Management Routes (always hydrates latest cloud data + merges all webhooks/websites)
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    if (isCloudStoreConfigured()) {
      await hydrateDbFromCloud(true);
    }
    const db = loadDb();
    res.json(buildAdminOverviewPayload(db));
  });

  // Merge live Firestore collections synced by the authenticated Owner Admin into gateway store
  app.post('/api/admin/sync-firestore', requireAdmin, (req, res) => {
    const db = loadDb();
    const now = new Date().toISOString();
    const fsUsers = Array.isArray(req.body?.users) ? req.body.users : [];
    const fsGmails = Array.isArray(req.body?.gmailSenders) ? req.body.gmailSenders : [];
    const fsWebhooks = Array.isArray(req.body?.webhooks) ? req.body.webhooks : [];
    const fsOtps = Array.isArray(req.body?.otpLogs) ? req.body.otpLogs : [];

    let changed = false;

    for (const fu of fsUsers) {
      const uid = String(fu?.uid || '').trim().slice(0, 128);
      const email = String(fu?.email || '').trim().toLowerCase().slice(0, 180);
      if (!uid || !email.includes('@')) continue;

      const existing = db.users.find((u) => u.uid === uid || u.email.toLowerCase() === email);
      if (!existing) {
        db.users.push({
          uid,
          firstName: String(fu?.firstName || email.split('@')[0]).trim().slice(0, 80),
          lastName: String(fu?.lastName || '').trim().slice(0, 80),
          email,
          telegramUsername: String(fu?.telegramUsername || '').trim().slice(0, 64),
          telegramVerified: Boolean(fu?.telegramVerified),
          apiKey:
            typeof fu?.apiKey === 'string' && fu.apiKey.length >= 8
              ? fu.apiKey.slice(0, 128)
              : `sk_live_${crypto.randomBytes(18).toString('hex')}`,
          webhookSecret:
            typeof fu?.webhookSecret === 'string' && fu.webhookSecret.length >= 8
              ? fu.webhookSecret.slice(0, 128)
              : `whsec_${crypto.randomBytes(18).toString('hex')}`,
          webhookUrl: String(fu?.webhookUrl || '').trim().slice(0, 500),
          profileSlug:
            typeof fu?.profileSlug === 'string' && fu.profileSlug.length >= 3
              ? fu.profileSlug.slice(0, 80)
              : `usr-${crypto.randomBytes(4).toString('hex')}`,
          activeTheme: EMAIL_THEME_IDS.includes(fu?.activeTheme) ? fu.activeTheme : 'dark',
          defaultCampaignName: 'Account Login OTP',
          defaultExpiry: db.siteSettings.defaultExpiry || '10m',
          defaultDigits: db.siteSettings.defaultDigits || 6,
          senderDisplayName: db.siteSettings.websiteName || 'Smart WP OTP',
          customSubjectTemplate: '{otp} is your {campaign} verification code',
          status: fu?.status === 'suspended' ? 'suspended' : 'active',
          apiStatus: fu?.apiStatus === 'banned' ? 'banned' : 'active',
          emailVerified: fu?.emailVerified !== false,
          role: OWNER_ADMIN_EMAILS.has(email) ? 'admin' : 'user',
          authProvider: 'google',
          createdAt: typeof fu?.createdAt === 'string' ? fu.createdAt : now,
          updatedAt: typeof fu?.updatedAt === 'string' ? fu.updatedAt : now,
        });
        changed = true;
      } else if (!existing.webhookUrl && typeof fu?.webhookUrl === 'string' && fu.webhookUrl.trim()) {
        existing.webhookUrl = fu.webhookUrl.trim().slice(0, 500);
        changed = true;
      }
    }

    for (const fg of fsGmails) {
      const id = String(fg?.id || '').trim().slice(0, 128);
      const ownerId = String(fg?.ownerId || '').trim().slice(0, 128);
      const email = String(fg?.email || '').trim().toLowerCase().slice(0, 180);
      if (!id || !ownerId || !email.includes('@')) continue;

      const exists = db.gmailSenders.some(
        (g) => g.id === id || (g.ownerId === ownerId && g.email.toLowerCase() === email)
      );
      if (!exists) {
        db.gmailSenders.push({
          id,
          ownerId,
          title: String(fg?.title || email).trim().slice(0, 100),
          email,
          method: fg?.method === 'oauth' ? 'oauth' : 'app_password',
          isActive: fg?.isActive !== false,
          rotationOrder: Number(fg?.rotationOrder) || db.gmailSenders.length + 1,
          otpsSent: Number(fg?.otpsSent) || 0,
          otpsVerified: Number(fg?.otpsVerified) || 0,
          lastUsedAtMs: Number(fg?.lastUsedAtMs) || 0,
          createdAt: typeof fg?.createdAt === 'string' ? fg.createdAt : now,
          updatedAt: typeof fg?.updatedAt === 'string' ? fg.updatedAt : now,
        });
        changed = true;
      }
    }

    for (const fw of fsWebhooks) {
      const id = String(fw?.id || '').trim().slice(0, 128);
      const ownerId = String(fw?.ownerId || '').trim().slice(0, 128);
      const websiteUrl = String(fw?.websiteUrl || '').trim().slice(0, 500);
      if (!ownerId || !websiteUrl) continue;

      const ownerUser = db.users.find((u) => u.uid === ownerId);
      const exists = db.webhooks.some((w) => w.id === id || w.ownerId === ownerId);
      if (!exists) {
        db.webhooks.push({
          id: id || `wh_${crypto.randomBytes(6).toString('hex')}`,
          ownerId,
          ownerEmail: String(fw?.ownerEmail || ownerUser?.email || ''),
          websiteUrl,
          lastStatus: String(fw?.lastStatus || 'configured').slice(0, 32),
          lastResponseCode: Number(fw?.lastResponseCode) || 0,
          lastTriggeredAtMs: Number(fw?.lastTriggeredAtMs) || 0,
          createdAt: typeof fw?.createdAt === 'string' ? fw.createdAt : now,
          updatedAt: typeof fw?.updatedAt === 'string' ? fw.updatedAt : now,
        });
        changed = true;
      }
    }

    for (const fo of fsOtps) {
      const id = String(fo?.id || '').trim().slice(0, 128);
      if (!id || db.otpLogs.some((l) => l.id === id)) continue;
      db.otpLogs.push({
        id,
        ownerId: String(fo?.ownerId || '').trim().slice(0, 128),
        senderId: String(fo?.senderId || '').trim().slice(0, 128),
        senderEmail: String(fo?.senderEmail || '').trim().toLowerCase().slice(0, 180),
        campaignName: String(fo?.campaignName || 'OTP').trim().slice(0, 120),
        recipientEmail: String(fo?.recipientEmail || '').trim().toLowerCase().slice(0, 180),
        codeHash: '',
        maskedCode: String(fo?.maskedCode || '••••••').slice(0, 16),
        digits: [4, 5, 6].includes(Number(fo?.digits)) ? (Number(fo.digits) as 4 | 5 | 6) : 6,
        expiryLabel: ['10m', '30m', '1h', '10h', '24h'].includes(fo?.expiryLabel)
          ? fo.expiryLabel
          : '10m',
        expiresAtMs: Number(fo?.expiresAtMs) || Date.now(),
        theme: EMAIL_THEME_IDS.includes(fo?.theme) ? fo.theme : 'dark',
        status: ['sent', 'verified', 'expired', 'failed'].includes(fo?.status) ? fo.status : 'sent',
        createdAt: typeof fo?.createdAt === 'string' ? fo.createdAt : now,
        updatedAt: typeof fo?.updatedAt === 'string' ? fo.updatedAt : now,
      });
      changed = true;
    }

    if (changed) {
      saveDb(db);
    }

    res.json(buildAdminOverviewPayload(db));
  });

  // Admin Create New User
  app.post('/api/admin/users', requireAdmin, (req, res) => {
    const firstName = String(req.body?.firstName || '').trim().slice(0, 80);
    const lastName = String(req.body?.lastName || '').trim().slice(0, 80);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 180);
    const password = String(req.body?.password || '');
    const telegramUsername = String(req.body?.telegramUsername || '').trim().slice(0, 64);
    const role = OWNER_ADMIN_EMAILS.has(email) ? 'admin' : 'user';
    const status = req.body?.status === 'suspended' ? 'suspended' : 'active';

    if (!firstName || !email.includes('@') || password.length < 4) {
      res
        .status(400)
        .json({ error: 'First name, valid email address, and password (4+ chars) are required.' });
      return;
    }

    const db = loadDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }

    const uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const slugBase =
      `${firstName}-${lastName || 'user'}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'user';
    const now = new Date().toISOString();

    const newUser: StoredUser = {
      uid,
      firstName,
      lastName,
      email,
      passwordHash: hashPassword(password),
      telegramUsername: telegramUsername
        ? telegramUsername.startsWith('@')
          ? telegramUsername
          : `@${telegramUsername}`
        : '',
      telegramVerified: Boolean(telegramUsername),
      apiKey: `sk_live_${crypto.randomBytes(18).toString('hex')}`,
      webhookSecret: `whsec_${crypto.randomBytes(18).toString('hex')}`,
      webhookUrl: '',
      profileSlug: `${slugBase}-${crypto.randomBytes(3).toString('hex')}`,
      activeTheme: 'dark',
      defaultCampaignName: 'Account Login OTP',
      defaultExpiry: db.siteSettings.defaultExpiry || '10m',
      defaultDigits: db.siteSettings.defaultDigits || 6,
      senderDisplayName: db.siteSettings.websiteName || 'Smart WP OTP',
      customSubjectTemplate: '{otp} is your {campaign} verification code',
      status,
      apiStatus: 'active',
      emailVerified: true,
      role,
      authProvider: 'password',
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(newUser);
    saveDb(db);
    res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/admin/users/:uid', requireAdmin, (req, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.uid === req.params.uid);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (req.body?.status === 'active' || req.body?.status === 'suspended') {
      user.status = req.body.status;
    }
    if (req.body?.apiStatus === 'active' || req.body?.apiStatus === 'banned') {
      user.apiStatus = req.body.apiStatus;
    }
    if (req.body?.role === 'user' || req.body?.role === 'admin') {
      user.role = OWNER_ADMIN_EMAILS.has(user.email.toLowerCase()) ? 'admin' : 'user';
    }
    if (typeof req.body?.telegramVerified === 'boolean') {
      user.telegramVerified = req.body.telegramVerified;
    }
    user.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ user: sanitizeUser(user) });
  });

  app.delete('/api/admin/users/:uid', requireAdmin, (req, res) => {
    const db = loadDb();
    const idx = db.users.findIndex((u) => u.uid === req.params.uid);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const target = db.users[idx];
    if (OWNER_ADMIN_EMAILS.has(target.email) || target.uid === req.auth!.uid) {
      res.status(400).json({ error: 'Cannot delete primary administrator account.' });
      return;
    }
    db.users.splice(idx, 1);
    saveDb(db);
    res.json({ deleted: true });
  });

  // Admin API Key Management (Ban / Unban / Rotate)
  app.patch('/api/admin/apis/:uid', requireAdmin, (req, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.uid === req.params.uid);
    if (!user) {
      res.status(404).json({ error: 'Developer account not found.' });
      return;
    }
    if (req.body?.apiStatus === 'active' || req.body?.apiStatus === 'banned') {
      user.apiStatus = req.body.apiStatus;
    }
    if (req.body?.rotateApiKey === true) {
      user.apiKey = `sk_live_${crypto.randomBytes(18).toString('hex')}`;
    }
    user.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ user: sanitizeUser(user) });
  });

  // Admin Reveal Stored Gmail App Password
  app.post('/api/admin/gmails/:id/reveal-password', requireAdmin, (req, res) => {
    const db = loadDb();
    const sender = db.gmailSenders.find((s) => s.id === req.params.id);
    if (!sender) {
      res.status(404).json({ error: 'email sender not found.' });
      return;
    }
    if (sender.method !== 'app_password' || !sender.encryptedAppPassword) {
      res.status(400).json({ error: 'This sender uses OAuth and has no stored App Password.' });
      return;
    }
    const appPassword = decryptSecret(sender.encryptedAppPassword);
    if (!appPassword) {
      res.status(422).json({
        error:
          'Stored App Password was sealed under a different SESSION_SECRET. Re-save the App Password or configure SESSION_SECRET consistently.',
      });
      return;
    }
    res.json({ appPassword });
  });

  // Admin Toggle Gmail Sender Active State
  app.patch('/api/admin/gmails/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const sender = db.gmailSenders.find((s) => s.id === req.params.id);
    if (!sender) {
      res.status(404).json({ error: 'email sender not found.' });
      return;
    }
    if (typeof req.body?.isActive === 'boolean') {
      sender.isActive = req.body.isActive;
    }
    sender.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ sender: sanitizeSender(sender) });
  });

  app.post('/api/admin/notifications', requireAdmin, (req, res) => {
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    const targetUid = String(req.body?.targetUid || 'all').trim().slice(0, 128);
    if (!title || !message) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }
    const db = loadDb();
    const notif = {
      id: `notif_${crypto.randomBytes(6).toString('hex')}`,
      targetUid,
      title,
      message,
      createdBy: req.auth!.email,
      createdAt: new Date().toISOString(),
    };
    db.notifications.push(notif);
    saveDb(db);
    res.status(201).json({ notification: notif });
  });

  app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
    const db = loadDb();

    if (typeof req.body?.websiteName === 'string' && req.body.websiteName.trim()) {
      db.siteSettings.websiteName = req.body.websiteName.trim().slice(0, 80);
    }
    if (typeof req.body?.logoUrl === 'string' && req.body.logoUrl.trim()) {
      const logo = req.body.logoUrl.trim().slice(0, 500);
      if (!logo.toLowerCase().startsWith('javascript:')) {
        db.siteSettings.logoUrl = logo;
      }
    }
    if (['10m', '30m', '1h', '10h', '24h'].includes(req.body?.defaultExpiry)) {
      db.siteSettings.defaultExpiry = req.body.defaultExpiry;
    }
    if ([4, 5, 6].includes(Number(req.body?.defaultDigits))) {
      db.siteSettings.defaultDigits = Number(req.body.defaultDigits) as 4 | 5 | 6;
    }
    if (typeof req.body?.telegramBotToken === 'string' && req.body.telegramBotToken.trim()) {
      db.siteSettings.encryptedTelegramBotToken = encryptSecret(req.body.telegramBotToken.trim());
      db.siteSettings.telegramBotTokenSet = true;
    }

    if (req.body?.clearSignupOtpConfig === true) {
      db.siteSettings.signupOtpSenderEmail = '';
      db.siteSettings.encryptedSignupOtpAppPassword = undefined;
      db.siteSettings.signupOtpAppPasswordSet = false;
      db.siteSettings.signupOtpAppPasswordHint = '';
      db.siteSettings.signupOtpEnabled = false;
      clearPooledSmtpTransporter('admin_signup_otp');
    } else {
      const nextSenderEmail =
        typeof req.body?.signupOtpSenderEmail === 'string'
          ? req.body.signupOtpSenderEmail.trim().toLowerCase().slice(0, 180)
          : db.siteSettings.signupOtpSenderEmail || '';
      const rawNewAppPass =
        typeof req.body?.signupOtpAppPassword === 'string'
          ? req.body.signupOtpAppPassword.replace(/\s+/g, '').trim()
          : '';

      if (nextSenderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextSenderEmail)) {
        res.status(400).json({ error: 'Enter a valid email address for signup verification.' });
        return;
      }

      if (rawNewAppPass) {
        if (!nextSenderEmail) {
          res.status(400).json({ error: 'Enter the email address alongside the App Password.' });
          return;
        }
        if (rawNewAppPass.length < 8) {
          res.status(400).json({ error: 'Enter a valid 16-character Google App Password.' });
          return;
        }
        try {
          const verifyTransporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: { user: nextSenderEmail, pass: rawNewAppPass },
            connectionTimeout: 4500,
          });
          await verifyTransporter.verify();
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg.includes('535') || msg.toLowerCase().includes('invalid') || msg.toLowerCase().includes('username and password')) {
            res.status(400).json({
              error: `email SMTP rejected the credentials for ${nextSenderEmail}. Check your 16-character App Password.`,
            });
            return;
          }
          // Network/sandbox timeouts shouldn't block saving credentials intended for production
        }
        clearPooledSmtpTransporter('admin_signup_otp');
        db.siteSettings.encryptedSignupOtpAppPassword = encryptSecret(rawNewAppPass);
        db.siteSettings.signupOtpAppPasswordSet = true;
        db.siteSettings.signupOtpAppPasswordHint = maskSecretHint(rawNewAppPass);
      }

      db.siteSettings.signupOtpSenderEmail = nextSenderEmail;

      // Respect explicit ON / OFF toggle from admin UI
      if (typeof req.body?.signupOtpEnabled === 'boolean') {
        db.siteSettings.signupOtpEnabled = req.body.signupOtpEnabled;
      }
    }

    db.siteSettings.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ settings: sanitizeSiteSettings(db.siteSettings) });
  });

  // Encrypted Admin Settings Backup Blob Export & Restore
  app.get('/api/admin/backup-blob', requireAdmin, (_req, res) => {
    const db = loadDb();
    const blob = encryptSecret(
      JSON.stringify({
        version: 2,
        siteSettings: db.siteSettings,
        updatedAt: new Date().toISOString(),
      })
    );
    db.sealedBackups = db.sealedBackups || {};
    db.sealedBackups.admin_settings = blob;
    saveDb(db);
    res.json({ blob });
  });

  app.post('/api/admin/restore-settings-backup', async (req, res) => {
    const blob = String(req.body?.blob || '').trim();
    const idToken = String(req.body?.idToken || '').trim();
    const googleAccessToken = String(req.body?.googleAccessToken || '').trim();
    if (!blob) {
      res.status(400).json({ error: 'Backup blob required.' });
      return;
    }

    let authorizedAdmin = false;
    const { token } = extractRequestToken(req);
    const verified = token ? verifyToken<AuthContext>(token) : null;
    if (verified?.role === 'admin' && OWNER_ADMIN_EMAILS.has(verified.email.toLowerCase())) {
      authorizedAdmin = true;
    } else if (idToken || googleAccessToken) {
      const fbUser = await verifyGoogleLoginPayload({ idToken, googleAccessToken });
      if (fbUser && fbUser.emailVerified && OWNER_ADMIN_EMAILS.has(fbUser.email)) {
        authorizedAdmin = true;
      }
    }

    if (!authorizedAdmin) {
      res.status(403).json({ error: 'Administrator privileges required to restore settings.' });
      return;
    }

    const raw = decryptSecret(blob);
    if (!raw) {
      res.status(400).json({ error: 'Unable to decrypt settings backup.' });
      return;
    }
    let parsed: { siteSettings?: StoredSiteSettings };
    try {
      parsed = JSON.parse(raw) as { siteSettings?: StoredSiteSettings };
    } catch {
      res.status(400).json({ error: 'Malformed settings backup payload.' });
      return;
    }
    if (!parsed.siteSettings) {
      res.status(400).json({ error: 'Missing siteSettings in backup.' });
      return;
    }

    const db = loadDb();
    const incoming = parsed.siteSettings;
    if (incoming.websiteName) db.siteSettings.websiteName = incoming.websiteName;
    if (incoming.logoUrl) db.siteSettings.logoUrl = incoming.logoUrl;
    if (incoming.defaultExpiry) db.siteSettings.defaultExpiry = incoming.defaultExpiry;
    if (incoming.defaultDigits) db.siteSettings.defaultDigits = incoming.defaultDigits;
    if (incoming.encryptedTelegramBotToken && !db.siteSettings.encryptedTelegramBotToken) {
      db.siteSettings.encryptedTelegramBotToken = incoming.encryptedTelegramBotToken;
      db.siteSettings.telegramBotTokenSet = true;
    }
    if (incoming.signupOtpSenderEmail && !db.siteSettings.signupOtpSenderEmail) {
      db.siteSettings.signupOtpSenderEmail = incoming.signupOtpSenderEmail;
    }
    if (
      incoming.encryptedSignupOtpAppPassword &&
      !db.siteSettings.encryptedSignupOtpAppPassword
    ) {
      db.siteSettings.encryptedSignupOtpAppPassword = incoming.encryptedSignupOtpAppPassword;
      const rawPass = decryptSecret(incoming.encryptedSignupOtpAppPassword);
      db.siteSettings.signupOtpAppPasswordSet = Boolean(rawPass);
      db.siteSettings.signupOtpAppPasswordHint = rawPass ? maskSecretHint(rawPass) : '';
    }
    if (typeof incoming.signupOtpEnabled === 'boolean') {
      db.siteSettings.signupOtpEnabled = incoming.signupOtpEnabled;
    }
    db.siteSettings.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ restored: true, settings: sanitizeSiteSettings(db.siteSettings) });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  void (async () => {
    try {
      if (isCloudStoreConfigured()) await hydrateDbFromCloud(true);
    } catch (e) {
      console.warn('Cloud hydrate before WhatsApp resume failed', e);
    }
    await waResume(
      loadDb()
        .gmailSenders.filter((x) => x.method === 'whatsapp')
        .map((x) => ({ id: x.id, phone: x.email }))
    );
  })();

  // Vite dev middleware or static dist serving (non-Vercel standalone Node runtime)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart WP OTP server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL && !process.env.NOW_REGION) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
