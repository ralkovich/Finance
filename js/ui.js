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

/**
 * Перетягування рядка за ручку (віджети, категорії): рядок їде за пальцем, сусіди розступаються;
 * відпустили — done(from, to). item — селектор рядка (усі діти його контейнера — такі ж рядки).
 * prepare(list) — перед виміром (напр. згорнути групи), повертає функцію «як було»; рядок лишається під пальцем.
 */
export function dragRow(e, done, { item = '.wrow', cancel, prepare } = {}) {
  if (e.button > 0) return;
  e.preventDefault();
  const handle = e.currentTarget;
  const rowEl = handle.closest(item);
  const list = rowEl.parentElement;
  const before = rowEl.getBoundingClientRect().top;
  const undo = prepare ? prepare(list) : null;
  const rows = [...list.children];
  const from = rows.indexOf(rowEl);
  const rects = rows.map(r => r.getBoundingClientRect());
  const hgt = rects[from].height;
  const gap = rows.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
  const base = before - rects[from].top; // наскільки рядок зсунувся після prepare
  const y0 = e.clientY;
  const minDy = rects[0].top - rects[from].top, maxDy = rects[rects.length - 1].bottom - rects[from].bottom;
  let to = from;
  try { handle.setPointerCapture(e.pointerId); } catch (_) { /* старі браузери */ }
  rowEl.classList.add('dragging');
  list.classList.add('sorting');
  const place = clientY => {
    const dy = Math.max(minDy, Math.min(maxDy, base + clientY - y0));
    rowEl.style.transform = 'translateY(' + dy + 'px)';
    const mid = rects[from].top + hgt / 2 + dy;
    to = rects.findIndex(r => mid < r.bottom);
    if (to < 0) to = rects.length - 1;
    rows.forEach((r, k) => {
      if (k === from) return;
      const step = hgt + gap;
      const shift = from < to && k > from && k <= to ? -step : from > to && k >= to && k < from ? step : 0;
      r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    });
  };
  place(y0);
  const onMove = ev => place(ev.clientY);
  const onUp = () => {
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', onUp);
    handle.removeEventListener('pointercancel', onUp);
    rowEl.classList.remove('dragging');
    list.classList.remove('sorting');
    rows.forEach(r => { r.style.transform = ''; });
    if (undo) undo();
    if (to !== from) done(from, to); else if (cancel) cancel();
  };
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp);
  handle.addEventListener('pointercancel', onUp);
}
