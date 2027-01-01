/* ---------- Rahmen ---------- */
const LAST = {
  get: () => {
    try {
      return JSON.parse(localStorage.getItem('flagui')) || {};
    } catch (e) {
      return {};
    }
  },
  set: () => {
    try {
      localStorage.setItem('flagui', JSON.stringify(sel));
    } catch (e) {}
  }
};
function render() {
  if (stopSim) {
    stopSim();
    stopSim = null;
  }
  F = null;
  $('#tip').hidden = true;
  if (tab !== 'sim') {
    if (SET.open) SET.close();
    fillSet('');
  }
  const bk = tab === 'off' || tab === 'def';
  if (bk) book = tab;
  $$('#tabs button, #kind button').forEach(b => {
    const on = b.dataset.t === tab || (bk && b.dataset.t === 'book');
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  ({ off: () => renderEditor('off'), def: () => renderEditor('def'), sim: renderSim, ana: renderAna, team: renderTeam, help: renderHelp })[
    tab
  ]();
  placeKind();
}
/* Offense/Defense-Umschalter: am Handy in der Kopfzeile (kostet das Feld keinen Platz), sonst über der Liste */
function placeKind() {
  const s = $('.ed .side .sh'),
    h = $('header');
  kind.hidden = tab !== 'off' && tab !== 'def';
  if (s && !kind.hidden && !phone()) {
    if (kind.parentNode !== s) s.prepend(kind);
  } else if (kind.parentNode !== h) h.insertBefore(kind, $('.right'));
}
const kind = $('#kind'),
  menu = $('#menu');
let book = 'off',
  trail1 = [];
function go(t, back, keep) {
  if (tab === 'ana' && $('.pagec')) ana.pos = anaPos();
  if (!back && t !== tab) {
    trail1.push(tab);
    if (trail1.length > 20) trail1.shift();
  }
  rs = null;
  editing = false;
  plyOn = false;
  if (t === 'sim' && !keep) {
    const k = tab === 'off' ? 'p' : 'd',
      v = tab === 'off' ? sel.off : tab === 'def' ? sel.def : null;
    if (v && st.pick[k] !== v) {
      st.pick[k] = v;
      save(false);
    }
  }
  tab = t;
  calib = null;
  if (tool === 'image') tool = 'draw';
  render();
  if (t === 'ana' && ana.pos) anaTo(ana.pos);
}
$$('#tabs button, #kind button, #menu [data-t]').forEach(
  b =>
    (b.onclick = () => {
      menu.close();
      go(b.dataset.t === 'book' ? book : b.dataset.t);
    })
);
/* Hell und Dunkel: eigene Einstellung je Gerät, nicht Teil des Playbooks */
const thMark = () =>
  $$('[data-mode]').forEach(b => {
    const on = b.dataset.mode === theme();
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
  });
thMark();
$$('[data-mode]').forEach(
  b =>
    (b.onclick = () => {
      const n = b.dataset.mode;
      if (n === theme()) return;
      document.documentElement.dataset.th = n;
      try {
        localStorage.setItem('flagth', n);
      } catch (e) {}
      useTheme();
      thMark();
      retheme();
    })
);
/* Menü: Hilfe, Sichern, Laden, Darstellung */
$('#bMenu').onclick = () => {
  $('#mExp').textContent = st && st.exp ? 'Zuletzt am ' + new Date(st.exp).toLocaleDateString('de-DE') : 'Noch nie als Datei gesichert';
  menu.showModal();
  if (coarse) document.activeElement.blur();
};
$('#mX').onclick = () => menu.close();
menu.onclick = e => {
  if (e.target === menu) menu.close();
};
function retheme() {
  if (tab === 'sim' && simPaint) {
    simPaint();
    return;
  }
  const s = $('.ed') || $('.pagec'),
    y = s ? s.scrollTop : 0;
  if (tab === 'ana' && ana.running) return;
  render();
  const n = $('.ed') || $('.pagec');
  if (n) n.scrollTop = y;
}
if (document.fonts && document.fonts.load)
  Promise.all([document.fonts.load("600 13px 'Barlow C'"), document.fonts.load("700 13px 'Barlow C'")])
    .then(() => F && F.redraw && F.redraw())
    .catch(() => {});
$('#bExport').onclick = () => {
  menu.close();
  st.exp = Date.now();
  save(false);
  st.chg = 0;
  download(`flaglab-playbook-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(st), 'application/json');
};
function replaceAll(s) {
  const old = clone(st);
  if (cancelRun) cancelRun();
  st = s;
  sel = { off: null, def: null };
  undo = [];
  ana.running = false;
  if (cancelRec) cancelRec();
  rec = null;
  ana.res = null;
  ana.cell = null;
  st.pick = { p: null, d: null };
  dirty = false;
  clearTimeout(saveT);
  store(false, old);
  render();
}
/* Plays des Mitspielers ergänzen: Gleiches überspringen, Abweichendes als Kopie daneben legen */
function mergeIn(s) {
  let n = 0,
    c = 0;
  const me = normalize(clone(st));
  if (me) {
    me.pick = st.pick;
    st = me;
  } // gleiche Form, sonst vergleicht man Äpfel mit Birnen
  const key = p => JSON.stringify({ ...p, image: null, weight: 0 });
  for (const k of ['plays', 'defenses'])
    for (const p of s[k]) {
      const same = st[k].find(q => q.id === p.id);
      if (st[k].some(q => key({ ...q, id: 0, name: 0 }) === key({ ...p, id: 0, name: 0 }))) continue;
      if (same) {
        p.id = uid('i');
        p.name += ' (geladen)';
        c++;
      } else n++;
      st[k].push(p);
    }
  save();
  render();
  toast(
    n + c ? `${n} neu ergänzt${c ? `, ${c} abweichende als Kopie „(geladen)“ daneben` : ''}.` : 'Alles schon vorhanden, nichts geändert.'
  );
}
$('#bImport').onclick = () => {
  menu.close();
  $('#fImport').click();
};
$('#fImport').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let s = null;
  try {
    s = normalize(JSON.parse(await f.text()));
  } catch (x) {}
  if (!s) return toast('Diese Datei ist kein gültiges Playbook.');
  const d = $('#dlg');
  d.innerHTML = `<h2>Playbook laden</h2><p>Die Datei enthält ${s.plays.length} Plays und ${s.defenses.length} Defenses. Deins hat ${st.plays.length} Plays und ${st.defenses.length} Defenses.</p><p><b>Ergänzen</b> behält alles von dir und fügt nur Neues hinzu. <b>Ersetzen</b> übernimmt die Datei komplett, auch Kader und Einstellungen.</p><div class="btns" style="justify-content:flex-end"><button data-v="0">Abbrechen</button><button data-v="r">Ersetzen</button><button class="pri" data-v="m">Ergänzen</button></div>`;
  d.returnValue = '0';
  $$('[data-v]', d).forEach(b => (b.onclick = () => d.close(b.dataset.v)));
  d.onclose = () => {
    if (d.returnValue === 'm') mergeIn(s);
    if (d.returnValue === 'r') {
      replaceAll(s);
      toast('Playbook ersetzt. Der alte Stand liegt unter „Hilfe & Regeln“.');
    }
  };
  d.showModal();
};
/* Zurück-Taste in der Android-App: Dialog schließen, sonst zu den Plays, sonst App verlassen */
window.flBack = () => {
  for (const m of [$('#pick'), SET, menu])
    if (m.open) {
      m.close();
      return 1;
    }
  const d = $('#dlg');
  if (d.open) {
    d.close('0');
    return 1;
  }
  if (rs) {
    $('#rsX').click();
    return 1;
  }
  if (plyOn && phone()) {
    closePly();
    return 1;
  }
  if (editing && (tab === 'off' || tab === 'def')) {
    editing = false;
    renderEditor(tab);
    return 1;
  }
  if (tab === 'ana' && ana.cell) {
    anaBack();
    return 1;
  }
  if (trail1.length) {
    go(trail1.pop(), true);
    return 1;
  }
  if (tab !== 'off') {
    go('off', true);
    return 1;
  }
  return 0;
};
window.flFlush = flush;
window.addEventListener('resize', () => {
  placeKind();
  if (F && F.redraw) F.redraw();
});
window.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (typing) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && (tab === 'off' || tab === 'def')) {
    e.preventDefault();
    doUndo();
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && tab === 'off' && selW >= 0) {
    delPoint();
  }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (tab === 'off' || tab === 'def') && !$$('dialog').some(d => d.open)) {
    e.preventDefault();
    step(tab, e.key === 'ArrowDown' ? 1 : -1);
  }
  if (e.key === ' ' && tab === 'sim' && !$$('dialog').some(d => d.open) && !/BUTTON|SUMMARY/.test(document.activeElement.tagName)) {
    e.preventDefault();
    $('#pp').click();
  }
});
window.addEventListener('paste', e => {
  if (tab !== 'off' && tab !== 'def') return;
  const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => x.type.startsWith('image/'));
  if (f) {
    e.preventDefault();
    loadImage(f);
  }
});
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault();
  if ((tab === 'off' || tab === 'def') && e.dataTransfer.files[0]) {
    const f = [...e.dataTransfer.files];
    if (f.some(isPdf) || f.length > 1) scan(f, tab);
    else loadImage(f[0]);
  }
});
(async () => {
  let s = null,
    bad = false;
  try {
    s = await DB.get();
  } catch (e) {
    rev = -1;
    try {
      s = JSON.parse(localStorage.getItem('flaglab'));
    } catch (e2) {}
    toast('Der Browser-Speicher ist nicht erreichbar. Bitte regelmäßig im Menü sichern.');
  }
  /* Beim letzten Schließen nicht mehr in der Datenbank angekommen? Dann gilt die Ablage, der ältere Stand bleibt als früherer Stand erhalten */
  sc = normSc(await DB.get('scout').catch(() => null));
  const pq = PEND.get();
  let late = null;
  if (pq && pq.v && Array.isArray(pq.v.plays)) {
    if (rev < 0 || !s || (pq.rev === rev && JSON.stringify(pq.v) !== JSON.stringify(s))) ((late = s), (s = pq.v));
    else if (pq.rev < rev && JSON.stringify(pq.v) !== JSON.stringify(s)) {
      await DB.keep(pq.v).catch(() => {});
      toast('Beim letzten Mal wurde in zwei Fenstern gearbeitet. Der andere Stand lässt sich in der Hilfe zurückholen.');
    }
  }
  try {
    st = normalize(s);
  } catch (e) {
    st = null;
  }
  if (!st) {
    bad = !!s;
    st = normalize(fresh());
  }
  if (bad) {
    store(true, s);
    toast('Das gespeicherte Playbook war nicht lesbar. Der Rohstand wurde aufgehoben.');
  }
  if (late !== null) store(true, late);
  else if (rev >= 0) PEND.del();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const la = LAST.get();
  sel = { off: st.plays.some(p => p.id === la.off) ? la.off : null, def: st.defenses.some(p => p.id === la.def) ? la.def : null };
  render();
  if (st.chg > 40 && Date.now() - (st.exp || 0) > 7 * 864e5)
    toast('Dein Playbook wurde länger nicht als Datei gesichert. Das geht im Menü über „Playbook sichern“.');
})();
