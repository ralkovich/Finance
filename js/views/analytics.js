// Аналітика: рейтинг, структура, по місяцях, баланс. Період місяць/рік, валюта ₴/$ за курсом останнього обміну.
import { h, icon, money, fmtNum, monthOf, todayStr, monthTitle, addMonths, MONTHS } from '../util.js';
import { state, setPref, emit, txAll, uahOf, expenseByTop, monthTotals, monthsWithData, latestRate, latestExchangeDate, cat, kidsOf } from '../store.js';
import { colorOf, REST_COLOR } from '../theme.js';
import { syncChip, sel, openMonthSheet, openYearSheet, plural } from './common.js';
import { spendIndex, vsAverage, pickTop, avgBadge, trendHints } from '../insights.js';
import { openRecords } from './records.js';
import { eventList } from '../events.js';
import { setEventsBack } from './events.js';
import { defaultYear } from '../yearstats.js';

const SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const LETTER = ['С', 'Л', 'Б', 'К', 'Т', 'Ч', 'Л', 'С', 'В', 'Ж', 'Л', 'Г'];
const VIEWS = [['rank', 'Рейтинг', 'vRank'], ['ring', 'Структура', 'vRing'], ['cols', 'По місяцях', 'vCols'], ['pairs', 'Баланс', 'vPairs']];
const H = 140;
const expanded = new Set();

const yearMonths = y => Array.from({ length: 12 }, (_, i) => y + '-' + String(i + 1).padStart(2, '0'));
const pct = v => Math.round(v * 100) + '%';
const signPct = v => (v >= 0 ? '+' : '−') + pct(Math.abs(v));

export function renderAnalytics() {
  const an = Object.assign({ view: 'ring', period: 'month', cur: 'UAH' }, state.prefs.an);
  const setAn = patch => { state.prefs.an = Object.assign({}, an, patch); setPref('an', state.prefs.an); emit(); };
  const current = monthOf(todayStr());
  const month = sel.month;
  const year = month.slice(0, 4);
  const isYear = an.period === 'year';
  const usd = an.cur === 'USD';
  const rate = latestRate();
  const ctx = {
    an, setAn, month, year, isYear, current, usd, rate,
    conv: v => (usd ? v / rate : v),
    m: (v, o) => money(usd ? v / rate : v, usd ? 'USD' : 'UAH', Object.assign({ decimals: 0 }, o)),
    months: isYear ? yearMonths(year) : [month],
    name: isYear ? year : monthTitle(month),
    curNote: usd ? ', у доларах за курсом останнього обміну ' + fmtNum(rate, { decimals: 2 }) : '',
    selectMonth: m => {
      if (m > current) return;
      sel.month = m;
      if (isYear) setAn({ period: 'month' }); else emit();
    },
  };

  const pickPeriod = () => isYear
    ? openYearSheet(year, y => { let m = y + '-' + month.slice(5); if (m > current) m = current; sel.month = m; emit(); })
    : openMonthSheet(month, m => { sel.month = m; emit(); });

  const segBtn = (on, label, onclick, aria) => h('button', { 'aria-pressed': on ? 'true' : 'false', 'aria-label': aria || null, onclick }, label);
  const views = { rank, ring, cols, pairs };

  return h('main', { class: 'screen' },
    h('div', { class: 'topbar' }, h('h1', { class: 'title' }, 'Аналітика'),
      h('button', { class: 'pill-btn', 'aria-label': isYear ? 'Обрати рік, зараз ' + year : 'Обрати місяць, зараз ' + monthTitle(month), onclick: pickPeriod },
        isYear ? year : monthTitle(month), icon('down2'))),
    links(),
    h('div', { class: 'an-controls' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Період' },
        segBtn(!isYear, 'Місяць', () => setAn({ period: 'month' })), segBtn(isYear, 'Рік', () => setAn({ period: 'year' }))),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Валюта' },
        segBtn(!usd, '₴', () => setAn({ cur: 'UAH' }), 'Гривні'), segBtn(usd, '$', () => setAn({ cur: 'USD' }), 'Долари'))),
    h('div', { class: 'tiles', role: 'tablist', 'aria-label': 'Вид аналітики' }, VIEWS.map(([id, label, ic]) =>
      h('button', { class: 'tile', role: 'tab', 'aria-selected': an.view === id ? 'true' : 'false', onclick: () => setAn({ view: id }) }, icon(ic), h('span', null, label)))),
    h('section', { class: 'card chart-card', role: 'tabpanel', style: 'margin-top:16px' }, (views[an.view] || ring)(ctx)),
    isYear ? null : hintsCard(month),
    usd ? h('p', { class: 'hint' }, 'Курс ' + fmtNum(rate, { decimals: 2 }) + ' — з останнього обміну' + (latestExchangeDate() ? ' (' + latestExchangeDate().split('-').reverse().join('.') + ')' : '') + '. Новий обмін одразу перерахує суми.') : null);
}

