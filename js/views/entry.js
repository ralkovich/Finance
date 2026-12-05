// Екран введення: калькулятор, категорія, рахунок, дата, нотатка.
import { h, icon, todayStr, monthOf, calc, fmtNum, fmtMoney, money, round2, uid, shortDate, privacy } from '../util.js';
import { state, put, remove, accounts, account, isFlow, cat, isLeaf, quickCats, monthRate, lastExchangeRate, setPref, balances } from '../store.js';
import { openPicker } from './picker.js';
import { toast, ask, choose } from '../ui.js';
import { activeEvent, tagsOf } from '../events.js';
import { openEventPicker } from './events.js';

const TYPES = [['expense', 'Витрата'], ['income', 'Дохід'], ['exchange', 'Обмін'], ['transfer', 'Переказ']];
const TITLES = { expense: 'Нова витрата', income: 'Новий дохід', exchange: 'Обмін валюти', transfer: 'Переказ', adjust: 'Коригування' };
const OPS = /[+\-×÷]/;
const OP_LABEL = { '÷': 'Поділити', '×': 'Помножити', '-': 'Мінус', '+': 'Плюс' };

const accCur = id => (account(id) ? account(id).currency : 'UAH');
const firstAcc = cur => {
  const list = accounts().filter(a => !a.hidden && a.currency === cur);
  return (list.find(a => a.group === 'main') || list[0] || {}).id || '';
};
// витрати й гривневі доходи за замовчуванням — «Картки» (без залишку)
const defUah = () => {
  const c = accounts().find(a => !a.hidden && a.currency === 'UAH' && isFlow(a));
  return c ? c.id : firstAcc('UAH');
};
// обмін за замовчуванням кладе гривні в тумбочку (рахунок із залишком)
const stashId = () => {
  const list = accounts().filter(a => !a.hidden && a.currency === 'UAH' && !isFlow(a));
  return ((list.find(a => a.id === 'uah') || list[0]) || {}).id || defUah();
};

// гривні з обміну, покладені в тумбочку, — окремий переказ, звʼязаний з обміном через id (0.7)
const stashIdOf = exId => exId + '.stash';
const linkedStash = exId => {
  const t = state.tables.tx[stashIdOf(exId)];
  return t && !t.deleted ? t : null;
};

