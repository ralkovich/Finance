// Локальні дані: таблиці з сервера + черга змін + налаштування пристрою.
// Памʼять пристрою (IndexedDB, резерв у localStorage, перенос з 0.6) — у db.js.
import { round2, monthOf, todayStr } from './util.js';
import { TABLES, loadState, persist, onStatus, readUi } from './db.js';
const listeners = new Set();

export const state = {
  config: null,         // {url, token}
  cursor: 0,
  tables: { tx: {}, categories: {}, accounts: {}, rates: {}, settings: {} },
  outbox: [],           // [{table, row}]
  rejected: [],         // [{table, row, error}] — таблиця не прийняла: лишаються на пристрої, можна надіслати ще раз
  prefs: {
    catSort: 'manual', lastAccount: {}, lastRate: null,
    theme: 'system', font: 'Verdana', boldNums: false, boldCur: false, tabLabels: true, quickRow: false,
    pinHash: '', an: { view: 'ring', period: 'month', cur: 'UAH' },
    catView: 'list', widgets: null, hideAmounts: false,
    profile: '', profileTs: 0,
  },
  sync: { status: 'idle', error: '', last: 0, noSettings: false },
  // error — дані не зберігаються на пристрої; warn — працює резервна памʼять; persisted — сховище захищене від очищення
  storage: { error: '', warn: '', persisted: null, migrated: 0, merged: 0 },
};

/** Тема й шрифт до читання памʼяті — щоб при запуску не блимав екран. */
export function preloadUi() { Object.assign(state.prefs, readUi()); }

/** Прочитати дані пристрою (IndexedDB; при першому запуску 0.7 — перенос з localStorage). */
export async function load() {
  let res;
  try { res = await loadState(); } catch (e) {
    console.warn('load failed', e);
    res = { snap: null, info: { error: 'Не вдалося прочитати дані з памʼяті пристрою — вони завантажаться з таблиці заново.' } };
  }
  const d = res.snap;
  if (d) {
    state.config = d.config || null;
    state.cursor = d.cursor || 0;
    // ті самі обʼєкти, що прочитано з памʼяті: так db.js бачить, що змінилось, і пише лише це
    TABLES.forEach(t => { if (!d.tables[t]) d.tables[t] = {}; state.tables[t] = d.tables[t]; });
    state.outbox = d.outbox || [];
    state.rejected = d.rejected || [];
    Object.assign(state.prefs, d.prefs || {});
  }
  const i = res.info || {};
  Object.assign(state.storage, { error: i.error || '', warn: i.warn || '', migrated: i.migrated || 0, merged: i.merged || 0 });
}

let saveTimer = null;
let saveErrorHook = () => {};
/** Що робити, коли запис у память пристрою не вдався (показати попередження). */
export function onSaveError(fn) { saveErrorHook = fn; }
onStatus(({ error, warn }) => {
  const was = state.storage.error + '|' + state.storage.warn;
  state.storage.error = error || '';
  state.storage.warn = warn || '';
  if (error) saveErrorHook(error);
  else if (was !== state.storage.error + '|' + state.storage.warn) emit();
});
/** Зберегти на пристрої: now — одразу (повертає Promise<boolean>), інакше — за 150 мс, разом з наступними змінами. */
export function save(now) {
  clearTimeout(saveTimer);
  if (now) return persist(() => state);
  saveTimer = setTimeout(() => persist(() => state), 150);
  return null;
}
/** Дописати все незбережене (перед перезавантаженням, уходом у фон). */
export function flush() {
  clearTimeout(saveTimer);
  return persist(() => state);
}

/** Попросити браузер не очищати сховище застосунку (iOS/Safari може чистити дані сайтів, якими давно не користувались). */
export async function requestPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return;
    state.storage.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch (e) { /* не підтримується */ }
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }

let syncHook = () => {};
export function onLocalChange(fn) { syncHook = fn; }

/**
 * Час правки (mts): коли запис змінили на цьому пристрої. Сервер не перезапише ним новішу правку з іншого пристрою.
 * Завжди більший за час попередньої відомої правки — навіть якщо годинник телефона трохи відстає.
 */
