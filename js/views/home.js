// Головна: сума за місяць, найбільші категорії, записи по днях.
import { h, icon, money, monthOf, todayStr, monthTitle, dayLabel } from '../util.js';
import { state, monthTotals, txOfMonth, uahOf, emit, expenseByTop, cat, setPref } from '../store.js';
import { spendIndex, vsAverage, pickTotal, avgBadge, trendHints } from '../insights.js';
import { colorOf } from '../theme.js';
import { syncChip, txItem, sel, openMonthSheet, plural } from './common.js';
import { openEntry } from './entry.js';
import { openRecords } from './records.js';

let showImported = false;
const isImportAgg = x => x.source === 'import' && /^(Перенесено з таблиці|Залишок на момент переносу)/.test(x.note || '');
const pct = v => Math.round(v * 100) + '%';

export function renderHome() {
  const month = sel.month;
  const current = monthOf(todayStr());
  const t = monthTotals(month);
  const list = txOfMonth(month);
  const imported = list.filter(isImportAgg);
  const regular = list.filter(x => !isImportAgg(x));

  const head = h('div', { class: 'topbar' },
    h('button', { class: 'title-btn', 'aria-label': 'Обрати місяць, зараз ' + monthTitle(month),
      onclick: () => openMonthSheet(month, m => { sel.month = m; showImported = false; window.scrollTo(0, 0); emit(); }) },
      monthTitle(month), icon('down2')),
    h('div', { class: 'topbar-r' }, syncChip(),
      h('button', { class: 'icon-btn', 'aria-label': 'Пошук по записах', onclick: () => openRecords({}, '#/') }, icon('search'))));

  return h('main', { class: 'screen stack' }, head, hero(month, current, t), topCard(month, t), hintsCard(month), days(month, current, regular), importedBlock(imported),
    !list.length && month !== current ? h('div', { class: 'empty' }, h('strong', null, 'Записів немає'), 'За цей місяць даних немає.') : null,
    h('button', { class: 'btn', onclick: () => openRecords({ period: month }, '#/') }, icon('search'), 'Усі записи й пошук'));
}

/** Дві найпомітніші підказки місяця; решта — в аналітиці. */
function hintsCard(month) {
  const hints = trendHints(month, 2);
  if (!hints.length) return null;
  return h('section', { class: 'card hints' },
    h('div', { class: 'card-head' }, h('h2', null, 'Що помітно'), h('a', { href: '#/analytics', onclick: goRank }, 'Аналітика')),
    hints.map(hintRow));
}
export function hintRow(x) {
  return h('button', { class: 'hint-row', onclick: () => openRecords({ cat: x.catId, period: sel.month }, location.hash || '#/') },
    h('span', { class: 'emo', 'aria-hidden': 'true' }, x.emoji),
    h('span', { class: 'tx' }, x.text, x.sub ? h('small', null, x.sub) : null),
    h('span', { class: 'amt ' + x.cls }, money(Math.abs(x.diff), 'UAH', { decimals: 0, sign: x.diff > 0 ? '+' : '−' })));
}
const goRank = () => { state.prefs.an = Object.assign({}, state.prefs.an, { view: 'rank', period: 'month' }); setPref('an', state.prefs.an); };

