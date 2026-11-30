/* Passphrase encryption for backups and Jarvis inbox records.
   AES-256-GCM, with the key made from the passphrase using PBKDF2-SHA256. */
(function (root) {
  'use strict';
  const ITERATIONS = 310000;
  const b64 = bytes => btoa(String.fromCharCode.apply(null, new Uint8Array(bytes)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  /* Large backups would overflow String.fromCharCode, so they are encoded in chunks. */
  function b64Large(bytes) {
    const u = new Uint8Array(bytes); let out = '';
    for (let i = 0; i < u.length; i += 0x8000) out += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(out);
  }

  async function keyFrom(passphrase, salt, iterations) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function encryptJSON(value, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await keyFrom(passphrase, salt, ITERATIONS);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
    return { v: 1, alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iter: ITERATIONS, salt: b64(salt), iv: b64(iv), ct: b64Large(ct) };
  }

  async function decryptJSON(box, passphrase) {
    if (!box || box.v !== 1 || box.alg !== 'AES-GCM' || box.kdf !== 'PBKDF2-SHA256') throw new Error('This file is not in a format the app can read');
    if (!Number.isInteger(box.iter) || box.iter < 100000 || box.iter > 5000000) throw new Error('This file has invalid encryption settings');
    const key = await keyFrom(passphrase, unb64(box.salt), box.iter);
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct)); }
    catch (e) { throw new Error('Wrong passphrase, or the file is damaged'); }
    return JSON.parse(new TextDecoder().decode(plain));
  }

  root.MoneyCrypto = { encryptJSON, decryptJSON };
})(window);
