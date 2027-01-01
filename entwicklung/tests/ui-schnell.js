/* node tests/ui-schnell.js – Schnell-Analyse: 200 Läufe für alle, 1000 für die Favoriten, Summen zählen Favoriten nicht mehrfach */
const { chromium, devices } = require('playwright'),
  path = require('path'),
  fs = require('fs'),
  os = require('os'),
  { ok } = require('./lib.js');
(async () => {
  const h = fs.readFileSync(path.resolve(__dirname, '../Flag-Lab-5v5.html'), 'utf8'),
    at = h.lastIndexOf('const wOf = R'),
    f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fl-')), 't.html');
  fs.writeFileSync(f, h.slice(0, at) + 'window.__t = c => eval(c);\n' + h.slice(at));
  const b = await chromium.launch(),
    p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(),
    er = [],
    js = x => p.evaluate(c => window.__t(c), x);
  p.on('pageerror', e => er.push(e.message));
  await p.goto('file://' + f);
  await p.waitForSelector('canvas');
  await js(
    "st.plays.slice(14).forEach(q => st.offOut[q.id] = 1); act().D.slice(2).forEach(q => st.defOut[q.id] = 1); tab = 'ana'; render()"
  );
  ok('Standard ist Schnell', (await p.inputValue('#aN')) === 'fav');
  await p.click('#aGo');
  let over = false;
  for (let i = 0; i < 600 && (await js('ana.running')); i++) {
    over = over || (await js('!!ana.prog && ana.prog.done > ana.prog.total'));
    await p.waitForTimeout(150);
  }
  const r = JSON.parse(
    await js(
      'JSON.stringify({ n: ana.res.m.map(q => q.map(a => a.n)), b: Object.keys(ana.res.b).length, bn: Object.values(ana.res.b).flat().every(a => a.n === 200) })'
    )
  );
  ok(
    '12 Favoriten mit 1000, der Rest mit 200',
    r.n.filter(q => q.every(v => v === 1000)).length === 12 && r.n.filter(q => q.every(v => v === 200)).length === 2
  );
  ok('erste Stufe bleibt für Summen erhalten', r.b === 12 && r.bn);
  ok('Fortschritt nie über 100 %', !over);
  ok(
    'Bester gegen jede Defense ist Favorit',
    await js(
      'ana.res.D.every((_, j) => { const f = MET.pts[1], R = ana.res, v = i => f((R.b[i] || R.m[i])[j]); return !!R.b[R.m.reduce((x, _, i) => (v(i) > v(x) ? i : x), 0)]; })'
    )
  );
  ok('Hinweis nennt beide Unschärfen', /bei den 12 Favoriten ±3/.test(await p.locator('.ana').innerText()));
  ok('keine Skriptfehler', !er.length, er[0] || '');
  await b.close();
})();
