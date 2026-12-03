// Дрібні помічники: DOM, дати, гроші.

/** h('div', {class:'x', onclick}, 'текст', child) — тексти завжди як textContent. */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k === 'html') el.innerHTML = v; // лише для наших SVG-іконок
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const pad2 = n => String(n).padStart(2, '0');
export const round2 = v => Math.round(v * 100) / 100;

export function todayStr(d = new Date()) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
export const monthOf = date => String(date).slice(0, 7);
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
}

export const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
export const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const WEEKDAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];

export function monthTitle(month) {
  const [y, m] = month.split('-').map(Number);
  return MONTHS[m - 1] + (y !== new Date().getFullYear() ? ' ' + y : '');
}
export function dayLabel(date) {
  const today = todayStr();
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (date === today) return 'Сьогодні';
  if (date === todayStr(y)) return 'Вчора';
  const [yy, mm, dd] = date.split('-').map(Number);
  const wd = WEEKDAYS[new Date(yy, mm - 1, dd).getDay()];
  return dd + ' ' + MONTHS_GEN[mm - 1] + (yy !== new Date().getFullYear() ? ' ' + yy : '') + ', ' + wd;
}
export function shortDate(date) {
  const [yy, mm, dd] = date.split('-').map(Number);
  return dd + ' ' + MONTHS_GEN[mm - 1] + (yy !== new Date().getFullYear() ? ' ' + yy : '');
}

const NBSP = ' ';
/** 12345.5 → «12 345,50»; цілі — без копійок. */
export function fmtNum(v, { decimals } = {}) {
  const n = Number(v) || 0;
  const d = decimals != null ? decimals : (Math.abs(n % 1) > 0.001 ? 2 : 0);
  const [i, f] = Math.abs(n).toFixed(d).split('.');
  return (n < 0 ? '−' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP) + (f ? ',' + f : '');
}
export function fmtMoney(v, cur = 'UAH', opts) {
  const s = fmtNum(v, opts);
  if (cur === 'USD') return s.startsWith('−') ? '−$' + s.slice(1) : '$' + s;
  return s + NBSP + '₴';
}
export const curSign = cur => (cur === 'USD' ? '$' : '₴');

/** Безпечний калькулятор: + − × ÷ з пріоритетом, без eval. Повертає число або null. */
export function calc(expr) {
  const tokens = String(expr).replace(/,/g, '.').match(/\d*\.?\d+|\d+\.|[+\-×÷]/g);
  if (!tokens) return null;
  const out = [];
  let op = null;
  for (const t of tokens) {
    if (/[+\-×÷]/.test(t)) { op = t; continue; }
    const n = parseFloat(t);
    if (op === '×' && out.length) out[out.length - 1] *= n;
    else if (op === '÷' && out.length) out[out.length - 1] = n === 0 ? NaN : out[out.length - 1] / n;
    else out.push(op === '-' || op === '−' ? -n : n);
    op = null;
  }
  const v = out.reduce((a, b) => a + b, 0);
  return isFinite(v) ? round2(v) : null;
}

export const icons = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 9.5h18M16 14h2"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  left: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  down: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l7 7 7-7"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  backspace: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z"/><path d="M12 9l5 6M17 9l-5 6"/></svg>',
};
export const icon = name => h('span', { 'aria-hidden': 'true', style: 'display:contents', html: icons[name] });
