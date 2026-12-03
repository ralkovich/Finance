// Шторки, тости, діалоги.
import { h } from './util.js';

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/** Нижня шторка. Повертає {close, body}. */
export function sheet({ title, head, onClose } = {}) {
  const root = document.getElementById('overlay-root');
  const body = h('div', { class: 'sheet-body' });
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const wrap = h('div', { class: 'sheet-wrap', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
    h('div', { class: 'sheet-back', onclick: close }),
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-grab' }),
      h('div', { class: 'sheet-head' }, h('h2', null, title || ''), head || null),
      body));
  root.append(wrap);
  document.addEventListener('keydown', onKey);
  return { close, body };
}

/** Підтвердження без системного confirm(). */
export function ask(title, text, okLabel, danger) {
  return new Promise(resolve => {
    let done = false;
    const s = sheet({ title, onClose: () => { if (!done) resolve(false); } });
    s.body.append(
      text ? h('p', { class: 'muted', style: 'margin:0 0 16px' }, text) : null,
      h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), style: 'width:100%', onclick: () => { done = true; s.close(); resolve(true); } }, okLabel),
      h('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => { s.close(); } }, 'Скасувати'));
  });
}
