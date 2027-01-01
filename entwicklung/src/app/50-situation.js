/* ---------- Situation ---------- */
function sitHTML() {
  const s = st.sit,
    y = s.yard;
  return `<select id="sPre" title="Situation">${[
    [5, 1, 'Drive-Start: eigene 5, 1st & 20'],
    [15, 2, '2nd & 10 zur Mittellinie'],
    [15, 4, '4th & 10 zur Mittellinie'],
    [22, 3, '3rd & 3 zur Mittellinie'],
    [27, 1, 'Über der Mitte: 1st & Goal, 23 yd'],
    [35, 3, '3rd & Goal, 15 yd'],
    [46, 1, 'Red Zone / No-Run: 1st & Goal, 4 yd'],
    [45, 4, '4th & Goal, 5 yd'],
    [45, 4, '1-Punkt-Try, 5 yd', 1],
    [40, 4, '2-Punkte-Try, 10 yd', 2]
  ]
    .map(a => opt(a[0] + ',' + a[1] + (a[3] ? ',' + a[3] : ''), a[2], y + ',' + s.down + (s.try ? ',' + s.try : '')))
    .join('')}${opt(
    'c',
    'eigene Situation',
    [
      [5, 1],
      [15, 2],
      [15, 4],
      [22, 3],
      [27, 1],
      [35, 3],
      [46, 1],
      [45, 4]
    ].some(a => a[0] === y && a[1] === s.down) || s.try
      ? ''
      : 'c'
  )}</select><label style="margin:0;display:inline-flex;gap:5px;align-items:center">Yardline <input type="number" id="sY" min="1" max="49" value="${y}" style="width:62px"></label><label style="margin:0;display:inline-flex;gap:5px;align-items:center">Down <select id="sD">${[1, 2, 3, 4].map(i => opt(i, i, s.down)).join('')}</select></label>`;
}
/* Reaktion der Defense auf zwei im Backfield: gilt für Simulation und Analyse, Standard ist die Einstellung der jeweiligen Defense */
const RN = [
  ['auto', 'Standard (gemischt)'],
  ['cover', 'deckt alle ab'],
  ['one', 'einer blitzt'],
  ['two', 'zwei blitzen'],
  ['no', 'keine Anpassung'],
  ['mix', 'eigene Mischung']
];
const hasBack2 = p => {
  const n = E.calls(p).map(c => c.play),
    f = q => q.players.some(k => k.id !== 'Q' && !k.motion && k.y < -1.5 && Math.hypot(k.x - q.players[0].x, k.y - q.players[0].y) < 5);
  return n.some(f);
};
/* Routework der Receiver an oder aus */
const movHTML = () =>
  `<label class="flaw">Moves der Receiver <select id="mvs">${opt('1', 'an', st.moves ? '1' : '0')}${opt('0', 'aus, nur Routen', st.moves ? '1' : '0')}</select></label>`;
const mvHTML = a =>
  a.mvN + a.dmN
    ? `<h3>Moves der Receiver</h3><p class="mut" style="margin:0">${a.mvN ? `Move am Break: <b>${nf(a.mvN / a.n)}</b> pro Play, der DB beißt in <b>${pc(a.mvB / a.mvN)}</b>. ` : ''}${a.dmN ? `Double Move: zweiter Break im Schnitt nach <b>${nf(a.dmT / a.dmN)} s</b> (Fenster 0,3 bis 0,9 s), der DB beißt in <b>${pc(a.dmB / a.dmN)}</b>.` : ''}</p>`
    : '';
const lvlHTML = ana =>
  `<label class="flaw">Gegnerniveau <select id="lvl">${Object.keys(LV)
    .map(k => opt(k, LV[k][0], st.lvl[ana ? 'a' : 's']))
    .join('')}${ana ? opt('all', 'alle drei vergleichen', st.lvl.a) : ''}</select></label>`;
/* Hält das Play auch gegen bessere Gegner? */
const lvlCmp = (w, e, t) => {
  const d = e.succ / e.n - t.succ / t.n,
    u = E.ciD(e, t),
    row = (n, a) =>
      `<tr><td>${n}</td><td>${pc(a.succ / a.n)}</td><td>${nf(a.yards / a.n)}</td><td>${pc(a.td / a.n)}</td><td>${pc(a.int / a.n)}</td></tr>`;
  return `<h3>Hält das Play gegen bessere Gegner?</h3><table class="t"><tr><th>Gegner</th><th>Erfolg</th><th>yd</th><th>TD</th><th>INT</th></tr>${row('schwächer', w)}${row('auf Augenhöhe', e)}${row('Topteam', t)}</table><p class="mut">${d > u ? `Gegen ein Topteam sind es rund <b>${Math.round(d * 100)} Prozentpunkte weniger</b> Erfolg als auf Augenhöhe.` : '<b>Kein klarer Rückgang</b> gegen ein Topteam.'} Unschärfe etwa ±${Math.round(u * 100)} Punkte.</p>`;
};
/* Defense mit oder ohne zufällige Fehler */
const qflHTML = () =>
  `<label class="flaw">Ausführung der Offense <select id="qfl">${opt('real', 'realistisch', st.qfl)}${opt('perf', 'perfekt', st.qfl)}</select></label>`;
