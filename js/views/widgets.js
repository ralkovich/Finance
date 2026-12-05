// Віджети головної: набір і порядок — свої в кожного профілю (синхронізуються через лист «Налаштування»).
import { h, icon, money, todayStr, MONTHS } from '../util.js';
import { state, setPref, emit, txAll, uahOf, accounts, isFlow, balances, cat, kidsOf, profileOf } from '../store.js';
import { spendIndex, vsAverage, pickTotal, capitalByMonth } from '../insights.js';
import { colorOf, REST_COLOR } from '../theme.js';
import { txItem, navbar, plural } from './common.js';
import { openEntry } from './entry.js';
import { openRecords } from './records.js';
import { openSpend, ring } from './spend.js';

export const isImportAgg = x => x.source === 'import' && /^(Перенесено з таблиці|Залишок на момент переносу)/.test(x.note || '');
// «Сьогодні» — лише витрати й доходи; обміни, перекази й коригування — на вкладці «Гроші».
const todayTx = () => { const d = todayStr(); return txAll().filter(t => t.date === d && (t.type === 'expense' || t.type === 'income') && !isImportAgg(t)); };
const pct = v => Math.round(v * 100) + '%';
const daysIn = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };

// size: s — плитка в пів ширини (сусідні плитки стають сіткою 2×N), l — картка на всю ширину.
// live: лише для поточного місяця. Аналітика (підказки, рейтинги) живе на своїй вкладці, тут — лише швидкий погляд.
export const WIDGETS = [
  { id: 'todayList', name: 'Сьогодні', sub: 'витрати й доходи за сьогодні; натисніть — усі витрати по місяцях', size: 'l', live: true, render: wTodayList },
  { id: 'structure', name: 'Структура витрат', sub: 'кільце й топ груп; натисніть — по місяцях і категоріях', size: 'l', render: wStructure },
  { id: 'today', name: 'Сьогодні коротко', sub: 'сума трат і кількість записів', size: 's', live: true, render: wToday },
  { id: 'week', name: 'Цей тиждень', sub: 'з понеділка, % від звичного тижня', size: 's', live: true, render: wWeek },
  { id: 'capital', name: 'Капітал', sub: 'усе, крім карток, у $ і зміна за місяць', size: 's', render: wCapital },
  { id: 'onhand', name: 'Під рукою', sub: 'тумбочка й готівка', size: 's', render: wOnHand },
];
export const DEFAULT_WIDGETS = ['todayList'];
const byId = id => WIDGETS.find(w => w.id === id);
export const activeWidgets = () => (Array.isArray(state.prefs.widgets) ? state.prefs.widgets : DEFAULT_WIDGETS).filter(byId);

/** Віджети під сумою місяця. Сусідні плитки збираються в сітку. */
export function renderWidgets(month, current) {
  const ctx = { month, current, live: month === current, idx: spendIndex() };
  const out = [];
  let grid = null;
  activeWidgets().forEach(id => {
    const w = byId(id);
    if (w.live && !ctx.live) return;
    const node = w.render(ctx);
    if (!node) return;
    if (w.size === 's') {
      if (!grid) { grid = h('section', { class: 'wgrid' }); out.push(grid); }
      grid.append(node);
    } else { grid = null; out.push(node); }
  });
  out.forEach(n => { if (n.classList.contains('wgrid') && n.children.length % 2) n.lastChild.classList.add('wide'); });
  return out;
}

// ───── плитки ─────
function tile(id, label, value, sub, onClick, subCls = '') {
  return h('button', { class: 'wtile', 'data-w': id, onclick: onClick },
    h('span', { class: 'wl' }, label), h('span', { class: 'wv' }, value), sub ? h('span', { class: 'ws ' + subCls }, sub) : null);
}

function wToday() {
  const today = todayStr();
  const list = todayTx();
  const spent = list.filter(t => t.type === 'expense').reduce((a, t) => a + uahOf(t), 0);
  return tile('today', 'Сьогодні', money(spent ? -spent : 0, 'UAH', { decimals: 0 }),
    list.length ? list.length + ' ' + plural(list.length, 'запис', 'записи', 'записів') : 'ще нічого',
    () => (list.length ? openRecords({ period: today.slice(0, 7) }, '#/') : openEntry()));
}

function wWeek(ctx) {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const from = todayStr(monday);
  const today = todayStr();
  const spent = txAll().filter(t => t.type === 'expense' && t.date >= from && t.date <= today && !isImportAgg(t)).reduce((a, t) => a + uahOf(t), 0);
  const avg = vsAverage(ctx.idx, ctx.current, pickTotal).avg;
  const usual = avg * 7 / 30.44;
  const r = usual > 0 ? spent / usual : null;
  return tile('week', 'Цей тиждень', money(spent ? -spent : 0, 'UAH', { decimals: 0 }),
    r != null ? pct(r) + ' звичного тижня' : 'з понеділка', () => openRecords({ period: ctx.current }, '#/'), r != null && r > 1 ? 'neg' : '');
}

