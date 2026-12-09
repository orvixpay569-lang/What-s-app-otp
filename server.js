const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const QR = require('qrcode');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');

const DATA = process.env.DATA_DIR || './data';
const SECRET = process.env.OTP_SECRET || 'change-me';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase();
const EXP = { '10m': 6e5, '30m': 18e5, '1h': 36e5, '10h': 36e6, '24h': 864e5 };
fs.mkdirSync(DATA, { recursive: true });

// ---------- tiny JSON store ----------
const DB_FILE = path.join(DATA, 'db.json');
const db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE)) : {};
Object.assign(db, { users: [], sessions: {}, senders: [], logs: [], ...db });
let t; const save = () => { clearTimeout(t); t = setTimeout(() => fs.writeFileSync(DB_FILE, JSON.stringify(db)), 300); };
const id = () => crypto.randomBytes(8).toString('hex');
const hash = (...p) => crypto.createHash('sha256').update(p.join(':') + SECRET).digest('hex');

// ---------- WhatsApp sessions (one per sender, like Gmail senders in the email version) ----------
const wa = new Map(); // senderId -> { sock, ready, qr }
async function connect(sender) {
  const { state, saveCreds } = await useMultiFileAuthState(path.join(DATA, 'auth', sender.id));
  let version;
  try { ({ version } = await fetchLatestBaileysVersion()); console.log('WA version', version.join('.')); } catch (e) { console.log('WA version fetch failed', e.message); }
  const sock = makeWASocket({ auth: state, ...(version ? { version } : {}), logger: pino({ level: 'silent' }), browser: ['WA OTP Gateway', 'Chrome', '1.0'] });
  const s = { sock, ready: false, qr: null };
  wa.set(sender.id, s);
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) { console.log('QR ready for', sender.id); s.qr = await QR.toDataURL(qr); }
    if (connection === 'open') {
      s.ready = true; s.qr = null;
      sender.phone = (sock.user?.id || '').split(':')[0].split('@')[0]; save();
    }
    if (connection === 'close') {
      s.ready = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('WA closed', sender.id, 'code', code, lastDisconnect?.error?.message);
      if (code === DisconnectReason.loggedOut) { fs.rmSync(path.join(DATA, 'auth', sender.id), { recursive: true, force: true }); wa.delete(sender.id); sender.phone = ''; save(); }
      else if (db.senders.includes(sender)) setTimeout(() => connect(sender), 3000);
    }
  });
}
db.senders.forEach((s) => connect(s));

// ---------- helpers ----------
const app = express();
app.use(express.json({ limit: '100kb' }));
const PUB = fs.existsSync(path.join(__dirname, 'public', 'index.html')) ? path.join(__dirname, 'public') : __dirname;
app.get('/', (req, res) => fs.existsSync(path.join(PUB, 'index.html')) ? res.sendFile(path.join(PUB, 'index.html')) : res.status(500).send('index.html not found in repo. Upload it as public/index.html'));
app.use(express.static(path.join(__dirname, 'public')));

const pw = (p, salt) => crypto.scryptSync(p, salt, 32).toString('hex');
const pub = (u) => ({ uid: u.uid, name: u.name, email: u.email, role: u.role, status: u.status, apiKey: u.apiKey });

function authUser(req, res, next) {
  const key = req.get('x-api-key');
  const tok = (req.get('authorization') || '').replace('Bearer ', '');
  const u = key ? db.users.find((x) => x.apiKey === key) : db.users.find((x) => x.uid === db.sessions[tok]);
  if (!u) return res.status(401).json({ error: 'Login or valid x-api-key required' });
  if (u.status === 'suspended') return res.status(403).json({ error: 'Account suspended' });
  req.user = u; next();
}
const admin = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin only' }));
const phoneOf = (v) => String(v || '').replace(/\D/g, '');

