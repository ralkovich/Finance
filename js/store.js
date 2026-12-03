// Локальні дані: таблиці з сервера + черга змін + налаштування пристрою.
import { round2, monthOf, todayStr } from './util.js';

const KEY = 'fin.v1';
const TABLES = ['tx', 'categories', 'accounts', 'rates'];
const listeners = new Set();

export const state = {
  config: null,         // {url, token}
  cursor: 0,
  tables: { tx: {}, categories: {}, accounts: {}, rates: {} },
  outbox: [],           // [{table, row}]
  prefs: {
    catSort: 'manual', lastAccount: {}, lastRate: null,
    theme: 'system', font: 'Verdana', boldNums: false, boldCur: false, tabLabels: true, quickRow: false,
    pinHash: '', an: { view: 'ring', period: 'month', cur: 'UAH' },
  },
  sync: { status: 'idle', error: '', last: 0 },
};

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      state.config = d.config || null;
      state.cursor = d.cursor || 0;
      TABLES.forEach(t => { state.tables[t] = (d.tables && d.tables[t]) || {}; });
      state.outbox = d.outbox || [];
      Object.assign(state.prefs, d.prefs || {});
    }
  } catch (e) {
    console.warn('load failed', e);
  }
}

let saveTimer = null;
export function save(now) {
  clearTimeout(saveTimer);
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        config: state.config, cursor: state.cursor, tables: state.tables, outbox: state.outbox, prefs: state.prefs,
      }));
    } catch (e) {
      console.warn('save failed', e);
    }
  };
  if (now) write(); else saveTimer = setTimeout(write, 150);
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }

let syncHook = () => {};
export function onLocalChange(fn) { syncHook = fn; }

/** Локальна зміна: застосувати одразу, поставити в чергу на сервер. */
export function put(table, row) {
  state.tables[table][row.id] = Object.assign({}, row);
  const i = state.outbox.findIndex(op => op.table === table && op.row.id === row.id);
  const op = { table, row: Object.assign({}, row) };
  if (i >= 0) state.outbox[i] = op; else state.outbox.push(op);
  save(true);
  emit();
  syncHook();
}
export function remove(table, id) {
  const row = state.tables[table][id];
  if (row) put(table, Object.assign({}, row, { deleted: 1 }));
}
export function setPref(k, v) { state.prefs[k] = v; save(); }

// ───── вибірки ─────

const alive = obj => Object.values(obj).filter(r => !r.deleted);
export const txAll = () => alive(state.tables.tx);
export const accounts = () => alive(state.tables.accounts).sort((a, b) => (a.order || 0) - (b.order || 0));
export const account = id => state.tables.accounts[id] || null;
/** Рахунок «у обігу» (картки): залишок не відстежується. */
export const isFlow = a => !!a && a.group === 'flow';
export const cat = id => state.tables.categories[id] || null;
export const catLabel = c => (c ? (c.emoji ? c.emoji + ' ' : '') + c.name : '');

export function categories(kind) {
  return alive(state.tables.categories).filter(c => c.kind === kind);
}
export function topCats(kind) { return categories(kind).filter(c => !c.parent); }
export function kidsOf(id) { return alive(state.tables.categories).filter(c => c.parent === id); }
export function isLeaf(c) { return !!c && (c.parent || kidsOf(c.id).length === 0); }

/** Популярність: записи із застосунку + слабка вага перенесених місячних сум. */
export function popularity() {
  const score = {};
  txAll().forEach(t => {
    if (!t.category) return;
    score[t.category] = (score[t.category] || 0) + (t.source === 'import' ? 0.1 : 1);
  });
  alive(state.tables.categories).forEach(c => {
    if (c.parent) score[c.parent] = (score[c.parent] || 0) + (score[c.id] || 0);
  });
  return score;
}

export function sortCats(list, mode, pop) {
  const arr = list.slice();
  if (mode === 'alpha') arr.sort((a, b) => a.name.localeCompare(b.name, 'uk'));
  else if (mode === 'popular') {
    const p = pop || popularity();
    arr.sort((a, b) => (p[b.id] || 0) - (p[a.id] || 0) || (a.order || 0) - (b.order || 0));
  } else arr.sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'uk'));
  return arr;
}

/** Найчастіші кінцеві категорії для швидких кнопок. */
export function quickCats(kind, n = 8) {
  const p = popularity();
  return categories(kind).filter(isLeaf).filter(c => !c.hidden)
    .sort((a, b) => (p[b.id] || 0) - (p[a.id] || 0)).slice(0, n).filter(c => p[c.id] > 0);
}

