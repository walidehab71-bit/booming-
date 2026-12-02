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
