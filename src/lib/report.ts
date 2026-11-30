import { dateLabel, dayKey, money, sum, timeLabel } from './format';
import type { ProfileData } from './store';

export type ReportKind = 'date' | 'category' | 'account';

export const REPORT_KINDS: { kind: ReportKind; label: string }[] = [
  { kind: 'date', label: 'Date wise' },
  { kind: 'category', label: 'Category wise' },
  { kind: 'account', label: 'Account wise' },
];

// `to` is the first moment after the period.
export type Period = { label: string; from: number; to: number };

type Line = { cells: string[]; income: number; expense: number };
type Group = { name: string; lines: Line[]; income: number; expense: number };

export type Report = {
  title: string;
  profile: string;
  period: string;
  currency: string;
  // Headings of the text columns; "Income" and "Expense" always follow them.
  columns: string[];
  groups: Group[];
  income: number;
  expense: number;
  count: number;
};

// Sorts the transactions of the period into groups (one per date, category or account).
export function buildReport(kind: ReportKind, data: ProfileData, period: Period): Report {
  const { txns, accounts, categories, profile, currency } = data;
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? '';
  const categoryName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? 'No category';

  // Oldest first.
  const rows = txns
    .filter((t) => {
      const at = new Date(t.occurs_at).getTime();
      return at >= period.from && at < period.to;
    })
    .reverse();

  const groups = new Map<string, Group>();
  // Account wise keeps the order of the accounts list, with empty accounts shown too.
  if (kind === 'account') for (const a of accounts) groups.set(a.id, { name: a.name, lines: [], income: 0, expense: 0 });

  for (const t of rows) {
    const when = new Date(t.occurs_at);
    const date = dateLabel(when);
    const time = timeLabel(when);
    const key = kind === 'date' ? dayKey(when) : kind === 'category' ? categoryName(t.category_id) : t.account_id;
    const name = kind === 'date' ? date : kind === 'category' ? key : accountName(t.account_id);
    const cells =
      kind === 'date'
        ? [time, accountName(t.account_id), categoryName(t.category_id), t.memo]
        : kind === 'category'
          ? [date, time, accountName(t.account_id), t.memo]
          : [date, time, categoryName(t.category_id), t.memo];
    const group = groups.get(key) ?? { name, lines: [], income: 0, expense: 0 };
    group.lines.push({ cells, income: t.type === 'income' ? t.amount : 0, expense: t.type === 'expense' ? t.amount : 0 });
    groups.set(key, group);
  }

  const list = [...groups.values()];
  if (kind === 'category') list.sort((a, b) => a.name.localeCompare(b.name));
  for (const g of list) {
    g.income = sum(g.lines.map((l) => l.income));
    g.expense = sum(g.lines.map((l) => l.expense));
  }

  return {
    title: `${REPORT_KINDS.find((k) => k.kind === kind)!.label} report`,
    profile: profile?.name ?? '',
    period: period.label,
    currency,
    columns:
      kind === 'date'
        ? ['Time', 'Account', 'Category', 'Remark']
        : kind === 'category'
          ? ['Date', 'Time', 'Account', 'Remark']
          : ['Date', 'Time', 'Category', 'Remark'],
    groups: list,
    income: sum(list.map((g) => g.income)),
    expense: sum(list.map((g) => g.expense)),
    count: rows.length,
  };
}

const amount = (n: number) => (n === 0 ? '' : n.toFixed(2));

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

