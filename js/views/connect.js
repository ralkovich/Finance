// Перший запуск: підключення до таблиці (адреса веб-застосунку + ключ).
import { h } from '../util.js';
import { state, save, emit } from '../store.js';
import { ping, syncNow } from '../sync.js';

/** Посилання для іншого пристрою: …#connect=<base64(url|key)>. Ключ лишається у фрагменті — на сервер він не йде. */
export function makeConnectLink() {
  const raw = state.config.url + '|' + state.config.token;
  const b64 = btoa(unescape(encodeURIComponent(raw))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + '#connect=' + b64;
}

export function readConnectLink() {
  const m = location.hash.match(/^#connect=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const raw = decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))));
    const i = raw.lastIndexOf('|');
    return { url: raw.slice(0, i), token: raw.slice(i + 1) };
  } catch (e) {
    return null;
  }
}

export function renderConnect(prefill, done) {
  const url = h('input', { class: 'input', type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', value: prefill ? prefill.url : '', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  const token = h('input', { class: 'input', type: 'password', placeholder: '32 символи', value: prefill ? prefill.token : '', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  const err = h('p', { class: 'err', role: 'alert' });
  // вставили посилання з іншого пристрою — розбираємо його в обидва поля
  url.addEventListener('input', () => {
    const m = url.value.match(/#connect=([A-Za-z0-9_-]+)/);
    if (!m) return;
    try {
      const raw = decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))));
      const i = raw.lastIndexOf('|');
      url.value = raw.slice(0, i);
      token.value = raw.slice(i + 1);
    } catch (e) { /* не наше посилання */ }
  });
  const btn = h('button', { class: 'btn btn-primary', style: 'margin-top:4px' }, 'Підключити');
  btn.onclick = async () => {
    err.textContent = '';
    const u = url.value.trim(), t = token.value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(u)) { err.textContent = 'Вставте адресу веб-застосунку — вона закінчується на /exec.'; return; }
    if (t.length < 16) { err.textContent = 'Вставте ключ доступу з листа «Підключення».'; return; }
    btn.disabled = true;
    btn.textContent = 'Перевіряю…';
    try {
      await ping(u, t);
      state.config = { url: u, token: t };
      state.cursor = 0;
      save(true);
      emit();
      done();
      syncNow();
    } catch (e) {
      err.textContent = /fetch|network|load failed|abort/i.test(e.message) ? 'Не вдалося достукатися до таблиці. Перевірте інтернет і що доступ розгортання — «Anyone».' : e.message;
      btn.disabled = false;
      btn.textContent = 'Підключити';
    }
  };
  return h('main', { class: 'screen', style: 'padding-bottom:40px' },
    h('h1', { class: 'title', style: 'margin:24px 0 8px' }, 'Підключення до таблиці'),
    h('p', { class: 'muted', style: 'margin:0 0 20px;line-height:1.5' }, 'Адресу і ключ знайдете в таблиці «Фінанси — трекер» на листі «Підключення». Або вставте в поле адреси посилання з налаштувань іншого пристрою — ключ підставиться сам.'),
    h('div', { class: 'card', style: 'padding:16px' },
      h('label', { class: 'field' }, h('span', null, 'Адреса веб-застосунку'), url),
      h('label', { class: 'field' }, h('span', null, 'Ключ доступу'), token),
      btn, err));
}
