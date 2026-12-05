// Памʼять пристрою (0.7): записи — в IndexedDB, localStorage — лише резерв.
//
//  • IndexedDB «fin»: сховище на кожну таблицю (рядок = запис за id), черга на відправку (outbox), відхилені таблицею
//    (rejected) і meta (ключ, курсор синку, налаштування). Пишеться лише змінене — однією транзакцією.
//  • localStorage 'fin.v1' — памʼять до 0.7. При першому запуску 0.7 усе звідти переноситься в IndexedDB однією
//    транзакцією й перевіряється; сам 'fin.v1' лишається незмінною копією ще 30 днів. Якщо стара версія (інша вкладка)
//    допише туди невідправлене — його заберемо при наступному запуску.
//  • localStorage 'fin.v2.rescue' — аварійний знімок: IndexedDB не записує (на iOS буває «Connection to Indexed
//    Database server lost» після довгого фону) — увесь стан іде сюди, а при наступному запуску повертається в IndexedDB.
//  • Звірка ніколи не викидає невідправлене: черги об'єднуються, з двох версій запису лишається новіша правка (mts).

export const TABLES = ['tx', 'categories', 'accounts', 'rates', 'settings'];
const LISTS = ['outbox', 'rejected'];
const STORES = [...TABLES, ...LISTS, 'meta'];
const DB_NAME = 'fin';
export const LEGACY = 'fin.v1';
export const RESCUE = 'fin.v2.rescue';
const UI = 'fin.v2.ui';
const KEEP_LEGACY_MS = 30 * 864e5;

export const opKey = op => op.table + '|' + (op.row && op.row.id);

let conn = null;          // відкрите зʼєднання з IndexedDB
let mode = 'idb';         // 'idb' — пишемо в IndexedDB; 'ls' — IndexedDB недоступна, пишемо аварійний знімок
let lastSaved = 0;        // savedAt останнього збереження (будь-куди)
let lastIdb = null;       // savedAt останнього запису, що точно ліг в IndexedDB
let rescueOn = false;     // аварійний знімок цієї сесії лежить у localStorage
let legacyInIdb = false;  // 'fin.v1' уже перенесено в IndexedDB — у тісноті його можна прибрати заради свіжого знімка
let wiped = false;
// що саме зараз лежить в IndexedDB (ті самі обʼєкти, що й у state): порівнюємо посиланням, пишемо лише змінене
const snap = Object.fromEntries([...TABLES, ...LISTS].map(n => [n, new Map()]));

let statusHook = () => {};
/** Що робити, коли змінився стан памʼяті: {error} — дані не зберігаються, {warn} — працює резерв. */
export function onStatus(fn) { statusHook = fn; }

const ls = () => (typeof localStorage !== 'undefined' ? localStorage : null);
function lsGet(k) { try { const s = ls(); return s ? s.getItem(k) : null; } catch (e) { return null; } }
function lsDel(k) { try { const s = ls(); if (s) s.removeItem(k); } catch (e) { /* немає доступу */ } }
const isQuota = e => !!e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(e.message || ''));

/** Короткий відбиток рядка (FNV-1a): чи змінювався 'fin.v1' після переносу. */
export function sig(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return s.length + ':' + (h >>> 0).toString(36);
}

/** Новіша з двох версій запису: за часом правки (mts), потім за часом таблиці (ts); нічия — друга. */
function later(x, y) {
  if (!x) return y;
  if (!y) return x;
  const mx = Number(x.mts) || 0, my = Number(y.mts) || 0;
  if (mx !== my) return mx > my ? x : y;
  return (Number(x.ts) || 0) > (Number(y.ts) || 0) ? x : y;
}

/**
 * Обʼєднати два знімки стану, нічого невідправленого не загубивши: таблиці й черги — обʼєднання,
 * з двох версій запису — новіша; курсор — менший (синк дозавантажить пропущене); налаштування — з новішого знімка.
 */
