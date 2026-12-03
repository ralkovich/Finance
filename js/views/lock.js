// PIN-код: діє лише на цьому пристрої. Зберігається тільки хеш.
import { h, icon } from '../util.js';
import { state, setPref, save, emit } from '../store.js';
import { toast, ask } from '../ui.js';

const LEN = 4;
const RELOCK_MS = 60 * 1000;
let unlocked = false;
let hiddenAt = 0;
let open = null;

async function hashPin(pin) {
  const data = new TextEncoder().encode('fin-pin-v1:' + pin);
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // без захищеного контексту (лише локальна розробка)
  let x = 5381;
  for (const b of data) x = ((x << 5) + x + b) >>> 0;
  return 'w' + x.toString(16);
}

export const needsUnlock = () => !!state.prefs.pinHash && !unlocked;

/**
 * mode: 'unlock' — вхід; 'set' — придумати й повторити; 'check' — підтвердити поточний.
 * Повертає Promise<boolean>.
 */
export function showLock(mode = 'unlock') {
  if (open) return open.promise;
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  let pin = '', first = '', step = mode === 'set' ? 'new' : 'enter';
  const titleEl = h('h1');
  const dots = h('div', { class: 'dots', 'aria-hidden': 'true' });
  const live = h('p', { class: 'sr', 'aria-live': 'assertive' });
  const el = h('div', { class: 'lock', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'PIN-код' });

  const finish = ok => {
    el.remove();
    document.removeEventListener('keydown', onKey);
    open = null;
    resolve(ok);
  };
  const title = () => {
    titleEl.textContent = step === 'new' ? 'Придумайте PIN-код' : step === 'repeat' ? 'Повторіть PIN-код' : mode === 'check' ? 'Поточний PIN-код' : 'Введіть PIN-код';
  };
  const drawDots = () => dots.replaceChildren(...Array.from({ length: LEN }, (_, i) => h('i', { class: i < pin.length ? 'on' : '' })));
  const fail = msg => {
    dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
    live.textContent = msg;
    if (navigator.vibrate) navigator.vibrate(80);
    pin = ''; drawDots();
  };

  async function complete() {
    if (step === 'new') { first = pin; pin = ''; step = 'repeat'; title(); drawDots(); live.textContent = 'Повторіть PIN-код'; return; }
    if (step === 'repeat') {
      if (pin !== first) { step = 'new'; first = ''; title(); fail('PIN-коди не збіглися, спробуйте ще раз'); return; }
      setPref('pinHash', await hashPin(pin));
      save(true);
      unlocked = true;
      finish(true);
      return;
    }
    const ok = (await hashPin(pin)) === state.prefs.pinHash;
    if (!ok) { fail('Неправильний PIN-код'); return; }
    unlocked = true;
    finish(true);
  }
  function press(k) {
    if (k === '⌫') { pin = pin.slice(0, -1); drawDots(); return; }
    if (pin.length >= LEN) return;
    pin += k;
    drawDots();
    if (pin.length === LEN) setTimeout(complete, 90);
  }
  function onKey(e) {
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('⌫');
    else if (e.key === 'Escape' && mode !== 'unlock') finish(false);
    else return;
    e.preventDefault();
  }

  const forgot = async () => {
    if (!(await ask('Забули PIN-код?', 'Можна відключити цей пристрій: дані на ньому зітруться, а в таблиці залишаться. Потім підключіться знову за посиланням з іншого пристрою.', 'Відключити пристрій', true))) return;
    localStorage.removeItem('fin.v1');
    location.reload();
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  el.append(
    titleEl, dots, live,
    h('div', { class: 'pinpad' }, keys.map(k => k === ''
      ? h('span')
      : h('button', { class: k === '⌫' ? 'bs' : '', 'aria-label': k === '⌫' ? 'Стерти' : k, onclick: () => press(k) }, k === '⌫' ? icon('backspace') : k))),
    mode === 'unlock'
      ? h('button', { class: 'textbtn lock-link', onclick: forgot }, 'Забули PIN-код?')
      : h('button', { class: 'textbtn lock-link', onclick: () => finish(false) }, 'Скасувати'));
  title();
  drawDots();
  document.body.append(el);
  document.addEventListener('keydown', onKey);
  open = { promise };
  return promise;
}

export async function enablePin() {
  const ok = await showLock('set');
  if (ok) { toast('PIN-код увімкнено'); emit(); }
}
export async function disablePin() {
  const ok = await showLock('check');
  if (ok) { setPref('pinHash', ''); save(true); toast('PIN-код вимкнено'); emit(); }
}

/** Повторне блокування, якщо застосунок був у фоні довше хвилини. */
export function watchLock() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (state.prefs.pinHash && hiddenAt && Date.now() - hiddenAt > RELOCK_MS) { unlocked = false; showLock(); }
    hiddenAt = 0;
  });
}
