// «Гроші»: капітал без карток, рахунки й конверти, журнал рахунку, обміни.
import { h, icon, money, fmtNum, shortDate, round2 } from '../util.js';
import { accounts, account, isFlow, balances, txAll, latestRate } from '../store.js';
import { syncChip, describe, navbar } from './common.js';
import { openEntry } from './entry.js';

export function renderMoney(arg) {
  if (arg === 'exchanges') return exchanges();
  if (arg) return ledger(arg);
  const bal = balances();
  const rate = latestRate();
  const accs = accounts().filter(a => !a.hidden);
  const toUsd = a => (a.currency === 'USD' ? (bal[a.id] || 0) : (bal[a.id] || 0) / rate);
  const totalUsd = accs.filter(a => !isFlow(a)).reduce((s, a) => s + toUsd(a), 0);
  const stash = accs.find(a => a.id === 'uah') || accs.find(a => a.currency === 'UAH' && !isFlow(a));
  const flow = accs.find(a => isFlow(a) && a.currency === 'UAH');
  const hand = accs.filter(a => a.group !== 'savings');
  const sav = accs.filter(a => a.group === 'savings');
  const savUsd = sav.reduce((s, a) => s + toUsd(a), 0);

  const row = a => h('a', { class: 'acc', href: '#/money/' + encodeURIComponent(a.id) },
    h('span', { class: 'e', 'aria-hidden': 'true' }, a.emoji || '💰'),
    h('span', { class: 'nm' }, a.name),
    isFlow(a) ? h('span', { class: 'muted', style: 'font-size:13px' }, 'не рахуємо') : h('span', { class: 'bal' }, money(bal[a.id] || 0, a.currency, { decimals: 0 })),
    icon('chev'));
  const group = (title, total, list) => h('section', null,
    h('div', { class: 'sec-head', style: 'margin-bottom:7px' }, h('h2', { class: 'sec-title', style: 'margin:0' }, title),
      total != null ? h('span', { class: 'link', style: 'font-variant-numeric:tabular-nums' }, money(total, 'USD', { decimals: 0 })) : null),
    h('div', { class: 'group' }, list.map(row)));

  return h('main', { class: 'screen stack', style: 'gap:14px' },
    h('div', { class: 'topbar' }, h('h1', { class: 'title' }, 'Гроші'), syncChip()),
    h('section', { class: 'card capital', style: 'padding:14px 16px' },
      h('div', { class: 'label' }, 'Усього, крім карток'),
      h('div', { class: 'big' }, money(round2(totalUsd), 'USD', { decimals: 0, dim: true })),
      h('div', { class: 'label', style: 'margin-top:4px' }, '≈ ', money(round2(totalUsd * rate), 'UAH', { decimals: 0 }), ' за курсом останнього обміну ' + fmtNum(rate, { decimals: 2 }))),
    h('div', { class: 'actions' },
      stash ? h('button', { class: 'btn', style: 'font-weight:600', onclick: () => openEntry({ type: 'transfer', from: stash.id, to: flow ? flow.id : '' }) }, (stash.emoji || '🗄️') + ' З тумбочки') : null,
      h('button', { class: 'btn', onclick: () => openEntry({ type: 'exchange' }) }, '💱 Обмін'),
      h('button', { class: 'btn', onclick: () => openEntry({ type: 'transfer' }) }, '🔁 Переказ')),
    hand.length ? group('Під рукою', null, hand) : null,
    sav.length ? group('Заощадження', savUsd, sav) : null,
    h('section', null, h('h2', { class: 'sec-title' }, 'Історія'),
      h('div', { class: 'group' }, h('a', { class: 'acc', href: '#/money/exchanges' },
        h('span', { class: 'e', 'aria-hidden': 'true' }, '💱'), h('span', { class: 'nm' }, 'Обміни валют'), h('span'), icon('chev')))));
}

function ledger(id) {
  const a = account(id);
  if (!a) return h('main', { class: 'screen' }, navbar('#/money', 'Гроші', 'Рахунок'), h('p', { class: 'empty' }, 'Такого рахунку немає.'));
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
  const flowAcc = isFlow(a);
  return h('main', { class: 'screen stack' },
    navbar('#/money', 'Гроші', (a.emoji ? a.emoji + ' ' : '') + a.name),
    flowAcc
      ? h('section', { class: 'card', style: 'padding:14px 16px' }, h('div', { style: 'font-size:15px' }, 'Залишок на картках не відстежується'),
          h('p', { class: 'hint', style: 'margin:6px 0 0' }, 'Тут видно, що надходило на картки: обміни й гроші з тумбочки. Витрати з карток рахуються в категоріях.'))
      : h('section', { class: 'card capital', style: 'padding:14px 16px' }, h('div', { class: 'label' }, 'Залишок'),
          h('div', { class: 'big' }, money(run, a.currency, { dim: true }))),
    moves.length
      ? h('div', { class: 'listcard' }, moves.map(m => {
          const d = describe(m.t);
          return h('button', { class: 'ledger', onclick: () => openEntry({ id: m.t.id }) },
            h('span', { class: 'note' }, m.t.note && m.t.type !== 'adjust' ? d.name + ' — ' + m.t.note : d.name),
            h('span', { class: 'delta' + (m.d > 0 ? ' pos' : '') }, money(m.d, a.currency, { sign: m.d > 0 ? '+' : '' })),
            h('span', { class: 'meta' }, shortDate(m.t.date)),
            h('span', { class: 'run' }, flowAcc ? '' : money(m.run, a.currency)));
        }))
      : h('p', { class: 'empty' }, 'Рухів поки немає.'));
}

function exchanges() {
  const list = txAll().filter(t => t.type === 'exchange').sort((a, b) => (a.date < b.date ? 1 : -1));
  const usd = list.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const uah = list.reduce((s, t) => s + (Number(t.toAmount) || 0), 0);
  return h('main', { class: 'screen stack' },
    navbar('#/money', 'Гроші', 'Обміни валют'),
    h('section', { class: 'card capital', style: 'padding:14px 16px' },
      h('div', { class: 'label' }, 'Обміняно всього'),
      h('div', { class: 'big' }, money(usd, 'USD', { decimals: 0, dim: true })),
      h('div', { class: 'label', style: 'margin-top:4px' }, money(uah, 'UAH', { decimals: 0 }), usd ? ', середній курс ' + fmtNum(uah / usd, { decimals: 2 }) : '')),
    list.length
      ? h('div', { class: 'listcard' }, list.map(t => h('button', { class: 'ledger', onclick: () => openEntry({ id: t.id }) },
          h('span', { class: 'note' }, shortDate(t.date)),
          h('span', { class: 'delta' }, money(t.amount, 'USD')),
          h('span', { class: 'meta' }, 'курс ' + fmtNum(t.rate, { decimals: 2 }) + (t.note && !/^Перенесено/.test(t.note) ? ' — ' + t.note : '')),
          h('span', { class: 'run' }, money(t.toAmount, 'UAH', { sign: '→ ' })))))
      : h('p', { class: 'empty' }, 'Обмінів поки немає.'));
}
