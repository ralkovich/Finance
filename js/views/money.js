// «Гроші»: рахунки й конверти, капітал, журнал рахунку, обміни.
import { h, icon, fmtMoney, fmtNum, shortDate, todayStr, monthOf, round2 } from '../util.js';
import { accounts, account, isFlow, balances, txAll, monthRate } from '../store.js';
import { syncChip, describe } from './common.js';
import { openEntry } from './entry.js';

export function renderMoney(arg) {
  if (arg === 'exchanges') return exchanges();
  if (arg) return ledger(arg);
  const bal = balances();
  const rate = monthRate(monthOf(todayStr()));
  const accs = accounts().filter(a => !a.hidden);
  let totalUsd = 0;
  accs.filter(a => !isFlow(a)).forEach(a => { const b = bal[a.id] || 0; totalUsd += a.currency === 'USD' ? b : b / rate; });
  const row = a => h('a', { class: 'acc', href: '#/money/' + encodeURIComponent(a.id), style: 'color:inherit;text-decoration:none' },
    h('span', { class: 'emo', 'aria-hidden': 'true' }, a.emoji || '💰'),
    h('span', { style: 'font-weight:500' }, a.name),
    isFlow(a) ? h('span', { class: 'faint', style: 'font-size:14px' }, 'не рахуємо') : h('span', { class: 'bal' }, fmtMoney(bal[a.id] || 0, a.currency)),
    icon('chev'));
  const main = accs.filter(a => a.group !== 'savings');
  const stash = accs.find(a => a.id === 'uah') || accs.find(a => a.currency === 'UAH' && a.group === 'main');
  const flow = accs.find(a => isFlow(a) && a.currency === 'UAH');
  const sav = accs.filter(a => a.group === 'savings');
  const savUsd = sav.reduce((s, a) => s + (a.currency === 'USD' ? (bal[a.id] || 0) : (bal[a.id] || 0) / rate), 0);
  return h('main', { class: 'screen' },
    h('div', { class: 'topbar' }, h('h1', { class: 'title' }, 'Гроші'), syncChip()),
    h('section', { class: 'capital' },
      h('div', { class: 'muted' }, 'Усього'),
      h('div', { class: 'big' }, fmtMoney(round2(totalUsd), 'USD', { decimals: 0 })),
      h('div', { class: 'muted' }, '≈ ' + fmtMoney(round2(totalUsd * rate), 'UAH', { decimals: 0 }) + ' за курсом ' + fmtNum(rate, { decimals: 2 }))),
    stash ? h('button', { class: 'btn btn-ghost', style: 'width:100%;margin-top:12px', onclick: () => openEntry({ type: 'transfer', from: stash.id, to: flow ? flow.id : '' }) },
      (stash.emoji || '🗄️') + ' Взяти з тумбочки') : null,
    h('div', { style: 'display:flex;gap:8px;margin:8px 0 0' },
      h('button', { class: 'btn btn-ghost', style: 'flex:1', onclick: () => openEntry({ type: 'exchange' }) }, '💱 Обміняти'),
      h('button', { class: 'btn btn-ghost', style: 'flex:1', onclick: () => openEntry({ type: 'transfer' }) }, '🔁 Переказати')),
    h('h2', { class: 'subtitle' }, 'Під рукою'),
    h('div', { class: 'rows' }, main.map(row)),
    sav.length ? h('h2', { class: 'subtitle' }, 'Заощадження ', h('span', { class: 'faint num', style: 'font-size:16px;font-weight:500' }, fmtMoney(round2(savUsd), 'USD', { decimals: 0 }))) : null,
    sav.length ? h('div', { class: 'rows' }, sav.map(row)) : null,
    h('h2', { class: 'subtitle' }, 'Історія'),
    h('div', { class: 'rows' },
      h('a', { class: 'rowline', href: '#/money/exchanges', style: 'color:inherit;text-decoration:none' }, h('span', null, '💱 Обміни валют'), icon('chev'))));
}

