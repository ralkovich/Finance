// Вибір шрифту застосунку: кожен рядок — у своєму шрифті.
import { h, icon, money } from '../util.js';
import { state, setPref, emit } from '../store.js';
import { FONTS, loadFonts } from '../theme.js';
import { navbar } from './common.js';

export function renderFonts() {
  loadFonts(FONTS.filter(f => f.g).map(f => f.g));
  const current = state.prefs.font || 'Verdana';
  return h('main', { class: 'screen' },
    navbar('#/settings', 'Налаштування', 'Шрифт'),
    h('p', { class: 'hint', style: 'margin:12px 4px' }, 'Жирність цифр і символу валюти вмикається окремо в налаштуваннях. Шрифти зберігаються для роботи без інтернету.'),
    h('div', { class: 'group', role: 'radiogroup', 'aria-label': 'Шрифт застосунку' }, FONTS.map(f =>
      h('button', { class: 'font-row', role: 'radio', 'aria-checked': f.id === current ? 'true' : 'false', style: 'font-family:' + f.stack,
        onclick: () => { setPref('font', f.id); emit(); } },
        h('span', { class: 'nm' }, f.label),
        h('span', { class: 'sample' }, h('b', null, money(12345, 'UAH', { decimals: 0, show: true })), ' Продукти'),
        f.id === current ? h('span', { role: 'img', 'aria-label': 'Обрано', style: 'display:contents' }, icon('check')) : h('span')))));
}
