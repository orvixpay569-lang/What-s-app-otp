import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import pino from 'pino';
import { getFirebaseServiceAccessToken } from './database.js';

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
  flush?: () => Promise<void>;
}

const AUTH_ROOT = path.resolve(process.env.WA_AUTH_DIR || path.join(process.cwd(), 'data', 'wa-auth'));
const sessions = new Map<string, Session>();
let baileys: any = null;

async function lib() {
  if (baileys) return baileys;
  const mod: any = await import('@whiskeysockets/baileys');
  const root = mod.default && typeof mod.default === 'object' ? mod.default : mod;
  const pick = (k: string) => mod[k] ?? root[k];
  baileys = {
    make: typeof mod.default === 'function' ? mod.default : root.default || mod.makeWASocket,
    useMultiFileAuthState: pick('useMultiFileAuthState'),
    DisconnectReason: pick('DisconnectReason'),
    fetchLatestBaileysVersion: pick('fetchLatestBaileysVersion'),
    BufferJSON: pick('BufferJSON'),
    initAuthCreds: pick('initAuthCreds'),
    proto: pick('proto'),
  };
  return baileys;
}

const authDir = (id: string) => path.join(AUTH_ROOT, id);
const digits = (v: string) => String(v || '').replace(/\D/g, '').replace(/^0+/, '');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const normalizePhone = digits;

// ---------------------------------------------------------------------------
// Firestore-backed auth state (so WhatsApp sessions survive Render restarts)
// ---------------------------------------------------------------------------
async function fsBase() {
  const fb = await getFirebaseServiceAccessToken();
  if (!fb) return null;
  const root = `projects/${fb.projectId}/databases/${fb.databaseId}/documents`;
  return { token: fb.token, root, url: `https://firestore.googleapis.com/v1/${root}` };
}
const colName = (id: string) => `wa_auth_${id}`;
const docId = (name: string) => String(name).replace(/\//g, '__').replace(/:/g, '-');

async function firestoreAuthState(id: string, B: any) {
  const base = await fsBase();
  if (!base) return null;
  const mem = new Map<string, string>();
  let pageToken = '';
  do {
    const r = await fetch(`${base.url}/${colName(id)}?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ''}`, {
      headers: { Authorization: `Bearer ${base.token}` },
    });
    if (!r.ok) {
      if (r.status === 404) break;
      throw new Error(`Firestore session read failed (${r.status})`);
    }
    const j: any = await r.json();
    for (const d of j.documents || []) {
      mem.set(String(d.name).split('/').pop() as string, d.fields?.v?.stringValue || '');
    }
    pageToken = j.nextPageToken || '';
  } while (pageToken);

  const pending = new Map<string, string | null>();
  let timer: NodeJS.Timeout | null = null;
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!pending.size) return;
    const batch = [...pending.entries()];
    pending.clear();
    const fresh = await fsBase();
    if (!fresh) return;
    for (let i = 0; i < batch.length; i += 400) {
      const writes = batch.slice(i, i + 400).map(([k, v]) =>
        v === null
          ? { delete: `${fresh.root}/${colName(id)}/${k}` }
          : { update: { name: `${fresh.root}/${colName(id)}/${k}`, fields: { v: { stringValue: v } } } }
      );
      try {
        const r = await fetch(`${fresh.url}:commit`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${fresh.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ writes }),
        });
        if (!r.ok) console.warn('[wa] session save failed', r.status);
      } catch (e) {
        console.warn('[wa] session save error', e);
      }
    }
  };
  const queue = (k: string, v: string | null) => {
    pending.set(k, v);
    if (!timer) timer = setTimeout(() => void flush(), 2500);
  };

  const parse = (s?: string) => (s ? JSON.parse(s, B.BufferJSON.reviver) : null);
  const credsRaw = mem.get('creds');
  const creds = credsRaw ? parse(credsRaw) : B.initAuthCreds();
  const state = {
    creds,
    keys: {
      get: async (type: string, ids: string[]) => {
        const data: Record<string, any> = {};
        for (const kid of ids) {
          let v = parse(mem.get(docId(`${type}-${kid}`)));
          if (type === 'app-state-sync-key' && v) v = B.proto.Message.AppStateSyncKeyData.fromObject(v);
          data[kid] = v;
        }
        return data;
      },
      set: async (data: Record<string, Record<string, any>>) => {
        for (const type of Object.keys(data)) {
          for (const kid of Object.keys(data[type])) {
            const key = docId(`${type}-${kid}`);
            const val = data[type][kid];
            if (val) {
              const s = JSON.stringify(val, B.BufferJSON.replacer);
              mem.set(key, s);
              queue(key, s);
            } else {
              mem.delete(key);
              queue(key, null);
            }
          }
        }
      },
    },
  };
  const saveCreds = async () => {
    const s = JSON.stringify(state.creds, B.BufferJSON.replacer);
    mem.set('creds', s);
    queue('creds', s);
  };
  const wipe = async () => {
    for (const k of mem.keys()) pending.set(k, null);
    mem.clear();
    await flush();
  };
  return { state, saveCreds, flush, wipe };
}