// Spreadsheet file (opens in Excel and Google Sheets): a summary, then every transaction.
export function reportCsv(r: Report): string {
  const first = r.title.replace(' wise report', '');
  const lines: string[][] = [
    ['PaisaBook', r.title],
    ['Profile', r.profile],
    ['Period', r.period],
    [],
    ['Summary'],
    [first, 'Income', 'Expense', 'Net'],
    ...r.groups.map((g) => [g.name, g.income.toFixed(2), g.expense.toFixed(2), sum([g.income, -g.expense]).toFixed(2)]),
    ['Total', r.income.toFixed(2), r.expense.toFixed(2), sum([r.income, -r.expense]).toFixed(2)],
    [],
    ['Transactions'],
    [first, ...r.columns, 'Income', 'Expense'],
  ];
  for (const g of r.groups) {
    for (const l of g.lines) lines.push([g.name, ...l.cells, amount(l.income), amount(l.expense)]);
  }
  // The leading BOM makes Excel read ₹ and other non-English text correctly.
  return '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n');
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const STYLE = `
    body { font-family: -apple-system, Roboto, Helvetica, Arial, sans-serif; color: #222; font-size: 11px; margin: 24px; }
    h1 { font-size: 20px; margin: 0; color: #0F7B5F; }
    h2 { font-size: 14px; margin: 22px 0 6px; }
    .meta { color: #666; margin: 4px 0 0; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; background: #f1f1ee; padding: 6px; border-bottom: 1px solid #bbb; }
    td { padding: 5px 6px; border-bottom: 1px solid #e4e4e4; vertical-align: top; }
    .n { text-align: right; white-space: nowrap; }
    th.n { text-align: right; }
    .in { color: #1e7d3c; } .out { color: #c62f33; }
    .group td { background: #f7f7f5; font-weight: 700; padding-top: 8px; }
    .sub td, .total td { font-weight: 700; }
    .total td { border-top: 2px solid #444; border-bottom: none; font-size: 12px; }
    tr { page-break-inside: avoid; }
`;

// The page that is turned into the PDF.
export function reportHtml(r: Report): string {
  const m = (n: number) => (n === 0 ? '' : esc(money(n, r.currency)));
  const net = (income: number, expense: number) => esc(money(sum([income, -expense]), r.currency));
  const first = esc(r.title.replace(' wise report', ''));
  const span = r.columns.length;

  const summary = r.groups
    .map(
      (g) =>
        `<tr><td>${esc(g.name)}</td><td class="n in">${m(g.income)}</td><td class="n out">${m(g.expense)}</td><td class="n">${net(g.income, g.expense)}</td></tr>`
    )
    .join('');

  const details = r.groups
    .filter((g) => g.lines.length > 0)
    .map(
      (g) =>
        `<tr class="group"><td colspan="${span + 2}">${esc(g.name)}</td></tr>` +
        g.lines
          .map(
            (l) =>
              `<tr>${l.cells.map((c) => `<td>${esc(c)}</td>`).join('')}<td class="n in">${m(l.income)}</td><td class="n out">${m(l.expense)}</td></tr>`
          )
          .join('') +
        `<tr class="sub"><td colspan="${span}">Total for ${esc(g.name)}</td><td class="n in">${m(g.income)}</td><td class="n out">${m(g.expense)}</td></tr>`
    )
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>${STYLE}  </style></head><body>
    <h1>PaisaBook — ${esc(r.title)}</h1>
    <p class="meta">Profile: ${esc(r.profile)} &nbsp;·&nbsp; Period: ${esc(r.period)} &nbsp;·&nbsp; ${r.count} transaction${r.count === 1 ? '' : 's'}</p>
    <h2>Summary</h2>
    <table><tr><th>${first}</th><th class="n">Income</th><th class="n">Expense</th><th class="n">Net</th></tr>
      ${summary}
      <tr class="total"><td>Total</td><td class="n in">${m(r.income)}</td><td class="n out">${m(r.expense)}</td><td class="n">${net(r.income, r.expense)}</td></tr>
    </table>
    <h2>Transactions</h2>
    ${
      r.count === 0
        ? '<p class="meta">No transactions in this period.</p>'
        : `<table><tr>${r.columns.map((c) => `<th>${c}</th>`).join('')}<th class="n">Income</th><th class="n">Expense</th></tr>${details}
           <tr class="total"><td colspan="${span}">Grand total</td><td class="n in">${m(r.income)}</td><td class="n out">${m(r.expense)}</td></tr></table>`
    }
  </body></html>`;
}

export type Statement = {
  account: string;
  profile: string;
  period: string;
  currency: string;
  opening: number;
  closing: number;
  income: number;
  expense: number;
  // Oldest first; `balance` is the account's balance after that entry.
  lines: { date: string; time: string; category: string; remark: string; income: number; expense: number; balance: number }[];
};

// One account's statement as a page for the PDF: opening balance, every entry with the
// balance after it, closing balance.
export function statementHtml(st: Statement): string {
  const m = (n: number) => (n === 0 ? '' : esc(money(n, st.currency)));
  const bal = (n: number) => esc(money(n, st.currency));
  const count = st.lines.length;
  const rows = st.lines
    .map(
      (l) =>
        `<tr><td>${esc(l.date)}</td><td>${esc(l.time)}</td><td>${esc(l.category)}</td><td>${esc(l.remark)}</td><td class="n in">${m(l.income)}</td><td class="n out">${m(l.expense)}</td><td class="n">${bal(l.balance)}</td></tr>`
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Statement ${esc(st.account)}</title><style>${STYLE}</style></head><body>
    <h1>${esc(st.account)} — Statement</h1>
    <p class="meta">Profile: ${esc(st.profile)} &nbsp;·&nbsp; Period: ${esc(st.period)} &nbsp;·&nbsp; ${count} transaction${count === 1 ? '' : 's'}</p>
    <h2>Summary</h2>
    <table>
      <tr><td>Opening balance</td><td class="n">${bal(st.opening)}</td></tr>
      <tr><td>Total income</td><td class="n in">${bal(st.income)}</td></tr>
      <tr><td>Total expense</td><td class="n out">${bal(st.expense)}</td></tr>
      <tr class="total"><td>Closing balance</td><td class="n">${bal(st.closing)}</td></tr>
    </table>
    <h2>Transactions</h2>
    <table>
      <tr><th>Date</th><th>Time</th><th>Category</th><th>Remark</th><th class="n">Income</th><th class="n">Expense</th><th class="n">Balance</th></tr>
      <tr class="sub"><td colspan="6">Opening balance</td><td class="n">${bal(st.opening)}</td></tr>
      ${rows}
      <tr class="total"><td colspan="4">Closing balance</td><td class="n in">${m(st.income)}</td><td class="n out">${m(st.expense)}</td><td class="n">${bal(st.closing)}</td></tr>
    </table>
  </body></html>`;
}

