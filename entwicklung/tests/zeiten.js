/* node tests/zeiten.js – Sollwerte: Druck im Schnitt 2,5 s, Entscheidung spätestens nach 4 s; Konstanten vollständig und als nicht geeicht markiert */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  KO = require('../src/konstanten.js'),
  L = require('./lib.js'),
  fs = require('fs');
exports.job = ([i, hold]) => {
  KO.reset();
  if (hold) Object.assign(KO.K, { qThr: 99, qThrMin: 99, qThrFade: 0, qPress: 0 });
  const T = [],
    W = [];
  let late = 0,
    n = 0;
  for (const d of D.defenses.filter(d => (hold ? d.id.startsWith('v_') : 1)))
    for (let s = 0; s < 25; s++) {
      const r = E.simulate({ ...D.plays[i], moves: true }, d, { yard: 5, down: 1 }, null, E.seedOf(s), true),
        b = r.meta.findIndex(m => m.side === 'd' && m.id === 'B'),
        q = r.meta.findIndex(m => m.side === 'o' && m.id === 'Q'),
        F = r.frames.filter(f => f.ph !== 'pre');
      n++;
      if (b >= 0) {
        const f = F.find(f => f.ph === 'live' && Math.hypot(f.p[b][0] - f.p[q][0], f.p[b][1] - f.p[q][1]) < 2);
        if (f) T.push(f.t);
      }
      let own = 0,
        h = null,
        w = 0;
      for (const f of F) {
        if (f.ph !== 'live') {
          if (f.ph === 'air' || f.ph === 'run') break;
          continue;
        }
        if (f.h && f.h !== h) {
          h = f.h;
          own = f.t;
        }
        w = Math.max(w, f.t - own);
      }
      W.push(w);
      if (w > 4.11) late++;
    }
  KO.reset();
  return { T, W, late, n };
};
if (L.isMain)
  (async () => {
    const P = D.plays.map((_, i) => i),
      O = await L.map(
        __filename,
        P.filter(i => i < 10)
          .map(i => [i, true])
          .concat(P.map(i => [i, false]))
      ),
      avg = a => a.reduce((s, v) => s + v, 0) / a.length,
      H = O.slice(0, 10).flatMap(o => o.T),
      G = O.slice(10);
    L.ok('Druck im Schnitt 2,5 s (Blitzer unter 2 yd, wenn der QB hält)', Math.abs(avg(H) - 2.5) < 0.1, avg(H).toFixed(2) + ' s');
    const W = G.flatMap(o => o.W);
    L.ok(
      'Entscheidung spätestens nach 4 s',
      !G.concat(O.slice(0, 10)).some(o => o.late),
      `längste ${Math.max(...W).toFixed(2)} s, Schnitt ${avg(W).toFixed(2)} s, ${W.length} Versuche`
    );
    const src = fs.readFileSync(__dirname + '/../src/engine.js', 'utf8'),
      ks = fs.readFileSync(__dirname + '/../src/konstanten.js', 'utf8'),
      used = new Set([...src.matchAll(/\bK\.(\w+)/g)].map(m => m[1])),
      names = Object.keys(KO.DEF),
      miss = [...used].filter(k => !names.includes(k)),
      dead = names.filter(k => !used.has(k));
    L.ok('als nicht geeicht markiert', /NICHT GEEICHT/.test(ks));
    L.ok('jede benutzte Konstante steht in der Datei', !miss.length, miss.join());
    L.ok('keine unbenutzte Konstante', !dead.length, dead.join());
    L.ok(
      'jede hat eine Erklärung',
      names.every(k => KO.DEF[k][1]),
      names.length + ' Konstanten'
    );
  })();
