// «Підсумки року»: уся арифметика окремо від екрана (тести — test/run_year.mjs).
// Січень–листопад 2026 перенесено з таблиці місячними сумами: для них є суми по місяцях і категоріях,
// а «денна» статистика (серії, дні без витрат, найдорожчий день) — лише із записів, внесених у застосунку.
import { addMonths, monthOf, todayStr, pad2 } from './util.js';
import { txAll, uahOf, topOf, cat } from './store.js';
import { capitalByMonth } from './insights.js';
import { tagsOf } from './events.js';

const isApp = t => t.source !== 'import';
// звички: підкатегорії зі стартового списку (за id — назви живуть лише в таблиці) і як рахувати штуки
export const HABITS = [
  { id: 'e01.05', title: 'Кавовий індекс', emoji: '☕', unit: ['чашка', 'чашки', 'чашок'] },
  { id: 'e17' }, { id: 'e05.04' }, { id: 'e10.02', unit: ['поїздка', 'поїздки', 'поїздок'] }, { id: 'e01.04' },
];
const TIMES = ['раз', 'рази', 'разів'];
const STOP = new Set(['для', 'від', 'але', 'або', 'щоб', 'так', 'там', 'тут', 'ще', 'вже', 'the', 'and', 'обміну', 'перенесено', 'таблиці']);
const WEEKDAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];

const dayOf = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const nextDay = s => { const d = dayOf(s); d.setDate(d.getDate() + 1); return todayStr(d); };

/** Роки, за які є записи (для перемикача), від нових. */
export function yearsWithData() {
  const s = new Set(txAll().map(t => String(t.month).slice(0, 4)).filter(y => /^\d{4}$/.test(y)));
  return [...s].sort().reverse();
}

/** Який рік показувати за замовчуванням: у січні–лютому — минулий, далі — поточний. */
export function defaultYear(today = todayStr()) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const prev = String(y - 1);
  return m <= 2 && yearsWithData().includes(prev) ? prev : String(y);
}

