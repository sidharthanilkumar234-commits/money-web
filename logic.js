/* Money rules. No screen or storage code here, so all of it can be tested.
   All amounts are whole paise, which avoids decimal rounding errors. */
(function (root) {
  'use strict';
  const ME = 'me';
  const TYPES = ['expense', 'income', 'transfer', 'loan', 'settle'];
  const ACCOUNT_TYPES = ['bank', 'card', 'cash', 'wallet', 'invest', 'pf'];
  /* How each loan action changes my account (acct) and what the person owes me (owed) or I hold for them (hold). */
  const LOAN_KINDS = {
    lent: { label: 'Lent', acct: -1, owed: 1, hold: 0 },
    gotback: { label: 'Got back', acct: 1, owed: -1, hold: 0 },
    borrowed: { label: 'Borrowed', acct: 1, owed: -1, hold: 0 },
    paidback: { label: 'Paid back', acct: -1, owed: 1, hold: 0 },
    hold: { label: 'Holding for', acct: 1, owed: 0, hold: 1 },
    returned: { label: 'Returned held money', acct: -1, owed: 0, hold: -1 }
  };

  function toPaise(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) : NaN;
    const s = String(value === undefined || value === null ? '' : value).replace(/[₹,\s]/g, '');
    const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
    if (!m) return NaN;
    const paise = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0') || 0);
    return Number.isSafeInteger(paise) ? paise : NaN;
  }

  function formatINR(paise, opts) {
    const o = opts || {};
    const abs = Math.abs(paise);
    const text = new Intl.NumberFormat('en-IN', {
      style: 'currency', currency: 'INR',
      minimumFractionDigits: abs % 100 ? 2 : 0, maximumFractionDigits: 2
    }).format(abs / 100);
    if (paise < 0) return '-' + text;
    return o.plus && paise > 0 ? '+' + text : text;
  }

  /* Divides exactly, with any leftover paise going to the first people listed. */
  function splitEqual(total, n) {
    const base = Math.floor(total / n);
    const extra = total - base * n;
    return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
  }

  function isRealDate(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) return false;
    const [y, m, day] = d.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, day));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === day;
  }

  function validateTxn(t) {
    const e = [];
    if (TYPES.indexOf(t.type) < 0) e.push('Unknown record type');
    if (!Number.isSafeInteger(t.amount) || t.amount <= 0) e.push('Enter an amount above zero');
    if (!isRealDate(t.date)) e.push('Choose a valid date');
    if (t.type === 'expense') {
      if (!t.categoryId) e.push('Choose a category');
      const paidBy = t.paidBy || ME;
      if (paidBy === ME && !t.accountId) e.push('Choose an account');
      if (t.shares && t.shares.length) {
        const ids = t.shares.map(s => s.personId);
        if (new Set(ids).size !== ids.length) e.push('Someone appears twice in the split');
        if (t.shares.some(s => !Number.isSafeInteger(s.paise) || s.paise < 0)) e.push('Split amounts cannot be negative');
        if (t.shares.reduce((a, s) => a + s.paise, 0) !== t.amount) e.push('Split amounts must add up to the total');
        if (paidBy !== ME && ids.indexOf(paidBy) < 0) e.push('The person who paid must be in the split');
      } else if (paidBy !== ME) {
        e.push('Add a split when someone else paid');
      }
    } else if (t.type === 'income') {
      if (!t.accountId) e.push('Choose an account');
      if (!t.categoryId) e.push('Choose a category');
    } else if (t.type === 'transfer') {
      if (!t.accountId || !t.toAccountId) e.push('Choose both accounts');
      else if (t.accountId === t.toAccountId) e.push('Choose two different accounts');
    } else if (t.type === 'settle') {
      if (!t.personId) e.push('Choose a friend');
      if (!t.accountId) e.push('Choose an account');
      if (t.direction !== 'received' && t.direction !== 'paid') e.push('Choose received or paid');
    } else if (t.type === 'loan') {
      if (!LOAN_KINDS[t.kind]) e.push('Choose what kind of loan record this is');
      if (!t.personId) e.push('Choose a person');
      if (!t.accountId) e.push('Choose an account');
    }
    return e;
  }

  const live = s => (s.txns || []).filter(t => !t.deleted);

  function myShare(t) {
    if (t.type !== 'expense') return 0;
    if (!t.shares || !t.shares.length) return t.amount;
    const mine = t.shares.find(s => s.personId === ME);
    return mine ? mine.paise : 0;
  }

  /* What others owe me on this record from splits: person id -> paise. Negative means I owe them. */
  function personEffects(t) {
    const out = {};
    const add = (id, v) => { out[id] = (out[id] || 0) + v; };
    if (t.type === 'settle') add(t.personId, t.direction === 'received' ? -t.amount : t.amount);
    if (t.type === 'expense' && t.shares && t.shares.length) {
      const paidBy = t.paidBy || ME;
      if (paidBy === ME) t.shares.forEach(s => { if (s.personId !== ME) add(s.personId, s.paise); });
      else add(paidBy, -myShare(t));
    }
    return out;
  }

  /* For an investment this is the amount put in. Its current value comes from accountValue. */
  function accountBalances(state) {
    const b = {};
    (state.accounts || []).forEach(a => { b[a.id] = a.opening || 0; });
    const add = (id, v) => { if (id in b) b[id] += v; };
    live(state).forEach(t => {
      if (t.type === 'expense') { if ((t.paidBy || ME) === ME) add(t.accountId, -t.amount); }
      else if (t.type === 'income') add(t.accountId, t.amount);
      else if (t.type === 'transfer') { add(t.accountId, -t.amount); add(t.toAccountId, t.amount); }
      else if (t.type === 'settle') add(t.accountId, t.direction === 'received' ? t.amount : -t.amount);
      else if (t.type === 'loan' && LOAN_KINDS[t.kind]) add(t.accountId, LOAN_KINDS[t.kind].acct * t.amount);
    });
    return b;
  }

  /* Splits only. Positive: they owe me. Negative: I owe them. */
  function personBalances(state) {
    const b = {};
    (state.people || []).forEach(p => { b[p.id] = p.opening || 0; });
    live(state).forEach(t => {
      const fx = personEffects(t);
      Object.keys(fx).forEach(id => { if (id in b) b[id] += fx[id]; });
    });
    return b;
  }

  /* Loans and held money per person. owed positive: they owe me. hold positive: I hold their money. */
  function loanBalances(state) {
    const b = {};
    (state.people || []).forEach(p => { b[p.id] = { owed: 0, hold: 0 }; });
    live(state).forEach(t => {
      const k = t.type === 'loan' && LOAN_KINDS[t.kind];
      if (!k || !b[t.personId]) return;
      b[t.personId].owed += k.owed * t.amount;
      b[t.personId].hold += k.hold * t.amount;
    });
    return b;
  }

  const latestValuation = (state, id) => (state.valuations || []).filter(v => v.accountId === id)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0))[0];

  /* Current worth of an account. Investments and PF use the last value typed in,
     plus any money moved in or out since then. */
  function accountValue(state, id, balances) {
    const a = (state.accounts || []).find(x => x.id === id);
    if (!a) return 0;
    const bal = (balances || accountBalances(state))[id] || 0;
    if (a.type !== 'invest' && a.type !== 'pf') return bal;
    const v = latestValuation(state, id);
    if (!v) return bal;
    let since = 0;
    live(state).forEach(t => {
      if (t.type !== 'transfer') return;
      const after = t.date > v.date || (t.date === v.date && (t.createdAt || 0) > (v.at || 0));
      if (!after) return;
      if (t.toAccountId === id) since += t.amount;
      if (t.accountId === id) since -= t.amount;
    });
    return v.value + since;
  }

  function investSummary(state) {
    const bal = accountBalances(state);
    return (state.accounts || []).filter(a => !a.archived && (a.type === 'invest' || a.type === 'pf')).map(a => {
      const value = accountValue(state, a.id, bal), v = latestValuation(state, a.id);
      return { id: a.id, name: a.name, type: a.type, invested: bal[a.id], value, pl: a.type === 'invest' ? value - bal[a.id] : 0, updated: v ? v.date : '' };
    });
  }

  function netWorth(state) {
    const bal = accountBalances(state), pb = personBalances(state), lb = loanBalances(state);
    const res = { total: 0, assets: 0, liabilities: 0, cash: 0, invest: 0, pf: 0, cards: 0, owedToMe: 0, iOwe: 0, holding: 0, accounts: [] };
    const put = v => { if (v >= 0) res.assets += v; else res.liabilities += -v; };
    (state.accounts || []).filter(a => !a.archived).forEach(a => {
      const value = accountValue(state, a.id, bal);
      res.accounts.push({ id: a.id, name: a.name, type: a.type, value, invested: bal[a.id] });
      put(value);
      if (a.type === 'card') res.cards += value;
      else if (a.type === 'invest') res.invest += value;
      else if (a.type === 'pf') res.pf += value;
      else res.cash += value;
    });
    (state.people || []).forEach(p => {
      const v = (pb[p.id] || 0) + (lb[p.id] ? lb[p.id].owed : 0);
      if (v > 0) res.owedToMe += v; else res.iOwe += -v;
      put(v);
      const h = lb[p.id] ? lb[p.id].hold : 0;
      res.holding += h;
      put(-h);
    });
    res.total = res.assets - res.liabilities;
    return res;
  }

  function shiftMonth(month, delta) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }

  const monthEnd = month => {
    const [y, m] = month.split('-').map(Number);
    return month + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0');
  };

  /* The books as they stood at the end of a day. */
  function asOf(state, date) {
    return Object.assign({}, state, {
      txns: live(state).filter(t => t.date <= date),
      valuations: (state.valuations || []).filter(v => v.date <= date)
    });
  }

  function netWorthTrend(state, endMonth, n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const month = shiftMonth(endMonth, -i);
      out.push({ month, total: netWorth(asOf(state, monthEnd(month))).total });
    }
    return out;
  }

  const merchantKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  /* Totals for any date range and filter. Spending counts only my share of a split. */
  function analyze(state, f) {
    const o = f || {};
    const names = {}, acc = {};
    (state.categories || []).forEach(c => { names[c.id] = c.name; });
    (state.accounts || []).forEach(a => { acc[a.id] = a; });
    const res = { spent: 0, income: 0, invested: 0, paidForOthers: 0, lent: 0, count: 0, byCategory: [], byMerchant: [], byAccount: [], byIncome: [], byDay: {}, biggest: null };
    const cats = {}, mer = {}, accs = {}, inc = {};
    const has = (list, id) => !list || !list.length || list.indexOf(id) > -1;
    live(state).forEach(t => {
      if ((o.from && t.date < o.from) || (o.to && t.date > o.to)) return;
      if (!has(o.accountIds, t.accountId) && !has(o.accountIds, t.toAccountId)) return;
      if (t.type === 'expense') {
        if (!has(o.categoryIds, t.categoryId)) return;
        const mine = myShare(t);
        res.count++;
        res.spent += mine;
        if ((t.paidBy || ME) === ME) res.paidForOthers += t.amount - mine;
        if (!mine) return;
        cats[t.categoryId] = (cats[t.categoryId] || 0) + mine;
        res.byDay[t.date] = (res.byDay[t.date] || 0) + mine;
        const mk = merchantKey(t.merchant);
        if (mk) { mer[mk] = mer[mk] || { name: t.merchant, paise: 0, count: 0 }; mer[mk].paise += mine; mer[mk].count++; }
        if (t.accountId) accs[t.accountId] = (accs[t.accountId] || 0) + mine;
        if (!res.biggest || mine > res.biggest.paise) res.biggest = { paise: mine, name: t.merchant || names[t.categoryId] || '', date: t.date };
      } else if (o.categoryIds && o.categoryIds.length) {
        if (t.type === 'income' && has(o.categoryIds, t.categoryId)) { res.income += t.amount; inc[t.categoryId] = (inc[t.categoryId] || 0) + t.amount; res.count++; }
      } else if (t.type === 'income') {
        res.count++; res.income += t.amount; inc[t.categoryId] = (inc[t.categoryId] || 0) + t.amount;
      } else if (t.type === 'transfer') {
        const to = acc[t.toAccountId], from = acc[t.accountId];
        if (to && to.type === 'invest') res.invested += t.amount;
        if (from && from.type === 'invest') res.invested -= t.amount;
      } else if (t.type === 'loan') {
        if (t.kind === 'lent') res.lent += t.amount;
        if (t.kind === 'gotback') res.lent -= t.amount;
      }
    });
    const rank = (map, name) => Object.keys(map).map(id => ({ id, name: name(id), paise: map[id] }))
      .sort((a, b) => b.paise - a.paise || a.name.localeCompare(b.name));
    res.byCategory = rank(cats, id => names[id] || 'Unknown').map(c => Object.assign(c, { share: res.spent ? c.paise / res.spent : 0 }));
    res.byIncome = rank(inc, id => names[id] || 'Unknown');
    res.byAccount = rank(accs, id => acc[id] ? acc[id].name : 'Unknown');
    res.byMerchant = Object.keys(mer).map(k => ({ id: k, name: mer[k].name, paise: mer[k].paise, count: mer[k].count }))
      .sort((a, b) => b.paise - a.paise);
    return res;
  }

  function monthSummary(state, month) {
    const r = analyze(state, { from: month + '-01', to: monthEnd(month) });
    return { month, spent: r.spent, income: r.income, invested: r.invested, paidForOthers: r.paidForOthers, byCategory: r.byCategory, count: r.count };
  }

  function trend(state, endMonth, n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const month = shiftMonth(endMonth, -i);
      const s = monthSummary(state, month);
      out.push({ month, spent: s.spent, income: s.income, invested: s.invested });
    }
    return out;
  }

  const iso = d => d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); return iso(new Date(Date.UTC(y, m - 1, d + n))); };
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;

  /* A week, month or year around a date, with the period just before it for comparison. */
  function period(kind, date) {
    const [y, m] = date.split('-').map(Number);
    if (kind === 'week') {
      const dow = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
      const from = addDays(date, -dow);
      return { from, to: addDays(from, 6), prev: { from: addDays(from, -7), to: addDays(from, -1) } };
    }
    if (kind === 'year') return { from: y + '-01-01', to: y + '-12-31', prev: { from: (y - 1) + '-01-01', to: (y - 1) + '-12-31' } };
    const month = date.slice(0, 7), pm = shiftMonth(month, -1);
    return { from: month + '-01', to: monthEnd(month), prev: { from: pm + '-01', to: monthEnd(pm) } };
  }

  /* Plain-language notes on a period, compared with the one before it. */
  function insights(state, range, filter, today) {
    const f = filter || {};
    const now = analyze(state, Object.assign({}, f, { from: range.from, to: range.to }));
    const out = [];
    if (!now.count) return out;
    const before = range.prev ? analyze(state, Object.assign({}, f, { from: range.prev.from, to: range.prev.to })) : null;
    if (before && before.spent) {
      const prevCats = {};
      before.byCategory.forEach(c => { prevCats[c.id] = c.paise; });
      const moves = now.byCategory.filter(c => prevCats[c.id]).map(c => ({ name: c.name, pct: Math.round((c.paise - prevCats[c.id]) / prevCats[c.id] * 100), diff: c.paise - prevCats[c.id] }))
        .filter(m => Math.abs(m.pct) >= 20 && Math.abs(m.diff) >= 50000).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
      moves.slice(0, 2).forEach(m => out.push(m.name + ' is ' + (m.pct > 0 ? 'up ' : 'down ') + Math.abs(m.pct) + '% on the period before (' + formatINR(Math.abs(m.diff)) + (m.pct > 0 ? ' more).' : ' less).')));
      const fresh = now.byCategory.filter(c => !prevCats[c.id] && c.paise >= 100000)[0];
      if (fresh) out.push(fresh.name + ' is new this period: ' + formatINR(fresh.paise) + '.');
    }
    if (now.byMerchant.length && now.byMerchant[0].count > 1) out.push('You paid ' + now.byMerchant[0].name + ' ' + now.byMerchant[0].count + ' times, ' + formatINR(now.byMerchant[0].paise) + ' in all.');
    if (now.biggest && now.count > 3) out.push('Biggest single spend: ' + formatINR(now.biggest.paise) + (now.biggest.name ? ' on ' + now.biggest.name : '') + '.');
    if (now.income > 0) {
      const rate = Math.round((now.income - now.spent) / now.income * 100);
      out.push(rate >= 0 ? 'You kept ' + rate + '% of what came in.' : 'You spent ' + formatINR(now.spent - now.income) + ' more than came in.');
    }
    const end = today && today < range.to ? today : range.to;
    const days = Math.max(1, daysBetween(range.from, end));
    out.push('That\'s ' + formatINR(Math.round(now.spent / days / 100) * 100) + ' a day on average.');
    return out;
  }

  const byName = (list, name) => {
    const n = String(name || '').trim().toLowerCase();
    return n ? (list || []).find(x => !x.archived && x.name.toLowerCase() === n) : undefined;
  };

  /* Turns a record typed to Jarvis into a saved record. Names are matched here on the
     phone. Anything unclear goes back as a problem, so a record is never guessed. */
  function resolveEntry(state, e) {
    const problems = [];
    if (!e || typeof e !== 'object') return { txn: null, problems: ['Not a valid record'] };
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(e.id || ''))) problems.push('Missing a valid record ID');
    const t = {
      id: String(e.id), type: e.type, date: e.date, amount: e.amountPaise,
      note: String(e.note || '').slice(0, 200), source: 'jarvis'
    };
    const acct = (name, label) => {
      const a = byName(state.accounts, name);
      if (!a) problems.push(label + ' not found: ' + (name || 'none given'));
      return a ? a.id : '';
    };
    const person = name => {
      const p = byName(state.people, name);
      if (!p) problems.push('Friend not found: ' + (name || 'none given'));
      return p ? p.id : '';
    };
    const category = kind => {
      const c = (state.categories || []).find(x => !x.archived && x.kind === kind &&
        x.name.toLowerCase() === String(e.category || '').trim().toLowerCase());
      if (!c) problems.push('Category not found: ' + (e.category || 'none given'));
      return c ? c.id : '';
    };

    if (e.type === 'expense') {
      t.categoryId = category('expense');
      if (e.merchant) t.merchant = String(e.merchant).slice(0, 60);
      const paidByFriend = e.paidBy && String(e.paidBy).toLowerCase() !== ME;
      t.paidBy = paidByFriend ? person(e.paidBy) : ME;
      if (!paidByFriend) t.accountId = acct(e.account, 'Account');
      const friends = (e.friends || []).map(person);
      if (paidByFriend && t.paidBy && friends.indexOf(t.paidBy) < 0) friends.push(t.paidBy);
      if (friends.length && Number.isSafeInteger(t.amount) && t.amount > 0 && friends.every(Boolean)) {
        const ids = [ME].concat(friends);
        if (e.shares && typeof e.shares === 'object') {
          const shares = [];
          Object.keys(e.shares).forEach(name => {
            const id = name.toLowerCase() === ME ? ME : person(name);
            if (id) shares.push({ personId: id, paise: e.shares[name] });
          });
          t.shares = shares;
        } else {
          const parts = splitEqual(t.amount, ids.length);
          t.shares = ids.map((id, i) => ({ personId: id, paise: parts[i] }));
        }
      }
    } else if (e.type === 'income') {
      t.accountId = acct(e.account, 'Account');
      t.categoryId = category('income');
    } else if (e.type === 'transfer') {
      t.accountId = acct(e.account, 'From account');
      t.toAccountId = acct(e.toAccount, 'To account');
    } else if (e.type === 'settle') {
      t.personId = person(e.person);
      t.accountId = acct(e.account, 'Account');
      t.direction = e.direction;
    } else if (e.type === 'loan') {
      t.personId = person(e.person);
      t.accountId = acct(e.account, 'Account');
      t.kind = e.kind;
    }
    validateTxn(t).forEach(p => { if (problems.indexOf(p) < 0) problems.push(p); });
    return { txn: t, problems };
  }

  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /* Reads quick entries such as "450 swiggy testcard with Asha, Ben". */
  function parseQuick(text, state) {
    let rest = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
    const out = { amount: NaN, accountId: '', categoryId: '', friendIds: [], note: '' };
    const amt = /\s₹?(\d[\d,]*(?:\.\d{1,2})?)(?=\s)/.exec(rest);
    if (amt) { out.amount = toPaise(amt[1]); rest = rest.replace(amt[0], ' '); }
    const take = (name) => {
      const re = new RegExp('(^|\\s)' + escapeRe(name) + '(?=\\s|$)', 'i');
      if (re.test(rest)) { rest = rest.replace(re, ' '); return true; }
      return false;
    };
    const withPart = /\s(?:split\s+)?with\s+(.+?)\s*$/i.exec(rest);
    if (withPart) {
      const names = withPart[1].toLowerCase();
      (state.people || []).filter(p => !p.archived).forEach(p => {
        if (new RegExp('(^|[\\s,&])' + escapeRe(p.name.toLowerCase()) + '($|[\\s,&])').test(names)) out.friendIds.push(p.id);
      });
      if (out.friendIds.length) rest = rest.replace(withPart[0], ' ');
    }
    const longest = list => list.filter(x => !x.archived).slice().sort((a, b) => b.name.length - a.name.length);
    for (const c of longest((state.categories || []).filter(c => c.kind === 'expense'))) {
      if (take(c.name)) { out.categoryId = c.id; break; }
    }
    for (const a of longest(state.accounts || [])) {
      if (take(a.name)) { out.accountId = a.id; break; }
    }
    out.note = rest.replace(/\s+/g, ' ').trim();
    return out;
  }

  /* Excel can treat text starting with these characters as a formula. */
  function csvCell(v) {
    let s = v === undefined || v === null ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  const TYPE_LABEL = { expense: 'Expense', income: 'Income', transfer: 'Transfer', loan: 'Loan', settle: 'Split settled' };

  /* Rows for the Records sheet. Amounts are rupees as numbers, so Excel can add them up. */
  function recordRows(state, f) {
    const o = f || {};
    const nm = list => { const m = {}; (list || []).forEach(x => { m[x.id] = x.name; }); return m; };
    const a = nm(state.accounts), c = nm(state.categories), p = nm(state.people);
    const rows = [['Date', 'Type', 'Total', 'My share', 'Category', 'Shop', 'Account', 'To account', 'Person', 'Split', 'Note', 'Added by']];
    live(state).filter(t => (!o.from || t.date >= o.from) && (!o.to || t.date <= o.to))
      .sort((x, y) => x.date.localeCompare(y.date) || (x.createdAt || 0) - (y.createdAt || 0)).forEach(t => {
        const split = (t.shares || []).map(s => (s.personId === ME ? 'Me' : p[s.personId] || '?') + ' ' + (s.paise / 100).toFixed(2)).join('; ');
        const who = t.type === 'settle' ? (p[t.personId] || '') + ' (' + t.direction + ')'
          : t.type === 'loan' ? (p[t.personId] || '') : (t.paidBy && t.paidBy !== ME ? 'Paid by ' + (p[t.paidBy] || '') : '');
        const label = t.type === 'loan' && LOAN_KINDS[t.kind] ? 'Loan: ' + LOAN_KINDS[t.kind].label : TYPE_LABEL[t.type] || t.type;
        rows.push([t.date, label, t.amount / 100, t.type === 'expense' ? myShare(t) / 100 : '', c[t.categoryId] || '', t.merchant || '', a[t.accountId] || '',
          a[t.toAccountId] || '', who, split, t.note || '', t.source === 'jarvis' ? 'Jarvis' : t.auto ? 'Auto' : 'Me']);
      });
    return rows;
  }

  function toCSV(state, f) {
    return recordRows(state, f).map(r => r.map(v => csvCell(typeof v === 'number' ? v.toFixed(2) : v)).join(',')).join('\r\n');
  }

  /* Everything the Excel export holds: one list of rows per sheet. */
  function exportSheets(state, f) {
    const o = f || {};
    const months = {};
    live(state).forEach(t => { if ((!o.from || t.date >= o.from) && (!o.to || t.date <= o.to)) months[t.date.slice(0, 7)] = 1; });
    const monthly = [['Month', 'Spent', 'Income', 'Invested', 'Paid for friends', 'Records']];
    const cats = [['Month', 'Category', 'Spent']];
    Object.keys(months).sort().forEach(m => {
      const s = monthSummary(state, m);
      monthly.push([m, s.spent / 100, s.income / 100, s.invested / 100, s.paidForOthers / 100, s.count]);
      s.byCategory.forEach(c => cats.push([m, c.name, c.paise / 100]));
    });
    const nw = netWorth(state);
    const label = { bank: 'Savings bank', card: 'Credit card', cash: 'Cash', wallet: 'Wallet', invest: 'Investment', pf: 'PF' };
    const worth = [['Account', 'Type', 'Value', 'Amount invested', 'Profit or loss']];
    nw.accounts.forEach(a => worth.push([a.name, label[a.type] || a.type, a.value / 100, a.type === 'invest' ? a.invested / 100 : '', a.type === 'invest' ? (a.value - a.invested) / 100 : '']));
    worth.push(['Friends and loans owed to me', '', nw.owedToMe / 100, '', '']);
    worth.push(['I owe friends and lenders', '', -nw.iOwe / 100, '', '']);
    worth.push(['Money I am holding for others', '', -nw.holding / 100, '', '']);
    worth.push(['Net worth', '', nw.total / 100, '', '']);
    return [
      { name: 'Records', rows: recordRows(state, o) },
      { name: 'Monthly summary', rows: monthly },
      { name: 'Categories', rows: cats },
      { name: 'Net worth', rows: worth }
    ];
  }

  root.Money = { ME, TYPES, ACCOUNT_TYPES, LOAN_KINDS, toPaise, formatINR, splitEqual, isRealDate, validateTxn, myShare, personEffects,
    accountBalances, personBalances, loanBalances, accountValue, investSummary, netWorth, netWorthTrend, asOf, monthEnd, merchantKey,
    analyze, monthSummary, shiftMonth, trend, period, addDays, insights, resolveEntry, parseQuick, csvCell, recordRows, toCSV, exportSheets };
})(typeof window !== 'undefined' ? window : globalThis);