/** «Підсумки року» й «Події» — окремі екрани, вхід звідси. */
function links() {
  const yr = defaultYear();
  const n = eventList().length;
  return h('div', { class: 'an-links' },
    h('a', { class: 'an-link yr-link', href: '#/year/' + yr }, icon('star'), h('span', null, 'Підсумки ' + yr), icon('chev')),
    h('a', { class: 'an-link', href: '#/events', onclick: () => setEventsBack('#/analytics') }, icon('tag'), h('span', null, 'Події'),
      n ? h('span', { class: 'n' }, String(n)) : null, icon('chev')));
}

function hintsCard(month) {
  const hints = trendHints(month, 6);
  if (!hints.length) return null;
  return h('section', { class: 'card hints', style: 'margin-top:16px' },
    h('div', { class: 'card-head' }, h('h2', null, 'Що помітно'), h('span', { class: 'muted', style: 'font-size:13px' }, 'проти звичного місяця')),
    hints.map(x => hintRow(x, month)));
}

function hintRow(x, month) {
  return h('button', { class: 'hint-row', onclick: () => openRecords({ cat: x.catId, period: month || '' }, location.hash || '#/analytics') },
    h('span', { class: 'emo', 'aria-hidden': 'true' }, x.emoji),
    h('span', { class: 'tx' }, x.text, x.sub ? h('small', null, x.sub) : null),
    h('span', { class: 'amt ' + x.cls }, money(Math.abs(x.diff), 'UAH', { decimals: 0, sign: x.diff > 0 ? '+' : '−' })));
}

function emptyNote(text) { return h('div', { class: 'empty', style: 'padding:28px 8px 12px' }, text); }

function sortedGroups(months) {
  const by = expenseByTop(months);
  const rows = Object.entries(by).filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]);
  return { rows, total: rows.reduce((s, r) => s + r[1], 0) };
}
const groupName = id => { const c = cat(id); return c ? c.name : 'Без категорії'; };
const groupLabel = id => { const c = cat(id); return c ? (c.emoji ? c.emoji + ' ' : '') + c.name : 'Без категорії'; };

// ── Рейтинг ──
// Поточний місяць: смужка — скільки вже витрачено від звичного місяця (до 100%), понад 2× — «у N разів».
// Минулі місяці: зміна до середнього за 12 місяців, понад +300% — «×N». Рідкісні категорії — «нерегулярна».
function rank(x) {
  const { rows, total } = sortedGroups(x.months);
  const live = !x.isYear && x.month === x.current;
  const head = [h('h2', null, 'Рейтинг категорій'),
    h('div', { class: 'cap' }, x.name + (x.isYear ? ', частка кожної групи' : live ? ': смужка — скільки вже витрачено від звичного місяця' : ' і зміна до середнього за 12 місяців') + x.curNote)];
  if (!rows.length) return [head, emptyNote('За цей період витрат немає.')];
  const idx = x.isYear ? null : spendIndex();
  const byCat = {};
  const set = new Set(x.months);
  txAll().forEach(t => { if (t.type === 'expense' && set.has(t.month)) byCat[t.category] = (byCat[t.category] || 0) + uahOf(t); });
  const max = rows[0][1];
  const period = x.isYear ? x.year : x.month;
  return [head, h('div', { style: 'margin-top:8px' }, rows.map(([id, v]) => {
    const c = cat(id);
    let delta = pct(v / total), cls = '', fill = v / max, title = null, track = false;
    if (!x.isYear) {
      const b = avgBadge(vsAverage(idx, x.month, pickTop(id)), live);
      delta = b ? b.short : ''; cls = b ? b.cls : ''; title = b ? b.long : null;
      if (live) { fill = b && b.fill != null ? b.fill : 0; track = true; }
    }
    const kids = c ? kidsOf(id).map(k => [k, byCat[k.id] || 0]).filter(([, a]) => a > 0.004).sort((a, b) => b[1] - a[1]) : [];
    if (c && byCat[id] > 0.004 && kids.length) kids.push([{ id, name: 'Без підкатегорії', emoji: '' }, byCat[id]]);
    const open = expanded.has(id);
    return h('div', { class: 'rank' + (track ? ' live' : '') },
      h('button', { class: 'rank-btn', 'aria-expanded': kids.length ? (open ? 'true' : 'false') : null, 'aria-label': groupName(id) + (title ? ', ' + title : ''),
        onclick: kids.length ? () => { if (open) expanded.delete(id); else expanded.add(id); emit(); } : () => openRecords({ cat: id, period, type: 'expense' }, '#/analytics') },
        h('span', { class: 'top' }, h('span', { class: 'nm' }, groupLabel(id)), h('span', { class: 'amt' }, x.m(v))),
        h('span', { class: 'bot' },
          h('span', { class: 'bar' }, h('i', { style: 'width:' + (fill > 0 ? Math.max(2, Math.round(fill * 100)) : 0) + '%;background:' + colorOf(c) })),
          h('span', { class: 'delta ' + cls, title }, delta))),
      open ? h('div', { class: 'kids' }, kids.map(([k, a]) => h('button', { class: 'kid', onclick: () => openRecords({ cat: k.id, period, type: 'expense' }, '#/analytics'), 'aria-label': k.name + ': усі записи' },
        h('span', { class: 'nm' }, (k.emoji ? k.emoji + ' ' : '') + k.name), h('span', { class: 'pc' }, pct(a / v)), h('span', { class: 'am' }, x.m(a))))) : null);
  }))];
}

