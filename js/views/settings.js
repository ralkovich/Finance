// Налаштування: вигляд, введення й категорії, безпека й синхронізація.
import { h, icon } from '../util.js';
import { state, emit, setPref, save, pendingCount, categories, profileOf, retryRejected, cat } from '../store.js';
import { switchProfile, avatar } from './profile.js';
import { syncNow, pairCode, reasonText, reloadAll } from '../sync.js';
import { makeConnectLink, fmtCode } from './connect.js';
import { fontById } from '../theme.js';
import { toggleRow, linkRow } from './common.js';
import { toast, ask, choose, sheet } from '../ui.js';
import { enablePin, disablePin, wipeDevice, showLock } from './lock.js';

export const VERSION = '0.7.0';

/** «Завантажити все з таблиці заново»: підхопити рядки, видалені в таблиці вручну. Невідправлене не чіпаємо. */
async function reloadFromSheet() {
  if (!(await ask('Завантажити все з таблиці заново?',
    'Дані на цьому пристрої оновляться з таблиці: зникнуть записи, які видалили в таблиці вручну. Невідправлені зміни залишаться й підуть у таблицю.',
    'Завантажити'))) return;
  toast('Завантажую з таблиці…');
  let g = await reloadAll();
  if (g) {
    const what = { tx: 'записів', categories: 'категорій', accounts: 'рахунків' }[g.table] || 'рядків';
    if (!(await ask('У таблиці значно менше ' + what,
      'У таблиці ' + g.server + ', а на пристрої ' + g.local + '. Можливо, рядки видалили випадково — перевірте таблицю (File → Version history). Прибрати їх з пристрою все одно?',
      'Прибрати все одно', true))) return;
    g = await reloadAll(true);
  }
  toast(state.sync.status === 'ok' ? 'Дані з таблиці завантажено' : (state.sync.error || 'Немає звʼязку з таблицею'));
}

/** «Сховати суми» вимикається лише тут; з PIN-кодом — після PIN-коду (довге натискання на головній лише вмикає). */
async function setHideAmounts(v) {
  if (!v && state.prefs.pinHash && !(await showLock('check'))) { emit(); return; }
  setPref('hideAmounts', v);
  emit();
}
const SORTS = [['manual', 'Вручну'], ['popular', 'Популярні'], ['alpha', 'А–Я']];

/** Записи, які таблиця не прийняла: що це, чому, і що з ними зробити. */
function rejectedBlock() {
  const label = x => {
    const r = x.row || {};
    if (x.table === 'tx') {
      const c = cat(r.category);
      return [r.date, r.amount != null ? r.amount + ' ' + (r.currency === 'USD' ? '$' : '₴') : '', c ? c.name : '', r.note].filter(Boolean).join(' · ');
    }
    return ({ categories: 'категорія', accounts: 'рахунок', rates: 'курс', settings: 'налаштування профілю' }[x.table] || x.table) + ' ' + (r.name || r.id || '');
  };
  const discard = async () => {
    if (!(await ask('Прибрати з пристрою?', 'Ці зміни зникнуть з цього пристрою (у таблиці їх немає), а дані з таблиці завантажаться заново.', 'Прибрати', true))) return;
    state.rejected.forEach(x => {
      const t = state.tables[x.table];
      if (t) delete t[x.row.id];
    });
    state.rejected = [];
    state.cursor = 0;
    save(true);
    emit();
    syncNow();
  };
  return h('div', { class: 'card rejected', style: 'padding:14px 16px;margin-top:-4px' },
    h('p', { style: 'margin:0 0 8px;color:var(--neg);font-weight:600' }, 'Таблиця не прийняла: ' + state.rejected.length),
    h('p', { class: 'hint', style: 'margin:0 0 8px' }, 'Ці зміни є лише на цьому пристрої. Якщо скрипт таблиці щойно оновили — надішліть ще раз.'),
    h('ul', { style: 'margin:0 0 12px;padding-left:18px;font-size:14px;line-height:1.5' },
      state.rejected.slice(0, 8).map(x => h('li', null, label(x), h('span', { class: 'muted' }, ' — ' + reasonText(x.error))))),
    h('div', { style: 'display:flex;gap:8px' },
      h('button', { class: 'btn btn-primary', style: 'flex:1', onclick: () => { retryRejected(); toast('Надсилаю ще раз'); } }, 'Надіслати ще раз'),
      h('button', { class: 'btn btn-ghost', style: 'flex:1', onclick: discard }, 'Прибрати')));
}