// Works out one account's statement for a period from the profile's data.
export function buildStatement(data: ProfileData, accountId: string, period: Period): Statement | null {
  const account = data.accounts.find((a) => a.id === accountId);
  if (!account) return null;
  const signedAmount = (t: { type: string; amount: number }) => (t.type === 'income' ? t.amount : -t.amount);
  // Oldest first.
  const all = data.txns.filter((t) => t.account_id === accountId).reverse();
  const at = (occurs: string) => new Date(occurs).getTime();
  const opening = sum([account.start_balance, ...all.filter((t) => at(t.occurs_at) < period.from).map(signedAmount)]);
  let cents = Math.round(opening * 100);
  const lines = all
    .filter((t) => at(t.occurs_at) >= period.from && at(t.occurs_at) < period.to)
    .map((t) => {
      const when = new Date(t.occurs_at);
      cents += Math.round(signedAmount(t) * 100);
      return {
        date: dateLabel(when),
        time: timeLabel(when),
        category: data.categories.find((c) => c.id === t.category_id)?.name ?? '',
        remark: t.memo,
        income: t.type === 'income' ? t.amount : 0,
        expense: t.type === 'expense' ? t.amount : 0,
        balance: cents / 100,
      };
    });
  const income = sum(lines.map((l) => l.income));
  const expense = sum(lines.map((l) => l.expense));
  return {
    account: account.name,
    profile: data.profile?.name ?? '',
    period: period.label,
    currency: data.currency,
    opening,
    closing: sum([opening, income, -expense]),
    income,
    expense,
    lines,
  };
}

// The same statement as a spreadsheet file.
export function statementCsv(st: Statement): string {
  const lines: string[][] = [
    ['PaisaBook', 'Account statement'],
    ['Account', st.account],
    ['Profile', st.profile],
    ['Period', st.period],
    [],
    ['Opening balance', st.opening.toFixed(2)],
    ['Total income', st.income.toFixed(2)],
    ['Total expense', st.expense.toFixed(2)],
    ['Closing balance', st.closing.toFixed(2)],
    [],
    ['Date', 'Time', 'Category', 'Remark', 'Income', 'Expense', 'Balance'],
    ['', '', '', 'Opening balance', '', '', st.opening.toFixed(2)],
    ...st.lines.map((l) => [l.date, l.time, l.category, l.remark, amount(l.income), amount(l.expense), l.balance.toFixed(2)]),
    ['', '', '', 'Closing balance', st.income.toFixed(2), st.expense.toFixed(2), st.closing.toFixed(2)],
  ];
  return '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n');
}
