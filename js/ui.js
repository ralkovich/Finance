// Шторки, тости, діалоги.
import { h, icon } from './util.js';

let toastTimer;
let importantUntil = 0;
/** important — попередження про дані (памʼять, синк): звичайний тост («Збережено») його не перекриває. */
export function toast(msg, { important } = {}) {
  if (!important && Date.now() < importantUntil) return;
  const el = document.getElementById('toast');
  const ms = Math.max(2200, String(msg).length * 60);
  el.textContent = msg;
  el.classList.add('show');
  if (important) importantUntil = Date.now() + ms;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function hideToast() {
  clearTimeout(toastTimer);
  importantUntil = 0;
  document.getElementById('toast').classList.remove('show');
}

/** Нижня шторка. sub — закріплений блок під заголовком (пошук, сегменти). Повертає {close, body}. */
export function sheet({ title, sub, onClose, cls } = {}) {
  const root = document.getElementById('overlay-root');
  const body = h('div', { class: 'sheet-body' });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    stopFit();
    if (onClose) onClose();
  };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const wrap = h('div', { class: 'sheet-wrap' + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
    h('div', { class: 'sheet-back', onclick: close }),
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-grab', 'aria-hidden': 'true' }),
      h('div', { class: 'sheet-head' }, h('span'), h('h2', null, title || ''),
        h('button', { class: 'closex', 'aria-label': 'Закрити', onclick: close }, icon('close'))),
      sub ? h('div', { class: 'sheet-sub' }, sub) : null,
      body));
  root.append(wrap);
  document.addEventListener('keydown', onKey);
  const stopFit = fitToKeyboard(wrap);
  return { close, body };
}

/**
 * iPhone: клавіатура не стискає сторінку, а накриває її знизу — і шторка з результатами пошуку ховалась під нею.
 * Підганяємо шторку під видиму частину екрана (visualViewport): вона плавно піднімається над клавіатурою.
 */
function fitToKeyboard(wrap) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  let raf = 0;
  const fit = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const open = kb > 60;
      wrap.classList.toggle('kb', open);
      wrap.style.top = open ? Math.round(vv.offsetTop) + 'px' : '';
      wrap.style.height = open ? Math.round(vv.height) + 'px' : '';
    });
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
  return () => { cancelAnimationFrame(raf); vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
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

/** Підтвердження без системного confirm(). overLock — поверх екрана PIN-коду («Забули PIN-код?»). */
export function ask(title, text, okLabel, danger, { overLock } = {}) {
  return new Promise(resolve => {
    let done = false;
    const s = sheet({ title, cls: overLock ? 'over-lock' : '', onClose: () => { if (!done) resolve(false); } });
    s.body.append(
      text ? h('p', { class: 'muted', style: 'margin:0 0 16px;line-height:1.45;font-size:15px' }, text) : null,
      h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), style: 'width:100%', onclick: () => { done = true; s.close(); resolve(true); } }, okLabel),
      h('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => s.close() }, 'Скасувати'));
  });
}
