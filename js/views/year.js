// «Підсумки року» (#/year/<YYYY>): рік у цифрах — витрати й доходи, місяці, куди пішли гроші, що змінилось,
// обмін, капітал, звички, записи в застосунку, події. Логіка — у yearstats.js.
import { h, icon, money, fmtNum, MONTHS, MONTHS_GEN, shortDate, todayStr } from '../util.js';
import { cat, latestRate, latestExchangeDate } from '../store.js';
import { colorOf, REST_COLOR } from '../theme.js';
import { yearStats, yearsWithData, catName } from '../yearstats.js';
import { navbar, plural } from './common.js';
import { choose } from '../ui.js';
import { openRecords } from './records.js';
import { openEntry } from './entry.js';
import { eventHash, dateRange } from './events.js';

const SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const pct = v => (v > 0 && v < 0.01 ? '<1%' : Math.round(v * 100) + '%');
const mName = m => MONTHS[Number(m.slice(5)) - 1];
const label = id => { const c = cat(id); return c ? (c.emoji ? c.emoji + ' ' : '') + c.name : 'Без категорії'; };
const m0 = (v, o) => money(v, 'UAH', Object.assign({ decimals: 0 }, o));

function card(title, sub, ...body) {
  return h('section', { class: 'card yr-card' },
    h('h2', null, title), sub ? h('div', { class: 'cap' }, sub) : null, ...body);
}
const stat = (l, v, s, cls) => h('div', { class: 'yr-stat' + (cls ? ' ' + cls : '') }, h('span', { class: 'l' }, l), h('b', null, v), s ? h('span', { class: 's' }, s) : null);

