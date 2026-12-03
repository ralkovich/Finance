// Вибір категорії: [емодзі] [назва], сортування вручну / популярні / А–Я, швидкий фільтр.
import { h } from '../util.js';
import { state, topCats, kidsOf, sortCats, popularity, setPref } from '../store.js';
import { sheet } from '../ui.js';

const MODES = [['manual', 'Вручну'], ['popular', 'Популярні'], ['alpha', 'А–Я']];

export function openPicker(kind, selectedId, onPick) {
  let mode = state.prefs.catSort || 'manual';
  let q = '';
  const segEl = h('div', { class: 'seg', role: 'group', 'aria-label': 'Сортування' });
  const s = sheet({ title: kind === 'income' ? 'Категорія доходу' : 'Категорія', head: segEl });
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Пошук категорії', style: 'margin-bottom:10px', autocomplete: 'off',
    oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } });
  const listEl = h('div');
  s.body.append(search, listEl);

  const pick = c => { s.close(); onPick(c); };
  const chip = c => h('button', { class: 'chip', 'aria-pressed': c.id === selectedId ? 'true' : 'false', onclick: () => pick(c) },
    h('span', { 'aria-hidden': 'true' }, c.emoji || '•'), c.name);

  function drawSeg() {
    segEl.replaceChildren(...MODES.map(([m, label]) => h('button', { 'aria-pressed': m === mode ? 'true' : 'false',
      onclick: () => { mode = m; setPref('catSort', m); drawSeg(); draw(); } }, label)));
  }
  function draw() {
    const pop = popularity();
    const tops = sortCats(topCats(kind).filter(c => !c.hidden), mode, pop);
    const groups = [];
    tops.forEach(p => {
      const kids = sortCats(kidsOf(p.id).filter(c => !c.hidden), mode, pop);
      const match = c => !q || c.name.toLowerCase().includes(q);
      if (!kids.length) {
        if (!match(p)) return;
        groups.push(h('div', { class: 'cat-group' },
          h('button', { class: 'cat-head', onclick: () => pick(p), 'aria-pressed': p.id === selectedId ? 'true' : 'false' },
            h('span', { class: 'e', 'aria-hidden': 'true' }, p.emoji || '•'), p.name,
            p.id === selectedId ? h('span', { class: 'faint' }, '✓') : h('span'))));
        return;
      }
      const shown = match(p) ? kids : kids.filter(match);
      if (!shown.length) return;
      groups.push(h('div', { class: 'cat-group' },
        h('div', { class: 'cat-head' }, h('span', { class: 'e', 'aria-hidden': 'true' }, p.emoji || '•'), p.name, h('span')),
        h('div', { class: 'cat-kids' }, shown.map(chip))));
    });
    listEl.replaceChildren(...(groups.length ? groups : [h('p', { class: 'empty' }, 'Нічого не знайдено')]));
  }
  drawSeg();
  draw();
}
