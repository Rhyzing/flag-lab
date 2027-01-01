/* node tests/ui-sim.js – Einstellungen im Sim: nichts läuft seitlich hinaus, auch mit langen Calls, eigener Mischung und großer Schrift; Zeitlupe lässt sich abschalten */
const { chromium } = require('playwright'),
  path = require('path'),
  { ok } = require('./lib.js'),
  D = require('../src/plays.js'),
  U = 'file://' + path.resolve(__dirname, process.env.F || '../Flag-Lab-5v5.html');
(async () => {
  const b = await chromium.launch(),
    c = JSON.parse(JSON.stringify(D.plays[0]));
  c.name = 'Ein Play mit einem wirklich langen Namen';
  c.players.find(q => q.id === 'Y').x = 10;
  c.players.find(q => q.id === 'Y').y = -4;
  c.paths = [
    {
      name: 'Snap direkt an Y, Fake zu QB, Pitch zurück an QB, danach Lauf oder Pass auf X',
      steps: [{ k: 'pitch', to: 'Y', opt: false, t: 0.4 }],
      fin: 'pass',
      snapTo: null
    }
  ];
  await Promise.all(
    [300, 360, 412, 1280].map(async w => {
      const p = await (await b.newContext({ viewport: { width: w, height: 840 }, isMobile: w < 800, hasTouch: w < 800 })).newPage(),
        E = [];
      p.on('pageerror', e => E.push(e.message));
      await p.goto(U);
      await p.waitForSelector('canvas');
      await p.waitForTimeout(400);
      await p.evaluate(
        v =>
          new Promise(r => {
            const q = indexedDB.open('flaglab');
            q.onsuccess = () => {
              const t = q.result.transaction('kv', 'readwrite');
              t.objectStore('kv').put(v, 'state');
              t.oncomplete = () => {
                q.result.close();
                r();
              };
            };
          }),
        { v: 3, plays: [c], defenses: D.defenses.slice(8, 10), react: { m: 'mix', mix: [25, 30, 30, 20] } }
      );
      await p.reload();
      await p.waitForSelector('canvas');
      await p.waitForTimeout(400);
      await p.click('[data-t=sim]');
      await p.waitForTimeout(300);
      await p.click('#simSet');
      await p.waitForTimeout(350);
      for (const z of [1, 1.3]) {
        if (z > 1)
          await p.addStyleTag({ content: '#set label,#set button,#set select,#set input,#set span,#set h3{font-size:21px!important}' });
        await p.waitForTimeout(100);
        const o = await p.evaluate(() => {
          const d = document.querySelector('#set'),
            R = d.getBoundingClientRect(),
            out = [];
          for (const e of d.querySelectorAll('*')) {
            const r = e.getBoundingClientRect();
            if (r.width && (r.right > R.right + 1 || r.left < R.left - 1))
              out.push(e.tagName + '#' + e.id + ' ' + e.textContent.slice(0, 24));
          }
          d.scrollLeft = 50;
          const s = d.scrollLeft;
          d.scrollLeft = 0;
          return { s, out, mix: d.querySelectorAll('[data-rx]').length, call: !!d.querySelector('#scl') };
        });
        ok(
          `${w} px${z > 1 ? ', große Schrift' : ''}: nicht seitlich verschiebbar`,
          !o.s && !o.out.length && o.mix === 4 && o.call,
          JSON.stringify(o).slice(0, 200)
        );
        if (process.env.S) await p.screenshot({ path: `/tmp/us${w}_${z}.png` });
      }
      const slo = p.locator('#slo');
      if (await slo.count()) {
        ok(w + ' px: Zeitlupe zuerst an', await slo.isChecked());
        await slo.evaluate(e => e.click());
        await p.reload();
        await p.waitForSelector('canvas');
        await p.waitForTimeout(300);
        await p.click('[data-t=sim]');
        await p.waitForTimeout(300);
        await p.click('#simSet');
        ok(w + ' px: bleibt nach Neustart aus', !(await p.locator('#slo').isChecked()));
      } else ok(w + ' px: Schalter für Zeitlupe', false);
      ok(w + ' px: keine Programmfehler', !E.length, E.join());
    })
  );
  await b.close();
})();
