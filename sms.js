/* Reads a bank or UPI message and turns it into a record. Nothing here stores the message:
   only the amount, date, shop, last four digits and direction are kept. */
(function (root) {
  'use strict';
  const M = root.Money;

  const BANKS = [
    { key: 'hdfc', re: /hdfc/i }, { key: 'kotak', re: /kotak/i }, { key: 'axis', re: /axis/i },
    { key: 'au', re: /\bau\s?(?:bank|small|sfb)|aubank|ausfb/i }, { key: 'sbi', re: /\bsbi\b|sbiinb|sbicrd/i }, { key: 'icici', re: /icici/i }
  ];
  /* One-time codes are never read, even when they mention an amount. */
  const OTP = /\botp\b|one[\s-]?time|verification code|\bcvv\b|secret code/i;
  /* Reminders and failed payments are not money moving. */
  const NOT_A_PAYMENT = /\b(?:is due|due on|due by|due date|minimum amount|min\.? amt|statement|will be debited|will be deducted|scheduled|upcoming|declined|failed|unsuccessful|not processed|could not|request(?:ed)? (?:for|of|to)|e-?mandate (?:registered|created)|autopay (?:set|registered))\b/i;
  const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i;
  const DEBIT = /\b(?:debited|spent|paid|withdrawn|purchase|sent|deducted|charged|txn of|transaction of|used for|payment of)\b/i;
  const CREDIT = /\b(?:credited|received|refund(?:ed)?|deposited|reversed|cashback)\b/i;
  const LAST4 = /(?:card|a\/c|acct?|account|ac)\.?\s*(?:no\.?|number|ending(?:\s+(?:with|in))?)?\s*[:\-]?\s*(?:[x*.]+\s*)?(\d{4})\b|(?:^|[^a-z0-9])[x*]+\s?(\d{4})\b/i;
  const END = '(?=\\s+(?:on|ref|upi|via|using|avl|avail|bal|not you|if not|txn|info)\\b|\\s*[,;(]|\\.(?:\\s|$)|$)';
  const SHOP = [
    new RegExp('\\b(?:at|towards)\\s+([A-Za-z0-9][A-Za-z0-9 &\'*_/@.-]{1,40}?)' + END, 'i'),
    new RegExp('\\bto\\s+(?:vpa\\s+)?([A-Za-z0-9][A-Za-z0-9 &\'*_/@.-]{1,40}?)' + END, 'i'),
    new RegExp('\\bfrom\\s+(?:vpa\\s+)?([A-Za-z0-9][A-Za-z0-9 &\'*_/@.-]{1,40}?)' + END, 'i'),
    /\binfo[:\s-]+(?:upi|neft|imps)?[\/\-\s]*([A-Za-z][A-Za-z0-9 &'*_.-]{2,40})/i
  ];

  const bankOf = text => { const b = BANKS.find(x => x.re.test(text)); return b ? b.key : ''; };
  const tidyShop = s => String(s || '').replace(/\s+/g, ' ').replace(/^(?:m\/s\.?|mr\.?|mrs\.?|ms\.?)\s+/i, '').replace(/[.\s*_-]+$/, '').trim().slice(0, 40);

  /* Returns null for anything that isn't a completed payment in or out. */
  function parse(sender, body, when) {
    const text = String(body || '').replace(/\s+/g, ' ').trim();
    if (!text || OTP.test(text) || NOT_A_PAYMENT.test(text)) return null;
    const amt = AMOUNT.exec(text);
    if (!amt) return null;
    const amountPaise = M.toPaise(amt[1]);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return null;
    const d = DEBIT.exec(text), c = CREDIT.exec(text);
    if (!d && !c) return null;
    /* "Payment of Rs 500 received" has both words. The one nearest the start decides,
       except that money arriving on a card is always a credit. */
    let kind = d && c ? (d.index < c.index ? 'debit' : 'credit') : d ? 'debit' : 'credit';
    if (/\b(?:payment|amount) of\b.*\b(?:received|credited)\b/i.test(text) || /\breceived\b.*\btowards your\b/i.test(text)) kind = 'credit';
    const l4 = LAST4.exec(text);
    const isCard = /\bcredit card\b|\bcard\b/i.test(text) && !/\bdebit card\b/i.test(text);
    let shop = '';
    for (const re of SHOP) {
      const m = re.exec(text);
      if (m && !/^(?:your|a\/c|ac|acct|account|card|bank|rs|inr)\b/i.test(m[1])) { shop = tidyShop(m[1]); break; }
    }
    const date = new Date(when || Date.now());
    const pad = n => String(n).padStart(2, '0');
    return {
      kind, amountPaise, last4: l4 ? (l4[1] || l4[2]) : '', bank: bankOf(String(sender || '') + ' ' + text), isCard,
      merchant: shop, atm: /\batm\b|cash withdraw/i.test(text), upi: /\bupi\b|@[a-z]{2,}/i.test(text),
      date: date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()), at: date.getTime()
    };
  }

  /* Words that point to a category. Checked in order, so Instamart is tried before Swiggy. */
  const RULES = [
    ['Instamart', /instamart|blinkit|grofers|zepto|bigbasket|bbnow|bb daily|dunzo|jiomart|freshtohome|licious|country delight/],
    ['Swiggy', /swiggy|zomato|eatsure|eatclub|dominos|domino s|box8|faasos|behrouz|magicpin/],
    ['Fuel', /petrol|fuel|hpcl|bpcl|iocl|indian oil|indianoil|bharat petroleum|hindustan petroleum|\bshell\b|nayara|filling station|fuels/],
    ['Mobile', /airtel|\bjio\b|reliance jio|vodafone|\bvi\b|bsnl|recharge|prepaid|postpaid/],
    ['Transportation', /\buber\b|\bola\b|olacabs|rapido|metro|irctc|redbus|namma yatri|yulu|blusmart|ksrtc|parking|fastag|toll/],
    ['Health', /pharma|apollo|medplus|hospital|clinic|\b1mg\b|netmeds|diagnostic|\blab\b|dental|medical|practo/],
    ['Gym/Fitness', /cult ?fit|\bgym\b|fitness|crossfit|yoga|decathlon/],
    ['Entertainment', /netflix|spotify|hotstar|bookmyshow|\bpvr\b|inox|youtube|prime video|sonyliv|zee5|playstation|steam/],
    ['Bills', /electricity|bescom|kseb|tneb|msedcl|water board|\bbwssb\b|gas bill|broadband|act fibernet|fibernet|hathway|bill ?desk|billpay/],
    ['Alcohol', /\bwine|liquor|bevco|beverages corp|tonique|spirits|\bmrp shop|bottle shop/],
    ['Dineout', /\bpub\b|brew|taproom|\bbar\b|lounge|social offline|toit|arbor|biergarten/],
    ['Bakery', /bakery|bake|cake|patisserie|\biyengar/],
    ['Supermarkets', /dmart|d mart|avenue supermart|reliance fresh|reliance retail|smart bazaar|\bspar\b|lulu|ratnadeep|supermarket|hypermarket|star bazaar|nilgiris|more retail|provision|kirana|\bmart\b/],
    ['Clothes', /\bzara\b|h&m|h m hennes|max fashion|trends|pantaloons|westside|lifestyle|uniqlo|levis|myntra|ajio|tailor|garment|textile/],
    ['Online Shopping', /amazon|flipkart|meesho|nykaa|snapdeal|croma|reliance digital/],
    ['Education', /udemy|coursera|school|college|university|institute|academy|tuition|unacademy/],
    ['Self Care', /salon|\bspa\b|barber|urban ?company|urbanclap|grooming|parlour/],
    ['Bike Expenses', /royal enfield|bike service|two wheeler|motors|motorcycle|yamaha|\bktm\b|honda service|puncture|helmet/],
    ['Rent', /\brent\b|nobroker|landlord/],
    ['Card Charges', /annual fee|finance charge|late fee|\bgst on\b|joining fee|interest charge|processing fee|surcharge/],
    ['Restaurants', /restaurant|\bcafe\b|coffee|kitchen|biryani|dhaba|\bfoods?\b|hotel|darshini|tiffin|eatery|\bmess\b|juice|bhavan/]
  ];
  const INVEST = /groww|nextbillion|zerodha|\bkite\b|\bcoin\b|indmoney|\biccl\b|indian clearing|bse star|mutual fund|\bamc\b|smallcase|upstox/;
  const CARD_BILL = /credit card|card bill|cc ?bill|\bcred\b|cred club|card payment|cardbill/;
  const INCOME = [
    ['Salary', /salary|\bsal\b|payroll/], ['Refunds', /refund|reversal|reversed/], ['Cashback', /cashback|cash back|reward/],
    ['Interest on Savings', /\binterest\b|\bint\.? ?pd\b/]
  ];

  const active = list => (list || []).filter(x => !x.archived);
  const catByName = (state, kind, name) => active(state.categories).find(c => c.kind === kind && c.name.toLowerCase() === name.toLowerCase());

  function guessCategory(state, merchant, memory) {
    const key = M.merchantKey(merchant);
    if (!key) return { id: '', sure: false };
    const learnt = (memory || {})[key];
    if (learnt && active(state.categories).some(c => c.id === learnt)) return { id: learnt, sure: true };
    for (const [name, re] of RULES) {
      if (re.test(key)) { const c = catByName(state, 'expense', name); if (c) return { id: c.id, sure: true }; }
    }
    return { id: '', sure: false };
  }

  /* Last four digits win. Without them, a bank name is used only when it points to one account. */
  function findAccount(state, p) {
    const list = active(state.accounts);
    if (p.last4) { const hit = list.filter(a => a.last4 === p.last4); if (hit.length === 1) return hit[0]; }
    if (!p.bank) return null;
    const want = p.isCard ? ['card'] : ['bank'];
    const hit = list.filter(a => want.indexOf(a.type) > -1 && new RegExp(p.bank === 'au' ? '\\bau\\b|kiwi' : p.bank, 'i').test((a.bank || '') + ' ' + a.name));
    return hit.length === 1 ? hit[0] : null;
  }

  const near = (a, b, days) => Math.abs(Date.parse(a) - Date.parse(b)) <= days * 86400000;

  /* Decides what a parsed message is. Returns { action: 'add' | 'update' | 'skip', txn, why }. */
  function classify(state, p, memory, newId) {
    const txns = (state.txns || []).filter(t => !t.deleted);
    const acct = findAccount(state, p);
    const key = M.merchantKey(p.merchant);
    const base = { id: newId(), date: p.date, amount: p.amountPaise, merchant: p.merchant, auto: true, source: 'sms', smsAt: p.at, createdAt: p.at, note: '' };
    const same = t => t.amount === p.amountPaise && t.date === p.date;

    /* The bank and the UPI app often both text about one payment. */
    const twin = txns.find(t => same(t) && t.type !== 'transfer' && (
      (t.auto && Math.abs((t.smsAt || 0) - p.at) < 15 * 60000 && (!acct || !t.accountId || t.accountId === acct.id)) ||
      (!t.auto && acct && t.accountId === acct.id)));
    if (twin && twin.type === (p.kind === 'debit' ? 'expense' : 'income')) {
      if (!twin.accountId && acct) return { action: 'update', txn: Object.assign({}, twin, { accountId: acct.id }), why: 'Same payment, account filled in' };
      return { action: 'skip', txn: twin, why: 'Already recorded' };
    }

    if (p.kind === 'debit') {
      if (p.atm) {
        const cash = active(state.accounts).find(a => a.type === 'cash');
        return { action: 'add', txn: Object.assign(base, { type: 'transfer', accountId: acct ? acct.id : '', toAccountId: cash ? cash.id : '', check: !acct || !cash, merchant: 'ATM withdrawal' }) };
      }
      if (INVEST.test(key)) {
        const inv = active(state.accounts).filter(a => a.type === 'invest');
        const word = /zerodha|kite|coin/.test(key) ? /zerodha/i : /groww|nextbillion/.test(key) ? /groww/i : null;
        const hit = word ? inv.filter(a => word.test(a.name)) : inv;
        return { action: 'add', txn: Object.assign(base, { type: 'transfer', accountId: acct ? acct.id : '', toAccountId: hit.length === 1 ? hit[0].id : '', check: !acct || hit.length !== 1 }) };
      }
      if (CARD_BILL.test(key) && !(acct && acct.type === 'card')) {
        const cards = active(state.accounts).filter(a => a.type === 'card');
        const named = cards.filter(a => key.indexOf(M.merchantKey(a.name)) > -1);
        const to = named.length === 1 ? named[0] : cards.length === 1 ? cards[0] : null;
        return { action: 'add', txn: Object.assign(base, { type: 'transfer', accountId: acct ? acct.id : '', toAccountId: to ? to.id : '', check: !acct || !to, merchant: 'Card bill payment' }) };
      }
      const g = guessCategory(state, p.merchant, memory);
      const other = catByName(state, 'expense', 'Uncategorised');
      return { action: 'add', txn: Object.assign(base, { type: 'expense', accountId: acct ? acct.id : '', categoryId: g.id || (other ? other.id : ''), paidBy: M.ME, check: !acct || !g.sure }) };
    }

    if (acct && acct.type === 'card' && !/refund|reversal|reversed|cashback/.test(key + ' ' + (p.merchant || '').toLowerCase())) {
      /* Money arriving on a card is the bill being paid. The bank's own message may already be recorded. */
      const pair = txns.find(t => t.type === 'transfer' && t.amount === p.amountPaise && near(t.date, p.date, 3) && (!t.toAccountId || t.toAccountId === acct.id));
      if (pair) {
        if (pair.toAccountId === acct.id) return { action: 'skip', txn: pair, why: 'Card bill already recorded' };
        return { action: 'update', txn: Object.assign({}, pair, { toAccountId: acct.id, check: !pair.accountId }), why: 'Card bill matched to its card' };
      }
      return { action: 'add', txn: Object.assign(base, { type: 'transfer', accountId: '', toAccountId: acct.id, check: true, merchant: 'Card bill payment' }) };
    }
    let cat = null;
    for (const [name, re] of INCOME) { if (re.test(key)) { cat = catByName(state, 'income', name); if (cat) break; } }
    const fallback = catByName(state, 'income', 'Other Income');
    return { action: 'add', txn: Object.assign(base, { type: 'income', accountId: acct ? acct.id : '', categoryId: cat ? cat.id : fallback ? fallback.id : '', check: !acct || !cat }) };
  }

  /* A copy that is safe to share for fixing a reading rule: every digit is hidden. */
  const mask = body => String(body || '').replace(/\d/g, 'X');

  const isOtp = body => OTP.test(String(body || ''));

  /* A date written inside a message, such as 24-11-26 or 24/Nov/2026. Used only when the file gives no time. */
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function dateInBody(body, now) {
    const m = /\b(\d{1,2})[-\/ ](\d{1,2}|[A-Za-z]{3})[-\/ ](\d{4}|\d{2})\b/.exec(body) || [];
    const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(body);
    let y, mo, d;
    if (iso) { y = +iso[1]; mo = +iso[2] - 1; d = +iso[3]; }
    else if (m.length) { d = +m[1]; mo = /^\d+$/.test(m[2]) ? +m[2] - 1 : MONTHS.indexOf(m[2].toLowerCase()); y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
    else return now;
    const t = new Date(y, mo, d, 12, 0).getTime();
    return mo >= 0 && mo < 12 && d >= 1 && d <= 31 && t <= now + 86400000 && t > now - 400 * 86400000 ? t : now;
  }

  /* Splits a file of saved bank messages, as filled by an iPhone shortcut.
     Each message starts with a line "==MONEY== <date and time> | <sender>" and the message follows.
     A file without those lines is read as one message per paragraph. */
  const MARK = /^\s*==MONEY==(.*)$/;
  function splitFile(text, now) {
    now = now || Date.now();
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'), out = [];
    const marked = lines.some(l => MARK.test(l));
    let cur = null;
    const push = () => {
      if (!cur) return;
      const body = cur.body.join(' ').replace(/\s+/g, ' ').trim();
      if (body) {
        const t = cur.stamp ? Date.parse(cur.stamp) : NaN;
        const ok = !Number.isNaN(t) && t <= now + 86400000 && t > now - 400 * 86400000;
        out.push({ sender: cur.sender.slice(0, 20), body: body.slice(0, 1000), when: ok ? t : dateInBody(body, now), key: fingerprint((ok ? cur.stamp : '') + '\n' + body) });
      }
      cur = null;
    };
    for (const line of lines) {
      const m = MARK.exec(line);
      if (m) { push(); const parts = m[1].split('|'); cur = { stamp: (parts[0] || '').trim(), sender: (parts[1] || '').trim(), body: [] }; }
      else if (marked) { if (cur) cur.body.push(line); }
      else if (!line.trim()) push();
      else { if (!cur) cur = { stamp: '', sender: '', body: [] }; cur.body.push(line); }
    }
    push();
    return out;
  }
  /* A short code that stands for one message, so the same message is never imported twice. The message can't be worked out from it. */
  function fingerprint(s) {
    let a = 0x811c9dc5, b = 0x1b873593;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13); }
    return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }

  root.MoneySms = { parse, classify, guessCategory, findAccount, mask, isOtp, splitFile, fingerprint };
})(typeof window !== 'undefined' ? window : globalThis);
