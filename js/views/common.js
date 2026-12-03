// Спільні шматки екранів: статус синхронізації, рядок запису.
import { h, fmtMoney, fmtNum } from '../util.js';
import { state, cat, account, catLabel, pendingCount } from '../store.js';
import { syncNow } from '../sync.js';

export function syncChip() {
  const s = state.sync.status;
  const n = pendingCount();
  let st = 'ok', text = 'Синхронізовано';
  if (s === 'syncing') { st = 'syncing'; text = 'Синхронізую…'; }
  else if (s === 'offline') { st = 'offline'; text = n ? 'Офлайн, змін: ' + n : 'Офлайн'; }
  else if (s === 'error') { st = 'error'; text = 'Помилка'; }
  else if (n) { st = 'pending'; text = 'Не відправлено: ' + n; }
  else if (!state.sync.last) { st = 'pending'; text = 'Ще не синхронізовано'; }
  return h('button', { class: 'sync-chip', 'data-state': st, onclick: () => syncNow(), title: state.sync.error || '' }, h('i', { class: 'dot' }), text);
}

const TYPE_EMO = { exchange: '💱', transfer: '🔁', adjust: '💵' };

/** Опис запису для списків. */
export function describe(t) {
  const c = cat(t.category);
  const parent = c && c.parent ? cat(c.parent) : null;
  if (t.type === 'expense' || t.type === 'income') {
    return {
      emoji: (c && c.emoji) || (t.type === 'income' ? '💰' : '🧾'),
      name: c ? c.name : (t.type === 'income' ? 'Дохід' : 'Витрата'),
      sub: [parent ? parent.name : '', t.note].filter(Boolean).join(' — '),
    };
  }
  if (t.type === 'exchange') {
    return { emoji: TYPE_EMO.exchange, name: 'Обмін $ → ₴', sub: [t.rate ? 'курс ' + fmtNum(t.rate, { decimals: 2 }) : '', t.note].filter(Boolean).join(' — ') };
  }
  if (t.type === 'transfer') {
    const a = account(t.account), b = account(t.toAccount);
    return { emoji: TYPE_EMO.transfer, name: (b ? b.name : 'Переказ'), sub: [(a ? 'з ' + a.name : ''), t.note].filter(Boolean).join(' — ') };
  }
  const a = account(t.account);
  return { emoji: (a && a.emoji) || TYPE_EMO.adjust, name: t.note || 'Коригування', sub: a ? a.name : '' };
}

export function amountText(t) {
  const cur = t.currency || 'UAH';
  if (t.type === 'expense') return { text: '−' + fmtMoney(t.amount, cur), cls: '' };
  if (t.type === 'income') return { text: '+' + fmtMoney(t.amount, cur), cls: 'pos' };
  if (t.type === 'exchange') return { text: fmtMoney(t.amount, 'USD'), cls: '', small: '→ ' + fmtMoney(t.toAmount, 'UAH') };
  if (t.type === 'transfer') return { text: fmtMoney(t.amount, cur), cls: '' };
  const v = Number(t.amount) || 0;
  return { text: (v > 0 ? '+' : '') + fmtMoney(v, cur), cls: v > 0 ? 'pos' : '' };
}

export function txItem(t, onClick) {
  const d = describe(t);
  const a = amountText(t);
  return h('button', { class: 'item', onclick: onClick },
    h('span', { class: 'emo', 'aria-hidden': 'true' }, d.emoji),
    h('span', { style: 'min-width:0' }, h('div', { class: 'name' }, d.name), d.sub ? h('div', { class: 'sub' }, d.sub) : null),
    h('span', { class: 'amt num ' + a.cls }, a.text, a.small ? h('small', null, a.small) : null));
}

export { catLabel };
