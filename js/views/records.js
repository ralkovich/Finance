// «Усі записи»: пошук по нотатках, категоріях, рахунках і сумах + фільтри (тип, категорія, рахунок, період).
import { h, icon, money, monthTitle, dayLabel } from '../util.js';
import { emit, txAll, cat, account, accounts, uahOf, topCats, kidsOf, sortCats, monthsWithData } from '../store.js';
import { navbar, txItem, describe, plural } from './common.js';
import { choose, sheet } from '../ui.js';
import { openEntry } from './entry.js';
import { hasTag, eventList } from '../events.js';

const EMPTY = { q: '', type: '', cat: '', acc: '', period: '', tag: '' };
/** period: '' — увесь час, 'YYYY' — рік, 'YYYY-MM' — місяць. */
export const recFilter = Object.assign({}, EMPTY);
let back = '#/';
const PAGE = 150;
let limit = PAGE;

const TYPES = [['', 'Усі типи'], ['expense', 'Витрати'], ['income', 'Доходи'], ['exchange', 'Обміни'], ['transfer', 'Перекази'], ['adjust', 'Коригування']];
const BACK_LABEL = { '#/': 'Головна', '#/analytics': 'Аналітика', '#/money': 'Гроші', '#/events': 'Події' };
const backLabelOf = b => BACK_LABEL[b] || (/^#\/events\//.test(b) ? 'Подія' : /^#\/year\//.test(b) ? 'Підсумки' : 'Назад');

/** Відкрити екран із заданими фільтрами (решта скидається). */
export function openRecords(patch, from) {
  Object.assign(recFilter, EMPTY, patch || {});
  back = from && !/^#\/records/.test(from) ? from : '#/';
  limit = PAGE;
  if (location.hash === '#/records') emit(); else location.hash = '#/records';
}

const periodLabel = p => (!p ? 'Увесь час' : p.length === 4 ? p + ' рік' : monthTitle(p));

function hay(t) {
  const d = describe(t);
  const a = account(t.account), b = account(t.toAccount);
  const c = cat(t.category);
  const par = c && c.parent ? cat(c.parent) : null;
  return [t.note, t.tags, d.name, d.sub, c && c.name, par && par.name, a && a.name, b && b.name].filter(Boolean).join(' ').toLowerCase();
}

function matches(t, f, words, qNum) {
  if (f.type && t.type !== f.type) return false;
  if (f.cat && t.category !== f.cat) { const c = cat(t.category); if (!c || c.parent !== f.cat) return false; }
  if (f.acc && t.account !== f.acc && t.toAccount !== f.acc) return false;
  if (f.tag && !hasTag(t, f.tag)) return false;
  if (f.period && !(f.period.length === 4 ? String(t.month).startsWith(f.period) : t.month === f.period)) return false;
  if (!words.length) return true;
  if (qNum != null && [t.amount, t.toAmount].some(v => v !== '' && v != null && Math.abs(Math.abs(Number(v)) - qNum) < 0.005)) return true;
  const s = hay(t);
  return words.every(w => s.includes(w));
}

export function filtered(f = recFilter) {
  const q = f.q.trim().toLowerCase();
  const words = q ? q.split(/\s+/) : [];
  const qNum = /^\d+([.,]\d{1,2})?$/.test(q.replace(/\s/g, '')) ? Number(q.replace(/\s/g, '').replace(',', '.')) : null;
  return txAll().filter(t => matches(t, f, words, qNum))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || b._local || 0) - (a.ts || a._local || 0)));
}

