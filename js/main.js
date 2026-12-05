import { load, preloadUi, flush, state, subscribe, onLocalChange, onSaveError, requestPersist } from './store.js';
import { healthy } from './db.js';
import { startAutoSync, schedule, onSyncNotice } from './sync.js';
import { toast } from './ui.js';
import { h, icon, todayStr } from './util.js';
import { applyPrefs } from './theme.js';
import { renderHome } from './views/home.js';
import { renderMoney } from './views/money.js';
import { renderSettings } from './views/settings.js';
import { renderAnalytics } from './views/analytics.js';
import { renderCategories, renderCategoryEdit, resetCategoryDraft } from './views/categories.js';
import { renderFonts } from './views/fonts.js';
import { renderRecords } from './views/records.js';
import { renderAccountEdit, resetAccountDraft } from './views/accounts.js';
import { renderConnect, readConnectLink } from './views/connect.js';
import { openEntry } from './views/entry.js';
import { needsUnlock, showLock, watchLock } from './views/lock.js';
import { renderHomeSettings } from './views/widgets.js';
import { renderSpend } from './views/spend.js';
import { showProfilePick } from './views/profile.js';
import { renderEvents } from './views/events.js';
import { renderYear } from './views/year.js';
import { rollSel } from './views/common.js';

let linkCfg = null;
const app = document.getElementById('app');
const TABS = [
  { id: 'home', label: 'Головна', icon: 'home', href: '#/' },
  { id: 'money', label: 'Гроші', icon: 'wallet', href: '#/money' },
  { id: 'analytics', label: 'Аналітика', icon: 'chart', href: '#/analytics' },
  { id: 'settings', label: 'Налаштування', icon: 'gear', href: '#/settings' },
];

function tabbar(active) {
  const tab = t => h('a', { class: 'tab', href: t.href, 'aria-label': t.label, 'aria-current': t.id === active ? 'page' : null }, icon(t.icon), h('span', null, t.label));
  return h('nav', { class: 'tabbar' + (state.prefs.tabLabels === false ? ' nolabels' : ''), 'aria-label': 'Розділи' },
    tab(TABS[0]), tab(TABS[1]),
    h('button', { class: 'fab', 'aria-label': 'Додати запис', onclick: () => openEntry() }, icon('plus')),
    tab(TABS[2]), tab(TABS[3]));
}

let rafPending = false;
let lastHash = null;
let deferred = false;
// поки людина друкує в полі на тому самому екрані, не перемальовуємо (щоб не злітав фокус)
const typing = () => {
  const a = document.activeElement;
  return a && app.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'color';
};
app.addEventListener('focusout', () => { if (deferred) { deferred = false; setTimeout(render, 0); } });

export function render() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    if (state.config && location.hash === lastHash && typing()) { deferred = true; return; }
    // поки тягнуть віджет у налаштуваннях — не перемальовуємо (після відпускання перемалюється саме)
    if (state.config && location.hash === lastHash && app.querySelector('.dragging')) return;
    lastHash = location.hash;
    rollSel();
    applyPrefs();
    const y = window.scrollY;
    if (!state.config) {
      app.replaceChildren(renderConnect(linkCfg, () => { location.hash = '#/'; render(); }));
      return;
    }
    const parts = (location.hash || '#/').replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const page = parts[0] || 'home';
    let view, active = page;
    if (page === 'money' && parts[1] === 'account') view = renderAccountEdit(parts[2] || 'new');
    else if (page === 'money') view = renderMoney(parts[1] || null);
    else if (page === 'records') { view = renderRecords(); active = 'home'; }
    else if (page === 'cats') { view = renderSpend(parts.slice(1)); active = 'home'; }
    else if (page === 'analytics') view = renderAnalytics();
    else if (page === 'events') { view = renderEvents(parts.slice(1)); active = 'analytics'; }
    else if (page === 'year') { view = renderYear(parts.slice(1)); active = 'analytics'; }
    else if (page === 'settings') {
      if (parts[1] === 'fonts') view = renderFonts();
      else if (parts[1] === 'home') view = renderHomeSettings();
      else if (parts[1] === 'categories') view = renderCategories(parts[2] === 'income' ? 'income' : 'expense');
      else if (parts[1] === 'category') view = renderCategoryEdit(parts[2], parts[3], parts[4]);
      else view = renderSettings();
    } else { view = renderHome(); active = 'home'; }
    if (!(page === 'settings' && parts[1] === 'category')) resetCategoryDraft();
    if (!(page === 'money' && parts[1] === 'account')) resetAccountDraft();
    app.replaceChildren(view, tabbar(active));
    window.scrollTo(0, y);
    if (!state.prefs.profile) showProfilePick();
  });
}

// зараз нічого не вводять — можна перезавантажити сторінку
const idle = () => !document.getElementById('overlay-root').children.length && !document.querySelector('.lock') && !document.querySelector('.profile-pick');
let reloading = false;
async function reload() {
  if (reloading) return;
  reloading = true;
  await flush();
  location.reload();
}

async function boot() {
  // тема — ще до читання памʼяті, щоб екран не блимав
  preloadUi();
  applyPrefs();
  await load();
  applyPrefs();
  linkCfg = readConnectLink();
  onLocalChange(() => schedule(400));
  // памʼять пристрою не записалась — кажемо одразу (не частіше ніж раз на 20 с), а на головній лишається смужка
  let saveWarned = 0;
  onSaveError(msg => {
    if (Date.now() - saveWarned > 20000) { saveWarned = Date.now(); toast(msg, { important: true }); }
    render();
  });
  onSyncNotice(msg => toast(msg, { important: true }));
  requestPersist();

  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
  // застосунок лишився відкритим опівночі (або повернувся з фону наступного дня): новий день, місяць, рік
  let dayKey = todayStr();
  const checkDay = () => { const d = todayStr(); if (d !== dayKey) { dayKey = d; render(); } };
  document.addEventListener('visibilitychange', () => {
    // у фон — дописати все в памʼять, поки iOS не призупинила сторінку
    if (document.hidden) { flush(); return; }
    checkDay();
    // iOS після довгого фону буває «вбиває» зʼєднання з IndexedDB — тоді перезапуск сторінки (дані вже в резерві)
    healthy().then(ok => { if (!ok && idle()) reload(); });
  });
  window.addEventListener('pagehide', () => { flush(); });
  setInterval(checkDay, 30000);
  subscribe(render);
  render();
  startAutoSync();
  if (needsUnlock()) showLock();
  watchLock();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const hadController = !!navigator.serviceWorker.controller;
    // нова версія застосунку встановилась — перезавантажуємо, якщо зараз нічого не вводять
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || !idle()) return;
      reload();
    });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot();
