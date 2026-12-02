{
 "name": "booming",
 "version": "1.0.0",
 "private": true,
 "scripts": {
  "start": "node server.js"
 },
 "dependencies": {
  "qrcode": "^1.5.4",
  "nodemailer": "^6.9.16",
  "pg": "^8.13.1"
 },
 "engines": {
  "node": ">=18"
 }
}
services:
  - type: web
    name: booming
    runtime: node
    plan: free
    buildCommand: npm install
    startCommand: npm start
    envVars:
      - key: ADMIN_PASSWORD
        sync: false
      - key: SEED_DEMO
        value: "true"
      - key: DATABASE_URL
        fromDatabase:
          name: booming-db
          property: connectionString
databases:
  - name: booming-db
    plan: free

// tiny i18n: pages define window.I18N = {en:{...}, ar:{...}}
const LANG_KEY = 'bm_lang';
let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || '').startsWith('ar') ? 'ar' : 'en');
function t(k) { return (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k; }
function applyLang() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i]').forEach(e => e.textContent = t(e.dataset.i));
  document.querySelectorAll('[data-ph]').forEach(e => e.placeholder = t(e.dataset.ph));
  document.querySelectorAll('.lang').forEach(b => b.textContent = lang === 'ar' ? 'English' : 'العربية');
  if (window.onLang) window.onLang();
}
function toggleLang() { lang = lang === 'ar' ? 'en' : 'ar'; localStorage.setItem(LANG_KEY, lang); applyLang(); }
function reveal() { const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('on'); io.unobserve(e.target); } }), { threshold: .15 }); document.querySelectorAll('.reveal').forEach(e => io.observe(e)); }
const nm = (o) => (lang === 'ar' && o.nameAr) ? o.nameAr : o.name;
const fmtT = (ts) => ts ? new Date(ts).toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }) : '--';
const fmtD = (ts) => new Date(ts).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' });
const money = (n) => new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US').format(n) + ' ' + (lang === 'ar' ? 'ج.م' : 'EGP');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
root{--bg:#0b0820;--bg2:#120e2e;--card:rgba(255,255,255,.06);--line:rgba(255,255,255,.12);--txt:#f3f1ff;--mut:#a9a4cf;--p:#7c5cff;--p2:#b06bff;--o:#ff7a3d;--o2:#ffb03d;--g:#22d3a0;--r:#ff5c7a;--rad:18px}
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{font-family:Inter,"Segoe UI",system-ui,-apple-system,Tahoma,"Noto Naskh Arabic",Arial,sans-serif;background:var(--bg);color:var(--txt);line-height:1.55;overflow-x:hidden}
[dir=rtl] body{font-family:"Segoe UI",Tahoma,"Noto Naskh Arabic",system-ui,Arial,sans-serif}
a{color:inherit;text-decoration:none}
.grad{background:linear-gradient(90deg,var(--o),var(--o2) 40%,var(--p2));-webkit-background-clip:text;background-clip:text;color:transparent}
.btn{display:inline-flex;align-items:center;gap:8px;padding:12px 22px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--txt);font:600 15px inherit;font-family:inherit;cursor:pointer;transition:.25s}
.btn:hover{transform:translateY(-2px);border-color:var(--p2)}
.btn.pri{background:linear-gradient(135deg,var(--o),#ff4d6d);border:0;box-shadow:0 10px 30px -8px rgba(255,100,60,.6)}
.btn.pri:hover{box-shadow:0 14px 36px -6px rgba(255,100,60,.8)}
.btn.sm{padding:7px 14px;font-size:13px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:22px;letter-spacing:.5px}
.logo i{width:34px;height:34px;border-radius:11px;background:linear-gradient(135deg,var(--o),var(--p));display:grid;place-items:center;font-style:normal;box-shadow:0 0 24px rgba(255,122,61,.5);animation:pulse 2.8s infinite}
@keyframes pulse{50%{box-shadow:0 0 38px rgba(255,122,61,.9);transform:scale(1.05)}}
.lang{background:var(--card);border:1px solid var(--line);color:var(--txt);border-radius:999px;padding:7px 14px;cursor:pointer;font:600 13px inherit;font-family:inherit}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--rad);backdrop-filter:blur(14px)}
.orbs{position:fixed;inset:0;z-index:-1;overflow:hidden;background:radial-gradient(ellipse at top,#1b1250,var(--bg) 60%)}
.orbs b{position:absolute;border-radius:50%;filter:blur(90px);opacity:.5;animation:float 16s ease-in-out infinite}
.orbs b:nth-child(1){width:480px;height:480px;background:var(--p);top:-120px;left:-100px}
.orbs b:nth-child(2){width:420px;height:420px;background:var(--o);bottom:-140px;right:-80px;animation-delay:-5s;opacity:.35}
.orbs b:nth-child(3){width:300px;height:300px;background:var(--p2);top:40%;left:55%;animation-delay:-9s;opacity:.3}
@keyframes float{50%{transform:translate(60px,-50px) scale(1.15)}}
.reveal{opacity:0;transform:translateY(28px);transition:opacity .8s ease,transform .8s ease}
.reveal.on{opacity:1;transform:none}
input,select{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:rgba(0,0,0,.25);color:var(--txt);font:15px inherit;font-family:inherit;outline:0}
input:focus,select:focus{border-color:var(--p2);box-shadow:0 0 0 3px rgba(124,92,255,.25)}
select option{background:#1a1440}
label{font-size:13px;color:var(--mut);display:block;margin:10px 0 5px}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.reveal{opacity:1;transform:none}}