async function openAuth(id: string, B: any) {
  try {
    const fs1 = await firestoreAuthState(id, B);
    if (fs1) return { ...fs1, remote: true as const };
  } catch (e) {
    console.warn('[wa] Firestore auth unavailable, using local disk:', e instanceof Error ? e.message : e);
  }
  fs.mkdirSync(authDir(id), { recursive: true });
  const local = await B.useMultiFileAuthState(authDir(id));
  return {
    ...local,
    flush: async () => {},
    wipe: async () => fs.rmSync(authDir(id), { recursive: true, force: true }),
    remote: false as const,
  };
}

export function waStatus(id: string): WaState {
  const s = sessions.get(id);
  if (!s) return { ready: false, qr: null, pairingCode: null, phone: '', mode: 'qr', error: '' };
  return { ready: s.ready, qr: s.qr, pairingCode: s.pairingCode, phone: s.phone, mode: s.mode, error: s.error };
}

export async function startWa(id: string, opts: { mode: WaMode; phone?: string; resumeOnly?: boolean }) {
  const old = sessions.get(id);
  if (old) {
    old.stopped = true;
    try { old.sock?.end?.(undefined); } catch {}
  }
  const B = await lib();
  const auth = await openAuth(id, B);
  if (opts.resumeOnly && !auth.state.creds.registered) return;

  let version: number[] | undefined;
  try { version = (await B.fetchLatestBaileysVersion()).version; } catch {}
  const s: Session = {
    sock: null, ready: false, qr: null, pairingCode: null, phone: '', error: '',
    mode: opts.mode, wantPhone: digits(opts.phone || ''), stopped: false, pairRequested: false, flush: auth.flush,
  };
  sessions.set(id, s);
  const sock = B.make({
    auth: auth.state,
    ...(version ? { version } : {}),
    logger: pino({ level: 'silent' }),
    // Pairing code only works with a standard browser signature
    browser: ['Ubuntu', 'Chrome', '22.04.4'],
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  s.sock = sock;
  sock.ev.on('creds.update', auth.saveCreds);

  const requestPair = async () => {
    if (s.stopped || s.pairRequested || auth.state.creds.registered || s.mode !== 'pair' || !s.wantPhone) return;
    s.pairRequested = true;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const code: string = await sock.requestPairingCode(s.wantPhone);
        s.pairingCode = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
        s.error = '';
        return;
      } catch (e: any) {
        s.error = 'Pairing code failed: ' + (e?.message || 'try again');
        await sleep(2500);
      }
    }
  };
  if (s.mode === 'pair') setTimeout(() => void requestPair(), 4000);

  sock.ev.on('connection.update', async (u: any) => {
    if (s.stopped) return;
    const { connection, lastDisconnect, qr } = u;
    if (qr && !auth.state.creds.registered) {
      if (s.mode === 'pair') void requestPair();
      else { try { s.qr = await QRCode.toDataURL(qr, { margin: 1, width: 280 }); } catch {} }
    }
    if (connection === 'open') {
      s.ready = true; s.qr = null; s.pairingCode = null; s.error = '';
      s.phone = digits(String(sock.user?.id || '').split(':')[0].split('@')[0]);
      void auth.flush();
    }
    if (connection === 'close') {
      s.ready = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('[wa]', id, 'closed', code, lastDisconnect?.error?.message);
      if (code === B.DisconnectReason.loggedOut) {
        s.error = 'Logged out from WhatsApp. Remove and add the provider again.';
        await auth.wipe();
      } else if (!s.stopped) {
        await auth.flush();
        setTimeout(() => {
          if (!s.stopped) void startWa(id, { mode: s.mode, phone: s.wantPhone, resumeOnly: auth.state.creds.registered ? true : false }).catch(() => {});
        }, 3000);
      }
    }
  });
}

export async function waSend(id: string, to: string, text: string) {
  const s = sessions.get(id);
  if (!s || !s.ready) throw new Error('WhatsApp provider is offline');
  const num = digits(to);
  let jid = `${num}@s.whatsapp.net`;
  try {
    const res = await s.sock.onWhatsApp(num);
    if (res && res[0]) {
      if (res[0].exists === false) throw new Error('This number is not registered on WhatsApp');
      if (res[0].jid) jid = res[0].jid;
    }
  } catch (e: any) {
    if (String(e?.message || '').includes('not registered')) throw e;
  }
  await s.sock.sendMessage(jid, { text });
}

export async function waWaitReady(ids: string[], timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (ids.some((i) => sessions.get(i)?.ready)) return true;
    await sleep(1000);
  }
  return ids.some((i) => sessions.get(i)?.ready);
}

export async function waRemove(id: string) {
  const s = sessions.get(id);
  sessions.delete(id);
  if (s) {
    s.stopped = true;
    try { await s.sock?.logout?.(); } catch {}
    try { s.sock?.end?.(undefined); } catch {}
  }
  try {
    const B = await lib();
    const auth = await openAuth(id, B);
    await auth.wipe();
  } catch {}
  fs.rmSync(authDir(id), { recursive: true, force: true });
}

export async function waResume(list: { id: string; phone: string }[]) {
  for (const p of list) {
    try { await startWa(p.id, { mode: 'qr', phone: p.phone, resumeOnly: true }); } catch (e) { console.log('[wa] resume failed', p.id, e); }
  }
}