// ---------- auth ----------
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  const e = String(email || '').trim().toLowerCase();
  if (!e.includes('@') || String(password || '').length < 6) return res.status(400).json({ error: 'Valid email and 6+ char password required' });
  if (db.users.some((u) => u.email === e)) return res.status(409).json({ error: 'Email already registered' });
  const salt = id();
  const u = { uid: id(), name: String(name || '').slice(0, 60), email: e, salt, pass: pw(password, salt), apiKey: 'wa_' + crypto.randomBytes(20).toString('hex'),
    role: db.users.length === 0 || e === ADMIN_EMAIL ? 'admin' : 'user', status: 'active', createdAt: new Date().toISOString() };
  db.users.push(u); save();
  const tok = crypto.randomBytes(24).toString('hex'); db.sessions[tok] = u.uid; save();
  res.json({ token: tok, user: pub(u) });
});
app.post('/api/auth/login', (req, res) => {
  const u = db.users.find((x) => x.email === String(req.body?.email || '').trim().toLowerCase());
  if (!u || pw(String(req.body?.password || ''), u.salt) !== u.pass) return res.status(401).json({ error: 'Wrong email or password' });
  if (u.status === 'suspended') return res.status(403).json({ error: 'Account suspended' });
  const tok = crypto.randomBytes(24).toString('hex'); db.sessions[tok] = u.uid; save();
  res.json({ token: tok, user: pub(u) });
});
app.get('/api/me', authUser, (req, res) => res.json(pub(req.user)));
app.post('/api/me/regenerate-key', authUser, (req, res) => { req.user.apiKey = 'wa_' + crypto.randomBytes(20).toString('hex'); save(); res.json(pub(req.user)); });

// ---------- WhatsApp senders ----------
const mine = (req) => db.senders.filter((s) => s.ownerId === req.user.uid);
const view = (s) => ({ id: s.id, title: s.title, phone: s.phone, sent: s.sent, verified: s.verified, ready: !!wa.get(s.id)?.ready, qr: wa.get(s.id)?.qr || null });
app.get('/api/senders', authUser, (req, res) => res.json(mine(req).map(view)));
app.post('/api/senders', authUser, (req, res) => {
  if (mine(req).length >= 5) return res.status(400).json({ error: 'Max 5 senders per account' });
  const s = { id: id(), ownerId: req.user.uid, title: String(req.body?.title || 'WhatsApp').slice(0, 40), phone: '', sent: 0, verified: 0, lastUsed: 0 };
  db.senders.push(s); save(); connect(s); res.json(view(s));
});
app.delete('/api/senders/:id', authUser, async (req, res) => {
  const s = mine(req).find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: 'Not found' });
  db.senders.splice(db.senders.indexOf(s), 1); save();
  const c = wa.get(s.id); wa.delete(s.id);
  try { await c?.sock.logout(); } catch {}
  fs.rmSync(path.join(DATA, 'auth', s.id), { recursive: true, force: true });
  res.json({ ok: true });
});

// ---------- OTP API ----------
const otps = new Map(); // ownerId:phone -> { hash, expires, attempts, logId }
const logOf = (l) => db.logs.find((x) => x.id === l);

