// Події (теги): список «Події», звіт по події, вибір події при введенні запису.
// Маршрути: #/events — усі події; #/events/<назва> — звіт.
import { h, icon, money, shortDate, dayLabel, MONTHS_GEN } from '../util.js';
import { emit, uahOf, cat, topOf, latestRate } from '../store.js';
import { eventList, eventTx, activeEvent, setActiveEvent, renameEvent, normTag } from '../events.js';
import { navbar, txItem, plural, toggleRow } from './common.js';
import { sheet, ask, toast } from '../ui.js';
import { openEntry } from './entry.js';
import { openRecords } from './records.js';
import { ring } from './spend.js';
import { colorOf, REST_COLOR } from '../theme.js';

export const eventHash = name => '#/events/' + encodeURIComponent(name);
let backFrom = '#/analytics';
const BACK_LABEL = { '#/': 'Головна', '#/analytics': 'Аналітика' };

/** «5 – 12 грудня», «28 грудня – 3 січня 2027», «5 грудня». */
export function dateRange(a, b) {
  if (!a) return '';
  if (!b || a === b) return shortDate(a);
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  const nowY = new Date().getFullYear();
  if (ya === yb && ma === mb) return da + ' – ' + db + ' ' + MONTHS_GEN[mb - 1] + (yb !== nowY ? ' ' + yb : '');
  if (ya === yb) return da + ' ' + MONTHS_GEN[ma - 1] + ' – ' + db + ' ' + MONTHS_GEN[mb - 1] + (yb !== nowY ? ' ' + yb : '');
  return shortDate(a) + (ya === nowY ? ' ' + ya : '') + ' – ' + shortDate(b) + (yb === nowY ? ' ' + yb : '');
}
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5) + 1;

/** Шторка вибору події: пошук і створення нової в одному полі. onPick('') — без події. */
export function openEventPicker(current, onPick) {
  let q = '';
  const input = h('input', { type: 'text', placeholder: 'Нова подія або пошук', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done',
    'aria-label': 'Назва події', oninput: e => { q = e.target.value; draw(); },
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); create(); } } });
  const s = sheet({ title: 'Подія', sub: [h('label', { class: 'search' }, icon('tag'), input)] });
  const pick = name => { s.close(); onPick(name); };
  const cur = String(current || '').toLowerCase();
  const check = on => (on ? h('span', { role: 'img', 'aria-label': 'Обрано', style: 'display:contents' }, icon('check')) : h('span'));
  function create() {
    const name = normTag(q);
    if (!name) return;
    const same = eventList().find(e => e.name.toLowerCase() === name.toLowerCase());
    pick(same ? same.name : name);
  }
  function draw() {
    const list = eventList();
    const nq = normTag(q).toLowerCase();
    const shown = nq ? list.filter(e => e.name.toLowerCase().includes(nq)) : list;
    const exact = list.some(e => e.name.toLowerCase() === nq);
    const act = activeEvent().toLowerCase();
    const rows = [];
    if (nq && !exact) {
      rows.push(h('button', { class: 'pick-row new-ev', onclick: create },
        h('span', { class: 'e', 'aria-hidden': 'true' }, '＋'),
        h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, 'Нова подія «' + normTag(q) + '»')), h('span')));
    }
    if (!nq) {
      rows.push(h('button', { class: 'pick-row', onclick: () => pick('') },
        h('span', { class: 'e', 'aria-hidden': 'true' }, '–'),
        h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, 'Без події')), check(!cur)));
    }
    shown.forEach(e => rows.push(h('button', { class: 'pick-row', onclick: () => pick(e.name) },
      h('span', { class: 'e', 'aria-hidden': 'true' }, icon('tag')),
      h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, e.name),
        h('span', { class: 'pick-val' }, e.name.toLowerCase() === act ? 'активна' : dateRange(e.first, e.last))),
      check(e.name.toLowerCase() === cur))));
    const out = [h('div', { class: 'group' }, rows)];
    if (!list.length && !nq) {
      out.push(h('p', { class: 'hint', style: 'margin-top:12px' },
        'Подія об’єднує записи навколо однієї справи: розпис, поїздка, ремонт. Впишіть назву вгорі — і запис потрапить у звіт цієї події.'));
    }
    s.body.replaceChildren(...out);
  }
  draw();
  // подій ще немає — одразу клавіатура; інакше людина швидше обере зі списку
  if (!eventList().length) setTimeout(() => input.focus(), 60);
}