/** Залишки рахунків. */
export function balances() {
  const bal = {};
  const add = (acc, v) => { if (acc) bal[acc] = round2((bal[acc] || 0) + v); };
  txAll().forEach(t => {
    const a = Number(t.amount) || 0;
    if (t.type === 'expense') add(t.account, -a);
    else if (t.type === 'income' || t.type === 'adjust') add(t.account, a);
    else if (t.type === 'exchange' || t.type === 'transfer') {
      add(t.account, -a);
      add(t.toAccount, t.toAmount === '' || t.toAmount == null ? a : Number(t.toAmount));
    }
  });
  return bal;
}

/** Курс місяця: заданий → середній за обмінами місяця → останній відомий. */
export function monthRate(month) {
  const r = state.tables.rates[month];
  if (r && !r.deleted && Number(r.rate) > 0) return Number(r.rate);
  let usd = 0, uah = 0;
  txAll().forEach(t => {
    if (t.type === 'exchange' && t.month === month) { usd += Number(t.amount) || 0; uah += Number(t.toAmount) || 0; }
  });
  if (usd > 0) return round2(uah / usd);
  const known = alive(state.tables.rates).filter(x => x.id <= month && Number(x.rate) > 0).sort((a, b) => (a.id < b.id ? 1 : -1));
  if (known.length) return Number(known[0].rate);
  return lastExchangeRate() || 41;
}
export function lastExchangeRate() {
  const ex = txAll().filter(t => t.type === 'exchange' && Number(t.rate) > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || 0) - (a.ts || 0)));
  return ex.length ? Number(ex[0].rate) : null;
}

/** Сума запису в гривнях (для звітів). */
export function uahOf(t) {
  if (t.amountUah !== '' && t.amountUah != null) return Number(t.amountUah);
  if (t.currency === 'USD') return round2((Number(t.amount) || 0) * (Number(t.rate) || monthRate(t.month)));
  return Number(t.amount) || 0;
}

export function monthTotals(month) {
  let expense = 0, income = 0;
  txAll().forEach(t => {
    if (t.month !== month) return;
    if (t.type === 'expense') expense += uahOf(t);
    else if (t.type === 'income') income += uahOf(t);
  });
  return { expense: round2(expense), income: round2(income) };
}

export function txOfMonth(month) {
  return txAll().filter(t => t.month === month)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || b._local || 0) - (a.ts || a._local || 0)));
}

export function monthsWithData() {
  const s = new Set(txAll().map(t => t.month));
  s.add(monthOf(todayStr()));
  return [...s].sort();
}

export const pendingCount = () => state.outbox.length;

// ───── аналітика ─────

/** Верхня група категорії (для підкатегорії — її батьківська). */
export function topOf(catId) {
  const c = cat(catId);
  if (!c) return null;
  return c.parent ? (cat(c.parent) || c) : c;
}

/** Витрати за місяці (масив YYYY-MM) по верхніх групах: {topId: грн}. */
export function expenseByTop(months) {
  const set = new Set(months);
  const out = {};
  txAll().forEach(t => {
    if (t.type !== 'expense' || !set.has(t.month)) return;
    const top = topOf(t.category);
    const id = top ? top.id : '_none';
    out[id] = (out[id] || 0) + uahOf(t);
  });
  return out;
}

export function incomeOf(months) {
  const set = new Set(months);
  return txAll().reduce((s, t) => s + (t.type === 'income' && set.has(t.month) ? uahOf(t) : 0), 0);
}

/** Середні витрати на місяць за попередні місяці з даними (до 12). byTop — для однієї групи. */
export function averageBefore(month, topId) {
  const months = monthsWithData().filter(m => m < month).slice(-12);
  const vals = months.map(m => {
    if (topId) return expenseByTop([m])[topId] || 0;
    return monthTotals(m).expense;
  });
  const withData = months.filter(m => monthTotals(m).expense > 0);
  if (!withData.length) return 0;
  const sum = vals.reduce((a, b) => a + b, 0);
  return sum / withData.length;
}

/** Курс для перерахунку в $: останній внесений обмін. */
export function latestRate() {
  return lastExchangeRate() || monthRate(monthOf(todayStr()));
}
export function latestExchangeDate() {
  const ex = txAll().filter(t => t.type === 'exchange' && Number(t.rate) > 0).sort((a, b) => (a.date < b.date ? 1 : -1));
  return ex.length ? ex[0].date : '';
}
