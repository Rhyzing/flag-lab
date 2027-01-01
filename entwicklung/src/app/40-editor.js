/* ---------- Editor ---------- */
function pushUndo() {
  const k = tab,
    o = cur(k),
    im = o.image;
  undo.push({ k, id: o.id, im: im && { ...im }, js: JSON.stringify({ ...o, image: null }) });
  if (undo.length > 80) undo.shift();
}
function delPoint() {
  const q = cur('off').players.find(p => p.id === selP);
  if (selW < 0 || !q.route[selW]) return toast('Erst einen Routenpunkt antippen.');
  pushUndo();
  q.route.splice(selW, 1);
  (q.alts || []).forEach(a => {
    if (a.k > selW) a.k--;
  });
  selW = -1;
  save();
  prop();
  drawEd();
}
function doUndo() {
  if (rs && rs.length) {
    undo.length = Math.min(undo.length, rsBase + 1);
    rs = [];
  }
  const u = undo.pop();
  if (!u) return;
  const L = u.k === 'off' ? st.plays : st.defenses,
    i = L.findIndex(p => p.id === u.id);
  if (i >= 0) {
    L[i] = Object.assign(JSON.parse(u.js), { image: u.im });
    sel[u.k] = u.id;
  }
  save();
  if (tab === u.k) render();
}
function listHTML(k) {
  const L = k === 'off' ? st.plays : st.defenses,
    c = cur(k);
  const nP = k === 'off' ? L.filter(open1).length : 0;
  if (!nP) onlyOpen = false;
  return `<div class="sh"><div class="btns"><button class="pri" id="new">Neu</button><button id="act" aria-haspopup="true" aria-expanded="false">Aktionen</button><button class="ov" id="ov">Übersicht</button><div class="am"><button id="dup">Kopie</button><button id="mir" title="Links und rechts tauschen">Spiegeln</button><button id="del">Löschen</button><button id="scan" title="PDF oder Bilder aus Playmaker X">PDF/Bild einlesen</button></div><input type="file" id="scanF" accept=".pdf,image/*" multiple hidden></div><div class="find"><input type="search" id="fq" placeholder="${k === 'off' ? 'Play' : 'Defense'} suchen" value="${esc(fq)}" aria-label="Suchen"></div>${nP ? `<label class="fo"><input type="checkbox" id="fo" ${onlyOpen ? 'checked' : ''}> <span>nur ungeprüfte (${nP})</span></label>` : ''}</div><div class="list">${L.map(p => `<button data-id="${esc(p.id)}" class="${p === c ? 'on' : ''}">${esc(p.name)}<small>${esc(k === 'off' ? p.tags : p.players.filter(q => q.job === 'rush').length + ' Rusher, ' + p.players.filter(q => q.job === 'man').length + ' Mann, ' + p.players.filter(q => q.job === 'zone').length + ' Zone')}</small></button>`).join('')}</div>`;
}
let F = null;
/* Menü „Aktionen“ am Desktop: schließt bei Klick daneben und mit Escape */
function actOpen(on) {
  const e = $('.sh');
  if (!e || !$('#act')) return;
  e.classList.toggle('open', on);
  $('#act').setAttribute('aria-expanded', on);
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.am,#act')) actOpen(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('.sh.open')) {
    actOpen(false);
    $('#act').focus();
  }
});
/* Suche, Übersicht und Prüfen */
let fq = '',
  onlyOpen = false,
  rs = null,
  rsBase = 0;
const open1 = p => /prüfen/i.test(p.tags || ''),
  hits = (p, q) => !q || (p.name + ' ' + (p.tags || '') + ' ' + (p.notes || '')).toLowerCase().includes(q.trim().toLowerCase());
function filterList(k) {
  const L = k === 'off' ? st.plays : st.defenses;
  $$('.list button').forEach(b => {
    const p = L.find(q => q.id === b.dataset.id);
    b.hidden = !(hits(p, fq) && (!onlyOpen || k !== 'off' || open1(p)));
  });
}
function thumb(c, p, off) {
  const f = Object.create(Field.prototype);
  f.c = c;
  f.g = c.getContext('2d');
  c.width = c.height = 390;
  f.g.scale(1.5, 1.5);
  f.w = f.h = 260;
  f.k = 9.6;
  f.ox = 130 - (W / 2) * f.k;
  f.oy = 190;
  const g = f.g;
  g.fillStyle = C.thumb;
  g.fillRect(0, 0, 260, 260);
  g.strokeStyle = C.yd;
  for (const y of [5, 10, 15]) {
    g.beginPath();
    g.moveTo(0, f.Y(y));
    g.lineTo(260, f.Y(y));
    g.stroke();
  }
  g.strokeStyle = C.los;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, f.Y(0));
  g.lineTo(260, f.Y(0));
  g.stroke();
  if (off) f.play({ ...p, players: p.players.map(q => ({ ...q, option: 'none', read: 0 })), steps: [] });
  else f.defense(p);
}
/* Alle Plays als Bilder: antippen wählt aus */
function overview(k, cb, now, mixB) {
  const off = k === 'off',
    L = off ? st.plays : st.defenses,
    d = $('#dlg'),
    nP = off ? L.filter(open1).length : 0;
  d.classList.add('wide');
  let q = '',
    o = false;
  d.innerHTML = `<div class="ovh"><h2>${L.length} ${off ? 'Plays' : 'Defenses'}</h2><button data-x>Schließen</button><input type="search" id="oq" placeholder="Name, Stichwort oder Kontext" aria-label="Suchen">${nP ? `<label class="fo"><input type="checkbox" id="oo"> <span>nur ungeprüfte (${nP})</span></label>` : ''}${mixB ? `<button data-mix class="mixb ${now === MIX ? 'on' : ''}"><b>Mix nach Lage</b><small>Die Defense wechselt je Versuch, passend zu Down, Distanz und Feldposition.</small></button>` : ''}</div><div class="thumbs">${L.map(p => `<button data-ov="${esc(p.id)}" class="${p.id === now ? 'on' : ''}"><canvas></canvas><span>${esc(p.name)}</span>${off && open1(p) ? '<small class="opn">ungeprüft</small>' : ''}</button>`).join('')}</div><p class="mut" id="on" hidden>Nichts gefunden.</p>`;
  d.onclose = () => {
    d.classList.remove('wide');
    d.innerHTML = '';
    d.onclose = null;
  };
  d.showModal();
  if (phone()) document.activeElement.blur();
  const B = $$('[data-ov]', d),
    flt = () => {
      let n = 0;
      B.forEach((b, i) => {
        b.hidden = !(hits(L[i], q) && (!o || open1(L[i])));
        n += !b.hidden;
      });
      $('#on').hidden = !!n;
    };
  $('#oq').oninput = e => {
    q = e.target.value;
    flt();
  };
  if ($('#oo'))
    $('#oo').onchange = e => {
      o = e.target.checked;
      flt();
    };
  $('[data-x]', d).onclick = () => d.close();
  if (mixB)
    $('[data-mix]', d).onclick = () => {
      d.close();
      cb(MIX);
    };
  B.forEach((b, i) => {
    b.onclick = () => {
      d.close();
      cb(L[i].id);
    };
    thumb($('canvas', b), L[i], off);
  });
  const c = $('.on', d);
  if (c) c.scrollIntoView({ block: 'center' });
}
function checked1(o) {
  const was = o.tags;
  o.tags = o.tags
    .split(',')
    .map(t => t.trim())
    .filter(t => t && !/^(eingelesen|(ballweg )?prüfen)$/i.test(t))
    .join(', ');
  if (open1(o)) o.tags = o.tags.replace(/prüfen/gi, 'geprüft');
  save(false);
  const L = st.plays,
    i = L.indexOf(o),
    n = L.slice(i + 1)
      .concat(L.slice(0, i))
      .find(open1),
    back = () => {
      o.tags = was;
      sel.off = o.id;
      save(false);
      renderEditor('off');
    };
  if (n) sel.off = n.id;
  selW = -1;
  rs = null;
  renderEditor('off');
  toast(n ? `„${o.name}“ geprüft, noch ${L.filter(open1).length} offen.` : 'Alle Plays geprüft.', 'Rückgängig', back);
}
/* Reads durch Antippen der Spieler in Reihenfolge */
const canRead = (o, q) =>
  q.id !== o.snapTo && (q.id !== 'Q' || !!o.snapTo || (o.paths || []).length > 0 || o.steps.some(z => z.k !== 'fake'));
