// Події (теги записів): «Розпис», «Дорога до бабусі». Живуть у полі tags запису, кілька — через кому.
// Активна подія — спільна для сім'ї (рядок «family» на листі «Налаштування»): нові записи отримують її самі.
import { state, txAll, uahOf, put, putMany } from './store.js';

const BAD = /[,;*?~\n\r\t]/g;
/** Назва події без ком і символів, що ламають пошук у таблиці. */
export const normTag = s => String(s || '').replace(BAD, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+\-@]+/, '').trim().slice(0, 40);
export const tagsOf = t => String((t && t.tags) || '').split(',').map(x => x.trim()).filter(Boolean);
export const hasTag = (t, name) => tagsOf(t).some(x => x.toLowerCase() === String(name).toLowerCase());
/** Рядок tags із заміною: old → next (next '' — прибрати). */
export function replaceTag(tags, old, next) {
  const list = String(tags || '').split(',').map(x => x.trim()).filter(Boolean);
  const out = [];
  list.forEach(x => {
    const v = x.toLowerCase() === String(old).toLowerCase() ? next : x;
    if (v && !out.some(o => o.toLowerCase() === v.toLowerCase())) out.push(v);
  });
  return out.join(',');
}

/** Усі події: [{name, n, expense, income, first, last}], свіжі зверху. */
export function eventList() {
  const by = new Map();
  txAll().forEach(t => {
    tagsOf(t).forEach(name => {
      const k = name.toLowerCase();
      let e = by.get(k);
      if (!e) { e = { name, n: 0, expense: 0, income: 0, first: t.date, last: t.date }; by.set(k, e); }
      e.n++;
      if (t.type === 'expense') e.expense += uahOf(t);
      else if (t.type === 'income') e.income += uahOf(t);
      if (t.date < e.first) e.first = t.date;
      if (t.date > e.last) e.last = t.date;
    });
  });
  const act = activeEvent().toLowerCase();
  return [...by.values()].sort((a, b) => (b.name.toLowerCase() === act) - (a.name.toLowerCase() === act) || (a.last < b.last ? 1 : a.last > b.last ? -1 : a.name.localeCompare(b.name, 'uk')));
}

export const eventTx = name => txAll().filter(t => hasTag(t, name))
  .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || b._local || 0) - (a.ts || a._local || 0)));

// ───── активна подія (спільна для сім'ї) ─────
const FAMILY = 'family';
function familyPrefs() {
  const row = state.tables.settings[FAMILY];
  if (!row || row.deleted) return {};
  try { return JSON.parse(row.prefs || '{}') || {}; } catch (e) { return {}; }
}
export const activeEvent = () => normTag(familyPrefs().activeEvent || '');
export function setActiveEvent(name) {
  const prefs = Object.assign(familyPrefs(), { activeEvent: name ? normTag(name) : '' });
  put('settings', { id: FAMILY, name: "Сім'я", prefs: JSON.stringify(prefs), deleted: 0 });
}

/** Перейменувати подію в усіх записах (next '' — прибрати подію з записів). */
export function renameEvent(old, next) {
  const rows = txAll().filter(t => hasTag(t, old)).map(t => Object.assign({}, t, { tags: replaceTag(t.tags, old, next), _local: Date.now() }));
  putMany('tx', rows);
  if (activeEvent().toLowerCase() === String(old).toLowerCase()) setActiveEvent(next);
  return rows.length;
}