/** «Почати подію»: назва → подія стає активною, відкривається її екран. */
function startEvent() {
  const input = h('input', { type: 'text', class: 'field-in', placeholder: 'Напр. ✈️ Відпустка', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Назва події',
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); go(); } } });
  const s = sheet({ title: 'Нова подія' });
  function go() {
    const name = normTag(input.value);
    if (!name) { input.focus(); return; }
    const same = eventList().find(e => e.name.toLowerCase() === name.toLowerCase());
    s.close();
    setActiveEvent(same ? same.name : name);
    location.hash = eventHash(same ? same.name : name);
  }
  s.body.append(
    h('label', { class: 'search', style: 'margin-bottom:12px' }, icon('tag'), input),
    h('p', { class: 'muted', style: 'margin:0 0 16px;font-size:14px;line-height:1.45' },
      'Подія стане активною: усі нові записи — і в Кирила, і в Олени — отримають її самі, поки її не вимкнете. Окремий запис можна прибрати з події на екрані введення.'),
    h('button', { class: 'btn btn-primary', style: 'width:100%', onclick: go }, 'Почати подію'));
  setTimeout(() => input.focus(), 60);
}

export function setEventsBack(from) { backFrom = from || '#/analytics'; }

export function renderEvents(parts) {
  if (parts[0]) return renderEvent(parts[0]);
  const list = eventList();
  const act = activeEvent();
  const rows = list.map(e => h('a', { class: 'ev-row', href: eventHash(e.name) },
    h('span', { class: 'ev-ic', 'aria-hidden': 'true' }, icon('tag')),
    h('span', { class: 'ev-main' }, h('span', { class: 'ev-name' }, e.name,
      e.name.toLowerCase() === act.toLowerCase() ? h('span', { class: 'ev-badge' }, 'активна') : null),
      h('span', { class: 'ev-sub' }, dateRange(e.first, e.last) + ' · ' + e.n + ' ' + plural(e.n, 'запис', 'записи', 'записів'))),
    h('span', { class: 'ev-am' }, money(e.expense, 'UAH', { decimals: 0 }), e.income > 0.5 ? h('small', { class: 'pos' }, money(e.income, 'UAH', { sign: '+', decimals: 0 })) : null),
    icon('chev')));
  if (act && !list.some(e => e.name.toLowerCase() === act.toLowerCase())) {
    rows.unshift(h('a', { class: 'ev-row', href: eventHash(act) },
      h('span', { class: 'ev-ic', 'aria-hidden': 'true' }, icon('tag')),
      h('span', { class: 'ev-main' }, h('span', { class: 'ev-name' }, act, h('span', { class: 'ev-badge' }, 'активна')),
        h('span', { class: 'ev-sub' }, 'записів ще немає')),
      h('span', { class: 'ev-am' }, money(0, 'UAH', { decimals: 0 })), icon('chev')));
  }
  return h('main', { class: 'screen stack' },
    navbar(backFrom, BACK_LABEL[backFrom] || 'Назад', 'Події'),
    rows.length ? h('div', { class: 'listcard ev-list' }, rows)
      : h('div', { class: 'empty' }, h('strong', null, 'Подій ще немає'),
        'Подія збирає записи однієї справи — розпис, поїздку, ремонт — в окремий звіт. Додайте її кнопкою нижче або на екрані введення: «Подія» біля нотатки.'),
    h('button', { class: 'btn ev-start', onclick: startEvent }, icon('plus'), 'Почати подію'),
    h('p', { class: 'hint' }, 'Події видно й у таблиці: розділ «Події» внизу листа «Зведення» за рік.'));
}