export function yearStats(year, today = todayStr()) {
  year = String(year);
  const now = monthOf(today);
  const months = Array.from({ length: 12 }, (_, i) => year + '-' + pad2(i + 1));
  const inYear = t => String(t.month).slice(0, 4) === year;
  const all = txAll().filter(inYear);
  const finished = year + '-12' < now;
  // повні місяці: усі, що вже минули (поточний ще триває)
  const complete = months.filter(m => m < now);

  const byMonth = months.map(m => ({ month: m, expense: 0, income: 0 }));
  const groups = {}, subs = {}, incomeBy = {};
  let incomeUsd = 0;
  all.forEach(t => {
    const i = Number(t.month.slice(5)) - 1;
    if (t.type === 'expense') {
      const v = uahOf(t);
      byMonth[i].expense += v;
      const top = topOf(t.category);
      const gid = top ? top.id : '_none';
      groups[gid] = (groups[gid] || 0) + v;
      if (t.category) subs[t.category] = (subs[t.category] || 0) + v;
    } else if (t.type === 'income') {
      const v = uahOf(t);
      byMonth[i].income += v;
      const id = t.category || '_none';
      incomeBy[id] = (incomeBy[id] || 0) + v;
      if (t.currency === 'USD') incomeUsd += Number(t.amount) || 0;
    }
  });
  const expense = byMonth.reduce((s, m) => s + m.expense, 0);
  const income = byMonth.reduce((s, m) => s + m.income, 0);
  const sorted = o => Object.entries(o).filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ id, v }));

  // місяці: найдорожчий і найощадливіший — лише серед повних
  const full = byMonth.filter(m => complete.includes(m.month) && m.expense > 0);
  const maxMonth = full.length ? full.reduce((a, b) => (b.expense > a.expense ? b : a)) : null;
  const minMonth = full.length > 1 ? full.reduce((a, b) => (b.expense < a.expense ? b : a)) : null;
  const avgMonth = full.length ? full.reduce((s, m) => s + m.expense, 0) / full.length : 0;

  // що змінилось: середнє на місяць у першому півріччі проти другого (лише повні місяці)
  const half = (from, to) => months.slice(from, to).filter(m => complete.includes(m) && byMonth[Number(m.slice(5)) - 1].expense > 0);
  const h1 = half(0, 6), h2 = half(6, 12);
  const change = [];
  if (h1.length >= 2 && h2.length >= 2) {
    const avgOf = (ms, gid) => {
      let s = 0;
      all.forEach(t => {
        if (t.type !== 'expense' || !ms.includes(t.month)) return;
        const top = topOf(t.category);
        if ((top ? top.id : '_none') === gid) s += uahOf(t);
      });
      return s / ms.length;
    };
    Object.keys(groups).forEach(gid => {
      const a = avgOf(h1, gid), b = avgOf(h2, gid);
      if (Math.max(a, b) < 500) return;
      change.push({ id: gid, from: a, to: b, diff: b - a, ratio: a > 0 ? b / a : null });
    });
  }
  const grew = change.filter(c => c.diff > 0 && (c.ratio == null || c.ratio >= 1.15)).sort((a, b) => b.diff - a.diff).slice(0, 3);
  const fell = change.filter(c => c.diff < 0 && c.ratio != null && c.ratio <= 0.85).sort((a, b) => a.diff - b.diff).slice(0, 2);

  // обмін валюти
  const ex = all.filter(t => t.type === 'exchange' && Number(t.rate) > 0);
  const exchanges = ex.length ? {
    n: ex.length,
    usd: ex.reduce((s, t) => s + (Number(t.amount) || 0), 0),
    uah: ex.reduce((s, t) => s + (Number(t.toAmount) || 0), 0),
    best: ex.reduce((a, b) => (Number(b.rate) > Number(a.rate) ? b : a)),
    worst: ex.reduce((a, b) => (Number(b.rate) < Number(a.rate) ? b : a)),
  } : null;
  if (exchanges) exchanges.avg = exchanges.usd > 0 ? exchanges.uah / exchanges.usd : 0;

  // капітал: кінець попереднього року (або перший місяць цього) → кінець останнього місяця
  const cap = capitalByMonth();
  const prevEnd = cap.find(c => c.month === addMonths(year + '-01', -1));
  const capYear = cap.filter(c => c.month.slice(0, 4) === year);
  const capital = capYear.length ? { start: prevEnd || capYear[0], startIsPrev: !!prevEnd, end: capYear[capYear.length - 1] } : null;
  if (capital) capital.delta = capital.end.usd - capital.start.usd;

  // звички: сума за рік і «штуки» за середнім чеком із записів у застосунку
  const habits = HABITS.map(hb => {
    const c = cat(hb.id);
    if (!c || c.deleted || c.kind !== 'expense') return null;
    const v = subs[c.id] || 0;
    if (v < 1) return null;
    const own = txAll().filter(t => t.type === 'expense' && t.category === c.id && isApp(t));
    const avgCheck = own.length ? own.reduce((s, t) => s + uahOf(t), 0) / own.length : 0;
    const activeMonths = byMonth.filter(m => all.some(t => t.type === 'expense' && t.category === c.id && t.month === m.month)).length;
    return Object.assign({}, hb, { title: hb.title || c.name, emoji: hb.emoji || c.emoji || '•', unit: hb.unit || TIMES, named: !!hb.title,
      catEmoji: c.emoji, v, perMonth: activeMonths ? v / activeMonths : 0, avgCheck, samples: own.length,
      count: avgCheck > 0 ? Math.round(v / avgCheck) : null });
  }).filter(Boolean);

  // записи із застосунку: дні, серії, рекорди
  const appTx = all.filter(isApp).filter(t => t.date <= today);
  let app = null;
  if (appTx.length) {
    const since = appTx.reduce((a, t) => (t.date < a ? t.date : a), appTx[0].date);
    const end = finished ? year + '-12-31' : today;
    const spend = {}, any = new Set();
    appTx.forEach(t => {
      any.add(t.date);
      if (t.type === 'expense') spend[t.date] = (spend[t.date] || 0) + uahOf(t);
    });
    const heat = [];
    let best = 0, run = 0, noSpend = 0, total = 0;
    for (let d = since; d <= end; d = nextDay(d)) {
      heat.push({ date: d, v: spend[d] || 0 });
      if (any.has(d)) { run++; best = Math.max(best, run); } else run = 0;
      if (!spend[d]) noSpend++;
      total++;
    }
    // поточна серія: рахуємо від сьогодні (або від учора, якщо сьогодні ще нічого)
    let cur = 0;
    if (!finished) {
      let d = any.has(today) ? today : todayStr(new Date(dayOf(today).getTime() - 864e5));
      while (d >= since && any.has(d)) { cur++; const x = dayOf(d); x.setDate(x.getDate() - 1); d = todayStr(x); }
    }
    const spentDays = Object.entries(spend).sort((a, b) => b[1] - a[1]);
    const exps = appTx.filter(t => t.type === 'expense');
    const topTx = exps.length ? exps.reduce((a, b) => (uahOf(b) > uahOf(a) ? b : a)) : null;
    // день тижня: середні витрати на один такий день за період
    const wdSum = Array(7).fill(0), wdCnt = Array(7).fill(0);
    heat.forEach(x => { const w = dayOf(x.date).getDay(); wdSum[w] += x.v; wdCnt[w]++; });
    const wdAvg = wdSum.map((s, i) => (wdCnt[i] ? s / wdCnt[i] : 0));
    const wd = wdAvg.indexOf(Math.max(...wdAvg));
    // найчастіше слово в нотатках
    const words = {};
    appTx.forEach(t => String(t.note || '').toLowerCase().split(/[^\p{L}\p{N}ʼ'’-]+/u).forEach(w => {
      if (w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w)) words[w] = (words[w] || 0) + 1;
    }));
    const wordTop = Object.entries(words).sort((a, b) => b[1] - a[1])[0];
    app = {
      since, end, records: appTx.length, days: any.size, total, streak: best, current: cur, noSpendDays: noSpend,
      topDay: spentDays.length ? { date: spentDays[0][0], v: spentDays[0][1] } : null,
      topTx, weekday: wdAvg[wd] > 0 ? { name: WEEKDAYS[wd], v: wdAvg[wd] } : null,
      word: wordTop && wordTop[1] >= 2 ? { word: wordTop[0], n: wordTop[1] } : null,
      perDay: total ? exps.reduce((s, t) => s + uahOf(t), 0) / total : 0, heat,
      // календар — цілими місяцями: дні до першого запису й ті, що ще не настали, — окремо
      cal: (() => {
        const out = [];
        const last = (() => { const [y, m] = end.split('-').map(Number); return todayStr(new Date(y, m, 0)); })();
        for (let d = since.slice(0, 8) + '01'; d <= last; d = nextDay(d)) out.push({ date: d, v: spend[d] || 0, pre: d < since, future: d > end });
        return out;
      })(),
    };
  }

  // події року
  const ev = new Map();
  all.forEach(t => tagsOf(t).forEach(name => {
    const k = name.toLowerCase();
    const e = ev.get(k) || { name, n: 0, expense: 0, first: t.date, last: t.date };
    e.n++;
    if (t.type === 'expense') e.expense += uahOf(t);
    if (t.date < e.first) e.first = t.date;
    if (t.date > e.last) e.last = t.date;
    ev.set(k, e);
  }));

  const imported = all.some(t => t.source === 'import' && t.type === 'expense');
  const firstMonth = byMonth.find(m => m.expense > 0 || m.income > 0);
  const daysElapsed = (() => {
    const from = dayOf(year + '-01-01'), to = finished ? dayOf(year + '-12-31') : dayOf(today);
    return Math.max(1, Math.round((to - from) / 864e5) + 1);
  })();
  return {
    year, finished, today, months, byMonth, expense, income, diff: income - expense, saved: income > 0 ? (income - expense) / income : null,
    perDay: expense / daysElapsed, maxMonth, minMonth, avgMonth, groups: sorted(groups), subs: sorted(subs),
    incomeBy: sorted(incomeBy), incomeUsd, grew, fell, h1, h2, exchanges, capital, habits, app,
    events: [...ev.values()].sort((a, b) => b.expense - a.expense), imported, firstMonth: firstMonth ? firstMonth.month : null,
    empty: !all.length,
  };
}

export const catName = id => { const c = cat(id); return c ? c.name : 'Без категорії'; };
