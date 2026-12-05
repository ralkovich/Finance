// «Витрати за категоріями» (логіка як у Saldo): кільце, стовпчики по місяцях, групи → підкатегорії → записи.
// Маршрут: #/cats/<expense|income>/<YYYY-MM>            — усі групи місяця
//          #/cats/<kind>/<YYYY-MM>/g/<група>            — підкатегорії групи
//          #/cats/<kind>/<YYYY-MM>/t/<категорія>[/own]  — записи (група — разом із підкатегоріями; own — лише сама група)
//          t/_all — усі записи типу, t/_none — без категорії.
// Тап по стовпчику змінює місяць на місці (replaceState), «Назад» веде рівнем вище в тому ж місяці.
import { h, icon, money, fmtMoney, monthOf, todayStr, addMonths, MONTHS, dayLabel } from '../util.js';
import { emit, txAll, uahOf, cat, kidsOf, topOf, sortCats } from '../store.js';
import { colorOf, colorKey, swatch, PALETTE, REST_COLOR } from '../theme.js';
import { txItem, plural } from './common.js';
import { openEntry } from './entry.js';
import { openRecords } from './records.js';
import { choose } from '../ui.js';
import { editCategoryFrom } from './categories.js';

const SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const KINDS = {
  expense: { title: 'Витрати', total: 'Усього витрат', pick: 'Витрати за категоріями', none: 'витрат' },
  income: { title: 'Доходи', total: 'Усього доходів', pick: 'Доходи за категоріями', none: 'доходів' },
};
const pct = v => (v > 0 && v < 0.01 ? '<1%' : Math.round(v * 100) + '%');
const monthFull = m => MONTHS[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4);
const EMPTY = { total: 0, top: {}, cat: {} };

// група, виділена тапом по кільцю (як у Saldo); скидається хрестиком і при новому вході з головної
let focus = null;
// записи на останньому рівні: за датою (по днях) або за сумою (як «By date» у Saldo)
let txSort = 'date';

export const spendHash = (kind, month, tail) => '#/cats/' + kind + '/' + month + (tail ? '/' + tail : '');

/** Відкрити екран з головної (місяць — той, що там обраний). */
export function openSpend(month, kind = 'expense') {
  focus = null;
  location.hash = spendHash(kind, month || monthOf(todayStr()));
}

