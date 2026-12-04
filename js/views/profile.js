// Профіль на цьому пристрої: Кирило чи Олена. Налаштування профілю синхронізуються через лист «Налаштування».
import { h } from '../util.js';
import { state, PROFILES, chooseProfile, profileOf, emit } from '../store.js';
import { syncNow } from '../sync.js';
import { choose, toast } from '../ui.js';

let open = false;
export const avatar = (p, cls = '') => h('span', { class: 'avatar ' + cls, 'aria-hidden': 'true' }, p ? p.name.slice(0, 1) : '?');

/** Повноекранний вибір при першому запуску (і для вже підключених пристроїв без профілю). */
export function showProfilePick() {
  if (open || state.prefs.profile || !state.config) return;
  open = true;
  const el = h('div', { class: 'profile-pick', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Хто користується цим пристроєм' },
    h('h1', null, 'Хто користується цим пристроєм?'),
    h('p', { class: 'muted' }, 'Тема, шрифт і віджети головної зберігатимуться в таблиці окремо для кожного. Записи й бюджет — спільні.'),
    h('div', { class: 'profile-btns' }, PROFILES.map(p => h('button', { class: 'profile-btn', onclick: () => {
      el.remove(); open = false;
      chooseProfile(p.id);
      emit();
      syncNow();
    } }, avatar(p, 'big'), h('span', null, p.name)))),
    h('p', { class: 'hint', style: 'text-align:center' }, 'Змінити можна в «Налаштуваннях». PIN-код лишається тільки на цьому пристрої.'));
  document.body.append(el);
}

/** Перемкнути профіль з налаштувань. */
export function switchProfile() {
  choose('Профіль', PROFILES.map(p => ({ id: p.id, label: p.name })), state.prefs.profile, id => {
    if (id === state.prefs.profile) return;
    chooseProfile(id);
    emit();
    syncNow();
    toast('Профіль: ' + profileOf(id).name);
  });
}
