/* node tools/drives.js [Playbook.json] [Anzahl Drives] [Konstanten als JSON]
   Plausibilitätsprobe: ganze Drives ab der eigenen 5, Plays und Defense-Vorlagen zufällig gemischt. Ausgabe je Drive und hochgerechnet auf ein Spiel. */
const KO = require('../src/konstanten.js'),
  E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  fs = require('fs'),
  { Worker, isMainThread, parentPort, workerData: w } = require('worker_threads');
const A = isMainThread ? process.argv.slice(2) : w.A,
  N = +A[1] || 4000,
  P = A[0] && A[0] !== '-' ? JSON.parse(fs.readFileSync(A[0])).plays : D.plays,
  V = D.defenses.filter(d => d.id.startsWith('v_')),
  T = 4;
if (!isMainThread) {
  Object.assign(KO.K, JSON.parse(A[2] || '{}'));
  const o = { drives: 0, td: 0, int: 0, downs: 0, safety: 0, plays: 0, att: 0, half: 0 };
  let z = w.i * 1e6 + 17;
  const rnd = () => {
    z = (z * 1103515245 + 12345) & 0x7fffffff;
    return z / 0x7fffffff;
  };
  for (let k = w.i; k < N; k += T) {
    let yard = 5,
      down = 1,
      half = false;
    o.drives++;
    for (let g = 0; g < 30; g++) {
      const r = E.simulate(
        { ...P[Math.floor(rnd() * P.length)], moves: true },
        V[Math.floor(rnd() * V.length)],
        { yard: Math.round(yard), down },
        null,
        Math.floor(rnd() * 2e9)
      );
      o.plays++;
      if (r.target || r.thrownAway) o.att++;
      if (r.type === 'int') {
        o.int++;
        break;
      }
      if (r.td) {
        o.td++;
        break;
      }
      if (r.safety) {
        o.safety++;
        break;
      }
      yard = Math.max(1, Math.min(49, yard + r.yards));
      if (r.type === 'pen') continue;
      if (!half && yard >= 25) {
        half = true;
        o.half++;
        down = 1;
      } else if (++down > 4) {
        o.downs++;
        break;
      }
    }
  }
  parentPort.postMessage(o);
} else {
  const L = [];
  for (let i = 0; i < T; i++)
    new Worker(__filename, { workerData: { A, i } })
      .on('error', e => {
        throw e;
      })
      .on('message', m => {
        L.push(m);
        if (L.length < T) return;
        const s = k => L.reduce((a, o) => a + o[k], 0),
          n = s('drives'),
          p = k => ((s(k) / n) * 100).toFixed(1) + ' %';
        console.log(
          `${n} Drives: TD ${p('td')}, INT ${p('int')}, Ballverlust nach Downs ${p('downs')}, Safety ${p('safety')}, Mittellinie erreicht ${p('half')}, ${(s('plays') / n).toFixed(1)} Plays und ${(s('att') / n).toFixed(1)} Pässe je Drive, INT je Pass ${((s('int') / s('att')) * 100).toFixed(2)} %`
        );
        console.log(
          'Hochgerechnet je Spiel (Annahme 7 / 8 / 9 Drives): TD ' +
            [7, 8, 9].map(d => ((s('td') / n) * d).toFixed(1)).join(' / ') +
            ', INT ' +
            [7, 8, 9].map(d => ((s('int') / n) * d).toFixed(2)).join(' / ') +
            '. Liga 2026 im Mittel: 4,5 TD, 1,09 INT.'
        );
      });
}
