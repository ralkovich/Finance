import { h, icon } from '../util.js';
import { state, save, emit, setPref, pendingCount } from '../store.js';
import { syncNow } from '../sync.js';
import { makeConnectLink } from './connect.js';
import { toast, ask } from '../ui.js';

export const VERSION = '0.2.0';

export function renderSettings() {
  const s = state.sync;
  const last = s.last ? new Date(s.last).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) : 'ще не було';
  const sortSeg = h('div', { class: 'seg' }, [['manual', 'Вручну'], ['popular', 'Популярні'], ['alpha', 'А–Я']].map(([m, l]) =>
    h('button', { 'aria-pressed': state.prefs.catSort === m ? 'true' : 'false', onclick: () => { setPref('catSort', m); emit(); } }, l)));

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
    if (!(await ask('Відключити цей пристрій?', pendingCount() ? 'Є невідправлені зміни: ' + pendingCount() + '. Вони пропадуть.' : 'Дані в таблиці залишаться, на пристрої вони зітруться.', 'Відключити', true))) return;
    localStorage.removeItem('fin.v1');
    location.reload();
  };

  return h('main', { class: 'screen' },
    h('div', { class: 'topbar' }, h('h1', { class: 'title' }, 'Налаштування')),
    h('h2', { class: 'subtitle' }, 'Синхронізація'),
    h('div', { class: 'rows' },
      h('div', { class: 'rowline' }, h('span', null, 'Остання'), h('span', { class: 'val' }, last)),
      h('div', { class: 'rowline' }, h('span', null, 'Чекають відправки'), h('span', { class: 'val' }, String(pendingCount()))),
      s.error ? h('div', { class: 'rowline' }, h('span', null, 'Помилка'), h('span', { class: 'val neg' }, s.error)) : null,
      h('button', { class: 'rowline', style: 'color:var(--blue);font-weight:500', onclick: () => syncNow().then(() => toast(state.sync.status === 'ok' ? 'Синхронізовано' : (state.sync.error || 'Немає звʼязку'))) }, 'Синхронізувати зараз')),
    h('h2', { class: 'subtitle' }, 'Категорії'),
    h('div', { class: 'card' }, h('div', { class: 'muted', style: 'font-size:14px;margin-bottom:8px' }, 'Порядок у списку категорій'), sortSeg),
    h('h2', { class: 'subtitle' }, 'Пристрої'),
    h('div', { class: 'rows' },
      h('button', { class: 'rowline', onclick: copyLink }, h('span', null, 'Посилання для іншого пристрою'), icon('chev')),
      h('button', { class: 'rowline', style: 'color:var(--red)', onclick: disconnect }, 'Відключити цей пристрій')),
    h('p', { class: 'hint' }, 'Посилання містить ключ доступу. Надсилайте його лише собі або членам сімʼї.'),
    h('p', { class: 'hint', style: 'margin-top:24px;text-align:center' }, 'Фінанси ' + VERSION));
}
