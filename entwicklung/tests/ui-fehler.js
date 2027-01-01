/* node tests/ui-fehler.js [ordner] – Speichern, Sim-Auswahl, Versuch ansehen, Service Worker. Mit ordner = ältere Web-Fassung zum Vergleich */
const { chromium } = require('playwright'),
  http = require('http'),
  fs = require('fs'),
  path = require('path'),
  { ok } = require('./lib.js'),
  DIR = path.resolve(process.argv[2] || __dirname + '/../github-pages');
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0].replace(/^\/lab\//, ''),
    T = { html: 'text/html', js: 'text/javascript', png: 'image/png' };
  if (u === 'andere.html') {
    r.writeHead(200, { 'content-type': 'text/html' });
    return r.end('<title>Andere Seite</title>fremd');
  }
  const f = path.join(DIR, u || 'index.html');
  if (!fs.existsSync(f)) {
    r.writeHead(404);
    return r.end();
  }
  r.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'text/plain' });
  r.end(fs.readFileSync(f));
});
const DBGET = k =>
  new Promise(r => {
    const o = indexedDB.open('flaglab');
    o.onsuccess = () => {
      const q = o.result.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => {
        o.result.close();
        r(q.result);
      };
    };
  });
(async () => {
  await new Promise(r => srv.listen(0, r));
  const U = `http://localhost:${srv.address().port}/lab/`,
    b = await chromium.launch(),
    errs = [];
  const neu = async sw => {
      const x = await b.newContext({ viewport: { width: 1366, height: 800 }, serviceWorkers: sw ? 'allow' : 'block' });
      x.setDefaultTimeout(20000);
      x.on('weberror', e => errs.push(e.error().message));
      return x;
    },
    auf = async x => {
      const p = await x.newPage();
      await p.goto(U);
      await p.waitForSelector('canvas');
      return p;
    },
    simP = p => p.locator('#sov b').textContent();
  const A = async () => {
    const x = await neu();
    let p = await auf(x);
    /* Schließen direkt nach der Eingabe */
    await p.fill('#nm', 'Sofort zu');
    await p.close({ runBeforeUnload: true });
    p = await auf(x);
    ok('Schließen direkt nach Eingabe', (await p.inputValue('#nm')) === 'Sofort zu');
    /* Datenbank nimmt beim Schließen nichts an */
    await p.evaluate(() => {
      IDBDatabase.prototype.transaction = () => {
        throw Error('voll');
      };
    });
    await p.fill('#nm', 'DB streikt');
    await p.waitForTimeout(500);
    await p.close({ runBeforeUnload: true });
    p = await auf(x);
    ok('Datenbank fällt aus, Stand bleibt', (await p.inputValue('#nm')) === 'DB streikt', await p.inputValue('#nm'));
    await p.waitForTimeout(400);
    ok('… und liegt wieder in der Datenbank', (await p.evaluate(DBGET, 'state')).plays[0].name === 'DB streikt');
    /* Sim-Auswahl nach Neuladen */
    await p.click('[data-t=sim]');
    await p.evaluate(() => {
      for (const [i, n] of [
        ['#sp', 5],
        ['#sd', 3]
      ]) {
        const s = document.querySelector(i);
        s.selectedIndex = n;
        s.dispatchEvent(new Event('change'));
      }
    });
    const v = [await simP(p), await p.locator('#sdv b').textContent()];
    await p.waitForTimeout(500);
    await p.reload();
    await p.waitForSelector('canvas');
    const pk = await p.evaluate(DBGET, 'state');
    ok('Sim-Auswahl gespeichert', pk.pick && pk.plays.find(q => q.id === pk.pick.p).name === v[0], v.join(' / '));
    await p.evaluate(() => 0);
    await p.click('[data-t=team]');
    await p.click('[data-t=sim]');
    ok('Sim-Auswahl nach Neuladen', (await simP(p)) === v[0] && (await p.locator('#sdv b').textContent()) === v[1], await simP(p));
    await x.close();
  };
  const B = async () => {
    /* zwei Fenster: keiner der beiden Stände geht verloren */
    const x = await neu(),
      p = await auf(x),
      q = await auf(x);
    await p.fill('#nm', 'Fenster 1');
    await p.waitForTimeout(600);
    await q.fill('#nm', 'Fenster 2');
    await q.close({ runBeforeUnload: true });
    const r = await auf(x);
    await r.waitForTimeout(500);
    const s = [(await r.evaluate(DBGET, 'state')).plays[0].name, ((await r.evaluate(DBGET, 'backup')) || { plays: [{}] }).plays[0].name];
    ok('zwei Fenster, eins wird geschlossen: beide Stände da', s.includes('Fenster 1') && s.includes('Fenster 2'), s.join(' / '));
    const w = await auf(x);
    await r.fill('#nm', 'Eins neu');
    await r.waitForTimeout(600);
    await w.fill('#nm', 'Zwei neu');
    await w.waitForSelector('#dlg[open]');
    await w.click('#dlg [data-c]');
    await w.waitForTimeout(600);
    const z = [(await w.evaluate(DBGET, 'state')).plays[0].name, ((await w.evaluate(DBGET, 'backup')) || { plays: [{}] }).plays[0].name];
    ok('Rückfrage: der andere Stand wird aufgehoben', z[0] === 'Zwei neu' && z[1] === 'Eins neu', z.join(' / '));
    await x.close();
  };
  const C = async () => {
    /* Bester/Schlechtester Versuch aus der Analyse */
    const x = await neu(),
      p = await auf(x);
    await p.evaluate(DBGET, 'state');
    await p.click('[data-t=ana]');
    const set = (s, v) =>
      p.evaluate(
        ([s, v]) => {
          const e = document.querySelector(s);
          e.value = v;
          e.dispatchEvent(new Event('change'));
        },
        [s, v]
      );
    await set('#mvs', '0');
    await set('#sY', '40');
    await set('#sD', '3');
    await set('#aN', '200');
    await p.click('#aGo');
    await p.waitForSelector('.mx td[data-c], [data-c]', { timeout: 60000 });
    for (const [n, t] of [
      ['Bester', 'best'],
      ['Schlechtester', 'worst']
    ]) {
      await p.click('[data-c="2,1"]');
      await p.waitForSelector('#det .watch');
      /* danach in der Sim alles verstellen */ await p.click('[data-t=sim]');
      await p.click('#simSet');
      await set('#mvs', '1');
      await set('#sY', '10');
      await set('#sD', '1');
      await set('#flw', 'perf');
      await p.click('#setX').catch(() => {});
      await p.click('[data-t=ana]');
      if (!(await p.locator('#det .watch').count())) await p.click('[data-c="2,1"]');
      const y = await p.locator('#det .watch button', { hasText: n }).getAttribute('data-seed');
      await p.locator('#det .watch button', { hasText: n }).click();
      await p.waitForSelector('#l3');
      const l3 = await p.locator('#l3').textContent(),
        tg = await p
          .locator('.tags')
          .textContent()
          .catch(() => '');
      ok(
        `${n} Versuch übernimmt alle Einstellungen`,
        /3rd/.test(l3) && /gegnerische 10/.test(l3) && /ohne Moves/.test(tg) && !/fehlerfrei/.test(tg),
        l3 + ' | ' + tg + ' | Seed ' + y
      );
      await p.click('[data-t=ana]');
    }
    await x.close();
  };
  const S = async () => {
    const x = await neu(true),
      p = await auf(x);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForTimeout(700);
    await p.goto(U + 'andere.html');
    ok('andere Seite bleibt sie selbst', (await p.title()) === 'Andere Seite', await p.title());
    await p.waitForTimeout(500);
    await p.goto(U);
    await p.waitForTimeout(500);
    ok('Startseite nicht überschrieben', (await p.title()) === 'Flag Lab 5v5', await p.title());
    const k = await p.evaluate(async () => {
      const o = [];
      for (const n of await caches.keys())
        for (const r of await (await caches.open(n)).keys()) o.push(new URL(r.url).pathname.replace('/lab/', ''));
      return o;
    });
    ok('nur eigene Dateien im Speicher', !k.includes('andere.html'), k.join(' '));
    await x.close();
  };
  const run = (n, f) => f().catch(e => ok(n, false, e.message.split('\n')[0]));
  await Promise.all([run('Speichern', A), run('Zwei Fenster', B), run('Versuch', C), run('Service Worker', S)]);
  ok('keine Programmfehler', !errs.length, errs.join());
  await b.close();
  srv.close();
})();
