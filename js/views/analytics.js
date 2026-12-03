import { h } from '../util.js';
import { syncChip } from './common.js';

// Кусок 3: дашборди місяця й року, тренди, капітал.
export function renderAnalytics() {
  return h('main', { class: 'screen' },
    h('div', { class: 'topbar' }, h('h1', { class: 'title' }, 'Аналітика'), syncChip()),
    h('div', { class: 'empty' }, h('strong', null, 'Дашборди зʼявляться тут'), 'Графіки за місяць і рік, тренди й капітал — наступний етап.'));
}
