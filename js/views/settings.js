// Налаштування: вигляд, введення й категорії, безпека й синхронізація.
import { h, icon } from '../util.js';
import { state, emit, setPref, pendingCount, categories, profileOf } from '../store.js';
import { switchProfile, avatar } from './profile.js';
import { syncNow } from '../sync.js';
import { makeConnectLink } from './connect.js';
import { fontById } from '../theme.js';
import { toggleRow, linkRow } from './common.js';
import { toast, ask, choose } from '../ui.js';
import { enablePin, disablePin } from './lock.js';

export const VERSION = '0.5.0';
const SORTS = [['manual', 'Вручну'], ['popular', 'Популярні'], ['alpha', 'А–Я']];

function ago(ts) {
  if (!ts) return 'ще не було';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'щойно';
  if (s < 3600) return Math.round(s / 60) + ' хв тому';
  return new Date(ts).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
}

export function renderSettings() {
  const p = state.prefs;
  const pref = (k, v) => { setPref(k, v); emit(); };
  const sec = (title, ...rows) => h('section', null, h('h2', { class: 'sec-title' }, title), h('div', { class: 'group' }, rows));

  const themeSeg = h('div', { class: 'row' }, h('span', null, 'Тема'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Тема', style: 'width:234px' },
      [['system', 'Системна'], ['light', 'Світла'], ['dark', 'Темна']].map(([v, l]) =>
        h('button', { 'aria-pressed': (p.theme || 'system') === v ? 'true' : 'false', onclick: () => pref('theme', v) }, l))));

  const copyLink = async () => {
    const link = makeConnectLink();
    try {
      if (navigator.share) await navigator.share({ title: 'Фінанси', url: link });
      else { await navigator.clipboard.writeText(link); toast('Посилання скопійовано'); }
    } catch (e) {
      if (e && e.name !== 'AbortError') { await navigator.clipboard.writeText(link).catch(() => {}); toast('Посилання скопійовано'); }
    }
  };
  const disconnect = async () => {
    const n = pendingCount();
    if (!(await ask('Відключити цей пристрій?', n ? 'Є невідправлені зміни: ' + n + '. Вони пропадуть.' : 'Дані в таблиці залишаться, на пристрої вони зітруться.', 'Відключити', true))) return;
    localStorage.removeItem('fin.v1');
    location.reload();
  };
  const s = state.sync;
  const n = pendingCount();
  const syncVal = s.status === 'error' ? 'помилка' : s.status === 'offline' ? 'офлайн' : n ? 'не відправлено: ' + n : ago(s.last);
  const sortLabel = (SORTS.find(x => x[0] === p.catSort) || SORTS[0])[1];

  const prof = profileOf(p.profile);
  return h('main', { class: 'screen stack' },
    h('div', { class: 'topbar' }, h('h1', { class: 'title' }, 'Налаштування')),
    sec('Профіль',
      h('button', { class: 'row', onclick: switchProfile }, h('span', { class: 'row-prof' }, avatar(prof), prof ? prof.name : 'Не обрано'),
        h('span', { class: 'val' }, 'Змінити', icon('chev'))),
      linkRow('Головна: віджети', '', null, { href: '#/settings/home' })),
    h('p', { class: 'hint', style: 'margin-top:-8px' }, s.noSettings
      ? 'Таблиця ще на старій версії скрипта: налаштування профілю поки живуть лише на цьому пристрої. Оновіть Code.gs (Extensions → Apps Script → Deploy → Manage deployments → New version).'
      : 'Тема, шрифт, віджети головної й порядок категорій зберігаються в таблиці для профілю — на іншому пристрої вони підтягнуться самі.'),
    sec('Вигляд',
      themeSeg,
      linkRow('Шрифт', fontById(p.font).label, null, { href: '#/settings/fonts' }),
      toggleRow('Жирні цифри', !!p.boldNums, v => pref('boldNums', v)),
      toggleRow('Жирний символ валюти', !!p.boldCur, v => pref('boldCur', v)),
      toggleRow('Підписи в нижній панелі', p.tabLabels !== false, v => pref('tabLabels', v))),
    sec('Введення й категорії',
      toggleRow('Ряд частих категорій', !!p.quickRow, v => pref('quickRow', v)),
      linkRow('Порядок категорій', sortLabel, () => choose('Порядок категорій', SORTS.map(([id, label]) => ({ id, label })), p.catSort || 'manual', v => pref('catSort', v))),
      linkRow('Категорії витрат', String(categories('expense').length), null, { href: '#/settings/categories/expense' }),
      linkRow('Категорії доходів', String(categories('income').length), null, { href: '#/settings/categories/income' })),
    sec('Безпека й синхронізація',
      toggleRow('Вхід за PIN-кодом', !!p.pinHash, v => (v ? enablePin() : disablePin())),
      toggleRow('Сховати суми', !!p.hideAmounts, v => { pref('hideAmounts', v); }),
      linkRow('Google Таблиця', syncVal, () => syncNow().then(() => toast(state.sync.status === 'ok' ? 'Синхронізовано' : (state.sync.error || 'Немає звʼязку')))),
      linkRow('Підключити інший пристрій', '', copyLink)),
    s.error ? h('p', { class: 'hint neg', style: 'margin-top:-8px' }, s.error) : null,
    h('p', { class: 'hint', style: 'margin-top:-8px' }, 'PIN-код і «Сховати суми» діють лише на цьому пристрої. «Сховати суми» — для показу застосунку іншим: замість сум буде X XXX ₴, графіки й відсотки лишаються; швидко — довге натискання на суму на головній. Посилання для іншого пристрою містить ключ доступу — надсилайте його лише собі або членам сімʼї.'),
    h('div', { class: 'group' }, h('button', { class: 'row', style: 'color:var(--neg)', onclick: disconnect }, 'Відключити цей пристрій')),
    h('p', { class: 'hint', style: 'text-align:center' }, 'Фінанси ' + VERSION));
}
