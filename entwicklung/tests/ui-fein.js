/* node tests/ui-fein.js – Einordnung nach Punktwert, Badge, Strafweite, freie Feldfläche, Aktionen-Menü, Zeiten im Kader */
const { chromium, devices } = require('playwright'),
  path = require('path'),
  { ok } = require('./lib.js'),
  E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  U = 'file://' + path.resolve(__dirname, '../Flag-Lab-5v5.html');
let n = 0,
  bad = 0;
for (const p of D.plays)
  for (const d of D.defenses)
    for (let s = 0; s < 25; s++) {
      const r = E.simulate(p, d, { yard: 5, down: 1 }, null, E.seedOf(s), true);
      if (r.type !== 'pen') continue;
      n++;
      const l = r.log.find(l => /yd zurück/.test(l.m));
      if (!l || !l.m.includes((-r.yards).toFixed(0) + ' yd zurück')) bad++;
    }
ok('Strafweite im Ablauf = Einblendung', n > 5 && !bad, `${n} Strafen, ${bad} abweichend`);
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    [
      ['PC', { viewport: { width: 1366, height: 800 } }],
      ['Handy', { ...devices['Pixel 7'] }],
      ['schmal', { viewport: { width: 320, height: 640 } }]
    ].map(async ([n, o]) => {
      const T = (s, v, i) => ok(n + ' ' + s, v, i),
        p = await (await b.newContext(o)).newPage(),
        er = [];
      p.setDefaultTimeout(40000);
      p.on('pageerror', e => er.push(e.message));
      const box = s => p.locator(s).boundingBox(),
        hit = (a, c) => a && c && a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height - 0.5 && c.y < a.y + a.height - 0.5;
      await p.goto(U);
      await p.waitForSelector('canvas');
      const names = () => p.$$eval('.list button', l => l.length);
      if (n === 'PC') {
        const f = await box('#fq'),
          s = await box('.sh');
        T('Suche nutzt die Breite', f.width > s.width - 30, Math.round(f.width));
        T('Aktionen zu', await p.locator('#dup').isHidden());
        await p.click('#act');
        T('Aktionen offen', await p.locator('#scan').isVisible());
        await p.click('canvas', { position: { x: 5, y: 300 } });
        T('Klick daneben schließt', await p.locator('#dup').isHidden());
        const a = await names();
        await p.click('#act');
        await p.click('#dup');
        T('Kopie über das Menü', (await names()) === a + 1);
        await p.click('#act');
        await p.click('#del');
        T('Löschen über das Menü', (await names()) === a);
      } else {
        await p.click('#mo');
        T(
          'Aktionen unter ⋯',
          (await p.locator('#dup').isVisible()) && (await p.locator('#scan').isVisible()) && (await p.locator('#act').isHidden())
        );
        await p.click('#mo');
      }
      await p.click('[data-t=sim]');
      await p.waitForSelector('#sc');
      T('Leiste verdeckt das Feld nicht', !hit(await box('.tl'), await box('.cv')) && (await p.locator('.cv .tags').count()) === 0);
      await p.waitForFunction(() => !document.querySelector('#bn').hidden);
      const g = await box('#bn');
      await p.waitForFunction(() => document.querySelector('#bn').classList.contains('rest'));
      await p.waitForTimeout(500);
      const h = await box('#bn'),
        c = await box('.cv');
      T(
        'Einblendung wird zum Badge',
        h.width * h.height < 0.06 * c.width * c.height && h.height < 45 && h.height < g.height / 2,
        `${Math.round(h.width)}×${Math.round(h.height)}`
      );
      await p.click('#simSet');
      const r = await p.$('#flw');
      await p.evaluate(() => {
        const e = document.querySelector('#flw');
        e.value = 'perf';
        e.onchange({ target: e });
      });
      await p.waitForTimeout(200);
      T('Einstellungen stehen neben dem Feld', (await p.locator('.tags').count()) === 1 && !hit(await box('.tags'), await box('.cv')));
      await p.evaluate(() => document.querySelector('#set').close());
      await p.click('[data-t=ana]');
      await p.evaluate(() => {
        const e = document.querySelector('#aN');
        e.value = '200';
        e.dispatchEvent(new Event('change'));
      });
      await p.click('#aGo');
      await p.waitForSelector('.hm', { timeout: 150000 });
      T('Einordnung nennt den Punktwert', /Einordnung nach Punktwert/.test(await p.locator('#asum').innerText()));
      const v = await p.$$eval('.hm tr[data-rn] .pw', l => l.map(e => e.textContent));
      T('Punktwert an jedem Play', v.length >= 19 && v.every(x => /^[+-−]?\d+,\d\d$/.test(x)), v[0]);
      await p.click('[data-t=team]');
      const z = async (k, x) => {
          const e = p.locator(`[data-z=${k}][data-i=Q]`);
          await e.fill(x);
          await e.blur();
        },
        val = () => p.evaluate(() => ['t20', 't10'].map(z => document.querySelector(`[data-z=${z}][data-i=Q]`).value));
      await z('t20', '2,70');
      await z('t10', '3.6');
      await z('t10', '99');
      await p.waitForTimeout(700);
      await p.reload();
      await p.waitForSelector('canvas');
      await p.click('[data-t=team]');
      T('Zeiten gespeichert, Unsinn abgelehnt', (await val()).join() === '2,70,3,60', (await val()).join(' '));
      await p.fill('[data-s=off][data-i=Q][data-k=speed]', '60');
      await p.locator('[data-s=off][data-i=Q][data-k=speed]').blur();
      T('Regler löscht die Zeit', (await val())[0] === '');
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
