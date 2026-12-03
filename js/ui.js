// Шторки, тости, діалоги.
import { h, icon } from './util.js';

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/** Нижня шторка. sub — закріплений блок під заголовком (пошук, сегменти). Повертає {close, body}. */
export function sheet({ title, sub, onClose } = {}) {
  const root = document.getElementById('overlay-root');
  const body = h('div', { class: 'sheet-body' });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
  };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const wrap = h('div', { class: 'sheet-wrap', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
    h('div', { class: 'sheet-back', onclick: close }),
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-grab', 'aria-hidden': 'true' }),
      h('div', { class: 'sheet-head' }, h('span'), h('h2', null, title || ''),
        h('button', { class: 'closex', 'aria-label': 'Закрити', onclick: close }, icon('close'))),
      sub ? h('div', { class: 'sheet-sub' }, sub) : null,
      body));
  root.append(wrap);
  document.addEventListener('keydown', onKey);
  return { close, body };
}

/** Список варіантів у шторці з галочкою. items: [{id, label, emoji?, value?}] */
export function choose(title, items, selected, onPick) {
  const s = sheet({ title });
  const emo = items.some(it => it.emoji);
  s.body.append(h('div', { class: 'group' }, items.map(it =>
    h('button', { class: 'pick-row' + (emo ? '' : ' noemo'), onclick: () => { s.close(); onPick(it.id); } },
      emo ? h('span', { class: 'e', 'aria-hidden': 'true' }, it.emoji || '') : null,
      h('span', { class: 'pick-main' }, h('span', { class: 'pick-name' }, it.label), it.value != null ? h('span', { class: 'pick-val' }, it.value) : null),
      it.id === selected ? h('span', { role: 'img', 'aria-label': 'Обрано', style: 'display:contents' }, icon('check')) : h('span')))));
  return s;
}

/** Підтвердження без системного confirm(). */
export function ask(title, text, okLabel, danger) {
  return new Promise(resolve => {
    let done = false;
    const s = sheet({ title, onClose: () => { if (!done) resolve(false); } });
    s.body.append(
      text ? h('p', { class: 'muted', style: 'margin:0 0 16px;line-height:1.45;font-size:15px' }, text) : null,
      h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), style: 'width:100%', onclick: () => { done = true; s.close(); resolve(true); } }, okLabel),
      h('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => s.close() }, 'Скасувати'));
  });
}