export function renderRecords() {
  const f = recFilter;
  const listEl = h('div', { class: 'stack', style: 'gap:16px' });
  const sumEl = h('div', { class: 'rec-sum', 'aria-live': 'polite' });
  const input = h('input', { type: 'search', value: f.q, placeholder: 'Нотатка, категорія, рахунок або сума', 'aria-label': 'Пошук записів',
    autocomplete: 'off', enterkeyhint: 'search', oninput: e => { f.q = e.target.value; limit = PAGE; draw(); } });

  function draw() {
    const list = filtered(f);
    const exp = list.reduce((s, t) => s + (t.type === 'expense' ? uahOf(t) : 0), 0);
    const inc = list.reduce((s, t) => s + (t.type === 'income' ? uahOf(t) : 0), 0);
    sumEl.replaceChildren(...[
      h('span', null, list.length + ' ' + plural(list.length, 'запис', 'записи', 'записів')),
      exp ? h('span', null, 'витрати ', h('b', null, money(exp, 'UAH', { decimals: 0 }))) : null,
      inc ? h('span', null, 'доходи ', h('b', { class: 'pos' }, money(inc, 'UAH', { decimals: 0 }))) : null].filter(Boolean));
    if (!list.length) {
      listEl.replaceChildren(h('div', { class: 'empty' }, h('strong', null, 'Нічого не знайдено'), 'Спробуйте інше слово або приберіть фільтри.'));
      return;
    }
    const shown = list.slice(0, limit);
    const byDay = new Map();
    shown.forEach(t => { if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); });
    const out = [...byDay.entries()].map(([date, items]) => {
      const spent = items.filter(x => x.type === 'expense').reduce((a, x) => a + uahOf(x), 0);
      return h('section', null,
        h('div', { class: 'sec-head' }, h('h2', null, dayLabel(date)),
          spent ? h('span', { class: 'link', style: 'font-variant-numeric:tabular-nums' }, money(spent, 'UAH', { sign: '−', decimals: 0 })) : null),
        h('div', { class: 'listcard' }, items.map(x => txItem(x, () => openEntry({ id: x.id })))));
    });
    if (list.length > limit) {
      out.push(h('button', { class: 'btn', onclick: () => { limit += PAGE; draw(); } },
        'Показати ще ' + Math.min(PAGE, list.length - limit) + ' з ' + (list.length - limit)));
    }
    listEl.replaceChildren(...out);
  }
  draw();

  const any = f.type || f.cat || f.acc || f.period || f.tag;
  const events = eventList();
  const c = cat(f.cat), a = account(f.acc);
  const chip = (on, label, onclick, aria) => h('button', { class: 'chip', 'aria-pressed': on ? 'true' : 'false', 'aria-label': aria, onclick },
    h('span', null, label), icon('dn'));
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Фільтри' },
    chip(!!f.period, periodLabel(f.period), pickPeriod, 'Період: ' + periodLabel(f.period)),
    chip(!!f.type, (TYPES.find(x => x[0] === f.type) || TYPES[0])[1], () => choose('Тип запису', TYPES.map(([id, label]) => ({ id, label })), f.type, v => set({ type: v })), 'Тип'),
    chip(!!f.cat, c ? (c.emoji ? c.emoji + ' ' : '') + c.name : 'Категорія', pickCategory, 'Категорія'),
    chip(!!f.acc, a ? (a.emoji ? a.emoji + ' ' : '') + a.name : 'Рахунок', pickAccount, 'Рахунок'),
    events.length || f.tag ? chip(!!f.tag, f.tag || 'Подія', () => pickTag(events), 'Подія') : null,
    any ? h('button', { class: 'chip reset', onclick: () => set({ type: '', cat: '', acc: '', period: '', tag: '' }) }, icon('close'), h('span', null, 'Скинути')) : null);

  const backLabel = backLabelOf(back);
  return h('main', { class: 'screen stack' },
    navbar(back, backLabel, 'Усі записи'),
    h('label', { class: 'search' }, icon('search'), input),
    chips, sumEl, listEl);
}

function set(patch) { Object.assign(recFilter, patch); limit = PAGE; emit(); }

function pickPeriod() {
  const months = monthsWithData().slice().reverse();
  const years = [...new Set(months.map(m => m.slice(0, 4)))];
  const items = [{ id: '', label: 'Увесь час' }]
    .concat(years.map(y => ({ id: y, label: y + ' рік' })))
    .concat(months.map(m => ({ id: m, label: monthTitle(m) })));
  choose('Період', items, recFilter.period, v => set({ period: v }));
}

function pickTag(events) {
  const items = [{ id: '', label: 'Усі записи' }].concat(events.map(e => ({ id: e.name, label: e.name, value: e.n + ' ' + plural(e.n, 'запис', 'записи', 'записів') })));
  choose('Подія', items, recFilter.tag, v => set({ tag: v }));
}

function pickAccount() {
  const items = [{ id: '', label: 'Усі рахунки', emoji: '' }]
    .concat(accounts().map(x => ({ id: x.id, label: x.name + (x.hidden ? ' (прихований)' : ''), emoji: x.emoji || '💰' })));
  choose('Рахунок', items, recFilter.acc, v => set({ acc: v }));
}

/** Категорія: групи й підкатегорії витрат і доходів, з пошуком. Група включає свої підкатегорії. */
function pickCategory() {
  let q = '';
  const search = h('label', { class: 'search' }, icon('search'),
    h('input', { type: 'search', placeholder: 'Пошук', 'aria-label': 'Пошук категорії', autocomplete: 'off', oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } }));
  const s = sheet({ title: 'Категорія', sub: [search] });
  const pick = id => { s.close(); set({ cat: id }); };
  const row = (c, kid) => h('button', { class: 'pick-row' + (kid ? ' kid' : ''), onclick: () => pick(c.id) },
    h('span', { class: 'e', 'aria-hidden': 'true' }, c.emoji || '•'),
    h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, c.name), !kid && kidsOf(c.id).length ? h('span', { class: 'pick-val' }, 'уся група') : null),
    c.id === recFilter.cat ? h('span', { role: 'img', 'aria-label': 'Обрано', style: 'display:contents' }, icon('check')) : h('span'));
  function draw() {
    const out = [h('div', { class: 'group' }, h('button', { class: 'pick-row noemo', onclick: () => pick('') },
      h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, 'Усі категорії')),
      !recFilter.cat ? h('span', { role: 'img', 'aria-label': 'Обрано', style: 'display:contents' }, icon('check')) : h('span')))];
    [['expense', 'Витрати'], ['income', 'Доходи']].forEach(([kind, title]) => {
      const rows = [];
      sortCats(topCats(kind), 'manual').forEach(p => {
        const kids = sortCats(kidsOf(p.id), 'manual');
        const pm = !q || p.name.toLowerCase().includes(q);
        const km = kids.filter(k => !q || pm || k.name.toLowerCase().includes(q));
        if (pm || km.length) { rows.push(row(p, false)); km.forEach(k => rows.push(row(k, true))); }
      });
      if (rows.length) out.push(h('section', { class: 'pick-sec' }, h('h3', { class: 'sec-title' }, title), h('div', { class: 'group' }, rows)));
    });
    if (out.length === 1 && q) out.push(h('p', { class: 'empty' }, 'Нічого не знайдено'));
    s.body.replaceChildren(...out);
  }
  draw();
}
