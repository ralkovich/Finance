import { load, state, subscribe, onLocalChange } from './store.js';
import { startAutoSync, schedule } from './sync.js';
import { h, icon } from './util.js';
import { renderHome } from './views/home.js';
import { renderMoney } from './views/money.js';
import { renderSettings } from './views/settings.js';
import { renderAnalytics } from './views/analytics.js';
import { renderConnect, readConnectLink } from './views/connect.js';
import { openEntry } from './views/entry.js';

load();
const linkCfg = readConnectLink();
onLocalChange(() => schedule(400));

const app = document.getElementById('app');
const TABS = [
  { id: 'home', label: 'Головна', icon: 'home', href: '#/' },
  { id: 'money', label: 'Гроші', icon: 'wallet', href: '#/money' },
  { id: 'analytics', label: 'Аналітика', icon: 'chart', href: '#/analytics' },
  { id: 'settings', label: 'Налаштування', icon: 'gear', href: '#/settings' },
];

function tabbar(active) {
  const tab = t => h('a', { class: 'tab', href: t.href, 'aria-current': t.id === active ? 'page' : null, style: 'text-decoration:none' }, icon(t.icon), t.label);
  return h('nav', { class: 'tabbar', 'aria-label': 'Розділи' },
    tab(TABS[0]), tab(TABS[1]),
    h('button', { class: 'fab', 'aria-label': 'Додати запис', onclick: () => openEntry() }, icon('plus')),
    tab(TABS[2]), tab(TABS[3]));
}

let rafPending = false;
export function render() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    const y = window.scrollY;
    if (!state.config) {
      app.replaceChildren(renderConnect(linkCfg, () => { location.hash = '#/'; render(); }));
      return;
    }
    const [, page = '', arg] = (location.hash || '#/').split('/');
    let view, active = page || 'home';
    if (page === 'money') view = renderMoney(arg ? decodeURIComponent(arg) : null);
    else if (page === 'settings') view = renderSettings();
    else if (page === 'analytics') view = renderAnalytics();
    else { view = renderHome(); active = 'home'; }
    app.replaceChildren(view, tabbar(active));
    window.scrollTo(0, y);
  });
}

window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
subscribe(render);
render();
startAutoSync();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
