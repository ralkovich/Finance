// Категорії: список (порядок «Вручну») і редактор — назва, емодзі, колір групи, порядок, приховування.
import { h, icon, uid } from '../util.js';
import { state, put, putMany, emit, categories, topCats, kidsOf, sortCats, cat, txAll } from '../store.js';
import { PALETTE, PALETTE_NAMES, colorOf, colorKey, swatch } from '../theme.js';
import { EMOJI_SETS, searchEmoji, firstGrapheme } from '../emoji.js';
import { navbar, toggleRow } from './common.js';
import { toast, ask, choose, dragRow } from '../ui.js';

const KIND_TITLE = { expense: 'Категорії витрат', income: 'Категорії доходів' };

export function renderCategories(kind) {
  const tops = sortCats(topCats(kind), 'manual');
  const row = (c, kid) => h('a', { class: 'catrow' + (kid ? ' kid' : '') + (c.hidden ? ' off' : ''), href: '#/settings/category/' + encodeURIComponent(c.id) },
    h('span', { class: 'e', 'aria-hidden': 'true' }, c.emoji || '•'),
    h('span', { class: 'nm' }, c.name, c.hidden ? h('span', { class: 'faint' }, ' · приховано') : null),
    !kid && kind === 'expense' ? h('span', { class: 'dot', style: 'background:' + colorOf(c), 'aria-hidden': 'true' }) : h('span'),
    icon('chev'));
  const addRow = (label, href) => h('a', { class: 'catrow add', href }, h('span', { class: 'e', 'aria-hidden': 'true' }, '+'), h('span', null, label), h('span'), h('span'));
  // новий порядок серед сусідів: order = 10, 20, 30… — одним збереженням
  const reorder = (list, from, to) => {
    const arr = list.slice();
    arr.splice(to, 0, arr.splice(from, 1)[0]);
    const rows = [];
    arr.forEach((c, k) => { const order = (k + 1) * 10; if (Number(c.order) !== order) rows.push(Object.assign({}, cat(c.id), { order })); });
    if (rows.length) putMany('categories', rows); else emit();
  };
  // групи тягнуться згорнутими: підкатегорії ховаються, поки тримаєте палець
  const fold = list => { list.classList.add('folded'); return () => list.classList.remove('folded'); };
  const grip = (c, list, i, opts) => h('button', { class: 'grip', 'data-id': c.id, 'aria-label': 'Перетягнути: ' + c.name + '. Стрілки вгору й вниз теж працюють',
    onpointerdown: e => dragRow(e, (f, t) => reorder(list, f, t), Object.assign({ item: '.cline', cancel: emit }, opts)),
    onkeydown: e => {
      const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!d || i + d < 0 || i + d >= list.length) return;
      e.preventDefault();
      reorder(list, i, i + d);
      requestAnimationFrame(() => { const g = document.querySelector('.grip[data-id="' + c.id + '"]'); if (g) g.focus(); });
    } }, icon('grip'));
  const line = (c, kid, list, i, opts) => h('div', { class: 'cline' + (kid ? ' kid' : '') }, grip(c, list, i, opts), row(c, kid));

  let body;
  if (kind === 'expense') {
    body = h('div', { class: 'csort' }, tops.map((p, i) => {
      const kids = sortCats(kidsOf(p.id), 'manual');
      return h('section', { class: 'csec' }, h('div', { class: 'group' },
        line(p, false, tops, i, { item: '.csec', prepare: fold }),
        kids.length ? h('div', { class: 'ksort' }, kids.map((k, j) => line(k, true, kids, j))) : null,
        addRow('Підкатегорія', '#/settings/category/new/expense/' + encodeURIComponent(p.id))));
    }));
  } else {
    body = h('div', { class: 'group' }, h('div', { class: 'ksort' }, tops.map((c, i) => line(c, false, tops, i))));
  }
  return h('main', { class: 'screen stack' },
    navbar('#/settings', 'Налаштування', KIND_TITLE[kind]),
    h('p', { class: 'hint', style: 'margin-top:0' }, 'Порядок — потягніть за смужку ☰ ліворуч від назви (групу — разом із підкатегоріями). Він спільний для всієї родини й діє, коли в списку категорій обрано «Вручну». Приховані категорії не показуються при введенні, але лишаються в історії та звітах.'),
    body,
    h('a', { class: 'btn', href: '#/settings/category/new/' + kind }, kind === 'expense' ? '+ Нова група' : '+ Нова категорія'));
}