const flawHTML = ana =>
  `<label class="flaw">Fehler der Defense <select id="flw">${[
    ['real', 'realistisch'],
    ['perf', 'fehlerfrei, jede Flag sitzt'],
    ['both', 'beides vergleichen']
  ]
    .slice(0, ana ? 3 : 2)
    .map(a => opt(a[0], a[1], st.flaw[ana ? 'a' : 's']))
    .join('')}</select></label>`;
const cmpHTML = (r, p) => {
  const d = r.succ / r.n - p.succ / p.n,
    u = E.ciD(r, p),
    dy = r.yards / r.n - p.yards / p.n,
    uy = Math.hypot(E.ciY(r), E.ciY(p)),
    row = (n, a) =>
      `<tr><td>${n}</td><td>${pc(a.succ / a.n)}</td><td>${nf(a.yards / a.n)}</td><td>${pc(a.td / a.n)}</td><td>${pc(a.int / a.n)}</td></tr>`;
  return `<h3>Hält das Play auch gegen eine fehlerfreie Defense?</h3><table class="t"><tr><th>Defense</th><th>Erfolg</th><th>yd</th><th>TD</th><th>INT</th></tr>${row('fehlerfrei', p)}${row('realistisch', r)}</table><p class="mut">${d > u ? `<b>Fehler der Defense helfen dem Play</b>: rund ${Math.round(d * 100)} Prozentpunkte mehr Erfolg.` : d < -u ? 'Gegen die fehlerfreie Defense lief es hier sogar besser.' : '<b>Kein klarer Unterschied beim Erfolg</b>: Das Play hängt hier nicht erkennbar an Fehlern der Defense.'} ${Math.abs(dy) > uy ? `Mit Fehlern sind es rund ${nf(Math.abs(dy))} yd pro Play ${dy > 0 ? 'mehr' : 'weniger'}. ` : ''}Unschärfe des Unterschieds etwa ±${Math.round(u * 100)} Punkte und ±${nf(uy)} yd, beide Fassungen laufen mit demselben Zufall. Fehlerfrei heißt auch: Wer den Ballträger oder QB erreicht, zieht die Flag immer, niemand weicht mehr aus.</p>`;
};
const reactTo = d => (st.react.m === 'auto' ? d : { ...d, los: st.react.m, mix: st.react.mix });
const reactHTML = () => {
  const r = st.react,
    s = r.mix.reduce((a, b) => a + b, 0) || 1;
  return `<div class="react"><label>Reaktion auf zwei im Backfield <select id="rcM">${RN.map(a => opt(a[0], a[1], r.m)).join('')}</select></label>${r.m === 'mix' ? ['keine Anpassung', 'deckt alle ab', 'einer blitzt', 'zwei blitzen'].map((n, i) => `<label>${n} <input type="number" min="0" max="100" step="5" data-rx="${i}" value="${r.mix[i]}"> %</label>`).join('') + (Math.round(s) !== 100 ? `<span class="mut">Summe ${nf(s, 0)} %, wird auf 100 % umgerechnet</span>` : '') : ''}</div>`;
};
function bindReact(cb) {
  const s = $('#rcM');
  if (!s) return;
  s.onchange = e => {
    st.react.m = e.target.value;
    save();
    cb();
  };
  $$('[data-rx]').forEach(
    i =>
      (i.onchange = () => {
        const M = st.react.mix.slice();
        M[+i.dataset.rx] = E.clamp(Math.round(+i.value) || 0, 0, 100);
        if (!M.some(v => v > 0)) {
          i.value = st.react.mix[+i.dataset.rx];
          return toast('Mindestens ein Anteil muss über 0 liegen.');
        }
        st.react.mix = M;
        save();
        cb();
      })
  );
}
function bindSit(cb) {
  bindReact(cb);
  $('#sPre').onchange = e => {
    if (e.target.value === 'c') return;
    const a = e.target.value.split(',');
    st.sit = { yard: +a[0], down: +a[1], ...(a[2] ? { try: +a[2] } : {}) };
    save();
    cb();
  };
  $('#sY').onchange = e => {
    st.sit.yard = E.clamp(Math.round(+e.target.value) || 5, 1, 49);
    delete st.sit.try;
    save();
    cb();
  };
  $('#sD').onchange = e => {
    st.sit.down = +e.target.value;
    delete st.sit.try;
    save();
    cb();
  };
}
const outText = r =>
  r.type === 'illegal'
    ? 'Nicht erlaubt'
    : r.type === 'pen'
      ? `Abschirmen, ${(-r.yards).toFixed(0)} yd zurück, Down wird wiederholt`
      : r.type !== 'sack' && r.safety
        ? 'Safety'
        : r.type === 'lost'
          ? `Rückwärtspass verloren, ${nf(r.yards)} yd`
          : r.td
            ? r.S.tryP
              ? `Try gut, ${r.S.tryP} Punkt${r.S.tryP > 1 ? 'e' : ''}`
              : 'Touchdown'
            : r.type === 'int'
              ? 'Interception'
              : r.type === 'sack'
                ? r.safety
                  ? 'Safety'
                  : r.clock
                    ? 'Passzeit abgelaufen'
                    : `Sack, ${nf(r.yards)} yd`
                : r.type === 'inc'
                  ? r.thrownAway
                    ? 'Ball weggeworfen'
                    : 'Incomplete'
                  : `${r.fd ? 'First Down, ' : ''}${r.yards >= 0 ? '+' : ''}${nf(r.yards)} yd`;
