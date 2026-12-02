// Booming - attendance + sales. Run: npm start
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const QRCode = require('qrcode');
let nodemailer = null; try { nodemailer = require('nodemailer'); } catch (e) {}

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'booming123';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, ''); // e.g. https://booming.example.com
const TZ = process.env.TZ_NAME || 'Africa/Cairo';
const DATA = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const NOTIFY_EMAIL = process.env.NOTIFY_EMAIL || '';       // owner email
const NOTIFY_WEBHOOK = process.env.NOTIFY_WEBHOOK_URL || ''; // future: WhatsApp / Telegram bridge
const PUB = __dirname; // flat layout: only these files are public
const STATIC = new Set(['index.html', 'admin.html', 'checkin.html', 'qr.html', 'common.css', 'common.js']);
const QR_SECRET = process.env.QR_SECRET || crypto.randomBytes(24).toString('hex');
const QR_WIN = 30000; // QR changes every 30 seconds
const qrTok = (w) => crypto.createHmac('sha256', QR_SECRET).update(String(w)).digest('hex').slice(0, 20);
const qrValid = (t) => { const w = Math.floor(Date.now() / QR_WIN); t = String(t || ''); return t.length === 20 && (t === qrTok(w) || t === qrTok(w - 1)); };

// ---------- tiny JSON store ----------
let db = { salespeople: [], attendance: [], leads: [], notifications: [], requests: [] };
db.requests = db.requests || [];
if (!process.env.DATABASE_URL && fs.existsSync(DATA)) db = JSON.parse(fs.readFileSync(DATA, 'utf8'));
let saveT = null, pool = null;
function save() { clearTimeout(saveT); saveT = setTimeout(async () => {
  const j = JSON.stringify(db);
  if (pool) { try { await pool.query("INSERT INTO kv(k,v) VALUES('db',$1) ON CONFLICT (k) DO UPDATE SET v=$1", [j]); } catch (e) { console.error('db save', e.message); } }
  else fs.writeFileSync(DATA, j);
}, 150); }
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const uid = () => crypto.randomBytes(6).toString('hex');
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() { let c; do { c = Array.from(crypto.randomBytes(6), b => ALPHA[b % ALPHA.length]).join(''); } while (db.salespeople.some(s => s.code === c)); return c; }
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD

// ---------- demo seed ----------
async function init() {
  if (process.env.DATABASE_URL) {
    try {
      const { Pool } = require('pg'); const u = process.env.DATABASE_URL;
      pool = new Pool({ connectionString: u, ssl: /\.[a-z]+/i.test(new URL(u).hostname) ? { rejectUnauthorized: false } : false });
      await pool.query('CREATE TABLE IF NOT EXISTS kv(k text primary key, v text)');
      const r = await pool.query("SELECT v FROM kv WHERE k='db'"); if (r.rows[0]) db = JSON.parse(r.rows[0].v); db.requests = db.requests || [];
      console.log('Using Postgres for storage');
    } catch (e) { console.error('Postgres failed, using file:', e.message); pool = null; }
  }

  if (!db.v3clean) { db = { salespeople: [], attendance: [], leads: [], notifications: [], requests: [], devices: db.devices || [], v3clean: true }; save(); }
  if (!db.salespeople.length && process.env.SEED_DEMO === 'force') {
  const names = [['Omar Hassan','عمر حسن','Team A'],['Sara Adel','سارة عادل','Team A'],['Karim Nabil','كريم نبيل','Team B'],['Mona Samir','منى سمير','Team B'],['Youssef Ali','يوسف علي','Team C'],['Nour Tarek','نور طارق','Team C']];
  names.forEach(([en, ar, team], i) => db.salespeople.push({ id: uid(), name: en, nameAr: ar, phone: '+2010000000' + (10 + i), team, code: newCode(), active: true, target: 2500000 + i * 1000000, created: Date.now() }));
  const now = Date.now();
  for (let d = 12; d >= 0; d--) {
    const base = new Date(now - d * 864e5); if (base.getDay() === 5) continue;
    db.salespeople.forEach((s, i) => {
      if (Math.random() < 0.12) return;
      const inT = new Date(base); inT.setHours(8 + (Math.random() < 0.3 ? 1 : 0), Math.floor(Math.random() * 40), 0, 0);
      const outT = new Date(base); outT.setHours(16 + Math.floor(Math.random() * 2), Math.floor(Math.random() * 59), 0, 0);
      db.attendance.push({ id: uid(), salesId: s.id, day: dayKey(inT), in: inT.getTime(), out: d === 0 && i % 2 ? null : outT.getTime(), lat: null, lon: null });
    });
  }
  const clients = ['Ahmed M.', 'Hala S.', 'Tamer R.', 'Dina F.', 'Mostafa K.', 'Reem A.', 'Sherif Z.'];
  const projects = ['Porto Cruise', 'La Vista City', 'Sia Lagoon', 'New Alamein Tower'];
  const st = ['new', 'contacted', 'visit', 'negotiation', 'won', 'lost'];
  for (let i = 0; i < 26; i++) db.leads.push({ id: uid(), salesId: db.salespeople[i % 6].id, client: clients[i % 7] + ' ' + (i + 1), project: projects[i % 4], status: ['new', 'won', 'contacted', 'won', 'visit', 'negotiation', 'won', 'lost'][(i * 3 + (i >> 2)) % 8], value: 800000 + ((i * 137) % 40) * 50000, created: now - i * 36e5 * 1.2 });
  db.requests.push({ id: uid(), salesId: db.salespeople[1].id, kind: 'advance', amount: 3000, text: 'Family expense, will deduct from next commission', status: 'pending', created: now - 36e5 * 5 }, { id: uid(), salesId: db.salespeople[3].id, kind: 'advance', amount: 2000, text: 'Rent', status: 'approved', created: now - 864e5 * 2 }, { id: uid(), salesId: db.salespeople[2].id, kind: 'complaint', amount: 0, text: 'Leads from the website are not being distributed fairly between the teams.', status: 'pending', created: now - 36e5 * 20 });
  save();
}
}

// ---------- notifications ----------
const sseClients = new Set();
async function notify(n) {
  db.notifications.unshift(n); db.notifications = db.notifications.slice(0, 300); save();
  for (const r of sseClients) r.write(`data: ${JSON.stringify(n)}\n\n`);
  const what = { in: 'checked IN', out: 'checked OUT', advance: 'requested an ADVANCE', register: 'CREATED an account', complaint: 'sent a COMPLAINT' }[n.type];
  const text = `Booming: ${n.name} ${what} at ${new Date(n.ts).toLocaleTimeString('en-GB', { timeZone: TZ })}`;
  if (NOTIFY_WEBHOOK) fetch(NOTIFY_WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, ...n }) }).catch(() => {});
  if (NOTIFY_EMAIL && nodemailer && process.env.SMTP_HOST) {
    nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
      .sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: NOTIFY_EMAIL, subject: text, text }).catch(e => console.error('mail', e.message));
  }
}

// ---------- helpers ----------
const sessions = new Set();
const rate = new Map();
function limited(ip, max = 20) { const k = ip + Math.floor(Date.now() / 60000); const c = (rate.get(k) || 0) + 1; rate.set(k, c); if (rate.size > 5000) rate.clear(); return c > max; }
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((ok) => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e5) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { ok({}); } }); });
const isDevice = (req) => { const m = /bm_dev=([a-f0-9]+)/.exec(req.headers.cookie || ''); return !!(m && (db.devices || []).some(d => d.tok === m[1])); };
const isAdmin = (req) => { const m = /bm_admin=([a-f0-9]+)/.exec(req.headers.cookie || ''); return m && sessions.has(m[1]); };
const pub = (s) => ({ selfReg: !!s.selfReg, target: s.target || 0, id: s.id, name: s.name, nameAr: s.nameAr, phone: s.phone, team: s.team, code: s.code, active: s.active });
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function baseUrl(req) { return PUBLIC_URL || `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`; }