// ── Структура ──
function ring(x) {
  const { rows, total } = sortedGroups(x.months);
  const head = [h('h2', null, 'Структура витрат'), h('div', { class: 'cap' }, x.name + ', частка кожної групи' + x.curNote)];
  if (!rows.length) return [head, emptyNote('За цей період витрат немає.')];
  let segs = rows.map(([id, v]) => ({ id, label: groupName(id), v, color: colorOf(cat(id)) }));
  if (segs.length > 7) {
    const rest = segs.slice(6);
    segs = segs.slice(0, 6).concat([{ label: 'Решта ' + rest.length + ' ' + plural(rest.length, 'група', 'групи', 'груп'), v: rest.reduce((s, r) => s + r.v, 0), color: REST_COLOR() }]);
  }
  const R = 80, C = 2 * Math.PI * R, gap = segs.length > 1 ? 3 : 0;
  let acc = 0;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '196'); svg.setAttribute('height', '196'); svg.setAttribute('viewBox', '0 0 196 196');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Кільцева діаграма: ' + segs.map(s => s.label + ' ' + pct(s.v / total)).join(', '));
  segs.forEach(s => {
    const len = s.v / total * C;
    const el = document.createElementNS(NS, 'circle');
    el.setAttribute('cx', '98'); el.setAttribute('cy', '98'); el.setAttribute('r', String(R));
    el.setAttribute('fill', 'none'); el.setAttribute('stroke', s.color); el.setAttribute('stroke-width', '18');
    el.setAttribute('stroke-dasharray', Math.max(0.5, len - gap).toFixed(2) + ' ' + C.toFixed(2));
    el.setAttribute('stroke-dashoffset', (-acc).toFixed(2));
    svg.append(el);
    acc += len;
  });
  return [head,
    h('div', { class: 'ring-wrap' }, svg,
      h('div', { class: 'ring-mid' }, h('div', { class: 'v' }, x.m(total, { dim: true })), h('div', { class: 'l' }, 'витрачено'))),
    // 0.5: група в легенді клікабельна — відкриває «Усі записи» з цією групою за період
    segs.map(s => h(s.id ? 'button' : 'div', { class: 'legend' + (s.id ? ' tap' : ''),
      onclick: s.id ? () => openRecords({ cat: s.id === '_none' ? '' : s.id, period: x.isYear ? x.year : x.month }, '#/analytics') : null },
      h('span', { class: 'sw', style: 'background:' + s.color, 'aria-hidden': 'true' }),
      h('span', { class: 'nm' }, s.label), h('span', { class: 'pc' }, pct(s.v / total)), h('span', { class: 'am' }, x.m(s.v))))];
}

// ── По місяцях ──
function cols(x) {
  const ms = yearMonths(x.year);
  const vals = ms.map(m => monthTotals(m).expense);
  const withData = vals.filter(v => v > 0);
  const avg = withData.length ? withData.reduce((a, b) => a + b, 0) / withData.length : 0;
  const max = Math.max(1, ...vals);
  const iSel = ms.indexOf(x.month);
  const big = x.isYear ? vals.reduce((a, b) => a + b, 0) : vals[iSel] || 0;
  const avgPx = Math.round(avg / max * H);
  return [
    h('h2', null, x.isYear ? 'Рік по місяцях' : 'Витрати по місяцях'),
    h('div', { class: 'cap' }, (x.isYear ? 'Натисніть місяць, щоб відкрити його' : 'Обраний місяць підсвічено, натисніть інший') + x.curNote),
    h('div', { class: 'chart-big' }, h('span', { class: 'v' }, x.m(big, { dim: true })),
      h('span', { class: 'l' }, x.isYear ? 'за ' + x.year : MONTHS[Number(x.month.slice(5)) - 1].toLowerCase())),
    h('div', { class: 'cols' },
      avg > 0 ? h('div', { class: 'avg', style: 'bottom:' + avgPx + 'px', 'aria-hidden': 'true' }) : null,
      ms.map((m, i) => {
        const v = vals[i];
        const on = !x.isYear && i === iSel;
        return h('button', { class: 'c', disabled: m > x.current, 'aria-pressed': on ? 'true' : 'false',
          'aria-label': MONTHS[i] + ': ' + (v ? fmtNum(Math.round(x.conv(v))) + (x.usd ? ' доларів' : ' гривень') : 'немає даних'),
          style: 'height:' + (v ? Math.max(3, Math.round(v / max * H)) : 2) + 'px;background:' + (on ? 'var(--hl)' : v ? 'var(--tx3)' : 'var(--sf2)'),
          onclick: () => x.selectMonth(m) });
      })),
    h('div', { class: 'col-labels', 'aria-hidden': 'true' }, ms.map((m, i) => h('span', { class: !x.isYear && i === iSel ? 'on' : '' }, LETTER[i]))),
    avg > 0 ? h('div', { class: 'keyline' }, h('span', null, h('i', { class: 'dash' }), 'Середнє за місяць у ' + x.year + ': ', h('b', { class: 'kv' }, x.m(avg)))) : null];
}

