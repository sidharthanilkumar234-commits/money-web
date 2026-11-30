/* Screens and actions. Money rules live in logic.js, message reading in sms.js. */
(function () {
  'use strict';
  const M = window.Money, ME = M.ME;
  const $ = s => document.querySelector(s);
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = M.formatINR;
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthLabel = m => MONTHS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
  const shortDate = d => Number(d.slice(8, 10)) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3);
  const dayLabel = d => DAYS[new Date(d + 'T00:00:00').getDay()] + ' ' + shortDate(d);

  let S = { accounts: [], categories: [], people: [], txns: [], valuations: [], pending: [], meta: {} };
  let route = 'home', recMonth = today().slice(0, 7), recFilter = 'all', recQuery = '';
  let an = { kind: 'month', date: today(), from: '', to: '', accountId: '', categoryId: '' };
  let F = null, formSave = null, afterSheet = null, syncing = false;

  const TYPE_NAME = { bank: 'Savings bank', card: 'Credit card', cash: 'Cash', wallet: 'Wallet', invest: 'Investment', pf: 'PF' };
  const DEFAULT_CATEGORIES = {
    expense: ['Bakery', 'Supermarkets', 'Instamart', 'Swiggy', 'Dineout', 'Restaurants', 'Bike Expenses', 'Fuel', 'Transportation', 'Cigarettes', 'Alcohol', 'Clothes',
      'Education', 'Mobile', 'Family Expenses', 'Goodwill for People', 'Self Care', 'Health', 'Gym/Fitness', 'Rent', 'Bills', 'Online Shopping', 'Entertainment', 'Card Charges', 'Uncategorised'],
    income: ['Salary', 'Cashback', 'Interest on Savings', 'Refunds', 'Free Money', 'Lottery', 'Sale', 'Other Income']
  };
  const CARDS = [['total', 'Total spent'], ['insights', 'Insights'], ['daily', 'Spending over time'], ['categories', 'Where it went'], ['merchants', 'Top shops'],
    ['accounts', 'Spend by card and account'], ['trend', 'Last six months'], ['cashflow', 'Money in and out']];

  const PATHS = {
    home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-4v6H5a1 1 0 0 1-1-1z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    chart: 'M5 20V10M12 20V4M19 20v-7', wallet: 'M4 7a2 2 0 0 1 2-2h11v3M4 7v10a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H6a2 2 0 0 1-2-1zM16 13.5h.01',
    dots: 'M5 12h.01M12 12h.01M19 12h.01', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
    chev: 'M9 6l6 6-6 6', back: 'M15 6l-6 6 6 6', alert: 'M12 8v5M12 16.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z', sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4',
    edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', check: 'M5 12l5 5 9-10', x: 'M6 6l12 12M18 6L6 18'
  };
  const ic = n => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + PATHS[n] + '"/></svg>';

  const active = list => (list || []).filter(x => !x.archived);
  const find = (list, id) => (list || []).find(x => x.id === id);
  const nameOf = (list, id) => { const x = find(list, id); return x ? x.name : ''; };
  const liveTxns = () => S.txns.filter(t => !t.deleted);
  const uniqueName = (list, name, selfId) => !list.some(x => !x.archived && x.id !== selfId && x.name.toLowerCase() === name.toLowerCase());

  async function put(store, value) { await MoneyStore.write([{ store, value }]); S[store] = S[store].filter(x => x.id !== value.id).concat(value); }
  async function setMeta(key, value) { await MoneyStore.write([{ store: 'meta', value: { key, value } }]); S.meta[key] = value; }

  function toast(msg, bad) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.className = 'toast'; }, bad ? 4200 : 2200);
  }
  function openSheet(html) { const s = $('#sheet'); s.querySelector('.sheet-body').innerHTML = html; s.classList.add('open'); s.setAttribute('aria-hidden', 'false'); s.querySelector('.sheet-body').scrollTop = 0; }
  function closeSheet() {
    const s = $('#sheet'); s.classList.remove('open'); s.setAttribute('aria-hidden', 'true'); F = null; formSave = null;
    const next = afterSheet; afterSheet = null; if (next) next();
  }
  const sheetHead = title => '<div class="head"><h1>' + esc(title) + '</h1><button class="iconbtn" data-a="close" aria-label="Close">' + ic('x') + '</button></div>';

  /* ---------- how a record reads in a list ---------- */
  function info(t) {
    const acc = nameOf(S.accounts, t.accountId), to = find(S.accounts, t.toAccountId), from = find(S.accounts, t.accountId), who = nameOf(S.people, t.personId);
    if (t.type === 'expense') {
      const cat = nameOf(S.categories, t.categoryId) || 'No category', split = t.shares && t.shares.length;
      const paidBy = t.paidBy && t.paidBy !== ME ? nameOf(S.people, t.paidBy) : '';
      return { title: cat, tile: 'gold', sub: [t.merchant, split ? 'Split with ' + (t.shares.length - 1) : '', paidBy ? 'Paid by ' + paidBy : acc].filter(Boolean).join(' · '),
        amount: money(M.myShare(t)), of: split ? 'of ' + money(t.amount) : '', cls: '' };
    }
    if (t.type === 'income') return { title: nameOf(S.categories, t.categoryId) || 'Income', tile: 'green', sub: [t.merchant, acc].filter(Boolean).join(' · '), amount: money(t.amount, { plus: true }), cls: 'up' };
    if (t.type === 'transfer') {
      const title = to && to.type === 'card' ? 'Card bill payment' : to && to.type === 'invest' ? 'To ' + to.name : from && from.type === 'invest' ? 'From ' + from.name
        : to && to.type === 'cash' ? 'Cash withdrawal' : 'Transfer';
      return { title, tile: 'grey', sub: (acc || 'Account not set') + ' → ' + (to ? to.name : 'Account not set'), amount: money(t.amount), cls: 'muted' };
    }
    if (t.type === 'loan') {
      const k = M.LOAN_KINDS[t.kind] || { label: 'Loan', acct: 0 };
      return { title: 'Loan · ' + k.label.toLowerCase(), tile: 'grey', sub: [who, acc].filter(Boolean).join(' · '), amount: (k.acct > 0 ? '+' : '-') + money(t.amount), cls: k.acct > 0 ? 'up' : 'muted' };
    }
    return { title: 'Split settled', tile: 'grey', sub: [who, acc].filter(Boolean).join(' · '), amount: (t.direction === 'received' ? '+' : '-') + money(t.amount), cls: t.direction === 'received' ? 'up' : 'muted' };
  }
  function txnRow(t, first) {
    const i = info(t);
    const badge = t.check ? '<span class="badge warn">Check</span>' : t.auto ? '<span class="badge">Auto</span>' : t.source === 'jarvis' ? '<span class="badge">Jarvis</span>' : '';
    return '<button class="row' + (first ? ' first' : '') + '" data-a="edit-txn" data-id="' + esc(t.id) + '"><span class="tile ' + (i.tile === 'gold' ? '' : i.tile) + '">' + esc(i.title.replace(/^(To|From|Loan ·) /, '').charAt(0).toUpperCase()) +
      '</span><span class="grow"><span class="clip" style="display:block">' + esc(i.title) + '</span><span class="muted small clip" style="display:block">' + esc(i.sub) + '</span></span>' +
      '<span class="right nowrap"><span class="' + i.cls + '">' + esc(i.amount) + '</span><br>' + (badge || (i.of ? '<span class="dim small">' + esc(i.of) + '</span>' : '')) + '</span></button>';
  }
  const byNewest = (a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0);

  /* ---------- small charts ---------- */
  function sparkline(values) {
    if (values.length < 2) return '';
    const min = Math.min.apply(null, values), max = Math.max.apply(null, values), span = max - min || 1;
    const pts = values.map((v, i) => (i * 300 / (values.length - 1)).toFixed(1) + ',' + (40 - (v - min) / span * 34).toFixed(1)).join(' ');
    return '<svg class="chart" viewBox="0 0 300 46" height="46" preserveAspectRatio="none" role="img" aria-label="Net worth over the last six months"><polyline points="' + pts + '" fill="none" stroke="#fac775" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
  }
  function bars(items, label) {
    const max = Math.max.apply(null, items.map(x => x.v).concat(1)), w = 300 / items.length;
    return '<svg class="chart" viewBox="0 0 300 70" height="70" preserveAspectRatio="none" role="img" aria-label="' + esc(label) + '">' + items.map((x, i) => {
      const h = Math.max(x.v ? 2 : 0, x.v / max * 66);
      return '<rect x="' + (i * w + w * .18).toFixed(1) + '" y="' + (70 - h).toFixed(1) + '" width="' + (w * .64).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="1.5" fill="#fac775"/>';
    }).join('') + '</svg>';
  }
  const barRow = (name, paise, max, action) => '<' + (action ? 'button ' + action : 'div') + ' class="barrow"><span><span class="clip">' + esc(name) + '</span><span class="nowrap">' + money(paise) + '</span></span><span class="bar" style="display:block;width:' + Math.max(2, Math.round(paise / (max || 1) * 100)) + '%"></span></' + (action ? 'button' : 'div') + '>';

  /* ---------- Home ---------- */
  function peopleTotals() {
    const pb = M.personBalances(S), lb = M.loanBalances(S);
    return S.people.map(p => ({ p, split: pb[p.id] || 0, loan: lb[p.id].owed, hold: lb[p.id].hold })).filter(x => !x.p.archived || x.split || x.loan || x.hold);
  }
  function viewHome() {
    const month = today().slice(0, 7), nw = M.netWorth(S), ms = M.monthSummary(S, month);
    const trend = M.netWorthTrend(S, month, 6), change = nw.total - M.netWorth(M.asOf(S, M.monthEnd(M.shiftMonth(month, -1)))).total;
    const checks = liveTxns().filter(t => t.check).length, recent = liveTxns().sort(byNewest).slice(0, 6);
    const hour = new Date().getHours();
    let h = '<div class="head"><span class="muted">' + (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening') + '</span><span class="muted small">' + esc(dayLabel(today())) + '</span></div>';
    if (IOS && !window.navigator.standalone) h += '<section class="card hero"><strong>Add Money to your Home Screen first</strong><p class="muted small" style="margin-top:6px">Tap the Share button in Safari, then Add to Home Screen, and open Money from the new icon. Anything you enter here in Safari stays in Safari and won\'t appear in the Home Screen app.</p></section>';
    if (!active(S.accounts).length) {
      h += '<section class="card hero"><h2>Start here</h2><p style="margin:8px 0 4px">Add your banks, cards, cash and investments with what they hold today. Everything else builds on that.</p>' +
        '<button class="btn primary full" data-a="add-account">Add your first account</button><button class="btn full" data-a="sample">Look around with made-up data</button></section>';
      return h;
    }
    h += '<button class="card hero" data-route="networth"><h2>Net worth</h2><div class="big">' + money(nw.total) + '</div><div class="muted small"><span class="' + (change >= 0 ? 'up' : 'down') + '">' + money(change, { plus: true }) + '</span> this month</div>' + sparkline(trend.map(x => x.total)) + '</button>';
    h += '<div class="two"><button class="card" data-route="analytics"><h2>Spent in ' + MONTHS[Number(month.slice(5)) - 1].slice(0, 3) + '</h2><div class="mid">' + money(ms.spent) + '</div></button>' +
      '<button class="card" data-a="go-people"><h2>Friends owe you</h2><div class="mid">' + money(nw.owedToMe) + '</div></button></div>';
    if (checks) h += '<button class="card" data-a="go-check" style="display:flex;align-items:center;gap:10px"><span class="down">' + ic('alert') + '</span><span class="grow">' + checks + (checks === 1 ? ' record needs' : ' records need') + ' a check</span><span class="muted">' + ic('chev') + '</span></button>';
    h += '<section class="card"><h2>Latest</h2>' + (recent.length ? recent.map((t, i) => txnRow(t, i === 0)).join('') : '<p class="muted small" style="padding:10px 0">Nothing yet. Tap + to add your first record.</p>') + '</section>';
    return h;
  }

  /* ---------- Records ---------- */
  const REC_FILTERS = [['all', 'All'], ['expense', 'Spending'], ['income', 'Income'], ['transfer', 'Transfers'], ['loan', 'Loans'], ['check', 'To check']];
  function viewRecords() {
    const q = recQuery.trim().toLowerCase();
    let list = liveTxns().filter(t => recFilter === 'check' ? t.check : (q ? true : t.date.slice(0, 7) === recMonth) && (recFilter === 'all' || t.type === recFilter || (recFilter === 'loan' && t.type === 'settle')));
    if (q) list = list.filter(t => { const i = info(t); return (i.title + ' ' + i.sub + ' ' + (t.note || '') + ' ' + (t.amount / 100)).toLowerCase().indexOf(q) > -1; });
    list.sort(byNewest);
    let h = '<div class="head"><h1>Records</h1></div><label class="searchbox">' + ic('search') + '<input type="search" id="rec-q" placeholder="Search shop, category, note" value="' + esc(recQuery) + '" autocomplete="off"></label>';
    h += '<div class="chips scroll">' + REC_FILTERS.map(f => '<button class="chip' + (recFilter === f[0] ? ' on' : '') + '" data-a="rec-filter" data-id="' + f[0] + '">' + f[1] + '</button>').join('') + '</div>';
    if (recFilter !== 'check' && !q) h += '<div class="head"><button class="iconbtn" data-a="rec-month" data-d="-1" aria-label="Earlier month">' + ic('back') + '</button><span>' + monthLabel(recMonth) + '</span><button class="iconbtn" data-a="rec-month" data-d="1" aria-label="Later month">' + ic('chev') + '</button></div>';
    if (!list.length) return h + '<p class="muted center pad">' + (recFilter === 'check' ? 'Nothing needs a check.' : q ? 'No records match that search.' : 'No records in ' + monthLabel(recMonth) + '.') + '</p>';
    const days = {};
    list.forEach(t => { (days[t.date] = days[t.date] || []).push(t); });
    Object.keys(days).sort().reverse().forEach(d => {
      const spent = days[d].reduce((a, t) => a + M.myShare(t), 0);
      h += '<div class="daysum"><span>' + esc(dayLabel(d)) + (d.slice(0, 4) !== today().slice(0, 4) ? ' ' + d.slice(0, 4) : '') + '</span><span>' + (spent ? money(spent) : '') + '</span></div><section class="card">' + days[d].map((t, i) => txnRow(t, i === 0)).join('') + '</section>';
    });
    return h;
  }

  /* ---------- Analytics ---------- */
  function anRange() {
    if (an.kind === 'custom') return { from: an.from || today().slice(0, 8) + '01', to: an.to || today(), prev: null };
    return M.period(an.kind, an.date);
  }
  function anLabel(r) {
    if (an.kind === 'month') return monthLabel(r.from.slice(0, 7));
    if (an.kind === 'year') return r.from.slice(0, 4);
    return shortDate(r.from) + ' to ' + shortDate(r.to) + ' ' + r.to.slice(0, 4);
  }
  const anFilter = () => ({ accountIds: an.accountId ? [an.accountId] : null, categoryIds: an.categoryId ? [an.categoryId] : null });
  const cardOrder = () => {
    const saved = Array.isArray(S.meta.cards) ? S.meta.cards.filter(c => CARDS.some(x => x[0] === c.id)) : [];
    return saved.concat(CARDS.filter(c => !saved.some(s => s.id === c[0])).map(c => ({ id: c[0], on: true })));
  };
  function viewAnalytics() {
    const r = anRange(), f = anFilter(), a = M.analyze(S, Object.assign({ from: r.from, to: r.to }, f));
    const prev = r.prev ? M.analyze(S, Object.assign({ from: r.prev.from, to: r.prev.to }, f)) : null;
    const opt = (list, cur, all) => '<option value="">' + all + '</option>' + list.map(x => '<option value="' + esc(x.id) + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('');
    let h = '<div class="head"><h1>Analytics</h1><button class="btn small" data-a="customise">' + ic('sliders') + 'Customise</button></div>';
    h += '<div class="chips">' + [['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['custom', 'Custom']].map(k => '<button class="chip' + (an.kind === k[0] ? ' on' : '') + '" data-a="an-kind" data-id="' + k[0] + '">' + k[1] + '</button>').join('') + '</div>';
    if (an.kind === 'custom') h += '<div class="two"><label class="field"><span>From</span><input type="date" data-an="from" value="' + esc(r.from) + '"></label><label class="field"><span>To</span><input type="date" data-an="to" value="' + esc(r.to) + '"></label></div>';
    else h += '<div class="head"><button class="iconbtn" data-a="an-move" data-d="-1" aria-label="Earlier">' + ic('back') + '</button><span>' + esc(anLabel(r)) + '</span><button class="iconbtn" data-a="an-move" data-d="1" aria-label="Later">' + ic('chev') + '</button></div>';
    h += '<div class="two"><label class="field"><select data-an="accountId" aria-label="Account">' + opt(active(S.accounts).filter(x => x.type !== 'invest' && x.type !== 'pf'), an.accountId, 'All accounts') + '</select></label>' +
      '<label class="field"><select data-an="categoryId" aria-label="Category">' + opt(active(S.categories).filter(c => c.kind === 'expense').sort((x, y) => x.name.localeCompare(y.name)), an.categoryId, 'All categories') + '</select></label></div>';
    if (!a.count && !a.income) return h + '<p class="muted center pad">No records in this period.</p>';
    const card = {
      total: () => {
        const pct = prev && prev.spent ? Math.round((a.spent - prev.spent) / prev.spent * 100) : null;
        return '<section class="card hero"><h2>Spent</h2><div class="big">' + money(a.spent) + '</div><div class="muted small">' + (pct === null ? a.count + ' records' : '<span class="' + (pct > 0 ? 'down' : 'up') + '">' + (pct > 0 ? '+' : '') + pct + '%</span> on the period before · ' + a.count + ' records') + '</div></section>';
      },
      insights: () => {
        const list = M.insights(S, r, f, today());
        return list.length ? '<section class="card"><h2>Insights</h2>' + list.map(t => '<div class="insight">' + ic('bulb') + '<span>' + esc(t) + '</span></div>').join('') + '</section>' : '';
      },
      daily: () => {
        const items = [];
        if (an.kind === 'year') for (let m = 1; m <= 12; m++) { const k = r.from.slice(0, 5) + pad(m); items.push({ v: Object.keys(a.byDay).filter(d => d.slice(0, 7) === k).reduce((s, d) => s + a.byDay[d], 0) }); }
        else for (let d = r.from, n = 0; d <= r.to && n < 92; d = M.addDays(d, 1), n++) items.push({ v: a.byDay[d] || 0 });
        return '<section class="card"><h2>' + (an.kind === 'year' ? 'Spending by month' : 'Spending by day') + '</h2>' + bars(items, 'Spending over the period') + '</section>';
      },
      categories: () => a.byCategory.length ? '<section class="card"><h2>Where it went</h2>' + a.byCategory.slice(0, 10).map(c => barRow(c.name + ' · ' + Math.round(c.share * 100) + '%', c.paise, a.byCategory[0].paise, 'data-a="an-cat" data-id="' + esc(c.id) + '"')).join('') + '</section>' : '',
      merchants: () => a.byMerchant.length ? '<section class="card"><h2>Top shops</h2>' + a.byMerchant.slice(0, 6).map((m, i) => '<div class="row' + (i ? '' : ' first') + '"><span class="grow clip">' + esc(m.name) + '</span><span class="muted small">' + m.count + (m.count === 1 ? ' time' : ' times') + '</span><span>' + money(m.paise) + '</span></div>').join('') + '</section>' : '',
      accounts: () => a.byAccount.length ? '<section class="card"><h2>Spend by card and account</h2>' + a.byAccount.map(x => barRow(x.name, x.paise, a.byAccount[0].paise)).join('') + '</section>' : '',
      trend: () => {
        const t = M.trend(S, r.to.slice(0, 7), 6), max = Math.max.apply(null, t.map(x => Math.max(x.spent, x.income)).concat(1));
        return '<section class="card"><h2>Last six months</h2><svg class="chart" viewBox="0 0 300 84" height="84" role="img" aria-label="Spending and income for six months">' + t.map((x, i) => {
          const hs = x.spent / max * 62, hi = x.income / max * 62, x0 = i * 50 + 8;
          return '<rect x="' + x0 + '" y="' + (66 - hi).toFixed(1) + '" width="15" height="' + hi.toFixed(1) + '" rx="2" fill="#5dcaa5"/><rect x="' + (x0 + 18) + '" y="' + (66 - hs).toFixed(1) + '" width="15" height="' + hs.toFixed(1) + '" rx="2" fill="#fac775"/>' +
            '<text x="' + (x0 + 16.5) + '" y="80" text-anchor="middle" font-size="10" fill="#888780">' + MONTHS[Number(x.month.slice(5)) - 1].slice(0, 3) + '</text>';
        }).join('') + '</svg><div class="legend"><span><i style="background:#5dcaa5"></i>Income</span><span><i style="background:#fac775"></i>Spent</span></div></section>';
      },
      cashflow: () => '<section class="card"><h2>Money in and out</h2>' + [['Income', a.income, 'up'], ['Spent', a.spent, ''], ['Moved into investments', a.invested, ''], ['Paid for friends, to get back', a.paidForOthers, 'muted'], ['Lent and not yet back', a.lent, 'muted']]
        .filter(x => x[1]).map((x, i) => '<div class="row' + (i ? '' : ' first') + '"><span class="grow">' + x[0] + '</span><span class="' + x[2] + '">' + money(x[1]) + '</span></div>').join('') +
        '<div class="row"><span class="grow">Left over</span><span class="' + (a.income - a.spent >= 0 ? 'up' : 'down') + '">' + money(a.income - a.spent, { plus: true }) + '</span></div></section>'
    };
    return h + cardOrder().filter(c => c.on).map(c => card[c.id]()).join('');
  }

  /* ---------- Net worth ---------- */
  function viewNetworth() {
    const nw = M.netWorth(S), inv = M.investSummary(S), people = peopleTotals();
    let h = '<div class="head"><h1>Net worth</h1><button class="btn small" data-a="add-account">' + ic('plus') + 'Account</button></div>';
    const parts = [['Banks and cash', Math.max(0, nw.cash), '#85b7eb'], ['Investments', Math.max(0, nw.invest), '#fac775'], ['PF', Math.max(0, nw.pf), '#5dcaa5']].filter(p => p[1] > 0);
    const sum = parts.reduce((s, p) => s + p[1], 0);
    h += '<section class="card hero"><h2>Net worth</h2><div class="big">' + money(nw.total) + '</div><div class="muted small">You own ' + money(nw.assets) + ' · you owe ' + money(nw.liabilities) + '</div>' +
      (sum ? '<div class="mix">' + parts.map(p => '<span style="width:' + (p[1] / sum * 100).toFixed(1) + '%;background:' + p[2] + '"></span>').join('') + '</div><div class="legend">' + parts.map(p => '<span><i style="background:' + p[2] + '"></i>' + p[0] + ' ' + Math.round(p[1] / sum * 100) + '%</span>').join('') + '</div>' : '') + '</section>';
    const accRow = (a, i, right) => '<button class="row' + (i ? '' : ' first') + '" data-a="account" data-id="' + esc(a.id) + '">' + right + '</button>';
    const group = (title, total, types) => {
      const list = nw.accounts.filter(a => types.indexOf(a.type) > -1).sort((x, y) => types.indexOf(x.type) - types.indexOf(y.type) || x.name.localeCompare(y.name));
      return list.length ? '<section class="card"><h2>' + title + ' · ' + money(total) + '</h2>' + list.map((a, i) => accRow(a, i, '<span class="grow"><span class="clip" style="display:block">' + esc(a.name) + '</span><span class="muted small">' + TYPE_NAME[a.type] + '</span></span><span class="' + (a.value < 0 ? 'down' : '') + '">' + money(a.value) + '</span>')).join('') + '</section>' : '';
    };
    h += group('Banks and cash', nw.cash, ['bank', 'cash', 'wallet']);
    if (inv.length) h += '<section class="card"><h2>Investments and PF · ' + money(nw.invest + nw.pf) + '</h2>' + inv.map((a, i) => accRow(a, i, '<span class="grow"><span class="clip" style="display:block">' + esc(a.name) + '</span><span class="muted small">' +
      (a.type === 'invest' ? 'Invested ' + money(a.invested) : a.updated ? 'Updated ' + shortDate(a.updated) : 'PF') + '</span></span><span class="right">' + money(a.value) + (a.type === 'invest' ? '<br><span class="small ' + (a.pl >= 0 ? 'up' : 'down') + '">' + money(a.pl, { plus: true }) + '</span>' : '') + '</span>')).join('') + '</section>';
    h += group('Credit cards', nw.cards, ['card']);
    if (people.length) h += '<button class="card" data-a="go-people"><h2>Friends and loans</h2>' +
      [['Owed to you', nw.owedToMe, 'up'], ['You owe', -nw.iOwe, 'down'], ['Holding for others', -nw.holding, 'down']].filter(x => x[1]).map((x, i) => '<span class="row' + (i ? '' : ' first') + '"><span class="grow">' + x[0] + '</span><span class="' + x[2] + '">' + money(x[1], { plus: true }) + '</span></span>').join('') +
      (nw.owedToMe || nw.iOwe || nw.holding ? '' : '<span class="muted small" style="display:block;padding:8px 0">All settled.</span>') + '</button>';
    if (!nw.accounts.length) h += '<p class="muted center pad">Add your banks, cards, cash and investments to see your net worth.</p>';
    return h;
  }

  /* ---------- Friends and loans ---------- */
  function viewPeople() {
    const rows = peopleTotals();
    let h = '<div class="head"><button class="iconbtn" data-route="more" aria-label="Back">' + ic('back') + '</button><h1 class="grow">Friends and loans</h1><button class="btn small" data-a="add-person">' + ic('plus') + 'Friend</button></div>';
    if (!rows.length) return h + '<p class="muted center pad">Add the people you split bills with, lend to or borrow from.</p>';
    h += '<section class="card">' + rows.map((x, i) => {
      const bits = [x.split ? (x.split > 0 ? 'Splits: owes you ' : 'Splits: you owe ') + money(Math.abs(x.split)) : '', x.loan ? (x.loan > 0 ? 'Loan: owes you ' : 'Loan: you owe ') + money(Math.abs(x.loan)) : '', x.hold ? 'Holding ' + money(x.hold) : ''].filter(Boolean);
      const net = x.split + x.loan - x.hold;
      return '<button class="row' + (i ? '' : ' first') + '" data-a="person" data-id="' + esc(x.p.id) + '"><span class="tile">' + esc(x.p.name.charAt(0).toUpperCase()) + '</span><span class="grow"><span class="clip" style="display:block">' + esc(x.p.name) + '</span><span class="muted small">' + esc(bits.join(' · ') || 'Settled') + '</span></span><span class="' + (net > 0 ? 'up' : net < 0 ? 'down' : 'muted') + '">' + money(net, { plus: true }) + '</span></button>';
    }).join('') + '</section>';
    return h;
  }

  /* ---------- More ---------- */
  function viewMore() {
    const item = (a, title, sub) => '<button class="row" data-a="' + a + '"><span class="grow">' + title + (sub ? '<span class="muted small" style="display:block">' + sub + '</span>' : '') + '</span><span class="muted">' + ic('chev') + '</span></button>';
    const backup = S.meta.lastBackup ? 'Last backup ' + shortDate(S.meta.lastBackup) : 'No backup yet';
    return '<div class="head"><h1>More</h1></div><section class="card menu">' +
      item('go-people', 'Friends and loans', 'Splits, lending, borrowing and money you hold').replace('class="row"', 'class="row first"') +
      item('categories', 'Categories', 'Add, rename or hide') + item('go-accounts', 'Accounts and cards', 'Banks, cards, cash, investments and PF') + '</section><section class="card menu">' +
      (window.MoneyNative ? item('sms-allow', 'Read bank messages automatically', window.MoneyNative.smsStatus() === 'on' ? 'On' : 'Off. Tap to allow').replace('class="row"', 'class="row first"') : '') +
      ((S.meta.unread || []).length ? item('unread', 'Messages the app couldn\'t read', (S.meta.unread || []).length + ' waiting, with the numbers hidden') : '') +
      item('paste-sms', 'Read a bank message', 'Paste one to add it as a record').replace('class="row"', 'class="row' + (window.MoneyNative ? '' : ' first') + '"') +
      (window.MoneyNative ? '' : item('import-sms', 'Import bank messages', S.meta.lastImport ? 'Last import ' + shortDate(S.meta.lastImport) : 'From the file your iPhone shortcut fills')) + item('inbox', 'Jarvis inbox', S.meta.inbox ? 'Connected' : 'Not set up') + '</section><section class="card menu">' +
      item('export', 'Export to Excel', 'Records, monthly summary, categories and net worth').replace('class="row"', 'class="row first"') + item('backup', 'Back up', backup) + item('restore', 'Restore from a backup') + '</section><section class="card menu">' +
      (liveTxns().length || S.accounts.length ? '' : item('sample', 'Load made-up sample data', 'To look around before adding your own').replace('class="row"', 'class="row first"')) +
      item('erase', 'Erase everything', 'Removes all data from this device').replace('class="row"', 'class="row' + (liveTxns().length || S.accounts.length ? ' first' : '') + '"') + '</section>';
  }

  const VIEWS = { home: viewHome, records: viewRecords, analytics: viewAnalytics, networth: viewNetworth, more: viewMore, people: viewPeople };
  const TABS = [['home', 'Home', 'home'], ['records', 'Records', 'list'], ['analytics', 'Analytics', 'chart'], ['networth', 'Net worth', 'wallet'], ['more', 'More', 'dots']];
  function render() {
    $('#view').innerHTML = VIEWS[route]();
    $('#tabs').innerHTML = TABS.map(t => '<button data-route="' + t[0] + '" class="' + (route === t[0] || (route === 'people' && t[0] === 'more') ? 'on' : '') + '"' + (route === t[0] ? ' aria-current="page"' : '') + '>' + ic(t[2]) + t[1] + '</button>').join('');
  }
  function go(r) { route = r; render(); window.scrollTo(0, 0); }

  /* ---------- general form in a sheet ---------- */
  function formSheet(title, intro, fields, onSave, extra, saveLabel) {
    formSave = onSave;
    openSheet(sheetHead(title) + (intro ? '<p class="muted small" style="margin-bottom:14px">' + intro + '</p>' : '') + '<form id="gen-form" autocomplete="off">' + fields.map(f => {
      let input;
      if (f.options) input = '<select name="' + f.name + '">' + f.options.map(o => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(f.value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>';
      else if (f.area) input = '<textarea name="' + f.name + '" placeholder="' + esc(f.placeholder || '') + '">' + esc(f.value || '') + '</textarea>';
      else input = '<input type="' + (f.type || 'text') + '" name="' + f.name + '" value="' + esc(f.value === undefined ? '' : f.value) + '"' + (f.mode ? ' inputmode="' + f.mode + '"' : '') + (f.max ? ' maxlength="' + f.max + '"' : '') + ' placeholder="' + esc(f.placeholder || '') + '">';
      return '<label class="field" data-field="' + f.name + '"><span>' + f.label + '</span>' + input + (f.help ? '<div class="help">' + f.help + '</div>' : '') + '</label>';
    }).join('') + '<button type="submit" class="btn primary full">' + (saveLabel || 'Save') + '</button></form>' + (extra || ''));
  }

  /* ---------- accounts ---------- */
  function accountForm(a) {
    const isNew = !a, type = a ? a.type : 'bank';
    const bal = M.accountBalances(S);
    const fields = [
      { name: 'name', label: 'Name', value: a ? a.name : '', max: 40, placeholder: 'HDFC savings' },
      { name: 'type', label: 'Type', value: type, options: M.ACCOUNT_TYPES.map(t => [t, TYPE_NAME[t]]) },
      { name: 'last4', label: 'Last 4 digits', value: a ? a.last4 || '' : '', mode: 'numeric', max: 4, help: 'Used to match bank messages to this account. Leave blank for cash.' },
      { name: 'opening', label: isNew ? 'Balance today (₹)' : 'Starting balance (₹)', mode: 'decimal', value: a ? Math.abs(a.opening || 0) / 100 : '',
        help: 'Credit card: what you owe on it. Investment: the amount you have put in. PF: your balance.' }
    ];
    if (isNew) fields.push({ name: 'value', label: 'Current value (₹), for investments', mode: 'decimal', value: '', help: 'What it is worth today. Leave blank for banks, cards and cash.' });
    formSheet(isNew ? 'Add account' : 'Edit account', '', fields, async v => {
      const name = v.name.trim();
      if (!name) return 'Enter a name';
      if (!uniqueName(S.accounts, name, a && a.id)) return 'You already have an account with this name';
      if (v.last4 && !/^\d{4}$/.test(v.last4)) return 'Enter exactly 4 digits, or leave it blank';
      const open = v.opening.trim() === '' ? 0 : M.toPaise(v.opening);
      if (Number.isNaN(open)) return 'Enter the balance as a number';
      const rec = Object.assign({}, a || { id: newId(), createdAt: Date.now() }, { name: name.slice(0, 40), type: v.type, last4: v.last4 || '', opening: v.type === 'card' ? -open : open });
      await put('accounts', rec);
      if (isNew && (v.type === 'invest' || v.type === 'pf') && v.value && v.value.trim()) {
        const val = M.toPaise(v.value);
        if (Number.isNaN(val)) return 'Enter the current value as a number';
        await put('valuations', { id: newId(), accountId: rec.id, date: today(), value: val, at: Date.now() });
      }
    }, a ? '<button class="btn full danger" data-a="archive" data-s="accounts" data-id="' + esc(a.id) + '">' + (bal[a.id] === (a.opening || 0) && !liveTxns().some(t => t.accountId === a.id || t.toAccountId === a.id) ? 'Delete this account' : 'Hide this account') + '</button><p class="help center">An account with records is hidden, so its history stays.</p>' : '');
  }
  function accountSheet(id) {
    const a = find(S.accounts, id);
    if (!a) return;
    const bal = M.accountBalances(S), value = M.accountValue(S, id, bal), market = a.type === 'invest' || a.type === 'pf';
    let h = sheetHead(a.name) + '<section class="card hero"><h2>' + TYPE_NAME[a.type] + (a.last4 ? ' · ending ' + esc(a.last4) : '') + '</h2><div class="big ' + (value < 0 ? 'down' : '') + '">' + money(value) + '</div>';
    if (a.type === 'invest') h += '<div class="muted small">Invested ' + money(bal[id]) + ' · <span class="' + (value - bal[id] >= 0 ? 'up' : 'down') + '">' + money(value - bal[id], { plus: true }) + '</span></div>';
    if (a.type === 'card') h += '<div class="muted small">' + (value < 0 ? 'You owe this on the card' : 'Nothing owed') + '</div>';
    h += '</section>';
    if (market) {
      const hist = S.valuations.filter(v => v.accountId === id).sort((x, y) => y.date.localeCompare(x.date) || y.at - x.at).slice(0, 6);
      h += '<button class="btn primary full" data-a="value" data-id="' + esc(id) + '">Update ' + (a.type === 'pf' ? 'balance' : 'current value') + '</button>';
      if (hist.length) h += '<section class="card" style="margin-top:12px"><h2>Values you entered</h2>' + hist.map((v, i) => '<div class="row' + (i ? '' : ' first') + '"><span class="grow">' + shortDate(v.date) + ' ' + v.date.slice(0, 4) + '</span><span>' + money(v.value) + '</span></div>').join('') + '</section>';
    }
    h += '<button class="btn full" data-a="account-records" data-id="' + esc(id) + '">See its records</button><button class="btn full" data-a="edit-account" data-id="' + esc(id) + '">Edit account</button>';
    openSheet(h);
  }
  function valueForm(id) {
    const a = find(S.accounts, id);
    formSheet('Update ' + a.name, a.type === 'pf' ? 'Enter the balance from your PF passbook.' : 'Enter what this investment is worth today. Profit or loss is worked out for you.', [
      { name: 'value', label: a.type === 'pf' ? 'Balance (₹)' : 'Current value (₹)', mode: 'decimal', value: '' },
      { name: 'date', label: 'As of', type: 'date', value: today() }
    ], async v => {
      const val = M.toPaise(v.value);
      if (Number.isNaN(val)) return 'Enter the value as a number';
      if (!M.isRealDate(v.date) || v.date > today()) return 'Choose a date up to today';
      await put('valuations', { id: newId(), accountId: id, date: v.date, value: val, at: Date.now() });
    });
  }

  /* ---------- friends ---------- */
  function personHasHistory(id) { return liveTxns().some(t => t.personId === id || t.paidBy === id || (t.shares || []).some(s => s.personId === id)); }
  function personForm(p, done) {
    afterSheet = done || null;
    const o = p ? p.opening || 0 : 0;
    formSheet(p ? 'Edit friend' : 'Add friend', '', [
      { name: 'name', label: 'Name', value: p ? p.name : '', max: 40 },
      { name: 'dir', label: 'Before you start, for splits', value: o < 0 ? 'owe' : 'owed', options: [['owed', 'They owe me'], ['owe', 'I owe them']] },
      { name: 'opening', label: 'Amount (₹)', mode: 'decimal', value: o ? Math.abs(o) / 100 : '', help: 'Leave blank if you are settled.' }
    ], async v => {
      const name = v.name.trim();
      if (!name) return 'Enter a name';
      if (name.toLowerCase() === ME) return 'Choose a different name';
      if (!uniqueName(S.people, name, p && p.id)) return 'You already have a friend with this name';
      const amt = v.opening.trim() === '' ? 0 : M.toPaise(v.opening);
      if (Number.isNaN(amt)) return 'Enter the amount as a number';
      await put('people', Object.assign({}, p || { id: newId(), createdAt: Date.now() }, { name: name.slice(0, 40), opening: v.dir === 'owe' ? -amt : amt }));
    }, p ? '<button class="btn full danger" data-a="archive" data-s="people" data-id="' + esc(p.id) + '">' + (personHasHistory(p.id) ? 'Hide this friend' : 'Delete this friend') + '</button><p class="help center">A friend with past records is hidden, so their history stays.</p>' : '');
  }
  function personSheet(id) {
    const p = find(S.people, id);
    if (!p) return;
    const x = peopleTotals().find(r => r.p.id === id) || { split: 0, loan: 0, hold: 0 };
    const line = (label, v, pos, neg) => '<div class="row"><span class="grow">' + label + '</span><span class="' + (v > 0 ? 'up' : v < 0 ? 'down' : 'muted') + '">' + (v ? (v > 0 ? pos : neg) + ' ' + money(Math.abs(v)) : 'Settled') + '</span></div>';
    const act = (label, type, extra) => '<button class="chip" data-a="person-act" data-id="' + esc(id) + '" data-type="' + type + '" data-k="' + extra + '">' + label + '</button>';
    openSheet(sheetHead(p.name) + '<section class="card">' + line('Splits', x.split, 'Owes you', 'You owe').replace('class="row"', 'class="row first"') + line('Loans', x.loan, 'Owes you', 'You owe') +
      '<div class="row"><span class="grow">Money you hold for them</span><span class="' + (x.hold ? 'down' : 'muted') + '">' + (x.hold ? money(x.hold) : 'None') + '</span></div></section>' +
      '<h2 style="margin:4px 2px 8px">Splits</h2><div class="chips">' + act('They paid me', 'settle', 'received') + act('I paid them', 'settle', 'paid') + '</div>' +
      '<h2 style="margin:4px 2px 8px">Loans</h2><div class="chips">' + act('I lent', 'loan', 'lent') + act('Got it back', 'loan', 'gotback') + act('I borrowed', 'loan', 'borrowed') + act('I paid back', 'loan', 'paidback') + '</div>' +
      '<h2 style="margin:4px 2px 8px">Holding their money</h2><div class="chips">' + act('They gave me money to hold', 'loan', 'hold') + act('I returned it', 'loan', 'returned') + '</div>' +
      '<button class="btn full" data-a="edit-person" data-id="' + esc(id) + '">Edit or remove</button>');
  }

  /* ---------- categories ---------- */
  function categoriesSheet() {
    const cats = kind => active(S.categories).filter(c => c.kind === kind).sort((a, b) => a.name.localeCompare(b.name)).map(c => '<button class="chip" data-a="edit-cat" data-id="' + esc(c.id) + '">' + esc(c.name) + '</button>').join('');
    openSheet(sheetHead('Categories') + '<p class="muted small" style="margin-bottom:12px">Tap one to rename or hide it.</p><h2 style="margin-bottom:8px">Expenses</h2><div class="chips">' + cats('expense') + '</div><h2 style="margin-bottom:8px">Income</h2><div class="chips">' + cats('income') + '</div><button class="btn primary full" data-a="add-cat">Add a category</button>');
  }
  function categoryForm(c, kind, done) {
    afterSheet = done || categoriesSheet;
    formSheet(c ? 'Edit category' : 'Add category', '', [
      { name: 'name', label: 'Name', value: c ? c.name : '', max: 40 },
      { name: 'kind', label: 'Type', value: c ? c.kind : kind || 'expense', options: [['expense', 'Expense'], ['income', 'Income']] }
    ], async v => {
      const name = v.name.trim();
      if (!name) return 'Enter a name';
      if (!uniqueName(S.categories.filter(x => x.kind === v.kind), name, c && c.id)) return 'You already have this category';
      await put('categories', Object.assign({}, c || { id: newId() }, { name: name.slice(0, 40), kind: v.kind }));
    }, c ? '<button class="btn full danger" data-a="archive" data-s="categories" data-id="' + esc(c.id) + '">Hide this category</button><p class="help center">Its past records stay.</p>' : '');
  }

  /* ---------- the record form ---------- */
  function blankForm(type, preset) {
    const last = liveTxns().filter(t => t.accountId && !t.auto).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
    const acc = last && find(active(S.accounts), last.accountId) ? last.accountId : '';
    return Object.assign({ isNew: true, id: newId(), type: type || 'expense', amountText: '', date: today(), categoryId: '', accountId: acc, toAccountId: '', personId: '', direction: 'received', kind: 'lent',
      merchant: '', note: '', split: false, friendIds: [], paidBy: ME, custom: false, customText: {}, learn: false, newFriend: '', addingFriend: false, editFriends: false, orig: null }, preset || {});
  }
  function formFromTxn(t) {
    const friends = (t.shares || []).filter(s => s.personId !== ME), customText = {};
    friends.forEach(s => { customText[s.personId] = (s.paise / 100).toString(); });
    const n = (t.shares || []).length, eq = n ? M.splitEqual(t.amount, n) : [];
    const isEqual = n > 0 && (t.shares[0].personId === ME) && t.shares.every((s, i) => s.paise === eq[i]);
    return { isNew: false, id: t.id, type: t.type, amountText: (t.amount / 100).toString(), date: t.date, categoryId: t.categoryId || '', accountId: t.accountId || '', toAccountId: t.toAccountId || '',
      personId: t.personId || '', direction: t.direction || 'received', kind: t.kind || 'lent', merchant: t.merchant || '', note: t.note || '', split: n > 0, friendIds: friends.map(s => s.personId),
      paidBy: t.paidBy || ME, custom: n > 0 && !isEqual, customText, learn: !!(t.auto && t.merchant), newFriend: '', addingFriend: false, editFriends: false, orig: t };
  }
  function buildTxn() {
    const o = F.orig || {};
    const t = { id: F.id, type: F.type, amount: M.toPaise(F.amountText), date: F.date, note: F.note.trim().slice(0, 200), createdAt: o.createdAt || Date.now(), source: o.source || 'me' };
    if (o.auto) { t.auto = true; t.smsAt = o.smsAt; }
    if (F.type === 'expense') {
      t.categoryId = F.categoryId; t.merchant = F.merchant.trim().slice(0, 60); t.paidBy = F.split ? F.paidBy : ME;
      if (t.paidBy === ME) t.accountId = F.accountId;
      if (F.split && F.friendIds.length) {
        const ids = [ME].concat(F.friendIds);
        if (F.custom) {
          const fr = F.friendIds.map(id => ({ personId: id, paise: M.toPaise(F.customText[id] || '0') }));
          const used = fr.reduce((a, s) => a + (Number.isNaN(s.paise) ? 0 : s.paise), 0);
          t.shares = [{ personId: ME, paise: t.amount - used }].concat(fr);
        } else {
          const parts = M.splitEqual(t.amount, ids.length);
          t.shares = ids.map((id, i) => ({ personId: id, paise: parts[i] }));
        }
      }
    } else if (F.type === 'income') { t.accountId = F.accountId; t.categoryId = F.categoryId; t.merchant = F.merchant.trim().slice(0, 60); }
    else if (F.type === 'transfer') { t.accountId = F.accountId; t.toAccountId = F.toAccountId; if (o.merchant) t.merchant = o.merchant; }
    else if (F.type === 'settle') { t.personId = F.personId; t.accountId = F.accountId; t.direction = F.direction; }
    else if (F.type === 'loan') { t.personId = F.personId; t.accountId = F.accountId; t.kind = F.kind; }
    return t;
  }
  /* Equal shares as text for the boxes: me first, then each friend. Empty while there's no amount. */
  function equalShares() {
    const total = M.toPaise(F.amountText), n = F.friendIds.length + 1;
    if (Number.isNaN(total) || total <= 0) return Array(n).fill('');
    return M.splitEqual(total, n).map(p => (p / 100).toString());
  }
  function splitPreview() {
    if (!F || F.type !== 'expense' || !F.split || !F.friendIds.length) return { mine: '', text: '' };
    const t = buildTxn();
    if (Number.isNaN(t.amount) || t.amount <= 0 || !t.shares) return { mine: '–', text: '<span class="muted">Enter the amount to see the shares.</span>' };
    if (t.shares.some(s => Number.isNaN(s.paise))) return { mine: '–', text: '<span class="down">One of the amounts isn\'t a number.</span>' };
    const mine = t.shares[0].paise, others = t.amount - mine;
    if (mine < 0) return { mine: money(0), text: '<span class="down">Friends\' shares are ' + money(-mine) + ' more than the total.</span>' };
    if (F.paidBy !== ME) return { mine: money(mine), text: 'You owe ' + esc(nameOf(S.people, F.paidBy)) + ' ' + money(mine) };
    return { mine: money(mine), text: 'Friends owe you ' + money(others) + ' of ' + money(t.amount) };
  }
  /* Updates the share boxes while typing, without redrawing the form, so the keyboard stays open. */
  function refreshSplit(typed) {
    if (!F || !$('#split-preview')) return;
    if (!F.custom) { const eq = equalShares(); F.friendIds.forEach((id, k) => { const el = document.querySelector('[data-custom="' + CSS.escape(id) + '"]'); if (el && el !== typed) el.value = eq[k + 1]; }); }
    const p = splitPreview();
    $('#share-me').textContent = p.mine;
    $('#split-preview').innerHTML = p.text;
    $('#f-equal').hidden = !F.custom;
  }
  const chipset = (list, key, cur, empty) => list.length ? '<div class="chips">' + list.map(x => '<button type="button" class="chip' + (x.id === cur ? ' on' : '') + '" data-a="f-set" data-k="' + key + '" data-id="' + esc(x.id) + '">' + esc(x.name) + '</button>').join('') + '</div>' : '<p class="help" style="margin-bottom:12px">' + empty + '</p>';
  const selectOf = (key, list, cur, blank) => '<select data-v="' + key + '"><option value="">' + blank + '</option>' + list.map(x => '<option value="' + esc(x.id) + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select>';
  function renderForm() {
    const accs = active(S.accounts), pay = accs.filter(a => a.type !== 'invest' && a.type !== 'pf'), people = active(S.people);
    const types = [['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer'], ['loan', 'Loan'], ['settle', 'Settle split']];
    let b = sheetHead(F.isNew ? 'Add record' : 'Edit record');
    if (F.orig && F.orig.auto) b += '<p class="muted small" style="margin:-6px 2px 12px">' + (F.orig.check ? '<span class="badge warn">Check</span> Read from a bank message. Confirm the details and save.' : '<span class="badge">Auto</span> Read from a bank message. Change anything that\'s wrong.') + '</p>';
    b += '<div class="chips scroll">' + types.map(t => '<button type="button" class="chip' + (F.type === t[0] ? ' on' : '') + '" data-a="f-type" data-id="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
    b += '<label class="field"><span>Amount (₹)</span><input class="amount" type="text" inputmode="decimal" data-v="amountText" value="' + esc(F.amountText) + '" placeholder="0" autocomplete="off"></label>';
    if (F.type === 'expense' || F.type === 'income') {
      const cats = active(S.categories).filter(c => c.kind === F.type);
      const uses = {}; liveTxns().forEach(t => { if (t.categoryId) uses[t.categoryId] = (uses[t.categoryId] || 0) + 1; });
      cats.sort((x, y) => (uses[y.id] || 0) - (uses[x.id] || 0) || x.name.localeCompare(y.name));
      b += '<div class="field"><span>Category</span>' + chipset(cats, 'categoryId', F.categoryId, 'Add a category under More.') + '</div>';
      b += '<label class="field"><span>' + (F.type === 'expense' ? 'Shop or payee' : 'From') + '</span><input type="text" data-v="merchant" value="' + esc(F.merchant) + '" maxlength="60" placeholder="Optional"></label>';
      if (F.type === 'expense' && F.merchant.trim() && F.categoryId) b += '<div class="box"><button type="button" class="checkrow" data-a="f-learn"><span class="tick' + (F.learn ? ' on' : '') + '">' + (F.learn ? ic('check') : '') + '</span><span>Always use ' + esc(nameOf(S.categories, F.categoryId)) + ' for this shop</span></button></div>';
    }
    if (F.type === 'loan') {
      b += '<div class="field"><span>What happened</span><div class="chips">' + Object.keys(M.LOAN_KINDS).map(k => '<button type="button" class="chip' + (F.kind === k ? ' on' : '') + '" data-a="f-set" data-k="kind" data-id="' + k + '">' + ({ lent: 'I lent', gotback: 'Got it back', borrowed: 'I borrowed', paidback: 'I paid back', hold: 'Holding their money', returned: 'Returned held money' })[k] + '</button>').join('') + '</div></div>';
    }
    if (F.type === 'settle') b += '<div class="field"><span>Who paid</span><div class="chips"><button type="button" class="chip' + (F.direction === 'received' ? ' on' : '') + '" data-a="f-set" data-k="direction" data-id="received">They paid me</button><button type="button" class="chip' + (F.direction === 'paid' ? ' on' : '') + '" data-a="f-set" data-k="direction" data-id="paid">I paid them</button></div></div>';
    if (F.type === 'loan' || F.type === 'settle') b += '<label class="field"><span>Person</span>' + selectOf('personId', people, F.personId, 'Choose a person') + (people.length ? '' : '<div class="help">Add them under More, then Friends and loans.</div>') + '</label>';
    if (!(F.type === 'expense' && F.split && F.paidBy !== ME)) b += '<label class="field"><span>' + (F.type === 'transfer' ? 'From' : F.type === 'income' ? 'Into' : 'Account') + '</span>' + selectOf('accountId', F.type === 'transfer' ? accs : pay, F.accountId, 'Choose an account') + '</label>';
    if (F.type === 'transfer') b += '<label class="field"><span>To</span>' + selectOf('toAccountId', accs, F.toAccountId, 'Choose an account') + '<div class="help">Use this to pay a card bill, take out cash, or move money into an investment. It never counts as spending.</div></label>';
    if (F.type === 'expense') {
      b += '<div class="box"><button type="button" class="checkrow" data-a="f-split"><span class="grow">Split with friends</span><span class="switch' + (F.split ? ' on' : '') + '"></span></button>';
      if (F.split) {
        /* Friends as chips, like Google Pay: tap as many as were there. */
        const on = id => F.friendIds.indexOf(id) > -1;
        b += '<div class="field" style="margin:2px 0 0"><span>' + (F.editFriends ? 'Tap a name to rename or remove it' : 'With') + '</span><div class="chips">' +
          people.map(p => '<button type="button" class="chip' + (F.editFriends ? ' editing' : on(p.id) ? ' on' : '') + '" data-a="' + (F.editFriends ? 'f-edit-friend' : 'f-friend') + '" data-id="' + esc(p.id) + '">' + esc(p.name) + '</button>').join('') +
          (F.editFriends ? '' : '<button type="button" class="chip add" data-a="f-new-friend">+ New</button>') +
          (people.length ? '<button type="button" class="chip ghost" data-a="f-edit-names">' + (F.editFriends ? 'Done' : 'Edit names') + '</button>' : '') + '</div></div>';
        if (F.addingFriend && !F.editFriends) b += '<div class="checkrow" style="padding-top:0"><input type="text" id="new-friend" data-v="newFriend" value="' + esc(F.newFriend) + '" maxlength="40" placeholder="New friend\'s name"><button type="button" class="btn small" data-a="f-add-friend">Add</button></div>';
        if (F.friendIds.length) {
          b += '<div class="checkrow" style="padding-bottom:6px"><span class="muted grow">Who paid</span></div><div class="chips"><button type="button" class="chip' + (F.paidBy === ME ? ' on' : '') + '" data-a="f-paid" data-id="me">Me</button>' + F.friendIds.map(id => '<button type="button" class="chip' + (F.paidBy === id ? ' on' : '') + '" data-a="f-paid" data-id="' + esc(id) + '">' + esc(nameOf(S.people, id)) + '</button>').join('') + '</div>';
          /* Everyone's share. Equal until a friend's amount is typed over; whatever is left is mine. */
          const eq = equalShares();
          b += '<div class="shares"><div class="share-row"><span class="nm">You</span><span class="amt" id="share-me"></span></div>' +
            F.friendIds.map((id, k) => '<div class="share-row"><span class="nm">' + esc(nameOf(S.people, id)) + '</span><span class="rs">₹</span><input type="text" inputmode="decimal" data-custom="' + esc(id) + '" value="' + esc(F.custom ? (F.customText[id] || '') : eq[k + 1]) + '" placeholder="0" autocomplete="off"></div>').join('') + '</div>';
          b += '<div class="checkrow" style="padding:6px 0 10px"><p class="small grow" id="split-preview"></p><button type="button" class="chip ghost" id="f-equal" data-a="f-equal"' + (F.custom ? '' : ' hidden') + '>Split equally</button></div>';
        }
      }
      b += '</div>';
    }
    b += '<div class="two"><label class="field"><span>Date</span><input type="date" data-v="date" value="' + esc(F.date) + '" max="' + today() + '"></label><label class="field"><span>Note</span><input type="text" data-v="note" value="' + esc(F.note) + '" maxlength="200" placeholder="Optional"></label></div>';
    b += '<button type="button" class="btn primary full" data-a="f-save">Save</button>';
    if (!F.isNew) b += '<button type="button" class="btn full danger" data-a="f-delete">Delete this record</button>';
    const keep = F, pos = $('#sheet .sheet-body').scrollTop;
    openSheet(b); F = keep; $('#sheet .sheet-body').scrollTop = pos;
    refreshSplit();
  }
  async function saveForm() {
    const t = buildTxn();
    const errs = M.validateTxn(t);
    if (t.date > today()) errs.push('The date can\'t be in the future');
    if (errs.length) { toast(errs[0], true); return; }
    const ops = [{ store: 'txns', value: t }];
    const others = [];
    if (t.type === 'expense' && F.learn && t.merchant) {
      const key = M.merchantKey(t.merchant), rules = Object.assign({}, S.meta.merchantRules);
      rules[key] = t.categoryId;
      ops.push({ store: 'meta', value: { key: 'merchantRules', value: rules } });
      S.meta.merchantRules = rules;
      /* Earlier records from the same shop that are still waiting for a check follow the new choice. */
      liveTxns().forEach(x => { if (x.id !== t.id && x.check && x.type === 'expense' && M.merchantKey(x.merchant) === key) { const y = Object.assign({}, x, { categoryId: t.categoryId, check: !x.accountId }); ops.push({ store: 'txns', value: y }); others.push(y); } });
    }
    await MoneyStore.write(ops);
    const changed = [t].concat(others), ids = changed.map(x => x.id);
    S.txns = S.txns.filter(x => ids.indexOf(x.id) < 0).concat(changed);
    closeSheet(); render(); toast(others.length ? 'Saved, and ' + others.length + ' more from this shop updated' : 'Saved');
  }

  /* ---------- reading a bank message ---------- */
  async function ingest(sender, body, when) {
    const p = MoneySms.parse(sender, body, when);
    if (!p) return { action: 'ignored' };
    const r = MoneySms.classify(S, p, S.meta.merchantRules || {}, newId);
    if (r.action === 'add' || r.action === 'update') await put('txns', r.txn);
    return r;
  }
  function pasteSmsSheet() {
    formSheet('Read a bank message', 'Paste a bank, card or UPI message. Only the amount, date, shop and last four digits are kept. The message itself is not saved.', [
      { name: 'sender', label: 'Sender, if you know it', value: '', placeholder: 'VM-HDFCBK', max: 20 },
      { name: 'body', label: 'Message', area: true, value: '', placeholder: 'Rs 412 spent on HDFC Bank Card x1234 at SWIGGY on 24-11-26' }
    ], async v => {
      if (!v.body.trim()) return 'Paste a message first';
      const r = await ingest(v.sender, v.body, Date.now());
      if (r.action === 'ignored') return 'This doesn\'t look like a completed payment, so nothing was added';
      afterSheet = () => { if (r.action === 'skip') toast('Already recorded'); else { F = formFromTxn(find(S.txns, r.txn.id)); renderForm(); } };
    }, '', 'Read message');
  }

  /* On an iPhone no app can read messages. A shortcut saves each bank message to a file, and this reads the file. */
  function importSheet() {
    formSheet('Import bank messages', 'Choose the file your shortcut saves bank messages to (money-messages.txt). New payments are added with a category. Messages already imported are skipped, and the messages themselves are not kept in the app.', [
      { name: 'file', label: 'Messages file', type: 'file' }
    ], async (v, form) => {
      const file = form.querySelector('input[type=file]').files[0];
      if (!file) return 'Choose the messages file';
      if (file.size > 5 * 1024 * 1024) return 'That file is too large. Delete it in the Files app to start a new one.';
      const msgs = MoneySms.splitFile(await file.text(), Date.now());
      if (!msgs.length) return 'No messages were found in that file';
      const seen = new Set(S.meta.imported || []), unread = (S.meta.unread || []).slice();
      let added = 0, dup = 0, missed = 0;
      for (const m of msgs.sort((x, y) => x.when - y.when)) {
        if (seen.has(m.key)) { dup++; continue; }
        const r = await ingest(m.sender, m.body, m.when);
        seen.add(m.key);
        if (r.action === 'add') { added++; S.txns = S.txns.filter(x => x.id !== r.txn.id).concat(r.txn); }
        else if (r.action === 'update') { S.txns = S.txns.filter(x => x.id !== r.txn.id).concat(r.txn); dup++; }
        else if (r.action === 'skip') dup++;
        else if (!MoneySms.isOtp(m.body) && /(?:rs\.?|inr|₹)\s*[\d,]+/i.test(m.body)) {
          missed++;
          const d = new Date(m.when);
          unread.push({ sender: m.sender, date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), text: MoneySms.mask(m.body).slice(0, 500) });
        }
      }
      await setMeta('imported', Array.from(seen).slice(-5000));
      await setMeta('unread', unread.slice(-20));
      await setMeta('lastImport', today());
      const bits = [added + ' added'].concat(dup ? [dup + ' already there'] : [], missed ? [missed + ' couldn\'t be read'] : []);
      /* Shown a moment later so it isn't replaced by the form's own "Done". */
      afterSheet = () => setTimeout(() => toast(bits.join(', ')), 50);
    }, '<p class="help" style="margin-top:12px">If the file gets long, delete it in the Files app. The shortcut starts a new one with the next message.</p>', 'Import');
  }

  /* Bank messages the reading rules didn't understand. Every digit is hidden before one is kept. */
  function unreadSheet() {
    const list = S.meta.unread || [];
    openSheet(sheetHead('Messages the app couldn\'t read') + '<p class="muted small" style="margin-bottom:12px">These came from a bank sender but didn\'t match a reading rule. All numbers are hidden. Copy one and send it to Jarvis to get the rule fixed.</p>' +
      list.map(u => '<label class="field"><span>' + esc(u.sender) + ' · ' + esc(shortDate(u.date)) + '</span><textarea readonly>' + esc(u.text) + '</textarea></label>').join('') +
      '<button class="btn full danger" data-a="unread-clear">Clear this list</button>');
  }

  /* ---------- export, backup, restore ---------- */
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let readyFile = null;
  async function saveReadyFile() {
    if (!readyFile) return;
    try { await navigator.share({ files: [readyFile] }); readyFile = null; closeSheet(); toast('File saved'); }
    catch (e) { if (e.name !== 'AbortError') toast('The file wasn\'t saved', true); }
  }
  function download(blob, name) {
    if (window.MoneyNative) {
      /* On the phone, Android asks where to save the file, for example a Google Drive folder. */
      const r = new FileReader();
      r.onload = () => window.MoneyNative.saveFile(name, blob.type || 'application/octet-stream', String(r.result).split(',')[1]);
      r.readAsDataURL(blob);
      return;
    }
    if (IOS && navigator.canShare) {
      /* An iPhone only lets a file leave the app straight after a tap, so the file waits behind a button. */
      const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare({ files: [file] })) {
        readyFile = file;
        afterSheet = () => openSheet(sheetHead('Your file is ready') + '<p class="muted small" style="margin-bottom:14px">' + esc(name) + '. Tap below, then choose Save to Files.</p><button class="btn primary full" data-a="file-save">Save the file</button>');
        return;
      }
    }
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function exportSheet() {
    formSheet('Export to Excel', 'Makes one Excel file with four sheets: Records, Monthly summary, Categories and Net worth.', [
      { name: 'from', label: 'From', type: 'date', value: today().slice(0, 4) + '-01-01' }, { name: 'to', label: 'To', type: 'date', value: today() },
      { name: 'kind', label: 'File type', value: 'xlsx', options: [['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV, records only']] }
    ], async v => {
      if (!M.isRealDate(v.from) || !M.isRealDate(v.to) || v.from > v.to) return 'Choose a valid date range';
      const f = { from: v.from, to: v.to }, name = 'money-records-' + v.from + '-to-' + v.to;
      if (v.kind === 'csv') download(new Blob(['﻿' + M.toCSV(S, f)], { type: 'text/csv' }), name + '.csv');
      else download(MoneyXlsx.build(M.exportSheets(S, f)), name + '.xlsx');
    }, '', 'Export');
  }
  function backupSheet() {
    formSheet('Back up', 'Saves an encrypted file with everything in the app. Keep it in your Google Drive. Without the passphrase nobody can read it, and it can\'t be recovered if you forget it.', [
      { name: 'pass', label: 'Passphrase, at least 12 characters', type: 'password', value: '' }, { name: 'again', label: 'Type it again', type: 'password', value: '' }
    ], async v => {
      if (v.pass.length < 12) return 'Use at least 12 characters';
      if (v.pass !== v.again) return 'The two passphrases don\'t match';
      const data = { app: 'jarvis-money', version: 2, exportedAt: Date.now(), accounts: S.accounts, categories: S.categories, people: S.people, txns: S.txns, valuations: S.valuations,
        merchantRules: S.meta.merchantRules || {}, cards: S.meta.cards || null };
      download(new Blob([JSON.stringify(await MoneyCrypto.encryptJSON(data, v.pass))], { type: 'application/json' }), 'money-backup-' + today() + '.json');
      await setMeta('lastBackup', today());
    }, '', 'Create backup');
  }
  const validBackup = d => d && d.app === 'jarvis-money' && ['accounts', 'categories', 'people', 'txns'].every(k => Array.isArray(d[k]) && d[k].every(x => x && typeof x.id === 'string'));
  function restoreSheet() {
    formSheet('Restore from a backup', 'This replaces everything in the app with what is in the backup file.', [
      { name: 'file', label: 'Backup file', type: 'file' }, { name: 'pass', label: 'Passphrase', type: 'password', value: '' }
    ], async (v, form) => {
      const file = form.querySelector('input[type=file]').files[0];
      if (!file) return 'Choose the backup file';
      if (file.size > 30 * 1024 * 1024) return 'That file is too large to be a backup';
      let data;
      try { data = await MoneyCrypto.decryptJSON(JSON.parse(await file.text()), v.pass); } catch (e) { return e.message || 'Could not read that file'; }
      if (!validBackup(data)) return 'This file isn\'t a Money backup';
      const ops = [];
      ['accounts', 'categories', 'people', 'txns', 'valuations', 'pending'].forEach(s => { ops.push({ store: s, clear: true }); (data[s] || []).forEach(value => ops.push({ store: s, value })); });
      ops.push({ store: 'meta', value: { key: 'merchantRules', value: data.merchantRules || {} } });
      if (data.cards) ops.push({ store: 'meta', value: { key: 'cards', value: data.cards } });
      await MoneyStore.write(ops);
      await loadState();
    }, '', 'Restore');
  }
  function eraseSheet() {
    formSheet('Erase everything', 'This removes every account, record, friend and setting from this device. It can\'t be undone. Make a backup first if you might want it back.', [
      { name: 'word', label: 'Type ERASE to confirm', value: '' }
    ], async v => {
      if (v.word.trim() !== 'ERASE') return 'Type ERASE in capitals to confirm';
      await MoneyStore.write(MoneyStore.STORES.map(s => ({ store: s, clear: true })));
      await loadState(); route = 'home';
    }, '', 'Erase everything');
  }

  /* ---------- Jarvis inbox ---------- */
  function inboxSheet() {
    const c = S.meta.inbox || {};
    formSheet('Jarvis inbox', 'Records you type to Jarvis arrive here, encrypted, through a private GitHub repository.', [
      { name: 'owner', label: 'GitHub username', value: c.owner || '' }, { name: 'repo', label: 'Repository', value: c.repo || 'money-inbox' },
      { name: 'token', label: 'Access key for that repository only', type: 'password', value: c.token || '' }, { name: 'passphrase', label: 'Inbox passphrase', type: 'password', value: c.passphrase || '' }
    ], async v => {
      if (!/^[A-Za-z0-9-]{1,39}$/.test(v.owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(v.repo)) return 'Check the username and repository name';
      if (!v.token || v.passphrase.length < 12) return 'Enter the access key and the passphrase';
      await setMeta('inbox', { owner: v.owner, repo: v.repo, token: v.token.trim(), passphrase: v.passphrase });
      afterSheet = () => syncNow(true);
    }, c.owner ? '<button class="btn full danger" data-a="inbox-off">Disconnect</button>' : '');
  }
  async function syncNow(loud) {
    const cfg = S.meta.inbox;
    if (!cfg || syncing || !navigator.onLine) return;
    syncing = true;
    try {
      let added = 0;
      await MoneyInbox.collect(cfg, async entries => {
        for (const e of entries) {
          const r = M.resolveEntry(S, e);
          if (!r.txn || !/^[A-Za-z0-9_-]{8,64}$/.test(r.txn.id) || find(S.txns, r.txn.id)) continue;
          if (!Number.isSafeInteger(r.txn.amount) || r.txn.amount <= 0 || !M.isRealDate(r.txn.date) || M.TYPES.indexOf(r.txn.type) < 0) continue;
          r.txn.createdAt = Date.now();
          if (r.problems.length) { r.txn.check = true; r.txn.note = (r.txn.note + ' [' + r.problems.join('; ') + ']').trim().slice(0, 200); }
          await put('txns', r.txn); added++;
        }
      });
      if (added) { render(); toast(added + (added === 1 ? ' record' : ' records') + ' from Jarvis'); } else if (loud) toast('Inbox checked. Nothing new.');
    } catch (e) { if (loud) toast(e.message || 'Could not reach the inbox', true); }
    finally { syncing = false; }
  }

  /* ---------- analytics layout ---------- */
  function customiseSheet() {
    const order = cardOrder();
    openSheet(sheetHead('Customise analytics') + '<p class="muted small" style="margin-bottom:8px">Switch cards on or off, and move them up or down.</p><section class="card">' + order.map((c, i) =>
      '<div class="row' + (i ? '' : ' first') + '"><button class="checkrow grow" style="padding:0" data-a="card-toggle" data-id="' + c.id + '"><span class="tick' + (c.on ? ' on' : '') + '">' + (c.on ? ic('check') : '') + '</span><span class="grow">' + CARDS.find(x => x[0] === c.id)[1] + '</span></button>' +
      '<button class="iconbtn" data-a="card-move" data-id="' + c.id + '" data-d="-1" aria-label="Move up">' + ic('up') + '</button><button class="iconbtn" data-a="card-move" data-id="' + c.id + '" data-d="1" aria-label="Move down">' + ic('down') + '</button></div>').join('') + '</section><button class="btn primary full" data-a="close">Done</button>');
  }

  /* ---------- made-up sample data ---------- */
  async function loadSample() {
    const ops = [], id = newId, now = Date.now(), month = today().slice(0, 7);
    const acc = (name, type, opening, last4) => { const a = { id: id(), name, type, opening, last4: last4 || '', createdAt: now }; ops.push({ store: 'accounts', value: a }); return a.id; };
    const bank = acc('Demo savings', 'bank', 14500000, '1111'), bank2 = acc('Demo second bank', 'bank', 6200000, '2222'), card = acc('Demo food card', 'card', -1240000, '3333'), card2 = acc('Demo travel card', 'card', -480000, '4444');
    const cash = acc('Cash', 'cash', 900000), mf = acc('Demo mutual funds', 'invest', 30000000), st = acc('Demo stocks', 'invest', 9000000), pf = acc('PF', 'pf', 42000000);
    const val = (a, date, value) => ops.push({ store: 'valuations', value: { id: id(), accountId: a, date, value, at: now } });
    for (let i = 5; i >= 0; i--) { const d = M.shiftMonth(month, -i) + '-01'; val(mf, d, 30000000 + (6 - i) * 900000); val(st, d, 9000000 - (i % 2 ? 300000 : -450000)); val(pf, d, 42000000 + (6 - i) * 560000); }
    const asha = id(), ben = id();
    ops.push({ store: 'people', value: { id: asha, name: 'Asha', opening: 0 } }, { store: 'people', value: { id: ben, name: 'Ben', opening: 0 } });
    const cat = (name, kind) => (S.categories.find(c => c.kind === (kind || 'expense') && c.name === name) || {}).id;
    let n = 0;
    const tx = o => ops.push({ store: 'txns', value: Object.assign({ id: id(), createdAt: now + n++, source: 'me', note: '' }, o) });
    const spend = [['Swiggy', 'Swiggy', 41200, card], ['Fuel', 'HP Petrol Pump', 50000, bank2], ['Instamart', 'Blinkit', 28600, card], ['Supermarkets', 'DMart', 184000, bank], ['Restaurants', 'Meghana Foods', 96000, card2],
      ['Bike Expenses', 'Bike service', 140000, cash], ['Mobile', 'Airtel', 59900, bank], ['Swiggy', 'Zomato', 36500, card], ['Health', 'Apollo Pharmacy', 42000, bank2], ['Entertainment', 'Netflix', 64900, card2], ['Bakery', 'Iyengar Bakery', 12000, cash], ['Clothes', 'Westside', 219900, card2]];
    for (let m = 3; m >= 0; m--) {
      const mm = M.shiftMonth(month, -m), last = m === 0 ? Number(today().slice(8)) : 28;
      tx({ type: 'income', date: mm + '-01', amount: 9500000, categoryId: cat('Salary', 'income'), accountId: bank, merchant: 'Demo employer' });
      tx({ type: 'expense', date: mm + '-0' + Math.min(3, last), amount: 1400000, categoryId: cat('Rent'), accountId: bank, paidBy: ME, merchant: 'Landlord' });
      if (last >= 5) tx({ type: 'transfer', date: mm + '-05', amount: 500000, accountId: bank, toAccountId: mf });
      if (last >= 7) tx({ type: 'transfer', date: mm + '-07', amount: 240000 + m * 10000, accountId: bank, toAccountId: card });
      spend.forEach((s, i) => { const day = 2 + ((i * 2 + m) % 26); if (day > last) return; tx({ type: 'expense', date: mm + '-' + pad(day), amount: Math.round(s[2] * (1 + ((i + m) % 4) * .12)), categoryId: cat(s[0]), accountId: s[3], paidBy: ME, merchant: s[1], auto: s[3] !== cash, check: m === 0 && i === 2 }); });
      [9, 16, 23].forEach(day => { if (day <= last) tx({ type: 'expense', date: mm + '-' + pad(day), amount: 38000 + m * 4000 + day * 500, categoryId: cat('Swiggy'), accountId: card, paidBy: ME, merchant: 'Swiggy', auto: true }); });
    }
    const d = Math.max(1, Number(today().slice(8)) - 1);
    tx({ type: 'expense', date: month + '-' + pad(d), amount: 370000, categoryId: cat('Dineout'), accountId: card2, paidBy: ME, merchant: 'Demo Brewpub', auto: true,
      shares: [{ personId: ME, paise: 123334 }, { personId: asha, paise: 123333 }, { personId: ben, paise: 123333 }] });
    tx({ type: 'loan', kind: 'lent', date: month + '-01', amount: 500000, personId: ben, accountId: bank });
    tx({ type: 'loan', kind: 'hold', date: month + '-01', amount: 200000, personId: asha, accountId: bank });
    await MoneyStore.write(ops);
    await loadState();
  }

  /* ---------- actions ---------- */
  const actions = {
    close: () => closeSheet(),
    add: () => { F = blankForm('expense'); renderForm(); },
    'edit-txn': b => { const t = find(S.txns, b.dataset.id); if (t) { F = formFromTxn(t); renderForm(); } },
    'go-people': () => go('people'), 'go-accounts': () => go('networth'),
    'go-check': () => { recFilter = 'check'; recQuery = ''; go('records'); },
    'rec-filter': b => { recFilter = b.dataset.id; render(); },
    'rec-month': b => { recMonth = M.shiftMonth(recMonth, Number(b.dataset.d)); render(); },
    'an-kind': b => { an.kind = b.dataset.id; if (an.kind === 'custom' && !an.from) { const r = M.period('month', an.date); an.from = r.from; an.to = r.to > today() ? today() : r.to; } render(); },
    'an-move': b => {
      const d = Number(b.dataset.d);
      an.date = an.kind === 'week' ? M.addDays(an.date, 7 * d) : an.kind === 'year' ? (Number(an.date.slice(0, 4)) + d) + an.date.slice(4) : M.shiftMonth(an.date.slice(0, 7), d) + '-15';
      render();
    },
    'an-cat': b => { recQuery = nameOf(S.categories, b.dataset.id); recFilter = 'expense'; go('records'); },
    customise: () => customiseSheet(),
    'card-toggle': async b => { const o = cardOrder(); const c = o.find(x => x.id === b.dataset.id); c.on = !c.on; await setMeta('cards', o); customiseSheet(); render(); },
    'card-move': async b => {
      const o = cardOrder(), i = o.findIndex(x => x.id === b.dataset.id), j = i + Number(b.dataset.d);
      if (j < 0 || j >= o.length) return;
      const x = o[i]; o[i] = o[j]; o[j] = x; await setMeta('cards', o); customiseSheet(); render();
    },
    'add-account': () => accountForm(), account: b => accountSheet(b.dataset.id), 'edit-account': b => accountForm(find(S.accounts, b.dataset.id)),
    value: b => valueForm(b.dataset.id),
    'account-records': b => { recQuery = nameOf(S.accounts, b.dataset.id); recFilter = 'all'; closeSheet(); go('records'); },
    'add-person': () => personForm(), person: b => personSheet(b.dataset.id), 'edit-person': b => personForm(find(S.people, b.dataset.id)),
    'person-act': b => {
      const preset = { personId: b.dataset.id };
      if (b.dataset.type === 'settle') preset.direction = b.dataset.k; else preset.kind = b.dataset.k;
      F = blankForm(b.dataset.type, preset); renderForm();
    },
    categories: () => categoriesSheet(), 'add-cat': () => categoryForm(), 'edit-cat': b => categoryForm(find(S.categories, b.dataset.id)),
    archive: async b => {
      const store = b.dataset.s, x = find(S[store], b.dataset.id);
      if (!x) return;
      const used = store === 'people' ? personHasHistory(x.id) : store === 'accounts' ? liveTxns().some(t => t.accountId === x.id || t.toAccountId === x.id) : true;
      if (used) await put(store, Object.assign({}, x, { archived: true }));
      else { await MoneyStore.write([{ store, del: x.id }]); S[store] = S[store].filter(y => y.id !== x.id); }
      if (F && store === 'people') F.friendIds = F.friendIds.filter(id => id !== x.id);
      closeSheet(); render(); toast(used ? 'Hidden' : 'Deleted');
    },
    'sms-allow': () => { if (window.MoneyNative.smsStatus() === 'on') toast('Already on'); else window.MoneyNative.requestSms(); },
    unread: () => unreadSheet(),
    'unread-clear': async () => { await setMeta('unread', []); closeSheet(); render(); toast('Cleared'); },
    'import-sms': () => importSheet(), 'file-save': () => saveReadyFile(),
    'paste-sms': () => pasteSmsSheet(), export: () => exportSheet(), backup: () => backupSheet(), restore: () => restoreSheet(), erase: () => eraseSheet(), inbox: () => inboxSheet(),
    'inbox-off': async () => { await MoneyStore.write([{ store: 'meta', del: 'inbox' }]); delete S.meta.inbox; closeSheet(); render(); toast('Disconnected'); },
    sample: async () => { await loadSample(); go('home'); toast('Sample data loaded. Erase it under More when you\'re done.'); },
    'f-type': b => { F.type = b.dataset.id; F.categoryId = ''; renderForm(); },
    'f-set': b => { F[b.dataset.k] = b.dataset.id; renderForm(); },
    'f-learn': () => { F.learn = !F.learn; renderForm(); },
    'f-split': () => { F.split = !F.split; if (!F.split) { F.paidBy = ME; } renderForm(); },
    'f-friend': b => {
      const i = F.friendIds.indexOf(b.dataset.id);
      if (i > -1) { F.friendIds.splice(i, 1); if (F.paidBy === b.dataset.id) F.paidBy = ME; } else F.friendIds.push(b.dataset.id);
      F.custom = false; F.customText = {};
      renderForm();
    },
    'f-add-friend': async () => {
      const name = F.newFriend.trim();
      if (!name) { toast('Type the friend\'s name first', true); return; }
      if (name.toLowerCase() === ME || !uniqueName(S.people, name)) { toast('You already have a friend with this name', true); return; }
      const p = { id: newId(), name: name.slice(0, 40), opening: 0, createdAt: Date.now() };
      await put('people', p); F.friendIds.push(p.id); F.newFriend = ''; F.addingFriend = false; F.custom = false; F.customText = {}; renderForm();
    },
    'f-new-friend': () => { F.addingFriend = true; renderForm(); const el = $('#new-friend'); if (el) el.focus(); },
    'f-edit-names': () => { F.editFriends = !F.editFriends; F.addingFriend = false; renderForm(); },
    'f-equal': () => { F.custom = false; F.customText = {}; renderForm(); },
    'f-edit-friend': b => { const keep = F; personForm(find(S.people, b.dataset.id), () => { F = keep; const before = F.friendIds.length; F.friendIds = F.friendIds.filter(id => find(active(S.people), id)); if (F.friendIds.length !== before) { F.custom = false; F.customText = {}; } if (F.paidBy !== ME && F.friendIds.indexOf(F.paidBy) < 0) F.paidBy = ME; renderForm(); }); },
    'f-paid': b => { F.paidBy = b.dataset.id === 'me' ? ME : b.dataset.id; renderForm(); },
    'f-save': () => saveForm(),
    'f-delete': async () => { const t = find(S.txns, F.id); if (!t) return; await put('txns', Object.assign({}, t, { deleted: true, check: false })); closeSheet(); render(); toast('Deleted'); }
  };

  document.addEventListener('click', e => {
    const r = e.target.closest('[data-route]');
    if (r) { if (r.dataset.route === 'records') { recQuery = ''; recFilter = 'all'; } if ($('#sheet').classList.contains('open')) closeSheet(); go(r.dataset.route); return; }
    if (e.target.id === 'sheet') { afterSheet = null; closeSheet(); return; }
    const b = e.target.closest('[data-a]');
    if (b && actions[b.dataset.a]) {
      Promise.resolve(actions[b.dataset.a](b)).catch(err => toast(err.message || 'Something went wrong', true));
    }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.v && F) {
      F[t.dataset.v] = t.value;
      if (t.dataset.v === 'merchant' && !(F.orig && F.orig.auto)) F.learn = false;
    }
    if (t.dataset.custom && F) {
      if (!F.custom) {
        /* The first change to a friend's share keeps everyone else's current equal share as typed amounts. */
        F.custom = true; F.customText = {};
        F.friendIds.forEach(id => { const el = document.querySelector('[data-custom="' + CSS.escape(id) + '"]'); F.customText[id] = el ? el.value : ''; });
      }
      F.customText[t.dataset.custom] = t.value;
    }
    if (F && (t.dataset.v === 'amountText' || t.dataset.custom)) refreshSplit(t);
    if (t.id === 'rec-q') {
      recQuery = t.value; const pos = t.selectionStart;
      render();
      const el = $('#rec-q'); el.focus(); try { el.setSelectionRange(pos, pos); } catch (x) { /* some keyboards don't allow this */ }
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.an) { an[t.dataset.an] = t.value; render(); }
    if (t.dataset.v === 'merchant' && F) renderForm();
  });
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'gen-form') return;
    e.preventDefault();
    const fn = formSave, values = {};
    new FormData(e.target).forEach((v, k) => { if (typeof v === 'string') values[k] = v; });
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const err = await fn(values, e.target);
      if (err) { toast(err, true); return; }
      closeSheet(); render(); if (!$('#sheet').classList.contains('open')) toast('Done');
    } catch (ex) { toast(ex.message || 'Something went wrong', true); }
    finally { btn.disabled = false; }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(false); });
  window.addEventListener('online', () => syncNow(false));

  async function loadState() {
    S = await MoneyStore.loadAll();
    if (!S.categories.length) {
      const ops = [];
      Object.keys(DEFAULT_CATEGORIES).forEach(kind => DEFAULT_CATEGORIES[kind].forEach(name => ops.push({ store: 'categories', value: { id: newId(), name, kind } })));
      await MoneyStore.write(ops);
      S.categories = ops.map(o => o.value);
    }
  }

  /* The Android shell hands bank messages to this as they arrive. */
  window.MoneyApp = {
    ingest: async (sender, body, when, fromPhone) => {
      const r = await ingest(sender, body, when);
      if (r.action === 'ignored' && fromPhone && !MoneySms.isOtp(body)) {
        const d = new Date(when || Date.now());
        const list = (S.meta.unread || []).concat({ sender: String(sender || '').slice(0, 20), date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), text: MoneySms.mask(body).slice(0, 500) }).slice(-20);
        await setMeta('unread', list);
      }
      if (r.action !== 'skip' && !$('#sheet').classList.contains('open')) render();
      return r.action;
    },
    saved: ok => toast(ok ? 'File saved' : 'The file wasn\'t saved', !ok),
    smsChanged: () => { render(); toast(window.MoneyNative.smsStatus() === 'on' ? 'Bank messages will now be read automatically' : 'Permission wasn\'t given', window.MoneyNative.smsStatus() !== 'on'); },
    /* The phone's back button: close a sheet, then go Home, then leave the app. */
    back: () => {
      if ($('#sheet').classList.contains('open')) { afterSheet = null; closeSheet(); return true; }
      if (route !== 'home') { go('home'); return true; }
      return false;
    }
  };

  (async function start() {
    $('.fab').innerHTML = ic('plus');
    try {
      await loadState();
      render();
      syncNow(false);
      if (window.MoneyNative) window.MoneyNative.ready();
    } catch (e) {
      $('#view').innerHTML = '<p class="center pad">The app couldn\'t open its storage: ' + esc(e.message) + '</p>';
    }
    if ('serviceWorker' in navigator && !window.MoneyNative) navigator.serviceWorker.register('sw.js').catch(() => {});
    /* Asks the browser not to clear the app's data when the device runs low on space. */
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  })();
})();
