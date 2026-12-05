// Синхронізація з Apps Script: одна POST-відправка = зміни туди + нове звідти.
import { state, save, emit, applyProfile } from './store.js';

let running = null;
let timer = null;
let again = false;

export function schedule(delay = 600) {
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow(); }, delay);
}

function setStatus(status, error = '') {
  state.sync.status = status;
  state.sync.error = error;
  if (status === 'ok') state.sync.last = Date.now();
  emit();
}

// синк чекає до 45 с: холодний старт скрипта + черга на блокування в таблиці (повтор безпечний — запис іде за id)
async function request(url, opts, ms = 45000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, Object.assign({ signal: ctrl.signal, redirect: 'follow' }, opts));
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('Сервер відповів не JSON. Перевірте адресу і доступ «Anyone».'); }
    return data;
  } finally {
    clearTimeout(t);
  }
}

const post = (url, body, ms) => request(url, {
  method: 'POST',
  headers: { 'Content-Type': 'text/plain;charset=utf-8' },
  body: JSON.stringify(body),
}, ms);

/** Перевірка підключення без зміни даних. Ключ — у тілі POST, не в адресі (адреси потрапляють у журнали Google). */
export async function ping(url, token) {
  const data = await post(url, { token, action: 'ping', ops: [], since: Date.now() * 10 }, 20000);
  if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'Ключ не підходить.' : (data.error || 'Помилка сервера'));
  return data;
}

/**
 * Одноразовий код для підключення іншого пристрою (діє 10 хвилин). null — скрипт таблиці ще старий, кодів не знає.
 * since — «з майбутнього»: старий скрипт сприйме запит як звичайний синк і нічого не надішле назад.
 */
export async function pairCode() {
  const cfg = state.config;
  const data = await post(cfg.url, { token: cfg.token, action: 'pair', ops: [], since: Date.now() * 10 }, 20000);
  if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'Ключ доступу не підходить' : (data.error || 'Помилка сервера'));
  return data.code ? { code: data.code, expires: data.expires } : null;
}

/** Код з іншого пристрою → ключ доступу. */
export async function redeemCode(url, code) {
  const data = await post(url, { action: 'redeem', code }, 20000);
  if (data.ok && data.token) return data.token;
  if (data.error === 'pair_locked') throw new Error('Забагато невдалих спроб. Зачекайте 10 хвилин і створіть новий код.');
  if (data.error === 'unauthorized') throw new Error('Скрипт таблиці ще старої версії й не знає кодів. Вставте ключ з листа «Підключення».');
  throw new Error('Код не підходить: його вже використали або минуло 10 хвилин. Створіть новий на іншому пристрої.');
}

const key = op => op.table + '|' + (op.row && op.row.id);

// «Завантажити все з таблиці заново»: force — навіть якщо в таблиці підозріло мало рядків
let forceFull = false;
let lastGuard = null;
let reloading = false; // перезавантаження з налаштувань: про підозріло порожню таблицю там питає діалог, тост не потрібен
/**
 * Повне перезавантаження з таблиці: на пристрої зникне те, що видалили в таблиці вручну; невідправлене лишається.
 * Повертає null — оновлено; {table, local, server} — у таблиці значно менше рядків, ніж на пристрої: нічого не видалено.
 */
export async function reloadAll(force) {
  state.cursor = 0;
  forceFull = !!force;
  lastGuard = null;
  reloading = true;
  await save(true);
  try { await syncNow(); } finally { forceFull = false; reloading = false; }
  return lastGuard;
}
const GUARD_MIN = { tx: 20, categories: 5, accounts: 3 };
/** Таблиця раптом майже порожня (лист очистили випадково)? Тоді рядків з пристрою не прибираємо. */
function suspicious(t, server, pending) {
  const min = GUARD_MIN[t];
  if (!min) return null;
  const local = Object.values(state.tables[t] || {}).filter(r => !pending.has(t + '|' + r.id)).length;
  return local >= min && server.length < local * 0.5 ? { table: t, local, server: server.length } : null;
}
const REASONS = { bad_date: 'неправильна дата', bad_type: 'невідомий тип запису', bad_id: 'неправильний id', bad_json: 'зіпсовані налаштування', bad_op: 'невідома таблиця', unknown: 'скрипт таблиці не підтвердив' };
export const reasonText = code => REASONS[code] || code || 'невідома причина';

