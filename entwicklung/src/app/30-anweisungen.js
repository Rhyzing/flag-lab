/* ---------- Anweisungstext -> Einstellungen ---------- */
function parseOff(q, text) {
  const t = text.toLowerCase().replace(/,(\d)/g, '.$1'),
    got = [];
  let m;
  if ((m = t.match(/(\d)\s*\.\s*(?:read|anspiel|option\b)/) || t.match(/read\s*(\d)/))) {
    q.read = +m[1];
    got.push(m[1] + '. Read');
  } else if (/kein read|decoy|nur räumen|clear ?out/.test(t)) {
    q.read = 0;
    got.push('kein Anspielziel');
  }
  if ((m = t.match(/(?:^|[^a-zäöü])(mann?|zone)[- ]?hot/) || t.match(/hot (?:gegen |vs\.? ?)?(mann?|zone)/))) {
    q.hot = m[1] === 'zone' ? 'zone' : 'man';
    got.push(q.hot === 'man' ? 'Hot gegen Mann' : 'Hot gegen Zone');
  }
  if (/wunschziel|primär/.test(t)) {
    q.prio = 'first';
    got.push('Wunschziel');
  } else if (/check ?down|notlösung/.test(t)) {
    q.prio = 'last';
    got.push('Checkdown');
  }
  if ((m = t.match(/scramble\D{0,30}?(zurück|tief|route)/))) {
    q.scr = { zurück: 'back', tief: 'deep', route: 'route' }[m[1]];
    got.push('Scramble: ' + { back: 'kommt zurück', deep: 'geht tief', route: 'Route weiter' }[q.scr]);
  }
  if (q.id === 'C' && /snap.?stance|(?:bleibt|bleib)\s+(?:nach dem snap\s+)?stehen|steht\s+still/.test(t)) {
    q.stance = true;
    got.push('bleibt im Snap-Stance');
  }
  if (
    (m = t.match(/(?:verzöger|delay|wart)\D{0,18}(\d+(?:\.\d+)?)/) || t.match(/(\d+(?:\.\d+)?)\s*(?:s|sek\w*)\s*(?:warten|verzöger|delay)/))
  ) {
    q.delay = Math.min(3, +m[1]);
    got.push(`${nf(q.delay)} s Verzögerung`);
  }
  if (/choice|hebel|leverage|weg vom verteidiger/.test(t)) {
    q.option = 'choice';
    got.push('Choice-Route');
  } else if (/zone/.test(t) && /setz|sitz|settle|sit\b|loch|fenster/.test(t)) {
    q.option = 'sitzone';
    got.push('gegen Zone setzen, gegen Man weiter');
  } else if (/durchlaufen|weiterlaufen|nicht stoppen/.test(t)) {
    q.option = 'none';
    q.end = 'go';
    got.push('läuft weiter');
  } else if (/hinsetz|setz dich|stehen ?bleiben|stoppen|settle/.test(t)) {
    q.option = 'none';
    q.end = 'sit';
    got.push('setzt sich am Ende');
  }
  return got;
}
function parseDef(q, text) {
  const t = text.toLowerCase().replace(/,(\d)/g, '.$1'),
    got = [];
  let m;
  if (/\brush|blitz/.test(t) && !/kein(en)? (rush|blitz)/.test(t)) {
    q.job = 'rush';
    got.push('Rush');
  } else if ((m = t.match(/\bman(?:n|ndeckung)?\b(?:\s+(?:auf|gegen|vs\.?))?\s*(?:den\s+)?(center|c|x|y|z|#[1-4])?\b/))) {
    q.job = 'man';
    q.target = m[1] ? (m[1] === 'center' ? 'C' : m[1].toUpperCase()) : 'auto';
    got.push('Mann ' + (q.target === 'auto' ? 'automatisch' : q.target));
  } else if (/\bzone\b/.test(t)) {
    q.job = 'zone';
    got.push('Zone');
  }
  if (q.job === 'zone' && !q.zone) q.zone = { x: q.x, y: Math.max(3, q.y), rx: 5, ry: 5 };
  if (/hebel innen|innen(seite)?\b/.test(t)) {
    q.lev = 'in';
    got.push('Hebel innen');
  } else if (/hebel außen|außen(seite)?\b/.test(t)) {
    q.lev = 'out';
    got.push('Hebel außen');
  }
  if ((m = t.match(/(?:verzöger|delay|wart)\D{0,18}(\d+(?:\.\d+)?)/))) {
    q.delay = Math.min(3, +m[1]);
    got.push(`${nf(q.delay)} s Verzögerung`);
  }
  return got;
}
function parsePath(p, text) {
  const m = text.match(/ballweg\s*:\s*([^\n]+)/i);
  if (!m) return null;
  const steps = [],
    re =
      /(rückwärtspass|rückpass|pitch|handoff|übergabe|fake)\s*(?:an|auf|zu)?\s*(?:den\s+)?(qb|[qcxyz])\b\s*(\?|option(?:al)?\b|read\b)?/gi;
  let q;
  while ((q = re.exec(m[1])) && steps.length < 5)
    steps.push({
      k: /fake/i.test(q[1]) ? 'fake' : /handoff|übergabe/i.test(q[1]) ? 'handoff' : 'pitch',
      to: q[2][0].toUpperCase(),
      opt: !!q[3] && !/fake/i.test(q[1]),
      t: 0.4
    });
  if (!steps.length) return null;
  const rest = m[1].replace(re, ' ').toLowerCase();
  p.steps = steps;
  p.fin = /frei|kann|flow/.test(rest)
    ? 'flow'
    : /lauf.{0,8}pass|pass.{0,8}lauf|option/.test(rest)
      ? 'option'
      : /lauf|run/.test(rest)
        ? 'run'
        : 'pass';
  return pathText(p);
}
const KN = { pitch: 'Pitch', handoff: 'Handoff', fake: 'Fake' },
  FN = { pass: 'Pass', run: 'Lauf', option: 'Lauf oder Pass', flow: 'freier Ablauf' };
const pathText = p =>
  (p.snapTo ? ['Snap an ' + p.snapTo] : [])
    .concat(p.steps.map(q => `${KN[q.k]} ${q.to === 'Q' ? 'QB' : q.to}${q.opt ? ' (Read)' : ''}`))
    .concat(p.steps.some(q => q.k !== 'fake') ? FN[p.fin] : 'Pass')
    .join(' → ');
/* Zwei nebeneinander im Backfield, Snap in die Mitte: Wer nimmt, und was dann passiert, ist vor dem Snap abgesprochen */
const partner = o => {
  const Q = o.players.find(q => q.id === 'Q');
  return o.players.find(q => ['X', 'Y', 'Z'].includes(q.id) && !q.motion && q.y < -1.5 && Math.hypot(q.x - Q.x, q.y - Q.y) < 4);
};
const pathSig = b =>
  JSON.stringify([b.snapTo || null, b.fin === 'pass' || !b.steps.length ? 'pass' : b.fin, b.steps.map(q => [q.k, q.to, !!q.opt])]);
function twoBack(o) {
  const m = partner(o);
  if (!m) return 0;
  const y = m.id,
    h = (to, opt) => [{ k: 'handoff', to, opt, t: 0 }],
    N = [
      [`${y} nimmt, direkt Routen`, y, [], 'pass'],
      [`QB nimmt, Read/RPO mit ${y}`, null, h(y, true), 'option'],
      [`${y} nimmt, Read/RPO mit QB`, y, h('Q', true), 'option'],
      [`QB nimmt, gibt an ${y}, direkt Routen`, null, h(y, false), 'pass'],
      [`QB nimmt, gibt an ${y}, dann Read`, null, h(y, false), 'option'],
      [`${y} nimmt, gibt an QB, direkt Routen`, y, h('Q', false), 'pass'],
      [`${y} nimmt, gibt an QB, dann Read`, y, h('Q', false), 'option']
    ].map(([name, snapTo, steps, fin]) => ({ name, snapTo, steps, fin, first: null }));
  const own = new Set([pathSig(o), ...N.map(pathSig)]),
    old = (o.paths || []).filter(b => !own.has(pathSig(b)));
  o.paths = N.filter(b => pathSig(b) !== pathSig(o))
    .concat(old)
    .slice(0, 8);
  const Q = o.players.find(q => q.id === 'Q');
  if (!Q.read && Q.route.some(w => w.y > 0)) Q.read = Math.min(5, Math.max(0, ...o.players.map(q => q.read)) + 1);
  return o.paths.length;
}
let callsOpen = false;
function pathHTML(o) {
  const ex = o.steps.some(q => q.k !== 'fake');
  const N = E.calls(o);
  return fold(
    'bw',
    'Ballweg im Backfield',
    esc(pathText(o)),
    `<label style="margin:0 0 6px">Snap an<select id="st0">${opt('', 'QB', o.snapTo || '')}${['X', 'Y', 'Z'].map(j => opt(j, j, o.snapTo || '')).join('')}</select></label>${
      o.steps.length
        ? o.steps
            .map(
              (
                q,
                i
              ) => `<div class="step"><b>${i + 1}.</b><select data-sk="${i}" aria-label="Art">${opt('pitch', 'Rückwärtspass', q.k)}${opt('handoff', 'Handoff', q.k)}${opt('fake', 'Handoff-Fake', q.k)}</select><select data-st="${i}" aria-label="Mitspieler">${['Q', 'C', 'X', 'Y', 'Z'].map(j => opt(j, 'an ' + (j === 'Q' ? 'QB' : j), q.to)).join('')}</select><button data-sx="${i}" aria-label="Schritt entfernen">✕</button>
    ${q.k !== 'fake' ? `<label class="wide"><input type="checkbox" data-so="${i}" ${q.opt ? 'checked' : ''}><span>Option: Ballträger liest und entscheidet</span></label>` : ''}${q.k === 'pitch' ? `<label class="wide"><span>frühestens nach</span><input type="number" data-sd="${i}" min="0" max="3" step=".1" value="${q.t}"><span>s Ballbesitz</span></label>` : ''}</div>`
            )
            .join('')
        : `<p class="mut" style="margin:0">${o.snapTo || 'Der QB'} wirft direkt.</p>`
    }
    <div class="btns">${o.steps.length < 5 ? '<button id="sa">Schritt hinzufügen</button>' : ''}</div>${ex ? `<label>Ablauf / letzter Ballträger<select id="fn">${opt('pass', 'wirft (Vorwärtspass)', o.fin)}${opt('run', 'läuft', o.fin)}${opt('option', 'Option: läuft oder wirft', o.fin)}${opt('flow', 'freier Ablauf: jeder Schritt kann, keiner muss', o.fin)}</select></label>` : ''}
    ${partner(o) ? `<div class="btns"><button id="tb">Calls für zwei im Backfield anlegen</button></div><p class="mut">Snap in die Mitte: QB oder ${partner(o).id} nimmt. Danach direkt Routen, Read/RPO oder Übergabe. „Grundplay“ ist der Ballweg oben.</p>` : ''}
    ${N.length > 1 || o.steps.length || o.snapTo ? `<details id="cd" ${callsOpen ? 'open' : ''}><summary><b>Calls des QB</b>${N.length > 1 ? ` (${N.length})` : ''}</summary>${N.length > 1 ? `<p class="mut" style="margin:4px 0 6px">${N.map(c => esc(c.name)).join(' · ')}</p>` : ''}${(o.paths || []).map((b, i) => `<div class="step" style="grid-template-columns:1fr auto"><span>${esc(b.name)}<br><span class="mut">${esc(pathText(b))}</span></span><button data-px="${i}" aria-label="Call entfernen">✕</button><button class="wide" data-pt="${i}" title="Tauscht mit dem Ballweg oben">Als Grundplay nehmen</button></div>`).join('')}${(o.paths || []).length < 8 && (o.steps.length || o.snapTo) ? '<div class="btns"><button id="pa">Ballweg oben als weiteren Call merken</button></div>' : ''}</details>` : ''}`
  );
}
function parseReads(p, text) {
  const m = text.match(/(?:reads?|reihenfolge|progression)\s*:?\s*((?:[QCXYZ]\s*(?:→|->|>|,|-|–|dann)\s*)+[QCXYZ])\b/i);
  if (!m) return null;
  const o = m[1]
    .toUpperCase()
    .replace(/DANN/g, ' ')
    .match(/[QCXYZ]/g);
  p.players.forEach(q => {
    const i = o.indexOf(q.id);
    q.read = i < 0 ? 0 : i + 1;
  });
  return o;
}