export function merge(a, b) {
  if (!a) return b;
  if (!b) return a;
  if ((Number(a.savedAt) || 0) > (Number(b.savedAt) || 0)) [a, b] = [b, a]; // b — новіший
  // підключено до іншої таблиці — старе не змішуємо
  if (a.config && b.config && a.config.url !== b.config.url) return b;
  const tables = {};
  TABLES.forEach(t => {
    const out = Object.assign({}, (a.tables && a.tables[t]) || {});
    Object.entries((b.tables && b.tables[t]) || {}).forEach(([id, r]) => { out[id] = later(out[id], r); });
    tables[t] = out;
  });
  const ops = (la, lb) => {
    const m = new Map();
    [...(la || []), ...(lb || [])].forEach(op => {
      if (!op || !op.row) return;
      const k = opKey(op), o = m.get(k);
      m.set(k, o && later(o.row, op.row) === o.row ? o : op);
    });
    return m;
  };
  const outbox = ops(a.outbox, b.outbox);
  const rejected = ops(a.rejected, b.rejected);
  rejected.forEach((r, k) => {
    const o = outbox.get(k);
    if (!o) return;
    // новіша версія чекає відправки — стара відхилена вже не потрібна; і навпаки
    if (later(o.row, r.row) === r.row && r.row !== o.row) outbox.delete(k); else rejected.delete(k);
  });
  [...outbox.values(), ...rejected.values()].forEach(op => {
    const t = tables[op.table];
    if (t) t[op.row.id] = later(t[op.row.id], op.row);
  });
  return {
    config: b.config || a.config || null,
    cursor: Math.min(Number(a.cursor) || 0, Number(b.cursor) || 0),
    prefs: Object.assign({}, a.prefs || {}, b.prefs || {}),
    tables,
    outbox: [...outbox.values()],
    rejected: [...rejected.values()],
    savedAt: Math.max(Number(a.savedAt) || 0, Number(b.savedAt) || 0),
  };
}

// ───── IndexedDB ─────

function openDB(ms = 4000, ver = 0) {
  return new Promise((resolve, reject) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; reject(new Error('IndexedDB не відповідає')); } }, ms);
    let req;
    try { req = ver ? indexedDB.open(DB_NAME, ver) : indexedDB.open(DB_NAME); } catch (e) { done = true; clearTimeout(t); reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      STORES.forEach(n => { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n); });
    };
    req.onsuccess = () => {
      const db = req.result;
      if (done) { try { db.close(); } catch (e) { /* уже закрите */ } return; }
      // базу створили без потрібних сховищ (або старішою схемою) — добудувати новою версією
      if (STORES.some(n => !db.objectStoreNames.contains(n))) {
        const next = db.version + 1;
        db.close();
        done = true;
        clearTimeout(t);
        openDB(ms, next).then(resolve, reject);
        return;
      }
      done = true;
      clearTimeout(t);
      db.onversionchange = () => { try { db.close(); } catch (e) { /* уже закрите */ } if (conn === db) conn = null; };
      db.onclose = () => { if (conn === db) conn = null; };
      resolve(db);
    };
    req.onerror = () => { if (!done) { done = true; clearTimeout(t); reject(req.error || new Error('IndexedDB')); } };
  });
}