function back(title) {
  return h('div', { class: 'topbar' },
    h('a', { class: 'icon-btn', href: '#/money', 'aria-label': 'Назад до «Гроші»' }, icon('back')),
    h('h1', { class: 'title', style: 'flex:1;font-size:24px' }, title));
}

function ledger(id) {
  const a = account(id);
  if (!a) return h('main', { class: 'screen' }, back('Рахунок'), h('p', { class: 'empty' }, 'Такого рахунку немає.'));
  const moves = [];
  txAll().forEach(t => {
    if (isFlow(a) && (t.type === 'expense' || t.type === 'income')) return; // витрати з карток — у категоріях
    let d = 0;
    const amt = Number(t.amount) || 0;
    if (t.account === id) {
      if (t.type === 'expense' || t.type === 'exchange' || t.type === 'transfer') d -= amt;
      else d += amt;
    }
    if (t.toAccount === id && (t.type === 'exchange' || t.type === 'transfer')) d += t.toAmount === '' || t.toAmount == null ? amt : Number(t.toAmount);
    if (d) moves.push({ t, d });
  });
  moves.sort((x, y) => (x.t.date < y.t.date ? -1 : x.t.date > y.t.date ? 1 : (x.t.ts || x.t._local || 0) - (y.t.ts || y.t._local || 0)));
  let run = 0;
  moves.forEach(m => { run = round2(run + m.d); m.run = run; });
  moves.reverse();
  return h('main', { class: 'screen' },
    back((a.emoji ? a.emoji + ' ' : '') + a.name),
    isFlow(a)
      ? h('section', { class: 'summary' }, h('div', { class: 'label' }, 'Залишок на картках не відстежується'), h('p', { class: 'hint', style: 'margin:4px 0 0' }, 'Тут видно, що надходило на картки: обміни й гроші з тумбочки. Витрати з карток рахуються в категоріях.'))
      : h('section', { class: 'summary' }, h('div', { class: 'label' }, 'Залишок'), h('div', { class: 'big' }, fmtMoney(run, a.currency))),
    moves.length
      ? h('div', { class: 'rows' }, moves.map(m => {
          const d = describe(m.t);
          return h('button', { class: 'ledger-row', style: 'width:100%;text-align:left', onclick: () => openEntry({ id: m.t.id }) },
            h('span', { class: 'note' }, m.t.note && m.t.type !== 'adjust' ? d.name + ' — ' + m.t.note : d.name),
            h('span', { class: 'delta num ' + (m.d > 0 ? 'pos' : '') }, (m.d > 0 ? '+' : '') + fmtMoney(m.d, a.currency)),
            h('span', { class: 'meta' }, shortDate(m.t.date)),
            h('span', { class: 'run' }, isFlow(a) ? '' : fmtMoney(m.run, a.currency)));
        }))
      : h('p', { class: 'empty' }, 'Рухів поки немає.'));
}

function exchanges() {
  const list = txAll().filter(t => t.type === 'exchange').sort((a, b) => (a.date < b.date ? 1 : -1));
  const usd = list.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const uah = list.reduce((s, t) => s + (Number(t.toAmount) || 0), 0);
  return h('main', { class: 'screen' },
    back('Обміни валют'),
    h('section', { class: 'summary' },
      h('div', { class: 'label' }, 'Обміняно всього'),
      h('div', { class: 'big' }, fmtMoney(usd, 'USD')),
      h('div', { class: 'muted' }, fmtMoney(uah, 'UAH') + (usd ? ', середній курс ' + fmtNum(uah / usd, { decimals: 2 }) : ''))),
    h('div', { class: 'rows' }, list.map(t => h('button', { class: 'ledger-row', style: 'width:100%;text-align:left', onclick: () => openEntry({ id: t.id }) },
      h('span', { class: 'note' }, shortDate(t.date)),
      h('span', { class: 'delta num' }, fmtMoney(t.amount, 'USD')),
      h('span', { class: 'meta' }, 'курс ' + fmtNum(t.rate, { decimals: 2 }) + (t.note && !/^Перенесено/.test(t.note) ? ' — ' + t.note : '')),
      h('span', { class: 'run' }, '→ ' + fmtMoney(t.toAmount, 'UAH'))))));
}
