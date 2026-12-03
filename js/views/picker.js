// Вибір категорії: шторка зі списком за групами, пошук, сортування вручну / популярні / А–Я.
import { h, icon } from '../util.js';
import { state, topCats, kidsOf, sortCats, popularity, setPref, cat } from '../store.js';
import { sheet } from '../ui.js';

const MODES = [['manual', 'Вручну'], ['popular', 'Популярні'], ['alpha', 'А–Я']];

export function openPicker(kind, selectedId, onPick) {
  let mode = state.prefs.catSort || 'manual';
  let q = '';
  const segEl = h('div', { class: 'seg', role: 'group', 'aria-label': 'Сортування' });
  const search = h('label', { class: 'search' }, icon('search'),
    h('input', { type: 'search', placeholder: 'Пошук', 'aria-label': 'Пошук категорії', autocomplete: 'off', enterkeyhint: 'search',
      oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } }));
  const s = sheet({ title: kind === 'income' ? 'Категорія доходу' : 'Категорія', sub: [search, segEl] });
  const pick = c => { s.close(); onPick(c); };

  const row = (c, sub) => h('button', { class: 'pick-row', onclick: () => pick(c) },
    h('span', { class: 'e', 'aria-hidden': 'true' }, c.emoji || '•'),
    h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, c.name), sub ? h('span', { class: 'pick-val' }, sub) : null),
    c.id === selectedId ? h('span', { role: 'img', 'aria-label': 'Обрано', style: 'display:contents' }, icon('check')) : h('span'));
  const section = (title, rows) => h('section', { class: 'pick-sec' },
    title ? h('h3', { class: 'sec-title' }, title) : null,
    h('div', { class: 'group' }, rows));

  function drawSeg() {
    segEl.replaceChildren(...MODES.map(([m, label]) => h('button', { 'aria-pressed': m === mode ? 'true' : 'false',
      onclick: () => { mode = m; setPref('catSort', m); drawSeg(); draw(); } }, label)));
  }

  function draw() {
    const pop = popularity();
    const tops = sortCats(topCats(kind).filter(c => !c.hidden), mode, pop);
    const out = [];
    if (q) {
      // пошук: плоский список кінцевих категорій із назвою групи
      const found = [];
      tops.forEach(p => {
        const kids = kidsOf(p.id).filter(c => !c.hidden);
        if (!kids.length) { if (p.name.toLowerCase().includes(q)) found.push([p, '']); return; }
        const pm = p.name.toLowerCase().includes(q);
        kids.forEach(k => { if (pm || k.name.toLowerCase().includes(q)) found.push([k, p.name]); });
      });
      out.push(found.length ? section('', found.map(([c, sub]) => row(c, sub))) : h('p', { class: 'empty' }, 'Нічого не знайдено'));
    } else {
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
    s.body.replaceChildren(...out);
    // прокрутити до обраної
    const selected = cat(selectedId);
    if (selected && !q) {
      const btns = [...s.body.querySelectorAll('.pick-row')];
      const i = btns.findIndex(b => b.querySelector('[aria-label="Обрано"]'));
      if (i > 3) btns[i].scrollIntoView({ block: 'center' });
    }
  }
  drawSeg();
  draw();
}