// ───── редактор ─────
let draft = null, draftKey = '', emojiSet = 'Часті', emojiQ = '', kbdOpen = false;
// звідки відкрили редактор, якщо не зі списку категорій (екран «Витрати за категоріями» → «Змінити»)
let returnTo = null;

/** Відкрити редактор категорії; «Назад» і «Готово» повернуть на hash. */
export function editCategoryFrom(id, hash, label) {
  returnTo = { hash, label };
  location.hash = '#/settings/category/' + encodeURIComponent(id);
}

export function renderCategoryEdit(id, kind, parent) {
  const key = id === 'new' ? 'new/' + kind + '/' + (parent || '') : id;
  if (key !== draftKey) {
    draftKey = key; emojiQ = ''; kbdOpen = false; emojiSet = 'Часті';
    if (id === 'new') {
      const sibs = categories(kind).filter(c => (c.parent || '') === (parent || ''));
      const maxOrder = sibs.reduce((m, c) => Math.max(m, Number(c.order) || 0), 0);
      draft = { id: (kind === 'income' ? 'i' : 'c') + uid(), kind, parent: parent || '', name: '', emoji: '', order: maxOrder + 10, color: '', hidden: 0, deleted: 0, _new: true };
    } else {
      const c = cat(id);
      draft = c ? Object.assign({}, c) : null;
    }
  }
  if (!draft) return h('main', { class: 'screen' }, navbar('#/settings', 'Налаштування', 'Категорія'), h('p', { class: 'empty' }, 'Такої категорії немає.'));
  const d = draft;
  const isNew = !!d._new;
  const isTop = !d.parent;
  const backHref = returnTo ? returnTo.hash : '#/settings/categories/' + d.kind;
  const par = d.parent ? cat(d.parent) : null;

  const commit = () => {
    const name = d.name.trim();
    if (!name) { if (isNew) return true; toast('Вкажіть назву'); return false; }
    const row = Object.assign({}, d, { name });
    delete row._new;
    const old = cat(d.id);
    const changed = !old || ['name', 'emoji', 'color', 'hidden', 'parent', 'order'].some(k => String(old[k] ?? '') !== String(row[k] ?? ''));
    if (changed) put('categories', row);
    draftKey = '';
    return true;
  };
  const done = () => { if (commit()) location.hash = backHref; };
  const set = patch => { Object.assign(d, patch); emit(); };

  const nameIn = h('input', { value: d.name, placeholder: isTop ? 'Назва групи' : 'Назва', maxlength: 40, enterkeyhint: 'done', 'aria-label': 'Назва',
    oninput: e => { d.name = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') e.target.blur(); } });
  if (isNew && !d.name) setTimeout(() => nameIn.focus(), 50);

  const kbd = h('input', { class: 'input', placeholder: 'Вставте або наберіть емодзі', 'aria-label': 'Емодзі з клавіатури', autocomplete: 'off',
    oninput: e => { const g = firstGrapheme(e.target.value); if (!g) return; if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g)) { e.target.value = ''; toast('Потрібен емодзі, а не літера'); return; } { e.target.value = ''; d.emoji = g; kbdOpen = false; e.target.blur(); emit(); } } });

  // ── колір (лише групи витрат) ──
  let colorBlock = null;
  if (d.kind === 'expense') {
    if (isTop) {
      const curKey = colorKey(d);
      const custom = h('input', { type: 'color', class: 'overlay', value: /^#/.test(d.color) ? d.color : '#888888', 'aria-label': 'Інший колір',
        onchange: e => set({ color: e.target.value }) });
      colorBlock = [h('h2', { class: 'sec-title', style: 'margin-top:20px' }, 'Колір у графіках'),
        h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Колір категорії' },
          Object.keys(PALETTE).filter(k => k !== 'grey').map(k => h('button', { role: 'radio', 'aria-checked': curKey === k ? 'true' : 'false', 'aria-label': PALETTE_NAMES[k],
            style: 'background:' + swatch(k) + ';color:' + swatch(k), onclick: () => set({ color: k }) })),
          h('label', { class: 'sw-custom' + (/^#/.test(curKey) ? ' on' : ''), style: /^#/.test(curKey) ? 'background:' + curKey + ';color:' + curKey : '', 'aria-label': 'Інший колір' },
            /^#/.test(curKey) ? null : icon('plus'), custom))];
    } else if (par) {
      colorBlock = h('p', { class: 'hint' }, h('span', { class: 'sw-dot', style: 'background:' + colorOf(par) }), ' Колір у графіках — як у групи «' + par.name + '»');
    }
  }

  // ── емодзі ──
  const used = [...new Set(categories(d.kind).map(c => c.emoji).filter(Boolean))].slice(0, 40).map(e => ({ e, k: '' }));
  const sets = [{ label: 'Часті', list: used }].concat(EMOJI_SETS);
  const list = emojiQ ? searchEmoji(emojiQ) : (sets.find(s => s.label === emojiSet) || sets[0]).list;
  const emojiBlock = [
    h('h2', { class: 'sec-title', style: 'margin-top:20px' }, 'Емодзі'),
    h('label', { class: 'search' }, icon('search'), h('input', { type: 'search', value: emojiQ, placeholder: 'Пошук: кава, авто, ліки', 'aria-label': 'Пошук емодзі',
      oninput: e => { emojiQ = e.target.value; drawGrid(); } })),
    emojiQ ? null : h('div', { class: 'sets', role: 'group', 'aria-label': 'Набори емодзі', style: 'margin-top:10px' },
      sets.map(s => h('button', { 'aria-pressed': s.label === emojiSet ? 'true' : 'false', onclick: () => { emojiSet = s.label; emit(); } }, s.label))),
  ];
  const grid = h('div', { class: 'emoji-grid', style: 'margin-top:10px' });
  function drawGrid() {
    const items = emojiQ ? searchEmoji(emojiQ) : list;
    grid.replaceChildren(...(items.length ? items.map(x => h('button', { 'aria-label': 'Емодзі ' + x.e + (x.k ? ', ' + x.k.split(' ')[0] : ''), 'aria-pressed': x.e === d.emoji ? 'true' : 'false',
      onclick: () => set({ emoji: x.e }) }, x.e)) : [h('p', { class: 'muted', style: 'grid-column:1/-1;font-size:14px;margin:8px 4px' }, 'Не знайшли — оберіть будь-який емодзі з клавіатури.')]));
  }
  drawGrid();

  // ── порядок, приховування, підкатегорії ──
  const sibs = () => sortCats(categories(d.kind).filter(c => (c.parent || '') === (d.parent || '') && (c.id !== d.id || !isNew)), 'manual');
  const move = dir => {
    const arr = sibs();
    const i = arr.findIndex(c => c.id === d.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    arr.forEach((c, k) => {
      const order = (k + 1) * 10;
      if (c.id === d.id) d.order = order;
      if (Number(c.order) !== order) put('categories', Object.assign({}, c, { order }));
    });
    emit();
  };
  const arr = isNew ? [] : sibs();
  const pos = arr.findIndex(c => c.id === d.id);
  const kids = isTop && !isNew && d.kind === 'expense' ? sortCats(kidsOf(d.id), 'manual') : [];
  const used_ = !isNew && txAll().some(t => t.category === d.id);

  const del = async () => {
    if (used_ || kids.length) { toast('Категорія вже має записи — її можна лише приховати'); return; }
    if (!(await ask('Видалити категорію?', 'Записів у ній немає, тож нічого не загубиться.', 'Видалити', true))) return;
    put('categories', Object.assign({}, cat(d.id), { deleted: 1 }));
    draftKey = '';
    location.hash = backHref;
  };

  return h('main', { class: 'screen', style: 'padding-bottom:calc(var(--safe-bottom) + 120px)' },
    h('div', { class: 'navbar' },
      h('a', { class: 'back', href: backHref, onclick: e => { if (!commit()) e.preventDefault(); } }, icon('left'), h('span', null, returnTo ? returnTo.label : isNew && !isTop ? 'Назад' : 'Категорії')),
      h('h1', null, isNew ? (isTop ? (d.kind === 'expense' ? 'Нова група' : 'Нова категорія') : 'Нова підкатегорія') : 'Категорія'),
      h('button', { class: 'done', onclick: done }, 'Готово')),
    h('button', { class: 'emoji-big', 'aria-label': d.emoji ? 'Поточний емодзі ' + d.emoji + '. Змінити з клавіатури' : 'Обрати емодзі з клавіатури',
      onclick: () => { kbdOpen = true; emit(); setTimeout(() => { const k = document.querySelector('[aria-label="Емодзі з клавіатури"]'); if (k) k.focus(); }, 30); } }, d.emoji || '＋'),
    h('div', { class: 'group', style: 'margin-top:16px' },
      h('label', { class: 'frow noarrow' }, h('span', { class: 'k' }, 'Назва'), nameIn),
      par ? h('button', { class: 'frow', onclick: () => choose('Група', sortCats(topCats(d.kind), 'manual').map(c => ({ id: c.id, emoji: c.emoji, label: c.name })), d.parent, pid => {
        if (pid === d.parent) return;
        const ord = categories(d.kind).filter(c => c.parent === pid).reduce((m, c) => Math.max(m, Number(c.order) || 0), 0) + 10;
        set({ parent: pid, order: ord });
      }) }, h('span', { class: 'k' }, 'Група'), h('span', { class: 'v' }, (par.emoji ? par.emoji + ' ' : '') + par.name), icon('chev')) : null),
    colorBlock,
    emojiBlock, grid,
    kbdOpen ? h('div', { style: 'margin-top:12px' }, kbd, h('p', { class: 'hint' }, 'На iPhone перемкніть клавіатуру на емодзі кнопкою 🌐 або 😀.'))
      : h('button', { class: 'kbd-btn', onclick: () => { kbdOpen = true; emit(); setTimeout(() => { const k = document.querySelector('[aria-label="Емодзі з клавіатури"]'); if (k) k.focus(); }, 30); } },
          icon('keyboard'), 'Будь-який емодзі з клавіатури'),
    isNew ? null : h('section', { style: 'margin-top:20px' }, h('div', { class: 'group' },
      h('div', { class: 'row' }, h('span', null, 'Порядок у списку'),
        h('span', { class: 'mv' },
          h('button', { 'aria-label': 'Вище', disabled: pos <= 0, onclick: () => move(-1) }, icon('up')),
          h('button', { 'aria-label': 'Нижче', disabled: pos < 0 || pos >= arr.length - 1, onclick: () => move(1) }, icon('dn')))),
      toggleRow('Приховати при введенні', !!Number(d.hidden), v => set({ hidden: v ? 1 : 0 })))),
    kids.length || (isTop && !isNew && d.kind === 'expense') ? h('section', { style: 'margin-top:20px' },
      h('h2', { class: 'sec-title' }, 'Підкатегорії'),
      h('div', { class: 'group' },
        kids.map(k => h('a', { class: 'catrow' + (k.hidden ? ' off' : ''), href: '#/settings/category/' + encodeURIComponent(k.id), onclick: () => commit() },
          h('span', { class: 'e', 'aria-hidden': 'true' }, k.emoji || '•'), h('span', { class: 'nm' }, k.name), h('span'), icon('chev'))),
        h('a', { class: 'catrow add', href: '#/settings/category/new/expense/' + encodeURIComponent(d.id), onclick: () => commit() },
          h('span', { class: 'e', 'aria-hidden': 'true' }, '+'), h('span', null, 'Додати підкатегорію'), h('span'), h('span')))) : null,
    isNew ? null : h('button', { class: 'btn btn-danger', style: 'width:100%;margin-top:20px', onclick: del }, 'Видалити категорію'));
}

export function resetCategoryDraft() { draftKey = ''; returnTo = null; }