/** «Підключити інший пристрій»: одноразовий код на 10 хвилин (на другому пристрої — посилання або ввести код). */
async function connectDevice() {
  const s = sheet({ title: 'Підключити інший пристрій' });
  const body = s.body;
  body.append(h('p', { class: 'muted' }, 'Створюю одноразовий код…'));
  let res;
  try {
    res = await pairCode();
  } catch (e) {
    body.replaceChildren(h('p', { class: 'err' }, /fetch|network|load failed|abort/i.test(e.message) ? 'Немає звʼязку з таблицею. Код створюється онлайн — спробуйте, коли буде інтернет.' : e.message));
    return;
  }
  const share = async link => {
    try {
      if (navigator.share) await navigator.share({ title: 'Фінанси', url: link });
      else { await navigator.clipboard.writeText(link); toast('Посилання скопійовано'); }
    } catch (e) {
      if (e && e.name !== 'AbortError') { await navigator.clipboard.writeText(link).catch(() => {}); toast('Посилання скопійовано'); }
    }
  };
  const copy = link => navigator.clipboard.writeText(link).then(() => toast('Посилання скопійовано'), () => toast('Не вдалося скопіювати'));
  if (!res) {
    // скрипт таблиці ще старий: кодів не знає — лишається посилання з ключем
    const link = makeConnectLink();
    body.replaceChildren(
      h('p', { class: 'muted', style: 'line-height:1.45' }, 'Скрипт таблиці ще старої версії, тому посилання міститиме сам ключ доступу. Надсилайте його лише собі й видаліть з переписки після підключення. Оновіть Code.gs — тоді тут буде одноразовий код на 10 хвилин.'),
      h('button', { class: 'btn btn-primary', style: 'width:100%', onclick: () => share(link) }, 'Поділитися посиланням з ключем'),
      h('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => copy(link) }, 'Скопіювати'));
    return;
  }
  const link = makeConnectLink(res.code);
  const left = h('p', { class: 'hint pair-left', style: 'text-align:center' });
  const tick = () => {
    const ms = res.expires - Date.now();
    if (!document.body.contains(left)) return clearInterval(timer);
    if (ms <= 0) { left.textContent = 'Код минув — закрийте й створіть новий.'; left.classList.add('neg'); return clearInterval(timer); }
    const m = Math.floor(ms / 60000), sec = Math.floor(ms / 1000) % 60;
    left.textContent = 'Діє ще ' + m + ':' + String(sec).padStart(2, '0') + ' і лише для одного пристрою.';
  };
  const timer = setInterval(tick, 1000);
  body.replaceChildren(
    h('p', { class: 'muted', style: 'line-height:1.45;margin-top:0' }, 'Відкрийте посилання на іншому пристрої — або на екрані «Підключення до таблиці» вставте адресу й введіть код.'),
    h('div', { class: 'pair-code num', 'data-link': link, style: 'font-size:34px;letter-spacing:4px;text-align:center;margin:8px 0 4px' }, fmtCode(res.code)),
    left,
    h('button', { class: 'btn btn-primary', style: 'width:100%', onclick: () => share(link) }, 'Поділитися посиланням'),
    h('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:8px', onclick: () => copy(link) }, 'Скопіювати посилання'));
  tick();
}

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

  const disconnect = () => wipeDevice('Відключити цей пристрій?', 'Дані в таблиці залишаться, на пристрої вони зітруться.', 'Відключити');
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
      toggleRow('Сховати суми', !!p.hideAmounts, setHideAmounts),
      linkRow('Google Таблиця', syncVal, () => syncNow().then(() => toast(state.sync.status === 'ok' ? 'Синхронізовано' : (state.sync.error || 'Немає звʼязку')))),
      linkRow('Завантажити все з таблиці заново', '', reloadFromSheet),
      linkRow('Підключити інший пристрій', '', connectDevice)),
    s.error ? h('p', { class: 'hint neg', style: 'margin-top:-8px' }, s.error) : null,
    state.storage.error ? h('p', { class: 'hint neg storage-err', style: 'margin-top:-8px' }, state.storage.error) : null,
    !state.storage.error && state.storage.warn ? h('p', { class: 'hint storage-warn', style: 'margin-top:-8px' }, state.storage.warn) : null,
    state.rejected.length ? rejectedBlock() : null,
    h('p', { class: 'hint', style: 'margin-top:-8px' }, 'PIN-код і «Сховати суми» діють лише на цьому пристрої. «Сховати суми» — для показу застосунку іншим: замість сум буде X XXX ₴, графіки й відсотки лишаються; швидко сховати — довге натискання на суму на головній, показати — лише тут. Рядок, видалений у таблиці вручну, зникне з пристрою після «Завантажити все з таблиці заново». Посилання для іншого пристрою одноразове й діє 10 хвилин; ключа доступу в ньому немає.'),
    h('div', { class: 'group' }, h('button', { class: 'row', style: 'color:var(--neg)', onclick: disconnect }, 'Відключити цей пристрій')),
    h('p', { class: 'hint', style: 'text-align:center' }, 'Фінанси ' + VERSION));
}