function wCapital() {
  const s = capitalByMonth();
  if (!s.length) return null;
  const last = s[s.length - 1], prev = s.length > 1 ? s[s.length - 2] : null;
  const ch = prev && Math.abs(prev.usd) > 1 ? (last.usd - prev.usd) / Math.abs(prev.usd) : null;
  const sub = ch == null ? 'без карток' : (ch >= 0 ? '+' : '−') + (Math.abs(ch) * 100).toFixed(1).replace('.', ',') + '% за місяць';
  return tile('capital', 'Капітал', money(last.usd, 'USD', { decimals: 0 }), sub, () => { location.hash = '#/money'; }, ch == null ? '' : ch >= 0 ? 'pos' : 'neg');
}

function wOnHand() {
  const bal = balances();
  const main = accounts().filter(a => !a.hidden && !isFlow(a) && (a.group || 'main') === 'main');
  if (!main.length) return null;
  const uah = main.filter(a => a.currency !== 'USD').reduce((s, a) => s + (bal[a.id] || 0), 0);
  const usd = main.filter(a => a.currency === 'USD').reduce((s, a) => s + (bal[a.id] || 0), 0);
  const names = main.filter(a => a.currency !== 'USD').map(a => a.name.toLowerCase()).join(', ');
  const sub = h('span', null, usd ? ['+ ', money(usd, 'USD', { decimals: 0 })] : names);
  return tile('onhand', 'Під рукою', money(uah, 'UAH', { decimals: 0 }), sub, () => { location.hash = '#/money'; });
}

// ───── картки ─────

// Тап по заголовку (або порожньому віджету) — «Витрати за категоріями» по місяцях, як у Saldo; тап по запису — редагування.
function wTodayList(ctx) {
  const list = todayTx().sort((a, b) => (b.ts || b._local || 0) - (a.ts || a._local || 0));
  const spent = list.filter(t => t.type === 'expense').reduce((a, t) => a + uahOf(t), 0);
  const got = list.filter(t => t.type === 'income').reduce((a, t) => a + uahOf(t), 0);
  const open = () => openSpend(ctx.current);
  const sums = h('span', { class: 'muted num', style: 'font-size:13px' },
    spent ? money(spent, 'UAH', { sign: '−', decimals: 0 }) : null, spent && got ? '  ' : null,
    got ? h('span', { class: 'pos' }, money(got, 'UAH', { sign: '+', decimals: 0 })) : null);
  return h('section', { class: 'card wcard listw', 'data-w': 'todayList' },
    h('button', { class: 'card-head tap', onclick: open, 'aria-label': 'Сьогодні. Відкрити витрати за категоріями по місяцях' },
      h('span', { class: 'ch-t' }, 'Сьогодні'), h('span', { class: 'ch-r' }, sums, icon('chev'))),
    list.length
      ? list.map(x => txItem(x, () => openEntry({ id: x.id })))
      : h('button', { class: 'emptyday', onclick: open }, 'Сьогодні витрат і доходів ще немає. Натисніть «+», щоб додати.'));
}

// «Структура витрат» — компактно, як у Saldo: мале кільце + топ груп; тап — окремий екран по місяцях і категоріях.
function wStructure(ctx) {
  const e = ctx.idx[ctx.month];
  const rows = e ? Object.entries(e.top).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]) : [];
  const title = 'Структура витрат, ' + MONTHS[Number(ctx.month.slice(5)) - 1].toLowerCase();
  const head = h('span', { class: 'card-head' }, h('span', { class: 'ch-t' }, title), icon('chev'));
  const open = () => openSpend(ctx.month);
  const btn = body => h('button', { class: 'card wcard swidget', 'data-w': 'structure', onclick: open, 'aria-label': title + '. Відкрити по місяцях і категоріях' }, head, body);
  if (!rows.length) return btn(h('span', { class: 'emptyday' }, 'За цей місяць витрат немає.'));
  const total = rows.reduce((s, r) => s + r[1], 0);
  const color = id => (id === '_none' ? REST_COLOR() : colorOf(cat(id)));
  const segs = rows.map(([id, v]) => ({ id, v, color: color(id) }));
  const shown = rows.length > 5 ? rows.slice(0, 4) : rows;
  const rest = rows.slice(shown.length);
  const kidsWith = id => (cat(id) ? kidsOf(id).filter(k => (e.cat[k.id] || 0) > 0.5).length : 0);
  const line = (clr, name, n, v) => h('span', { class: 'cl-row' },
    h('i', { style: 'background:' + clr, 'aria-hidden': 'true' }),
    h('span', { class: 'nm' }, name, n ? h('span', { class: 'faint' }, ' (' + n + ')') : null),
    h('span', { class: 'am' }, money(v, 'UAH', { decimals: 0 })));
  return btn(h('span', { class: 'cmini' },
    ring(segs, total, 120, [h('div', { class: 'v' }, money(total, 'UAH', { decimals: 0, dim: true })), h('div', { class: 'l' }, 'витрачено')], { width: 13 }),
    h('span', { class: 'clegend' },
      shown.map(([id, v]) => line(color(id), id === '_none' ? 'Без категорії' : cat(id).name, kidsWith(id), v)),
      rest.length ? line(REST_COLOR(), 'ще ' + rest.length + ' ' + plural(rest.length, 'група', 'групи', 'груп'), 0, rest.reduce((s, r) => s + r[1], 0)) : null)));
}

