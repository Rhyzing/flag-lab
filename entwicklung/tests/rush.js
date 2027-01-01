/* node tests/rush.js – Wegerecht, Platzrecht des Centers, Abschirmen */
const E = require('../src/engine.js'),
  D = require('../src/plays.js'),
  { ok } = require('./lib.js'),
  KO = require('../src/konstanten.js'),
  sit = { yard: 5, down: 1 },
  c = o => JSON.parse(JSON.stringify(o)),
  N = 150;
const smash = c(D.plays[1]),
  d0 = c(D.defenses[0]),
  ru = d0.players.find(q => q.job === 'rush');
ru.x = 12.5;
ru.y = 7.3;
const dx = (p, d, f, n = N) => {
    for (let s = 0; s < n; s++) f(E.simulate(p, d, sit, null, E.seedOf(s), true));
  },
  has = (r, re) => r.log.some(l => re.test(l.m));
const at = r => {
    const i = Object.fromEntries(r.meta.map((m, k) => [m.side + m.id, k])),
      F = r.frames.filter(f => f.ph !== 'pre');
    return { F, i, r };
  },
  deep = r => {
    const { F, i } = at(r),
      f = F.find(f => f.ph === 'live' && f.p[i['d' + ru.id]][1] < -2);
    return f ? f.t : null;
  },
  avg = a => a.reduce((q, v) => q + v, 0) / a.length;
/* gerade Linie, solange der QB steht: Abstand des Blitzers von der Geraden zum Snap-Punkt */
const quiet = c(smash);
quiet.players.forEach(q => {
  q.read = 0;
  if (q.id !== 'C') return;
  q.route = [{ x: 20, y: 0.5 }];
});
quiet.players.find(q => q.id === 'X').read = 1;
let off = 0,
  k = 0;
dx(quiet, d0, r => {
  const { F, i } = at(r),
    s = F[0].p[i['d' + ru.id]],
    q = F[0].p[i.oQ],
    L = Math.hypot(q[0] - s[0], q[1] - s[1]);
  for (const f of F.filter(f => f.t < 1 && f.ph === 'live')) {
    const a = f.p[i['d' + ru.id]];
    off = Math.max(off, Math.abs((a[0] - s[0]) * (q[1] - s[1]) - (a[1] - s[1]) * (q[0] - s[0])) / L);
    k++;
  }
});
ok('Blitzer läuft gerade auf den Snap-Punkt', off < 0.25 && k > 500, `größte Abweichung ${off.toFixed(2)} yd`);
/* Center geht aus der Bahn, wenn er nicht per Call stehen bleibt */
/* langes Play: X bricht erst spät frei, damit der Blitzer in jedem Versuch bis zum Center kommt; der Center startet in dessen Bahn */
const wait = q => {
  const p = c(q);
  p.players.forEach(z => {
    z.read = z.id === 'X' ? 1 : 0;
  });
  const x = p.players.find(z => z.id === 'X');
  x.route = [{ x: 3, y: 1 }];
  x.delay = 2.2;
  const k = p.players.find(z => z.id === 'C');
  k.route = [{ x: 12.5, y: 9 }];
  return p;
};
let fr = 0,
  fo = 0,
  col = 0;
dx(wait(smash), d0, r => {
  if (has(r, /C hält die Bahn/)) fr++;
  if (r.foul === 'C') fo++;
  const { F, i } = at(r);
  if (
    F.some(
      f => f.ph === 'live' && f.t < 1.6 && Math.hypot(f.p[i.oC][0] - f.p[i['d' + ru.id]][0], f.p[i.oC][1] - f.p[i['d' + ru.id]][1]) < 0.6
    )
  )
    col++;
});
ok('Center räumt die Bahn', fr > N * 0.6, `${fr} von ${N}, Strafen ${fo}, zu nah ${col}`);
ok('Abschirmen selten, aber möglich', fo > 0 && fo < N * 0.15, fo);
/* Center im Snap-Stance: Blitzer muss außen herum und verliert Zeit und Wegerecht, keine Strafe */
const st = wait(smash);
st.players.find(q => q.id === 'C').stance = true;
let ar = 0,
  fast = 0,
  f2 = 0,
  mv = 0;
const t1 = [],
  t2 = [];
