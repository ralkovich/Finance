// Порівняння зі звичним місяцем, підказки-тренди, капітал по місяцях.
import { addMonths, fmtNum, fmtMoney, monthOf, todayStr } from './util.js';
import { txAll, uahOf, topOf, cat, accounts, isFlow, latestRate, kidsOf } from './store.js';

const WINDOW = 12;     // скільки попередніх місяців беремо для середнього
const MIN_ACTIVE = 3;  // менше трат за вікно — категорія «нерегулярна», без відсотка

/** Витрати по місяцях за один прохід: {YYYY-MM: {total, top:{id:грн}, cat:{id:грн}}}. */
export function spendIndex() {
  const idx = {};
  txAll().forEach(t => {
    if (t.type !== 'expense') return;
    const m = idx[t.month] || (idx[t.month] = { total: 0, top: {}, cat: {} });
    const v = uahOf(t);
    const top = topOf(t.category);
    const tid = top ? top.id : '_none';
    const cid = t.category || '_none';
    m.total += v;
    m.top[tid] = (m.top[tid] || 0) + v;
    m.cat[cid] = (m.cat[cid] || 0) + v;
  });
  return idx;
}

/** Як цей місяць виглядає проти звичного. pick(entry) → сума з запису індексу.
 *  Середнє — за останні 12 календарних місяців, у яких взагалі були витрати. */
export function vsAverage(idx, month, pick) {
  const prev = Array.from({ length: WINDOW }, (_, i) => addMonths(month, i - WINDOW)).filter(m => idx[m] && idx[m].total > 0);
  const vals = prev.map(m => pick(idx[m]) || 0);
  const active = vals.filter(v => v > 0.004).length;
  const avg = prev.length ? vals.reduce((a, b) => a + b, 0) / prev.length : 0;
  const value = idx[month] ? pick(idx[month]) || 0 : 0;
  return { value, avg, active, base: prev.length, irregular: active < MIN_ACTIVE, ratio: avg > 0 ? value / avg : null };
}
export const pickTotal = e => e.total;
export const pickTop = id => e => e.top[id];
export const pickCat = id => e => e.cat[id];

const pct = v => Math.round(v * 100) + '%';
const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
/** 2.46 → «2,5 раза», 3 → «3 рази», 12.4 → «12 разів». */
export function times(r) {
  const n = r < 10 ? Math.round(r * 10) / 10 : Math.round(r);
  const s = fmtNum(n, { decimals: Number.isInteger(n) ? 0 : 1 });
  return s + ' ' + (Number.isInteger(n) ? plural(n, 'раз', 'рази', 'разів') : 'раза');
}
const xN = r => '×' + fmtNum(r < 10 ? Math.round(r * 10) / 10 : Math.round(r), { decimals: r < 10 && Math.round(r * 10) % 10 ? 1 : 0 });

/** Підпис порівняння.
 *  Поточний місяць: «64% від звичного місяця», понад 2× — «у 2,5 раза більше»; fill — смужка до 100%.
 *  Минулі: «+12% до середнього», понад +300% — «×5,2».
 *  total: для загальної суми правило «нерегулярна» не діє. */
export function avgBadge(cmp, current, { total = false } = {}) {
  if (!cmp || (!total && cmp.irregular)) {
    return cmp && cmp.value > 0 ? { short: 'нерегулярна', long: 'нерегулярна категорія — без порівняння', cls: 'muted', fill: null, irregular: true } : null;
  }
  const r = cmp.ratio;
  if (r == null) return null;
  if (current) {
    const short = r >= 2 ? 'у ' + times(r) : pct(r);
    const long = r >= 2 ? 'у ' + times(r) + ' більше, ніж звичайно' : pct(r) + ' від звичного місяця';
    return { short, long, cls: r > 1 ? 'neg' : '', fill: Math.min(1, r), over: r > 1 };
  }
  const d = r - 1;
  if (cmp.value <= 0) return { short: '−100%', long: '−100% до середнього', cls: 'pos', fill: 0 };
  const short = d > 3 ? xN(r) : (d >= 0 ? '+' : '−') + pct(Math.abs(d));
  return { short, long: short + ' до середнього', cls: d > 0.25 ? 'neg' : d < -0.05 ? 'pos' : '', fill: Math.min(1, r) };
}

/** Підказки-тренди фразами для місяця: групи й підкатегорії, які помітно відхиляються від звичного.
 *  Повертає [{emoji, text, diff, cls, catId}] від найпомітнішої. */