function renderEvent(name) {
  const list = eventTx(name);
  const known = eventList().find(e => e.name.toLowerCase() === name.toLowerCase());
  const title = known ? known.name : name;
  const act = activeEvent().toLowerCase() === title.toLowerCase();
  const exp = list.filter(t => t.type === 'expense');
  const spent = exp.reduce((s, t) => s + uahOf(t), 0);
  const got = list.filter(t => t.type === 'income').reduce((s, t) => s + uahOf(t), 0);
  const rate = latestRate();
  const first = list.length ? list[list.length - 1].date : '';
  const last = list.length ? list[0].date : '';

  // групи витрат
  const by = {};
  exp.forEach(t => { const top = topOf(t.category); const id = top ? top.id : '_none'; by[id] = (by[id] || 0) + uahOf(t); });
  const groups = Object.entries(by).filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]);
  const segs = groups.map(([id, v]) => ({ id, v, color: id === '_none' ? REST_COLOR() : colorOf(cat(id)) }));
  const pc = v => (spent > 0 ? Math.round(v / spent * 100) + '%' : '');

  const hero = h('section', { class: 'hero ev-hero' },
    h('div', { class: 'label' }, 'Витрачено на подію'),
    h('div', { class: 'big' }, money(spent, 'UAH', { decimals: 0, dim: true })),
    h('div', { class: 'line' },
      h('span', null, rate ? ['≈ ', money(spent / rate, 'USD', { decimals: 0 })] : null),
      got > 0.5 ? h('span', null, 'Дохід ', h('b', { class: 'pos' }, money(got, 'UAH', { decimals: 0 }))) : null),
    list.length ? h('div', { class: 'cap', style: 'margin-top:10px' },
      h('span', null, dateRange(first, last) + (first !== last ? ' · ' + days(first, last) + ' ' + plural(days(first, last), 'день', 'дні', 'днів') : '')),
      h('span', null, list.length + ' ' + plural(list.length, 'запис', 'записи', 'записів'))) : null);

  const actCard = h('section', { class: 'card', style: 'padding:0' },
    toggleRow('Позначати нові записи', act, on => { setActiveEvent(on ? title : ''); toast(on ? 'Нові записи отримуватимуть подію «' + title + '»' : 'Подію вимкнено'); }),
    h('p', { class: 'hint', style: 'margin:0;padding:0 16px 14px' }, act
      ? 'Увімкнено для всіх: кожен новий запис — і в Кирила, і в Олени — отримує цю подію. Вимкніть, коли подія скінчиться.'
      : 'Увімкніть на час поїздки — і не доведеться обирати подію в кожному записі.'));

  const structure = groups.length ? h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, 'На що пішло')),
    h('div', { class: 'ev-ring' }, ring(segs, spent, 150, [h('div', { class: 'v' }, money(spent, 'UAH', { decimals: 0, dim: true })), h('div', { class: 'l' }, 'витрачено')], { width: 16 })),
    groups.map(([id, v]) => {
      const c = cat(id);
      return h('button', { class: 'legend tap', onclick: () => openRecords({ tag: title, cat: id === '_none' ? '' : id }, eventHash(title)) },
        h('span', { class: 'sw', style: 'background:' + (id === '_none' ? REST_COLOR() : colorOf(c)), 'aria-hidden': 'true' }),
        h('span', { class: 'nm' }, c ? (c.emoji ? c.emoji + ' ' : '') + c.name : 'Без категорії'), h('span', { class: 'pc' }, pc(v)),
        h('span', { class: 'am' }, money(v, 'UAH', { decimals: 0 })));
    })) : null;

  const byDay = new Map();
  list.forEach(t => { if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); });
  const daysList = [...byDay.entries()].map(([date, items]) => {
    const s = items.filter(x => x.type === 'expense').reduce((a, x) => a + uahOf(x), 0);
    return h('section', null,
      h('div', { class: 'sec-head' }, h('h2', null, dayLabel(date)), s ? h('span', { class: 'link', style: 'font-variant-numeric:tabular-nums' }, money(s, 'UAH', { sign: '−', decimals: 0 })) : null),
      h('div', { class: 'listcard' }, items.map(x => txItem(x, () => openEntry({ id: x.id })))));
  });

  async function rename() {
    const input = h('input', { type: 'text', value: title, maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Нова назва події' });
    const s = sheet({ title: 'Перейменувати подію' });
    const go = () => {
      const next = normTag(input.value);
      if (!next || next === title) { s.close(); return; }
      s.close();
      const n = renameEvent(title, next);
      toast('Перейменовано' + (n ? ' в ' + n + ' ' + plural(n, 'записі', 'записах', 'записах') : ''));
      history.replaceState(null, '', eventHash(next));
      emit();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    s.body.append(h('label', { class: 'search', style: 'margin-bottom:12px' }, icon('tag'), input),
      h('button', { class: 'btn btn-primary', style: 'width:100%', onclick: go }, 'Зберегти'));
    setTimeout(() => input.focus(), 60);
  }
  async function drop() {
    const ok = await ask('Прибрати подію?', 'Записи лишаться, просто без позначки «' + title + '» (' + list.length + ' ' + plural(list.length, 'запис', 'записи', 'записів') + ').', 'Прибрати подію', true);
    if (!ok) return;
    if (list.length) renameEvent(title, ''); else setActiveEvent('');
    toast('Подію прибрано');
    location.hash = '#/events';
  }

  return h('main', { class: 'screen stack' },
    navbar('#/events', 'Події', title),
    hero, actCard, structure,
    list.length ? daysList : h('div', { class: 'empty' }, h('strong', null, 'Записів ще немає'),
      act ? 'Нові записи потраплятимуть сюди самі.' : 'Оберіть цю подію на екрані введення: «Подія» біля нотатки.'),
    list.length ? h('button', { class: 'btn', onclick: () => openRecords({ tag: title }, eventHash(title)) }, icon('search'), 'Шукати серед записів події') : null,
    h('div', { class: 'ev-actions' },
      h('button', { class: 'btn btn-ghost', onclick: rename }, 'Перейменувати'),
      h('button', { class: 'btn btn-ghost danger', onclick: drop }, 'Прибрати подію')));
}

/** Рядок на головній, поки подія активна: щоб не забути вимкнути. */
export function activeEventBar() {
  const name = activeEvent();
  if (!name) return null;
  const e = eventList().find(x => x.name.toLowerCase() === name.toLowerCase());
  return h('a', { class: 'ev-bar', href: eventHash(e ? e.name : name), onclick: () => { backFrom = '#/'; } },
    icon('tag'), h('span', { class: 'ev-bar-t' }, 'Подія: ', h('b', null, e ? e.name : name)),
    h('span', { class: 'ev-bar-v' }, e && e.expense ? money(e.expense, 'UAH', { sign: '−', decimals: 0 }) : 'нові записи — сюди'), icon('chev'));
}
