// Vercel serverless funkcija: POST /api/save
// Env varijable: ADMIN_PASSWORD, GITHUB_TOKEN, GITHUB_REPO ("vlasnik/repo"), GITHUB_BRANCH (opciono, default "main")
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metoda nije dozvoljena.' });
  const b = req.body || {};
  const { ADMIN_PASSWORD: pw, GITHUB_TOKEN: tk, GITHUB_REPO: repo, GITHUB_BRANCH: br = 'main' } = process.env;
  if (!pw || !tk || !repo) return res.status(500).json({ error: 'Server nije podešen (nedostaju env varijable).' });
  if (b.password !== pw) {
    await new Promise(r => setTimeout(r, 800));
    return res.status(401).json({ error: 'Pogrešna lozinka.' });
  }
  if (b.action === 'login') return res.json({ ok: true });

  const ps = b.projects, imgs = b.images || [];
  if (!Array.isArray(ps) || ps.some(p => !p || typeof p.slug !== 'string' || typeof p.title !== 'string'))
    return res.status(400).json({ error: 'Neispravni podaci o projektima.' });
  if (imgs.some(i => !/^images\/[a-z0-9._-]+\.jpg$/.test(i.path) || typeof i.data !== 'string'))
    return res.status(400).json({ error: 'Neispravna slika.' });

  const gh = async (path, opt = {}) => {
    const r = await fetch('https://api.github.com/repos/' + repo + path, {
      ...opt,
      headers: { Authorization: 'Bearer ' + tk, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }
    });
    if (!r.ok) throw new Error(path + ' → ' + r.status);
    return r.json();
  };
  const blob = (content, encoding) => gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding }) });

  try {
    const ref = await gh('/git/ref/heads/' + br);
    const head = await gh('/git/commits/' + ref.object.sha);
    const tree = [];
    for (const i of imgs) tree.push({ path: i.path, mode: '100644', type: 'blob', sha: (await blob(i.data, 'base64')).sha });
    tree.push({ path: 'projects.json', mode: '100644', type: 'blob', sha: (await blob(JSON.stringify(ps, null, 2) + '\n', 'utf-8')).sha });
    const nt = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree }) });
    const c = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Admin: ažuriranje projekata', tree: nt.sha, parents: [ref.object.sha] }) });
    await gh('/git/refs/heads/' + br, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'GitHub greška: ' + String(e.message).slice(0, 160) });
  }
};
