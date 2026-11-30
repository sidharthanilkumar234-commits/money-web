/* Saves everything in this phone's browser storage (IndexedDB). */
(function (root) {
  'use strict';
  const NAME = 'jarvis-money', VERSION = 2;
  const STORES = ['accounts', 'categories', 'people', 'txns', 'valuations', 'pending', 'meta'];
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        STORES.forEach(s => { if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: s === 'meta' ? 'key' : 'id' }); });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }

  const done = tx => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

  async function loadAll() {
    const db = await open();
    const tx = db.transaction(STORES);
    const out = {};
    await Promise.all(STORES.map(s => new Promise((res, rej) => {
      const r = tx.objectStore(s).getAll();
      r.onsuccess = () => { out[s] = r.result; res(); };
      r.onerror = () => rej(r.error);
    })));
    const meta = {};
    out.meta.forEach(m => { meta[m.key] = m.value; });
    out.meta = meta;
    return out;
  }

  /* All writes in one call succeed or fail together, so a record can't half-save. */
  async function write(ops) {
    const db = await open();
    const tx = db.transaction(STORES, 'readwrite');
    ops.forEach(o => {
      const st = tx.objectStore(o.store);
      if (o.clear) st.clear();
      else if (o.del) st.delete(o.del);
      else st.put(o.value);
    });
    return done(tx);
  }

  root.MoneyStore = { loadAll, write, STORES };
})(window);
