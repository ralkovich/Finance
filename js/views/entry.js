// Екран введення: калькулятор, категорія, рахунок, дата, нотатка.
import { h, icon, todayStr, monthOf, calc, fmtNum, fmtMoney, curSign, round2, uid } from '../util.js';
import { state, put, remove, accounts, account, isFlow, cat, catLabel, isLeaf, quickCats, monthRate, lastExchangeRate, setPref } from '../store.js';
import { openPicker } from './picker.js';
import { toast, ask } from '../ui.js';

const TYPES = [['expense', 'Витрата'], ['income', 'Дохід'], ['exchange', 'Обмін'], ['transfer', 'Переказ']];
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

export function openEntry({ id, type, from, to } = {}) {
  const root = document.getElementById('overlay-root');
  const ex = id ? state.tables.tx[id] : null;
  const f = {
    type: ex ? ex.type : (type || 'expense'),
    expr: ex ? String(Math.abs(Number(ex.amount)) === Number(ex.amount) ? ex.amount : '-' + Math.abs(ex.amount)) : '',
    currency: ex ? ex.currency || 'UAH' : 'UAH',
    account: ex ? ex.account : '',
    toAccount: ex ? ex.toAccount : '',
    category: ex ? ex.category : '',
    date: ex ? ex.date : todayStr(),
    note: ex ? ex.note || '' : '',
    rate: ex && ex.type === 'exchange' ? String(ex.rate) : String(state.prefs.lastRate || lastExchangeRate() || monthRate(monthOf(todayStr()))),
    stash: '',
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
      h('button', { class: 'icon-btn', 'aria-label': 'Закрити', onclick: close }, icon('close')),
      f.type === 'adjust'
        ? h('div', { style: 'text-align:center;font-weight:600' }, 'Рух готівки / коригування')
        : h('div', { class: 'seg', role: 'group', 'aria-label': 'Тип запису' }, TYPES.map(([t, label]) =>
            h('button', { 'aria-pressed': t === f.type ? 'true' : 'false', onclick: () => {
              if (t === f.type) return;
              f.type = t; f.category = ''; f.needCat = false; defaults(t); build();
            } }, label))),
      ex ? h('button', { class: 'icon-btn', 'aria-label': 'Видалити запис', onclick: del }, icon('trash')) : h('span'));

    amountEl = h('div', { class: 'amount' });
    let quick = null;
    if (f.type === 'expense' || f.type === 'income') {
      const qc = quickCats(f.type);
      if (qc.length) {
        quick = h('div', { class: 'quick', role: 'group', 'aria-label': 'Часті категорії' }, qc.map(c =>
          h('button', { class: 'chip', 'aria-pressed': c.id === f.category ? 'true' : 'false', onclick: () => { f.category = c.id; f.needCat = false; build(); } },
            h('span', { 'aria-hidden': 'true' }, c.emoji || '•'), c.name)));
      }
    }
    el.replaceChildren(top, amountEl, quick || h('div', { style: 'height:6px' }), fields(), keypad());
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
    const shown = hasOp ? fmtNum(v == null ? 0 : v) : prettyNum(f.expr || '0');
    const cur = f.type === 'exchange' ? 'USD' : f.currency;
    const canToggle = f.type === 'expense' || f.type === 'income';
    const curEl = canToggle
      ? h('button', { class: 'cur toggle', 'aria-label': 'Валюта: ' + (cur === 'USD' ? 'долари' : 'гривні') + '. Натисніть, щоб змінити', onclick: toggleCur }, curSign(cur))
      : h('span', { class: 'cur' }, curSign(cur));
    const valueEl = h('div', { class: 'value' + (shown.length > 9 ? ' small' : '') },
      cur === 'USD' ? [curEl, h('span', null, shown)] : [h('span', null, shown), curEl]);
    let conv = null;
    if (f.type === 'exchange') {
      convOut = h('b', { class: 'num' }, fmtMoney(round2((v || 0) * rateNum()), 'UAH'));
      conv = h('div', { class: 'conv' }, '× курс ',
        h('input', { value: f.rate, inputmode: 'decimal', 'aria-label': 'Курс, гривень за долар',
          oninput: e => { f.rate = e.target.value; convOut.textContent = fmtMoney(round2((calc(f.expr) || 0) * rateNum()), 'UAH'); } }),
        ' = ', convOut);
    } else if (canToggle && cur === 'USD') {
      const r = monthRate(monthOf(f.date || todayStr()));
      conv = h('div', { class: 'conv' }, '≈ ' + fmtMoney(round2((v || 0) * r), 'UAH') + ' за курсом місяця ' + fmtNum(r, { decimals: 2 }));
    }
    amountEl.replaceChildren(...[h('div', { class: 'expr', 'aria-live': 'polite' }, hasOp ? f.expr.replace(/-/g, ' − ').replace(/([+×÷])/g, ' $1 ').replace(/\./g, ',') : ''), valueEl, conv].filter(Boolean));
  }
  const rateNum = () => parseFloat(String(f.rate).replace(',', '.')) || 0;

  function toggleCur() {
    f.currency = f.currency === 'USD' ? 'UAH' : 'USD';
    const last = state.prefs.lastAccount || {};
    const remembered = last[f.type + '_' + f.currency];
    if (accCur(f.account) !== f.currency) {
      f.account = remembered && account(remembered) ? remembered : (f.currency === 'UAH' ? defUah() : firstAcc(f.currency));
    }
    build();
  }

  function selectRow(label, value, list, onChange, allowEmpty) {
    const sel = h('select', { 'aria-label': label, onchange: e => onChange(e.target.value) },
      (allowEmpty || !value) ? h('option', { value: '' }, '—') : null,
      list.map(a => h('option', { value: a.id, selected: a.id === value }, (a.emoji ? a.emoji + ' ' : '') + a.name)));
    sel.value = value || '';
    return h('label', { class: 'frow' }, h('span', { class: 'k' }, label), sel);
  }

  function fields() {
    const rows = [];
    const accs = accounts().filter(a => !a.hidden);
    if (f.type === 'expense' || f.type === 'income') {
      const c = cat(f.category);
      rows.push(h('button', { class: 'frow' + (f.needCat ? ' need' : ''), onclick: () => openPicker(f.type, f.category, x => { f.category = x.id; f.needCat = false; build(); }) },
        h('span', { class: 'k' }, 'Категорія'),
        h('span', { class: 'v' + (c ? '' : ' placeholder') }, c ? catLabel(c) + (c.parent ? '  ·  ' + (cat(c.parent) || {}).name : '') : 'Оберіть категорію')));
      rows.push(selectRow('Рахунок', f.account, accs, v => { f.account = v; f.currency = accCur(v); drawAmount(); }));
    } else if (f.type === 'exchange') {
      rows.push(selectRow('Віддаю', f.account, accs.filter(a => a.currency === 'USD'), v => { f.account = v; }, !!ex));
      rows.push(selectRow('Отримую', f.toAccount, accs.filter(a => a.currency === 'UAH'), v => { f.toAccount = v; build(); }, !!ex));
      const stashAcc = accs.find(a => a.currency === 'UAH' && !isFlow(a));
      if (!ex && isFlow(account(f.toAccount)) && stashAcc) {
        rows.push(h('label', { class: 'frow' }, h('span', { class: 'k' }, 'У тумбочку'),
          h('input', { type: 'text', inputmode: 'decimal', value: f.stash, placeholder: '0 ₴', 'aria-label': 'Скільки гривень покласти в ' + stashAcc.name,
            oninput: e => { f.stash = e.target.value; } })));
      }
    } else if (f.type === 'transfer') {
      rows.push(selectRow('З рахунку', f.account, accs, v => { f.account = v; f.currency = accCur(v); drawAmount(); }));
      rows.push(selectRow('На рахунок', f.toAccount, accs, v => { f.toAccount = v; }));
    } else {
      rows.push(selectRow('Рахунок', f.account, accs, v => { f.account = v; f.currency = accCur(v); drawAmount(); }));
    }
    rows.push(h('label', { class: 'frow' }, h('span', { class: 'k' }, 'Дата'),
      h('input', { type: 'date', value: f.date, 'aria-label': 'Дата', onchange: e => { f.date = e.target.value || todayStr(); drawAmount(); } })));
    rows.push(h('label', { class: 'frow' }, h('span', { class: 'k' }, 'Нотатка'),
      h('input', { type: 'text', value: f.note, placeholder: 'Необовʼязково', maxlength: 200, enterkeyhint: 'done', 'aria-label': 'Нотатка', oninput: e => { f.note = e.target.value; } })));
    return h('div', { class: 'fields' }, rows);
  }

  function keypad() {
    const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', ',', '0', '⌫', '+'];
    const btns = keys.map(k => {
      const isOp = OPS.test(k);
      const b = h('button', { class: 'key' + (isOp ? ' op' : ''), 'aria-label': k === '⌫' ? 'Стерти (утримуйте, щоб очистити)' : (OP_LABEL[k] || k), onclick: () => press(k) },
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
      tags: ex ? ex.tags || '' : '', source: ex ? ex.source || 'app' : 'app', deleted: 0, _local: Date.now(),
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
      const stashAcc = accounts().find(a => a.currency === 'UAH' && !isFlow(a));
      if (stash > 0) {
        if (stash > row.toAmount) { toast('У тумбочку не можна покласти більше, ніж отримано'); return; }
        if (stashAcc && isFlow(account(row.toAccount))) {
          put('tx', { id: uid(), date, month, type: 'transfer', account: row.toAccount, amount: round2(stash), currency: 'UAH',
            category: '', toAccount: stashAcc.id, toAmount: round2(stash), rate: '', amountUah: '', note: 'З обміну', tags: '', source: 'app', deleted: 0, _local: Date.now() + 1 });
        }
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
    if (await ask('Видалити запис?', 'Запис зникне з усіх пристроїв і з таблиці.', 'Видалити', true)) {
      remove('tx', ex.id);
      toast('Видалено');
      close();
    }
  }

  build();
}
