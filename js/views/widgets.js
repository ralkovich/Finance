// Віджети головної: набір і порядок — свої в кожного профілю (синхронізуються через лист «Налаштування»).
import { h, icon, money, todayStr } from '../util.js';
import { state, setPref, emit, txAll, uahOf, accounts, isFlow, balances, cat, kidsOf, sortCats, profileOf } from '../store.js';
import { spendIndex, vsAverage, pickTotal, capitalByMonth } from '../insights.js';
import { colorOf } from '../theme.js';
import { txItem, navbar, plural } from './common.js';
import { openEntry } from './entry.js';
import { openRecords } from './records.js';

export const isImportAgg = x => x.source === 'import' && /^(Перенесено з таблиці|Залишок на момент переносу)/.test(x.note || '');
const pct = v => Math.round(v * 100) + '%';
const daysIn = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };

// size: s — плитка в пів ширини (сусідні плитки стають сіткою 2×N), l — картка на всю ширину.
// live: лише для поточного місяця. Аналітика (підказки, рейтинги) живе на своїй вкладці, тут — лише швидкий погляд.
export const WIDGETS = [
  { id: 'todayList', name: 'Сьогодні', sub: 'записи за сьогодні й сума', size: 'l', live: true, render: wTodayList },
  { id: 'structure', name: 'Структура витрат', sub: 'кільце й групи; натисніть групу — підкатегорії', size: 'l', render: wStructure },
  { id: 'today', name: 'Сьогодні коротко', sub: 'сума й кількість записів', size: 's', live: true, render: wToday },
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
  const list = txAll().filter(t => t.date === today && !isImportAgg(t));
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
const card = (id, title, right, body, cls = '') => h('section', { class: 'card wcard ' + cls, 'data-w': id },
  h('div', { class: 'card-head' }, h('h2', null, title), right || null), body);

function wTodayList() {
  const today = todayStr();
  const list = txAll().filter(t => t.date === today && !isImportAgg(t))
    .sort((a, b) => (b.ts || b._local || 0) - (a.ts || a._local || 0));
  const spent = list.filter(t => t.type === 'expense').reduce((a, t) => a + uahOf(t), 0);
  return card('todayList', 'Сьогодні', spent ? h('span', { class: 'muted num', style: 'font-size:13px' }, money(spent, 'UAH', { sign: '−', decimals: 0 })) : null,
    list.length
      ? list.map(x => txItem(x, () => openEntry({ id: x.id })))
      : h('button', { class: 'emptyday', onclick: () => openEntry() }, 'Сьогодні ще нічого. Натисніть «+», щоб додати витрату.'),
    'listw');
}

// розгорнуті групи у «Структурі витрат» (до перезавантаження)
const opened = new Set();
const pctTxt = v => (v > 0 && v < 0.01 ? '<1%' : pct(v));

function donut(segs, total, size) {
  const NS = 'http://www.w3.org/2000/svg';
  const R = size / 2 - 11, C = 2 * Math.PI * R, gap = segs.length > 1 ? 2.5 : 0, c = size / 2;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size)); svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Структура витрат: ' + segs.map(s => s.label + ' ' + pctTxt(s.v / total)).join(', '));
  let acc = 0;
  segs.forEach(s => {
    const len = s.v / total * C;
    const el = document.createElementNS(NS, 'circle');
    el.setAttribute('cx', String(c)); el.setAttribute('cy', String(c)); el.setAttribute('r', String(R));
    el.setAttribute('fill', 'none'); el.setAttribute('stroke', s.color); el.setAttribute('stroke-width', '16');
    el.setAttribute('stroke-dasharray', Math.max(0.5, len - gap).toFixed(2) + ' ' + C.toFixed(2));
    el.setAttribute('stroke-dashoffset', (-acc).toFixed(2));
    el.setAttribute('transform', `rotate(-90 ${c} ${c})`);
    svg.append(el);
    acc += len;
  });
  return svg;
}