/** Усе з IndexedDB однією транзакцією читання. */
function readAll(db) {
  return new Promise((resolve, reject) => {
    const tr = db.transaction(STORES, 'readonly');
    const got = {};
    STORES.forEach(n => {
      const s = tr.objectStore(n);
      const kr = s.getAllKeys(), vr = s.getAll();
      kr.onsuccess = () => { got[n] = got[n] || {}; got[n].k = kr.result; };
      vr.onsuccess = () => { got[n] = got[n] || {}; got[n].v = vr.result; };
    });
    tr.oncomplete = () => {
      const pairs = n => (got[n].k || []).map((k, i) => [String(k), got[n].v[i]]);
      const meta = Object.fromEntries(pairs('meta'));
      const st = { tables: {}, outbox: [], rejected: [] };
      let any = !!meta.state;
      TABLES.forEach(t => { st.tables[t] = {}; pairs(t).forEach(([k, v]) => { st.tables[t][k] = v; any = true; }); });
      LISTS.forEach(l => { pairs(l).forEach(([, v]) => { if (v && v.row) { st[l].push(v); any = true; } }); });
      LISTS.forEach(l => st[l].sort((x, y) => (Number(x.row.mts) || 0) - (Number(y.row.mts) || 0)));
      Object.assign(st, { config: null, cursor: 0, prefs: {}, savedAt: 0 }, meta.state || {});
      resolve({ state: any ? st : null, mig: meta.migration || null });
    };
    tr.onerror = () => reject(tr.error);
    tr.onabort = () => reject(tr.error || new Error('abort'));
  });
}

/** Одна транзакція запису. Зависла довше 8 с (буває на iOS) — вважаємо, що не записалось, і йдемо в резерв. */
function writeTx(db, { puts, dels }, meta) {
  return new Promise((resolve, reject) => {
    let tr;
    try { tr = db.transaction(STORES, 'readwrite', { durability: 'strict' }); } catch (e) { reject(e); return; }
    const t = setTimeout(() => reject(new Error('IndexedDB: запис завис')), 8000);
    tr.oncomplete = () => { clearTimeout(t); resolve(); };
    tr.onerror = () => { clearTimeout(t); reject(tr.error); };
    tr.onabort = () => { clearTimeout(t); reject(tr.error || new Error('abort')); };
    try {
      puts.forEach(([s, k, v]) => tr.objectStore(s).put(v, k));
      dels.forEach(([s, k]) => tr.objectStore(s).delete(k));
      Object.entries(meta).forEach(([k, v]) => tr.objectStore('meta').put(v, k));
    } catch (e) {
      try { tr.abort(); } catch (e2) { /* уже перервана */ }
      reject(e);
    }
  });
}