export function trendHints(month, limit = 5) {
  const idx = spendIndex();
  const current = month === monthOf(todayStr());
  const all = vsAverage(idx, month, pickTotal);
  const floor = Math.max(300, all.avg * 0.01);   // дрібниці не показуємо
  const out = [];
  const consider = (c, cmp, parentName) => {
    if (cmp.irregular || cmp.ratio == null || cmp.avg < floor / 2) return;
    const r = cmp.ratio, diff = cmp.value - cmp.avg;
    const name = c.name;
    let text = null;
    if (current) {
      if (r < 1 || diff < floor) return;      // поточний місяць: лише ті, що вже перевищили звичний
      text = r >= 2 ? name + ' — уже у ' + times(r) + ' більше, ніж за звичний місяць' : name + ' — уже ' + pct(r) + ' звичного місяця';
    } else {
      if (Math.abs(diff) < floor || Math.abs(r - 1) < 0.25) return;
      if (r - 1 > 3) text = name + ' у ' + times(r) + ' більше за середнє';
      else if (r > 1) text = name + ' на ' + pct(r - 1) + ' вище середнього';
      else if (cmp.value > 0) text = name + ' на ' + pct(1 - r) + ' нижче середнього';
      else text = name + ': цього місяця нічого (зазвичай ' + fmtMoney(Math.round(cmp.avg), 'UAH', { decimals: 0 }) + ')';
    }
    out.push({ catId: c.id, emoji: c.emoji || '🧾', text, sub: parentName || '', diff, cls: diff > 0 ? 'neg' : 'pos', top: !c.parent, parent: c.parent || '' });
  };
  const tops = new Set();
  Object.values(idx).forEach(e => Object.keys(e.top).forEach(id => tops.add(id)));
  tops.forEach(id => {
    const c = cat(id);
    if (!c) return;
    consider(c, vsAverage(idx, month, pickTop(id)));
    kidsOf(id).forEach(k => consider(k, vsAverage(idx, month, pickCat(k.id)), c.name));
  });
  // якщо майже все відхилення групи дає одна підкатегорія — показуємо лише підкатегорію
  const kept = out.filter(x => !x.top || !out.some(k => k.parent === x.catId && Math.sign(k.diff) === Math.sign(x.diff) && Math.abs(k.diff) >= Math.abs(x.diff) * 0.7));
  kept.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  return kept.slice(0, limit);
}

const isOpening = t => t.type === 'adjust' && t.source === 'import' && /^Залишок на момент переносу/.test(t.note || '');

/** Капітал (без карток) на кінець кожного місяця, у $ за курсом останнього обміну.
 *  Стартові залишки з переносу вважаємо залишком на початок історії. */
export function capitalByMonth() {
  const accs = accounts().filter(a => !isFlow(a) && !a.hidden);
  const cur = {};
  accs.forEach(a => { cur[a.id] = a.currency; });
  const rate = latestRate();
  let opening = 0;
  const moves = [];
  txAll().forEach(t => {
    const deltas = [];
    const a = Number(t.amount) || 0;
    if (t.type === 'expense') deltas.push([t.account, -a]);
    else if (t.type === 'income' || t.type === 'adjust') deltas.push([t.account, a]);
    else if (t.type === 'exchange' || t.type === 'transfer') {
      deltas.push([t.account, -a]);
      deltas.push([t.toAccount, t.toAmount === '' || t.toAmount == null ? a : Number(t.toAmount)]);
    }
    deltas.forEach(([acc, v]) => {
      if (!(acc in cur) || !v) return;
      const usd = cur[acc] === 'USD' ? v : v / rate;
      if (isOpening(t)) opening += usd;
      else moves.push([t.month, usd]);
    });
  });
  const months = [...new Set(moves.map(m => m[0]))].sort();
  const now = monthOf(todayStr());
  if (!months.length || months[months.length - 1] < now) months.push(now);
  // заповнюємо пропуски, щоб місяці йшли підряд
  const seq = [];
  for (let m = months[0]; m <= now; m = addMonths(m, 1)) seq.push(m);
  const byMonth = {};
  moves.forEach(([m, v]) => { byMonth[m] = (byMonth[m] || 0) + v; });
  let run = opening;
  return seq.map(m => { run += byMonth[m] || 0; return { month: m, usd: Math.round(run * 100) / 100 }; });
}