export function renderYear(parts) {
  const years = yearsWithData();
  const now = todayStr();
  const year = /^\d{4}$/.test(parts[0] || '') ? parts[0] : now.slice(0, 4);
  const s = yearStats(year, now);
  const rate = latestRate();
  const here = '#/year/' + year;
  const pickYear = years.length > 1
    ? h('button', { class: 'pill-btn', 'aria-label': 'Обрати рік, зараз ' + year, onclick: () => choose('Рік', years.map(y => ({ id: y, label: 'Підсумки ' + y })), year, y => { location.hash = '#/year/' + y; }) }, year, icon('down2'))
    : null;
  const head = navbar('#/analytics', 'Аналітика', 'Підсумки ' + year, pickYear);
  if (s.empty) {
    return h('main', { class: 'screen stack' }, head, h('div', { class: 'empty' }, h('strong', null, 'За ' + year + ' записів немає'), 'Підсумки з’являться, щойно будуть записи цього року.'));
  }
  const out = [head];

  // ── герой ──
  const asOf = s.finished ? 'увесь рік' : 'станом на ' + shortDate(now);
  out.push(h('section', { class: 'yr-hero' },
    h('div', { class: 'label' }, 'Витратили за рік · ' + asOf),
    h('div', { class: 'big' }, m0(s.expense, { dim: true })),
    h('div', { class: 'line' },
      rate ? h('span', null, '≈ ', h('b', null, money(s.expense / rate, 'USD', { decimals: 0 }))) : null,
      h('span', null, 'у середньому ', h('b', null, m0(s.perDay)), ' на день')),
    h('div', { class: 'yr-trio' },
      stat('Дохід', m0(s.income), null, 'pos'),
      stat(s.diff >= 0 ? 'Залишилось' : 'Перевитрата', m0(Math.abs(s.diff)), s.saved != null && s.diff >= 0 ? pct(s.saved) + ' доходу' : null),
      s.income > 0 ? stat('Витрати', pct(s.expense / s.income), 'від доходу', s.expense > s.income ? 'neg' : '') : null)));

  // ── місяці ──
  const max = Math.max(1, ...s.byMonth.map(m => m.expense));
  const bars = h('div', { class: 'yr-bars', role: 'group', 'aria-label': 'Витрати по місяцях' }, s.byMonth.map((m, i) => {
    const top = s.maxMonth && s.maxMonth.month === m.month, low = s.minMonth && s.minMonth.month === m.month;
    return h('button', { class: 'yb' + (top ? ' top' : low ? ' low' : ''), disabled: m.expense <= 0,
      'aria-label': MONTHS[i] + ': ' + (m.expense > 0 ? fmtNum(Math.round(m.expense)) + ' гривень' : 'немає'),
      onclick: () => openRecords({ period: m.month, type: 'expense' }, here) },
      h('span', { class: 'yb-t' }, h('i', { style: 'height:' + (m.expense > 0 ? Math.max(3, Math.round(m.expense / max * 100)) : 0) + '%' })),
      h('span', { class: 'yb-l' }, SHORT[i]));
  }));
  out.push(card('Рік по місяцях', 'Натисніть місяць — його витрати', bars,
    h('div', { class: 'yr-grid' },
      s.maxMonth ? stat('Найдорожчий', mName(s.maxMonth.month), m0(s.maxMonth.expense), 'neg') : null,
      s.minMonth ? stat('Найощадливіший', mName(s.minMonth.month), m0(s.minMonth.expense), 'pos') : null,
      s.avgMonth ? stat('Звичайний місяць', m0(s.avgMonth), 'середнє за повні місяці') : null,
      s.byMonth.some(m => m.income > 0) ? stat('Найкращий дохід', mName(s.byMonth.reduce((a, b) => (b.income > a.income ? b : a)).month), m0(Math.max(...s.byMonth.map(m => m.income)))) : null)));

  // ── куди пішли гроші ──
  const groups = s.groups.slice(0, 6);
  const gmax = groups.length ? groups[0].v : 1;
  const topSub = s.subs[0];
  out.push(card('Куди пішли гроші', 'Групи за рік, частка від усіх витрат',
    h('div', { class: 'yr-rank' }, groups.map(g => h('button', { class: 'yr-row', onclick: () => openRecords({ cat: g.id === '_none' ? '' : g.id, period: year, type: 'expense' }, here) },
      h('span', { class: 'nm' }, label(g.id)), h('span', { class: 'am' }, m0(g.v)),
      h('span', { class: 'bar' }, h('i', { style: 'width:' + Math.max(2, Math.round(g.v / gmax * 100)) + '%;background:' + (g.id === '_none' ? REST_COLOR() : colorOf(cat(g.id))) })),
      h('span', { class: 'pc' }, pct(g.v / s.expense))))),
    topSub ? h('p', { class: 'yr-note' }, 'Найбільша підкатегорія — ', h('b', null, label(topSub.id)), ': ', m0(topSub.v), ', ', pct(topSub.v / s.expense), ' усіх витрат.') : null));

  // ── що змінилось ──
  if (s.grew.length || s.fell.length) {
    const ch = c => {
      const r = c.ratio;
      const badge = r == null ? 'нове' : r >= 2 ? '×' + fmtNum(Math.round(r * 10) / 10, { decimals: Number.isInteger(Math.round(r * 10) / 10) ? 0 : 1 }) : (r >= 1 ? '+' : '−') + Math.round(Math.abs(r - 1) * 100) + '%';
      return h('div', { class: 'yr-ch' }, h('span', { class: 'nm' }, label(c.id)),
        h('span', { class: 'ft' }, m0(c.from), ' → ', m0(c.to)), h('span', { class: 'bd ' + (c.diff > 0 ? 'neg' : 'pos') }, badge));
    };
    const range = ms => SHORT[Number(ms[0].slice(5)) - 1] + '–' + SHORT[Number(ms[ms.length - 1].slice(5)) - 1];
    out.push(card('Що змінилось', 'Середнє на місяць: ' + range(s.h1) + ' проти ' + range(s.h2),
      s.grew.length ? [h('h3', { class: 'yr-h3' }, 'Зросло'), s.grew.map(ch)] : null,
      s.fell.length ? [h('h3', { class: 'yr-h3' }, 'Зменшилось'), s.fell.map(ch)] : null));
  }

  // ── доходи ──
  if (s.income > 0) {
    out.push(card('Доходи', 'Звідки прийшли гроші',
      h('div', { class: 'yr-list' }, s.incomeBy.slice(0, 6).map(x => h('div', { class: 'legend' },
        h('span', { class: 'sw', style: 'background:var(--pos)', 'aria-hidden': 'true' }),
        h('span', { class: 'nm' }, label(x.id)), h('span', { class: 'pc' }, pct(x.v / s.income)), h('span', { class: 'am' }, m0(x.v))))),
      s.incomeUsd > 0 ? h('p', { class: 'yr-note' }, 'Із них у доларах — ', h('b', null, money(s.incomeUsd, 'USD', { decimals: 0 })), '.') : null));
  }

  // ── обмін і капітал ──
  const money2 = [];
  if (s.exchanges) {
    const x = s.exchanges;
    money2.push(card('Обмін валюти', x.n + ' ' + plural(x.n, 'обмін', 'обміни', 'обмінів') + ' за рік',
      h('div', { class: 'yr-big' }, money(x.usd, 'USD', { decimals: 0 }), h('span', { class: 'arrow' }, ' → '), m0(x.uah)),
      h('div', { class: 'yr-grid' },
        stat('Середній курс', fmtNum(x.avg, { decimals: 2 })),
        stat('Найкращий', fmtNum(Number(x.best.rate), { decimals: 2 }), shortDate(x.best.date), 'pos'),
        stat('Найгірший', fmtNum(Number(x.worst.rate), { decimals: 2 }), shortDate(x.worst.date)),
        x.best.rate !== x.worst.rate ? stat('Різниця на $100', m0((Number(x.best.rate) - Number(x.worst.rate)) * 100)) : null)));
  }
  if (s.capital && Math.abs(s.capital.start.usd) > 1) {
    const c = s.capital, r = c.delta / Math.abs(c.start.usd);
    const from = c.startIsPrev ? 'на початок року' : 'на кінець ' + MONTHS_GEN[Number(c.start.month.slice(5)) - 1];
    money2.push(card('Капітал', 'Усе, крім карток, у $ за курсом останнього обміну',
      h('div', { class: 'yr-big' }, money(c.end.usd, 'USD', { decimals: 0 }),
        h('span', { class: 'delta ' + (c.delta >= 0 ? 'pos' : 'neg') }, ' ', money(c.delta, 'USD', { decimals: 0, sign: c.delta >= 0 ? '+' : '−' }), ' · ', (r >= 0 ? '+' : '−') + Math.round(Math.abs(r) * 100) + '%')),
      h('p', { class: 'yr-note' }, 'Було ', money(c.start.usd, 'USD', { decimals: 0 }), ' ' + from + '.')));
  }
  out.push(...money2);

  // ── звички ──
  if (s.habits.length) {
    out.push(card('Індекси звичок', 'Скільки пішло на маленькі радощі',
      s.habits.map(hb => h('div', { class: 'yr-habit' },
        h('span', { class: 'emo', 'aria-hidden': 'true' }, hb.emoji),
        h('span', { class: 'tx' }, h('b', null, hb.title),
          h('small', null, (hb.named ? (hb.catEmoji ? hb.catEmoji + ' ' : '') + catName(hb.id) + ' · ' : '') + (hb.count
            ? '≈ ' + fmtNum(hb.count) + ' ' + plural(hb.count, ...hb.unit) + ' по ' + fmtNum(Math.round(hb.avgCheck)) + ' ₴'
            : '≈ ' + fmtNum(Math.round(hb.perMonth)) + ' ₴ на місяць'))),
        h('span', { class: 'am' }, m0(hb.v)))),
      s.habits.some(hb => hb.count) ? h('p', { class: 'yr-note' }, 'Штуки — за середнім чеком із записів у застосунку.') : null));
  }

  // ── записи в застосунку ──
  if (s.app) {
    const a = s.app;
    out.push(card(s.imported ? 'Відколи ведемо в застосунку' : 'Записи за рік', 'З ' + shortDate(a.since) + (s.imported ? ' — день у день' : ''),
      h('div', { class: 'yr-grid' },
        stat('Записів', fmtNum(a.records), a.days + ' ' + plural(a.days, 'день', 'дні', 'днів') + ' із записами'),
        stat('Найдовша серія', a.streak + ' ' + plural(a.streak, 'день', 'дні', 'днів'), a.current > 1 ? 'зараз — ' + a.current : 'поспіль із записами'),
        stat('Днів без витрат', String(a.noSpendDays), 'з ' + a.total),
        a.topDay ? stat('Найдорожчий день', shortDate(a.topDay.date), m0(a.topDay.v), 'neg') : null,
        a.weekday ? stat('Найвитратніший день тижня', a.weekday.name, '≈ ' + fmtNum(Math.round(a.weekday.v)) + ' ₴ за такий день') : null,
        a.word ? stat('Слово в нотатках', '«' + a.word.word + '»', a.word.n + ' ' + plural(a.word.n, 'раз', 'рази', 'разів')) : null),
      a.topTx ? h('button', { class: 'yr-toptx', onclick: () => openEntry({ id: a.topTx.id }) },
        h('span', { class: 'l' }, 'Найбільша покупка'),
        h('span', { class: 'nm' }, label(a.topTx.category), a.topTx.note ? h('small', null, ' — ' + a.topTx.note) : null),
        h('span', { class: 'am' }, m0(Number(a.topTx.amountUah) || Number(a.topTx.amount)), h('small', null, shortDate(a.topTx.date)))) : null,
      heat(a)));
  }

  // ── події ──
  if (s.events.length) {
    out.push(card('Події року', null, h('div', { class: 'yr-list' }, s.events.map(e => h('a', { class: 'yr-ev', href: eventHash(e.name) },
      icon('tag'), h('span', { class: 'nm' }, e.name, h('small', null, dateRange(e.first, e.last) + ' · ' + e.n + ' ' + plural(e.n, 'запис', 'записи', 'записів'))),
      h('span', { class: 'am' }, m0(e.expense)), icon('chev'))))));
  }

  out.push(h('p', { class: 'hint' },
    (s.imported ? 'Січень–листопад перенесено зі старої таблиці сумами за місяць, тож «денні» цифри — лише відколи записи ведуться в застосунку. ' : '') +
    (rate ? 'Долари — за курсом останнього обміну ' + fmtNum(rate, { decimals: 2 }) + (latestExchangeDate() ? ' (' + shortDate(latestExchangeDate()) + ')' : '') + '.' : '')));
  return h('main', { class: 'screen stack yr' }, out);
}

