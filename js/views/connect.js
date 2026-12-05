// Перший запуск: підключення до таблиці (адреса веб-застосунку + ключ).
import { h } from '../util.js';
import { state, save, emit } from '../store.js';
import { ping, syncNow, redeemCode } from '../sync.js';

const b64 = raw => btoa(unescape(encodeURIComponent(raw))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
/** Одноразовий код: 8 символів без 0/O/1/I, показуємо як ABCD-EFGH. */
const CODE_RE = /^[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}$/i;
export const fmtCode = c => c.slice(0, 4) + '-' + c.slice(4);

/**
 * Посилання для іншого пристрою (0.6.1): …#pair=<base64(адреса|код)>. Код одноразовий і діє 10 хвилин,
 * ключа в посиланні немає. Без коду (старий скрипт) — як раніше, з ключем: #connect=<base64(адреса|ключ)>.
 */
export function makeConnectLink(code) {
  const base = location.origin + location.pathname;
  if (code) return base + '#pair=' + b64(state.config.url + '|' + code);
  return base + '#connect=' + b64(state.config.url + '|' + state.config.token);
}

/** Розібрати посилання: {url, code} або {url, token} (старі посилання). */
function parseLink(text) {
  const m = String(text || '').match(/#(pair|connect)=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const raw = unb64(m[2]);
    const i = raw.lastIndexOf('|');
    const url = raw.slice(0, i), v = raw.slice(i + 1);
    return m[1] === 'pair' ? { url, code: v } : { url, token: v };
  } catch (e) {
    return null;
  }
}

export function readConnectLink() {
  if (!/^#(pair|connect)=/.test(location.hash)) return null;
  const parsed = parseLink(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  return parsed;
}

export function renderConnect(prefill, done) {
  const url = h('input', { class: 'input', type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', value: prefill ? prefill.url : '', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  const token = h('input', { class: 'input', type: 'password', placeholder: 'Код ABCD-EFGH або ключ (32 символи)', value: prefill ? (prefill.code ? fmtCode(prefill.code) : prefill.token) : '', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  if (prefill && prefill.code) token.type = 'text';
  const err = h('p', { class: 'err', role: 'alert' });
  // вставили посилання з іншого пристрою — розбираємо його в обидва поля
  url.addEventListener('input', () => {
    const p = parseLink(url.value);
    if (!p) return;
    url.value = p.url;
    token.type = p.code ? 'text' : 'password';
    token.value = p.code ? fmtCode(p.code) : p.token;
  });
  const btn = h('button', { class: 'btn btn-primary', style: 'margin-top:4px' }, 'Підключити');
  btn.onclick = async () => {
    err.textContent = '';
    const u = url.value.trim(), t = token.value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(u)) { err.textContent = 'Вставте адресу веб-застосунку — вона закінчується на /exec.'; return; }
    const isCode = CODE_RE.test(t);
    if (!isCode && t.length < 16) { err.textContent = 'Вставте код з іншого пристрою або ключ доступу з листа «Підключення».'; return; }
    btn.disabled = true;
    btn.textContent = 'Перевіряю…';
    try {
      const key = isCode ? await redeemCode(u, t) : t;
      await ping(u, key);
      state.config = { url: u, token: key };
      state.cursor = 0;
      save(true);
      emit();
      done();
      syncNow();
    } catch (e) {
      err.textContent = /fetch|network|load failed|abort/i.test(e.message) ? 'Не вдалося достукатися до таблиці. Перевірте інтернет і що доступ розгортання — «Anyone».' : e.message;
      if (isCode && !/достукатися/.test(err.textContent)) token.value = '';
      btn.disabled = false;
      btn.textContent = 'Підключити';
    }
  };
  return h('main', { class: 'screen', style: 'padding-bottom:40px' },
    h('h1', { class: 'title', style: 'margin:24px 0 8px' }, 'Підключення до таблиці'),
    h('p', { class: 'muted', style: 'margin:0 0 20px;line-height:1.5' }, 'Найпростіше — відкрити посилання, створене в налаштуваннях на іншому пристрої: адреса й одноразовий код підставляться самі. Або візьміть адресу й ключ у таблиці «Фінанси — трекер» на листі «Підключення».'),
    h('div', { class: 'card', style: 'padding:16px' },
      h('label', { class: 'field' }, h('span', null, 'Адреса веб-застосунку'), url),
      h('label', { class: 'field' }, h('span', null, 'Код або ключ доступу'), token),
      btn, err));
}