// Work starts 11:00, grace until 12:00, after 12:00 half-day deduction, after 13:00 full-day deduction. Workday = 9 hours.
const START_MIN = 11 * 60, GRACE_MIN = 60, HALF_AFTER = START_MIN + GRACE_MIN, FULL_AFTER = START_MIN + 120, WORK_HOURS = 9;
function lateStatus(ts) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ts));
  const m = +p.find(x => x.type === 'hour').value % 24 * 60 + +p.find(x => x.type === 'minute').value;
  if (m <= START_MIN) return 'ontime'; if (m <= HALF_AFTER) return 'grace'; if (m <= FULL_AFTER) return 'half'; return 'full';
}
function cairoMin(ts) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ts));
  return +p.find(x => x.type === 'hour').value % 24 * 60 + +p.find(x => x.type === 'minute').value;
}
const lateMinutes = (ts) => Math.max(0, cairoMin(ts) - START_MIN);
const workedMin = (r) => r.out ? Math.round((r.out - r.in) / 60000) : 0;
function monthReport(month) {
  const rows = db.salespeople.filter(s => s.active).map(s => {
    const recs = db.attendance.filter(a => a.salesId === s.id && a.day.startsWith(month));
    const days = new Set(recs.map(r => r.day)).size;
    const ms = recs.reduce((t, r) => t + ((r.out || r.in) - r.in), 0);
    const st = recs.map(r => lateStatus(r.in));
    const lateMin = recs.reduce((t, r) => t + lateMinutes(r.in), 0);
    const done = recs.filter(r => r.out), overMin = done.reduce((t, r) => t + Math.max(0, workedMin(r) - WORK_HOURS * 60), 0), shortMin = done.reduce((t, r) => t + Math.max(0, WORK_HOURS * 60 - workedMin(r)), 0);
    const late = st.filter(x => x !== 'ontime').length, half = st.filter(x => x === 'half').length, full = st.filter(x => x === 'full').length;
    const leads = db.leads.filter(l => l.salesId === s.id && new Date(l.created).toISOString().startsWith(month));
    const won = leads.filter(l => l.status === 'won');
    const revenue = won.reduce((t, l) => t + l.value, 0), target = s.target || 0;
    return { id: s.id, name: s.name, nameAr: s.nameAr, team: s.team, target, pct: target ? Math.round(revenue / target * 100) : 0, met: target > 0 && revenue >= target, lateMin, overMin, shortMin, days, hours: +(ms / 36e5).toFixed(1), expected: days * WORK_HOURS, late, half, full, deduct: half * 0.5 + full, leads: leads.length, won: won.length, revenue };
  });
  return rows;
}