// ───── налаштування: #/settings/home ─────
export function renderHomeSettings() {
  const on = activeWidgets();
  const off = WIDGETS.filter(w => !on.includes(w.id));
  const set = list => { setPref('widgets', list); emit(); };
  const move = (from, to) => { const l = on.slice(); l.splice(to, 0, l.splice(from, 1)[0]); set(l); };
  const sw = (w, val) => h('button', { class: 'switch', role: 'switch', 'aria-checked': val ? 'true' : 'false', 'aria-label': w.name,
    onclick: () => set(val ? on.filter(x => x !== w.id) : on.concat(w.id)) }, h('i'));
  const prof = profileOf(state.prefs.profile);
  const sec = (title, rows, cls) => h('section', null, h('h2', { class: 'sec-title' }, title), h('div', { class: 'group' + (cls ? ' ' + cls : '') }, rows));
  return h('main', { class: 'screen stack' },
    navbar('#/settings', 'Налаштування', 'Головна'),
    h('p', { class: 'hint', style: 'margin-top:0' }, prof
      ? 'Набір і порядок віджетів — для профілю «' + prof.name + '». В іншого профілю свої.'
      : 'Набір і порядок віджетів зберігається для профілю.'),
    sec('Завжди зверху', h('div', { class: 'wrow' },
      h('span', { class: 'wrow-t' }, h('span', null, 'Витрати за місяць'), h('small', null, 'сума, % від звичного, смуга до доходу')),
      h('span', { class: 'faint', 'aria-label': 'Не вимикається' }, '🔒'))),
    on.length ? sec('На головній', on.map((id, i) => {
      const w = byId(id);
      return h('div', { class: 'wrow' },
        h('button', { class: 'grip', 'aria-label': 'Перетягнути: ' + w.name + '. Стрілки вгору й вниз теж працюють',
          onpointerdown: e => dragRow(e, i, move),
          onkeydown: e => {
            const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
            if (!d || i + d < 0 || i + d >= on.length) return;
            e.preventDefault();
            move(i, i + d);
            requestAnimationFrame(() => { const g = document.querySelectorAll('.wsort .grip')[i + d]; if (g) g.focus(); });
          } }, icon('grip')),
        h('span', { class: 'wrow-t' }, h('span', null, w.name), h('small', null, w.sub + (w.size === 's' ? ' · плитка' : ''))),
        sw(w, true));
    }), 'wsort') : null,
    off.length ? sec('Можна додати', off.map(w => h('div', { class: 'wrow' },
      h('span', { class: 'wrow-t' }, h('span', null, w.name), h('small', null, w.sub + (w.size === 's' ? ' · плитка' : ''))), sw(w, false)))) : null,
    h('p', { class: 'hint' }, 'Порядок — потягніть за смужку ☰ ліворуч від назви. Плитки, що стоять поруч, складаються по дві в ряд. «Сьогодні» і «Цей тиждень» видно лише в поточному місяці. Підказки й рейтинги — на вкладці «Аналітика».'),
    h('button', { class: 'btn', onclick: () => set(DEFAULT_WIDGETS.slice()) }, 'Повернути як було'));
}

/** Перетягування рядка за ручку: рядок їде за пальцем, сусіди розступаються; відпустили — новий порядок. */
function dragRow(e, from, done) {
  if (e.button > 0) return;
  e.preventDefault();
  const handle = e.currentTarget;
  const rowEl = handle.closest('.wrow');
  const list = rowEl.parentElement;
  const rows = [...list.children];
  const rects = rows.map(r => r.getBoundingClientRect());
  const hgt = rects[from].height;
  const y0 = e.clientY;
  const minDy = rects[0].top - rects[from].top, maxDy = rects[rects.length - 1].bottom - rects[from].bottom;
  let to = from;
  try { handle.setPointerCapture(e.pointerId); } catch (_) { /* старі браузери */ }
  rowEl.classList.add('dragging');
  list.classList.add('sorting');
  const onMove = ev => {
    const dy = Math.max(minDy, Math.min(maxDy, ev.clientY - y0));
    rowEl.style.transform = 'translateY(' + dy + 'px)';
    const mid = rects[from].top + hgt / 2 + dy;
    to = rects.findIndex(r => mid < r.bottom);
    if (to < 0) to = rects.length - 1;
    rows.forEach((r, k) => {
      if (k === from) return;
      const shift = from < to && k > from && k <= to ? -hgt : from > to && k >= to && k < from ? hgt : 0;
      r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    });
  };
  const onUp = () => {
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', onUp);
    handle.removeEventListener('pointercancel', onUp);
    rowEl.classList.remove('dragging');
    list.classList.remove('sorting');
    rows.forEach(r => { r.style.transform = ''; });
    if (to !== from) done(from, to); else emit();
  };
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp);
  handle.addEventListener('pointercancel', onUp);
}
