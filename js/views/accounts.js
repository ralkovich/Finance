// Рахунки й конверти: додати, перейменувати, емодзі, валюта, група, порядок, приховати.
import { h, icon, uid } from '../util.js';
import { state, put, emit, accounts, account, txAll, balances, isFlow } from '../store.js';
import { searchEmoji, firstGrapheme } from '../emoji.js';
import { toggleRow } from './common.js';
import { toast, ask } from '../ui.js';

const MONEY_EMOJI = ['💰', '💵', '💶', '💴', '💷', '🪙', '🗄️', '💳', '🏦', '🐷', '💼', '👛', '💍', '🎁', '✈️', '🏠', '🚗', '🎓', '🩺', '👶', '🎄', '🛡️', '📈', '💎', '⛱️', '🧳', '🐶', '🎉'];
const GROUPS = [['main', 'Під рукою'], ['savings', 'Заощадження']];

let draft = null, draftKey = '', emojiQ = '', kbdOpen = false;
export function resetAccountDraft() { draftKey = ''; }

const usedBy = id => txAll().some(t => t.account === id || t.toAccount === id);

export function renderAccountEdit(id) {
  if (id !== draftKey) {
    draftKey = id; emojiQ = ''; kbdOpen = false;
    if (id === 'new') {
      const maxOrder = Object.values(state.tables.accounts).reduce((m, a) => Math.max(m, Number(a.order) || 0), 0);
      draft = { id: 'a' + uid(), name: '', currency: 'USD', emoji: '💰', group: 'savings', order: maxOrder + 10, hidden: 0, deleted: 0, _new: true };
    } else {
      const a = account(id);
      draft = a && !a.deleted ? Object.assign({}, a) : null;
    }
  }
  const back = id === 'new' ? '#/money' : '#/money/' + encodeURIComponent(id);
  if (!draft) {
    return h('main', { class: 'screen' }, h('div', { class: 'navbar' }, h('a', { class: 'back', href: '#/money' }, icon('left'), h('span', null, 'Гроші')), h('h1', null, 'Рахунок'), h('span')),
      h('p', { class: 'empty' }, 'Такого рахунку немає.'));
  }
  const d = draft;
  const isNew = !!d._new;
  const used = !isNew && usedBy(d.id);
  const flow = isFlow(d);
  const set = patch => { Object.assign(d, patch); emit(); };

  const commit = () => {
    const name = d.name.trim();
    if (!name) { if (isNew) return true; toast('Вкажіть назву'); return false; }
    if (accounts().some(a => a.id !== d.id && a.name.trim().toLowerCase() === name.toLowerCase())) { toast('Рахунок з такою назвою вже є'); return false; }
    const row = Object.assign({}, d, { name });
    delete row._new;
    const old = account(d.id);
    const changed = !old || ['name', 'emoji', 'currency', 'group', 'hidden', 'order'].some(k => String(old[k] ?? '') !== String(row[k] ?? ''));
    if (changed) put('accounts', row);
    draftKey = '';
    return true;
  };
  const done = () => {
    if (!commit()) return;
    location.hash = isNew ? (d.name.trim() ? '#/money/' + encodeURIComponent(d.id) : '#/money') : back;
  };

  const nameIn = h('input', { value: d.name, placeholder: 'Наприклад, «На відпустку»', maxlength: 40, enterkeyhint: 'done', 'aria-label': 'Назва',
    oninput: e => { d.name = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') e.target.blur(); } });
  if (isNew && !d.name) setTimeout(() => nameIn.focus(), 50);

  const focusKbd = () => { kbdOpen = true; emit(); setTimeout(() => { const k = document.querySelector('[aria-label="Емодзі з клавіатури"]'); if (k) k.focus(); }, 30); };
  const kbd = h('input', { class: 'input', placeholder: 'Вставте або наберіть емодзі', 'aria-label': 'Емодзі з клавіатури', autocomplete: 'off',
    oninput: e => {
      const g = firstGrapheme(e.target.value);
      if (!g) return;
      e.target.value = '';
      if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g)) { toast('Потрібен емодзі, а не літера'); return; }
      d.emoji = g; kbdOpen = false; e.target.blur(); emit();
    } });

  const grid = h('div', { class: 'emoji-grid', style: 'margin-top:10px' });
  const drawGrid = () => {
    const items = emojiQ ? searchEmoji(emojiQ) : MONEY_EMOJI.map(e => ({ e, k: '' }));
    grid.replaceChildren(...(items.length ? items.map(x => h('button', { 'aria-label': 'Емодзі ' + x.e, 'aria-pressed': x.e === d.emoji ? 'true' : 'false', onclick: () => set({ emoji: x.e }) }, x.e))
      : [h('p', { class: 'muted', style: 'grid-column:1/-1;font-size:14px;margin:8px 4px' }, 'Не знайшли — оберіть будь-який емодзі з клавіатури.')]));
  };
  drawGrid();

  // порядок серед рахунків тієї ж групи (як на екрані «Гроші»)
  const sameGroup = () => accounts().filter(a => (a.group === 'savings') === (d.group === 'savings'));
  const move = dir => {
    const arr = sameGroup();
    const i = arr.findIndex(a => a.id === d.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    arr.forEach((a, k) => {
      const order = (k + 1) * 10;
      if (a.id === d.id) d.order = order;
      if (Number(a.order) !== order) put('accounts', Object.assign({}, a, { order }));
    });
    emit();
  };
  const arr = isNew ? [] : sameGroup();
  const pos = arr.findIndex(a => a.id === d.id);
  const bal = isNew ? 0 : (balances()[d.id] || 0);

  const del = async () => {
    if (used) { toast('Рахунок уже має записи — його можна лише приховати'); return; }
    if (!(await ask('Видалити рахунок?', 'Записів у ньому немає, тож нічого не загубиться.', 'Видалити', true))) return;
    put('accounts', Object.assign({}, account(d.id), { deleted: 1 }));
    draftKey = '';
    location.hash = '#/money';
  };

  const seg = (label, opts, value, onPick, disabled) => h('div', { class: 'row' }, h('span', null, label),
    h('div', { class: 'seg', role: 'group', 'aria-label': label, style: 'width:' + (opts.length * 96) + 'px' + (disabled ? ';opacity:.5' : '') },
      opts.map(([v, l]) => h('button', { 'aria-pressed': value === v ? 'true' : 'false', disabled: !!disabled, onclick: () => onPick(v) }, l))));

  return h('main', { class: 'screen', style: 'padding-bottom:calc(var(--safe-bottom) + 120px)' },
    h('div', { class: 'navbar' },
      h('a', { class: 'back', href: back, onclick: e => { if (!commit()) e.preventDefault(); } }, icon('left'), h('span', null, isNew ? 'Гроші' : 'Назад')),
      h('h1', null, isNew ? 'Новий рахунок' : 'Рахунок'),
      h('button', { class: 'done', onclick: done }, 'Готово')),
    h('button', { class: 'emoji-big', 'aria-label': 'Поточний емодзі ' + (d.emoji || 'немає') + '. Змінити з клавіатури', onclick: focusKbd }, d.emoji || '＋'),
    h('div', { class: 'group', style: 'margin-top:16px' },
      h('label', { class: 'frow noarrow' }, h('span', { class: 'k' }, 'Назва'), nameIn)),
    h('section', { style: 'margin-top:16px' }, h('div', { class: 'group' },
      seg('Валюта', [['UAH', '₴ гривні'], ['USD', '$ долари']], d.currency, v => set({ currency: v }), used),
      flow ? h('div', { class: 'row' }, h('span', null, 'Група'), h('span', { class: 'muted' }, 'Картки — залишок не рахуємо'))
        : seg('Група', GROUPS, d.group === 'savings' ? 'savings' : 'main', v => set({ group: v })))),
    used ? h('p', { class: 'hint' }, 'Валюту не змінити: на рахунку вже є записи.') : null,
    h('p', { class: 'hint' }, '«Заощадження» — конверти, сума яких показується окремим рядком на екрані «Гроші». Усе, крім карток, входить у капітал.'),
    h('h2', { class: 'sec-title', style: 'margin-top:20px' }, 'Емодзі'),
    h('label', { class: 'search' }, icon('search'), h('input', { type: 'search', value: emojiQ, placeholder: 'Пошук: гроші, дім, подарунок', 'aria-label': 'Пошук емодзі',
      oninput: e => { emojiQ = e.target.value; drawGrid(); } })),
    grid,
    kbdOpen ? h('div', { style: 'margin-top:12px' }, kbd, h('p', { class: 'hint' }, 'На iPhone перемкніть клавіатуру на емодзі кнопкою 🌐 або 😀.'))
      : h('button', { class: 'kbd-btn', onclick: focusKbd }, icon('keyboard'), 'Будь-який емодзі з клавіатури'),
    isNew ? null : h('section', { style: 'margin-top:20px' }, h('div', { class: 'group' },
      h('div', { class: 'row' }, h('span', null, 'Порядок у списку'),
        h('span', { class: 'mv' },
          h('button', { 'aria-label': 'Вище', disabled: pos <= 0, onclick: () => move(-1) }, icon('up')),
          h('button', { 'aria-label': 'Нижче', disabled: pos < 0 || pos >= arr.length - 1, onclick: () => move(1) }, icon('dn')))),
      toggleRow('Приховати', !!Number(d.hidden), v => set({ hidden: v ? 1 : 0 })))),
    !isNew && Number(d.hidden) && Math.abs(bal) > 0.004 && !flow ? h('p', { class: 'hint neg' }, 'На рахунку є залишок. Прихований рахунок не входить у капітал і не пропонується при введенні.') : null,
    !isNew && !used ? h('button', { class: 'btn btn-danger', style: 'width:100%;margin-top:20px', onclick: del }, 'Видалити рахунок') : null);
}
