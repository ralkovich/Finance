// Спільні шматки екранів: статус синхронізації, рядок запису, рядки налаштувань.
import { h, icon, money, fmtNum, monthOf, todayStr, monthTitle } from '../util.js';
import { state, cat, account, catLabel, pendingCount, monthsWithData, monthTotals } from '../store.js';
import { syncNow } from '../sync.js';
import { choose } from '../ui.js';

export function syncChip() {
  const s = state.sync.status;
  const n = pendingCount();
  let st = 'ok', text = 'Синхронізовано';
  if (s === 'syncing') { st = 'syncing'; text = 'Синхронізую…'; }
  else if (s === 'offline') { st = 'offline'; text = n ? 'Офлайн · ' + n : 'Офлайн'; }
  else if (s === 'error') { st = 'error'; text = 'Помилка'; }
  else if (n) { st = 'pending'; text = 'Не відправлено: ' + n; }
  else if (!state.sync.last) { st = 'pending'; text = 'Підключаюсь…'; }
  return h('button', { class: 'sync', 'data-state': st, onclick: () => syncNow(), title: state.sync.error || '' }, h('i', { class: 'dot' }), text);
}

const TYPE_EMO = { exchange: '💱', transfer: '🔁', adjust: '💵' };

export function describe(t) {
  const c = cat(t.category);
  const parent = c && c.parent ? cat(c.parent) : null;
  if (t.type === 'expense' || t.type === 'income') {
    return {
      emoji: (c && c.emoji) || (t.type === 'income' ? '💰' : '🧾'),
      name: c ? c.name : (t.type === 'income' ? 'Дохід' : 'Витрата'),
      sub: [parent ? parent.name : (t.type === 'income' ? 'Дохід' : ''), t.note].filter(Boolean).join(' — '),
    };
  }
  if (t.type === 'exchange') {
    const b = account(t.toAccount);
    return { emoji: TYPE_EMO.exchange, name: 'Обмін $ → ₴', sub: [b ? 'у ' + b.name.toLowerCase() : '', t.rate ? 'курс ' + fmtNum(t.rate, { decimals: 2 }) : '', t.note].filter(Boolean).join(' — ') };
  }
  if (t.type === 'transfer') {
    const a = account(t.account), b = account(t.toAccount);
    return { emoji: (a && a.emoji) || TYPE_EMO.transfer, name: (a ? a.name : '') + ' → ' + (b ? b.name : ''), sub: t.note || 'Переказ' };
  }
  const a = account(t.account);
  return { emoji: (a && a.emoji) || TYPE_EMO.adjust, name: t.note || 'Коригування', sub: a ? a.name : '' };
}

export function amountNode(t) {
  const cur = t.currency || 'UAH';
  if (t.type === 'expense') return { node: money(t.amount, cur, { sign: '−' }), cls: '' };
  if (t.type === 'income') return { node: money(t.amount, cur, { sign: '+' }), cls: 'pos' };
  if (t.type === 'exchange') return { node: money(t.amount, 'USD'), cls: '', small: money(t.toAmount, 'UAH', { sign: '→ ' }) };
  if (t.type === 'transfer') return { node: money(t.amount, cur), cls: '' };
  const v = Number(t.amount) || 0;
  return { node: money(v, cur, { sign: v > 0 ? '+' : '' }), cls: v > 0 ? 'pos' : '' };
}

export function txItem(t, onClick, prefix) {
  const d = describe(t);
  if (prefix) d.sub = d.sub ? prefix + ' · ' + d.sub : prefix;
  const a = amountNode(t);
  return h('button', { class: 'item', onclick: onClick },
    h('span', { class: 'emo', 'aria-hidden': 'true' }, d.emoji),
    h('span', { style: 'min-width:0' }, h('div', { class: 'name' }, d.name), d.sub ? h('div', { class: 'sub' }, d.sub) : null),
    h('span', { class: 'amt ' + a.cls }, a.node, a.small ? h('small', null, a.small) : null));
}

/** Рядок налаштувань: перемикач. */
export function toggleRow(label, on, onChange) {
  return h('div', { class: 'row' }, h('span', null, label),
    h('button', { class: 'switch', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label, onclick: () => onChange(!on) }, h('i')));
}
/** Рядок налаштувань: посилання / дія. */
export function linkRow(label, value, onClick, opts = {}) {
  const tag = opts.href ? 'a' : 'button';
  return h(tag, { class: 'row', href: opts.href, onclick: onClick, style: opts.color ? 'color:' + opts.color : null },
    h('span', null, label), h('span', { class: 'val' }, value == null ? '' : value, opts.noChev ? null : icon('chev')));
}

export { catLabel };

/** Обраний місяць — спільний для головної й аналітики. */
export const sel = { month: monthOf(todayStr()) };
let selBase = sel.month;
/** Настав новий місяць, а застосунок був відкритий: хто стояв на «поточному» місяці — переходить на новий. */
export function rollSel() {
  const now = monthOf(todayStr());
  if (now === selBase) return false;
  if (sel.month === selBase || sel.month > now) sel.month = now;
  selBase = now;
  return true;
}

/** Шапка вкладеного екрана: ‹ Назад | Заголовок | дія. */
export function navbar(backHref, backLabel, title, right) {
  if (backLabel.length + title.length > 22) backLabel = 'Назад';
  return h('div', { class: 'navbar' },
    h('a', { class: 'back', href: backHref }, icon('left'), h('span', null, backLabel)),
    h('h1', null, title),
    right || h('span'));
}

/** Шторка вибору місяця: місяці з даними, від нових до старих, з сумою витрат. */
export function openMonthSheet(current, onPick) {
  const months = monthsWithData().slice().reverse();
  const items = months.map(m => ({ id: m, label: monthTitle(m), value: money(monthTotals(m).expense, 'UAH', { decimals: 0, dim: true }) }));
  return choose('Місяць', items, current, onPick);
}

export function openYearSheet(current, onPick) {
  const years = [...new Set(monthsWithData().map(m => m.slice(0, 4)))].sort().reverse();
  return choose('Рік', years.map(y => ({ id: y, label: y })), current, onPick);
}

export const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
