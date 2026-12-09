import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import pino from 'pino';

export type WaMode = 'qr' | 'pair';
export interface WaState {
  ready: boolean;
  qr: string | null;
  pairingCode: string | null;
  phone: string;
  mode: WaMode;
  error: string;
}
interface Session extends WaState {
  sock: any;
  wantPhone: string;
  stopped: boolean;
  pairRequested: boolean;
}

const AUTH_ROOT = path.resolve(process.env.WA_AUTH_DIR || path.join(process.cwd(), 'data', 'wa-auth'));
const sessions = new Map<string, Session>();
let baileys: any = null;

async function lib() {
  if (baileys) return baileys;
  const mod: any = await import('@whiskeysockets/baileys');
  const root = mod.default && typeof mod.default === 'object' ? mod.default : mod;
  baileys = {
    make: typeof mod.default === 'function' ? mod.default : root.default || mod.makeWASocket,
    useMultiFileAuthState: mod.useMultiFileAuthState || root.useMultiFileAuthState,
    DisconnectReason: mod.DisconnectReason || root.DisconnectReason,
    fetchLatestBaileysVersion: mod.fetchLatestBaileysVersion || root.fetchLatestBaileysVersion,
  };
  return baileys;
}

const authDir = (id: string) => path.join(AUTH_ROOT, id);
const digits = (v: string) => String(v || '').replace(/\D/g, '');

export function waStatus(id: string): WaState {
  const s = sessions.get(id);
  if (!s) return { ready: false, qr: null, pairingCode: null, phone: '', mode: 'qr', error: '' };
  return { ready: s.ready, qr: s.qr, pairingCode: s.pairingCode, phone: s.phone, mode: s.mode, error: s.error };
}

export async function startWa(id: string, opts: { mode: WaMode; phone?: string }) {
  const old = sessions.get(id);
  if (old) {
    old.stopped = true;
    try { old.sock?.end?.(undefined); } catch {}
  }
  const B = await lib();
  fs.mkdirSync(authDir(id), { recursive: true });
  const { state, saveCreds } = await B.useMultiFileAuthState(authDir(id));
  let version: number[] | undefined;
  try { version = (await B.fetchLatestBaileysVersion()).version; } catch {}
  const s: Session = {
    sock: null, ready: false, qr: null, pairingCode: null, phone: '', error: '',
    mode: opts.mode, wantPhone: digits(opts.phone || ''), stopped: false, pairRequested: false,
  };
  sessions.set(id, s);
  const sock = B.make({
    auth: state,
    ...(version ? { version } : {}),
    logger: pino({ level: 'silent' }),
    browser: ['Smart WP OTP', 'Chrome', '1.0.0'],
    markOnlineOnConnect: false,
  });
  s.sock = sock;
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async (u: any) => {
    if (s.stopped) return;
    const { connection, lastDisconnect, qr } = u;
    if (qr && !state.creds.registered) {
      if (s.mode === 'pair' && s.wantPhone) {
        if (!s.pairRequested) {
          s.pairRequested = true;
          try {
            const code: string = await sock.requestPairingCode(s.wantPhone);
            s.pairingCode = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
            s.error = '';
          } catch (e: any) {
            s.error = 'Pairing code failed: ' + (e?.message || 'try again');
          }
        }
      } else {
        try { s.qr = await QRCode.toDataURL(qr, { margin: 1, width: 280 }); } catch {}
      }
    }
    if (connection === 'open') {
      s.ready = true; s.qr = null; s.pairingCode = null; s.error = '';
      s.phone = digits(String(sock.user?.id || '').split(':')[0].split('@')[0]);
    }
    if (connection === 'close') {
      s.ready = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('[wa]', id, 'closed', code, lastDisconnect?.error?.message);
      if (code === B.DisconnectReason.loggedOut) {
        s.error = 'Logged out from WhatsApp. Remove and add the provider again.';
        fs.rmSync(authDir(id), { recursive: true, force: true });
      } else if (!s.stopped) {
        setTimeout(() => { if (!s.stopped) void startWa(id, { mode: s.mode, phone: s.wantPhone }); }, 3000);
      }
    }
  });
}

export async function waSend(id: string, to: string, text: string) {
  const s = sessions.get(id);
  if (!s || !s.ready) throw new Error('WhatsApp provider is offline');
  await s.sock.sendMessage(`${digits(to)}@s.whatsapp.net`, { text });
}

export async function waRemove(id: string) {
  const s = sessions.get(id);
  sessions.delete(id);
  if (s) {
    s.stopped = true;
    try { await s.sock?.logout?.(); } catch {}
    try { s.sock?.end?.(undefined); } catch {}
  }
  fs.rmSync(authDir(id), { recursive: true, force: true });
}

export async function waResume(list: { id: string; phone: string }[]) {
  for (const p of list) {
    if (fs.existsSync(path.join(authDir(p.id), 'creds.json'))) {
      try { await startWa(p.id, { mode: 'qr', phone: p.phone }); } catch (e) { console.log('[wa] resume failed', p.id, e); }
    }
  }
}