/** Календар витрат по днях (як на GitHub): темніше — більше. */
function heat(a) {
  const cal = a.cal || [];
  if (!cal.length) return null;
  const max = Math.max(1, ...cal.map(x => x.v));
  const first = cal[0].date.split('-').map(Number);
  const lead = (new Date(first[0], first[1] - 1, first[2]).getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('i', { class: 'hc pad' }));
  let mon = '';
  cal.forEach(x => {
    const lvl = x.v <= 0 ? 0 : Math.min(4, 1 + Math.floor(x.v / max * 3.999));
    const cls = x.future ? ' future' : x.pre ? ' pre' : ' l' + lvl;
    const d = Number(x.date.slice(8));
    cells.push(h('i', { class: 'hc' + cls, title: shortDate(x.date) + ': ' + (x.future ? 'ще попереду' : x.pre ? 'до першого запису' : x.v ? fmtNum(Math.round(x.v)) + ' ₴' : 'без витрат') },
      d === 1 || x.date === cal[0].date ? h('span', null, d === 1 && x.date.slice(5, 7) !== mon ? SHORT[Number(x.date.slice(5, 7)) - 1] : String(d)) : null));
    mon = x.date.slice(5, 7);
  });
  const days = cal.filter(x => !x.pre && !x.future);
  return h('div', { class: 'yr-heat' },
    h('div', { class: 'hh', 'aria-hidden': 'true' }, ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'].map(d => h('span', null, d))),
    h('div', { class: 'hg', role: 'img', 'aria-label': 'Календар витрат: ' + days.filter(x => x.v > 0).length + ' днів із витратами з ' + days.length }, cells),
    h('div', { class: 'hk', 'aria-hidden': 'true' }, h('span', null, 'менше'), [0, 1, 2, 3, 4].map(l => h('i', { class: 'hc l' + l })), h('span', null, 'більше')));
}
