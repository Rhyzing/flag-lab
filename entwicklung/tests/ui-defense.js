/* node tests/ui-defense.js – Regeln und Häufigkeit im Editor, Mix nach Lage in Simulation und Analyse, Rub-Tabelle, Übernahme in alte Playbooks */
const { chromium } = require('playwright'),
  path = require('path'),
  { ok } = require('./lib.js'),
  D = require('../src/plays.js'),
  U = 'file://' + path.resolve(__dirname, process.env.F || '../Flag-Lab-5v5.html'),
  SH = process.env.SHOT;
const old = D.defenses.map(d => {
  const { match, banjo, calls, ...o } = JSON.parse(JSON.stringify(d));
  return o;
});
old.find(d => d.id === 'v_c3').players[1].x += 1;
const get = p =>
  p.evaluate(
    () =>
      new Promise(r => {
        const q = indexedDB.open('flaglab');
        q.onsuccess = () => {
          const g = q.result.transaction('kv').objectStore('kv').get('state');
          g.onsuccess = () => {
            q.result.close();
            r(g.result);
          };
        };
      })
  );
(async () => {
  const b = await chromium.launch();
  await Promise.all(
    [390, 1280].map(async w => {
      const p = await (
          await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w < 800, hasTouch: w < 800, deviceScaleFactor: SH ? 2 : 1 })
        ).newPage(),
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
        { v: 3, plays: D.plays, defenses: old, pick: { p: D.plays.find(q => /^Slant-Flat/.test(q.name)).id, d: 'v_c0' } }
      );
      await p.reload();
      await p.waitForSelector('canvas');
      await p.waitForTimeout(400);
      const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      await p.click('[data-t=sim]');
      await p.evaluate(
        ([a, b]) =>
          [
            ['#sp', a],
            ['#sd', b]
          ].forEach(([k, v]) => {
            const e = document.querySelector(k);
            e.value = v;
            e.dispatchEvent(new Event('change', { bubbles: true }));
          }),
        ['p_slantflat', 'v_c0']
      );
      await p.waitForTimeout(600);
      await p.waitForFunction(() => /Aus 1\.?000/.test(document.body.textContent), null, { timeout: 60000 });
      const rub = await p.evaluate(() => {
        const f = document.querySelector('[data-f=rub]');
        if (!f) return '';
        f.open = true;
        return f.textContent;
      });
      ok(w + ': Rubs gegen Mann mit Einschätzung', /für/.test(rub) && /riskant|Foul droht|legal/.test(rub), rub.slice(0, 90));
      ok(
        w + ': Zeilen normal hoch',
        await p.evaluate(() => [...document.querySelectorAll('[data-f=rub] tr')].every(r => r.offsetHeight < 80))
      );
      if (SH) {
        await p.locator('[data-f=rub]').scrollIntoViewIfNeeded();
        await p.screenshot({ path: `${SH}rub${w}.png` });
      }
      await p.evaluate(() => scrollTo(0, 0));
      await p.click('#sdv');
      await p.waitForSelector('[data-mix]');
      await p.waitForTimeout(500);
      ok(
        w + ': Mix beim Öffnen sichtbar',
        await p.evaluate(() => {
          const r = document.querySelector('[data-mix]').getBoundingClientRect();
          const v = [r.top, r.bottom, document.querySelector('[data-mix]').scrollWidth - r.width].map(Math.round);
          return v[0] > 0 && v[1] < innerHeight && v[2] <= 1 ? 1 : 0;
        })
      );
      if (SH) await p.screenshot({ path: `${SH}mix${w}.png` });
      await p.click('[data-mix]');
      await p.waitForFunction(() => /Aus 1\.?000/.test(document.body.textContent), null, { timeout: 60000 });
      ok(w + ': Mix gewählt', /Mix nach Lage/.test(await p.textContent('#sdv')));
      const t = await p.evaluate(() => {
        const f = document.querySelector('[data-f=pool]');
        f.open = true;
        return f.querySelectorAll('tr').length - 1;
      });
      ok(w + ': Anteile je Defense', t >= 7, t);
      ok(w + ': nichts zu breit', (await wide()) <= 1);
      if (SH) {
        await p.locator('[data-f=pool]').scrollIntoViewIfNeeded();
        await p.screenshot({ path: `${SH}pool${w}.png` });
      }
      await p.waitForTimeout(600);
      await p.reload();
      await p.waitForSelector('canvas');
      await p.waitForTimeout(400);
      let s = await get(p);
      const g = i => s.defenses.find(d => d.id === i);
      ok(w + ': Mix bleibt nach Neustart', s.pick.d === '_mix');
      ok(w + ': unveränderte Vorlagen bekommen die Regeln', g('v_c1').match && g('v_c1').calls.long === 1);
      ok(w + ': bearbeitete und eigene bleiben', !g('v_c3').match && !g('d_22').match);
      await p.click('[data-t=sim]');
      await p.waitForTimeout(400);
      await p.evaluate(() => document.querySelector('#eD') && document.querySelector('#eD').click());
      await p.waitForTimeout(400);
      const id = await p.evaluate(() => {
        const f = document.querySelector('[data-f=dab]');
        if (!f) return '';
        f.open = true;
        return 1;
      });
      ok(w + ': Editor offen', id);
      if (id) {
        await p.locator('[data-cl=goal]').selectOption('5', { force: true });
        await p.waitForTimeout(700);
        s = await get(p);
        ok(
          w + ': Häufigkeit gespeichert',
          s.defenses.some(d => d.calls && d.calls.goal === 5)
        );
        ok(w + ': nichts zu breit im Editor', (await wide()) <= 1);
        await p.locator('[data-cl=goal]').scrollIntoViewIfNeeded();
        if (SH) await p.screenshot({ path: `${SH}ed${w}.png` });
        await p.evaluate(() => {
          const m = document.querySelector('#v_match');
          if (m.checked) m.click();
        });
        await p.waitForTimeout(700);
        await p.reload();
        await p.waitForSelector('canvas');
        await p.waitForTimeout(700);
        s = await get(p);
        ok(
          w + ': ausgeschaltete Regel bleibt aus',
          s.defenses.some(d => d.calls && d.calls.goal === 5 && !d.match)
        );
      }
      await p.click('[data-t=sim]');
      await p.waitForFunction(() => document.querySelector('[data-f=qerr]'), null, { timeout: 60000 });
      const qe = await p.evaluate(() => {
        const f = document.querySelector('[data-f=qerr]');
        f.open = true;
        return f.querySelectorAll('tr').length;
      });
      ok(w + ': Tabelle Fehler des QB', qe >= 6, qe);
      ok(w + ': nichts zu breit mit Tabelle', (await wide()) <= 1);
      if (SH) {
        await p.locator('[data-f=qerr]').scrollIntoViewIfNeeded();
        await p.screenshot({ path: `${SH}qe${w}.png` });
      }
      await p.evaluate(() => {
        const s = document.querySelector('#qfl');
        s.value = 'perf';
        s.dispatchEvent(new Event('change'));
      });
      await p.waitForFunction(() => /Aus 1\.?000/.test(document.body.textContent), null, { timeout: 60000 });
      ok(
        w + ': Schalter QB fehlerfrei wirkt',
        await p.evaluate(
          () => !document.querySelector('[data-f=qerr]') && /Offense perfekt/.test(document.querySelector('.tags').textContent)
        )
      );
      await p.waitForTimeout(700);
      s = await get(p);
      ok(w + ': Schalter gespeichert', s.qfl === 'perf');
      await p.click('[data-t=ana]');
      await p.waitForTimeout(400);
      ok(
        w + ': Schalter in der Analyse',
        await p.evaluate(() => document.querySelector('#qfl') && document.querySelector('#qfl').value === 'perf')
      );
      ok(w + ': keine Programmfehler', !E.length, E.join(' | '));
    })
  );
  await b.close();
})().catch(e => {
  ok('Ablauf', false, e.message.slice(0, 300));
  process.exit(1);
});