/** Суми по місяцях за один прохід: {YYYY-MM: {total, top:{групa:грн}, cat:{категорія:грн}}}. */
export function catIndex(kind) {
  const idx = {};
  txAll().forEach(t => {
    if (t.type !== kind) return;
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

const nameOf = id => { const c = cat(id); return c ? c.name : 'Без категорії'; };
const labelOf = id => { const c = cat(id); return c ? (c.emoji ? c.emoji + ' ' : '') + c.name : 'Без категорії'; };
const groupColor = id => (id === '_none' ? REST_COLOR() : colorOf(cat(id)));

/** 12 місяців, що закінчуються поточним (або починаються обраним, якщо він давніший). */
function windowMonths(month) {
  let start = addMonths(monthOf(todayStr()), -11);
  if (month < start) start = month;
  return Array.from({ length: 12 }, (_, i) => addMonths(start, i));
}

/** Кільце. segs: [{id, v, color}]; onTap(id) — тап по сегменту; focusId — решта сегментів тьмяніє. */
export function ring(segs, total, size, center, { onTap, focusId, width = 18 } = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const c = size / 2, R = c - width / 2 - 2, C = 2 * Math.PI * R, gap = segs.length > 1 ? 2.5 : 0;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size)); svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', segs.length ? segs.map(s => nameOf(s.id) + ' ' + pct(s.v / total)).join(', ') : 'Немає даних');
  const base = document.createElementNS(NS, 'circle');
  base.setAttribute('cx', String(c)); base.setAttribute('cy', String(c)); base.setAttribute('r', String(R));
  base.setAttribute('fill', 'none'); base.setAttribute('stroke', 'var(--sf2)'); base.setAttribute('stroke-width', String(width));
  svg.append(base);
  let acc = 0;
  segs.forEach(s => {
    const len = total > 0 ? s.v / total * C : 0;
    const el = document.createElementNS(NS, 'circle');
    el.setAttribute('cx', String(c)); el.setAttribute('cy', String(c)); el.setAttribute('r', String(R));
    el.setAttribute('fill', 'none'); el.setAttribute('stroke', s.color); el.setAttribute('stroke-width', String(width));
    el.setAttribute('stroke-dasharray', Math.max(0.5, len - gap).toFixed(2) + ' ' + C.toFixed(2));
    el.setAttribute('stroke-dashoffset', (-acc).toFixed(2));
    el.setAttribute('transform', `rotate(-90 ${c} ${c})`);
    if (focusId && s.id !== focusId) el.setAttribute('opacity', '0.25');
    if (onTap && s.id) {
      el.setAttribute('data-id', s.id);
      el.setAttribute('class', 'seg-tap');
      el.addEventListener('click', () => onTap(s.id));
    }
    svg.append(el);
    acc += len;
  });
  return h('div', { class: 'cring', style: `width:${size}px;height:${size}px` }, svg, h('div', { class: 'cring-mid' }, center));
}

/** Стовпчики по місяцях: тап — інший місяць. tall — з поділками (екран записів). */
function monthBars(ms, vals, month, go, tall) {
  const current = monthOf(todayStr());
  const max = Math.max(1, ...vals);
  const cols = h('div', { class: 'mb-cols', role: 'group', 'aria-label': 'Місяці' }, ms.map((m, i) => {
    const v = vals[i] || 0, on = m === month;
    return h('button', { class: 'mb' + (on ? ' on' : ''), 'data-m': m, disabled: m > current, 'aria-pressed': on ? 'true' : 'false',
      'aria-label': monthFull(m) + ': ' + (v > 0.5 ? fmtMoney(Math.round(v), 'UAH', { decimals: 0 }) : 'немає'),
      onclick: () => { if (!on) go(m); } },
      h('span', { class: 'mb-track' }, h('i', { style: 'height:' + (v > 0.5 ? Math.max(2, Math.round(v / max * 100)) : 0) + '%' })),
      // на межі років під січнем — рік, щоб було видно, де почався новий
      h('span', { class: 'mb-l' }, SHORT[Number(m.slice(5)) - 1], i > 0 && m.slice(5) === '01' ? h('small', null, m.slice(0, 4)) : null));
  }));
  if (!tall) return h('div', { class: 'mbars' }, cols);
  const line = (p, v) => h('div', { class: 'mb-line', style: 'bottom:' + p + '%' }, h('span', null, money(v, 'UAH', { decimals: 0 })));
  return h('div', { class: 'mbars tall' }, h('div', { class: 'mb-grid', 'aria-hidden': 'true' }, line(100, max), line(50, max / 2), line(0, 0)), cols);
}

/** Рядок списку: колір, назва (к-ть підкатегорій): %, сума, ›. */
function row(href, { color, emoji, name, count, share, v, cls = '' }) {
  return h('a', { class: 'crow ' + cls, href },
    color ? h('span', { class: 'sw', style: 'background:' + color, 'aria-hidden': 'true' }) : h('span'),
    h('span', { class: 'nm' }, emoji ? h('span', { class: 'e', 'aria-hidden': 'true' }, emoji + ' ') : null, name,
      count ? h('span', { class: 'faint' }, ' (' + count + ')') : null,
      share != null ? h('span', { class: 'pc' }, ': ' + pct(share)) : null),
    h('span', { class: 'am' }, money(v, 'UAH', { decimals: 0 })), icon('chev'));
}

function topbar(back, title, right) {
  return h('div', { class: 'navbar' }, back, title, right || h('span'));
}
/** «Змінити» — редактор категорії, «Назад» з нього веде сюди ж (як «Edit» у Saldo). */
const editBtn = id => h('button', { class: 'done', 'aria-label': 'Змінити категорію', onclick: () => editCategoryFrom(id, location.hash, 'Назад') }, 'Змінити');
const backLink = (href, label) => h('a', { class: 'back', href }, icon('left'), h('span', null, label));

export function renderSpend(parts) {
  const kind = parts[0] === 'income' ? 'income' : 'expense';
  const current = monthOf(todayStr());
  const month = /^\d{4}-\d{2}$/.test(parts[1] || '') && parts[1] <= current ? parts[1] : current;
  const lvl = parts[2] || '';
  const id = parts[3] || '';
  const tail = lvl ? lvl + '/' + id + (parts[4] ? '/' + parts[4] : '') : '';
  const go = m => { history.replaceState(null, '', spendHash(kind, m, tail)); emit(); };
  const idx = catIndex(kind);
  const ms = windowMonths(month);
  const ctx = { kind, month, idx, ms, go, e: idx[month] || EMPTY, K: KINDS[kind] };
  if (lvl === 'g' && cat(id)) return groupLevel(ctx, id);
  if (lvl === 't' && id) return txLevel(ctx, id, parts[4] === 'own');
  return topLevel(ctx);
}

// ── рівень 1: усі групи ──
function topLevel({ kind, month, idx, ms, go, e, K }) {
  const rows = Object.entries(e.top).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  const total = e.total;
  const segs = rows.map(([gid, v]) => ({ id: gid, v, color: groupColor(gid) }));
  const fv = focus ? e.top[focus] || 0 : total;
  const toggle = gid => { focus = focus === gid ? null : gid; emit(); };
  const pickKind = () => choose('Показати', ['expense', 'income'].map(k => ({ id: k, label: KINDS[k].pick })), kind,
    k => { if (k !== kind) { focus = null; location.replace(spendHash(k, month)); } });
  const back = focus
    ? h('button', { class: 'back', 'aria-label': 'Показати всі групи', onclick: () => { focus = null; emit(); } }, icon('close'), h('span', null, 'Усі'))
    : backLink('#/', 'Головна');
  const list = focus ? [[focus, e.top[focus] || 0]] : rows;
  const vals = ms.map(m => (idx[m] ? (focus ? idx[m].top[focus] || 0 : idx[m].total) : 0));
  const kidsWith = gid => (cat(gid) ? kidsOf(gid).filter(k => (e.cat[k.id] || 0) > 0.5).length : 0);
  return h('main', { class: 'screen stack cats', 'data-level': 'top' },
    topbar(back, h('button', { class: 'nav-title', onclick: pickKind, 'aria-label': K.pick + ', змінити' }, K.title, icon('down2'))),
    h('section', { class: 'cats-hero' },
      ring(segs, total, 232, [
        h('div', { class: 'l' }, focus ? nameOf(focus) : K.total),
        h('div', { class: 'v' }, money(fv, 'UAH', { decimals: 0, dim: true })),
        h('div', { class: 'm' }, monthFull(month))], { onTap: toggle, focusId: focus, width: 22 }),
      monthBars(ms, vals, month, go)),
    h('div', { class: 'listcard clist' },
      focus ? null : row(spendHash(kind, month, 't/_all'), { name: K.total, v: total, cls: 'total' }),
      list.map(([gid, v]) => {
        const n = kidsWith(gid);
        return row(spendHash(kind, month, (n ? 'g/' : 't/') + gid), { color: groupColor(gid), name: nameOf(gid), count: n, share: total ? v / total : 0, v });
      }),
      !rows.length && !focus ? h('div', { class: 'empty', style: 'padding:20px 16px' }, 'За цей місяць ' + K.none + ' немає.') : null),
    h('p', { class: 'hint' }, 'Натисніть стовпчик — інший місяць, сегмент кільця — виділити групу, рядок — підкатегорії й записи.'));
}

// ── рівень 2: підкатегорії групи ──
function groupLevel({ kind, month, idx, ms, go, e }, gid) {
  const g = cat(gid);
  const kids = sortCats(kidsOf(gid), 'manual');
  // кольори підкатегорій — від кольору групи далі по палітрі, стабільні за порядком підкатегорій
  const pal = [colorOf(g)].concat(Object.keys(PALETTE).filter(k => k !== 'grey' && k !== colorKey(g)).map(swatch));
  const colorFor = new Map(kids.map((k, i) => [k.id, pal[i % pal.length]]));
  const total = e.top[gid] || 0;
  const rows = kids.map(k => ({ k, v: e.cat[k.id] || 0 })).filter(r => r.v > 0.5).sort((a, b) => b.v - a.v);
  const own = e.cat[gid] || 0;
  const segs = rows.map(r => ({ id: r.k.id, v: r.v, color: colorFor.get(r.k.id) }));
  if (own > 0.5) segs.push({ id: gid, v: own, color: REST_COLOR() });
  const vals = ms.map(m => (idx[m] ? idx[m].top[gid] || 0 : 0));
  return h('main', { class: 'screen stack cats', 'data-level': 'group' },
    topbar(backLink(spendHash(kind, month), KINDS[kind].title), h('h1', null, labelOf(gid)), editBtn(gid)),
    h('section', { class: 'cats-hero' },
      ring(segs, total, 232, [
        h('div', { class: 'l' }, g.name),
        h('div', { class: 'v' }, money(total, 'UAH', { decimals: 0, dim: true })),
        h('div', { class: 'm' }, monthFull(month))], { width: 22 }),
      monthBars(ms, vals, month, go)),
    h('div', { class: 'listcard clist' },
      row(spendHash(kind, month, 't/' + gid), { name: 'Разом у групі', v: total, cls: 'total' }),
      rows.map(r => row(spendHash(kind, month, 't/' + r.k.id), { color: colorFor.get(r.k.id), emoji: r.k.emoji, name: r.k.name, share: total ? r.v / total : 0, v: r.v })),
      own > 0.5 ? row(spendHash(kind, month, 't/' + gid + '/own'), { color: REST_COLOR(), name: 'Без підкатегорії', share: total ? own / total : 0, v: own }) : null,
      !total ? h('div', { class: 'empty', style: 'padding:20px 16px' }, 'У цьому місяці записів у групі немає.') : null));
}

// ── рівень 3: записи категорії по місяцях ──
function txLevel({ kind, month, idx, ms, go, e, K }, id, own) {
  const c = cat(id);
  const isTop = c && !c.parent;
  let match, val, title, back;
  if (id === '_all') { match = () => true; val = x => x.total; title = K.total; back = spendHash(kind, month); }
  else if (id === '_none' || !c) { match = t => !topOf(t.category); val = x => x.top._none; title = 'Без категорії'; back = spendHash(kind, month); }
  else if (own) { match = t => t.category === id; val = x => x.cat[id]; title = c.name + ' · без підкатегорії'; back = spendHash(kind, month, 'g/' + id); }
  else if (isTop) {
    match = t => { const tp = topOf(t.category); return !!tp && tp.id === id; };
    val = x => x.top[id];
    title = labelOf(id);
    back = kidsOf(id).some(k => (e.cat[k.id] || 0) > 0.5) ? spendHash(kind, month, 'g/' + id) : spendHash(kind, month);
  } else { match = t => t.category === id; val = x => x.cat[id]; title = labelOf(id); back = spendHash(kind, month, cat(c.parent) ? 'g/' + c.parent : ''); }
  const backLabel = /\/g\//.test(back) ? nameOf(c && c.parent && !own ? c.parent : id) : K.title;
  const vals = ms.map(m => (idx[m] ? val(idx[m]) || 0 : 0));
  const byAmount = txSort === 'amount';
  const list = txAll().filter(t => t.type === kind && t.month === month && match(t))
    .sort((a, b) => (byAmount ? uahOf(b) - uahOf(a) : 0) || (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || b._local || 0) - (a.ts || a._local || 0)));
  const byDay = new Map();
  list.forEach(t => { if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); });
  const recCat = id === '_all' || id === '_none' || !c ? '' : id;
  return h('main', { class: 'screen stack cats', 'data-level': 'tx' },
    topbar(backLink(back, backLabel.length > 14 ? 'Назад' : backLabel), h('h1', null, title), recCat ? editBtn(recCat) : null),
    h('section', { class: 'ct-head' },
      h('div', { class: 'm' }, monthFull(month)),
      h('div', { class: 'v' }, money(val(e) || 0, 'UAH', { decimals: 0, dim: true })),
      monthBars(ms, vals, month, go, true)),
    h('div', { class: 'sec-head' }, h('h2', null, 'Записи ', h('span', { class: 'muted', style: 'font-size:13px;font-weight:400' }, String(list.length))),
      list.length > 1 ? h('button', { class: 'sort-btn', 'aria-label': 'Сортування: ' + (byAmount ? 'за сумою' : 'за датою') + '. Змінити',
        onclick: () => { txSort = byAmount ? 'date' : 'amount'; emit(); } }, icon('updown'), byAmount ? 'За сумою' : 'За датою') : null),
    !list.length ? h('div', { class: 'empty' }, 'У цьому місяці записів немає.')
      : byAmount ? h('section', { class: 'cday' }, h('div', { class: 'listcard' }, list.map(x => txItem(x, () => openEntry({ id: x.id }), dayLabel(x.date)))))
      : [...byDay.entries()].map(([date, items]) => h('section', { class: 'cday' },
        h('h3', { class: 'sec-title' }, dayLabel(date)),
        h('div', { class: 'listcard' }, items.map(x => txItem(x, () => openEntry({ id: x.id })))))),
    h('button', { class: 'btn', onclick: () => openRecords({ type: kind, cat: recCat, period: month }, location.hash) }, icon('search'), 'Шукати в усіх записах'));
}
