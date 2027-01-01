/* node tests/ui-vorlagen.js – vorhandenes Playbook bekommt die Vorlagen genau einmal, Schalter im Editor bleiben gespeichert */
const { chromium, devices } = require('playwright'),
  path = require('path'),
  { ok } = require('./lib.js'),
  D = require('../src/plays.js'),
  U = 'file://' + path.resolve(__dirname, '../Flag-Lab-5v5.html');
const GET = () =>
  new Promise(r => {
    const o = indexedDB.open('flaglab');
    o.onsuccess = () => {
      const q = o.result.transaction('kv').objectStore('kv').get('state');
      q.onsuccess = () => {
        o.result.close();
        r(q.result);
      };
    };
  });
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    [
      ['PC', { viewport: { width: 1366, height: 800 } }],
      ['Handy', { ...devices['Pixel 7'] }]
    ].map(async ([n, o]) => {
      const T = (s, v, i) => ok(n + ' ' + s, v, i),
        x = await b.newContext(o),
        er = [];
      x.setDefaultTimeout(20000);
      let p = await x.newPage();
      p.on('pageerror', e => er.push(e.message));
      const own = { ...JSON.parse(JSON.stringify(D.defenses[2])), id: 'eigene', name: 'Eigene' },
        old = JSON.stringify({
          v: 2,
          plays: D.plays.slice(0, 2),
          defenses: [
            own,
            {
              ...JSON.parse(JSON.stringify(D.defenses.find(d => d.id === 'v_c2h'))),
              name: 'Mein Heavy',
              players: D.defenses
                .find(d => d.id === 'v_c2h')
                .players.map(q => {
                  const k = ['CL', 'SL', 'SR', 'CR'].indexOf(q.id),
                    z = [
                      [6, 5.5, 6.5, 4.5],
                      [19, 5.5, 6.5, 4.5],
                      [6.3, 14, 6.5, 5.5],
                      [18.7, 14, 6.5, 5.5]
                    ][k];
                  return k < 0 ? { ...q, x: 12.5 } : { ...q, zone: { x: z[0], y: z[1], rx: z[2], ry: z[3] } };
                })
            }
          ]
        });
      await p.goto(U);
      await p.waitForSelector('canvas');
      await p.waitForTimeout(700);
      await p.click('[data-t=ana]');
      const sel = await p.evaluate(() => [...document.querySelectorAll('[data-d]')].map(c => [c.dataset.d.slice(0, 2), c.checked]));
      T('Analyse: Vorlagen an, ältere Beispiele aus', sel.length === 16 && sel.every(([i, c]) => c === (i === 'v_')));
      await p.evaluate(
        v =>
          new Promise(r => {
            const o = indexedDB.open('flaglab');
            o.onsuccess = () => {
              const t = o.result.transaction('kv', 'readwrite'),
                k = t.objectStore('kv');
              k.put(JSON.parse(v), 'state');
              k.put(50, 'rev');
              t.oncomplete = () => {
                o.result.close();
                r();
              };
            };
          }),
        old
      );
      await p.reload();
      await p.waitForSelector('canvas');
      await p.waitForTimeout(400);
      await p.fill('#nm', 'gespeichert').catch(() => {});
      await p.waitForTimeout(900);
      let s = await p.evaluate(GET);
      T(
        'Vorlagen ergänzt, eigene bleibt',
        s.v === 3 &&
          s.defenses.length === 9 &&
          s.defenses[0].name === 'Eigene' &&
          JSON.stringify(s.defenses[0].players.map(q => [q.x, q.y, q.job, q.zone])) ===
            JSON.stringify(own.players.map(q => [q.x, q.y, q.job, q.zone])),
        s.defenses.length
      );
      T('eigene bleibt in der Analyse an', !(s.defOut || {}).eigene);
      T('Rotation gespeichert', s.defenses.find(d => d.id === 'v_c2h').rot === 'heavy');
      {
        const h = s.defenses.find(d => d.id === 'v_c2h'),
          w = D.defenses.find(d => d.id === 'v_c2h');
        T(
          'altes C2 Heavy auf neue Staffelung gebracht, Name bleibt',
          h.name === 'Mein Heavy' &&
            h.players.every(
              (q, i) => q.x === w.players[i].x && JSON.stringify(q.zone || null) === JSON.stringify(w.players[i].zone || null)
            ),
          h.players.map(q => (q.zone ? q.zone.y : 'B')).join(' ')
        );
      }
      await p.click('[data-t=book]').catch(() => {});
      await p.click('[data-t=def]');
      await p.waitForTimeout(200);
      const set = f => p.evaluate(f);
      await set(() => {
        for (const i of ['v_shell', 'v_dd']) {
          const e = document.querySelector('#' + i);
          e.checked = true;
          e.onchange();
        }
        const r = document.querySelector('#v_rot');
        r.value = 'light';
        r.onchange();
      });
      await p.waitForTimeout(900);
      await p.reload();
      await p.waitForSelector('canvas');
      await p.waitForTimeout(500);
      s = await p.evaluate(GET);
      const e = s.defenses[0];
      T('Schalter gespeichert', e.shell && e.dd && e.rot === 'light' && !e.fakeB, JSON.stringify([e.shell, e.dd, e.rot]));
      T('kein zweites Mal ergänzt', s.defenses.length === 9, s.defenses.length);
      T('keine Überbreite', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      T('keine Programmfehler', !er.length, er.join());
    })
  );
  await b.close();
  process.exit(process.exitCode || 0);
})().catch(e => {
  ok('Abbruch', false, e.message.slice(0, 300));
  process.exit(1);
});