dx(st, d0, r => {
  if (r.tThrow && r.tThrow < 2)
    fast++; // Ball ist weg, bevor der Blitzer beim Center ist
  else if (has(r, /muss um C herum und verliert/)) ar++;
  if (r.foul === 'C') f2++;
  const { F, i } = at(r),
    a = F[0].p[i.oC],
    b = F.filter(f => f.ph === 'live').pop().p[i.oC];
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.1) mv++;
});
ok('stehender Center: Blitzer muss herum', ar > (N - fast) * 0.9, `${ar} von ${N - fast}`);
ok('stehender Center schirmt nie ab', !f2);
ok('Center bewegt sich nicht', !mv);
const gone = wait(smash);
gone.players.find(q => q.id === 'C').route = [{ x: 20, y: 0.5 }];
dx(st, d0, r => {
  const t = deep(r);
  if (t) t1.push(t);
});
dx(gone, d0, r => {
  const t = deep(r);
  if (t) t2.push(t);
});
ok('der Umweg kostet Zeit', avg(t1) > avg(t2) + 0.05 && avg(t1) < avg(t2) + 0.6, `${avg(t1).toFixed(2)} s statt ${avg(t2).toFixed(2)} s`);
/* ein Schritt beendet das Platzrecht: mit Startverzögerung geht der Center danach los und muss wieder ausweichen */
const s1 = c(st);
s1.players.find(q => q.id === 'C').delay = 0.3;
let st2 = 0;
dx(s1, d0, r => {
  const { F, i } = at(r),
    a = F[0].p[i.oC],
    b = F.filter(f => f.ph === 'live').pop().p[i.oC];
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5) st2++;
});
ok('nach der Verzögerung läuft der Center los', st2 > N * 0.8, st2);
/* ohne gehobene Hand oder näher als 7 yd kein Wegerecht */
const nh = c(d0);
nh.players.find(q => q.job === 'rush').hand = false;
let w = 0;
dx(smash, nh, r => {
  if ((r.foul === 'C' && has(r, /gegen den Blitzer/)) || has(r, /Bahn von/)) w++;
});
ok('ohne Handzeichen kein Wegerecht', !w, w);
let pen = 0,
  dec = 0,
  wrong = 0,
  late = 0;
KO.K.yieldP = 0;
for (const p of D.plays.slice(0, 10))
  dx(
    p,
    d0,
    r => {
      if (r.type === 'pen') {
        pen++;
        if (r.yards > -2.5 || r.success || r.td || r.target) wrong++;
      }
      if (has(r, /abgelehnt/)) dec++;
      if (has(r, /biegt ab/)) late++;
    },
    60
  );
KO.reset();
ok('Strafe: Raumverlust, kein Erfolg, zählt nicht als Pass', pen > 20 && !wrong, `${pen} angenommen, ${dec} abgelehnt`);
ok('Abbiegen beendet das Wegerecht', late > 0, late);

/* Nach Handoff, Pitch oder Fake ist das Wegerecht weg, auch wenn der Blitzer beim QB bleibt oder Contain spielt */
{
  const V = [d0].concat(D.defenses.filter(d => d.id.startsWith('v_')).slice(0, 4)),
    sw = /^(Handoff an|Rückwärtspass|Play-Action|Read: .* zieht)/,
    kind = { Handoff: 0, Rückwärtspass: 0, Fake: 0 };
  let bad = 0,
    before = 0;
  for (const p of D.plays.filter(p => (p.steps || []).length))
    for (const d of V)
      for (const bl of ['qb', 'ball'])
        dx(
          p,
          { ...d, blitz: bl },
          r => {
            const j = r.log.findIndex(l => sw.test(l.m)),
              i = r.log.findIndex(l => /gegen den Blitzer/.test(l.m));
            if (j >= 0) kind[/^Handoff/.test(r.log[j].m) ? 'Handoff' : /^Rück/.test(r.log[j].m) ? 'Rückwärtspass' : 'Fake']++;
            if (i >= 0) {
              if (j >= 0 && j < i) bad++;
              else before++;
            }
          },
          50
        );
  ok(
    'kein Wegerecht nach Ballwechsel oder Fake',
    !bad && Object.values(kind).every(v => v > 50),
    `${bad} falsche, ${before} Strafen davor, ${JSON.stringify(kind)}`
  );
}