function wStructure(ctx) {
  const by = ctx.idx[ctx.month] ? ctx.idx[ctx.month].top : {};
  const rows = Object.entries(by).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  const goAn = () => { state.prefs.an = Object.assign({}, state.prefs.an, { view: 'ring', period: 'month' }); setPref('an', state.prefs.an); };
  const link = h('a', { href: '#/analytics', onclick: goAn }, 'Аналітика');
  if (!rows.length) return card('structure', 'Структура витрат', link, h('p', { class: 'emptyday' }, 'За цей місяць витрат немає.'));
  const total = rows.reduce((s, r) => s + r[1], 0);
  const segs = rows.map(([id, v]) => { const c = cat(id); return { id, v, label: c ? c.name : 'Без категорії', color: colorOf(c) }; });
  const catMap = ctx.idx[ctx.month].cat;
  const list = segs.map(sg => {
    const c = cat(sg.id);
    const kids = c ? sortCats(kidsOf(c.id), 'manual').filter(k => (catMap[k.id] || 0) > 0.5) : [];
    const isOpen = opened.has(sg.id);
    const head = h('button', { class: 'srow', 'aria-expanded': kids.length ? String(isOpen) : null,
      onclick: () => {
        if (!kids.length) { openRecords({ cat: sg.id === '_none' ? '' : sg.id, period: ctx.month }, '#/'); return; }
        if (isOpen) opened.delete(sg.id); else opened.add(sg.id);
        emit();
      } },
      h('span', { class: 'sw', style: 'background:' + sg.color, 'aria-hidden': 'true' }),
      h('span', { class: 'nm' }, sg.label, kids.length ? h('span', { class: 'faint' }, ' (' + kids.length + ')') : null, h('span', { class: 'pc' }, ': ' + pctTxt(sg.v / total))),
      h('span', { class: 'am' }, money(sg.v, 'UAH', { decimals: 0 })),
      icon(kids.length ? (isOpen ? 'up' : 'dn') : 'chev'));
    if (!isOpen || !kids.length) return head;
    return h('div', { class: 'sgroup' }, head,
      kids.map(k => h('button', { class: 'srow kid', onclick: () => openRecords({ cat: k.id, period: ctx.month }, '#/') },
        h('span', { class: 'e', 'aria-hidden': 'true' }, k.emoji || '•'),
        h('span', { class: 'nm' }, k.name, h('span', { class: 'pc' }, ': ' + pctTxt(catMap[k.id] / sg.v))),
        h('span', { class: 'am' }, money(catMap[k.id], 'UAH', { decimals: 0 })), icon('chev'))),
      h('button', { class: 'srow kid all', onclick: () => openRecords({ cat: sg.id, period: ctx.month }, '#/') },
        h('span', { class: 'e', 'aria-hidden': 'true' }, '🔎'), h('span', { class: 'nm' }, 'Усі записи групи'), h('span'), icon('chev')));
  });
  return card('structure', 'Структура витрат', link, [
    h('div', { class: 'sring' }, donut(segs, total, 176),
      h('div', { class: 'sring-mid' }, h('div', { class: 'v' }, money(total, 'UAH', { decimals: 0, dim: true })), h('div', { class: 'l' }, 'витрачено'))),
    h('div', { class: 'slist' }, list)]);
}

// ───── налаштування: #/settings/home ─────
export function renderHomeSettings() {
  const on = activeWidgets();
  const off = WIDGETS.filter(w => !on.includes(w.id));
  const set = list => { setPref('widgets', list); emit(); };
  const move = (i, d) => { const l = on.slice(); [l[i], l[i + d]] = [l[i + d], l[i]]; set(l); };
  const sw = (w, val) => h('button', { class: 'switch', role: 'switch', 'aria-checked': val ? 'true' : 'false', 'aria-label': w.name,
    onclick: () => set(val ? on.filter(x => x !== w.id) : on.concat(w.id)) }, h('i'));
  const prof = profileOf(state.prefs.profile);
  const sec = (title, rows) => h('section', null, h('h2', { class: 'sec-title' }, title), h('div', { class: 'group' }, rows));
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
        h('span', { class: 'wrow-t' }, h('span', null, w.name), h('small', null, w.sub + (w.size === 's' ? ' · плитка' : ''))),
        h('span', { class: 'wrow-mv' },
          h('button', { class: 'icon-btn', 'aria-label': 'Вище: ' + w.name, disabled: i === 0, onclick: () => move(i, -1) }, icon('up')),
          h('button', { class: 'icon-btn', 'aria-label': 'Нижче: ' + w.name, disabled: i === on.length - 1, onclick: () => move(i, 1) }, icon('dn'))),
        sw(w, true));
    })) : null,
    off.length ? sec('Можна додати', off.map(w => h('div', { class: 'wrow' },
      h('span', { class: 'wrow-t' }, h('span', null, w.name), h('small', null, w.sub + (w.size === 's' ? ' · плитка' : ''))), sw(w, false)))) : null,
    h('p', { class: 'hint' }, 'Плитки, що стоять поруч, складаються по дві в ряд. «Сьогодні» і «Цей тиждень» видно лише в поточному місяці. Підказки й рейтинги — на вкладці «Аналітика».'),
    h('button', { class: 'btn', onclick: () => set(DEFAULT_WIDGETS.slice()) }, 'Повернути як було'));
}