function readTap(o, m) {
  if (!canRead(o, m)) return toast(m.id === 'Q' ? 'Der QB ist hier der Werfer.' : `${m.id} bekommt hier den Snap.`);
  if (rs.includes(m.id)) return;
  if (!rs.length) {
    pushUndo();
    rsBase = undo.length - 1;
    o.players.forEach(q => (q.read = 0));
  }
  rs.push(m.id);
  m.read = rs.length;
  save();
  if (rs.length === o.players.filter(q => canRead(o, q)).length) {
    toast('Reads: ' + rs.join(' → '));
    rs = null;
    renderEditor('off');
  } else {
    $('#rsT').textContent = rsText();
    prop();
    drawEd();
  }
}
const rsText = () => (rs.length ? rs.map((i, n) => `${n + 1}. ${i}`).join(' → ') + ' → ?' : 'Tippe die Spieler in Read-Reihenfolge an.');
/* Mit dem Finger wird erst nach „Bearbeiten“ gezeichnet, sonst scrollt die Seite und Wischen blättert */
let editing = false;
const viewing = () => (phone() || coarse) && !editing;
function step(k, n) {
  const L = k === 'off' ? st.plays : st.defenses,
    i = L.indexOf(cur(k)) + n;
  if (i < 0 || i >= L.length) return;
  sel[k] = L[i].id;
  selW = -1;
  calib = null;
  editing = false;
  rs = null;
  closePly();
  renderEditor(k);
}
function renderEditor(k) {
  if (k !== 'off') rs = null;
  const sy = $('.ed .side') ? $('.ed .side').scrollTop : 0,
    more = !!$('.side.more');
  const o = cur(k),
    off = k === 'off';
  if (!off && !o.players.some(q => q.id === selD)) selD = o.players[0].id;
  if ((tool === 'motion' || tool === 'alt') && !off) tool = 'draw';
  if (tool === 'image' && !o.image) tool = 'draw';
  const y0 = $('.ed') ? $('.ed').scrollTop : 0,
    x0 = $('.list') ? $('.list').scrollLeft : 0;
  setTimeout(() => {
    if (!phone()) {
      const s = $('.ed .side'),
        b = $('.list .on');
      if (!s || !b) return;
      s.scrollTop = sy;
      const t = b.getBoundingClientRect(),
        r = s.getBoundingClientRect(),
        h = $('.sh') ? $('.sh').offsetHeight : 0;
      if (t.top < r.top + h) s.scrollTop -= r.top + h - t.top;
      else if (t.bottom > r.bottom) s.scrollTop += t.bottom - r.bottom + 8;
      return;
    }
    const e = $('.ed'),
      l = $('.list'),
      b = $('.list .on');
    if (e) e.scrollTop = y0;
    if (!l || !b) return;
    l.scrollLeft = x0;
    const p = b.offsetLeft - l.offsetLeft;
    if (p < l.scrollLeft || p + b.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = p - 20;
  });
  const V = viewing(),
    Ls = off ? st.plays : st.defenses,
    ix = Ls.indexOf(o);
  if (V && tool === 'image') tool = 'draw';
  main.innerHTML = `<div class="ed edv"><div class="col side${more ? ' more' : ''}">${listHTML(k)}<div class="pnav"><button id="pv" aria-label="Vorheriges" ${ix ? '' : 'disabled'}>‹</button><select id="ps" aria-label="Auswahl">${Ls.map(q => opt(q.id, q.name, o.id)).join('')}</select><button id="pw" aria-label="Nächstes" ${ix < Ls.length - 1 ? '' : 'disabled'}>›</button><button id="ov2">Übersicht</button><button id="mo" aria-label="Weitere Aktionen" aria-expanded="${more}">⋯</button></div></div><div class="mid${V || rs ? '' : ' big'}"><div class="bar edb">${
    rs
      ? `<b id="rsT" class="rst">${rsText()}</b><span class="sp"></span><button id="rsX">Abbrechen</button><button class="pri" id="rsO">Fertig</button></div>`
      : V
        ? `<button id="edOn">Bearbeiten</button>${off ? '<button id="rsB">Reads</button>' : ''}<button class="pri" id="go">Simulieren</button></div>`
        : `${off ? '<div class="seg tools" role="group" aria-label="Werkzeug"><button data-tool="draw">Route</button><button data-tool="move">Verschieben</button><button data-tool="motion">Motion</button><button data-tool="alt">Option</button></div>' : `<div class="seg tools"${o.image ? '' : ' hidden'}><button data-tool="draw">Position / Zone</button></div>`}<div class="acts">${phone() || coarse ? '<button class="pri" id="edOff">Fertig</button>' : ''}<button id="undo">Rückgängig</button>${off ? '<button id="pd" class="tk">Punkt löschen</button><button id="rsB" title="Spieler in Read-Reihenfolge anklicken">Reads</button>' : ''}<span class="sp"></span>
   <button id="imgAdd">${o.image ? 'Skizze ersetzen' : 'Skizze einfügen'}</button><input type="file" id="imgF" accept="image/*" hidden>${o.image ? '<button data-tool="image">Ausrichten</button>' : ''}<button class="pri" id="go">Simulieren</button></div></div>`
  }
   ${off && !rs && open1(o) ? `<div class="bar rv"><span>Eingelesen, noch ungeprüft</span><span class="sp"></span><button id="okN">Geprüft, weiter</button></div>` : ''}
   ${o.image && tool === 'image' ? `<div class="bar"><button id="cal" class="${calib ? 'on' : ''}">Mit 2 Klicks einpassen</button><span class="mut" id="calT">${calib ? '' : 'Ziehen verschiebt, Mausrad skaliert.'}</span><label style="margin:0">Deckkraft <input type="range" id="iop" min="0" max="1" step=".05" value="${o.image.op}" style="width:90px"></label><label style="margin:0">Höhe strecken <input type="range" id="ih" min=".5" max="2" step=".02" value="1" style="width:90px"></label><button class="tk" data-zm="1.06">Größer</button><button class="tk" data-zm="0.943">Kleiner</button><button id="irm">Skizze entfernen</button></div>` : ''}
   <div class="cv"><canvas class="${V || rs ? '' : 'edit'}"></canvas></div>${rs ? '' : `<div class="pst" role="group" aria-label="${off ? 'Spieler' : 'Verteidiger'}">${o.players.map(p => `<button data-sp="${esc(p.id)}" style="--pc:${COL[p.id] || 'var(--dc)'}">${esc(p.label || p.id)}</button>`).join('')}${V ? '' : '<button id="plO">Optionen</button>'}</div>`}</div><div class="col prop" id="prop"><div id="pinf"></div><section id="ply" aria-label="${off ? 'Spieler' : 'Verteidiger'}"></section><div id="pbw"></div></div></div>`;
  if (rs) plyOn = false;
  $$('[data-sp]').forEach(
    b =>
      (b.onclick = () => {
        pickPly(b.dataset.sp);
        if (V || plyOn) openPly();
      })
  );
  if ($('#plO')) $('#plO').onclick = openPly;
  placeKind();
  F = new Field($('canvas'));
  if (k === 'off' || k === 'def') {
    F.S = E.situation({ yard: 5, down: 1 });
  }
  LAST.set();
  F.redraw = drawEd;
  prop();
  drawEd();
  bindEd(k);
  $('#pv').onclick = () => step(k, -1);
  $('#pw').onclick = () => step(k, 1);
  $('#ps').onchange = e => step(k, Ls.findIndex(q => q.id === e.target.value) - ix);
  filterList(k);
  $('#fq').oninput = e => {
    fq = e.target.value;
    filterList(k);
    const b = $('.list .on');
    if (!fq && b) b.scrollIntoView({ block: 'center' });
  };
  if ($('#fo'))
    $('#fo').onchange = e => {
      onlyOpen = e.target.checked;
      filterList(k);
    };
  const pickO = () =>
    overview(
      k,
      id => {
        sel[k] = id;
        selW = -1;
        editing = false;
        rs = null;
        renderEditor(k);
      },
      o.id
    );
  $('#ov').onclick = $('#ov2').onclick = pickO;
  $('#act').onclick = () => actOpen(!$('.sh').classList.contains('open'));
  $$('.am button').forEach(b => b.addEventListener('click', () => actOpen(false)));
  $('#mo').onclick = () => $('#mo').setAttribute('aria-expanded', $('.side').classList.toggle('more'));
  if ($('#go'))
    $('#go').onclick = () => {
      if (off) st.pick.p = sel.off = o.id;
      else st.pick.d = sel.def = o.id;
      go('sim');
    };
  if ($('#okN')) $('#okN').onclick = () => checked1(o);
  if ($('#rsB'))
    $('#rsB').onclick = () => {
      rs = [];
      if (tool === 'image') tool = 'draw';
      renderEditor(k);
    };
  if (rs) {
    $('#rsO').onclick = () => {
      rs = null;
      renderEditor(k);
    };
    $('#rsX').onclick = () => {
      if (rs.length) doUndo();
      rs = null;
      renderEditor(k);
    };
  }
  if ($('#edOn'))
    $('#edOn').onclick = () => {
      editing = true;
      renderEditor(k);
    };
  if ($('#edOff'))
    $('#edOff').onclick = () => {
      editing = false;
      renderEditor(k);
    };
}
/* Spieler-Optionen: am Desktop in der rechten Spalte, am Handy als Blatt von unten. Das Feld darüber bleibt sichtbar und bedienbar. */
let plyOn = false,
  plyY = 0;
const selId = () => (tab === 'off' ? selP : selD);
function plyMark() {
  const e = $('.ed'),
    b = $('#ply');
  if (!e || !b) return;
  const on = plyOn && phone();
  b.classList.toggle('open', on);
  e.classList.toggle('po', on);
  $$('[data-sp]').forEach(x => {
    const s = x.dataset.sp === selId();
    x.classList.toggle('on', s);
    x.setAttribute('aria-pressed', s);
  });
}
function openPly() {
  if (!phone()) return;
  const was = plyOn && $('#ply').classList.contains('open');
  if (!was) plyY = $('.ed').scrollTop;
  plyOn = true;
  plyMark();
  prop();
  if (!was) $('#ply').scrollTop = 0;
  if (coarse && document.activeElement) document.activeElement.blur();
  const e = $('.ed'),
    q = cur(tab).players.find(p => p.id === selId());
  if (!q) return;
  const y = $('.cv canvas').getBoundingClientRect().top + F.Y(q.y),
    a = $('.ed .side').getBoundingClientRect().bottom,
    z = $('#ply').getBoundingClientRect(),
    b = innerHeight - z.height;
  if (y > b - 46 || y < a + 30) e.scrollBy({ top: y - (a + (b - a) * 0.62), behavior: calm() ? 'auto' : 'smooth' });
}
function closePly() {
  if (!plyOn) return;
  plyOn = false;
  if (document.activeElement && $('#ply') && $('#ply').contains(document.activeElement)) document.activeElement.blur();
  plyMark();
  const e = $('.ed');
  if (e) e.scrollTo({ top: plyY, behavior: calm() ? 'auto' : 'smooth' });
}
function pickPly(id) {
  if (tab === 'off') {
    selP = id;
    selW = -1;
  } else selD = id;
  prop();
  drawEd();
  plyMark();
}
/* Kopf des Blatts: Spieler wechseln, schließen, nach unten wischen */
const plyHead = (L, on, lab) =>
  `<div class="plh"><div class="grab"></div><h3>${lab}</h3><div class="pl">${L.map(p => `<button data-p="${esc(p.id)}" class="${p.id === on ? 'on' : ''}" style="--pc:${COL[p.id] || 'var(--dc)'}" aria-pressed="${p.id === on}">${esc(p.label || p.id)}</button>`).join('')}<button id="plX" aria-label="Schließen">✕</button></div></div>`;
function drawEd() {
  if (!F || (tab !== 'off' && tab !== 'def')) return;
  F.fit();
  const o = cur(tab);
  F.grid(o.image);
  if (tab === 'off') {
    F.play(o, { sel: selP });
    const q = o.players.find(p => p.id === selP),
      g = F.g;
    q.route.forEach((w, i) => {
      g.fillStyle = i === selW ? F.T.sel : F.T.defBg;
      g.strokeStyle = F.T.col[q.id];
      g.lineWidth = 2;
      g.beginPath();
      g.arc(F.X(w.x), F.Y(w.y), 5, 0, 7);
      g.fill();
      g.stroke();
    });
    if (o._ink) F.path(o._ink, F.T.col[selP], { a: 0.6, end: 'none' });
  } else {
    g_ghost();
    F.defense(o, { sel: selD });
    const q = o.players.find(p => p.id === selD);
    if (q.job === 'zone') {
      const g = F.g;
      for (const h of [
        [q.zone.x, q.zone.y],
        [q.zone.x + q.zone.rx, q.zone.y],
        [q.zone.x, q.zone.y + q.zone.ry]
      ]) {
        g.fillStyle = F.T.defBg;
        g.strokeStyle = F.T.def;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(F.X(h[0]), F.Y(h[1]), 6, 0, 7);
        g.fill();
        g.stroke();
      }
    }
  }
}
function g_ghost() {
  const p = st.plays.find(q => q.id === sel.off) || st.plays[0];
  F.g.globalAlpha = 0.3;
  for (const q of p.players) {
    const g = F.g;
    g.fillStyle = F.T.ghost;
    g.beginPath();
    g.arc(F.X(q.x), F.Y(q.y), 7, 0, 7);
    g.fill();
  }
  F.g.globalAlpha = 1;
}
const opt = (v, l, c) => `<option value="${esc(v)}"${String(v) === String(c) ? ' selected' : ''}>${esc(l)}</option>`;
function prop() {
  const o = cur(tab),
    off = tab === 'off',
    w = off ? checkPlay(o) : checkDef(o);
  const warn = w.map(m => `<div class="warn">${esc(m)}</div>`).join('');
  if (off) {
    const q = o.players.find(p => p.id === selP),
      isQ = q.id === 'Q';
    $('#pinf').innerHTML =
      `<label>Name<input type="text" id="nm" value="${esc(o.name)}"></label><label>Stichworte<input type="text" id="tg" value="${esc(o.tags)}"></label>
    <label>Kontext für die Spieler<textarea id="nt" rows="3" placeholder="z. B. Reads: Y, X, C oder Ballweg: Pitch Y, Pitch QB, Lauf oder Pass">${esc(o.notes)}</textarea></label><div class="ok" id="ntOk"></div>
    <div id="wr">${warn}</div>`;
    $('#ply').innerHTML = `${plyHead(o.players, selP, 'Spieler')}
    <label>Anweisung an ${q.id}<textarea id="pn" placeholder="${isQ ? 'z. B. Rollout nach rechts' : 'z. B. 1. Read, gegen Zone ins Loch setzen'}">${esc(q.note)}</textarea></label><div class="ok" id="pnOk"></div>
    ${
      isQ && !o.snapTo && !(o.paths || []).length && !o.steps.some(z => z.k !== 'fake')
        ? '<p class="mut">Der QB geht seinen Weg hinter der Line of Scrimmage und bleibt dort Passer. Ohne Route bleibt er stehen und weicht dem Rusher aus.</p>'
        : `<label>Read: wann schaut er hin<select id="rd" data-seg>${opt(0, 'Decoy', q.read)}${[1, 2, 3, 4, 5].map(i => opt(i, i + '.', q.read)).join('')}</select></label><label>Priorität: wie gern wirft er<select id="pr">${opt('', 'normal', q.prio || '')}${opt('first', 'Wunschziel', q.prio)}${opt('last', 'Checkdown', q.prio)}</select></label><label>Hot: der QB schaut zuerst hin, wenn<select id="ho">${opt('', 'nie', q.hot || '')}${opt('man', 'er Mann liest', q.hot)}${opt('zone', 'er Zone liest', q.hot)}</select></label>
    <label>Am Ende der Route<select id="en">${opt('go', 'weiterlaufen', q.option !== 'none' ? '' : q.end)}${opt('sit', 'stoppen und zum QB drehen', q.option !== 'none' ? '' : q.end)}${opt('sitzone', 'Receiver liest: gegen Man weiter, gegen Zone setzen', q.option)}${opt('choice', 'Receiver liest: Choice: weg vom Hebel des Verteidigers', q.option)}</select></label>
    ${
      isQ
        ? ''
        : `<label>Move am Break<select id="mv">${[
            ['auto', 'automatisch (Abstand, DB-Status, Read)'],
            ['clean', 'Clean Cut, genau wie gezeichnet'],
            ['jab', 'Jab'],
            ['wiggle', 'Wiggle'],
            ['split', 'Split']
          ]
            .map(a => opt(a[0], a[1], q.move || 'auto'))
            .join('')}</select></label>`
    }
    ${q.id === 'C' ? `<label class="ck"><input type="checkbox" id="sc0" ${q.stance ? 'checked' : ''}><span>Bleibt im Snap-Stance stehen (Platzrecht), mit Startverzögerung nur so lange</span></label>` : ''}<label class="ln"><span>Startet später um (s)</span><input type="number" id="dl" min="0" max="3" step=".1" inputmode="decimal" value="${q.delay}"></label>
    <label>Wenn der QB ausbricht<select id="scr">${[
      ['', 'automatisch (Tiefe halten, Richtung QB)'],
      ['back', 'kommt zurück'],
      ['deep', 'geht tief'],
      ['route', 'läuft seine Route weiter']
    ]
      .map(a => opt(a[0], a[1], q.scr || ''))
      .join('')}</select></label>
    <label>Route einsetzen<select id="tr"><option value="">Routenbaum …</option>${Object.keys(TREE)
      .map(n => opt(n, n, ''))
      .join('')}</select></label>`
    }
    ${q.motion ? `<label>Bewegung vor dem Snap<select id="mk">${opt('run', 'läuft beim Snap noch (Motion)', q.mset ? 'set' : 'run')}${opt('set', 'steht vor dem Snap still (Shift)', q.mset ? 'set' : 'run')}</select></label>` : ''}
    <div class="btns"><button id="rc">Route löschen</button>${q.motion ? '<button id="mc">Motion löschen</button>' : ''}${(q.alts || []).length ? `<button id="ac">${q.alts.length === 1 ? 'Option' : q.alts.length + ' Optionen'} löschen</button>` : ''}</div>${tool === 'alt' ? '<p class="mut">Option: vom Spieler oder von einem Routenpunkt aus ziehen. Der QB callt sie vor dem Snap, der Spieler läuft dann genau diesen Weg.</p>' : ''}${viewing() ? '' : `<p class="mut">${phone() || coarse ? 'Vom Spieler aus mit dem Finger zeichnen oder Punkte einzeln antippen. Punkte lassen sich ziehen, „Punkt löschen“ entfernt den gewählten.' : 'Vom Spieler aus mit gedrückter Maustaste zeichnen oder Punkte einzeln klicken. Punkte lassen sich ziehen, Doppelklick entfernt sie.'}</p>`}`;
    $('#pbw').innerHTML = pathHTML(o);
    const cd = $('#cd');
    if (cd) cd.ontoggle = () => (callsOpen = cd.open);
  } else {
    const q = o.players.find(p => p.id === selD);
    $('#pinf').innerHTML =
      `<label>Name<input type="text" id="nm" value="${esc(o.name)}"></label><label>Kontext für die Spieler<textarea id="nt" rows="3">${esc(o.notes)}</textarea></label><div id="wr">${warn}</div>`;
    $('#pbw').innerHTML = fold(
      'dab',
      'Abstimmung der Defense',
      '',
      `<label>Mann bei Motion und kreuzenden Routen<select id="dm">${opt('auto', 'je nach Situation', o.man)}${opt('pass', 'übergeben', o.man)}${opt('run', 'mitlaufen', o.man)}</select></label><label>Reaktion auf zwei im Backfield<select id="dl0">${[
        ['auto', 'gemischt'],
        ['cover', 'alle abdecken, keiner geht'],
        ['one', 'einer an der LOS, blitzt'],
        ['two', 'zwei an der LOS, blitzen'],
        ['no', 'keine Anpassung']
      ]
        .map(a => opt(a[0], a[1], o.los || 'auto'))
        .join(
          ''
        )}</select></label><label>Blitzer bei zwei im Backfield<select id="bz">${opt('auto', 'je nach Situation', o.blitz)}${opt('qb', 'immer auf den QB', o.blitz)}${opt('ball', 'folgt dem Ballträger', o.blitz)}</select></label><label>Höchstens im Backfield<select id="im">${[
        ['1', 'einer'],
        ['2', 'zwei'],
        ['3', 'drei'],
        ['frei', 'ohne Grenze']
      ]
        .map(a => opt(a[0], a[1], String(o.inMax || '2')))
        .join(
          ''
        )}</select></label><label>Spy für späte Releases<select id="sy">${opt('auto', 'wer frei ist', o.spy)}${opt('off', 'keiner', o.spy)}</select></label><label>Abstimmungsfehler<select id="de">${[
        [0, 'keine'],
        [0.5, 'selten'],
        [1, 'normal'],
        [2, 'häufig']
      ]
        .map(a => opt(a[0], a[1], o.err == null ? 1 : o.err))
        .join(
          ''
        )}</select></label><label style="display:flex;gap:6px"><input type="checkbox" id="dz" ${o.zshift !== false ? 'checked' : ''}> <span>Zonen verschieben bei Motion und Shift</span></label>${[
        ['shell', 'Tarnen: in etwa 10 % verrät die Aufstellung die Coverage, sonst Rotation beim Snap'],
        ['fakeB', 'Täuscht ab und zu einen zweiten Blitz an'],
        ['dd', 'Reagiert auf Down und Distance'],
        ['offMan', 'Manndecker mit 5–7 yd Abstand'],
        ['match', 'Zone: liest #1 und #2, trägt tiefe Wege mit, wenn die Tiefen vergeben sind'],
        ['banjo', 'Mann: tauscht gegen Bunch und Stack (außen nimmt außen). Wirkt mit Abstand, eng gedeckt schadet es']
      ]
        .map(a => `<label class="ck"><input type="checkbox" id="v_${a[0]}" ${o[a[0]] ? 'checked' : ''}><span>${a[1]}</span></label>`)
        .join(
          ''
        )}<label>Strong Side<select id="v_rot">${opt('', 'egal, wie gezeichnet', o.rot || '')}${opt('heavy', 'Heavy: von dort flach, tief, flach, tief', o.rot)}${opt('light', 'Light: von dort tief, flach, tief, flach', o.rot)}</select></label><h3>Wie oft gespielt, je Lage</h3><p class="mut">0 heißt nie, 5 sehr oft. Gilt für „Mix nach Lage“ in der Simulation.</p><div class="cll">${[
        ['norm', 'Normal'],
        ['short', 'Bis 5 yd'],
        ['long', 'Langes Down'],
        ['goal', 'Goalline']
      ]
        .map(
          a =>
            `<label>${a[1]}<select data-cl="${a[0]}" class="nosg">${[0, 1, 2, 3, 4, 5].map(n => opt(n, n, E.callW(o, a[0]))).join('')}</select></label>`
        )
        .join('')}</div>`
    );
    $('#ply').innerHTML = `${plyHead(o.players, selD, 'Verteidiger')}
    <label>Aufgabe<select id="jb">${opt('man', 'Manndeckung', q.job)}${opt('zone', 'Zone', q.job)}${opt('rush', 'Rush', q.job)}</select></label>
    <label>Anweisung an ${esc(q.label)}<textarea id="pn" placeholder="z. B. Man auf C, Hebel innen">${esc(q.note)}</textarea></label><div class="ok" id="pnOk"></div>
    ${q.job === 'man' ? `<label>Gegenspieler<select id="tg">${opt('auto', 'automatisch (nächster freier)', q.target)}${[1, 2, 3, 4].map(i => opt('#' + i, i + '. Receiver von links', q.target)).join('')}${['C', 'X', 'Y', 'Z'].map(i => opt(i, 'immer ' + i, q.target)).join('')}</select></label><label>Hebel<select id="lv">${opt('in', 'innen', q.lev)}${opt('out', 'außen', q.lev)}</select></label><label style="display:flex;gap:6px"><input type="checkbox" id="al" ${q.align ? 'checked' : ''}> <span>vor dem Gegenspieler aufstellen</span></label>` : ''}
    <label>Reaktion auf Breaks<select id="tmp">${[
      ['neu', 'neutral'],
      ['agg', 'aggressiv'],
      ['dis', 'diszipliniert'],
      ['rnd', 'zufällig je Spielzug']
    ]
      .map(a => opt(a[0], a[1], q.temper || 'neu'))
      .join(
        ''
      )}</select></label><p class="mut" style="margin:4px 0">${{ agg: 'Springt früh auf Breaks und Läufer, ist aber anfällig für Double Moves und Fakes.', dis: 'Bleibt tief und in seiner Aufgabe, fällt selten auf Fakes herein, kommt aber etwas später zum Ball.', rnd: 'Vor jedem Spielzug wird neu gewürfelt: aggressiv, neutral oder diszipliniert.' }[q.temper] || 'Ausgewogen zwischen Risiko und Absicherung.'}</p><button id="tmA">Für alle fünf übernehmen</button>
    ${q.job === 'rush' ? '' : `<label>Nach Ballwechsel im Backfield<select id="iv">${opt('auto', 'je nach Situation', q.inv)}${opt('go', 'geht kontrolliert hinein', q.inv)}${opt('stay', 'bleibt vorn', q.inv)}${opt('spy', 'Spy: sammelt späte Releases auf', q.inv)}</select></label>`}
    ${
      q.job === 'rush'
        ? `<label class="ck"><input type="checkbox" id="hd" ${q.hand === false ? '' : 'checked'}><span>Hebt die Hand (Wegerecht)</span></label><label>Kommt von<select id="rsd">${[
            ['', 'wechselnd, meist Wurfarm oder Strong Side'],
            ['arm', 'Wurfarm des QB'],
            ['strong', 'Strong Side'],
            ['off', 'andere Seite als der Wurfarm']
          ]
            .map(a => opt(a[0], a[1], q.rside || ''))
            .join(
              ''
            )}</select></label><label class="ln"><span>Verzögerung (s)</span><input type="number" id="dl" min="0" max="3" step=".1" inputmode="decimal" value="${q.delay}"></label>`
        : ''
    }
    <label class="ln"><span>Kürzel auf dem Feld</span><input type="text" id="lb" maxlength="3" value="${esc(q.label)}"></label>
    ${q.job === 'zone' ? '<p class="mut">Zone: Mittelpunkt ziehen zum Verschieben, die Griffe rechts und oben ändern die Größe. Ab 10 yd Tiefe spielt er tief und lässt nichts hinter sich.</p>' : ''}<p class="mut">Die grauen Punkte zeigen die Formation des zuletzt gewählten Offense-Plays.</p>`;
  }
  bindProp(o, off);
  plyMark();
}
function bindProp(o, off) {
  const el = $('#prop'),
    q = o.players.find(p => p.id === (off ? selP : selD)),
    on = (id, ev, fn) => {
      const e = $('#' + id, el);
      if (e) e[ev] = () => fn(e);
    };
  let snap = false;
  const first = () => {
    if (!snap) {
      pushUndo();
      snap = true;
    }
  };
  const ch = fn => e => {
    first();
    fn(e);
    save();
    prop();
    drawEd();
  };
  on('nm', 'oninput', e => {
    first();
    o.name = e.value;
    save(false);
    const b = $('.list .on');
    if (b) b.firstChild.textContent = e.value;
  });
  if (off)
    on('tg', 'oninput', e => {
      first();
      o.tags = e.value;
      save(false);
    });
  else
    on(
      'tg',
      'onchange',
      ch(e => (q.target = e.value))
    );
  on('nt', 'oninput', e => {
    first();
    o.notes = e.value;
    save(false);
  });
  if (off)
    on('nt', 'onchange', e => {
      const r = parseReads(o, e.value),
        b = parsePath(o, e.value);
      if (r || b) {
        save();
        prop();
        drawEd();
        $('#ntOk').textContent = 'Übernommen: ' + [r && 'Reads ' + r.join(' → '), b && 'Ballweg ' + b].filter(Boolean).join(', ');
      }
    });
  on('pn', 'oninput', e => {
    first();
    q.note = e.value;
    save(false);
  });
  on('pn', 'onchange', e => {
    const g = (off ? parseOff : parseDef)(q, e.value);
    if (g.length) {
      save();
      prop();
      drawEd();
    }
    const t = $('#pnOk');
    t.textContent = g.length ? 'Übernommen: ' + g.join(', ') : e.value ? 'Als Notiz gespeichert (keine Simulationsanweisung erkannt).' : '';
  });
  $$('[data-p]', el).forEach(
    b =>
      (b.onclick = () => {
        pickPly(b.dataset.p);
        if (plyOn) openPly();
      })
  );
  on('plX', 'onclick', closePly);
  const ph = $('.plh', el);
  let sy = null;
  ph.ontouchstart = e => (sy = e.touches[0].clientY);
  ph.ontouchend = e => {
    if (sy != null && e.changedTouches[0].clientY - sy > 50) closePly();
    sy = null;
  };
  on(
    'sa',
    'onclick',
    ch(() => {
      const h = o.steps.filter(z => z.k !== 'fake').pop();
      o.steps.push({ k: 'pitch', to: h && h.to === 'Y' ? 'Z' : 'Y', opt: false, t: 0.4 });
    })
  );
  on(
    'fn',
    'onchange',
    ch(e => (o.fin = e.value))
  );
  const each = (a, ev, fn) => $$(`[data-${a}]`, el).forEach(e => (e[ev] = () => ch(fn)(e)));
  on(
    'st0',
    'onchange',
    ch(e => (o.snapTo = e.value || null))
  );
  on(
    'tb',
    'onclick',
    ch(() => {
      const n = twoBack(o);
      toast(`${n + 1} Calls angelegt. In der Simulation laufen sie reihum oder einzeln.`);
    })
  );
  on(
    'pa',
    'onclick',
    ch(() => {
      const c = { steps: clone(o.steps), fin: o.fin, snapTo: o.snapTo || null, first: null };
      o.paths = (o.paths || []).concat({ name: pathText(c), ...c });
      toast('Gemerkt. Oben kannst du jetzt einen anderen Ballweg einstellen.');
    })
  );
  each('px', 'onclick', e => o.paths.splice(+e.dataset.px, 1));
  each('pt', 'onclick', e => {
    const i = +e.dataset.pt,
      b = o.paths[i],
      c = { steps: o.steps, fin: o.fin, snapTo: o.snapTo || null, first: null };
    o.steps = b.steps;
    o.fin = b.fin;
    o.snapTo = b.snapTo;
    if (b.first) o.players.forEach(k => (k.read = k.id === b.first ? 1 : k.read > 0 ? k.read + 1 : 0));
    o.paths[i] = { name: pathText(c), ...c };
  });
  each('sk', 'onchange', e => {
    const z = o.steps[+e.dataset.sk];
    z.k = e.value;
    if (z.k === 'fake') z.opt = false;
  });
  each('st', 'onchange', e => (o.steps[+e.dataset.st].to = e.value));
  each('sx', 'onclick', e => o.steps.splice(+e.dataset.sx, 1));
  each('so', 'onchange', e => (o.steps[+e.dataset.so].opt = e.checked));
  each('sd', 'onchange', e => (o.steps[+e.dataset.sd].t = E.clamp(+e.value || 0, 0, 3)));
  on(
    'rd',
    'onchange',
    ch(e => (q.read = +e.value))
  );
  on(
    'mv',
    'onchange',
    ch(e => (q.move = e.value))
  );
  on(
    'pr',
    'onchange',
    ch(e => (q.prio = e.value || null))
  );
  on(
    'ho',
    'onchange',
    ch(e => {
      q.hot = e.value || null;
      if (q.hot && !q.read) q.read = Math.min(5, 1 + Math.max(...o.players.map(z => z.read)));
    })
  );
  on(
    'dl',
    'onchange',
    ch(e => (q.delay = E.clamp(+e.value || 0, 0, 3)))
  );
  on(
    'en',
    'onchange',
    ch(e => {
      if (e.value === 'go' || e.value === 'sit') {
        q.end = e.value;
        q.option = 'none';
      } else q.option = e.value;
    })
  );
  on(
    'tr',
    'onchange',
    ch(e => e.value && setTree(q, e.value))
  );
  on(
    'rc',
    'onclick',
    ch(() => {
      q.route = [];
      q.alts = [];
    })
  );
  on(
    'ac',
    'onclick',
    ch(() => {
      q.alts = [];
    })
  );
  on(
    'mc',
    'onclick',
    ch(() => {
      q.motion = null;
      q.via = [];
      q.mset = false;
    })
  );
  on(
    'mk',
    'onchange',
    ch(e => (q.mset = e.value === 'set'))
  );
  on(
    'dm',
    'onchange',
    ch(e => (o.man = e.value))
  );
  on(
    'dl0',
    'onchange',
    ch(e => (o.los = e.value))
  );
  on(
    'dz',
    'onchange',
    ch(e => (o.zshift = e.checked))
  );
  on(
    'de',
    'onchange',
    ch(e => (o.err = +e.value))
  );
  each('cl', 'onchange', e => {
    o.calls = { ...Object.fromEntries(E.LAGE.map(l => [l, E.callW(o, l)])), [e.dataset.cl]: +e.value };
  });
  for (const a of ['shell', 'fakeB', 'dd', 'offMan', 'match', 'banjo'])
    on(
      'v_' + a,
      'onchange',
      ch(e => {
        if (e.checked) o[a] = true;
        else delete o[a];
      })
    );
  on(
    'v_rot',
    'onchange',
    ch(e => {
      if (e.value) o.rot = e.value;
      else delete o.rot;
    })
  );
  on('lb', 'oninput', e => {
    first();
    q.label = e.value || '?';
    save(false);
    drawEd();
  });
  on(
    'jb',
    'onchange',
    ch(e => {
      q.job = e.value;
      if (q.job === 'zone' && !q.zone) q.zone = { x: q.x, y: Math.max(4, q.y), rx: 5, ry: 5 };
      if (q.job === 'rush' && q.y < 7) q.y = 7;
    })
  );
  on(
    'rsd',
    'onchange',
    ch(e => {
      q.rside = e.value || undefined;
    })
  );
  on(
    'hd',
    'onchange',
    ch(e => {
      if (e.checked) delete q.hand;
      else q.hand = false;
    })
  );
  on(
    'scr',
    'onchange',
    ch(e => {
      if (e.value) q.scr = e.value;
      else delete q.scr;
    })
  );
  on(
    'sc0',
    'onchange',
    ch(e => {
      if (e.checked) q.stance = true;
      else delete q.stance;
    })
  );
  on(
    'lv',
    'onchange',
    ch(e => (q.lev = e.value))
  );
  on(
    'al',
    'onchange',
    ch(e => (q.align = e.checked))
  );
  on(
    'bz',
    'onchange',
    ch(e => (o.blitz = e.value))
  );
  on(
    'im',
    'onchange',
    ch(e => (o.inMax = e.value))
  );
  on(
    'sy',
    'onchange',
    ch(e => (o.spy = e.value))
  );
  on(
    'iv',
    'onchange',
    ch(e => (q.inv = e.value))
  );
  on(
    'tmp',
    'onchange',
    ch(e => (q.temper = e.value))
  );
  on(
    'tmA',
    'onclick',
    ch(() => o.players.forEach(k => (k.temper = q.temper || 'neu')))
  );
}
function loadImage(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const r = new FileReader();
  r.onload = () => {
    const im = new Image();
    im.onerror = () => toast('Das Bild konnte nicht gelesen werden.');
    im.onload = () => {
      const s = Math.min(1, 1100 / Math.max(im.width, im.height)),
        c = document.createElement('canvas');
      c.width = im.width * s;
      c.height = im.height * s;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      pushUndo();
      const o = cur(tab),
        h = (W * im.height) / im.width;
      o.image = { src: c.toDataURL('image/jpeg', 0.82), x: 0, y: h * 0.75, w: W, h, op: 0.55 };
      tool = 'image';
      calib = { step: 0 };
      save(false);
      renderEditor(tab);
      calText();
    };
    im.src = r.result;
  };
  r.readAsDataURL(file);
}
function calText() {
  const t = $('#calT');
  if (t && calib)
    t.textContent =
      calib.step === 0
        ? '1. Klick: auf den Center (Ball) in der Skizze'
        : '2. Klick: auf einen Punkt genau 10 yd vor der Line of Scrimmage';
}
function bindEd(k) {
  const L = k === 'off' ? st.plays : st.defenses,
    o = cur(k),
    cv = F.c;
  $$('.list button').forEach(
    b =>
      (b.onclick = () => {
        sel[k] = b.dataset.id;
        selW = -1;
        rs = null;
        calib = null;
        if (tool === 'image') tool = 'draw';
        renderEditor(k);
      })
  );
  $$('[data-tool]').forEach(b => {
    b.classList.toggle('on', b.dataset.tool === tool);
    b.onclick = () => {
      tool = b.dataset.tool;
      calib = null;
      renderEditor(k);
    };
  });
  if ($('#undo')) $('#undo').onclick = doUndo;
  if ($('#pd')) $('#pd').onclick = delPoint;
  $('#scan').onclick = () => $('#scanF').click();
  $('#scanF').onchange = e => {
    const f = [...e.target.files];
    e.target.value = '';
    scan(f, k);
  };
  $('#new').onclick = () => {
    const n = clone(k === 'off' ? Defaults.plays[0] : Defaults.defenses[0]);
    n.id = uid(k);
    if (k === 'off') {
      n.steps = [];
      n.fin = 'pass';
      n.snapTo = null;
      n.paths = [];
    }
    n.name = k === 'off' ? 'Neues Play' : 'Neue Defense';
    n.notes = '';
    if (k === 'off') {
      n.tags = '';
      n.players.forEach((q, i) => {
        q.motion = null;
        q.via = [];
        q.route = [];
        q.alts = [];
        q.note = '';
        q.option = 'none';
        q.end = q.id === 'Q' ? 'sit' : 'go';
        q.read = [0, 4, 1, 2, 3][i];
      });
      selP = 'X';
    }
    L.push(n);
    sel[k] = n.id;
    tool = 'draw';
    editing = true;
    rs = null;
    save();
    renderEditor(k);
  };
  $('#dup').onclick = () => {
    const n = clone(o);
    n.id = uid(k);
    n.name += ' (Kopie)';
    rs = null;
    L.splice(L.indexOf(o) + 1, 0, n);
    sel[k] = n.id;
    save();
    renderEditor(k);
  };
  $('#mir').onclick = () => {
    pushUndo();
    const f = a => a && (a.x = W - a.x);
    o.players.forEach(q => {
      f(q);
      f(q.motion);
      (q.via || []).forEach(f);
      (q.route || []).forEach(f);
      (q.alts || []).forEach(a => a.route.forEach(f));
      f(q.zone);
      if (/^#/.test(q.target)) q.target = '#' + (5 - +q.target[1]);
    });
    save();
    renderEditor(k);
  };
  $('#del').onclick = async () => {
    if (L.length < 2) return toast('Mindestens ein Eintrag muss bleiben.');
    const at = L.indexOf(o),
      S0 = st;
    L.splice(at, 1);
    sel[k] = L[Math.min(at, L.length - 1)].id;
    selW = -1;
    rs = null;
    save();
    renderEditor(k);
    toast(`„${o.name}“ gelöscht.`, 'Rückgängig', () => {
      if (st !== S0) return toast('Inzwischen wurde ein anderes Playbook geladen.');
      L.splice(Math.min(at, L.length), 0, o);
      sel[k] = o.id;
      save();
      if (tab === k) renderEditor(k);
      else toast(`„${o.name}“ ist wieder da.`);
    });
  };
  if ($('#imgAdd')) {
    $('#imgAdd').onclick = () => $('#imgF').click();
    $('#imgF').onchange = e => loadImage(e.target.files[0]);
  }
  if ($('#cal')) {
    $('#cal').onclick = () => {
      calib = { step: 0 };
      $('#cal').classList.add('on');
      calText();
    };
    $('#iop').oninput = e => {
      o.image.op = +e.target.value;
      save(false);
      drawEd();
    };
    const h0 = o.image.h;
    $('#ih').oninput = e => {
      const y0 = o.image.y;
      const los = y0 / o.image.h;
      o.image.h = h0 * +e.target.value;
      o.image.y = los * o.image.h;
      save(false);
      drawEd();
    };
    $$('[data-zm]').forEach(
      b =>
        (b.onclick = () => {
          const f = +b.dataset.zm,
            im = o.image;
          im.x = 12.5 - (12.5 - im.x) * f;
          im.y *= f;
          im.w *= f;
          im.h *= f;
          save(false);
          drawEd();
        })
    );
    $('#irm').onclick = () => {
      pushUndo();
      o.image = null;
      tool = 'draw';
      save(false);
      renderEditor(k);
    };
    calText();
  }
  let drag = null,
    grab = null,
    tap = null,
    fin = null,
    start = { x: 0, y: 0 };
  const hit = (a, p, r) => Math.hypot(a.x - p.x, a.y - p.y) * F.k < r * HIT,
    near = (p, L, r, at = q => q) =>
      L.filter(q => hit(at(q), p, r)).sort(
        (a, b) => Math.hypot(at(a).x - p.x, at(a).y - p.y) - Math.hypot(at(b).x - p.x, at(b).y - p.y)
      )[0],
    lim = p => ({ x: E.clamp(p.x, 0.3, W - 0.3), y: E.clamp(p.y, -9, 45) });
  if (rs) {
    cv.onclick = e => {
      const p = F.inv(e),
        m = o.players.filter(q => hit(q, p, 18)).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (m && rs) readTap(o, m);
    };
    return;
  }
  if (viewing()) {
    let a = null; // nur ansehen: tippen wählt den Spieler, wischen blättert
    cv.onpointerdown = e => {
      if (a) {
        a = null;
        return;
      }
      a = { x: e.clientX, y: e.clientY };
    };
    cv.onpointercancel = () => (a = null);
    cv.onpointerup = e => {
      if (!a) return;
      const dx = e.clientX - a.x,
        dy = e.clientY - a.y;
      a = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) return step(k, dx < 0 ? 1 : -1);
      if (Math.hypot(dx, dy) > 10) return;
      const p = F.inv(e),
        m =
          near(p, o.players, 16) ||
          (k === 'def' &&
            near(
              p,
              o.players.filter(q => q.job === 'zone'),
              16,
              q => q.zone
            ));
      if (m) {
        pickPly(m.id);
        openPly();
      } else closePly();
    };
    return;
  }
  for (const t of ['touchstart', 'touchmove']) cv.addEventListener(t, e => e.cancelable && e.preventDefault(), { passive: false }); // ältere WebViews scrollen sonst beim Zeichnen
  /* Doppeltipp in der Defense: reihum durch alles, was an der Stelle übereinanderliegt (Verteidiger und Zonenmittelpunkte) */
  const under = p =>
      o.players
        .filter(q => hit(q, p, 16))
        .map(q => ({ id: q.id, z: 0 }))
        .concat(o.players.filter(q => q.job === 'zone' && hit(q.zone, p, 16)).map(q => ({ id: q.id, z: 1 }))),
    same = (a, b) => a && b && a.id === b.id && a.z === b.z;
  const take = n => {
    const q = o.players.find(z => z.id === n.id);
    selD = n.id;
    drag = { t: 'pt', o: n.z ? q.zone : q, lazy: 1 };
    prop();
    drawEd();
  };
  const lens = () => {
    if (!fin || !drag || drag.t === 'img') return;
    const r = cv.getBoundingClientRect(),
      fx = fin.x - r.left,
      fy = fin.y - r.top,
      w = drag.t === 'pt' ? drag.o : null;
    loupe(F, w ? F.X(w.x) : fx, w ? F.Y(w.y) : fy, fx, fy);
  };
  cv.onpointerdown = ev => {
    if (ev.button) return;
    const p = F.inv(ev);
    fin = null;
    start = { x: ev.clientX, y: ev.clientY };
    if (tool !== 'image' && k === 'def') {
      const C = under(p),
        T = tap;
      tap = { t: ev.timeStamp, x: ev.clientX, y: ev.clientY };
      if (T && tap.t - T.t < 400 && Math.hypot(T.x - tap.x, T.y - tap.y) < 28 && C.length > 1) {
        const c0 = C.findIndex(n => same(n, T.cur));
        grab = tap.cur = C[(c0 + 1) % C.length];
        try {
          cv.setPointerCapture(ev.pointerId);
        } catch (e) {}
        take(grab);
        toast(
          grab.z
            ? `Zone von ${o.players.find(q => q.id === grab.id).label} gewählt`
            : `${o.players.find(q => q.id === grab.id).label} gewählt`
        );
        return;
      }
      const g0 = C.find(n => same(n, grab));
      if (g0) {
        tap.cur = g0;
        try {
          cv.setPointerCapture(ev.pointerId);
        } catch (e) {}
        take(g0);
        return;
      }
      grab = null;
      tap.cur = C[0];
    }
    try {
      cv.setPointerCapture(ev.pointerId);
    } catch (e) {}
    if (tool === 'image' && o.image) {
      if (calib) {
        if (calib.step === 0) {
          calib = { step: 1, u: (p.x - o.image.x) / o.image.w, v: (o.image.y - p.y) / o.image.h };
          calText();
        } else {
          const im = o.image,
            v2 = (im.y - p.y) / im.h,
            dv = calib.v - v2;
          if (dv < 0.03) return toast('Der zweite Punkt muss deutlich oberhalb der Line of Scrimmage liegen.');
          pushUndo();
          const as = im.w / im.h;
          im.h = 10 / dv;
          im.w = im.h * as;
          im.y = -0.5 + calib.v * im.h;
          im.x = 12.5 - calib.u * im.w;
          calib = null;
          tool = 'draw';
          save(false);
          renderEditor(k);
          toast('Skizze eingepasst. Jetzt Spieler und Routen nachzeichnen.');
        }
        return;
      }
      pushUndo();
      drag = { t: 'img', p, x: o.image.x, y: o.image.y };
      return;
    }
    if (k === 'def') {
      const s = o.players.find(q => q.id === selD);
      if (s.job === 'zone') {
        const z = s.zone;
        for (const [t, h] of [
          ['rx', { x: z.x + z.rx, y: z.y }],
          ['ry', { x: z.x, y: z.y + z.ry }]
        ])
          if (hit(h, p, 11)) {
            pushUndo();
            drag = { t, z };
            return;
          }
      }
      const m = near(p, o.players, 16);
      if (m) {
        take({ id: m.id, z: 0 });
        return;
      }
      if (s.job === 'zone' && hit(s.zone, p, 12)) {
        tap.cur = { id: s.id, z: 1 };
        take(tap.cur);
        return;
      }
      const z = o.players.find(q => q.job === 'zone' && hit(q.zone, p, 14));
      if (z) {
        grab = tap.cur = { id: z.id, z: 1 };
        selD = z.id;
        prop();
        drawEd();
      }
      return;
    }
    const s = o.players.find(q => q.id === selP);
    const wi = s.route.findIndex(w => hit(w, p, 10));
    const m = near(p, o.players, 16);
    if (tool === 'alt') {
      let who = s,
        k = wi >= 0 ? wi + 1 : -1;
      if (k < 0 && m) {
        who = m;
        k = 0;
      }
      if (k < 0) return toast('Option bei einem Spieler oder Routenpunkt beginnen.');
      if ((who.alts || []).length > 2) return toast('Mehr als drei Optionen pro Spieler gehen nicht.');
      selP = who.id;
      prop();
      drawEd();
      const a = k ? who.route[k - 1] : who.motion || who;
      drag = { t: 'alt', o: who, k, pts: [{ x: a.x, y: a.y }] };
      return;
    }
    for (const a of s.alts || []) {
      const w = a.route.find(z => hit(z, p, 10));
      if (w && tool !== 'motion' && wi < 0) {
        pushUndo();
        drag = { t: 'pt', o: w };
        return;
      }
    }
    if (wi >= 0 && tool !== 'motion' && !(m && m !== s && Math.hypot(m.x - p.x, m.y - p.y) * F.k < 8 * HIT)) {
      selW = wi;
      pushUndo();
      drag = { t: 'pt', o: s.route[wi], wp: 1 };
      drawEd();
      return;
    }
    if (m) {
      selP = m.id;
      selW = -1;
      prop();
      drawEd();
      if (tool === 'move') {
        pushUndo();
        drag = { t: 'pt', o: m, all: { x: m.x, y: m.y } };
      } else drag = { t: tool === 'motion' ? 'mot' : 'ink', o: m, pts: [{ ...((tool === 'draw' && m.motion) || m) }] };
      return;
    }
    if (s.motion && hit(s.motion, p, 12)) {
      pushUndo();
      drag = { t: 'pt', o: s.motion };
      return;
    }
    if (tool === 'motion') {
      if (s.id === 'Q') return toast('Motion ist nur für Receiver vorgesehen.');
      pushUndo();
      s.motion = lim(p);
      s.motion.y = Math.min(-0.5, s.motion.y);
      s.via = [];
      save();
      prop();
      drawEd();
      return;
    }
    if (tool === 'draw') {
      pushUndo();
      const q = lim(p);
      s.route.push(q);
      selW = s.route.length - 1;
      drag = { t: 'pt', o: q, wp: 1 };
      save();
      prop();
      drawEd();
    }
  };
  cv.onpointermove = ev => {
    if (!drag) return;
    if (!drag.on) {
      if (drag.t === 'pt' && ev.pointerType !== 'mouse' && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      drag.on = 1;
      if (drag.lazy) pushUndo();
    }
    fin = ev.pointerType === 'mouse' ? null : { x: ev.clientX, y: ev.clientY };
    const p = lim(F.inv(ev)),
      r = v => Math.round(v * 10) / 10;
    if (drag.t === 'img') {
      const q = F.inv(ev);
      o.image.x = drag.x + q.x - drag.p.x;
      o.image.y = drag.y + q.y - drag.p.y;
    } else if (drag.t === 'pt') {
      drag.o.x = r(p.x);
      drag.o.y = r(p.y);
      if (k === 'off' && drag.all) drag.o.y = Math.min(-0.5, drag.o.y);
    } else if (drag.t === 'rx') drag.z.rx = Math.max(1.5, r(p.x - drag.z.x));
    else if (drag.t === 'ry') drag.z.ry = Math.max(1.5, r(p.y - drag.z.y));
    else {
      const l = drag.pts[drag.pts.length - 1];
      if (Math.hypot(l.x - p.x, l.y - p.y) > 0.25) {
        drag.pts.push(p);
        o._ink = drag.pts;
      }
    }
    drawEd();
    lens();
  };
  cv.onpointerup = cv.onpointercancel = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    fin = null;
    delete o._ink;
    if (d.lazy && !d.on) return drawEd();
    if (d.t === 'alt') {
      if (d.pts.length > 3) {
        pushUndo();
        d.o.alts = (d.o.alts || []).concat({
          k: d.k,
          end: 'go',
          wait: 0,
          route: rdp(d.pts, 0.5)
            .slice(1)
            .map(w => ({ x: +w.x.toFixed(1), y: +w.y.toFixed(1) }))
        });
      }
    }
    if ((d.t === 'ink' || d.t === 'mot') && d.pts.length > 3) {
      const e = d.pts[d.pts.length - 1];
      pushUndo();
      if (d.t === 'mot') {
        if (d.o.id === 'Q') toast('Motion ist nur für Receiver vorgesehen.');
        else {
          const was = o.players.find(q => q !== d.o && q.motion && !q.mset);
          if (was) {
            was.mset = true;
            toast(`Nur einer darf beim Snap laufen: ${was.id} steht jetzt vor dem Snap still (Shift).`);
          }
          d.o.mset = false;
          d.o.via = rdp(d.pts, 1)
            .slice(1, -1)
            .map(w => ({ x: +w.x.toFixed(1), y: +Math.min(w.y, -0.5).toFixed(1) }));
          d.o.motion = { x: +e.x.toFixed(1), y: +Math.min(e.y, -0.5).toFixed(1) };
        }
      } else
        ((d.o.alts = []),
          (d.o.route = rdp(d.pts, 0.5)
            .slice(1)
            .map(w => ({ x: +w.x.toFixed(1), y: +w.y.toFixed(1) }))));
    }
    save(d.t !== 'img');
    prop();
    drawEd();
  };
  cv.ondblclick = ev => {
    if (k !== 'off') return;
    const s = o.players.find(q => q.id === selP),
      p = F.inv(ev),
      i = s.route.findIndex(w => hit(w, p, 10));
    if (i >= 0) {
      // zweiter Klick hat evtl. einen neuen Punkt gesetzt
      const old = s.route;
      s.route = old.filter(w => !hit(w, p, 10));
      (s.alts || []).forEach(a => (a.k -= old.slice(0, a.k).filter(w => hit(w, p, 10)).length));
      selW = -1;
      save();
      prop();
      drawEd();
    }
  };
  cv.onwheel = ev => {
    if (tool !== 'image' || !o.image) return;
    ev.preventDefault();
    const f = ev.deltaY < 0 ? 1.04 : 1 / 1.04,
      p = F.inv(ev),
      im = o.image;
    im.x = p.x - (p.x - im.x) * f;
    im.y = p.y + (im.y - p.y) * f;
    im.w *= f;
    im.h *= f;
    save(false);
    drawEd();
  };
}
