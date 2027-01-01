/* node tests/ui-statistik.js – Anzeige der Statistik in Sim und Analyse */
const { chromium, devices } = require('playwright'),
  path = require('path'),
  { ok } = require('./lib.js'),
  U = 'file://' + path.resolve(__dirname, '../Flag-Lab-5v5.html');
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
      const T = (s, v, i) => ok(n + ' ' + s, v, i),
        set = (s, v) =>
          p.evaluate(
            ([s, v]) => {
              const e = document.querySelector(s);
              e.value = v;
              e.dispatchEvent(new Event('change'));
            },
            [s, v]
          );
      await p.click('[data-t=sim]');
      T('Einzelbeispiel gekennzeichnet', /Einzelbeispiel/.test(await p.locator('.tl').textContent()));
      await p.waitForSelector('.cnt');
      const c0 = await p.locator('.cnt').textContent();
      T('Zwischenstand', /Zwischenstand nach/.test(c0), c0);
      await p.waitForFunction(() => /1000 Läufen, der Ablauf/.test(document.querySelector('.cnt').textContent));
      const S = await p.locator('#q .stats').innerText();
      T('Unschärfe an Erfolg und Yards', /Erfolg ±\d+ Punkte/i.test(S) && /Yards pro Play ±\d,\d/i.test(S), S.replace(/\s+/g, ' '));
      await p.click('[data-t=ana]');
      T('Standard Schnell-Analyse', (await p.inputValue('#aN')) === 'fav');
      await p.evaluate(() => {
        document.querySelectorAll('[data-o],[data-d]').forEach((c, i) => {
          const an = c.dataset.o ? i <= 3 : [Defaults.defenses[0].id, Defaults.defenses[2].id].includes(c.dataset.d);
          if (c.checked !== an) c.click();
        });
      });
      await p.click('#aGo');
      await p.waitForSelector('#live h3');
      await p.waitForSelector('[data-c="0,0"]');
      await p.click('[data-c="0,0"]');
      const A = await p.locator('#det .stats').innerText();
      T('Analyse und Sim nennen dieselben Werte', A.replace(/\s+/g, ' ') === S.replace(/\s+/g, ' '), A.replace(/\s+/g, ' '));
      const cells = await p.locator('td.c').allTextContents();
      await set('#aM', 'int');
      const it = await p.locator('td.c').allTextContents();
      T(
        'keine „0 %“, wo etwas vorkam',
        !/(?<![\d,])0 %/.test(it.filter(t => t !== '0 %').join('|')) && cells.length === it.length,
        it.slice(0, 8).join(' | ')
      );
      T('keine Überbreite', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      T('keine Programmfehler', !er.length, er.join());
      await x.close();
    })
  );
  await b.close();
})().catch(e => {
  ok('Abbruch', false, e.message.slice(0, 300));
  process.exit(1);
});
