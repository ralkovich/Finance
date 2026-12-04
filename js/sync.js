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

async function request(url, opts, ms = 25000) {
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

/** Перевірка підключення без зміни даних. */
export async function ping(url, token) {
  const u = url + (url.includes('?') ? '&' : '?') + 'action=ping&token=' + encodeURIComponent(token);
  const data = await request(u, { method: 'GET' }, 20000);
  if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'Ключ не підходить.' : (data.error || 'Помилка сервера'));
  return data;
}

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
    if (!batch.length && !state.cursor) {
      const u = cfg.url + (cfg.url.includes('?') ? '&' : '?') + 'since=0&token=' + encodeURIComponent(cfg.token);
      data = await request(u, { method: 'GET' });
    } else {
      data = await request(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: cfg.token, since: state.cursor, ops: batch }),
      });
    }
  } catch (e) {
    const offline = e.name === 'AbortError' || /Failed to fetch|NetworkError|Load failed/i.test(e.message);
    setStatus(offline ? 'offline' : 'error', offline ? 'Немає звʼязку з таблицею' : e.message);
    return;
  }
  if (!data || !data.ok) {
    setStatus('error', data && data.error === 'unauthorized' ? 'Ключ доступу не підходить' : (data && data.error) || 'Помилка сервера');
    return;
  }
  // відправлене — прибрати з черги (якщо поки чекали, запис змінили ще раз — лишаємо нову версію)
  const sent = new Set(batch);
  state.outbox = state.outbox.filter(op => !sent.has(op));
  const pending = new Set(state.outbox.map(op => op.table + '|' + op.row.id));
  const tables = data.tables || {};
  Object.keys(tables).forEach(t => {
    if (!state.tables[t]) return;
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
  // старий Code.gs (до 0.5) не знає листа «Налаштування» — профіль тоді живе лише на пристрої
  state.sync.noSettings = !('settings' in tables);
  applyProfile(!state.sync.noSettings);
  save(true);
  setStatus(state.outbox.length ? 'pending' : 'ok');
  if (state.outbox.length) again = true;
}

export function startAutoSync() {
  schedule(50);
  window.addEventListener('online', () => schedule(100));
  window.addEventListener('offline', () => setStatus('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(100); });
  setInterval(() => { if (!document.hidden) schedule(0); }, 60000);
}