function stamp(table, row) {
  const prev = state.tables[table][row.id];
  return Object.assign({}, row, { mts: Math.max(Date.now(), ((prev && Number(prev.mts)) || 0) + 1) });
}
function queue(table, row) {
  const r = stamp(table, row);
  state.tables[table][row.id] = r;
  const i = state.outbox.findIndex(op => op.table === table && op.row.id === row.id);
  const op = { table, row: Object.assign({}, r) };
  if (i >= 0) state.outbox[i] = op; else state.outbox.push(op);
  // нова версія відхиленого запису — знову в чергу замість старої
  state.rejected = state.rejected.filter(x => !(x.table === table && x.row.id === row.id));
}
/** Локальна зміна: застосувати одразу, поставити в чергу на сервер. */
export function put(table, row) {
  queue(table, row);
  save(true);
  emit();
  syncHook();
}
/** Кілька змін разом (напр. перейменувати подію в усіх записах): одне збереження й одна перемальовка. */
export function putMany(table, rows) {
  if (!rows.length) return;
  rows.forEach(row => queue(table, row));
  save(true);
  emit();
  syncHook();
}
/** Відхилені таблицею записи — ще раз у чергу (напр. після оновлення Code.gs). */
export function retryRejected() {
  state.rejected.forEach(x => {
    if (!state.outbox.some(op => op.table === x.table && op.row.id === x.row.id)) state.outbox.push({ table: x.table, row: x.row });
  });
  state.rejected = [];
  save(true);
  emit();
  syncHook();
}
export function remove(table, id) {
  const row = state.tables[table][id];
  if (row) put(table, Object.assign({}, row, { deleted: 1 }));
}
export function setPref(k, v) {
  state.prefs[k] = v;
  save();
  if (SYNCED_PREFS.includes(k)) queueProfile();
}

// ───── профілі: налаштування людини живуть у таблиці (лист «Налаштування»), PIN і «Сховати суми» — лише на пристрої ─────
export const PROFILES = [{ id: 'kyrylo', name: 'Кирило' }, { id: 'olena', name: 'Олена' }];
export const SYNCED_PREFS = ['theme', 'font', 'boldNums', 'boldCur', 'tabLabels', 'quickRow', 'catSort', 'catView', 'an', 'widgets'];
export const profileOf = id => PROFILES.find(p => p.id === id) || null;

let profTimer = null;
function queueProfile() {
  if (!state.prefs.profile) return;
  clearTimeout(profTimer);
  profTimer = setTimeout(pushProfile, 700);
}
/** Відправити налаштування поточного профілю в таблицю. */
export function pushProfile() {
  clearTimeout(profTimer);
  profTimer = null;
  const id = state.prefs.profile;
  if (!id) return;
  const prefs = {};
  SYNCED_PREFS.forEach(k => { if (state.prefs[k] !== undefined) prefs[k] = state.prefs[k]; });
  const p = profileOf(id);
  put('settings', { id, name: p ? p.name : id, prefs: JSON.stringify(prefs), deleted: 0 });
}
/** Обрати профіль на цьому пристрої. Налаштування з таблиці підтягнуться після синхронізації. */
export function chooseProfile(id) {
  // правка налаштувань ще не відправлена — вона попереднього профілю, а не нового
  if (profTimer && state.prefs.profile && state.prefs.profile !== id) pushProfile();
  clearTimeout(profTimer);
  profTimer = null;
  state.prefs.profile = id;
  state.prefs.profileTs = 0;
  save(true);
  if (applyProfile(true)) emit();
}
/**
 * Після синхронізації: у таблиці новіші налаштування профілю — застосувати;
 * профілю в таблиці ще немає — записати туди налаштування цього пристрою. Повертає true, якщо щось змінилось.
 */
export function applyProfile(serverHasSettings) {
  const id = state.prefs.profile;
  if (!id || !serverHasSettings) return false;
  // локальна зміна ще чекає відправки — не затирати її старішою версією з таблиці
  if (profTimer) return false;
  if (state.outbox.some(op => op.table === 'settings' && op.row.id === id)) return false;
  const row = state.tables.settings[id];
  if (!row || !row.ts) {
    if (state.cursor) pushProfile();
    return false;
  }
  if (row.ts <= (state.prefs.profileTs || 0)) return false;
  let p;
  try { p = JSON.parse(row.prefs || '{}'); } catch (e) { return false; }
  SYNCED_PREFS.forEach(k => { if (p && k in p) state.prefs[k] = p[k]; });
  state.prefs.profileTs = row.ts;
  save();
  return true;
}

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
/** Зміни, яких немає в таблиці: у черзі + відхилені. Пропадуть, якщо стерти дані пристрою. */
export const unsentCount = () => state.outbox.length + state.rejected.length;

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

/** Курс для перерахунку в $: останній внесений обмін. */
export function latestRate() {
  return lastExchangeRate() || monthRate(monthOf(todayStr()));
}
export function latestExchangeDate() {
  const ex = txAll().filter(t => t.type === 'exchange' && Number(t.rate) > 0).sort((a, b) => (a.date < b.date ? 1 : -1));
  return ex.length ? ex[0].date : '';
}