function hero(month, current, t) {
  // поточний місяць: скільки вже від звичного місяця; минулі — зміна до середнього за 12 місяців
  const live = month === current;
  const cmp = vsAverage(spendIndex(), month, pickTotal);
  const b = t.expense > 0 ? avgBadge(cmp, live, { total: true }) : null;
  const r = cmp.ratio;
  const chCls = !b ? '' : live ? (r > 1 ? 'neg' : 'muted') : r - 1 > 0.05 ? 'neg' : r - 1 < -0.05 ? 'pos' : 'muted';
  const diff = t.income - t.expense;
  const over = diff < 0;
  const share = t.income > 0 ? t.expense / t.income : null;
  return h('section', { class: 'hero' },
    h('div', { class: 'label' }, 'Витрачено за місяць'),
    h('div', { class: 'big' + (Math.round(t.expense) >= 10000000 ? ' long' : '') }, money(t.expense, 'UAH', { decimals: 0, dim: true })),
    h('div', { class: 'line' },
      b ? h('span', { class: 'vs ' + chCls }, h('b', { class: 'num', style: 'color:inherit' }, b.short), b.long.slice(b.short.length)) : null,
      h('span', null, 'Дохід ', h('b', null, money(t.income, 'UAH', { decimals: 0 })))),
    share != null ? h('div', { class: 'bar', role: 'img', 'aria-label': 'Витрати — ' + pct(share) + ' від доходу' },
      h('i', { style: 'width:' + Math.min(100, Math.round(share * 100)) + '%;background:' + (over ? 'var(--neg)' : 'var(--hl)') })) : null,
    share != null ? h('div', { class: 'cap' },
      h('span', null, over ? 'Перевитрата ' : 'Залишилось ', h('b', null, money(Math.abs(diff), 'UAH', { decimals: 0 }))),
      h('span', null, 'Від доходу ', h('b', null, pct(share)))) : null);
}

function topCard(month, t) {
  const by = expenseByTop([month]);
  const rows = Object.entries(by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (!rows.length) return null;
  const max = rows[0][1];
  const goAll = goRank;
  return h('section', { class: 'card', style: 'padding:4px 0 6px' },
    h('div', { class: 'card-head' }, h('h2', null, 'Найбільші витрати'), h('a', { href: '#/analytics', onclick: goAll }, 'Усі категорії')),
    rows.map(([id, v]) => {
      const c = cat(id);
      return h('a', { class: 'toprow', href: '#/analytics', onclick: goAll },
        h('span', { class: 'emo', 'aria-hidden': 'true' }, (c && c.emoji) || '🧾'),
        h('span', { style: 'min-width:0' },
          h('span', { class: 'nm' }, c ? c.name : 'Без категорії'),
          h('span', { class: 'bar', style: 'display:block' }, h('i', { style: 'width:' + Math.max(2, Math.round(v / max * 100)) + '%;background:' + colorOf(c) }))),
        h('span', { class: 'amt' }, money(v, 'UAH', { decimals: 0 }), h('small', null, t.expense ? pct(v / t.expense) : '')));
    }));
}

function days(month, current, regular) {
  const today = todayStr();
  const byDay = new Map();
  if (month === current) byDay.set(today, []);
  regular.forEach(x => { if (!byDay.has(x.date)) byDay.set(x.date, []); byDay.get(x.date).push(x); });
  const dates = [...byDay.keys()].sort().reverse();
  return dates.map(date => {
    const items = byDay.get(date);
    const spent = items.filter(x => x.type === 'expense').reduce((a, x) => a + uahOf(x), 0);
    return h('section', null,
      h('div', { class: 'sec-head' }, h('h2', null, dayLabel(date)),
        spent ? h('span', { class: 'link', style: 'font-variant-numeric:tabular-nums' }, money(spent, 'UAH', { sign: '−', decimals: 0 })) : null),
      items.length
        ? h('div', { class: 'listcard' }, items.map(x => txItem(x, () => openEntry({ id: x.id }))))
        : h('button', { class: 'listcard emptyday', onclick: () => openEntry() }, 'Сьогодні ще нічого. Натисніть «+», щоб додати витрату.'));
  });
}

function importedBlock(imported) {
  if (!imported.length) return null;
  return h('section', null,
    h('div', { class: 'sec-head' }, h('h2', null, 'Перенесено з таблиці'), h('span', { class: 'link' }, 'суми за місяць')),
    h('div', { class: 'listcard' },
      showImported ? imported.map(x => txItem(x, () => openEntry({ id: x.id }))) : null,
      h('button', { class: 'more', style: showImported ? '' : 'border-top:0', 'aria-expanded': showImported ? 'true' : 'false', onclick: () => { showImported = !showImported; emit(); } },
        h('span', null, showImported ? 'Згорнути' : 'Показати ' + imported.length + ' ' + plural(imported.length, 'запис', 'записи', 'записів')),
        icon(showImported ? 'up' : 'dn'))));
}