function countOf(db, store) {
  return new Promise((resolve, reject) => {
    const r = db.transaction([store], 'readonly').objectStore(store).count();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Що змінилось відносно того, що лежить в IndexedDB. */
function diff(st) {
  const puts = [], dels = [];
  TABLES.forEach(t => {
    const cur = (st.tables && st.tables[t]) || {}, prev = snap[t];
    Object.keys(cur).forEach(id => { if (prev.get(id) !== cur[id]) puts.push([t, id, cur[id]]); });
    prev.forEach((v, id) => { if (!Object.prototype.hasOwnProperty.call(cur, id)) dels.push([t, id]); });
  });
  LISTS.forEach(l => {
    const m = new Map();
    (st[l] || []).forEach(op => { if (op && op.row) m.set(opKey(op), op); });
    const prev = snap[l];
    m.forEach((op, k) => { if (prev.get(k) !== op) puts.push([l, k, op]); });
    prev.forEach((v, k) => { if (!m.has(k)) dels.push([l, k]); });
  });
  return { puts, dels };
}
function commit({ puts, dels }) {
  puts.forEach(([s, k, v]) => snap[s].set(k, v));
  dels.forEach(([s, k]) => snap[s].delete(k));
}
function fillSnap(st) {
  [...TABLES, ...LISTS].forEach(n => snap[n].clear());
  if (!st) return;
  TABLES.forEach(t => Object.entries(st.tables[t] || {}).forEach(([k, v]) => snap[t].set(k, v)));
  LISTS.forEach(l => (st[l] || []).forEach(op => snap[l].set(opKey(op), op)));
}
const core = (st, savedAt) => ({ v: 1, config: st.config || null, cursor: st.cursor || 0, prefs: st.prefs || {}, savedAt });

// ───── localStorage: стара памʼять і аварійний знімок ─────

/** Розібрати знімок з localStorage; зіпсований — відкласти копію (щоб можна було врятувати) і повернути null. */
function parseLS(key, raw, info) {
  if (raw == null || raw === '') return null;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') throw new Error('not an object');
    const tables = {};
    TABLES.forEach(t => { tables[t] = (d.tables && d.tables[t]) || {}; });
    return {
      config: d.config || null, cursor: Number(d.cursor) || 0, prefs: d.prefs || {}, tables,
      outbox: dedupe(d.outbox),
      rejected: dedupe(d.rejected),
      savedAt: Number(d.savedAt) || 0, lastIdb: d.lastIdb != null ? Number(d.lastIdb) : null,
    };
  } catch (e) {
    console.warn('broken', key, e);
    try { if (lsGet(key + '.broken') == null) ls().setItem(key + '.broken', raw); } catch (e2) { /* місця немає */ }
    info.error = 'Не вдалося прочитати частину даних з памʼяті пристрою — вони завантажаться з таблиці заново.';
    return null;
  }
}
/** Черга без дублікатів: на запис — одна, остання версія. */
const dedupe = list => [...new Map((Array.isArray(list) ? list : []).filter(op => op && op.row).map(op => [opKey(op), op])).values()];
const seenOf = st => Object.fromEntries([...(st.outbox || []), ...(st.rejected || [])].map(op => [opKey(op), Number(op.row.mts) || 0]));

/** Тема й шрифт — окремо й коротко: застосовуються ще до читання IndexedDB, щоб екран не блимав. */
export function readUi() {
  try { return JSON.parse(lsGet(UI) || '{}') || {}; } catch (e) { return {}; }
}
function writeUi(p) {
  try {
    const s = ls();
    if (s) s.setItem(UI, JSON.stringify({ theme: p.theme, font: p.font, boldNums: p.boldNums, boldCur: p.boldCur }));
  } catch (e) { /* не критично */ }
}

// ───── завантаження ─────

/**
 * Прочитати стан при запуску: IndexedDB + звірка з аварійним знімком і з памʼяттю до 0.7.
 * Повертає {snap: стан або null, info: {error, warn, migrated, merged}}.
 */
export async function loadState() {
  const info = { error: '', warn: '', migrated: 0, merged: 0 };
  let db = null, base = null, mig = null;
  if (typeof indexedDB !== 'undefined') {
    try { db = await openDB(); } catch (e) { console.warn('IndexedDB open', e); }
  }
  if (db) {
    try { ({ state: base, mig } = await readAll(db)); } catch (e) {
      console.warn('IndexedDB read', e);
      try { db.close(); } catch (e2) { /* уже закрите */ }
      db = null;
    }
  }
  conn = db;
  mode = db ? 'idb' : 'ls';
  fillSnap(db ? base : null);
  lastIdb = base ? base.savedAt || null : null;

  let st = base;
  let changed = false;
  // 1) аварійний знімок новіший за IndexedDB: прямо продовжує її — береться як є, інакше — обʼєднання
  const rescueRaw = lsGet(RESCUE);
  const rescue = parseLS(RESCUE, rescueRaw, info);
  if (rescue) {
    rescueOn = true;
    const continues = st && rescue.savedAt > (st.savedAt || 0) && rescue.lastIdb && rescue.lastIdb === st.savedAt;
    st = continues ? rescue : merge(st, rescue);
    changed = true;
  }
  // 2) памʼять до 0.7 (localStorage 'fin.v1')
  const legacyRaw = lsGet(LEGACY);
  let migChanged = false;
  if (legacyRaw) {
    const s = sig(legacyRaw);
    if (!mig) {
      const legacy = parseLS(LEGACY, legacyRaw, info);
      if (legacy) {
        st = merge(st, legacy);
        info.migrated = Object.keys(legacy.tables.tx).length;
        changed = true;
      }
      mig = { from: LEGACY, at: Date.now(), sig: s, seen: legacy ? seenOf(legacy) : {}, counts: legacy ? countsOf(legacy) : null };
      migChanged = true;
    } else if (mig.sig !== s) {
      // стара версія застосунку (інша вкладка) писала туди вже після переносу — забираємо її невідправлене
      const legacy = parseLS(LEGACY, legacyRaw, info);
      if (legacy) {
        const fresh = op => !(Number(mig.seen[opKey(op)]) >= (Number(op.row.mts) || 0));
        const extra = { tables: {}, outbox: legacy.outbox.filter(fresh), rejected: legacy.rejected.filter(fresh), cursor: st ? st.cursor : 0, prefs: {}, savedAt: 0, config: null };
        if (extra.outbox.length || extra.rejected.length) {
          st = merge(st, extra);
          Object.assign(mig.seen, seenOf(extra));
          info.merged = extra.outbox.length + extra.rejected.length;
          changed = true;
        }
      }
      mig.sig = s;
      mig.at = Date.now(); // свіжі дані в старій памʼяті — ще 30 днів її не чіпаємо
      delete mig.removed;
      migChanged = true;
    }
  }

  if (!st) return { snap: null, info: finish(info) };

  if (db && (changed || migChanged || rescue)) {
    const savedAt = Math.max(Date.now(), (Number(st.savedAt) || 0) + 1);
    const d = diff(st);
    try {
      await writeTx(db, d, Object.assign({ state: core(st, savedAt) }, mig ? { migration: mig } : {}));
      commit(d);
      // перенос перевіряємо: стільки ж записів і черга на місці
      if (info.migrated && mig && mig.counts) {
        const [n, q] = await Promise.all([countOf(db, 'tx'), countOf(db, 'outbox')]);
        if (n !== Object.keys(st.tables.tx).length || q !== st.outbox.length) throw new Error('перевірка переносу: ' + n + '/' + q);
      }
      st.savedAt = savedAt;
      lastSaved = lastIdb = savedAt;
      if (rescue) { lsDel(RESCUE); rescueOn = false; }
    } catch (e) {
      console.warn('IndexedDB write on load', e);
      // нічого не втрачено: 'fin.v1' і аварійний знімок лишаються, далі пишемо в резерв
      try { db.close(); } catch (e2) { /* уже закрите */ }
      conn = null;
      mode = 'ls';
      lastIdb = null;
    }
  }
  // 3) через 30 днів після переносу стара копія не потрібна (якщо її ніхто не змінював)
  if (conn && mode === 'idb' && mig && Date.now() - mig.at > KEEP_LEGACY_MS && legacyRaw && sig(legacyRaw) === mig.sig) {
    try {
      mig.removed = Date.now();
      await writeTx(conn, { puts: [], dels: [] }, { migration: mig });
      lsDel(LEGACY);
    } catch (e) { /* наступного разу */ }
  }
  lastSaved = Math.max(lastSaved, Number(st.savedAt) || 0);
  legacyInIdb = !!(mig && lastIdb);
  return { snap: st, info: finish(info) };
}
const countsOf = st => ({ tx: Object.keys(st.tables.tx || {}).length, outbox: (st.outbox || []).length });
function finish(info) {
  if (mode === 'ls' && !info.error) info.warn = WARN_LS;
  return info;
}
const WARN_LS = 'Основна памʼять застосунку (IndexedDB) зараз недоступна — зміни зберігаються в резервну. Перезапустіть застосунок, коли буде зручно.';

// ───── збереження ─────

let chain = Promise.resolve();
let queued = null;
/**
 * Зберегти поточний стан (get() → state). Записи йдуть по черзі; виклик, поки попередній ще чекає, — до нього ж
 * (він бере найсвіжіший стан на момент запису). Повертає Promise<boolean>: true — збережено (хоч би в резерв).
 */
export function persist(get) {
  if (wiped) return Promise.resolve(false);
  if (queued) return queued;
  const p = chain.then(() => { queued = null; return writeNow(get()); });
  queued = p;
  chain = p.catch(() => false);
  return p;
}

async function writeNow(st) {
  if (wiped) return false;
  const savedAt = Math.max(Date.now(), lastSaved + 1);
  writeUi(st.prefs || {});
  let err = null;
  if (mode === 'idb') {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (!conn) conn = await openDB(3000);
        const d = diff(st);
        await writeTx(conn, d, { state: core(st, savedAt) });
        commit(d);
        lastSaved = lastIdb = savedAt;
        if (rescueOn) { lsDel(RESCUE); rescueOn = false; }
        statusHook({ error: '', warn: '' });
        return true;
      } catch (e) {
        err = e;
        console.warn('IndexedDB write', e);
        if (isQuota(e)) break; // місця немає — повторне відкриття не допоможе
        try { if (conn) conn.close(); } catch (e2) { /* уже закрите */ }
        conn = null;
      }
    }
  }
  // резерв: увесь стан одним знімком у localStorage
  try {
    const json = JSON.stringify(Object.assign(core(st, savedAt), { tables: st.tables, outbox: st.outbox, rejected: st.rejected, lastIdb }));
    try { ls().setItem(RESCUE, json); } catch (e) {
      // localStorage тісний (≈5 МБ): стара копія 'fin.v1' уже лежить в IndexedDB — звільняємо місце для свіжого знімка
      if (!isQuota(e) || !legacyInIdb || lsGet(LEGACY) == null) throw e;
      lsDel(LEGACY);
      ls().setItem(RESCUE, json);
    }
    rescueOn = true;
    lastSaved = savedAt;
    statusHook({ error: '', warn: WARN_LS });
    return true;
  } catch (e) {
    console.warn('save failed', e);
    const full = isQuota(err) || isQuota(e);
    statusHook({
      warn: '',
      error: full
        ? 'Памʼять застосунку на цьому пристрої переповнена: нові зміни не збережуться після закриття. Не закривайте застосунок, доки вони не підуть у таблицю.'
        : 'Не вдалося зберегти дані на пристрої (' + (((err || e) && (err || e).name) || 'помилка') + '). Не закривайте застосунок, доки зміни не підуть у таблицю.',
    });
    return false;
  }
}