// ── Баланс: доходи й витрати ──
function pairs(x) {
  const ms = x.isYear ? yearMonths(x.year) : [-5, -4, -3, -2, -1, 0].map(n => addMonths(x.month, n));
  const data = ms.map(m => monthTotals(m));
  const max = Math.max(1, ...data.map(d => Math.max(d.income, d.expense)));
  const fmtK = v => {
    const c = x.conv(v), a = Math.abs(c);
    const s = a >= 1000 ? (a / 1000).toFixed(a >= 100000 ? 0 : 1).replace('.', ',') + 'k' : String(Math.round(a));
    return (c >= 0 ? '+' : '−') + s;
  };
  const sum = x.isYear
    ? data.reduce((s, d) => ({ income: s.income + d.income, expense: s.expense + d.expense }), { income: 0, expense: 0 })
    : data[data.length - 1];
  const diff = sum.income - sum.expense;
  const mi = m => Number(m.slice(5)) - 1;
  return [
    h('h2', null, 'Доходи й витрати'),
    h('div', { class: 'cap' }, (x.isYear ? x.year + ' по місяцях' : SHORT[mi(ms[0])] + (ms[0].slice(0, 4) !== ms[5].slice(0, 4) ? ' ' + ms[0].slice(0, 4) : '') + ' – ' + SHORT[mi(ms[5])] + (ms[0].slice(0, 4) !== ms[5].slice(0, 4) ? ' ' + ms[5].slice(0, 4) : '') + ', різниця під кожним місяцем') + x.curNote),
    h('div', { class: 'keyline' }, h('span', null, h('i', { style: 'background:var(--pos)' }), 'Дохід'), h('span', null, h('i', { style: 'background:var(--exp)' }), 'Витрати')),
    h('div', { class: 'pairs' + (x.isYear ? ' dense' : '') }, ms.map((m, i) => {
      const d = data[i];
      return h('button', { class: 'p', disabled: m > x.current, 'aria-label': MONTHS[mi(m)] + ': дохід ' + fmtNum(Math.round(x.conv(d.income))) + ', витрати ' + fmtNum(Math.round(x.conv(d.expense))), onclick: () => x.selectMonth(m) },
        h('i', { style: 'height:' + (d.income ? Math.max(2, Math.round(d.income / max * H)) : 0) + 'px;background:var(--pos)' }),
        h('i', { style: 'height:' + (d.expense ? Math.max(2, Math.round(d.expense / max * H)) : 0) + 'px;background:var(--exp)' }));
    })),
    h('div', { class: 'pair-labels' + (x.isYear ? ' dense' : ''), 'aria-hidden': 'true' }, ms.map((m, i) => {
      const d = data[i];
      const has = d.income || d.expense;
      return h('div', { class: !x.isYear && m === x.month ? 'on' : '' },
        h('div', null, x.isYear ? LETTER[mi(m)] : SHORT[mi(m)]),
        !x.isYear && has ? h('div', { class: 'df ' + (d.income - d.expense >= 0 ? 'pos' : 'neg') }, fmtK(d.income - d.expense)) : null);
    })),
    h('div', { class: 'stats3' },
      h('div', null, h('span', null, 'Дохід'), h('b', null, x.m(sum.income))),
      h('div', null, h('span', null, 'Витрати'), h('b', null, x.m(sum.expense))),
      h('div', null, h('span', null, x.isYear ? 'Різниця за рік' : 'Різниця, ' + SHORT[mi(x.month)]), h('b', { class: diff >= 0 ? 'pos' : 'neg' }, x.m(diff, { sign: diff >= 0 ? '+' : '' }))))];
}
