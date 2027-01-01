/* node tests/ui-dc.js [bildordner] – Defense-Blick: gleiche Zahlen wie im Offense-Blick, Empfehlung je Lage, Gegner nur lokal */
const { chromium, devices } = require('playwright'),
  path = require('path'),
  { ok } = require('./lib.js'),
  fs = require('fs'),
  tmp = path.join(require('os').tmpdir(), `flaglab-dc-${process.pid}.html`),
  U = 'file://' + tmp,
  E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  shot = process.argv[2];
/* Testfassung mit Zugang zum Inneren der App */
const h = fs.readFileSync(path.resolve(__dirname, '../Flag-Lab-5v5.html'), 'utf8'),
  at = h.lastIndexOf('const wOf = R');
fs.writeFileSync(tmp, h.slice(0, at) + 'window.__t = c => eval(c);\n' + h.slice(at));
process.on('exit', () => fs.rmSync(tmp, { force: true }));
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    [
      ['PC', { viewport: { width: 1366, height: 800 } }],
      ['Handy', { ...devices['Pixel 7'] }]
    ].map(async ([n, o]) => {
      const x = await b.newContext(o),
        p = await x.newPage(),
        er = [];
      p.setDefaultTimeout(60000);
      p.on('pageerror', e => er.push(e.message));
      await p.goto(U);
      await p.waitForSelector('canvas');
      const T = (s, v, i = '') => ok(n + ' ' + s, v, i),
        set = (s, v) =>
          p.evaluate(
            ([s, v]) => {
              const e = document.querySelector(s);
              e.value = v;
              e.dispatchEvent(new Event('change', { bubbles: true }));
            },
            [s, v]
          ),
        js = f => p.evaluate(c => window.__t(c), f),
        wide = async w =>
          T(
            'keine Überbreite ' + w,
            await js(
              'document.documentElement.scrollWidth <= innerWidth && document.querySelector(".pagec").scrollWidth <= document.querySelector(".pagec").clientWidth + 1'
            )
          ),
        pic = async k => {
          if (shot) await p.screenshot({ path: `${shot}/${n}-${k}.png` });
        },
        cells = () => js('Object.fromEntries([...document.querySelectorAll("td.c")].map(c => [c.dataset.c, c.textContent]))');
      await p.click('[data-t=ana]');
      await js(`document.querySelectorAll('[data-o]').forEach((c, i) => { if (c.checked !== i < 6) c.click(); })`);
      await set('#aN', '200');
      await p.click('#aGo');
      await p.waitForSelector('[data-c="0,0"]');
      const c0 = await cells();
      await p.click('[data-c="2,1"]');
      const s0 = await p.locator('#det .stats').innerText();
      await p.click('#dBack');
      await p.click('[data-dc="1"]');
      await p.waitForSelector('.dct');
      const c1 = await cells();
      T(
        'Zellen identisch in beiden Ansichten',
        JSON.stringify(Object.entries(c0).sort()) === JSON.stringify(Object.entries(c1).sort()) && Object.keys(c0).length === 48,
        Object.keys(c0).length
      );
      await js('document.querySelector(".pagec").scrollTop = document.querySelector(".dcs").offsetTop - 60');
      await pic('oben');
      await wide('Übersicht');
      await p.click('[data-c="2,1"]');
      T('Details einer Zelle identisch', (await p.locator('#det .stats').innerText()) === s0);
      await p.click('#dBack');
      const row = await js('callRows(ana.res.m, ana.res.P.map(() => 1), ana.res.D.length)[0]'),
        ids = await js('ana.res.D.map(d => d.id)'),
        dn = k => D.defenses.find(d => d.id === ids[k]);
      let ps = 0;
      for (const q of D.plays.slice(0, 6)) {
        const a = E.emptyAgg();
        for (let s = 0; s < 200; s++)
          E.addAgg(a, E.simulate({ ...q, moves: true }, dn(row.j), { yard: 5, down: 1 }, null, E.seedOf(s), true));
        ps += a.pts / a.n / 6;
      }
      T('bester Call: Wert nachgerechnet', Math.abs(ps - row.pts) < 1e-6, `${ps.toFixed(4)} ${row.pts.toFixed(4)}`);
      await p.click(`.dct [data-call="${row.j}"]`);
      const t = await p.locator('#det').innerText();
      T(
        'Call im Detail: First Down, Verteidiger, Ziele',
        /First Down oder Touchdown/.test(t) && /Verteidiger am Ball/.test(t) && /Am meisten kostet/.test(t) && /Das tut weh/.test(t)
      );
      const q = await js(
        `(() => { const a = combine(ana.res.m.map(r => r[${row.j}])), s = k => Object.values(a[k]).reduce((x, y) => x + y.y, 0); return [s('tgt'), s('dfd')]; })()`
      );
      T('Yards je Verteidiger = Yards je Ziel', Math.abs(q[0] - q[1]) < 1e-6, q.map(v => v.toFixed(1)).join(' '));
      await pic('call');
      await wide('Detail');
      await p.click('#dBack');
      /* Häufigkeit eines Plays wirkt */
      const before = await p.locator('.dct').innerText();
      await set('.hm [data-pw]', '20');
      T(
        '„Wie oft“ verändert den Vergleich, nicht die Zellen',
        (await p.locator('.dct').innerText()) !== before &&
          JSON.stringify(Object.entries(await cells()).sort()) === JSON.stringify(Object.entries(c0).sort())
      );
      await set('.hm [data-pw]', '1');
      await js('act().D.slice(4).forEach(d => { st.defOut[d.id] = 1; })');
      await p.click('#rGo');
      await p.waitForSelector('#rX');
      await p.click('#rX');
      T('Abbrechen', (await p.locator('#rGo').count()) === 1);
      await p.click('#rGo');
      await p.waitForSelector('.recs', { timeout: 180000 });
      T(
        'Empfehlung für vier Lagen',
        (await p.locator('.recs>div').count()) === 4,
        (await p.locator('.recs>div').first().innerText()).replace(/\n+/g, ' | ')
      );
      const z = await js(
        '(() => { const o = {}; for (const l of E.LAGE) o[l] = E.lageOf(E.situation(LS[l])); return [o, rec.n, rec.m.norm[1][2]]; })()'
      );
      T(
        'Situationen passen zu den Lagen',
        Object.entries(z[0]).every(([a, c]) => a === c)
      );
      const a = E.emptyAgg();
      for (let s = 0; s < z[1]; s++)
        E.addAgg(a, E.simulate({ ...D.plays[1], moves: true }, dn(2), { yard: 5, down: 1 }, null, E.seedOf(s), true));
      const f = await js(
        'E.LAGE.map(l => callRows(rec.m[l], rec.P.map(() => 1), rec.D.length, rec.x[l]).every(r => r.hurt.length === 3 && r.hurt.every(i => rec.x[l][i][r.j].n === RX) && r.vw > 0))'
      );
      T('drei höchste Plays mit eigenen Läufen nachgerechnet', f.every(Boolean));
      T(
        'Unschärfe und eigenes Maß stehen dabei',
        /±/.test(await p.locator('.recs').innerText()) && /eigenes Maß/.test(await p.locator('#rec').innerText())
      );
      T('Empfehlung rechnet mit demselben Zufall', a.succ === z[2].succ && Math.abs(a.pts - z[2].pts) < 1e-6);
      await p.locator('#rec').scrollIntoViewIfNeeded();
      await pic('lage');
      await wide('Empfehlung');
      /* Gegner */
      await js('document.querySelector("[data-f=ascout]").open = true');
      await p.click('#scN');
      await p.fill('#scNm', 'Testgegner');
      const I = p.locator('[data-sd]');
      await I.nth(0).fill('30');
      await I.nth(4).fill('10');
      await I.nth(5).fill('7');
      await pic('gegner');
      T('Dialog passt', await js('document.querySelector("#dlg").scrollWidth <= document.querySelector("#dlg").clientWidth + 1'));
      await p.click('#dlg [data-v=s]');
      await js('window.__pb = JSON.stringify([st.defenses, st.plays])');
      await p.click('#scU');
      const w = await js('act().D.slice(0, 3).map(eff).map(d => [d.calls.norm, d.calls.short, d.calls.goal, d.weight])');
      T(
        'Zählung wird Häufigkeit',
        JSON.stringify(w) ===
          JSON.stringify([
            [5, 0, 5, 20],
            [2, 5, 3, 7],
            [0, 0, 0, 0]
          ]),
        JSON.stringify(w)
      );
      const PB = 'JSON.stringify([st.defenses, st.plays]) === window.__pb';
      T(
        'Gegner und Häufigkeiten nicht im Playbook',
        (await js('!JSON.stringify(st).includes("Testgegner")')) &&
          (await js(PB)) &&
          (await js('JSON.stringify(wOf(ana.res)) !== JSON.stringify(ana.res.D.map(d => d.w0))'))
      );
      await set('.hm [data-pw]', '9');
      await js('sc.L.push({ id: "g2", name: "Zweiter", d: {}, p: {} }); keepAna()');
      await set('#scS', 'g2');
      T(
        'Gegnerwechsel setzt zurück',
        (await js('!sc.ov && Object.values(sc.pw).every(v => v === 1)')) && (await js(PB)) && !(await p.locator('#scR').count())
      );
      await js('sc.L.pop(); sc.cur = sc.L[0].id; keepAna()');
      await p.click('#scU');
      await p.click('[data-t=sim]');
      await p.click('#sdv');
      await p.click('[data-mix]');
      T('Mix im Sim nennt den Gegner', (await p.locator('body').innerText()).includes('Häufigkeiten: Testgegner'));
      await p.click('[data-t=ana]');
      await js('document.querySelector("[data-f=ascout]").open = true; scUse(sc.L[0])');
      T('Hinweis auf aktiven Gegner', (await p.locator('#scR').count()) === 1);
      await wide('Gegner aktiv');
      await p.click('#toast button');
      T(
        'Rückgängig',
        await js(
          'JSON.stringify(st.defenses.map(d => d.calls)) === JSON.stringify(Defaults.defenses.map(d => d.calls)) && act().D[2].weight > 0'
        )
      );
      await p.waitForTimeout(600);
      await p.reload();
      await p.waitForSelector('canvas');
      await p.click('[data-t=ana]');
      T('Gegner nach Neustart da', await js('sc.L.length === 1 && sc.L[0].name === "Testgegner"'));
      T('Ansicht bleibt gemerkt', await js('dcOn'));
      await p.click('[data-dc="0"]');
      T('zurück zur Offense', await js('!dcOn'));
      T('keine Programmfehler', !er.length, er.join());
      await x.close();
    })
  );
  await b.close();
})().catch(e => {
  console.log('FEHLER ABBRUCH', e.message);
  process.exit(1);
});
