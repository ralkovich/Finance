// Вибір категорії: шторка зі списком за групами або плитками, пошук, сортування вручну / популярні / А–Я.
import { h, icon, uid } from '../util.js';
import { state, topCats, kidsOf, sortCats, popularity, setPref, cat, categories, put } from '../store.js';
import { firstGrapheme } from '../emoji.js';
import { sheet, toast } from '../ui.js';

const MODES = [['manual', 'Вручну'], ['popular', 'Популярні'], ['alpha', 'А–Я']];
const VIEWS = [['list', 'Список', 'vList'], ['tiles', 'Плитки', 'vTiles']];

export function openPicker(kind, selectedId, onPick) {
  let mode = state.prefs.catSort || 'manual';
  let view = state.prefs.catView === 'tiles' ? 'tiles' : 'list';
  let q = '';
  let group = null;     // відкрита група в плитках
  let adding = null;    // {parent} — форма нової категорії
  const sel = cat(selectedId);
  if (view === 'tiles' && sel && sel.parent) group = sel.parent;

  const segEl = h('div', { class: 'seg', role: 'group', 'aria-label': 'Сортування' });
  const viewEl = h('div', { class: 'seg seg-icons', role: 'group', 'aria-label': 'Вигляд' });
  const controls = h('div', { class: 'pick-controls' }, segEl, viewEl);
  const input = h('input', { type: 'search', placeholder: 'Пошук', 'aria-label': 'Пошук категорії', autocomplete: 'off', enterkeyhint: 'search',
    oninput: e => { q = e.target.value.trim().toLowerCase(); adding = null; draw(); s.body.scrollTop = 0; } });
  const search = h('label', { class: 'search' }, icon('search'), input);
  const s = sheet({ title: kind === 'income' ? 'Категорія доходу' : 'Категорія', sub: [search, controls] });
  const pick = c => { s.close(); onPick(c); };

  const row = (c, sub) => h('button', { class: 'pick-row', onclick: () => pick(c) },
    h('span', { class: 'e', 'aria-hidden': 'true' }, c.emoji || '•'),
    h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, c.name), sub ? h('span', { class: 'pick-val' }, sub) : null),
    c.id === selectedId ? h('span', { role: 'img', 'aria-label': 'Обрано', style: 'display:contents' }, icon('check')) : h('span'));
  const section = (title, rows) => h('section', { class: 'pick-sec' },
    title ? h('h3', { class: 'sec-title' }, title) : null,
    h('div', { class: 'group' }, rows));

  // плитка: кружечок з емодзі, бейдж із кількістю підкатегорій, підпис знизу
  const tile = (c, n, onClick) => {
    const on = c.id === selectedId || (sel && sel.parent === c.id);
    return h('button', { class: 'ctile' + (on ? ' on' : ''), onclick: onClick,
      'aria-label': c.name + (n ? ', підкатегорій: ' + n : '') + (c.id === selectedId ? ', обрано' : '') },
      h('span', { class: 'ctile-c', 'aria-hidden': 'true' }, c.emoji || '•', n ? h('i', { class: 'ctile-n' }, String(n)) : null),
      h('span', { class: 'ctile-l' }, c.name));
  };
  const addTile = parent => h('button', { class: 'ctile add', onclick: () => { adding = { parent }; draw(); } },
    h('span', { class: 'ctile-c', 'aria-hidden': 'true' }, icon('plus')), h('span', { class: 'ctile-l' }, 'Додати'));

  function drawControls() {
    segEl.replaceChildren(...MODES.map(([m, label]) => h('button', { 'aria-pressed': m === mode ? 'true' : 'false',
      onclick: () => { mode = m; setPref('catSort', m); drawControls(); draw(); } }, label)));
    viewEl.replaceChildren(...VIEWS.map(([v, label, ic]) => h('button', { 'aria-pressed': v === view ? 'true' : 'false', 'aria-label': label,
      onclick: () => { view = v; group = null; adding = null; setPref('catView', v); drawControls(); draw(); } }, icon(ic))));
    controls.hidden = !!q || !!adding;
  }

  function addForm(parent) {
    const p = parent ? cat(parent) : null;
    const name = h('input', { class: 'input', placeholder: 'Назва', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Назва нової категорії' });
    const emo = h('input', { class: 'input emo-in', placeholder: p && p.emoji ? p.emoji : '🙂', autocomplete: 'off', 'aria-label': 'Емодзі (необовʼязково)' });
    const save = () => {
      const nm = name.value.trim();
      if (!nm) { toast('Вкажіть назву'); name.focus(); return; }
      const e = firstGrapheme(emo.value);
      const sibs = categories(kind).filter(c => (c.parent || '') === (parent || ''));
      const order = sibs.reduce((m, c) => Math.max(m, Number(c.order) || 0), 0) + 10;
      const row = { id: (kind === 'income' ? 'i' : 'c') + uid(), kind, parent: parent || '', name: nm, emoji: e || (p && p.emoji) || '', order, color: '', hidden: 0, deleted: 0 };
      put('categories', row);
      toast('Категорію додано');
      pick(row);
    };
    name.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
    setTimeout(() => name.focus(), 50);
    return h('section', { class: 'pick-add' },
      h('h3', { class: 'sec-title' }, p ? 'Нова підкатегорія в «' + p.name + '»' : (kind === 'income' ? 'Нова категорія доходу' : 'Нова категорія')),
      h('div', { class: 'pick-add-row' }, emo, name),
      h('button', { class: 'btn btn-primary', onclick: save }, 'Додати й обрати'),
      h('button', { class: 'btn btn-ghost', style: 'width:100%', onclick: () => { adding = null; draw(); } }, 'Скасувати'));
  }

  function drawList(tops, pop, out) {
    // групи без підкатегорій ідуть на своєму місці в порядку, сусідні — одним блоком
    let loose = [];
    const flush = () => { if (loose.length) { out.push(section('', loose.map(c => row(c)))); loose = []; } };
    tops.forEach(p => {
      const kids = sortCats(kidsOf(p.id).filter(c => !c.hidden), mode, pop);
      if (!kids.length) { loose.push(p); return; }
      flush();
      out.push(section((p.emoji ? p.emoji + ' ' : '') + p.name, kids.map(k => row(k))));
    });
    flush();
  }

  function drawTiles(tops, pop, out) {
    const g = group ? cat(group) : null;
    if (g) {
      const kids = sortCats(kidsOf(g.id).filter(c => !c.hidden), mode, pop);
      out.push(h('div', { class: 'ctiles-head' },
        h('button', { class: 'ctiles-back', 'aria-label': 'Назад до груп', onclick: () => { group = null; draw(); } }, icon('back')),
        h('h3', null, (g.emoji ? g.emoji + ' ' : '') + g.name), h('span')));
      out.push(h('div', { class: 'ctiles' }, kids.map(k => tile(k, 0, () => pick(k))), addTile(g.id)));
      return;
    }
    out.push(h('div', { class: 'ctiles' }, tops.map(p => {
      const n = kidsOf(p.id).filter(c => !c.hidden).length;
      return tile(p, n, () => (n ? (group = p.id, draw(), s.body.scrollTop = 0) : pick(p)));
    }), addTile('')));
  }

  function draw() {
    drawControls();
    const pop = popularity();
    const tops = sortCats(topCats(kind).filter(c => !c.hidden), mode, pop);
    const out = [];
    if (adding) {
      out.push(addForm(adding.parent));
    } else if (q) {
      // пошук: плоский список кінцевих категорій із назвою групи
      const found = [];
      tops.forEach(p => {
        const kids = kidsOf(p.id).filter(c => !c.hidden);
        if (!kids.length) { if (p.name.toLowerCase().includes(q)) found.push([p, '']); return; }
        const pm = p.name.toLowerCase().includes(q);
        kids.forEach(k => { if (pm || k.name.toLowerCase().includes(q)) found.push([k, p.name]); });
      });
      out.push(found.length ? section('', found.map(([c, sub]) => row(c, sub))) : h('p', { class: 'empty' }, 'Нічого не знайдено'));
    } else if (view === 'tiles') {
      drawTiles(tops, pop, out);
    } else {
      drawList(tops, pop, out);
    }
    s.body.replaceChildren(...out);
    // прокрутити до обраної
    if (sel && !q && !adding && view === 'list') {
      const btns = [...s.body.querySelectorAll('.pick-row')];
      const i = btns.findIndex(b => b.querySelector('[aria-label="Обрано"]'));
      if (i > 3) btns[i].scrollIntoView({ block: 'center' });
    }
  }
  draw();
}
