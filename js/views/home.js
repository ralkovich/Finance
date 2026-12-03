import { h, icon, fmtMoney, monthOf, todayStr, addMonths, monthTitle, dayLabel } from '../util.js';
import { monthTotals, txOfMonth, monthsWithData, uahOf, emit } from '../store.js';
import { syncChip, txItem } from './common.js';
import { openEntry } from './entry.js';

let month = monthOf(todayStr());
const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
let showImported = false;

export function renderHome() {
  const months = monthsWithData();
  const first = months[0];
  const current = monthOf(todayStr());
  const t = monthTotals(month);
  const diff = t.income - t.expense;
  const list = txOfMonth(month);
  const imported = list.filter(x => x.source === 'import' && /^(Перенесено з таблиці|Залишок на момент переносу)/.test(x.note || ''));
  const regular = list.filter(x => !imported.includes(x));

  const go = n => { month = addMonths(month, n); showImported = false; window.scrollTo(0, 0); emit(); };

  const head = h('div', { class: 'topbar' },
    h('div', { class: 'month-switch' },
      h('button', { 'aria-label': 'Попередній місяць', disabled: month <= first, onclick: () => go(-1) }, icon('left')),
      h('h1', { class: 'title' }, monthTitle(month)),
      h('button', { 'aria-label': 'Наступний місяць', disabled: month >= current, onclick: () => go(1) }, icon('right'))),
    syncChip());

  const ratio = t.income > 0 ? Math.min(1, t.expense / t.income) : (t.expense > 0 ? 1 : 0);
  const summary = h('section', { class: 'summary' },
    h('div', { class: 'label' }, 'Витрачено'),
    h('div', { class: 'big' }, fmtMoney(t.expense)),
    h('div', { class: 'row' },
      h('div', null, h('span', { class: 'label' }, 'Дохід'), h('span', { class: 'num pos' }, fmtMoney(t.income))),
      h('div', null, h('span', { class: 'label' }, diff >= 0 ? 'Залишилось' : 'Перевитрата'), h('span', { class: 'num ' + (diff >= 0 ? '' : 'neg') }, fmtMoney(Math.abs(diff))))),
    t.income > 0 || t.expense > 0
      ? h('div', { class: 'meter', title: 'Частка витрат від доходу' }, h('i', { class: t.expense > t.income ? 'over' : '', style: 'width:' + Math.round(ratio * 100) + '%' }))
      : null);

  const days = [];
  const byDay = new Map();
  regular.forEach(x => { if (!byDay.has(x.date)) byDay.set(x.date, []); byDay.get(x.date).push(x); });
  for (const [date, items] of byDay) {
    const spent = items.filter(x => x.type === 'expense').reduce((a, x) => a + uahOf(x), 0);
    days.push(h('section', { class: 'day' },
      h('div', { class: 'day-head' }, h('span', null, dayLabel(date)), spent ? h('span', { class: 'num' }, '−' + fmtMoney(spent)) : null),
      h('div', { class: 'list' }, items.map(x => txItem(x, () => openEntry({ id: x.id }))))));
  }

  let importBlock = null;
  if (imported.length) {
    importBlock = h('section', { class: 'day' },
      h('div', { class: 'day-head' }, h('span', null, 'Перенесено з таблиці'), h('span', null, 'суми за місяць')),
      h('div', { class: 'list' },
        showImported ? imported.map(x => txItem(x, () => openEntry({ id: x.id }))) : null,
        h('button', { class: 'imported', onclick: () => { showImported = !showImported; emit(); } },
          h('span', null, showImported ? 'Згорнути' : 'Показати ' + imported.length + ' ' + plural(imported.length, 'запис', 'записи', 'записів')), icon(showImported ? 'chev' : 'down'))));
  }

  const empty = !list.length
    ? h('div', { class: 'empty' }, h('strong', null, month === current ? 'Цього місяця ще нічого' : 'Записів немає'),
        month === current ? 'Натисніть жовту кнопку «+», щоб додати першу витрату.' : 'За цей місяць даних немає.')
    : null;

  return h('main', { class: 'screen' }, head, summary, days, importBlock, empty);
}
