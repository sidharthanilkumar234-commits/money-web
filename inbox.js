/* Collects encrypted records that Jarvis left in a private GitHub repository. */
(function (root) {
  'use strict';
  const API = 'https://api.github.com';

  async function gh(cfg, path, opts) {
    const res = await fetch(API + path, Object.assign({}, opts, {
      headers: Object.assign({ Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, (opts || {}).headers)
    }));
    if (res.status === 404 && !(opts && opts.method)) return null;
    if (res.status === 401 || res.status === 403) throw new Error('GitHub refused the token. Check it in More → Jarvis inbox.');
    if (!res.ok) throw new Error('GitHub error ' + res.status);
    return res.status === 204 ? {} : res.json();
  }

  /* onEntries must save the records before returning. Files are removed only afterwards,
     so a dropped connection can't lose a record. Record IDs prevent duplicates on retry. */
  async function collect(cfg, onEntries) {
    const repoPath = '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + '/contents/inbox';
    const files = await gh(cfg, repoPath);
    if (!Array.isArray(files)) return { files: 0 };
    let count = 0;
    for (const f of files.filter(x => /^[a-f0-9]{8,64}\.json$/.test(x.name)).slice(0, 50)) {
      const file = await gh(cfg, repoPath + '/' + f.name);
      if (!file || !file.content) continue;
      const box = JSON.parse(atob(file.content.replace(/\s/g, '')));
      const entries = await MoneyCrypto.decryptJSON(box, cfg.passphrase);
      await onEntries(Array.isArray(entries) ? entries : []);
      await gh(cfg, repoPath + '/' + f.name, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Collected', sha: file.sha })
      });
      count++;
    }
    return { files: count };
  }

  root.MoneyInbox = { collect };
})(window);
