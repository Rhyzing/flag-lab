/* ---------- Regelprüfung ---------- */
function checkPlay(p) {
  const w = [],
    P = id => p.players.find(q => q.id === id),
    S = E.situation(st.sit);
  p.players.forEach(q => {
    const s = q.motion || q;
    if (s.y > -0.2) w.push(`${q.id} steht auf oder vor der Line of Scrimmage.`);
    if (q.x < 0 || q.x > W) w.push(`${q.id} steht außerhalb des Feldes.`);
  });
  const m = p.players.filter(q => q.motion && !q.mset);
  if (m.length > 1) w.push('Nur ein Spieler darf beim Snap in Motion sein. Stelle die anderen auf „steht vor dem Snap still (Shift)“.');
  m.forEach(q => {
    const a = (q.via || []).slice(-1)[0] || q;
    if (q.motion.y > a.y + 0.4) w.push(`Motion von ${q.id} geht beim Snap nach vorne – nur seitlich oder rückwärts erlaubt.`);
  });
  const ex = p.steps.filter(q => q.k !== 'fake');
  let hold = p.snapTo || 'Q';
  if (p.snapTo && P(p.snapTo).y > -1.5 && !P(p.snapTo).motion) w.push(`${p.snapTo} bekommt den Snap, steht aber nicht im Backfield.`);
  p.steps.forEach((q, i) => {
    if (q.to === hold) w.push(`Ballweg Schritt ${i + 1}: ${q.to} hat den Ball schon.`);
    if (q.k === 'handoff' && q.to === 'C')
      w.push('Der Center darf den Ball nicht durch einen Handoff nach vorne zurückbekommen (7-1-5-b). Ein Rückwärtspass ist erlaubt.');
    if (q.k !== 'fake') hold = q.to;
  });
  if (p.fin === 'run' && S.noRun && ex.some(q => !q.opt))
    w.push('Aktuelle Situation liegt in der No-Run-Zone: Laufspielzug nicht erlaubt.');
  const needRead = !(ex.length && p.fin === 'run' && !ex[0].opt);
  if (needRead && !p.players.some(q => q.read > 0 && (q.id !== 'Q' || ex.length || p.snapTo) && q.id !== p.snapTo))
    w.push('Kein Anspielziel: mindestens ein Receiver braucht einen Read.');
  if (ex.length)
    for (const q of p.players)
      if (
        q.id !== 'Q' &&
        q.id !== p.snapTo &&
        !q.motion &&
        q.y > -1.5 &&
        !p.steps.some(z => z.to === q.id) &&
        q.route.length &&
        q.route[0].y < -2.4
      )
        w.push(
          `${q.id} geht hinter die Line of Scrimmage, kommt im Ballweg aber nicht vor. Soll ${q.id} den Ball bekommen können, ergänze einen Pitch. Täuscht ${q.id} nur an, wähle Fake.`
        );
  if (p.steps.length && !w.length && p.fin !== 'flow') {
    const miss = {};
    for (let s = 0; s < 12; s++)
      for (const i of E.simulate({ ...p, call: 'Grundplay' }, st.defenses[0], { yard: 15, down: 1 }, null, s * 7919 + 5).skip)
        miss[i] = (miss[i] || 0) + 1; // kurzer Probelauf
    for (const i in miss)
      if (miss[i] >= 6) {
        const q = p.steps[i];
        w.push(
          `Ballweg Schritt ${+i + 1} klappt meist nicht: ${q.to} ist nicht rechtzeitig ${q.k === 'pitch' ? 'hinter dem Ballträger' : 'direkt neben dem Ballträger und hinter der Line of Scrimmage'}.`
        );
      }
  }
  return w;
}
function checkDef(d) {
  const w = [],
    r = d.players.filter(q => q.job === 'rush');
  r.forEach(q => {
    if (q.y < E.RULES.rushDist) w.push(`Rusher ${q.label} steht näher als 7 yd – in der Simulation startet er bei 7 yd.`);
  });
  if (r.length > E.RULES.maxRushers) w.push('Mehr als zwei Rusher: nur zwei können das Wegerecht anmelden.');
  d.players.forEach(q => {
    if (q.y < 0) w.push(`${q.label} steht jenseits der Line of Scrimmage.`);
  });
  return w;
}