// ---------- routes ----------
async function api(req, res, url) {
  const p = url.pathname, m = req.method, ip = req.socket.remoteAddress;
  if (p === '/api/register' && m === 'POST') {
    if (limited(ip, 6)) return json(res, 429, { error: 'too_many' });
    const b = await body(req); const name = String(b.name || '').trim().slice(0, 60), phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 20), pw = String(b.password || '');
    if (name.length < 2 || phone.length < 8) return json(res, 400, { error: 'need' });
    if (pw.length < 6) return json(res, 400, { error: 'short_pw' });
    if (db.salespeople.some(x => x.phone === phone && x.passHash)) return json(res, 409, { error: 'exists' });
    const salt = crypto.randomBytes(8).toString('hex');
    const s = { id: uid(), name, nameAr: /[\u0600-\u06FF]/.test(name) ? name : '', phone, team: '', target: 0, code: newCode(), active: true, created: Date.now(), selfReg: true, salt, passHash: hashPw(pw, salt) };
    db.salespeople.push(s); save();
    notify({ id: uid(), salesId: s.id, name: s.name, nameAr: s.nameAr, type: 'register', ts: Date.now() });
    return json(res, 200, { ok: true, code: s.code });
  }
  if (p === '/api/login' && m === 'POST') {
    if (limited(ip, 10)) return json(res, 429, { error: 'too_many' });
    const b = await body(req); const phone = String(b.phone || '').replace(/[^\d+]/g, '');
    const s = db.salespeople.find(x => x.phone === phone && x.passHash && x.active);
    if (!s || hashPw(String(b.password || ''), s.salt) !== s.passHash) return json(res, 401, { error: 'bad_login' });
    return json(res, 200, { ok: true, code: s.code });
  }
  if (p === '/api/checkin' && m === 'POST') {
    if (limited(ip, 15)) return json(res, 429, { error: 'too_many' });
    const b = await body(req); const code = String(b.code || '').trim().toUpperCase();
    const s = db.salespeople.find(x => x.code === code && x.active);
    if (!s) return json(res, 404, { error: 'bad_code' });
    if (!qrValid(b.t)) return json(res, 403, { error: 'bad_qr' });
    const now = Date.now(), day = dayKey(new Date(now));
    const lat = typeof b.lat === 'number' ? b.lat : null, lon = typeof b.lon === 'number' ? b.lon : null;
    let open = db.attendance.find(a => a.salesId === s.id && a.day === day && !a.out);
    let type, rec;
    if (open) { if (now - open.in < 60000) return json(res, 429, { error: 'too_soon' }); open.out = now; type = 'out'; rec = open; }
    else { rec = { id: uid(), salesId: s.id, day, in: now, out: null, lat, lon }; db.attendance.push(rec); type = 'in'; }
    save();
    notify({ id: uid(), salesId: s.id, name: s.name, nameAr: s.nameAr, type, ts: now, lat, lon });
    return json(res, 200, { ok: true, type, name: s.name, nameAr: s.nameAr, ts: now, late: type === 'in' ? lateStatus(now) : null, lateMin: type === 'in' ? lateMinutes(now) : 0, inTs: rec.in, workedMin: type === 'out' ? workedMin(rec) : 0, overMin: type === 'out' ? Math.max(0, workedMin(rec) - WORK_HOURS * 60) : 0, shortMin: type === 'out' ? Math.max(0, WORK_HOURS * 60 - workedMin(rec)) : 0 });
  }
  if (p === '/api/qr' && m === 'GET') {
    if (limited(ip, 30)) return json(res, 429, { error: 'too_many' });
    const s = db.salespeople.find(x => x.code === String(url.searchParams.get('code') || '').trim().toUpperCase() && x.active);
    if (!s) return json(res, 404, { error: 'bad_code' });
    const svg = await QRCode.toString(`${baseUrl(req)}/checkin.html?c=${s.code}`, { type: 'svg', margin: 1, color: { dark: '#14102b', light: '#ffffff' } });
    res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }); return res.end(svg);
  }
  if (p === '/api/my' && m === 'POST') {
    if (limited(ip, 30)) return json(res, 429, { error: 'too_many' });
    const b = await body(req); const s = db.salespeople.find(x => x.code === String(b.code || '').trim().toUpperCase() && x.active);
    if (!s) return json(res, 404, { error: 'bad_code' });
    const month = dayKey(new Date()).slice(0, 7), r = monthReport(month).find(x => x.id === s.id);
    const rec = db.attendance.find(a => a.salesId === s.id && a.day === dayKey(new Date()));
    return json(res, 200, { name: s.name, nameAr: s.nameAr, status: rec ? (rec.out ? 'out' : 'in') : 'absent', since: rec ? (rec.out || rec.in) : null, today: rec ? { in: rec.in, out: rec.out, lateMin: lateMinutes(rec.in), late: lateStatus(rec.in), workedMin: workedMin(rec), overMin: Math.max(0, workedMin(rec) - WORK_HOURS * 60), shortMin: rec.out ? Math.max(0, WORK_HOURS * 60 - workedMin(rec)) : 0 } : null, report: r, requests: db.requests.filter(q => q.salesId === s.id).sort((a, c) => c.created - a.created).slice(0, 20).map(q => ({ id: q.id, kind: q.kind, amount: q.amount, text: q.text, status: q.status, created: q.created })) });
  }
  if (p === '/api/request' && m === 'POST') {
    if (limited(ip, 10)) return json(res, 429, { error: 'too_many' });
    const b = await body(req); const s = db.salespeople.find(x => x.code === String(b.code || '').trim().toUpperCase() && x.active);
    if (!s) return json(res, 404, { error: 'bad_code' });
    if (!['advance', 'complaint'].includes(b.kind) || !String(b.text || '').trim()) return json(res, 400, { error: 'bad' });
    if (b.kind === 'advance' && !(+b.amount > 0)) return json(res, 400, { error: 'amount' });
    const q = { id: uid(), salesId: s.id, kind: b.kind, amount: b.kind === 'advance' ? +b.amount : 0, text: String(b.text).slice(0, 1000), status: 'pending', created: Date.now() };
    db.requests.push(q); save();
    notify({ id: uid(), salesId: s.id, name: s.name, nameAr: s.nameAr, type: b.kind, ts: q.created });
    return json(res, 200, { ok: true });
  }
  if (p === '/api/screen/status') return json(res, 200, { ok: isDevice(req) || !!isAdmin(req) });
  if (p === '/api/screen/qr') {
    if (!(isDevice(req) || isAdmin(req))) return json(res, 403, { error: 'not_company_device' });
    const w = Math.floor(Date.now() / QR_WIN);
    const svg = await QRCode.toString(`${baseUrl(req)}/checkin.html?t=${qrTok(w)}`, { type: 'svg', margin: 1, color: { dark: '#14102b', light: '#ffffff' } });
    return json(res, 200, { svg, expiresIn: (w + 1) * QR_WIN - Date.now(), win: QR_WIN });
  }
  if (p === '/api/admin/login' && m === 'POST') {
    if (limited(ip, 8)) return json(res, 429, { error: 'too_many' });
    const b = await body(req);
    if (b.password && crypto.timingSafeEqual(crypto.createHash('sha256').update(String(b.password)).digest(), crypto.createHash('sha256').update(ADMIN_PASSWORD).digest())) {
      const t = crypto.randomBytes(24).toString('hex'); sessions.add(t);
      res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `bm_admin=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000` });
      return res.end('{"ok":true}');
    }
    return json(res, 401, { error: 'bad_password' });
  }
  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) return json(res, 401, { error: 'auth' });
    if (p === '/api/admin/logout') { sessions.clear(); return json(res, 200, { ok: true }); }
    if (p === '/api/admin/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(': ok\n\n'); sseClients.add(res);
      const ka = setInterval(() => res.write(': ka\n\n'), 25000);
      req.on('close', () => { sseClients.delete(res); clearInterval(ka); }); return;
    }
    if (p === '/api/admin/state') {
      const today = dayKey(new Date());
      const log = db.attendance.filter(a => a.day === today).sort((a, b) => b.in - a.in);
      const people = db.salespeople.map(s => { const r = log.find(a => a.salesId === s.id); return { ...pub(s), status: r ? (r.out ? 'out' : 'in') : 'absent', since: r ? (r.out || r.in) : null }; });
      return json(res, 200, { people, today: log.map(a => ({ ...a, name: (db.salespeople.find(s => s.id === a.salesId) || {}).name, nameAr: (db.salespeople.find(s => s.id === a.salesId) || {}).nameAr })), notifications: db.notifications.slice(0, 30), leads: db.leads.length, won: db.leads.filter(l => l.status === 'won').length, pending: db.requests.filter(q => q.status === 'pending').length, config: { email: !!(NOTIFY_EMAIL && process.env.SMTP_HOST), webhook: !!NOTIFY_WEBHOOK } });
    }
    if (p === '/api/admin/devices' && m === 'GET') return json(res, 200, { rows: (db.devices || []).map(d => ({ id: d.id, name: d.name, created: d.created })), here: isDevice(req) });
    if (p === '/api/admin/devices' && m === 'POST') {
      const b = await body(req); db.devices = db.devices || [];
      const d = { id: uid(), tok: crypto.randomBytes(24).toString('hex'), name: String(b.name || 'Company screen').slice(0, 40), created: Date.now() };
      db.devices.push(d); save();
      res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `bm_dev=${d.tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` });
      return res.end(JSON.stringify({ ok: true, id: d.id }));
    }
    const dm = /^\/api\/admin\/devices\/(\w+)$/.exec(p);
    if (dm && m === 'DELETE') { db.devices = (db.devices || []).filter(d => d.id !== dm[1]); save(); return json(res, 200, { ok: true }); }
    if (p === '/api/admin/qrscreen') {
      const w = Math.floor(Date.now() / QR_WIN);
      const svg = await QRCode.toString(`${baseUrl(req)}/checkin.html?t=${qrTok(w)}`, { type: 'svg', margin: 1, color: { dark: '#14102b', light: '#ffffff' } });
      return json(res, 200, { tok: qrTok(w), svg, expiresIn: (w + 1) * QR_WIN - Date.now(), win: QR_WIN });
    }
    if (p === '/api/admin/report') { const month = url.searchParams.get('month') || dayKey(new Date()).slice(0, 7); return json(res, 200, { month, rows: monthReport(month) }); }
    if (p === '/api/admin/attendance') {
      const month = url.searchParams.get('month') || dayKey(new Date()).slice(0, 7);
      const sid = url.searchParams.get('salesId');
      const rows = db.attendance.filter(a => a.day.startsWith(month) && (!sid || a.salesId === sid)).sort((a, b) => b.in - a.in).map(a => ({ ...a, name: (db.salespeople.find(s => s.id === a.salesId) || {}).name, nameAr: (db.salespeople.find(s => s.id === a.salesId) || {}).nameAr }));
      return json(res, 200, { rows });
    }
    if (p === '/api/admin/salespeople' && m === 'POST') {
      const b = await body(req); if (!b.name) return json(res, 400, { error: 'name' });
      const s = { id: uid(), name: String(b.name).slice(0, 60), nameAr: String(b.nameAr || '').slice(0, 60), phone: String(b.phone || '').slice(0, 30), team: String(b.team || '').slice(0, 30), target: Math.max(0, +b.target || 0), code: newCode(), active: true, created: Date.now() };
      db.salespeople.push(s); save(); return json(res, 200, pub(s));
    }
    let mm = /^\/api\/admin\/salespeople\/(\w+)(\/regen)?$/.exec(p);
    if (mm) {
      const s = db.salespeople.find(x => x.id === mm[1]); if (!s) return json(res, 404, { error: 'nf' });
      if (mm[2] && m === 'POST') { s.code = newCode(); save(); return json(res, 200, pub(s)); }
      if (m === 'DELETE') { s.active = false; save(); return json(res, 200, { ok: true }); }
      if (m === 'PATCH') { const b = await body(req); if (b.target !== undefined) s.target = Math.max(0, +b.target || 0);
      for (const k of ['name', 'nameAr', 'phone', 'team']) if (b[k] !== undefined) s[k] = String(b[k]).slice(0, 60); if (b.active !== undefined) s.active = !!b.active; save(); return json(res, 200, pub(s)); }
    }
    mm = /^\/api\/admin\/qr\/(\w+)$/.exec(p);
    if (mm) {
      const s = db.salespeople.find(x => x.id === mm[1]); if (!s) return json(res, 404, { error: 'nf' });
      const svg = await QRCode.toString(`${baseUrl(req)}/checkin.html?c=${s.code}`, { type: 'svg', margin: 1, color: { dark: '#14102b', light: '#ffffff' } });
      res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(svg);
    }
    if (p === '/api/admin/leads' && m === 'GET') return json(res, 200, { rows: db.leads.slice().sort((a, b) => b.created - a.created).map(l => ({ ...l, name: (db.salespeople.find(s => s.id === l.salesId) || {}).name, nameAr: (db.salespeople.find(s => s.id === l.salesId) || {}).nameAr })) });
    if (p === '/api/admin/leads' && m === 'POST') {
      const b = await body(req); if (!b.client || !db.salespeople.some(s => s.id === b.salesId)) return json(res, 400, { error: 'bad' });
      const l = { id: uid(), salesId: b.salesId, client: String(b.client).slice(0, 80), project: String(b.project || '').slice(0, 80), status: ['new', 'contacted', 'visit', 'negotiation', 'won', 'lost'].includes(b.status) ? b.status : 'new', value: Math.max(0, +b.value || 0), created: Date.now() };
      db.leads.push(l); save(); return json(res, 200, l);
    }
    mm = /^\/api\/admin\/leads\/(\w+)$/.exec(p);
    if (mm) {
      const l = db.leads.find(x => x.id === mm[1]); if (!l) return json(res, 404, { error: 'nf' });
      if (m === 'PATCH') { const b = await body(req); if (['new', 'contacted', 'visit', 'negotiation', 'won', 'lost'].includes(b.status)) l.status = b.status; save(); return json(res, 200, l); }
      if (m === 'DELETE') { db.leads = db.leads.filter(x => x !== l); save(); return json(res, 200, { ok: true }); }
    }
    if (p === '/api/admin/requests' && m === 'GET') return json(res, 200, { rows: db.requests.slice().sort((a, b) => b.created - a.created).map(q => ({ ...q, name: (db.salespeople.find(s => s.id === q.salesId) || {}).name, nameAr: (db.salespeople.find(s => s.id === q.salesId) || {}).nameAr })) });
    mm = /^\/api\/admin\/requests\/(\w+)$/.exec(p);
    if (mm && m === 'PATCH') { const q = db.requests.find(x => x.id === mm[1]); if (!q) return json(res, 404, { error: 'nf' }); const b = await body(req); if (['pending', 'approved', 'rejected', 'resolved'].includes(b.status)) q.status = b.status; save(); return json(res, 200, q); }
    if (p === '/api/admin/report.csv') {
      const month = url.searchParams.get('month') || dayKey(new Date()).slice(0, 7);
      const csv = '\ufeffname,team,target,target_pct,target_met,days_present,hours,expected_hours,late_days,late_minutes,overtime_minutes,short_minutes,half_day_deductions,full_day_deductions,deduction_days,leads,won,revenue\n' + monthReport(month).map(r => [r.name, r.team, r.target, r.pct, r.met ? 'yes' : 'no', r.days, r.hours, r.expected, r.late, r.lateMin, r.overMin, r.shortMin, r.half, r.full, r.deduct, r.leads, r.won, r.revenue].join(',')).join('\n');
      res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename=booming-${month}.csv` }); return res.end(csv);
    }
  }
  json(res, 404, { error: 'nf' });
}

db.devices = db.devices || [];
init().then(() => { db.devices = db.devices || [];
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let f = url.pathname === '/' ? '/index.html' : url.pathname;
    if (f === '/admin') f = '/admin.html'; if (f === '/checkin') f = '/checkin.html'; if (f === '/signup') f = '/checkin.html'; if (f === '/screen') f = '/qr.html';
    const fp = path.join(PUB, path.normalize(f).replace(/^(\.\.[\/\\])+/, ''));
    if (!STATIC.has(path.basename(fp)) || path.dirname(fp) !== PUB || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(fp)] || 'application/octet-stream', 'x-content-type-options': 'nosniff' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { console.error(e); res.writeHead(500); res.end('error'); }
}).listen(PORT, () =>  console.log(`Booming running on http://localhost:${PORT}  (admin password: ${ADMIN_PASSWORD === 'booming123' ? 'booming123 - CHANGE IT' : 'set'})`));
});
