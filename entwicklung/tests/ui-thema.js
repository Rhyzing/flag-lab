/* node tests/ui-thema.js – Hell/Dunkel wechselt das Feld immer, auch mit hinterlegter Skizze */
const { chromium } = require('playwright'),
  path = require('path'),
  { ok } = require('./lib.js'),
  D = require('../src/plays.js'),
  fs = require('fs'),
  os = require('os'),
  U = 'file://' + path.resolve(__dirname, '../Flag-Lab-5v5.html');
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const [n, o] of [
    ['Handy', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ['PC', { viewport: { width: 1280, height: 800 } }]
  ]) {
    const p = await (await b.newContext(o)).newPage(),
      E = [];
    p.on('pageerror', e => E.push(e.message));
    p.on('dialog', d => d.accept());
    await p.goto(U);
    await p.waitForSelector('canvas');
    await p.waitForTimeout(500);
    const src = await p.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 500;
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 500, 500);
        g.fillStyle = '#0b5fd0';
        g.fillRect(0, 240, 500, 40);
        return c.toDataURL();
      }),
      pl = JSON.parse(JSON.stringify(D.plays.slice(0, 2)));
    pl[0].image = { src, x: 0, y: 24, w: 25, h: 25, op: 0.55 };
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
      { v: 3, plays: pl, defenses: D.defenses.slice(0, 2) }
    );
    await p.evaluate(() => {
      window.onbeforeunload = null;
    });
    await p.reload();
    await p.waitForSelector('canvas');
    await p.waitForTimeout(700);
    ok(n + ' Playbook mit Skizze geladen', !/nicht lesbar/.test(await p.evaluate(() => document.body.innerText)));
    const lum = () =>
        p.evaluate(() => {
          const c = [...document.querySelectorAll('canvas')].find(c => c.offsetWidth > 200),
            g = c.getContext('2d');
          let s = 0,
            k = 0;
          for (let x = 0.15; x < 0.9; x += 0.05)
            for (let y = 0.15; y < 0.9; y += 0.05) {
              const d = g.getImageData((c.width * x) | 0, (c.height * y) | 0, 1, 1).data;
              s += d[0] + d[1] + d[2];
              k += 3;
            }
          return Math.round(s / k);
        }),
      sw = m => p.evaluate(m => document.querySelector(`[data-mode=${m}]`).click(), m);
    for (const [w, i] of [
      ['mit Skizze', 0],
      ['ohne Skizze', 1]
    ]) {
      if (i) {
        await p.evaluate(n => {
          const e = [...document.querySelectorAll('.list button, .list li, select option')].find(e => e.textContent.trim().startsWith(n));
          if (e && e.tagName === 'OPTION') {
            e.parentNode.value = e.value;
            e.parentNode.onchange && e.parentNode.onchange({ target: e.parentNode });
          } else if (e) e.click();
        }, pl[1].name);
        await p.waitForTimeout(250);
      }
      const L = [];
      for (const m of ['light', 'dark', 'light', 'dark']) {
        await sw(m);
        await p.waitForTimeout(150);
        L.push(await lum());
      }
      ok(`${n} ${w}: hell hell, dunkel dunkel`, L[0] > 180 && L[2] > 180 && L[1] < 90 && L[3] < 90, L.join(' / '));
    }
    ok(n + ' keine Programmfehler', !E.length, E.join());
  }
  await b.close();
})();
