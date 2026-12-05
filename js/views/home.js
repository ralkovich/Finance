// Головна: зверху завжди витрати за місяць зі смугою, нижче — віджети профілю (набір і порядок у налаштуваннях).
import { h, icon, money, monthOf, todayStr, monthTitle } from '../util.js';
import { state, monthTotals, txOfMonth, emit, setPref } from '../store.js';
import { spendIndex, vsAverage, pickTotal, avgBadge } from '../insights.js';
import { syncChip, sel, openMonthSheet } from './common.js';
import { openRecords } from './records.js';
import { renderWidgets } from './widgets.js';
import { toast } from '../ui.js';
import { activeEventBar } from './events.js';

const pct = v => Math.round(v * 100) + '%';

export function renderHome() {
  const month = sel.month;
  const current = monthOf(todayStr());
  const t = monthTotals(month);
  const list = txOfMonth(month);

  const head = h('div', { class: 'topbar' },
    h('button', { class: 'title-btn', 'aria-label': 'Обрати місяць, зараз ' + monthTitle(month),
      onclick: () => openMonthSheet(month, m => { sel.month = m; window.scrollTo(0, 0); emit(); }) },
      monthTitle(month), icon('down2')),
    h('div', { class: 'topbar-r' }, syncChip(),
      h('button', { class: 'icon-btn', 'aria-label': 'Пошук по записах', onclick: () => openRecords({}, '#/') }, icon('search'))));

  return h('main', { class: 'screen stack' }, head, warnBar(), hero(month, current, t), month === current ? activeEventBar() : null, renderWidgets(month, current),
    !list.length && month !== current ? h('div', { class: 'empty' }, h('strong', null, 'Записів немає'), 'За цей місяць даних немає.') : null,
    h('button', { class: 'btn', onclick: () => openRecords({ period: month }, '#/') }, icon('search'), 'Усі записи й пошук'));
}

/** Дані під загрозою: не зберігаються на пристрої або таблиця не прийняла записи. Тап — у налаштування. */
function warnBar() {
  const msg = state.storage.error
    ? 'Дані не зберігаються на пристрої'
    : state.rejected.length ? 'Таблиця не прийняла записів: ' + state.rejected.length : '';
  if (!msg) return null;
  return h('a', { class: 'warn-bar', href: '#/settings', role: 'alert' }, h('span', { 'aria-hidden': 'true' }, '⚠️'), h('span', null, msg), icon('chev'));
}

/**
 * Довге натискання на суму — «Сховати суми» (для показу застосунку іншим). Лише вмикає: показати суми знову
 * можна тільки в налаштуваннях (з PIN-кодом — після PIN-коду), щоб їх не відкрив будь-хто, хто тримає телефон.
 */
function holdToHide(el) {
  let t = null;
  const stop = () => { clearTimeout(t); t = null; };
  el.addEventListener('pointerdown', () => {
    stop();
    t = setTimeout(() => {
      t = null;
      if (navigator.vibrate) navigator.vibrate(30);
      if (state.prefs.hideAmounts) { toast('Показати суми — Налаштування → «Сховати суми»'); return; }
      setPref('hideAmounts', true);
      toast('Суми сховано. Показати — в Налаштуваннях');
      emit();
    }, 650);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(e => el.addEventListener(e, stop));
  el.addEventListener('contextmenu', e => e.preventDefault());
  return el;
}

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
    h('div', { class: 'label' }, 'Витрачено за місяць', state.prefs.hideAmounts ? h('span', { class: 'masked-tag' }, ' · суми сховано') : null),
    holdToHide(h('div', { class: 'big' + (Math.round(t.expense) >= 10000000 ? ' long' : ''), title: 'Утримайте, щоб сховати суми' }, money(t.expense, 'UAH', { decimals: 0, dim: true }))),
    h('div', { class: 'line' },
      b ? h('span', { class: 'vs ' + chCls }, h('b', { class: 'num', style: 'color:inherit' }, b.short), b.long.slice(b.short.length)) : null,
      h('span', null, 'Дохід ', h('b', null, money(t.income, 'UAH', { decimals: 0 })))),
    share != null ? [
      h('div', { class: 'bar', role: 'img', 'aria-label': 'Витрати — ' + pct(share) + ' від доходу' },
        h('i', { style: 'width:' + Math.min(100, Math.round(share * 100)) + '%;background:' + (over ? 'var(--neg)' : 'var(--hl)') })),
      h('div', { class: 'cap' },
        h('span', null, over ? 'Перевитрата ' : 'Залишилось ', h('b', null, money(Math.abs(diff), 'UAH', { decimals: 0 }))),
        h('span', null, 'Від доходу ', h('b', null, pct(share))))]
    : cmp.avg > 0 ? usualBar(t.expense, cmp.avg) : null);
}

/** Доходу за місяць ще немає — смуга до звичного місяця, щоб прогрес був видно завжди. */
function usualBar(spent, avg) {
  const r = spent / avg;
  return [
    h('div', { class: 'bar', role: 'img', 'aria-label': 'Витрати — ' + pct(r) + ' від звичного місяця' },
      h('i', { style: 'width:' + Math.min(100, Math.round(r * 100)) + '%;background:' + (r > 1 ? 'var(--neg)' : 'var(--hl)') })),
    h('div', { class: 'cap' },
      h('span', null, 'Звичний місяць ', h('b', null, money(avg, 'UAH', { decimals: 0 }))),
      h('span', null, r > 1 ? 'Понад звичне ' : 'До звичного ', h('b', null, money(Math.abs(avg - spent), 'UAH', { decimals: 0 }))))];
}
