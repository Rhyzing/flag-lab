/* ---------- Kader ---------- */
/* gemessene Zeiten: [Name, min, max, zugehöriger Regler]. Sie haben Vorrang vor dem Regler, wer den Regler bewegt, löscht die Zeit. */
var TIMES = { t20: ['20 yd', 2.3, 4.5, 'speed'], t10: ['10-0-10', 3, 6, 'agility'] };
const zt = v => (v > 0 ? v.toFixed(2).replace('.', ',') : '');
const ATT = {
  off: [
    ['speed', 'Tempo'],
    ['agility', 'Agilität'],
    ['hands', 'Hände'],
    ['arm', 'Armkraft'],
    ['accuracy', 'Genauigkeit'],
    ['decision', 'Entscheidung']
  ],
  def: [
    ['speed', 'Tempo'],
    ['agility', 'Agilität'],
    ['coverage', 'Coverage & Reaktion'],
    ['decision', 'Abstimmung'],
    ['hands', 'Hände (INT)'],
    ['pull', 'Flag-Pull']
  ]
};
const cardOn = {};
let teamS = 'off'; // aufgeklappte Karten und am Handy gezeigte Seite
function renderTeam() {
  const ids = [...new Map(st.defenses.flatMap(d => d.players.map(p => [p.id, p.label]))).entries()],
    val = (s, i, k) => {
      const v = (st.team[s][i] || {})[k];
      return v == null ? 75 : v;
    },
    avg = (s, i) => Math.round(ATT[s].reduce((n, c) => n + val(s, i, c[0]), 0) / ATT[s].length);
  const mini = (s, i) => ATT[s].map(c => `<u style="height:${Math.max(4, val(s, i, c[0]))}%"></u>`).join('');
  const side = (s, L, t) =>
    `<section data-ts="${s}"><h2>${t}</h2><div class="team">${L.map(([i, l], n) => {
      const key = s + i;
      return `<details class="card pc ${s}" data-pc="${esc(key)}" style="--pc:${s === 'off' ? COL[i] : 'var(--dc)'}" ${(key in cardOn ? cardOn[key] : !phone() || !n) ? 'open' : ''}><summary><i>${esc(l)}</i><span class="mb" aria-hidden="true">${mini(s, i)}</span><span class="av"><b>${avg(s, i)}</b>Schnitt</span></summary>${ATT[
        s
      ]
        .map(([k, nm]) => {
          const v = val(s, i, k);
          return `<div class="att"><span>${nm}</span><input type="number" min="0" max="100" inputmode="numeric" data-s="${s}" data-i="${esc(i)}" data-k="${k}" value="${v}" aria-label="${nm}, ${esc(l)}"><div class="sl"><input type="range" min="0" max="100" step="5" data-r value="${v}" style="--v:${v}" aria-label="${nm}, ${esc(l)}"></div></div>`;
        })
        .join(
          ''
        )}${key === 'offQ' ? `<label class="lft"><input type="checkbox" id="lefty" ${(st.team.off.Q || {}).left ? 'checked' : ''}><span>Linkshänder (wichtig für die Seite des Blitzers)</span></label>` : ''}${
        s === 'off'
          ? `<div class="tim"><b>Gemessene Zeit in s</b><span>Hat Vorrang vor Tempo und Agilität. Leer lassen, wenn nicht gemessen.</span>${Object.entries(
              TIMES
            )
              .map(
                ([k, t]) =>
                  `<label>${t[0]}<input type="text" inputmode="decimal" data-z="${k}" data-i="${esc(i)}" value="${zt((st.team.off[i] || {})[k])}" placeholder="–" aria-label="${t[0]} in Sekunden, ${esc(l)}"></label>`
              )
              .join('')}</div>`
          : ''
      }</details>`;
    }).join('')}</div></section>`;
  main.innerHTML = `<div class="pagec kad" data-on="${teamS}"><div class="seg ks" role="group" aria-label="Offense oder Defense"><button data-ks="off">Offense</button><button data-ks="def">Defense (Gegner)</button></div><p class="mut">75 entspricht einem guten Erstliga-Spieler (Strich am Regler), 90 der Ligaspitze, 60 einem Ergänzungsspieler. Die Werte wirken in Simulation und Analyse.</p>${side(
    'off',
    ['Q', 'C', 'X', 'Y', 'Z'].map(i => [i, i]),
    'Offense'
  )}${side('def', ids, 'Defense (Gegner)')}<p class="mut">In der Defense gelten die Werte je Position über alle Defenses. „Abstimmung“ senkt Fehler bei Übergaben.</p><button id="tr">Alle Werte auf 75 setzen</button></div>`;
  const mark = () =>
    $$('[data-ks]').forEach(b => {
      const on = b.dataset.ks === teamS;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
  mark();
  $$('[data-ks]').forEach(
    b =>
      (b.onclick = () => {
        teamS = $('.kad').dataset.on = b.dataset.ks;
        mark();
        $('.pagec').scrollTop = 0;
      })
  );
  if ($('#lefty'))
    $('#lefty').onchange = e => {
      const t = (st.team.off.Q = st.team.off.Q || {});
      t.left = e.target.checked;
      save();
    };
  $$('[data-pc]').forEach(d => (d.ontoggle = () => (cardOn[d.dataset.pc] = d.open)));
  $$('.att').forEach(a => {
    const n = $('[data-k]', a),
      r = $('[data-r]', a),
      { s, i, k } = n.dataset,
      c = a.closest('.pc'),
      show = v => {
        r.style.setProperty('--v', v);
      },
      set = v => {
        const t = st.team[s];
        (t[i] = t[i] || {})[k] = v;
        n.value = v;
        r.value = v;
        show(v);
        $('.av b', c).textContent = avg(s, i);
        $('.mb', c).innerHTML = mini(s, i);
        save();
      };
    const own = v => {
      const t = st.team[s][i] || {};
      for (const z in TIMES)
        if (TIMES[z][3] === k && t[z]) {
          t[z] = 0;
          $(`[data-z=${z}]`, c).value = '';
        }
      set(v);
    };
    a.put = set;
    r.oninput = () => own(+r.value);
    n.onchange = () => own(E.clamp(Math.round(+n.value) || 0, 0, 100));
  });
  $$('[data-z]').forEach(
    e =>
      (e.onchange = () => {
        const { z, i } = e.dataset,
          T = TIMES[z],
          t = (st.team.off[i] = st.team.off[i] || {}),
          v = parseFloat(e.value.replace(',', '.'));
        if (!e.value.trim()) t[z] = 0;
        else if (v >= T[1] && v <= T[2]) t[z] = Math.round(v * 100) / 100;
        else toast(`${T[0]}: bitte eine Zeit zwischen ${zt(T[1])} und ${zt(T[2])} s eingeben.`);
        e.value = zt(t[z]);
        if (t[z]) {
          const c = e.closest('.pc'),
            R0 = k => (t[k] == null ? 75 : t[k]),
            near = (f, x) => {
              let b = 0,
                d = 9;
              for (let q = 0; q <= 100; q++) {
                const y = Math.abs(f(q) - x);
                if (y < d) {
                  d = y;
                  b = q;
                }
              }
              return b;
            },
            put = (k, w) => $(`[data-k=${k}]`, c).closest('.att').put(w);
          if (z === 't20')
            put(
              'speed',
              near(q => E.sprint(E.body({ speed: q, agility: R0('agility') }), 20), t.t20)
            );
          else
            put(
              'agility',
              near(q => E.shuttle(E.body({ speed: R0('speed'), agility: q })), t.t10)
            );
        }
        save();
      })
  );
  $('#tr').onclick = async () => {
    if (await ask('<h2>Alle Werte zurücksetzen?</h2>', 'Zurücksetzen')) {
      st.team = { off: {}, def: {} };
      save();
      renderTeam();
    }
  };
}
/* Abschnitte der Hilfe einklappbar machen */
function foldHelp() {
  $$('.help h3').forEach(h => {
    const d = document.createElement('details'),
      s = document.createElement('summary');
    s.textContent = h.textContent;
    h.before(d);
    d.append(s);
    let n = d.nextSibling.nextSibling;
    while (
      n &&
      !(
        n.nodeType === 1 &&
        (n.tagName === 'H3' ||
          n.tagName === 'H2' ||
          (n.querySelector && n.querySelector('#bak')) ||
          (/Version/.test(n.textContent) && n.className === 'mut'))
      )
    ) {
      const x = n.nextSibling;
      d.append(n);
      n = x;
    }
    h.remove();
  });
}
function renderHelp() {
  main.innerHTML = `<div class="pagec help"><button id="hBack">‹ Zurück</button><!--HELP--><p class="mut">Flag Lab 5v5, Version ${VERSION}</p><div class="btns"><button id="bak">Stand vor dem letzten Laden zurückholen</button><button id="rst">Beispiel-Plays und -Defenses wiederherstellen</button></div></div>`;
  foldHelp();
  $('#hBack').onclick = () => go(trail1.pop() || 'off', true);
  $('#rst').onclick = () => {
    let n = 0;
    for (const k of ['plays', 'defenses'])
      Defaults[k].forEach(p => {
        if (!st[k].some(q => q.id === p.id)) {
          st[k].push(clone(p));
          n++;
        }
      });
    save();
    toast(n ? `${n} Beispiele wiederhergestellt.` : 'Alle Beispiele sind bereits vorhanden.');
  };
  $('#bak').onclick = async () => {
    const raw = await DB.get('backup').catch(() => null);
    let b = null;
    try {
      b = normalize(raw);
    } catch (e) {}
    if (!b && raw) {
      download('flaglab-rohstand.json', JSON.stringify(raw), 'application/json');
      return toast('Der Rohstand ist nicht direkt lesbar und wurde als Datei abgelegt.');
    }
    if (!b) return toast('Es gibt keinen früheren Stand.');
    if (
      await ask(
        `<h2>Früheren Stand zurückholen?</h2><p>${b.plays.length} Plays und ${b.defenses.length} Defenses. Der jetzige Stand wird dafür aufgehoben und lässt sich genauso zurückholen.</p>`,
        'Zurückholen'
      )
    )
      replaceAll(b);
  };
}