app.post('/api/otp/send', authUser, async (req, res) => {
  const u = req.user;
  const to = phoneOf(req.body?.recipient || req.body?.to);
  if (!/^\d{10,15}$/.test(to)) return res.status(400).json({ error: 'recipient must be a phone number with country code, e.g. 919876543210' });
  const digits = [4, 5, 6].includes(+req.body?.digits) ? +req.body.digits : 6;
  const expiry = EXP[req.body?.expiry] ? req.body.expiry : '10m';
  const campaign = String(req.body?.campaignName || 'Verification Code').slice(0, 60);
  const key = u.uid + ':' + to;
  const prev = otps.get(key);
  if (prev && Date.now() - prev.sentAt < 30000) return res.status(429).json({ error: 'Wait 30 seconds before requesting another OTP for this number' });

  const pool = mine(req).filter((s) => wa.get(s.id)?.ready).sort((a, b) => a.lastUsed - b.lastUsed); // rotation
  if (!pool.length) return res.status(409).json({ error: 'No connected WhatsApp sender. Link one in the panel first.' });

  const code = String(crypto.randomInt(10 ** (digits - 1), 10 ** digits));
  const sender = pool[0]; const t0 = Date.now();
  const log = { id: id(), ownerId: u.uid, campaign, recipient: to.slice(0, -4).replace(/\d/g, '*') + to.slice(-4), sender: sender.phone, maskedCode: '*'.repeat(digits - 2) + code.slice(-2), expiry, status: 'sent', at: new Date().toISOString() };
  try {
    await wa.get(sender.id).sock.sendMessage(to + '@s.whatsapp.net', { text: `*${campaign}*\n\nYour verification code is *${code}*.\nValid for ${expiry}. Do not share this code with anyone.` });
  } catch (e) {
    log.status = 'failed'; db.logs.push(log); save();
    return res.status(502).json({ error: 'WhatsApp send failed', detail: String(e.message || e) });
  }
  sender.sent++; sender.lastUsed = Date.now();
  otps.set(key, { hash: hash(key, code), expires: Date.now() + EXP[expiry], attempts: 0, sentAt: Date.now(), logId: log.id, senderId: sender.id });
  db.logs.push(log); if (db.logs.length > 5000) db.logs.splice(0, 1000); save();
  res.json({ success: true, senderUsed: sender.phone, rotationPoolSize: pool.length, dispatchMs: Date.now() - t0 });
});

app.post('/api/otp/verify', authUser, (req, res) => {
  const key = req.user.uid + ':' + phoneOf(req.body?.recipient || req.body?.to);
  const r = otps.get(key);
  if (!r) return res.status(400).json({ verified: false, error: 'No OTP requested' });
  if (Date.now() > r.expires) { otps.delete(key); const l = logOf(r.logId); if (l) l.status = 'expired'; save(); return res.status(400).json({ verified: false, error: 'OTP expired' }); }
  if (++r.attempts > 5) { otps.delete(key); return res.status(429).json({ verified: false, error: 'Too many attempts' }); }
  if (r.hash !== hash(key, String(req.body?.otp || ''))) return res.status(400).json({ verified: false, error: 'Wrong OTP' });
  otps.delete(key);
  const l = logOf(r.logId); if (l) l.status = 'verified';
  const s = db.senders.find((x) => x.id === r.senderId); if (s) s.verified++;
  save(); res.json({ verified: true });
});

app.get('/api/logs', authUser, (req, res) => res.json(db.logs.filter((l) => l.ownerId === req.user.uid).slice(-100).reverse()));

// ---------- admin ----------
app.get('/api/admin/overview', authUser, admin, (req, res) => res.json({
  stats: { users: db.users.length, senders: db.senders.length, connected: [...wa.values()].filter((x) => x.ready).length, otps: db.logs.length, verified: db.logs.filter((l) => l.status === 'verified').length },
  users: db.users.map((u) => ({ ...pub(u), apiKey: undefined, senders: db.senders.filter((s) => s.ownerId === u.uid).length, otps: db.logs.filter((l) => l.ownerId === u.uid).length })),
}));
app.post('/api/admin/users/:uid/status', authUser, admin, (req, res) => {
  const u = db.users.find((x) => x.uid === req.params.uid);
  if (!u || u.uid === req.user.uid) return res.status(400).json({ error: 'Invalid user' });
  u.status = req.body?.status === 'suspended' ? 'suspended' : 'active'; save(); res.json({ ok: true });
});
app.delete('/api/admin/users/:uid', authUser, admin, (req, res) => {
  const u = db.users.find((x) => x.uid === req.params.uid);
  if (!u || u.uid === req.user.uid) return res.status(400).json({ error: 'Invalid user' });
  db.users.splice(db.users.indexOf(u), 1);
  db.senders.filter((s) => s.ownerId === u.uid).forEach((s) => { db.senders.splice(db.senders.indexOf(s), 1); try { wa.get(s.id)?.sock.end(); } catch {} wa.delete(s.id); });
  save(); res.json({ ok: true });
});

app.listen(process.env.PORT || 3000, () => console.log('WA OTP gateway on :' + (process.env.PORT || 3000)));