export function syncNow() {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do {
        again = false;
        await once();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function once() {
  const cfg = state.config;
  if (!cfg || !cfg.url || !cfg.token) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus('offline'); return; }
  const batch = state.outbox.slice();
  setStatus('syncing');
  let data;
  try {
    data = await post(cfg.url, { token: cfg.token, since: state.cursor, ops: batch });
  } catch (e) {
    const offline = e.name === 'AbortError' || /Failed to fetch|NetworkError|Load failed/i.test(e.message);
    setStatus(offline ? 'offline' : 'error', offline ? 'Немає звʼязку з таблицею' : e.message);
    return;
  }
  if (!data || !data.ok) {
    setStatus('error', data && data.error === 'unauthorized' ? 'Ключ доступу не підходить' : (data && data.error) || 'Помилка сервера');
    return;
  }
  const tables = data.tables || {};
  // старий Code.gs (до 0.5) не знає листа «Налаштування» — профіль тоді живе лише на пристрої
  state.sync.noSettings = !('settings' in tables);
  // що таблиця не прийняла: новий скрипт називає кожен запис; старий лише рахує прийняті
  let refused = [];
  if (Array.isArray(data.rejected)) {
    const why = new Map(data.rejected.map(x => [x.table + '|' + x.id, x.error]));
    refused = batch.filter(op => why.has(key(op))).map(op => ({ table: op.table, row: op.row, error: why.get(key(op)) }));
  } else if (typeof data.pushed === 'number') {
    const expected = batch.filter(op => !(op.table === 'settings' && state.sync.noSettings));
    if (data.pushed < expected.length) refused = expected.map(op => ({ table: op.table, row: op.row, error: 'unknown' }));
  }
  // відправлене — прибрати з черги (якщо поки чекали, запис змінили ще раз — лишаємо нову версію)
  const sent = new Set(batch);
  state.outbox = state.outbox.filter(op => !sent.has(op));
  const newer = new Set(state.outbox.map(key));
  refused = refused.filter(x => !newer.has(key(x)));
  if (refused.length) {
    const ids = new Set(refused.map(key));
    state.rejected = state.rejected.filter(x => !ids.has(key(x))).concat(refused);
  }
  // запис, змінений на іншому пристрої пізніше, — показуємо новішу версію з таблиці
  const stale = Array.isArray(data.stale) ? data.stale.length : 0;
  const pending = new Set(state.outbox.map(key).concat(state.rejected.map(key)));
  let guarded = null;
  Object.keys(tables).forEach(t => {
    if (!state.tables[t]) return;
    const g = data.full && !forceFull ? suspicious(t, tables[t], pending) : null;
    if (g) { guarded = guarded || g; return void tables[t].forEach(row => { if (!pending.has(t + '|' + row.id)) state.tables[t][row.id] = row; }); }
    if (data.full) {
      const keep = {};
      Object.values(state.tables[t]).forEach(r => { if (pending.has(t + '|' + r.id)) keep[r.id] = r; });
      state.tables[t] = keep;
    }
    tables[t].forEach(row => {
      if (pending.has(t + '|' + row.id)) return;
      state.tables[t][row.id] = row;
    });
  });
  state.cursor = Math.max(state.cursor || 0, Number(data.cursor) || 0);
  applyProfile(!state.sync.noSettings);
  save(true);
  if (guarded) {
    lastGuard = guarded;
    if (!reloading) notify('У таблиці значно менше рядків, ніж на пристрої (' + guarded.server + ' проти ' + guarded.local + '). Нічого не видаляю — перевірте таблицю: File → Version history');
  }
  if (stale) notify(stale === 1 ? 'Запис змінили на іншому пристрої пізніше — показано новішу версію' : 'Записів, змінених на іншому пристрої пізніше: ' + stale + ' — показано новіші версії');
  if (refused.length) notify('Таблиця не прийняла записів: ' + refused.length + '. Вони лишились на цьому пристрої — див. Налаштування');
  if (state.rejected.length) setStatus('error', 'Таблиця не прийняла записів: ' + state.rejected.length);
  else setStatus(state.outbox.length ? 'pending' : 'ok');
  if (state.outbox.length) again = true;
}

let notifyHook = () => {};
/** Як показати повідомлення синхронізації (тост). */
export function onSyncNotice(fn) { notifyHook = fn; }
const notify = msg => { try { notifyHook(msg); } catch (e) { /* без UI */ } };

export function startAutoSync() {
  schedule(50);
  window.addEventListener('online', () => schedule(100));
  window.addEventListener('offline', () => setStatus('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(100); });
  setInterval(() => { if (!document.hidden) schedule(0); }, 60000);
}