/** Чи живе зʼєднання з IndexedDB (на iOS його буває вбито за довгий фон). false — краще перезавантажити сторінку. */
export async function healthy() {
  if (mode !== 'idb' || wiped) return true;
  try {
    if (!conn) conn = await openDB(3000);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 3000);
      const r = conn.transaction(['meta'], 'readonly').objectStore('meta').get('state');
      r.onsuccess = () => { clearTimeout(t); resolve(); };
      r.onerror = () => { clearTimeout(t); reject(r.error); };
    });
    return true;
  } catch (e) {
    console.warn('IndexedDB health', e);
    try { if (conn) conn.close(); } catch (e2) { /* уже закрите */ }
    conn = null;
    return false;
  }
}

export const storageMode = () => mode;

/** Стерти все з пристрою («Відключити», «Забули PIN-код?»): IndexedDB і всі ключі localStorage. */
export async function wipe() {
  wiped = true;
  try {
    if (!conn) conn = await openDB(3000);
    await new Promise((resolve, reject) => {
      const tr = conn.transaction(STORES, 'readwrite');
      STORES.forEach(n => tr.objectStore(n).clear());
      tr.oncomplete = resolve;
      tr.onerror = () => reject(tr.error);
      tr.onabort = () => reject(tr.error || new Error('abort'));
    });
  } catch (e) {
    try { if (conn) conn.close(); conn = null; indexedDB.deleteDatabase(DB_NAME); } catch (e2) { /* немає IndexedDB */ }
  }
  [LEGACY, RESCUE, UI, LEGACY + '.broken', RESCUE + '.broken'].forEach(lsDel);
}
