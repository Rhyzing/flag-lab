/* node tests/passwerte.js – Zielbereiche für Completion und INT, Profil nach Tiefe, Seitenlinie, gute gegen schlechte Plays, Punkte je Drive */
const KO = require('../src/konstanten.js'),
  E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  L = require('./lib.js'),
  V = D.defenses.filter(d => d.id.startsWith('v_')),
  N = 120;
exports.job = i => {
  const B = [0, 1, 2, 3].map(() => ({ a: 0, c: 0, i: 0 })),
    o = { B, att: 0, c: 0, i: 0, out: 0, s: [0, 0], n: [0, 0], far: 0 };
  for (const d of V)
    for (let s = 0; s < N; s++) {
      const rec = s < 30,
        r = E.simulate({ ...D.plays[i], moves: true }, d, { yard: 5, down: 1 }, null, E.seedOf(s + i * 1000), rec);
      o.s[s % 2] += r.success;
      o.n[s % 2]++;
      if (r.thrownAway) o.att++;
      if (!r.target) continue;
      o.att++;
      const c = r.type === 'gain',
        x = r.type === 'int';
      o.c += c;
      o.i += x;
      if (r.why === 'oob') o.out++;
      if (rec) {
        const m = r.log.find(l => /^Wurf auf/.test(l.m)).m.match(/\((-?\d+) yd/),
          y = +m[1],
          b = B[y < 5 ? 0 : y < 10 ? 1 : y < 20 ? 2 : 3];
        b.a++;
        b.c += c;
        b.i += x;
        const f = r.frames[r.frames.length - 1],
          k = r.meta.findIndex(q => q.side === 'o' && q.id === r.target);
        if (r.why === 'oob' && (f.p[k][0] < -1 || f.p[k][0] > 26)) o.far++;
      }
    }
  return o;
};
if (L.isMain)
  (async () => {
    const ok = L.ok,
      O = await L.map(
        __filename,
        D.plays.map((_, i) => i)
      ),
      S = k => O.reduce((a, o) => a + o[k], 0),
      pc = (a, b) => ((a / b) * 100).toFixed(1) + ' %',
      B = [0, 1, 2, 3].map(j => ({
        a: O.reduce((t, o) => t + o.B[j].a, 0),
        c: O.reduce((t, o) => t + o.B[j].c, 0),
        i: O.reduce((t, o) => t + o.B[j].i, 0)
      })),
      q = B.map(b => b.c / b.a),
      comp = S('c') / S('att'),
      int = S('i') / S('att');
    ok('Completion 65–75 %', comp > 0.64 && comp < 0.76, pc(S('c'), S('att')));
    ok('INT 2–4 % je Pass', int > 0.02 && int < 0.04, pc(S('i'), S('att')));
    ok('je tiefer, desto seltener gefangen', q[0] > q[2] && q[1] > q[2] && q[2] > q[3] + 0.1, B.map(b => pc(b.c, b.a)).join(' → '));
    ok('tiefe Bälle sind riskanter', B[3].i / B[3].a > B[1].i / B[1].a, B.map(b => pc(b.i, b.a)).join(' → '));
    ok('selten im Aus', S('out') / S('att') < 0.045, pc(S('out'), S('att')));
    ok('Receiver läuft beim Fang nicht weit ins Aus', S('far') <= 3, S('far'));
    /* Plays nach der einen Hälfte der Läufe sortieren, mit der anderen prüfen */
    const R = O.slice().sort((a, b) => b.s[0] / b.n[0] - a.s[0] / a.n[0]),
      m = l => (l.reduce((t, o) => t + o.s[1] / o.n[1], 0) / l.length) * 100,
      g = m(R.slice(0, 5)),
      w = m(R.slice(-5));
    ok('gute und schlechte Plays klar getrennt', g - w > 15, `${g.toFixed(0)} % gegen ${w.toFixed(0)} %`);
    ok(
      'jede Konstante hat eine Herkunft',
      Object.keys(KO.SRC).every(k => KO.DEF[k]) && Object.keys(KO.DEF).every(k => KO.src(k).length === 2)
    );
    const t = require('child_process')
        .execFileSync('node', [__dirname + '/../tools/drives.js', '-', '4000'])
        .toString(),
      td = +t.match(/TD [\d.]+ \/ ([\d.]+)/)[1],
      it = +t.match(/INT [\d.]+ \/ ([\d.]+)/)[1];
    ok('8 Drives: TD nahe Richtwert 4,5', td > 3.5 && td < 5.5, td);
    ok('8 Drives: INT nahe Richtwert 1,09', it > 0.8 && it < 1.5, it);
  })();