export function openEntry({ id, type, from, to } = {}) {
  const root = document.getElementById('overlay-root');
  const ex = id ? state.tables.tx[id] : null;
  const exStash = ex && ex.type === 'exchange' ? linkedStash(ex.id) : null;
  // «Сховати суми»: у збереженому записі сума прихована, доки не торкнутись її (або не почати вводити)
  let masked = privacy.on && !!ex;
  const f = {
    type: ex ? ex.type : (type || 'expense'),
    expr: ex ? String(Math.abs(Number(ex.amount)) === Number(ex.amount) ? ex.amount : '-' + Math.abs(ex.amount)) : '',
    currency: ex ? ex.currency || 'UAH' : 'UAH',
    account: ex ? ex.account : '',
    toAccount: ex ? ex.toAccount : '',
    category: ex ? ex.category : '',
    date: ex ? ex.date : todayStr(),
    note: ex ? ex.note || '' : '',
    // подія: у нового запису — активна подія сім'ї (якщо є)
    tags: ex ? ex.tags || '' : activeEvent(),
    rate: ex && ex.type === 'exchange' ? String(ex.rate) : String(state.prefs.lastRate || lastExchangeRate() || monthRate(monthOf(todayStr()))),
    stash: exStash ? String(exStash.amount).replace('.', ',') : '',
    needCat: false,
  };
  if (!ex) {
    defaults(f.type);
    if (from && account(from)) { f.account = from; f.currency = accCur(from); }
    if (to && account(to)) f.toAccount = to;
  }

  const el = h('div', { class: 'entry', role: 'dialog', 'aria-modal': 'true', 'aria-label': ex ? 'Редагування запису' : 'Новий запис' });
  root.append(el);
  document.body.style.overflow = 'hidden';
  let amountEl, convOut;

  function close() {
    el.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) {
    if (document.querySelector('.sheet-wrap')) return;
    const tag = (e.target && e.target.tagName) || '';
    if (e.key === 'Escape') { close(); return; }
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { if (e.key === 'Enter') save(); return; }
    const map = { '/': '÷', '*': '×', '-': '-', '+': '+', '.': ',', ',': ',', Backspace: '⌫', '=': '=' };
    if (/^\d$/.test(e.key)) press(e.key);
    else if (map[e.key]) press(map[e.key]);
    else if (e.key === 'Enter') save();
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);

  function defaults(t) {
    const last = state.prefs.lastAccount || {};
    if (t === 'expense' || t === 'income') {
      f.account = last[t + '_UAH'] && account(last[t + '_UAH']) ? last[t + '_UAH'] : (defUah() || 'uah');
      f.currency = accCur(f.account);
    } else if (t === 'exchange') {
      f.account = firstAcc('USD') || 'usd_cash';
      f.toAccount = stashId();
      f.currency = 'USD';
    } else if (t === 'transfer') {
      f.account = last.transfer && account(last.transfer) ? last.transfer : (firstAcc('USD') || 'usd_cash');
      const to = last.transferTo && account(last.transferTo) ? last.transferTo : 'env_saved';
      f.toAccount = to !== f.account ? to : '';
      f.currency = accCur(f.account);
    }
  }

  // ───── побудова ─────
  function build() {
    const top = h('div', { class: 'entry-top' },
      h('button', { class: 'textbtn', onclick: close }, 'Скасувати'),
      h('div', { class: 'ttl' }, ex ? 'Редагування' : TITLES[f.type]),
      ex ? h('button', { class: 'icon-btn', 'aria-label': 'Видалити запис', onclick: del }, icon('trash')) : h('span'));
    const seg = f.type === 'adjust' ? null
      : h('div', { class: 'seg entry-seg', role: 'group', 'aria-label': 'Тип запису' }, TYPES.map(([t, label]) =>
          h('button', { 'aria-pressed': t === f.type ? 'true' : 'false', onclick: () => {
            if (t === f.type) return;
            f.type = t; f.category = ''; f.needCat = false; defaults(t); build();
          } }, label)));

    amountEl = h('div', { class: 'amount' });
    let quick = null;
    if (state.prefs.quickRow && (f.type === 'expense' || f.type === 'income')) {
      const qc = quickCats(f.type);
      if (qc.length) {
        quick = h('div', { class: 'quick', role: 'group', 'aria-label': 'Часті категорії' }, qc.map(c =>
          h('button', { class: 'chip', 'aria-pressed': c.id === f.category ? 'true' : 'false', onclick: () => { f.category = c.id; f.needCat = false; build(); } },
            h('span', { 'aria-hidden': 'true' }, c.emoji || '•'), c.name)));
      }
    }
    el.replaceChildren(...[top, seg, amountEl, quick, fields(), keypad()].filter(Boolean));
    drawAmount();
  }

  function prettyNum(s) {
    const neg = s.startsWith('-');
    const [i, d] = s.replace('-', '').split('.');
    const int = (i || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (neg ? '−' : '') + int + (d != null ? ',' + d : '');
  }

  function drawAmount() {
    const v = calc(f.expr);
    const hasOp = OPS.test(f.expr.slice(1));
    const shown = masked ? 'X XXX' : hasOp ? fmtNum(v == null ? 0 : v) : prettyNum(f.expr || '0');
    const show = !masked;
    const cur = f.type === 'exchange' ? 'USD' : f.currency;
    const canToggle = f.type === 'expense' || f.type === 'income';
    const sym = h('span', { class: 'dimcur' }, cur === 'USD' ? '$' : ' ₴');
    const len = shown.length;
    const valueEl = h('div', { class: 'value' + (len > 12 ? ' tiny' : len > 8 ? ' small' : '') + (masked ? ' masked' : ''), 'aria-live': 'polite',
      title: masked ? 'Торкніться, щоб показати суму' : null, onclick: masked ? unmask : null },
      cur === 'USD' ? [sym, h('span', { class: 'num' }, shown)] : [h('span', { class: 'num' }, shown), sym]);
    let pill;
    if (canToggle) {
      pill = h('button', { class: 'pill', 'aria-label': 'Валюта: ' + (cur === 'USD' ? 'долари' : 'гривні') + '. Змінити', onclick: toggleCur }, cur, icon('updown'));
    } else if (f.type === 'exchange') {
      pill = h('span', { class: 'pill' }, 'USD → UAH');
    } else {
      pill = h('span', { class: 'pill' }, cur);
    }
    let conv = null;
    if (f.type === 'exchange') {
      convOut = h('b', { class: 'num', style: 'font-weight:var(--nw);color:var(--tx)' }, fmtMoney(round2((v || 0) * rateNum()), 'UAH', { show }));
      conv = h('div', { class: 'conv' }, 'курс ',
        h('input', { value: f.rate, inputmode: 'decimal', 'aria-label': 'Курс, гривень за долар',
          oninput: e => { f.rate = e.target.value; convOut.textContent = fmtMoney(round2((calc(f.expr) || 0) * rateNum()), 'UAH', { show: !masked }); } }),
        ' = ', convOut);
    } else if (canToggle && cur === 'USD') {
      const r = monthRate(monthOf(f.date || todayStr()));
      conv = h('div', { class: 'conv' }, '≈ ' + fmtMoney(round2((v || 0) * r), 'UAH', { decimals: 0, show }) + ' за курсом місяця ' + fmtNum(r, { decimals: 2 }));
    }
    const exprText = hasOp ? f.expr.replace(/-/g, ' − ').replace(/([+×÷])/g, ' $1 ').replace(/\./g, ',') : '';
    amountEl.replaceChildren(...[h('div', { class: 'expr' }, exprText), valueEl, pill, conv].filter(Boolean));
  }
  const rateNum = () => parseFloat(String(f.rate).replace(',', '.')) || 0;
  function unmask() {
    if (!masked) return;
    masked = false;
    build();
  }

  function toggleCur() {
    f.currency = f.currency === 'USD' ? 'UAH' : 'USD';
    const last = state.prefs.lastAccount || {};
    const remembered = last[f.type + '_' + f.currency];
    if (accCur(f.account) !== f.currency) {
      f.account = remembered && account(remembered) ? remembered : (f.currency === 'UAH' ? defUah() : firstAcc(f.currency));
    }
    build();
  }

  const accLabel = a => (a ? (a.emoji ? a.emoji + ' ' : '') + a.name : '');
  function pickAccount(title, list, value, onChange) {
    const bal = balances();
    choose(title, list.map(a => ({ id: a.id, emoji: a.emoji || '💰', label: a.name,
      value: isFlow(a) ? 'не рахуємо' : money(bal[a.id] || 0, a.currency, { decimals: 0 }) })), value, onChange);
  }
  function accRow(label, value, list, onChange) {
    const a = account(value);
    return h('button', { class: 'frow', onclick: () => pickAccount(label, list, value, id => { onChange(id); build(); }) },
      h('span', { class: 'k' }, label),
      h('span', { class: 'v' + (a ? '' : ' ph') }, a ? accLabel(a) : 'Оберіть рахунок'),
      icon('chev'));
  }

  function dateText(d) {
    const t = todayStr();
    const y = new Date(); y.setDate(y.getDate() - 1);
    return d === t ? 'Сьогодні' : d === todayStr(y) ? 'Вчора' : shortDate(d);
  }

  function fields() {
    const rows = [];
    const accs = accounts().filter(a => !a.hidden);
    if (f.type === 'expense' || f.type === 'income') {
      const c = cat(f.category);
      const parent = c && c.parent ? cat(c.parent) : null;
      rows.push(h('button', { class: 'frow' + (f.needCat ? ' need' : ''), onclick: () => openPicker(f.type, f.category, x => { f.category = x.id; f.needCat = false; build(); }) },
        h('span', { class: 'k' }, 'Категорія'),
        h('span', { class: 'v' + (c ? '' : ' ph') }, c ? (c.emoji ? c.emoji + ' ' : '') + c.name : 'Оберіть категорію',
          parent ? h('span', { class: 'faint' }, '  ·  ' + parent.name) : null),
        icon('chev')));
      rows.push(accRow('Рахунок', f.account, accs, v => { f.account = v; f.currency = accCur(v); }));
    } else if (f.type === 'exchange') {
      rows.push(accRow('Віддаю', f.account, accs.filter(a => a.currency === 'USD'), v => { f.account = v; }));
      rows.push(accRow('Отримую', f.toAccount, accs.filter(a => a.currency === 'UAH'), v => { f.toAccount = v; }));
      const stashAcc = accs.find(a => a.currency === 'UAH' && !isFlow(a));
      if (isFlow(account(f.toAccount)) && stashAcc) {
        rows.push(masked && f.stash
          ? h('button', { class: 'frow noarrow', onclick: unmask }, h('span', { class: 'k' }, 'У тумбочку'), h('span', { class: 'v' }, 'X XXX ₴'))
          : h('label', { class: 'frow noarrow' }, h('span', { class: 'k' }, 'У тумбочку'),
            h('input', { type: 'text', inputmode: 'decimal', value: f.stash, placeholder: '0 ₴', 'aria-label': 'Скільки гривень покласти в ' + stashAcc.name,
              oninput: e => { f.stash = e.target.value; } })));
      }
    } else if (f.type === 'transfer') {
      rows.push(accRow('З рахунку', f.account, accs, v => { f.account = v; f.currency = accCur(v); }));
      rows.push(accRow('На рахунок', f.toAccount, accs, v => { f.toAccount = v; }));
    } else {
      rows.push(accRow('Рахунок', f.account, accs, v => { f.account = v; f.currency = accCur(v); }));
    }
    const dateIn = h('input', { type: 'date', class: 'overlay', value: f.date, max: '2100-12-31', 'aria-label': 'Дата',
      onchange: e => { f.date = e.target.value || todayStr(); build(); } });
    dateIn.addEventListener('click', () => { try { dateIn.showPicker && dateIn.showPicker(); } catch (e) { /* iOS відкриває сам */ } });
    rows.push(h('label', { class: 'frow' }, h('span', { class: 'k' }, 'Дата'), h('span', { class: 'v' }, dateText(f.date)), icon('chev'), dateIn));
    // подія — кнопкою в рядку нотатки, щоб екран не ставав вищим
    const canTag = f.type === 'expense' || f.type === 'income';
    const tagNames = tagsOf({ tags: f.tags });
    const tagBtn = canTag ? h('button', { type: 'button', class: 'tagchip' + (tagNames.length ? ' on' : ''),
      'aria-label': tagNames.length ? 'Подія: ' + tagNames.join(', ') + '. Змінити' : 'Додати подію',
      onclick: e => { e.preventDefault(); openEventPicker(tagNames[0] || '', name => { f.tags = name; build(); }); } },
      icon('tag'), h('span', null, tagNames.length ? tagNames.join(', ') : 'Подія')) : null;
    rows.push(h('label', { class: 'frow noarrow' + (tagBtn ? ' withtag' : '') }, h('span', { class: 'k' }, 'Нотатка'),
      h('input', { type: 'text', value: f.note, placeholder: tagBtn ? 'Нотатка' : 'Додати нотатку', maxlength: 200, enterkeyhint: 'done', 'aria-label': 'Нотатка', oninput: e => { f.note = e.target.value; } }),
      tagBtn));
    return h('div', { class: 'fields' }, rows);
  }

  function keypad() {
    // як на телефоні: 1-2-3 зверху
    const keys = ['1', '2', '3', '÷', '4', '5', '6', '×', '7', '8', '9', '-', ',', '0', '⌫', '+'];
    const btns = keys.map(k => {
      const isOp = OPS.test(k);
      const b = h('button', { class: 'key' + (isOp ? ' op' : k === '⌫' ? ' bs' : ''), 'aria-label': k === '⌫' ? 'Стерти (утримуйте, щоб очистити)' : (OP_LABEL[k] || k),
        // у «⌫» свій обробник нижче (довге натискання), інакше одне натискання стирало б дві цифри
        onclick: k === '⌫' ? null : () => press(k) },
        k === '⌫' ? icon('backspace') : (k === '-' ? '−' : k));
      if (k === '⌫') {
        let t;
        b.addEventListener('pointerdown', () => { t = setTimeout(() => { f.expr = ''; drawAmount(); t = 'done'; }, 550); });
        b.addEventListener('pointerup', () => { if (t !== 'done') clearTimeout(t); });
        b.addEventListener('pointerleave', () => { if (t !== 'done') clearTimeout(t); });
        b.onclick = () => { if (t === 'done') { t = null; return; } press('⌫'); };
      }
      return b;
    });
    btns.push(h('button', { class: 'key save', onclick: save }, ex ? 'Зберегти зміни' : 'Зберегти'));
    btns.push(h('button', { class: 'key op', 'aria-label': 'Порахувати', onclick: () => press('=') }, '='));
    return h('div', { class: 'keypad' }, btns);
  }

  function press(k) {
    if (masked) { masked = false; build(); }
    const seg = f.expr.split(OPS).pop();
    if (/^\d$/.test(k)) {
      if (seg.includes('.') && seg.split('.')[1].length >= 2) return;
      if (seg.replace('.', '').length >= 10) return;
      f.expr = seg === '0' ? f.expr.slice(0, -1) + k : f.expr + k;
    } else if (k === ',') {
      if (!seg.includes('.')) f.expr += seg === '' ? '0.' : '.';
    } else if (OPS.test(k)) {
      if (!f.expr) { if (k === '-' && f.type === 'adjust') f.expr = '-'; }
      else if (OPS.test(f.expr.slice(-1))) { if (f.expr.length > 1) f.expr = f.expr.slice(0, -1) + k; }
      else f.expr += k;
    } else if (k === '⌫') {
      f.expr = f.expr.slice(0, -1);
    } else if (k === '=') {
      const v = calc(f.expr);
      f.expr = v == null ? '' : String(v);
    }
    drawAmount();
  }

  function shake() {
    const v = amountEl.querySelector('.value');
    if (v && v.animate) v.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 260 });
  }

  function save() {
    const v = calc(f.expr);
    if (v == null || v === 0 || (f.type !== 'adjust' && v < 0)) { shake(); toast('Введіть суму'); return; }
    const date = f.date || todayStr();
    const month = monthOf(date);
    const row = {
      id: ex ? ex.id : uid(), date, month, type: f.type, account: f.account || '', amount: v, currency: f.currency || 'UAH',
      category: '', toAccount: '', toAmount: '', rate: '', amountUah: '', note: f.note.trim(),
      tags: f.type === 'expense' || f.type === 'income' ? f.tags || '' : (ex ? ex.tags || '' : ''),
      source: ex ? ex.source || 'app' : 'app', deleted: 0, _local: Date.now(),
    };
    const last = Object.assign({}, state.prefs.lastAccount || {});
    if (f.type === 'expense' || f.type === 'income') {
      const c = cat(f.category);
      if (!c || !isLeaf(c)) {
        f.needCat = true;
        build();
        openPicker(f.type, f.category, x => { f.category = x.id; f.needCat = false; build(); });
        return;
      }
      row.category = c.id;
      const keep = ex && ex.currency === row.currency && Number(ex.rate) > 0 && ex.month === month ? Number(ex.rate) : null;
      row.rate = keep || monthRate(month);
      row.amountUah = row.currency === 'UAH' ? v : round2(v * row.rate);
      if (f.account) last[f.type + '_' + row.currency] = f.account;
    } else if (f.type === 'exchange') {
      const r = rateNum();
      if (!(r > 0)) { toast('Вкажіть курс обміну'); return; }
      if (!ex && (!f.account || !f.toAccount)) { toast('Оберіть рахунки'); return; }
      row.currency = 'USD';
      row.rate = r;
      row.toAccount = f.toAccount || '';
      row.toAmount = round2(v * r);
      setPref('lastRate', r);
      const stash = parseFloat(String(f.stash).replace(/\s/g, '').replace(',', '.')) || 0;
      const stashAcc = (exStash && account(exStash.toAccount)) || accounts().find(a => a.currency === 'UAH' && !isFlow(a));
      if (stash > row.toAmount && isFlow(account(row.toAccount))) { toast('У тумбочку не можна покласти більше, ніж отримано'); return; }
      // частина гривень — у тумбочку: окремий переказ, звʼязаний з обміном (правиться й видаляється разом з ним)
      if (stash > 0 && stashAcc && isFlow(account(row.toAccount))) {
        put('tx', Object.assign({}, exStash || {}, { id: stashIdOf(row.id), date, month, type: 'transfer', account: row.toAccount, amount: round2(stash), currency: 'UAH',
          category: '', toAccount: stashAcc.id, toAmount: round2(stash), rate: '', amountUah: '', note: (exStash && exStash.note) || 'З обміну', tags: '',
          source: 'app', deleted: 0, _local: Date.now() + 1 }));
      } else if (exStash) {
        remove('tx', exStash.id);
      }
    } else if (f.type === 'transfer') {
      if (!f.account || !f.toAccount || f.account === f.toAccount) { toast('Оберіть два різні рахунки'); return; }
      const a = account(f.account), b = account(f.toAccount);
      if (a && b && a.currency !== b.currency) { toast('Рахунки в різних валютах — скористайтеся «Обміном»'); return; }
      row.currency = a ? a.currency : row.currency;
      row.toAccount = f.toAccount;
      row.toAmount = v;
      last.transfer = f.account;
      last.transferTo = f.toAccount;
    } else {
      row.currency = accCur(f.account);
    }
    setPref('lastAccount', last);
    put('tx', row);
    toast(ex ? 'Зміни збережено' : 'Збережено');
    close();
  }

  async function del() {
    const linked = ex.type === 'exchange' ? linkedStash(ex.id) : null;
    if (await ask('Видалити запис?', 'Запис зникне з усіх пристроїв і з таблиці.' + (linked ? ' Разом з ним — переказ «З обміну» у тумбочку.' : ''), 'Видалити', true)) {
      if (linked) remove('tx', linked.id);
      remove('tx', ex.id);
      toast('Видалено');
      close();
    }
  }

  build();
}
