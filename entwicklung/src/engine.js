/* Flag-Football-5v5-Simulationsengine. Einheiten: Yards / Sekunden.
   x = 0..25 (links->rechts aus Sicht der Offense), y = 0 an der Line of Scrimmage, positiv = downfield. */
(function (root) {
  'use strict';
  const KO = root.Konst || require('./konstanten.js'),
    K = KO.K; // Modellkonstanten, nicht geeicht
  const SCHED = [0, 0.3, 0.45, 0.65, 1]; // Anteil der nötigen Yards, ab dem ein Play je Down als Erfolg zählt
  const DT = 0.05,
    W = 25,
    EZ = 10,
    FIELD = 50;
  const RULES = { rushDist: 7, passClock: 7, noRun: 5, maxRushers: 2 };

  function rng(seed) {
    let a = seed >>> 0,
      spare = null;
    const r = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.g = () => {
      if (spare !== null) {
        const s = spare;
        spare = null;
        return s;
      }
      const u = Math.sqrt(-2 * Math.log(1 - r())),
        v = 2 * Math.PI * r();
      spare = u * Math.sin(v);
      return u * Math.cos(v);
    };
    return r;
  }
  const hyp = (a, b) => Math.sqrt(a * a + b * b); // Math.hypot ist um ein Vielfaches langsamer
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const RUN_DIRS = [-1.5, -1.25, -0.95, -0.62, -0.32, 0, 0.32, 0.62, 0.95, 1.25, 1.5],
    LANE_SW = [0.35, 0.7],
    LANE_0 = [9];
  const dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
  const DEFAULT_RATING = { speed: 75, agility: 75, hands: 75, arm: 75, accuracy: 75, decision: 75, coverage: 75, pull: 75 };
  const vmaxOf = r => K.vBase + (K.vSpeed * r.speed) / 100;

  /* Situation: yard = eigene Yardline 0..50 (50 = gegnerische Goalline), down 1..4 */
  function situation(s) {
    const yard = clamp(+s.yard, 1, 49),
      goal = FIELD - yard;
    const need = yard < 25 ? 25 - yard : goal;
    const noRun = goal <= RULES.noRun; // AFVD 1-1-4 / 7-1-3-f: nur vor der Goalline
    return { yard, down: +s.down || 1, tryP: s.try === 1 || s.try === 2 ? s.try : 0, goal, need, noRun, back: goal + EZ, own: -yard };
  }

  /* ---- Hilfen für Routen ---- */
  function cornerFactor(px, py, wx, wy, nx, ny) {
    const ax = wx - px,
      ay = wy - py,
      bx = nx - wx,
      by = ny - wy,
      la = hyp(ax, ay),
      lb = hyp(bx, by);
    if (la < 0.01 || lb < 0.01) return 1;
    return (1 + (ax * bx + ay * by) / (la * lb)) / 2;
  }
  function steer(p, dvx, dvy, acc, dt) {
    let ax = dvx - p.vx,
      ay = dvy - p.vy;
    const l = hyp(ax, ay),
      sp = hyp(p.vx, p.vy);
    /* Antritt nach vorn lässt mit dem Tempo nach. Bremsen und Querbeschleunigung im Cut sind schwächer, aus dem Stand gilt in alle Richtungen der Antritt. */
    if (l > 1e-9) {
      const dec = p.dec ? (p.dec * acc) / p.acc : acc,
        side = sp < 1.5 ? acc + ((dec - acc) * sp) / 1.5 : dec,
        c = sp > 1e-6 ? (ax * p.vx + ay * p.vy) / (l * sp) : 0;
      let lim = side;
      if (c > 0) {
        const fw = acc * Math.max(0.3, 1 - (K.aFade * sp) / (p.vmax || 8));
        lim = 1 / Math.sqrt((c * c) / (fw * fw) + (1 - c * c) / (side * side));
      }
      const m = lim * dt;
      if (l > m) {
        ax *= m / l;
        ay *= m / l;
      }
    }
    p.vx += ax;
    p.vy += ay;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  function toPoint(p, x, y, vmax, acc, dt, stop) {
    const dx = x - p.x,
      dy = y - p.y,
      d = hyp(dx, dy);
    if (d < 0.05) return steer(p, 0, 0, acc, dt);
    const v = stop ? Math.min(vmax, Math.sqrt(2 * (p.dec || acc) * K.dPlan * d)) : vmax;
    steer(p, (dx / d) * v, (dy / d) * v, acc, dt);
  }
  /* Seitenlinie: nach außen höchstens so schnell, dass er vor der Linie noch zum Stehen kommt */
  function sideV(p, vx) {
    const s = vx > 0 ? W - p.x : p.x,
      m = Math.sqrt(2 * (p.dec || p.acc) * K.dPlan * Math.max(0, s - K.sideR));
    return clamp(vx, -m, m);
  }
  /* Receiver nahe der Linie: Ist er nach außen zu schnell, geht die ganze Kraft erst ins Bremsen quer, der Rest der Route wartet so lange. Er bleibt im Feld. */
  function steerIn(p, vx, vy, acc, dt) {
    const s = p.vx > 0 ? W - p.x : p.x,
      out = Math.abs(p.vx),
      ax = sideV(p, vx);
    if (s < 5 && out > 1 && out > Math.sqrt(2 * (p.dec || p.acc) * 0.95 * Math.max(0, s - K.sideR))) steer(p, 0, p.vy, acc, dt);
    else steer(p, ax, vy, acc, dt);
    const x = clamp(p.x, 0.4, W - 0.4);
    if (x !== p.x) {
      p.x = x;
      p.vx = 0;
    }
  }
  /* Auf der gezeichneten Linie laufen: von o in Richtung (lx, ly). Abweichungen zieht er sofort glatt, Winkel und Tiefe bleiben wie gezeichnet. */
  function online(p, o, lx, ly, v, dt, d) {
    const l = hyp(lx, ly) || 1,
      ux = lx / l,
      uy = ly / l,
      e = (p.x - o.x) * uy - (p.y - o.y) * ux; // Abstand rechts der Linie
    if (Math.abs(e) > 2.5) {
      /* weit ab, etwa nach Ausweichen: schräg zurück auf die Linie */
      const c = Math.min(0.7, Math.max(0.3, Math.abs(e) / Math.max(1, d)));
      const m = Math.sqrt(1 - c * c),
        g = Math.sign(e) * c;
      return steerIn(p, (ux * m - uy * g) * v, (uy * m + ux * g) * v, p.acc, dt);
    }
    const g = clamp(e * K.lineK, -v * 0.45, v * 0.45),
      m = Math.sqrt(Math.max(0, v * v - g * g));
    steerIn(p, ux * m - uy * g, uy * m + ux * g, p.acc, dt);
  }
  /* Ein Schritt auf der Route. Wird auch für die Vorausschau des QB benutzt. */
  function routeStep(p, S, dt) {
    if (p.wait > 0) {
      p.wait -= dt;
      steer(p, 0, 0, p.acc, dt);
      return;
    }
    const wp = p.wps;
    if (p.wi < wp.length) {
      const w = wp[p.wi],
        dx = w.x - p.x,
        dy = w.y - p.y,
        d = hyp(dx, dy) || 1e-6,
        last = p.wi === wp.length - 1,
        sit = last && p.end === 'sit',
        b = p.dec || p.acc;
      /* Der Cut: bis 90 Grad rund, aber so früh eingeleitet, dass er auf der gezeichneten Linie herauskommt. Je kürzer der Bogen, desto mehr bremst er vorher. */
      let vc = 0.5,
        arc = 0,
        arc0 = 0; // geplanter Beginn des Bogens bei vc
      const bf = w.y < 0.5; // Wege im Backfield: fließend, das Timing mit dem QB zählt
      if (!sit && bf) {
        const n = last ? { x: w.x + p.ex, y: w.y + p.ey } : wp[p.wi + 1];
        vc = p.vmax * (K.cutMin + (1 - K.cutMin) * cornerFactor(p.x, p.y, w.x, w.y, n.x, n.y));
      } else if (!sit) {
        const nx = last ? p.ex : wp[p.wi + 1].x - w.x,
          ny = last ? p.ey : wp[p.wi + 1].y - w.y,
          nl = hyp(nx, ny) || 1,
          cs = clamp((dx * nx + dy * ny) / (d * nl), -1, 1),
          sn = Math.sqrt((1 - cs) / 2); // sin des halben Winkels
        if (d > 0.9 || p.hold) {
          vc = p.vmax;
          if (sn > 0.05) vc = Math.min(vc, Math.sqrt((Math.min(cs < -0.17 ? K.arcBack : K.arcMax, nl * 0.5) * b) / sn));
        } else
          vc = Math.max(1, Math.min(p.vmax, Math.sqrt((Math.min(cs < -0.17 ? K.arcBack : K.arcMax, nl * 0.5) * b) / Math.max(sn, 0.05))));
        const v0 = hyp(p.vx, p.vy);
        arc0 = (K.arcF * vc * vc * sn) / b;
        arc = Math.min((K.arcF * v0 * v0 * sn) / b + v0 * dt * 0.5, arc0 + K.arcTol);
      }
      if (p.hold && !last && wp[p.wi + 1].y > -0.6) vc = 0.8; // erwartet den Ball: vor der LOS abbremsen
      let v = Math.min(p.vmax, Math.sqrt(vc * vc + 2 * b * K.dPlan * (sit ? K.sitDec : 1) * Math.max(0, d - arc0)));
      if (p.mvT > 0) {
        p.mvT -= dt;
        v = Math.min(v, p.vmax * 0.45);
      } // Move vor dem Break kostet Tempo
      if (d < Math.max(sit || bf ? 0.45 : 0.2, arc) || (d < 1.2 && dx * p.vx + dy * p.vy < 0)) {
        p.wi++;
        if (p.wi >= wp.length) p.done = true;
      }
      const o = !bf && p.wi > 0 && p.wi < wp.length && wp[p.wi] === w ? wp[p.wi - 1] : null;
      if (o) return online(p, o, w.x - o.x, w.y - o.y, v, dt, d);
      steerIn(p, (dx / d) * v, (dy / d) * v, p.acc, dt);
      return;
    }
    p.done = true;
    if (p.end === 'sit') {
      toPoint(p, p.sx, p.sy, p.sv || 3, p.acc, dt, true);
      if (p.sv) p.x = clamp(p.x, 0.5, W - 0.5);
      return;
    }
    let ex = p.ex,
      ey = p.ey;
    const side = ex < 0 ? p.x : W - p.x;
    if (Math.abs(ex) > Math.abs(ey) && side < 4) {
      // flache Route: vor der Seitenlinie abbremsen und anspielbar bleiben
      const v = clamp((side - 1.2) * 2.4, 0, p.vmax);
      steerIn(p, Math.sign(ex) * v, ey * v, p.acc, dt);
      return;
    }
    if (side < 1.8) {
      ex = 0;
      ey = ey < -0.5 ? 0 : 1;
    }
    if (p.y > S.back - 1.6 && ey > 0) {
      ey = 0;
      ex = p.x < W / 2 ? 0.6 : -0.6;
    }
    const q = wp[wp.length - 1];
    if (q && q.y >= 0.5 && ex === p.ex && ey === p.ey) return online(p, q, ex, ey, p.vmax, dt, 9);
    steerIn(p, ex * p.vmax, ey * p.vmax, p.acc, dt);
  }
  /* Fangpunkt vorhersagen (Timing-Wurf) */
  function predictCatch(r, from, S) {
    const c = {
      x: r.x,
      y: r.y,
      vx: r.vx,
      vy: r.vy,
      wps: r.wps,
      wi: r.wi,
      wait: r.wait,
      end: r.end,
      ex: r.ex,
      ey: r.ey,
      sx: r.sx,
      sy: r.sy,
      vmax: r.vmax * 0.97,
      acc: r.acc,
      dec: r.dec,
      done: r.done,
      mvT: r.mvT,
      sv: r.sv
    };
    const lw = c.wps[c.wps.length - 1];
    let cutAt = -1,
      wd = lw ? hyp(c.x - lw.x, c.y - lw.y) : 0,
      wi = c.wi;
    for (let t = 0.1; t < 2.7; t += 0.1) {
      if (c.wi < c.wps.length && c.wi !== wi) wi = c.wi;
      const bw = c.wi;
      const w = c.wps[bw];
      let sharp = false;
      if (w) {
        const n = bw + 1 < c.wps.length ? c.wps[bw + 1] : c.end === 'sit' ? null : { x: w.x + c.ex, y: w.y + c.ey };
        sharp = !n || cornerFactor(c.x, c.y, w.x, w.y, n.x, n.y) < 0.85;
      }
      routeStep(c, S, 0.1);
      if (w && bw === c.wps.length - 1 && c.end === 'sit') {
        /* Hitch: Der Ball darf kommen, sobald er sichtbar abbremst, nicht erst im Stand */
        const q = hyp(c.x - w.x, c.y - w.y);
        if (q < K.sitCut && wd >= K.sitCut) cutAt = t;
        wd = q;
      } else if (sharp && c.wi !== bw) cutAt = t;
      const d = hyp(c.x - from.x, c.y - from.y);
      if (flight(d, from) <= t) return { x: c.x, y: c.y, T: flight(d, from), d, cutAt, wi: c.wi };
    }
    return null;
  }
  const flight = (d, q) => K.ballRel + d / (K.ballV + K.ballArm * q.arm);

  const pitchV = d => Math.min(K.pitchMax, K.pitchV + K.pitchVd * d);
  /* Rückwärtspass: früher Treffpunkt auf dem Laufweg des Mitspielers */
  function predictPitch(r, from, S) {
    const c = {
      x: r.x,
      y: r.y,
      vx: r.vx,
      vy: r.vy,
      wps: r.wps,
      wi: r.wi,
      wait: r.wait,
      end: r.end,
      ex: r.ex,
      ey: r.ey,
      sx: r.sx,
      sy: r.sy,
      vmax: r.vmax,
      acc: r.acc,
      dec: r.dec,
      done: r.done,
      hold: !r.rel /* 1 = läuft neben dem Ball mit, 2 = läuft frei seinen Weg */
    };
    for (let t = 0.1; t < 1.6; t += 0.1) {
      if (r.rel === 1)
        steerIn(c, r.vx, c.y < -0.9 ? r.vy : Math.min(0, r.vy), c.acc, 0.1); // läuft neben dem Ballträger mit, an der Linie bremst er
      else if (c.hold && c.wi < c.wps.length && c.wps[c.wi].y > -0.6) steer(c, 0, 0, c.acc, 0.1);
      else routeStep(c, S, 0.1);
      const d = dist(c, from),
        T = 0.1 + d / pitchV(d);
      if (T <= t) return { x: c.x, y: c.y, T, d };
    }
    return null;
  }
  /* Ballweg im Backfield: Liste aus Pitch / Handoff / Fake, danach Pass, Lauf oder Option.
   Ältere Plays (action/actor) werden übersetzt. */
  function ballPath(play) {
    if (Array.isArray(play.steps)) return { steps: play.steps, fin: play.fin || 'pass' };
    const a = play.action || 'pass';
    if (a === 'pass' || !play.actor || play.actor === 'Q') return { steps: [], fin: 'pass' };
    return { steps: [{ k: a === 'fake' ? 'fake' : 'handoff', to: play.actor, opt: false, t: 0 }], fin: a === 'run' ? 'run' : 'pass' };
  }

  /* Vom QB gecallte Optionen: Grundplay, je gestrichelter Weg ein Call, alle zusammen, dazu weitere Ballwege.
   Jeder Call ist ein fertiges Play ohne offene Wahl; Läufer und QB wissen vor dem Snap Bescheid, die Defense nicht. */
  function calls(play) {
    const pl = play.players,
      A = q => (q.alts || []).filter(a => a && a.route && a.route.length && a.k <= (q.route || []).length);
    const use = (q, a) =>
      a
        ? {
            ...q,
            alts: [],
            option: 'none',
            route: (q.route || []).slice(0, a.k).concat(a.route),
            end: a.end || 'go',
            delay: (a.k === 0 && +a.wait) || +q.delay || 0
          }
        : { ...q, alts: [] };
    const mk = f => ({ ...play, paths: [], players: pl.map(q => use(q, f(q))) }),
      L = [{ name: 'Grundplay', play: mk(() => null) }],
      W0 = pl.filter(q => A(q).length);
    for (const q of W0)
      A(q).forEach((a, i, all) =>
        L.push({ name: `${q.id} Option${all.length > 1 ? ' ' + (i + 1) : ''}`, play: mk(k => (k === q ? a : null)) })
      );
    if (W0.length > 1) L.push({ name: 'Alle Optionen', play: mk(k => A(k)[0]) });
    for (const b of play.paths || []) {
      const p = mk(() => null);
      p.steps = b.steps;
      p.fin = b.fin;
      p.snapTo = b.snapTo;
      const s0 = (b.steps || [])[0],
        from = b.snapTo || 'Q',
        y = p.players.find(k => k.id === from),
        q = s0 && p.players.find(k => k.id === s0.to);
      if (b.first) p.players = p.players.map(k => ({ ...k, read: k.id === b.first ? 1 : k.read > 0 ? k.read + 1 : 0 }));
      if (y && q && q !== y && s0.k !== 'pitch' && !q.motion && q.y < -1.5 && hyp(q.x - y.x, q.y - y.y) < 4) {
        let m = 99,
          u = q;
        for (const w of q.route) {
          for (let i = 0; i <= 10; i++) m = Math.min(m, hyp(u.x + ((w.x - u.x) * i) / 10 - y.x, u.y + ((w.y - u.y) * i) / 10 - y.y));
          u = w;
        } // zur Übergabe kurz an den Mitspieler heran
        if (m > 1.4)
          p.players = p.players.map(k =>
            k.id === q.id ? { ...k, route: [{ x: y.x + Math.sign(q.x - y.x || 1), y: y.y }, ...k.route] } : k
          );
      }
      L.push({ name: b.name, play: p });
    }
    return L;
  }
  /* ---- Vorbereitung ---- */
  /* Sprintzeiten: 20 yd und 10-0-10 (hin, Wende, zurück) mit derselben Bewegungsformel wie im Spiel */
  function sprint(q, yd) {
    const p = { x: 0, y: 0, vx: 0, vy: 0, ...q };
    let t = 0;
    while (p.y < yd && t < 9) {
      const y = p.y;
      steer(p, 0, p.vmax, p.acc, 0.01);
      t += 0.01;
      if (p.y >= yd) t -= (0.01 * (p.y - yd)) / (p.y - y);
    }
    return t;
  }
  function shuttle(q) {
    const p = { x: 0, y: 0, vx: 0, vy: 0, ...q };
    let t = 0,
      back = false;
    while (t < 9) {
      const y = p.y;
      if (!back && p.vy * p.vy >= 2 * p.dec * (10 - p.y)) back = true;
      steer(p, 0, back ? -p.vmax : p.vmax, p.acc, 0.01);
      t += 0.01;
      if (back && p.y <= 0) return t - (0.01 * (0 - p.y)) / (y - p.y);
    }
    return t;
  }
  /* Körper aus Reglern oder, falls gemessen, aus den Zeiten im Kader */
  const bodies = new Map();
  const solve = (lo, hi, f) => {
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      if (f(m)) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  function body(r) {
    const b = {
      vmax: vmaxOf(r),
      acc: K.aBase + K.aAgil * r.agility + K.aTempo * (r.speed - 75),
      /* schnelle Leute treten auch besser an */ dec: K.dBase + K.dAgil * r.agility
    };
    if (!(r.t20 > 0) && !(r.t10 > 0)) return b;
    const key = [b.vmax, b.acc, b.dec, r.t20, r.t10, K.aFade].join();
    if (bodies.has(key)) return bodies.get(key);
    if (r.t20 > 0) b.vmax = solve(5, 11, v => sprint({ ...b, vmax: v }, 20) > r.t20);
    if (r.t10 > 0) b.dec = solve(3, 14, d => shuttle({ ...b, dec: d }) > r.t10);
    if (bodies.size > 200) bodies.clear();
    bodies.set(key, b);
    return b;
  }
  /* Jeder Spieler hat von Anfang an alle Felder, in gleicher Reihenfolge. Kommen Felder erst im Spielzug dazu, rechnet der Browser deutlich langsamer. */
  const u = undefined,
    blank = () => ({
      id: u,
      label: u,
      side: u,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      vmax: 0,
      acc: 0,
      dec: 0,
      r: u,
      arm: 0,
      slow: 0,
      hist: u,
      rub: {},
      ab: {},
      isQB: u,
      read: u,
      prio: u,
      hot: u,
      option: u,
      scr: u,
      end: u,
      wait: u,
      wd: u,
      motion: u,
      via: u,
      mset: u,
      stance: u,
      wps: u,
      ex: u,
      ey: u,
      sx: u,
      sy: u,
      wi: u,
      done: u,
      move: u,
      x0: u,
      y0: u,
      s0: u,
      moved: u,
      hold: u,
      bl: u,
      mvDone: u,
      job: u,
      target: u,
      fix: u,
      cd: u,
      bite: u,
      react: u,
      fw: u,
      sitT: u,
      open: u,
      lev: u,
      delay: u,
      align: u,
      hand: u,
      rside: u,
      temper: u,
      inv: u,
      rs: u,
      tp: u,
      jmp: u,
      jt: u,
      go: u,
      brk: u,
      said: u,
      sees: u,
      way: u,
      breakT: u,
      relT: u,
      ws: u,
      drop: u,
      man: u,
      gather: u,
      dir: u,
      pn: u,
      rel: u,
      air: u,
      at: u,
      bx: u,
      by: u,
      pv: u,
      pc: u,
      ln: u,
      scripted: u,
      breakT2: u,
      zone: u,
      deep: u,
      stiff: u,
      ign: u,
      inc: u,
      two: u,
      lure: u,
      sm: u,
      lv: u,
      scN: u,
      scD: u,
      mvT: u,
      mvB: u,
      escS: u,
      sOn: u,
      opt: u,
      sv: u,
      dm: u,
      bal: u,
      run: u,
      fk: u,
      wrong: u,
      took: u,
      stT: u,
      carry: u,
      carryT: u,
      sees0: u,
      saidY: u,
      yS: u,
      bluff: u,
      sink: u,
      tr: u,
      wrongT: u,
      force: u,
      goX: u,
      edge: u,
      hes: u,
      spy: u
    });
  function mkP(src, rating, side, lvl) {
    const r = Object.assign({}, DEFAULT_RATING, rating || {});
    if (lvl) for (const k in DEFAULT_RATING) r[k] = clamp(r[k] + lvl, 0, 100);
    const bd = body(r);
    return Object.assign(blank(), {
      id: src.id,
      label: src.label || src.id,
      side,
      x: src.x,
      y: src.y,
      vx: 0,
      vy: 0,
      ...bd,
      vmax: bd.vmax + (bd.vmax === vmaxOf(r) ? 0 : (K.vSpeed * (lvl || 0)) / 100),
      r,
      arm: r.arm,
      slow: 0,
      hist: []
    });
  }
  function assignMan(def, rec) {
    const out = {},
      rs = rec.slice().sort((a, b) => a.x - b.x),
      used = new Set(),
      autos = [];
    for (const d of def)
      if (d.job === 'man') {
        const t = d.target || 'auto';
        let r = null;
        if (/^#\d$/.test(t)) r = rs[+t[1] - 1];
        else if (t !== 'auto') r = rec.find(q => q.id === t);
        if (r) {
          out[d.id] = r;
          used.add(r.id);
        } else autos.push(d);
      }
    const free = rs.filter(r => !used.has(r.id));
    let best = null,
      bc = 1e9;
    const n = Math.min(autos.length, free.length);
    (function rec2(i, taken, cost, map) {
      if (cost >= bc) return;
      if (i === autos.length) {
        if (Object.keys(map).length === n) {
          bc = cost;
          best = Object.assign({}, map);
        }
        return;
      }
      for (const r of free)
        if (!taken.has(r.id)) {
          taken.add(r.id);
          map[autos[i].id] = r;
          rec2(i + 1, taken, cost + Math.abs(r.x - autos[i].x) + 0.05 * (r.x - autos[i].x) ** 2, map);
          delete map[autos[i].id];
          taken.delete(r.id);
        }
      if (autos.length > free.length) rec2(i + 1, taken, cost + 5, map);
    })(0, new Set(), 0, {});
    if (best) for (const k in best) out[k] = best[k];
    return out;
  }

  /* ================= Ein Spielzug ================= */
  /* ---- Calls der Defense nach Lage ----
   Ein Mix ist eine Defense mit { pool: [Defenses] }. Je Spielzug wird eine gezogen, gewichtet nach Down, Distanz und Feldposition. */
  const LAGE = ['norm', 'short', 'long', 'goal'];
  function lageOf(S) {
    return S.goal <= 6 ? 'goal' : (S.down >= 3 && S.need > 8) || (S.down === 2 && S.need > 15) ? 'long' : S.need <= 5 ? 'short' : 'norm';
  }
  const callW = (d, l) => {
    const v = d.calls && d.calls[l];
    return v == null ? 1 : Math.max(0, +v || 0);
  };
  function pickCall(L, S, seed) {
    const l = lageOf(S),
      w = L.map(d => callW(d, l)),
      sum = w.reduce((a, b) => a + b, 0);
    let u = rng((seed ^ 0x5bd1e995) >>> 0)() * (sum || L.length);
    for (let i = 0; i < L.length; i++) {
      u -= sum ? w[i] : 1;
      if (u < 0) return L[i];
    }
    return L[L.length - 1];
  }
  function simulate(play, defense, sit, team, seed, record) {
    const mixed = defense.pool && defense.pool.length;
    if (mixed) {
      const { pool, ...o } = defense;
      defense = { ...pickCall(pool, situation(sit), seed), ...o };
    }
    let call = null;
    if ((play.paths || []).length || play.players.some(q => (q.alts || []).length)) {
      let L = calls(play);
      const noRun = situation(sit).noRun,
        ok = L.filter(c => !(noRun && c.play.fin === 'run' && (c.play.steps || []).some(q => q.k !== 'fake' && !q.opt)));
      const c = play.call && L.find(k => k.name === play.call);
      if (ok.length) L = ok;
      const u = c || L[Math.floor(seed) % L.length];
      call = u.name;
      play = u.play;
    } // ohne festen Call reihum
    const R = rng(seed),
      S = situation(sit),
      team_ = team || { off: {}, def: {} };
    const frames = record ? [] : null,
      log = [];
    let missed = false;
    const say = (t, m) => {
      if (record) log.push({ t, m });
    };

    const qb = play.snapTo && play.players.some(q => q.id === play.snapTo) ? play.snapTo : 'Q'; // Quarterback ist, wer den Snap bekommt (Art. 3)
    const off = play.players.map(s => {
      const p = mkP(s, team_.off[s.id], 'o');
      p.isQB = s.id === qb;
      p.read = +s.read || 0;
      p.prio = s.prio === 'first' ? 1 : s.prio === 'last' ? -1 : 0;
      p.hot = s.hot === 'man' || s.hot === 'zone' ? s.hot : null;
      p.option = s.option || 'none';
      p.scr = ['back', 'deep', 'route'].includes(s.scr) ? s.scr : 'auto';
      p.end = s.end || 'go';
      p.wait = +s.delay || 0;
      p.wd = p.wait > 0;
      p.motion = s.motion || null;
      p.via = s.via || [];
      p.mset = !!s.mset;
      p.stance = s.id === 'C' && s.stance === true;
      p.wps = (s.route || []).map(w => ({ x: clamp(w.x, 0.6, W - 0.6), y: Math.min(w.y, S.back - 0.8) }));
      const n = p.wps.length;
      if (n) {
        const a = n > 1 ? p.wps[n - 2] : p.motion || s,
          b = p.wps[n - 1],
          l = hyp(b.x - a.x, b.y - a.y) || 1;
        p.ex = (b.x - a.x) / l;
        p.ey = (b.y - a.y) / l;
        p.sx = b.x;
        p.sy = b.y;
      } else {
        p.ex = 0;
        p.ey = 0;
        p.end = 'sit';
        p.sx = (p.motion || s).x;
        p.sy = (p.motion || s).y;
      }
      p.wi = 0;
      p.done = !n;
      p.move = s.move;
      p.x0 = s.x;
      p.y0 = s.y;
      return p;
    });
    const Q = off.find(p => p.isQB),
      qn = qb === 'Q' ? 'QB' : qb,
      recs = off.filter(p => !p.isQB);
    const def = defense.players.map(s => {
      const p = mkP(s, team_.def[s.id], 'd', +defense.level || 0);
      p.job = s.job;
      p.target = s.target;
      p.fix = s.job === 'man' && !!s.target && s.target !== 'auto';
      p.cd = 0;
      p.bite = 0;
      p.react = K.reactBase - K.reactCov * p.r.coverage;
      p.fw = 0;
      p.sitT = 0;
      p.open = 0;
      p.lev = s.lev === 'out' ? 1 : -1;
      p.delay = +s.delay || 0;
      p.align = s.align !== false;
      p.hand = s.hand !== false;
      p.rside = ['arm', 'strong', 'off'].includes(s.rside) ? s.rside : 'auto';
      p.temper = ['agg', 'dis', 'rnd'].includes(s.temper) ? s.temper : 'neu';
      p.inv = s.inv;
      if (s.job === 'zone') {
        const z = s.zone;
        const cap = S.back - 2.5;
        p.zone = { x: z.x, y: Math.min(z.y, cap), rx: z.rx, ry: z.ry };
        p.deep = z.y >= 10;
      }
      p.y = Math.min(p.y, S.back - 1);
      if (p.job === 'rush') p.y = Math.max(p.y, RULES.rushDist);
      return p;
    });
    /* ---- Vorlagen mit Tarnung: gleiche Aufstellung (4-Across), Rotation erst beim Snap ---- */
    const strong = () => {
      let l = 0,
        r = 0;
      for (const o of recs) {
        const x = (o.motion || o).x;
        if (o.id === 'C' && Math.abs(x - W / 2) < 1.5) continue;
        if (x < W / 2) l++;
        else r++;
      }
      return l > r ? -1 : r > l ? 1 : 0;
    };
    let rotN = null;
    if (defense.rot === 'heavy' || defense.rot === 'light') {
      // von der Strong Side aus: Heavy beginnt flach, Light tief. Liegt sie anders als gezeichnet, wird alles gespiegelt
      let s = strong();
      if (!s) s = R() < 0.5 ? 1 : -1;
      rotN = s > 0 ? 'rechts' : 'links';
      const L = def.filter(d => d.job === 'zone').sort((a, b) => a.x - b.x),
        first = defense.rot === 'light',
        a = L[0],
        b = L[L.length - 1];
      if (a && !!a.deep !== !!b.deep && !!(s > 0 ? b : a).deep !== first) {
        const J = L.map(d => ({ x: d.x, y: d.y, zone: d.zone, deep: d.deep }));
        L.forEach((d, i) => {
          const j = J[L.length - 1 - i];
          d.x = W - j.x;
          d.y = j.y;
          d.zone = { ...j.zone, x: W - j.zone.x };
          d.deep = j.deep;
        });
        for (const d of def) if (d.job === 'rush') d.x = W - d.x;
      }
    }
    const dd = defense.dd ? ((S.down >= 3 && S.need > 8) || (S.down === 2 && S.need > 15) ? 1 : S.need <= 5 || S.goal <= 6 ? -1 : 0) : 0; // langes Down: tiefer, kurzes Down: enger
    if (defense.offMan)
      for (const d of def)
        if (d.job === 'man') d.y = clamp(K.offMin + (K.offMax - K.offMin) * (dd > 0 ? 1 : dd < 0 ? 0 : R()), 1, S.back - 1);
    if (dd)
      for (const d of def)
        if (d.job === 'zone') {
          const v = dd > 0 ? K.ddLong : -K.ddShort;
          d.y = clamp(d.y + v * 0.6, 2, S.back - 1);
          d.zone.y = clamp(d.zone.y + v, d.deep ? 9 : 3, Math.max(3, S.back - 2.5));
        }
    /* Anlaufseite des Blitzers: Er wechselt, mit Vorliebe für den Wurfarm oder die Strong Side. Von dort nimmt sein gerader Weg mit Wegerecht den Routen Platz. Nur Vorlagen verschieben den Start, gezeichnete Positionen bleiben. */
    for (const d of def)
      if (d.job === 'rush') {
        const arm = Q.r.left ? -1 : 1,
          st0 = strong() || arm,
          u = R(),
          m = d.rside !== 'auto' ? d.rside : u < K.rsArm ? 'arm' : u < K.rsArm + K.rsStrong ? 'strong' : 'off',
          dx = d.x - Q.x;
        d.rs = m === 'arm' ? arm : m === 'strong' ? st0 : -arm;
        if (defense.shell) d.x = clamp(Q.x + d.rs * Math.max(K.rsOff, Math.abs(dx)), 1, W - 1);
        else if (d.rside === 'auto' && Math.abs(dx) > 0.8) d.rs = Math.sign(dx);
      }
    let shown = true;
    if (defense.shell) {
      shown = R() < K.shell;
      if (!shown)
        for (const d of def)
          if (d.job === 'zone') {
            d.x = d.zone.x;
            d.y = clamp(d.zone.y - (d.deep ? 3 : 0.5), 4, S.back - 1);
          }
    }
    const bluff =
      defense.fakeB && R() < K.fakeB * (dd < 0 ? 1.4 : dd > 0 ? 0.6 : 1)
        ? def
            .filter(d => d.job === 'zone' && !d.deep)
            .concat(def.filter(d => d.job === 'zone'))
            .concat(def.filter(d => d.job === 'man'))[0]
        : null;
    if (bluff) bluff.bluff = K.fakeBT;
    const manMap = assignMan(
      def,
      recs.map(r => ({ id: r.id, x: r.x }))
    );
    for (const d of def)
      if (d.job === 'man') {
        const m = manMap[d.id];
        d.man = m ? recs.find(r => r.id === m.id) : null;
        if (d.man) {
          if (d.align) d.x = clamp(d.man.x + d.lev * 0.5 * (d.man.x < W / 2 ? -1 : 1), 0.7, W - 0.7);
        } else {
          d.job = 'zone';
          d.zone = { x: W / 2, y: Math.min(12, S.back - 2.5), rx: 8, ry: 6 };
          d.deep = true;
        }
      }
    /* Zwei oder mehr im Backfield: Die Defense erkennt die Formation meistens und reagiert unterschiedlich:
     cover = niemand geht, alle werden abgedeckt; one / two = so viele stehen an der LOS und blitzen, sobald Fake oder Übergabe das Rushen freigeben. */
    const back2 = recs.filter(r => !r.motion && r.y < -1.5 && dist(r, Q) < 5).sort((a, b) => dist(a, Q) - dist(b, Q))[0];
    let react2 = 'norm',
      duo = [];
    if (back2 && defense.los !== 'no') {
      const free = def.filter(d => d.job !== 'rush'),
        mx = (Q.x + back2.x) / 2,
        own = free.filter(d => d.y <= 2.2);
      if (['cover', 'one', 'two'].includes(defense.los)) react2 = defense.los;
      else if (defense.los === 'mix') {
        const KN = ['norm', 'cover', 'one', 'two'],
          M = defense.mix || [25, 34, 30, 11];
        let u = R() * (M.reduce((a, b) => a + b, 0) || 1),
          i = 0;
        while (i < 3 && u >= M[i]) u -= M[i++];
        react2 = KN[i];
      } else if (own.length) react2 = own.length > 1 ? 'two' : 'one';
      else if (
        R() <
        (defense.perfect ? 2 : 1) * clamp(K.recogB + (def.reduce((a, d) => a + d.r.decision, 0) / def.length - 75) / 100, 0.3, 0.95)
      ) {
        const u = R();
        react2 = u < 0.45 ? 'cover' : u < 0.85 ? 'one' : 'two';
      }
      if (react2 === 'cover') {
        for (const d of def)
          if (d.job === 'rush') {
            d.job = 'zone';
            d.man = null;
            d.zone = { x: mx, y: Math.min(5, S.back - 3), rx: 5, ry: 4 };
            d.deep = false;
          }
        duo = def
          .filter(d => d.man === back2 || (d.job === 'zone' && !d.deep))
          .sort((a, b) => Math.abs((a.zone || a).x - mx) - Math.abs((b.zone || b).x - mx))
          .slice(0, 2);
      } else if (react2 !== 'norm') {
        const rank = d =>
          own.includes(d)
            ? -99
            : d.man === back2
              ? -50
              : d.job === 'zone'
                ? d.zone.y + 0.4 * Math.abs(d.zone.x - mx)
                : 20 + Math.abs(d.man.x - mx);
        const n = react2 === 'two' ? 2 : 1;
        free
          .slice()
          .sort((a, b) => rank(a) - rank(b))
          .slice(0, n)
          .forEach((d, i) => {
            d.spy = true;
            if (!own.includes(d)) d.x = clamp(mx + (n > 1 ? (i ? 2 : -2) : 0) + 0.8 * R.g(), 0.7, W - 0.7);
          });
      }
    }
    const all = off.concat(def);
    /* Streuung von Play zu Play: Aufstellung, Tagesform, Reaktion, Timing */
    for (const p of all) {
      const q = p.side === 'd';
      p.vmax *= 1 + 0.03 * R.g();
      {
        const u = 1 + 0.06 * R.g();
        p.acc *= u;
        p.dec *= u;
      }
      if (q) {
        p.x = clamp(p.x + 0.6 * R.g(), 0.6, W - 0.6);
        p.y = Math.max(p.job === 'rush' ? RULES.rushDist : 1, p.y + 0.6 * R.g());
        p.react *= clamp(1 + K.reactSpread * R.g(), 0.5, 1.8);
        if (p.zone) p.zone = { x: p.zone.x + 0.6 * R.g(), y: p.zone.y + 0.7 * R.g(), rx: p.zone.rx, ry: p.zone.ry };
        if (p.job === 'rush') p.delay += K.rushDelay + Math.abs(0.1 * R.g());
      } else {
        p.wait += Math.abs(0.05 * R.g());
        p.wps = p.wps.map(w => ({ x: clamp(w.x + 0.25 * R.g(), 0.6, W - 0.6), y: w.y + 0.35 * R.g() }));
      }
    }

    for (const d of def) if (d.spy) d.y = 0.8;
    let t = 0,
      phase = 'pre',
      holder = Q,
      ball = { x: Q.x, y: Q.y, z: 1 },
      result = null,
      near = null,
      th = null,
      holderSince = 0;
    let rcv = recs,
      ballD = null,
      offD = null,
      offT = null; // wen die Defense decken muss; wer den Ball und wer den Abgebenden nimmt
    let passer = Q,
      prev = Q,
      handed = false,
      faked = false,
      readT0 = 0,
      lastEye = Q,
      eyeId = null,
      si = 0,
      holdT = 0,
      ownT = 0,
      pt = null,
      go = 0, // freier Ablauf: läuft schon, kann bis zur LOS aber noch pitchen oder werfen
      noGo = 0,
      nx = 0, // Ballwechsel bisher
      pumpN = -1, // an dieser Station schon angetäuscht
      mates = null,
      evs = [], // Ballwechsel und Fakes: Je mehr in kurzer Zeit, desto eher irrt sich die Defense
      hasty = null, // geht zu früh auf den Lauf
      hastyT = -9,
      late1 = null, // Spy: sammelt an der LOS späte Releases aus dem Backfield auf
      rear = [], // wer beim Ballwechsel oder Fake hinter der LOS war
      slots = null, // wer gerade ins Backfield darf
      twin = null, // nimmt denselben Mann wie der Zugeteilte
      twinT = -9,
      passEv = -9,
      passT = -9,
      biteP = null,
      fakeT = -9;
    const bp = ballPath(play),
      flow = bp.fin === 'flow',
      fin = flow ? 'option' : bp.fin,
      steps = bp.steps.map(q => ({ k: q.k, opt: !!q.opt, t: q.t == null ? 0.4 : +q.t, p: off.find(o => o.id === q.to) })).filter(q => q.p),
      done = [],
      skip = [];
    if (S.noRun && fin === 'run' && steps.some(q => q.k !== 'fake' && !q.opt)) {
      return {
        type: 'illegal',
        yards: 0,
        td: false,
        success: false,
        t: 0,
        seed,
        frames: [],
        log: [{ t: 0, m: 'Laufspielzug in der No-Run-Zone ist nicht erlaubt.' }],
        S,
        done,
        skip,
        call
      };
    }
    const canRun = () => !S.noRun && (passer !== Q || handed); // QB nur, wenn er den Ball zurückbekommen hat (7-1-3-e)

    const snap = () => {
      if (frames)
        frames.push({
          t,
          ph: phase,
          b: [ball.x, ball.y, ball.z],
          h: holder ? holder.id : null,
          eye: phase === 'live' && holder === passer ? eyeId : null,
          p: all.map(p => [p.x, p.y])
        });
    };
    /* ---- Abstimmungsfehler der Defense ---- */
    const errs = [],
      perfect = !!defense.perfect,
      eRate = perfect ? 0 : defense.err == null ? 1 : +defense.err,
      slip = (d, base, tag) =>
        API.force && tag in API.force
          ? R() < API.force[tag]
          : R() < base * eRate * clamp(1 + (75 - (d.r.coverage + d.r.decision) / 2) / 40, 0.35, 2);
    /* Fehler des QB: wie bei der Defense benannt. qperf = perfekte Ausführung der Offense: keine QB-Fehler, präzise Würfe, keine Drops */
    const qerrs = [],
      qRate = defense.qperf ? 0 : 1,
      qSlip = (base, rating, tag) =>
        API.force && tag in API.force ? R() < API.force[tag] : R() < base * qRate * clamp(1 + (75 - rating) / 25, 0.3, 2.5),
      who = () => (passer === Q ? qn : passer.label),
      qBust = (k, m) => {
        qerrs.push(k);
        say(t, 'Fehler: ' + m);
      };
    let brave = null,
      late = null,
      forced = false;
    const bust = (k, m) => {
      errs.push(k);
      say(t, 'Fehler: ' + m);
    };
    const manRule = defense.man === 'run' || defense.man === 'pass' ? defense.man : 'auto';
    for (const d of def)
      if (d.job === 'zone') {
        d.stiff = slip(d, K.eStiff, 'stiff');
        d.ign = {};
      }
    /* Reaktionsschema: aggressiv springt auf Breaks und Fakes, diszipliniert bleibt in seiner Aufgabe und kommt dafür etwas später */
    for (const d of def) {
      d.tp = d.temper === 'rnd' ? ['agg', 'neu', 'dis'][Math.floor(R() * 3)] : d.temper;
      d.jmp = d.tp === 'agg' ? -K.jmpAgg : d.tp === 'dis' ? K.jmpDis : 0;
      d.jt = 0;
    }
    /* Zuteilung bei Ballwechseln: Der Blitzer bleibt am QB oder folgt dem Ball; die anderen dürfen nach dem Ballwechsel hinein, müssen aber nicht */
    const theQB = off.find(o => o.id === 'Q') || Q,
      main = def.find(d => d.job === 'rush'),
      blitz = ['qb', 'ball'].includes(defense.blitz) ? defense.blitz : 'auto'; // auto: deal() vergleicht Position und Tempo
    const invMax = defense.inMax === 'frei' ? 9 : [1, 2, 3].includes(+defense.inMax) ? +defense.inMax : K.invMax,
      useSpy = defense.spy !== 'off',
      nRush = def.filter(d => d.job === 'rush').length;
    for (const d of def)
      d.go =
        d.inv === 'go' ||
        (d.inv !== 'stay' &&
          R() <
            (d.job === 'man' ? K.invMan : K.invZone) +
              (d.tp === 'agg' ? K.invTp : d.tp === 'dis' ? -K.invTp : 0) +
              (blitz === 'ball' ? 0 : 0.08));
    /* Wer die Breaks der Receiver liest: guten Leuten gelingt das fast immer, mit Fehlern nicht in jedem Play */
    for (const d of def) {
      d.brk = {};
      d.said = {};
      d.ws = {};
      d.sees = !d.stiff && (R() < clamp(K.seeBase + K.seeSkill * ((d.r.coverage + d.r.decision) / 2 - 75), 0.4, 0.97) || perfect);
    }

    /* ---- Vor dem Snap: Shift, Motion und Antwort der Defense ---- */
    const movers = recs.filter(r => (r.motion && dist(r, r.motion) > 0.1) || (r.motion && r.via.length)),
      live = movers.filter(r => !r.mset).slice(0, 1),
      sets = movers.filter(r => !live.includes(r));
    const zsh = {};
    if (movers.length) {
      const sp = 5,
        dev = def.map(d => ({ d, off: d.man && d.align ? d.x - d.man.x : 0 }));
      const plan = (r, t0) => {
        const p = [{ x: r.x, y: r.y }, ...r.via, r.motion],
          c = [0];
        for (let i = 1; i < p.length; i++) c.push(c[i - 1] + dist(p[i], p[i - 1]));
        return { r, p, c, t0, dur: c[c.length - 1] / sp };
      };
      const A = sets.map(r => plan(r, 0)),
        t1 = A.length ? Math.max(...A.map(q => q.dur)) + 1 : 0,
        B = live.map(r => plan(r, t1)),
        end = t1 + (B.length ? B[0].dur : 0); // nach einem Shift 1 s stillstehen
      const at = (q, k) => {
        const l = clamp(k * sp, 0, q.c[q.c.length - 1]);
        let i = 1;
        while (i < q.c.length - 1 && q.c[i] < l) i++;
        const g = q.c[i] - q.c[i - 1] || 1,
          u = (l - q.c[i - 1]) / g,
          a = q.p[i - 1],
          b = q.p[i];
        return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, dx: (b.x - a.x) / g, dy: (b.y - a.y) / g };
      };
      t = -end;
      if (A.length) say(t, `Shift: ${sets.map(r => r.label).join(', ')}`);
      if (B.length) say(t1 - end, `${live[0].label} geht in Motion`);
      /* Entscheidung der Defense: mitlaufen, übergeben, Zonen verschieben */
      const fin2 = r => (r.motion ? r.motion : r),
        men = def.filter(d => d.job === 'man' && d.man),
        loose = men.filter(d => !d.fix),
        t0 = B.length ? B[0].t0 : 0;
      const nx = assignMan(
        loose.map(d => ({ id: d.id, x: d.x, job: 'man', target: 'auto' })),
        recs.filter(r => loose.some(d => d.man === r)).map(r => ({ id: r.id, x: fin2(r).x }))
      );
      const chg = loose.filter(d => nx[d.id] && nx[d.id].id !== d.man.id),
        pass = chg.length > 1 && (manRule === 'pass' || (manRule === 'auto' && R() < 0.6));
      const delay = {};
      for (const d of def) delay[d.id] = 0.25 + d.react * 0.6 + 0.15 * R();
      if (pass) {
        const old = chg.map(d => d.man),
          bad = chg.find(d => slip(d, K.ePre, 'pre'));
        chg.forEach(d => (d.man = recs.find(r => r.id === nx[d.id].id)));
        t = t0 - end + 0.3;
        say(t, `${chg.map(d => d.label).join(' und ')} übergeben die Mannzuordnung`);
        if (bad) {
          const i = chg.indexOf(bad);
          bad.wrong = old[i];
          bad.wrongT = 1.1 + 0.8 * R();
          bust('man', `${bad.label} bekommt die Übergabe nicht mit, ${bad.man.label} ist zunächst frei`);
        }
      } else
        for (const d of men)
          if (movers.includes(d.man)) {
            t = (sets.includes(d.man) ? 0 : t0) - end + 0.3;
            if (slip(d, K.eLate, 'late')) {
              delay[d.id] += 1.5;
              bust('man', `${d.label} läuft bei der Bewegung von ${d.man.label} zu spät mit`);
            } else say(t, `${d.label} läuft mit ${d.man.label} mit`);
          }
      const mean = f => recs.reduce((q, r) => q + f(r), 0) / recs.length,
        sh = clamp((mean(r => fin2(r).x) - mean(r => r.x)) * 0.75, -2.6, 2.6);
      if (Math.abs(sh) > 0.4 && defense.zshift !== false) {
        const zs = def.filter(d => d.job === 'zone');
        if (zs.length) {
          t = t0 - end + 0.4;
          say(t, `Zone verschiebt nach ${sh < 0 ? 'links' : 'rechts'}`);
        }
        for (const d of zs) {
          if (slip(d, K.eShift, 'noshift')) {
            bust('zone', `${d.label} verschiebt nicht mit`);
            continue;
          }
          zsh[d.id] = sh * (d.deep ? 0.6 : 1);
          d.zone.x = clamp(d.zone.x + zsh[d.id], 2, W - 2);
          d.goX = clamp(d.x + zsh[d.id], 0.6, W - 0.6);
        }
      }
      for (let k = 0; k < end; k += DT) {
        t = k - end;
        for (const q of A.concat(B)) {
          if (k < q.t0) continue;
          const c = at(q, k - q.t0);
          q.r.x = c.x;
          q.r.y = c.y;
        }
        for (const e of dev) {
          const d = e.d;
          let gx = null;
          if (d.job === 'man' && d.man && d.align && k > delay[d.id]) {
            const m = d.wrongT ? d.wrong : d.man;
            if (d.wrongT || movers.includes(m) || chg.includes(d))
              gx = clamp(m.x + (m.x > W / 2 ? 1 : -1) * Math.abs(e.off) * (d.lev < 0 ? -1 : 1), 0.7, W - 0.7);
          } else if (d.goX != null && k > t0 + delay[d.id]) gx = d.goX;
          if (gx != null) d.x += clamp(gx - d.x, -5.2 * DT, 5.2 * DT);
        }
        snap();
      }
      for (const q of A.concat(B)) {
        q.r.x = q.r.motion.x;
        q.r.y = q.r.motion.y;
      }
      for (const q of B) {
        const c = at(q, 99);
        q.r.vx = c.dx * sp;
        q.r.vy = Math.min(0, c.dy * sp);
        q.r.wait = 0;
      }
    } else if (record)
      for (let k = 0; k < 10; k++) {
        t = (k - 10) * DT;
        snap();
      }
    t = 0;
    phase = 'live';
    if (call) say(0, 'Call: ' + call);
    if (defense.shell)
      say(
        0,
        (shown ? 'Defense steht getarnt in einer Reihe und rotiert erst jetzt' : 'Die Aufstellung hat die Coverage verraten') +
          (rotN ? `, Strong Side ${rotN}` : '')
      );
    if (react2 === 'cover') say(0, 'Defense erkennt zwei im Backfield und deckt alle ab, niemand rusht');
    else {
      const L = def.filter(d => d.spy).map(d => d.label);
      if (L.length) say(0, `${L.join(' und ')} ${L.length > 1 ? 'stehen' : 'steht'} direkt an der LOS`);
    }
    say(0, qb === 'Q' ? 'Snap' : `Snap direkt an ${Q.label}`);
    if (call) for (const d of def) if (d.man && d.man.y < -1.5 && !d.man.motion && dist(d.man, Q) < 4) d.slow = 0.5; // wer von beiden den Snap nimmt, sieht der Manndecker erst danach

    /* Spielerspezifisches, langsam wechselndes Einschätzungsrauschen des QB */
    const evNoise = {};
    let noiseT = -1;
    const decSkill = p => 0.5 + p.r.decision / 150; // 75 -> 1.0
    const sharp = p => Math.pow(2, -(p.r.decision - 75) / K.qDec); // Fehlerfaktor: 100 -> 0,5, 75 -> 1, 50 -> 2
    const tempo = p => Math.pow(2, (p.r.decision - 75) / K.qTempo); // Lesetempo
    /* ---- Blick des Ballhalters ----
     Er sieht nur, was im Sichtfeld um seinen aktuellen Read liegt. Verteidiger außerhalb kennt er von seinem letzten Blick. */
    let gz = null,
      perT = -1,
      perL = null,
      mem = {};
    const snapMem = () => {
        const m = {};
        for (const d of def) m[d.id] = { x: d.x, y: d.y, vx: d.vx, vy: d.vy, t };
        return m;
      },
      MEM = {};
    for (const p of off) MEM[p.id] = snapMem();
    mem = MEM[Q.id];
    /* Ballwechsel: Jeder kennt nur, was er selbst gesehen hat. Der neue Ballhalter hat das Bild vom Snap und dazu, was in Laufrichtung vor ihm liegt. */
    function takeOver(p) {
      mem = MEM[p.id];
      perT = -1;
      const v = hyp(p.vx, p.vy),
        ux = v > 1 ? (p.vx / v) * 0.6 : 0,
        a = Math.atan2(ux, 1);
      for (const d of def) {
        const dx = d.x - p.x,
          dy = d.y - p.y,
          l = hyp(dx, dy);
        let g = Math.abs(Math.atan2(dx, dy) - a);
        if (g > Math.PI) g = 2 * Math.PI - g;
        if (l <= 3.5 || g * 57.3 <= K.newFov) {
          const h = l <= 3.5 ? d : d.hist[Math.max(0, d.hist.length - 1 - Math.round(K.perLag / DT))] || d;
          Object.assign(mem[d.id], { x: h.x, y: h.y, vx: d.vx, vy: d.vy, t, n: (mem[d.id].n || 0) + 1 });
        }
      }
      if (API.onSwap)
        API.onSwap({
          t,
          to: p.id,
          x: p.x,
          y: p.y,
          dir: a,
          def: def.map(d => ({ x: d.x, y: d.y, seen: mem[d.id].t === t }))
        }); /* nur für Tests */
    }
    /* Winkel zur Blickrichtung in Grad, 0 im Nahbereich, 180 während des Blickwechsels */
    const gazeA = (x, y) => {
      const dx = x - passer.x,
        dy = y - passer.y,
        l = hyp(dx, dy);
      if (l < 3.5) return 0;
      if (!gz || t < gz.at) return 180;
      const g = gz.r,
        gx = g.x + g.vx * 0.3 - passer.x,
        gy = g.y + g.vy * 0.3 - passer.y,
        m = hyp(gx, gy) || 1;
      return Math.acos(clamp((dx * gx + dy * gy) / l / m, -1, 1)) * 57.3;
    };
    const inView = (x, y) => gazeA(x, y) <= clamp(K.qFov * (1 + (passer.r.decision - 75) / 250), 5, 90);
    /* Scharf im Sichtfeld. Am Rand nur verspätet, ungenau und nicht jeder: Dort fällt ihm höchstens Bewegung auf. */
    function see() {
      for (const d of def) {
        const m = mem[d.id],
          near = dist(d, passer) <= 3.5;
        if (inView(d.x, d.y) && !(gz && gz.miss && gz.miss.has(d.id) && !near)) {
          const e = exp[d.id],
            h = e && e.rot && !near ? d.hist[Math.max(0, d.hist.length - 1 - Math.round(K.rotLag / DT))] || d : d;
          /* wer unerwartet rotiert, wird erst verspätet richtig eingeordnet */ m.x = h.x;
          m.y = h.y;
          m.vx = h === d ? d.vx : 0;
          m.vy = h === d ? d.vy : 0;
          m.t = t;
          m.n = (m.n || 0) + 1;
        } else if (gz && gz.per.has(d.id) && gazeA(d.x, d.y) <= K.perFov) {
          const h = d.hist[Math.max(0, d.hist.length - 1 - Math.round(K.perLag / DT))] || d,
            o = gz.per.get(d.id);
          m.x = h.x + o[0];
          m.y = h.y + o[1];
          m.vx = h.vx * 0.5;
          m.vy = h.vy * 0.5;
          m.t = Math.max(m.t, t - K.perLag);
        }
      }
    }
    /* ---- Erwartung vor dem Snap ----
     Wen er nicht sieht, vermutet er dort, wo ihn die Aufstellung erwarten lässt. Eine getarnte Defense steht vor dem Snap falsch, bis er die Rotation erkennt. */
    const exp = {};
    for (const d of def) {
      const z = d.zone,
        rot = z && d.job === 'zone' && hyp(z.x - d.x, z.y - d.y) > K.rotMin;
      exp[d.id] =
        d.job === 'rush'
          ? null
          : d.job === 'man' && d.man
            ? { r: d.man }
            : { x: rot ? d.x : z ? z.x : d.x, y: rot ? d.y + (d.y >= 9 ? 3 : 0.5) : z ? z.y : d.y, rot, zx: z && z.x, zy: z && z.y };
    }
    /* Verteidiger, wie der Ballhalter sie im Kopf hat */
    const per = () => {
      if (perT === t && perL) return perL;
      perT = t;
      return (perL = def.map(d => {
        const m = mem[d.id],
          age = t - m.t,
          a = Math.min(age, 0.15);
        let x = m.x + m.vx * a,
          y = m.y + m.vy * a,
          vx = m.vx,
          vy = m.vy;
        const e = exp[d.id];
        if (age > 0.15) {
          const g = e && (e.r ? (cov0 === 'zone' ? e.at : e.r) : cov0 === 'man' && e.rot ? e.near : e);
          if (g) {
            const dx = g.x - x,
              dy = g.y + (e.r && g === e.r ? 1 : 0) - y,
              l = hyp(dx, dy),
              k = Math.min(l, d.vmax * K.expV * (age - 0.15));
            if (l > 0.01) {
              x += (dx / l) * k;
              y += (dy / l) * k;
            }
            if (l - k < 0.3) {
              vx = g.vx || 0;
              vy = g.vy || 0;
            } else {
              vx = (dx / l) * d.vmax * K.expV;
              vy = (dy / l) * d.vmax * K.expV;
            }
          } else {
            const b = Math.min(age, 0.4) - a;
            x += vx * b;
            y += vy * b;
          }
        }
        return { id: d.id, x, y, vx, vy, vmax: d.vmax, dec: d.dec, job: d.job, cd: d.cd, react: 0.2 };
      }));
    };
    /* Trägheit: Wer vom Fangpunkt weg läuft, muss dieses Tempo erst abbauen */
    const turnT = (d, x, y, pt) => {
      const dx = pt.x - x,
        dy = pt.y - y,
        l = hyp(dx, dy);
      return l < 0.5 ? 0 : (K.turnT * Math.max(0, -(d.vx * dx + d.vy * dy) / l)) / d.dec;
    };
    const qMargin = (d, pt, T) => {
      const x = d.x + d.vx * d.react,
        y = d.y + d.vy * d.react;
      return hyp(x - pt.x, y - pt.y) - d.vmax * K.qSpd * Math.max(0, T - d.react - turnT(d, x, y, pt));
    };
    const lag = () => K.qLag * sharp(passer),
      ant = () => clamp(K.qAnt + K.qAntDec * (passer.r.decision - 75), 0, 0.6) + (gz ? Math.max(0, (gz.go || t + lag()) - t) : 0); // so früh vor dem Break traut er sich den Wurf zu
    function lookAt(i) {
      const n = reads[i],
        o = gz ? gz.r : null,
        w = o
          ? Math.acos(
              clamp(
                ((o.x - passer.x) * (n.x - passer.x) + (o.y - passer.y) * (n.y - passer.y)) / (dist(o, passer) * dist(n, passer) || 1),
                -1,
                1
              )
            ) * 57.3
          : 0;
      gz = {
        i,
        r: n,
        at: o ? t + (K.qFix + (K.qTurn * w) / 90) / tempo(passer) : Math.max(t, readT0 + 0.35),
        n: gz ? gz.n + 1 : 1,
        held: 0,
        dm: 0,
        per: new Map(
          def.filter(() => R() > K.perMiss).map(d => [d.id, [R.g() * K.perNoise * sharp(passer), R.g() * K.perNoise * sharp(passer)]])
        ),
        miss: new Set(def.filter(() => R() < qRate * Math.min(0.5, K.qMiss * sharp(passer))).map(d => d.id))
      };
    }
    const down4 = S.down >= 4 ? 1 : S.down === 3 ? 0.55 : 0.2;
    const value = y => {
      let v = Math.min(Math.max(y, -4), S.goal);
      v = v > 15 ? 15 + (v - 15) * 0.6 : v;
      if (y >= S.need) v += 4 + 6 * down4;
      else v *= 1 - 0.55 * down4;
      if (y >= S.goal) v += 9;
      return v;
    };
    /* Wer gerade falsch zugeordnet ist, reagiert später auf einen Ball zu diesem Receiver */
    const conf = (d, r) => {
      if (!r) return 0;
      if (d.wrong && t < d.wrongT && r !== d.wrong) return 0.55;
      if (d.job !== 'zone') return 0;
      if (d.ign[r.id] > t) return 0.6;
      if (d.carry && t < d.carryT && r !== d.carry) return 0.5;
      return d.stiff && hyp((r.x - d.zone.x) / d.zone.rx, (r.y - d.zone.y) / d.zone.ry) > 1 ? 0.4 : 0;
    };
    function margin(d, pt, T, r) {
      const rt =
        (d.fk ? d.fk.t + 0.1 : 0) +
        d.react +
        (d.job === 'man' ? 0 : -0.02) +
        conf(d, r) -
        (d.job === 'zone' && d.sees && d.inc === r ? d.react * 0.4 : 0) +
        d.react * d.jmp;
      const x = d.x + d.vx * rt,
        y = d.y + d.vy * rt;
      return hyp(x - pt.x, y - pt.y) - d.vmax * 0.8 * Math.max(0, T - rt - turnT(d, x, y, pt));
    }
    function evaluate(r, from) {
      if (r.dm && r.dm.st < 2) return null; // gecallter Double Move: Der QB wartet auf den zweiten Break
      const c = predictCatch(r, from, S);
      if (!c) return null;
      if (c.x < 0.3 || c.x > W - 0.3 || c.y > S.back - 0.3) return null;
      if (S.noRun && c.y < 0.6) return null; // Pass muss die LOS überqueren (7-1-3-f)
      if (c.cutAt > ant()) return null; // zu früh: Cut kommt erst noch
      if (c.d > K.rangeBase + K.rangeArm * from.arm) return null;
      let m = 9,
        near = null;
      const VD = r.bl ? per().filter(d => d.id !== r.bl) : per();
      for (const d of VD) {
        if (d.job === 'rush' && c.y > 3) continue;
        const k = qMargin(d, c, c.T);
        if (k < m) {
          m = k;
          near = d;
        }
      }
      let p = K.qComp - K.qCompD * c.d - K.qCompD2 * c.d * c.d;
      let pi = 0.004 + 0.0005 * c.d;
      if (m < K.qOpen) {
        const q = clamp(m / K.qOpen, 0, 1);
        p *= K.qTight + (1 - K.qTight) * q;
        pi += K.qTightI * (1 - q) * (1 - q);
      }
      /* Wurflinie */
      const dx = c.x - from.x,
        dy = c.y - from.y,
        L2 = dx * dx + dy * dy;
      for (const d of VD) {
        const u = ((d.x + d.vx * 0.3 - from.x) * dx + (d.y + d.vy * 0.3 - from.y) * dy) / L2;
        if (u < 0.15 || u > 0.88) continue;
        const z = 2 + 0.8 + c.T * c.T * 5.35 * u * (1 - u);
        if (z - 0.8 > 2.75) continue;
        const lx = from.x + dx * u,
          ly = from.y + dy * u,
          k = hyp(d.x + d.vx * 0.3 - lx, d.y + d.vy * 0.3 - ly) - d.vmax * K.qLane * Math.max(0, c.T * u - d.react);
        if (k < 1) {
          const q = clamp(1 - k, 0, 1);
          p *= 1 - 0.5 * q;
          pi += 0.09 * q;
        }
      }
      /* Raum nach dem Catch */
      let front = 9;
      for (const d of VD)
        if (d !== near && d.job !== 'rush') {
          const k = qMargin(d, { x: c.x, y: c.y + 4 }, c.T + 0.4);
          if (k < front) front = k;
        }
      const yac = clamp(m * 0.9 + clamp(front, 0, 5) * 0.5, 0.5, 9);
      const cost = K.qInt * (S.down >= 4 ? 0.35 : 1);
      return { c, m, p, pi, nid: near && near.id, ev: p * value(c.y + (c.y >= S.goal ? 0 : yac)) - pi * cost, r };
    }
    /* Coverage-Read des QB: Vor dem Snap liest er Aufstellung und Motion, nach dem Snap prüft er nach. Aus einer getarnten Reihe lässt sich ohne Motion nichts herauslesen. */
    const useHot = off.some(o => o.hot && o.read > 0),
      nM = def.filter(d => d.job === 'man').length,
      nZ = def.filter(d => d.job === 'zone').length,
      truth = nM >= 3 && nM > nZ ? 'man' : nZ >= 3 && nZ > nM ? 'zone' : null,
      CN = { man: 'Mann', zone: 'Zone' },
      hidden = !!defense.shell && shown;
    const guess = ok => {
      const c = R() < ok;
      return truth ? (c ? truth : truth === 'man' ? 'zone' : 'man') : c ? null : R() < 0.5 ? 'man' : 'zone';
    };
    let cov2 = false;
    let cov = guess(
        hidden
          ? 0.5 + (live.length ? K.covMot : 0)
          : clamp(K.covPre + 0.004 * (Q.r.decision - 75) + (live.length ? K.covMot : 0), 0.45, 0.92)
      ),
      cov0 = cov;
    if (useHot || hidden) say(0, `${qn} erwartet ${cov ? CN[cov] : 'eine Mischdeckung'}`);
    for (const d of def) {
      const e = exp[d.id];
      if (!e) continue;
      e.at = { x: d.x, y: d.y + 0.5 };
      if (e.rot)
        e.near = rcv
          .concat(off)
          .filter(o => o !== Q)
          .sort((a, b) => dist(a, d) - dist(b, d))[0];
    }
    /* Rotation erkennen: Er muss einen falsch vermuteten Verteidiger gesehen haben oder genug Zeit bekommen */
    let rotT = Object.values(exp).some(e => e && e.rot) ? K.rotSee * sharp(Q) * (0.7 + 0.6 * R()) : 0,
      rotOk = !rotT;
    function readRot() {
      if (rotOk || t < rotT * (def.some(d => exp[d.id] && exp[d.id].rot && mem[d.id].n > 3) ? 0.75 : 1)) return;
      rotOk = true;
      for (const d of def) {
        const e = exp[d.id];
        if (e && e.rot) {
          e.rot = false;
          e.x = e.zx;
          e.y = e.zy;
        }
      }
      perT = -1;
      say(t, `${passer === Q ? qn : passer.label} erkennt die Rotation`);
    }
    /* Optionsroute: Der Receiver sieht nur das Verhalten des nächsten Verteidigers. Läuft der seinen Weg mit, liest er Mann. Die echte Zuteilung kennt er nicht. */
    function looksMan(p, d) {
      if (!d || !p.hist) return false;
      const n = Math.round(K.optWin / DT),
        a = p.hist[Math.max(0, p.hist.length - 1 - n)] || p,
        b = d.hist[Math.max(0, d.hist.length - 1 - n)] || d,
        px = p.x - a.x,
        py = p.y - a.y,
        L = px * px + py * py,
        f = L > 0.5 ? ((d.x - b.x) * px + (d.y - b.y) * py) / L : 0;
      return f + R.g() * K.optNoise * sharp(p) > K.optMan;
    }
    const order = () => {
      const pool = off.filter(r => r !== passer && r.read > 0 && (r !== Q || handed));
      const h = r => (r.hot && r.hot === cov ? 0 : 1);
      cov0 = cov;
      return pool.sort((a, b) => h(a) - h(b) || a.read - b.read);
    };
    /* Priorität: wie gern der QB jemanden anwirft, unabhängig davon, wann er hinschaut */
    const prioV = (r, el) => (r.prio > 0 ? 2.6 : r.prio < 0 ? -2.2 * clamp((3 - el) / 1.2, 0, 1) : 0);
    let reads = order();
    /* Wie viele Yards wären als Läufer von diesem Punkt aus drin? (freie Bahn bis zum ersten Verteidiger) */
    /* Mit dem Läufer p rechnet die Schätzung seine Trägheit mit: Aus dem Querlauf dreht er nicht sofort nach vorn */
    function runY(x, y, vm, T0, p, off1) {
      let best = -9;
      const v0 = vm * 0.85;
      for (const a of [-1.25, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.25]) {
        let py = y,
          X = x,
          Y = y,
          ux = p ? p.vx : Math.sin(a) * v0,
          uy = p ? p.vy : Math.cos(a) * v0;
        for (let k = 0.2; k < 2.7; k += 0.2) {
          const ex = Math.sin(a) * v0 - ux,
            ey = Math.cos(a) * v0 - uy,
            g = p ? Math.min(1, (p.acc * 0.2) / (hyp(ex, ey) || 1)) : 1;
          ux += ex * g;
          uy += ey * g;
          X += ux * 0.2;
          Y += uy * 0.2;
          if (X < 0.6 || X > W - 0.6) break;
          let hit = false;
          for (const d of per()) {
            if (d.cd > 0.35) continue;
            const rt = d.react + (T0 > 0 ? 0.4 : 0.1) + (off1 && d.id === off1 ? K.keyLate : 0);
            /* Ballwechsel wird verspätet erkannt */ if (
              hyp(d.x + d.vx * rt - X, d.y + d.vy * rt - Y) - d.vmax * K.qRun * Math.max(0, T0 + k - rt) <
              (p ? K.runHit : 1)
            ) {
              hit = true;
              break;
            }
          }
          if (hit) break;
          py = Y;
        }
        if (py > best) best = py;
      }
      return best;
    }
    const nearD = p => {
      let k = 99;
      for (const d of def) if (d.job === 'rush' || handed || faked) k = Math.min(k, dist(d, p));
      return k;
    };
    /* ---- Lesen im Backfield ----
     Mesh: flache Verteidiger auf der Laufseite zählen. Wer hochkommt, zählt mehr, wer mit einem Receiver nach hinten geht, weniger. */
    function numbers(T, h) {
      const sd = Math.abs(T.vx) > 1 ? Math.sign(T.vx) : T.x < W / 2 ? -1 : 1;
      let n = 0;
      for (const d of def) {
        if (d.job === 'rush' || d.deep) continue;
        const g = seen(d, LAG(h));
        if (g.y > 8 || (g.x - T.x) * sd < 0) continue;
        n += g.vy < -1.5 ? 1.3 : g.vy > 2.5 ? 0.6 : 1;
      }
      return n + (K.keyS * R.g()) / decSkill(h);
    }
    /* Option: der Verteidiger vor dem Ballträger. to > 0: er geht auf den Ballträger, to < 0: er geht zum Pitch-Mann */
    function keyOf(h, T) {
      let b = null,
        k = 9;
      const sd = Math.sign(T.x - h.x) || 1;
      for (const d of def) {
        const g = seen(d, LAG(h)),
          q = hyp(g.x - h.x, g.y - h.y);
        if (d.cd > 0.3 || g.y < h.y - 0.5 || ((g.x - h.x) * sd < -1.5 && q > 2)) continue;
        if (q < k) {
          k = q;
          b = { d, g, q };
        }
      }
      if (!b) return null;
      const v = (p, s) => {
        const l = hyp(p.x - b.g.x, p.y - b.g.y) || 1;
        return ((b.g.vx - s * p.vx) * (p.x - b.g.x) + (b.g.vy - s * p.vy) * (p.y - b.g.y)) / l;
      };
      b.to = v(h, 0) - v(T, 0) + 0.8 * (hyp(T.x - b.g.x, T.y - b.g.y) - b.q - 3) + (4 * K.keyS * R.g()) / decSkill(h);
      return b;
    }
    /* Ball und Täuschung in einer Blickrichtung: Er sucht den Ball etwas länger */
    function blur(d, p, q) {
      const a = Math.abs(Math.atan2(p.x - d.x, p.y - d.y) - Math.atan2(q.x - d.x, q.y - d.y)) * 57.3;
      return K.hesSee * Math.max(0, 1 - Math.min(a, 360 - a) / K.hesAng);
    }
    /* Ballwechsel im Backfield: ab jetzt dürfen alle Verteidiger über die LOS (7-1-4-f) */
    /* Abgedeckt: Wer den Ball abgibt, wird Receiver und muss von einem der beiden übernommen werden */
    function relay(rel) {
      const d = duo.slice().sort((a, b) => dist(a, rel) - dist(b, rel))[0];
      if (!d || rel.id === 'C') return;
      const bad = slip(d, K.eRelay, 'relay');
      d.job = 'man';
      d.man = rel;
      d.zone = null;
      d.force = 0;
      d.slow = bad ? 1.4 : 0.15;
      duo = duo.filter(q => q !== d);
      if (bad) bust('man', `${d.label} verpasst die Übergabe, ${rel.label} ist zunächst frei`);
      else say(t, `${d.label} übernimmt ${rel.label}`);
    }
    function exchange(to) {
      nx++;
      go = noGo = 0;
      passT = -9;
      prev = passer;
      passer = to;
      const gave = prev;
      handed = true;
      fakeT = t;
      si++;
      reads = order();
      eyeId = null;
      gz = null;
      takeOver(to);
      if (Q.wps.length === 0) Q.done = true;
      for (const d of def) {
        d.force = 0;
        d.breakT =
          d.react +
          (d.job === 'man' && d.man !== to ? 0.55 : 0.38) +
          0.25 * R() +
          (gave.wps.length || S.noRun || si < steps.length ? 0 : 0.4 * blur(d, gave, to));
      }
      evs.push(t);
      if (react2 === 'cover' && duo.length) relay(gave);
      rcv = off.filter(o => o !== passer);
      deal(gave);
      pickSpy();
      stress(gave);
      if (hyp(to.vx, to.vy) > 4) to.mvT = 0.15; /* die Übergabe kostet etwas Tempo */
    }
    /* Wann kann d den Spieler g stellen? Zählt Position, Tempo und Laufrichtung von beiden: Wer erst bremsen und umdrehen muss, verliert Zeit. */
    function meet(d, g, run) {
      const sd = Math.abs(g.vx) > 1 ? Math.sign(g.vx) : 0,
        x1 = clamp(g.x + sd * Math.min(8, K.dealX * Math.max(1, -g.y)), 1, W - 1),
        w = !run && g.wi < g.wps.length ? g.wps[g.wi] : null,
        gx = run ? x1 - g.x : w ? w.x - g.x : g.vx,
        gy = run ? 1 - g.y : w ? w.y - g.y : g.vy,
        l = hyp(gx, gy) || 1,
        v = run || w ? Math.max(5.5, hyp(g.vx, g.vy)) : Math.min(hyp(g.vx, g.vy), 2);
      for (let tau = 0.1; tau < 3; tau += 0.1) {
        const q = Math.min(run ? l : 99, v * tau),
          px = g.x + (gx / l) * q - d.x,
          py = g.y + (gy / l) * q + (run ? Math.max(0, v * tau - l) : 0) - d.y,
          m = hyp(px, py) || 1,
          lost = hyp((px / m) * d.vmax - d.vx, (py / m) * d.vmax - d.vy) / (2 * (d.dec || d.acc));
        if (m < 1 || m - 1 <= d.vmax * Math.max(0, tau - lost)) return tau;
      }
      return 3 + 0.05 * dist(d, g);
    }
    /* Wo kommt er an die LOS? */
    const crossX = g => clamp(g.x + (Math.abs(g.vx) > 2 ? Math.sign(g.vx) * Math.min(7, K.dealX * Math.max(0.5, -g.y)) : 0), 1, W - 1);
    /* Laufen zwei im Backfield gegeneinander, bleiben ihre Manndecker stehen und nehmen den, der auf ihre Seite kommt. Mit „mitlaufen“ bleibt jeder bei seinem Mann. */
    let swapT = -9;
    function sideSwap() {
      if (manRule === 'run' || t < swapT || t < 0.1) return;
      for (const a of def)
        for (const b of def) {
          if (a === b || a.job !== 'man' || b.job !== 'man' || a.id > b.id) continue;
          const p = a.man,
            q = b.man;
          if (p.y > -0.5 || q.y > -0.5 || p === q || p.vx * q.vx > -4) continue;
          const xp = crossX(p),
            xq = crossX(q);
          if (Math.abs(a.x - xq) + Math.abs(b.x - xp) + 1.5 > Math.abs(a.x - xp) + Math.abs(b.x - xq)) continue;
          swapT = t + 0.8;
          if (slip(a, K.eCross, 'cross'))
            bust('man', `${a.label} und ${b.label} übergeben im Backfield nicht, beide laufen ihrem Mann hinterher`);
          else {
            a.man = q;
            b.man = p;
            say(t, `${a.label} und ${b.label} bleiben stehen und tauschen ${p.label} und ${q.label}`);
          }
          return;
        }
    }
    /* Kommt vor einem Tiefen ein Receiver hoch, bleibt er eher hinten, ein Flacher geht vor. Ist seine Seite leer, etwa weil sein Receiver zurückfällt, nimmt auch der Tiefe den Läufer. */
    const held = d =>
      off.some(
        o =>
          o !== passer &&
          o.y > -1 &&
          o.y < d.y + 2 &&
          Math.abs(o.x - d.x) < K.heldX &&
          (o.vy > 1 || (o.y < 0 && o.wps.length && o.wps[0].y > 3))
      );
    /* bindet ihn ein Receiver? */
    const bound = (d, y, q) => rcv.some(o => o !== offT && o.y > y && dist(o, d) < q);
    /* Der Abgebende steht weit weg hinter der LOS und startet nichts mehr: Sein Bewacher darf beim Lauf helfen */
    const noRisk = o => o && o.y < -1.5 && o.vy < 1 && !(o.wi < o.wps.length) && dist(o, passer) > K.offFree,
      idleOff = () => noRisk(offT);
    /* Entscheidungsdruck: Ballwechsel und Fakes kurz nacheinander. Läuft über slip(), fehlerfrei passiert also nichts davon. */
    function stress(gave) {
      const n = evs.filter(q => t - q < K.strT).length,
        k = 1 + K.strK * (n - 1),
        tp = (d, a, b) => (d.tp === 'agg' ? a : d.tp === 'dis' ? b : 1);
      hasty = twin = null;
      if (S.noRun) return;
      if (offD && ballD && offD !== ballD && offD.job !== 'rush' && slip(offD, K.eTwin * k * tp(offD, 1.3, 0.7), 'twin')) {
        twin = offD;
        twinT = t + offD.react + K.twinT * (0.8 + 0.4 * R());
        bust('man', `${ballD.label} und ${offD.label} gehen beide auf ${passer.label}, ${gave.label} ist frei`);
        return;
      }
      for (const d of def) {
        if (d === ballD || d === offD || d.job === 'rush' || d.deep || dist(d, passer) > 14) continue;
        if (!slip(d, K.eHasty * k * tp(d, 1.7, 0.5), 'hasty')) continue;
        hasty = d;
        hastyT = t + d.react + K.hastyT * (0.8 + 0.4 * R());
        bust(
          d.job === 'man' ? 'man' : 'zone',
          d.job === 'man'
            ? `${d.label} geht zu früh auf den Lauf, ${d.man.label} ist frei`
            : `${d.label} geht zu früh auf den Lauf und lässt seine Zone offen`
        );
        return;
      }
      if (ballD && ballD.job !== 'rush' && slip(ballD, K.eSlowR * k * tp(ballD, 0.6, 1.5), 'slowread')) {
        ballD.breakT += K.slowRT;
        ballD.hes = K.slowRT;
        bust(ballD.job === 'man' ? 'man' : 'zone', `${ballD.label} erkennt den Lauf von ${passer.label} zu spät`);
      }
    }
    const stays = d => {
      if (d === ballD || d === offD || d.force || d.job === 'rush' || d.man === holder) return false;
      if ((d === hasty && t < hastyT) || (d === twin && t < twinT)) return false;
      if (d.job === 'man' && noRisk(d.man)) return false; // sein Mann steht weit weg hinter der LOS
      return d.job !== 'zone' || d.deep || bound(d, -0.5, K.freeR); // Flacher, der niemanden deckt, darf helfen
    };
    /* Übergabe im Backfield: genau einer geht auf den Ball, genau einer bleibt beim Abgebenden, der Rest hält seine Aufgabe */
    function deal(gave) {
      const known = live.includes(passer) ? 0.12 : 0,
        run = canRun(),
        mp = def.find(d => d.job === 'man' && d.man === passer),
        mg = def.find(d => d.job === 'man' && d.man === gave),
        sd = Math.abs(passer.vx) > 1 ? Math.sign(passer.vx) : passer.x < W / 2 ? -1 : 1,
        /* Vorgabe für den Blitzer: immer QB, immer Ball oder nach Situation */
        fix = !main || blitz === 'auto' ? '' : blitz === 'ball' || passer === theQB ? 'ball' : gave === theQB ? 'off' : 'weg',
        still = o => o.y < -1.5 && o.vy < 1 && o.wi >= o.wps.length,
        cand = def.filter(
          d =>
            !(d === main && fix === 'weg') &&
            (d === main || d.job === 'rush' || d === mp || d === mg || (d.job === 'zone' ? !d.deep || !bound(d, 4, 7) : still(d.man)))
        );
      ballD = offD = null;
      offT = gave;
      /* Blitzer: wen stellt er eher? Ist der Läufer auf der anderen Seite, bleibt er eher am QB. Seine Vorgabe geht vor */
      const rs = cand.filter(d => d.job === 'rush' || d === main).sort((a, b) => (b === main) - (a === main)),
        onBall = d =>
          d === main && fix
            ? fix === 'ball'
            : meet(d, passer, run) + K.dealFar * Math.max(0, (crossX(passer) - d.x) * sd - 3) < meet(d, gave, false) + K.dealBall,
        chaser = rs.find(onBall) || null,
        /* Vorn: wer seitlich am besten steht, um ihn an der LOS zu erwarten. Der eigene Schwung zählt mit. */
        post = (d, g, x) =>
          (d.job === 'zone' && d.deep && held(d) ? K.heldT : 0) + // Flache zuerst, aber nicht absolut
          Math.abs(d.x + d.vx * 0.5 - x) / d.vmax +
          (d.job === 'zone' ? (d.deep ? 2 : bound(d, -0.5, K.freeR) ? 1 : 0.5) * K.dealZone : 0) -
          (d.man === g && d.job === 'man' ? K.dealOwn : 0) -
          (d.inv === 'go' ? K.dealOwn : d.inv === 'stay' ? -K.dealOwn : 0),
        pick = (g, not) => {
          let b = null,
            k = K.dealMax;
          for (const d of cand) {
            if (d === not || d.job === 'rush' || d === main) continue;
            const q = post(d, g, crossX(g));
            if (q < k) {
              k = q;
              b = d;
            }
          }
          return b;
        };
      ballD = run ? pick(passer) : mp || null;
      offD = rs.find(d => d !== chaser) || (chaser && ballD ? (still(gave) ? mg : pick(gave, ballD)) : null) || null;
      if (!ballD) ballD = chaser;
      if (!offD) offD = def.find(d => d.job === 'zone' && d !== ballD && def.filter(q => q.job === 'zone').length === 1) || null; // Mann mit freiem Tiefen: der ist der Einzige ohne Gegenspieler
      /* Manndecker tauschen mit, damit jeder Receiver weiter genau einen hat */
      const take = (d, g, had) => {
        if (!d || d.job !== 'man' || d.man === g) return;
        if (had && had !== d) had.man = d.man;
        d.man = g;
        d.slow = Math.max(d.slow, 0.1);
      };
      take(ballD, passer, mp);
      take(
        offD,
        gave,
        def.find(d => d.job === 'man' && d.man === gave)
      );
      if (ballD && run && (ballD.job === 'zone' || (ballD.job === 'man' && ballD !== mp))) {
        ballD.force = 1;
        ballD.edge = sd;
      }
      for (const d of def)
        if (d === ballD || d === offD) d.breakT = Math.max(0.12, (d.breakT - 0.15 - known) * (d === ballD ? K.dealT : 1));
      if (ballD || offD)
        say(
          t,
          [
            chaser && `${chaser.label} nimmt den Ball bei ${passer.label}`,
            ballD &&
              ballD !== chaser &&
              (chaser ? `${ballD.label} spiegelt ${passer.label} an der LOS` : `${ballD.label} nimmt den Ball bei ${passer.label}`),
            offD && `${offD.label} bleibt bei ${gave.label}`
          ]
            .filter(Boolean)
            .join(', ')
        );
    }
    /* Hesitation: Beim Fake wartet, wer ihn vor sich hat, kurz ab und sucht den Ball, auch ohne Fehler. Aggressive legen sich früher fest, Disziplinierte warten länger. */
    function hesitate(p) {
      for (const d of def)
        if ((d.job === 'rush' || d.man === p || (d.job === 'zone' && !d.deep)) && Math.min(dist(d, p), dist(d, passer)) < 11)
          d.hes = (d.tp === 'agg' ? K.hesAgg : d.tp === 'dis' ? K.hesDis : K.hesNeu) * (0.8 + 0.4 * R()) + blur(d, p, passer);
    }
    function fakeTo(p, m) {
      faked = true;
      evs.push(t);
      pickSpy();
      fakeT = t;
      biteP = p;
      say(t, m);
      hesitate(p);
      if (flow) holdT = t;
      if (!perfect)
        for (const d of def)
          if (
            R() <
            (d.job === 'rush' ? K.biteRush : d.job === 'zone' ? K.biteZone : d.man === p ? K.biteMan : K.biteOth) *
              (d.tp === 'agg' ? K.fkAgg : d.tp === 'dis' ? K.fkDis : 1) -
              0.003 * (d.r.coverage - 75)
          ) {
            d.bite = 0.3 + 0.35 * R();
            say(t, `${d.label} beißt auf den Fake`);
          }
      readT0 = Math.max(0, t - 0.3);
      si++;
    }
    /* Angetäuschter Pitch auf Distanz. Zählt nicht als Fake Hand Off und gibt das Rushen nicht frei (Regelwerk, Definition Fake Hand Off) */
    const far = (T, h) => dist(T, h) > 3 && !(T.wi < T.wps.length && T.wps.slice(T.wi).some(w => w.y < -0.3 && dist(w, h) < 2.5));
    function pump(T) {
      const h = passer,
        since = t - holdT,
        c = steps[si];
      if (since < Math.max(0.25, c.t)) return;
      if (T.y > -1.2 && since < 1) return;
      if (T.y > 1.5) {
        skip.push(si);
        si++;
        return;
      }
      si++;
      pumpTo(h, T);
    }
    function pumpTo(h, T) {
      say(t, `${h.label} täuscht den Pitch auf ${T.label} an`);
      done.push('Fake');
      evs.push(t);
      readT0 = Math.max(readT0, t - 0.6);
      holdT = Math.max(holdT, t - 0.3);
      for (const d of def) {
        const mine = d.man === T || (d.job === 'zone' && !d.deep && dist(d, T) < 9);
        if (!mine) continue;
        d.hes = (d.tp === 'agg' ? K.hesAgg : d.tp === 'dis' ? K.hesDis : K.hesNeu) * (0.8 + 0.4 * R());
        if (!perfect && R() < (d.man === T ? K.pumpMan : K.pumpOth) * (d.tp === 'agg' ? K.fkAgg : d.tp === 'dis' ? K.fkDis : 1)) {
          d.bite = 0.3 + 0.3 * R();
          d.hes = 0;
          biteP = T;
          say(t, `${d.label} beißt auf den angetäuschten Pitch`);
        }
      }
    }
    /* Weiter zum nächsten Read, außer der Break des jetzigen steht kurz bevor: dann hält er den Blick und wirft im Timing */
    function nextRead(r) {
      if (
        r.dm &&
        gz.n === 1 &&
        (r.dm.st < 2 ? gz.dm < K.qHoldDm : t - r.dm.t2 < K.qLookDm) &&
        !per().some(d => d.y > r.y + 4 && Math.abs(d.x - r.x) < 6)
      ) {
        gz.dm += 2 * DT;
        return false;
      }
      /* gecallter Double Move im ersten Read: auf den zweiten Break warten und das Fenster lesen, außer ein Tiefer steht darüber */ const c =
        r.dm && r.dm.st < 2 ? { cutAt: 0.4 } : predictCatch(r, passer, S);
      if (c && c.cutAt > ant() && c.cutAt < ant() + 0.5 && gz.held < K.qHold) {
        gz.held += 2 * DT;
        return false;
      }
      return true;
    }
    function startRun(m) {
      if (flow && passer.y < -0.6) {
        /* Laufen legt noch nicht fest */
        if (go || t < noGo) return;
        go = t;
        passer.scripted = passer.wi < passer.wps.length;
        passer.dir = undefined;
        if (m) say(t, m);
        return;
      }
      phase = 'run';
      holder = passer;
      holderSince = t;
      passer.scripted = passer.wi < passer.wps.length;
      passer.dir = undefined;
      if (m) say(t, m);
      for (const d of def) d.breakT2 = Math.max(0, fakeT + (d.breakT || 0) - t);
    }
    /* Freier Ablauf: Jeder Schritt ist eine Möglichkeit, kein Muss. Wer den Ball hat, gibt oder fakt am Mesh und läuft, wirft oder pitcht danach. Schritte werden übersprungen, wenn etwas anderes besser ist. */
    function flowLogic() {
      const h = passer,
        since = t - holdT,
        td = nearD(h),
        hot = td < 2 && since > 0.25,
        c = steps[si];
      if (!mates) mates = [...new Set([h, ...steps.map(q => q.p)])];
      const nz = () => (1.2 * R.g()) / decSkill(h);
      if (c && c.k === 'fake' && c.p !== h && far(c.p, h)) return pump(c.p);
      if (c && c.k !== 'pitch' && c.p !== h && !(c.p.id === 'C' && c.k === 'handoff')) {
        const T = c.p;
        if (dist(T, h) < 1.9 && T.y < -0.3) {
          if (c.k === 'fake') {
            done.push('Fake');
            return fakeTo(T, `Play-Action: Fake an ${T.label}`);
          }
          /* geben oder faken: gleicher Read wie beim RPO, wenige Flache auf der Laufseite heißt geben */
          if (numbers(T, h) >= K.keyN) {
            done.push('Keep');
            return fakeTo(T, `Fake an ${T.label}, ${h.label} behält den Ball`);
          }
          say(t, `Handoff an ${T.label}`);
          done.push('Handoff');
          holder = T;
          exchange(T);
          holdT = ownT = t;
          readT0 = t - 0.3;
          return;
        }
        if (since <= 2.2 && T.y < 0.3) return;
        skip.push(si);
        si++;
        return;
      }
      /* Pitch: jeder Mitspieler aus dem Ballweg hinter dem Ball, auch wer ihn schon hatte */
      if (nx >= K.flowMax) return;
      const press = td < 2.8,
        close = h.y > -1.3;
      if (since < (press || close ? Math.max(0.3, c ? c.t : 0) : nx ? 0.6 : 0.85) && !hot) return;
      let best = null; // erst selbst Lauf und Wurf lesen, unter Druck früher weitergeben
      for (const T of mates) {
        if (T === h || (T === prev && since < 0.6)) continue;
        const q = predictPitch(T, h, S);
        if (!q || q.y > h.y || q.x < 0.8 || q.x > W - 0.8 || h.y > -0.3) continue;
        const free = Math.min(...def.map(d => hyp(d.x - q.x, d.y - q.y) - d.vmax * 0.6 * q.T)),
          key = keyOf(h, T),
          on = key && key.q < K.keyR ? key.to : 0,
          kid = on ? key.d.id : 0,
          v = (S.noRun ? 1.5 : runY(q.x, q.y, T.vmax, q.T, T, on > 0 ? kid : 0)) + 0.35 * clamp(free, 0, 8) + nz();
        if (free > 1 && (!best || v > best.v)) best = { T, q, v, on, key };
      }
      if (!best) return;
      const own = canRun() ? runY(h.x, h.y, h.vmax, 0, h, best.on < 0 ? best.key.d.id : 0) + 1.2 : 1.5,
        /* ein guter Wurf geht vor */ thrown = t - passT < 0.3 && passEv > value(Math.min(best.v, 14)) * 0.9;
      if ((thrown && !hot) || best.v < own + (hot ? -2 : press ? 0 : 1.5 - clamp(since - 1, 0, 1.5))) {
        /* behält: den Pitch antäuschen, wenn der Verteidiger davor noch unentschieden ist */
        if (best.key && best.key.q < K.keyR && Math.abs(best.on) < 1.5 && pumpN !== nx && dist(best.T, h) < 9) {
          pumpN = nx;
          if (R() < K.flowFake) pumpTo(h, best.T);
        }
        return;
      }
      const sj = steps.findIndex((q, i) => i >= si && q.k === 'pitch' && q.p === best.T);
      if (sj < 0)
        si--; // steht nicht (mehr) in der Liste: exchange() zählt weiter
      else while (si < sj) skip.push(si++);
      const { T, q } = best,
        sg = (0.12 + 0.03 * q.d) * (1.75 - h.r.accuracy / 100) * (td < 3 ? 1.25 : 1);
      pt = { t0: t, T: q.T, fx: h.x, fy: h.y, lx: q.x + R.g() * sg, ly: Math.min(h.y, q.y + R.g() * sg), r: T, d: q.d, hit: new Set() };
      say(t, `Rückwärtspass ${h.label} → ${T.label}${best.on > 1 ? ` (${best.key.d.label} geht auf ${h.label})` : ''}`);
      done.push('Pitch');
      phase = 'pitch';
      holder = null;
      exchange(T);
    }
    function stepLogic() {
      if (flow) return flowLogic();
      const c = steps[si],
        h = passer,
        since = t - holdT;
      if (!c) return;
      if (c.k === 'fake' && c.p !== h && far(c.p, h)) return pump(c.p);
      const T = c.p,
        noise = (1.2 * R.g()) / decSkill(h);
      const drop = m => {
        say(t, m);
        skip.push(si);
        si++;
        if (!handed) readT0 = Math.max(readT0, t - 0.9);
      };
      if (T === h) return drop(`${T.label} hat den Ball schon`);
      if (c.k !== 'pitch') {
        if (dist(T, h) < 1.9 && T.y < -0.3) {
          if (c.k === 'fake') {
            done.push('Fake');
            return fakeTo(T, `Play-Action: Fake an ${T.label}`);
          }
          if (T.id === 'C' && T.y > h.y) return drop('Handoff nach vorne an den Center ist nicht erlaubt');
          if (c.opt) {
            if (S.noRun || numbers(T, h) >= K.keyN) {
              done.push('Keep');
              return fakeTo(T, `Read: ${h.label} zieht den Ball bei ${T.label} zurück`);
            }
          }
          say(t, `Handoff an ${T.label}${c.opt ? ' (Read: Laufweg offen)' : ''}`);
          done.push('Handoff');
          holder = T;
          exchange(T);
          holdT = ownT = t;
          readT0 = t - 0.45;
        } else if (since > 2.6) drop('Handoff-Timing verpasst');
        return;
      }
      const td = nearD(h),
        hot = td < 1.7 && since > 0.25;
      if (since < c.t && !hot) return;
      const q = predictPitch(T, h, S),
        ok = q && q.y <= h.y && q.x > 0.8 && q.x < W - 0.8 && h.y < -0.3;
      if (c.opt) {
        const read = canRun() && fin !== 'pass',
          key = read ? keyOf(h, T) : null,
          on = key && key.q < K.keyR ? key.to : 0,
          kid = on ? key.d.id : 0;
        const v = ok && !(S.noRun && fin === 'run') ? runY(q.x, q.y, T.vmax, q.T, T, on > 0 ? kid : 0) + noise : -99;
        if (read) {
          const own = runY(h.x, h.y, h.vmax, 0, h, on < 0 ? kid : 0);
          if (!(on || td < 3.2 || h.y > -1.4 || since > c.t + 1.8)) return;
          if (v < 1 || v < own + (td < 2.8 ? -1.5 : on > 0 ? 0 : 0.5)) {
            if (h.y < -0.9 && td > 1.6 && since < c.t + 2 && !(on < -1.5 && own > 1)) return; // noch Zeit: weiter lesen
            say(t, `${h.label} behält den Ball`);
            done.push('Keep');
            si++;
            return;
          }
        } else if (v < 4 && !(hot && ok)) {
          say(t, `${h.label} behält den Ball`);
          done.push('Keep');
          si++;
          return;
        }
      } else if (!ok) {
        if (hot || since > c.t + 1.6) drop(`Rückwärtspass an ${T.label} nicht möglich`);
        return;
      }
      const sg = (0.12 + 0.03 * q.d) * (1.75 - h.r.accuracy / 100) * (td < 3 ? 1.25 : 1);
      pt = { t0: t, T: q.T, fx: h.x, fy: h.y, lx: q.x + R.g() * sg, ly: Math.min(h.y, q.y + R.g() * sg), r: T, d: q.d, hit: new Set() };
      say(t, `Rückwärtspass ${h.label} → ${T.label}`);
      done.push('Pitch');
      phase = 'pitch';
      holder = null;
      exchange(T);
    }
    const pullProb = (d, c) =>
      perfect
        ? 1
        : clamp(K.pullBase + K.pullSkill * d.r.pull - K.pullAgil * (c.r.agility - 75), 0.35, 0.92) *
          (d.bal > t ? K.pullBal : c.y < 0.5 && hyp(d.vx - c.vx, d.vy - c.vy) > 7 ? K.pullFast : 1); // ausbalanciert kommt er beim Cut noch an die Flag, zu schnell angelaufen ist er leichter auszuspielen

    /* ---- Ball in der Luft ----
     Beim Wurf bekommt jeder eine Aufgabe: zum Ball, darüber bleiben oder den Laufweg danach zustellen.
     Der Manndecker sieht den Receiver, nicht den Ball: Ist er dran, läuft er mit und dreht sich spät um. Ist er geschlagen, holt er auf und spielt die Hände. */
    function airRoles(r, c) {
      let b = null,
        bt = 99;
      for (const d of def) {
        const q = hyp(d.x - th.lx, d.y - th.ly),
          k = q / d.vmax + d.react + (d.job === 'rush' && th.ly > 4 ? 9 : 0);
        d.at = k;
        const e = K.airErr * c.d * (1.75 - d.r.coverage / 100) * (d.job === 'man' ? 1.4 : 1);
        d.bx = R.g() * e;
        d.by = R.g() * e;
        d.air = '';
        if (k < bt) {
          bt = k;
          b = d;
        }
      }
      for (const d of def) {
        if (d.job === 'rush') continue;
        const m = d.job === 'man' && (d.wrong && t < d.wrongT ? d.wrong : d.man) === r;
        if (m && d.y < r.y - K.airBt) d.air = 'beat';
        else if (m && dist(d, r) < K.airPh) d.air = 'phase';
        else if (d === b || m) d.air = 'ball';
      }
      let o = null;
      for (const d of def) if (!d.air && d.job !== 'rush' && d.y > th.ly && (d.deep || th.ly > 12) && (!o || d.at < o.at)) o = d;
      if (o && def.some(d => d.air)) o.air = 'top';
      for (const d of def) if (!d.air) d.air = d.job === 'rush' ? 'ball' : d.at < th.T + K.airIn ? 'ball' : 'yac';
    }
    function airStep(d) {
      const el = t - th.t0,
        r = th.r,
        rem = Math.max(0.05, th.T - el);
      if (d.air === 'beat') {
        /* hinterher: auf den Weg des Receivers, am Ende an die Hände */
        const k = Math.min(rem, 0.35);
        return toPoint(d, clamp(r.x + r.vx * k, 0.3, W - 0.3), r.y + r.vy * k, d.vmax, d.acc, DT, false);
      }
      if (d.air === 'phase' && el < K.airTurn * th.T) return manStep(d);
      if (el < d.breakT) return d.job === 'man' ? manStep(d) : steer(d, d.vx, d.vy, d.acc, DT);
      if (d.job === 'rush' && th.ly > 4) return toPoint(d, th.lx, th.ly, d.vmax * 0.8, d.acc, DT, true);
      const g = Math.max(0, 1 - el / (K.airFix * th.T)),
        x = clamp(th.lx + d.bx * g, 0.3, W - 0.3),
        y = Math.min(S.back - 0.5, th.ly + d.by * g);
      if (d.air === 'top') return toPoint(d, x, Math.min(S.back - 0.5, y + K.airTop), d.vmax, d.acc, DT, true);
      if (d.air === 'yac')
        return toPoint(d, x + clamp(d.x - x, -2, 2), Math.min(S.back - 0.5, y + clamp(d.y - y, 0.5, K.airYac)), d.vmax, d.acc, DT, true);
      const beaten = hyp(x - d.x, y - d.y) > d.vmax * rem + 1.2; // nicht mehr am Ball: Raum dahinter sichern
      toPoint(d, x, y + (beaten ? clamp(d.y - y, 0, 2.2) : d.deep ? 0.5 : 0), d.vmax, d.acc, DT, true);
    }
    function doThrow(e, pressure) {
      const c = e.c,
        q = passer;
      const sp = hyp(q.vx, q.vy);
      c.x = clamp(c.x, 1, W - 1);
      c.y = Math.min(c.y, S.back - 1);
      let sg =
        (qRate ? 1 : K.perfScat) *
        K.scatK *
        (K.scatBase + K.scatDist * c.d) *
        (K.scatAcc - q.r.accuracy / 100) *
        (pressure ? K.scatPress : 1) *
        (1 + K.scatMove * sp);
      th = {
        t0: t,
        T: c.T,
        fx: q.x,
        fy: q.y,
        ax: c.x,
        ay: c.y,
        lx: c.x + R.g() * sg,
        ly: c.y + R.g() * sg,
        r: e.r,
        m: Math.min(9, ...def.filter(d => !(d.job === 'rush' && c.y > 3)).map(d => margin(d, c, c.T, e.r))),
        hit: new Set(),
        d: c.d,
        pressure
      };
      const un = def.find(d => d.id === e.r.bl) || def.find(d => gz && gz.miss.has(d.id) && margin(d, c, c.T, e.r) < 0.6 && e.m > 1.6);
      if (un && margin(un, c, c.T, e.r) < 1.2) qBust('blind', `${who()} übersieht ${un.label}`);
      else if (forced && th.m < 1.2) qBust('force', `${who()} zwingt den Ball auf ${e.r.label} in die Deckung`);
      /* Der Ball rutscht ab: zu kurz, zu weit oder in den Rücken. Nah genug, dass Receiver oder Verteidiger noch herankommen. */
      if (qSlip(K.qeSlip * (1 + 0.05 * Math.max(0, c.d - 8)) * (pressure ? 1.5 : 1), q.r.accuracy, 'slip')) {
        const ux = (c.x - q.x) / (c.d || 1),
          uy = (c.y - q.y) / (c.d || 1),
          side = Math.abs(e.r.vx) > 3 && c.d < 14 && R() < 0.5,
          l = Math.min(3.2, K.qeSlipD * (0.7 + 0.6 * R()) + 0.03 * c.d);
        if (side) {
          th.lx -= Math.sign(e.r.vx) * l;
          qBust('behind', `${who()} wirft ${e.r.label} in den Rücken`);
        } else {
          const s = R() < 0.5 ? -1 : 1;
          th.lx += ux * l * s;
          th.ly += uy * l * s;
          qBust(s < 0 ? 'short' : 'long', `${who()} ${s < 0 ? 'unterwirft' : 'überwirft'} ${e.r.label}`);
        }
      }
      th.arc = c.T * c.T * 5.35;
      phase = 'air';
      holder = null;
      for (const d of def)
        d.breakT =
          d.react * (0.85 + 0.5 * R()) +
          (d.job === 'man' ? 0 : -0.08) +
          conf(d, e.r) -
          (d.job === 'zone' && d.sees && d.inc === e.r ? d.react * 0.4 : 0) +
          d.react * d.jmp -
          (d.lure && d.sitT > 0 ? d.react * K.lureT : 0); // Manndecker schauen auf den Mann, nicht auf den Ball
      /* Zwei in der Zone: Er zeigt sich beim einen, liest den QB und bricht beim Wurf auf den anderen */
      const baits = [];
      airRoles(e.r, c);
      for (const d of def) {
        d.drop = false;
        if (d.job !== 'zone' || d.force || d.stiff || !d.two || d.two.on === e.r || !d.two.all.includes(e.r)) continue;
        const k = K.dropP + 0.004 * ((d.r.coverage || 75) - 75) + (d.tp === 'dis' ? 0.1 : d.tp === 'agg' ? -0.1 : 0);
        if (R() < k) {
          d.drop = true;
          d.breakT = Math.min(d.breakT, d.react * K.dropT);
          baits.push([d, d.two.on]);
        }
      }
      say(
        t,
        `Wurf auf ${e.r.label} (${Math.round(c.y)} yd tief) – ${th.m > 2.2 ? 'offen' : th.m > 0.8 ? 'enges Fenster' : 'gedeckt'}${pressure ? ', unter Druck' : ''}${c.cutAt > 0.05 ? ', vor dem Break' : ''}`
      );
      th.ant = c.cutAt > 0.05;
      for (const [d, on] of baits) say(t, `${d.label} löst sich von ${on.label} und bricht auf den Ball`);
    }
    function finish(type, y, extra) {
      y = Math.min(y, S.goal);
      const td = type === 'gain' && y >= S.goal - 1e-6;
      if (type !== 'inc' && type !== 'int' && !(extra && extra.clock) && y <= S.own) extra = Object.assign({ safety: true }, extra);
      const ok = type === 'gain' && (td || y >= S.need || (S.down < 4 && y >= S.need * SCHED[S.down]));
      result = Object.assign(
        {
          type,
          yards: type === 'gain' || type === 'sack' || type === 'lost' ? y : 0,
          td,
          fd: type === 'gain' && y >= S.need,
          success: ok,
          t,
          seed,
          near,
          target: th ? th.r.id : null,
          open: th ? th.m > 1.5 : null,
          pressure: th ? th.pressure : type === 'sack',
          tThrow: th ? th.t0 : null,
          at: th ? [th.lx, th.ly] : null,
          carrier: holder ? holder.id : null,
          S
        },
        extra
      );
    }

    /* ---- Routework der Receiver (abschaltbar) ----
     Abstand und Status des DB, Leverage, Winkel und Read-Rolle bestimmen den Move. Er kostet Zeit und lohnt nur, wenn der DB darauf reagiert. */
    const moves = !!play.moves,
      mvs = { n: 0, b: 0, dn: 0, db: 0, dt: 0 },
      unit = (a, b) => {
        const l = hyp(b.x - a.x, b.y - a.y) || 1;
        return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
      },
      dev = (a, b) => Math.acos(clamp(a.x * b.x + a.y * b.y, -1, 1)) * 57.3;
    if (moves)
      for (const p of recs) {
        if (p.move === 'clean') continue;
        const w = p.wps,
          s = p.motion || p;
        for (let i = 0; i + 2 < w.length; i++) {
          const u0 = unit(i ? w[i - 1] : s, w[i]),
            u1 = unit(w[i], w[i + 1]),
            u2 = unit(w[i + 1], w[i + 2]);
          const turn = (u0.x * u1.y - u0.y * u1.x) * (u1.x * u2.y - u1.y * u2.x); // gegenläufige Breaks, keine Bögen
          if (
            w[i].y > 2 &&
            turn < 0 &&
            dev(u0, u1) >= 35 &&
            dev(u1, u2) >= 35 &&
            dist(w[i], w[i + 1]) >= 0.8 &&
            dist(w[i], w[i + 1]) <= 7 &&
            dist(w[i + 1], w[i + 2]) >= 2.5 &&
            (u2.y > 0.5 || u1.x * u2.x < -0.2)
          ) {
            p.dm = { i, st: 0, u: u1 };
            break;
          }
        }
      }
    function covers(p) {
      let b = null,
        k = 6;
      for (const d of def) {
        if (d.job === 'rush' || d.spy || d.y < p.y - 1.5) continue;
        const q = dist(d, p) - (d.man === p ? 3 : 0);
        if (q < k) {
          k = q;
          b = d;
        }
      }
      return b;
    }
    const biteK = (d, p) =>
      (d.tp === 'agg' ? K.biteAgg : d.tp === 'dis' ? K.biteDis : 1) *
      clamp(1 + (p.r.agility - 75) / 100 - ((d.r.coverage + d.r.decision) / 2 - 75) / 120, 0.5, 1.6);
    function lure(d, vx, vy, T) {
      d.fk = { vx, vy, t: T };
    }
    function routework(p) {
      const w = p.wps,
        m = p.dm;
      if (m && m.st === 0 && p.wi === m.i + 1) {
        m.st = 1;
        m.t0 = t;
        m.c = w[p.wi];
        w[p.wi] = { x: clamp(p.x + m.u.x * 9, 1, W - 1), y: Math.min(p.y + m.u.y * 9, S.back - 0.8) };
      }
      if (m && m.st === 1) {
        /* erster Break wird verkauft: mindestens 0,3 s, damit der DB reagieren kann, höchstens 0,9 s. Seitenlinie und erwarteter Ort begrenzen. */
        const e = t - m.t0,
          d = covers(p),
          room = Math.abs(m.u.x) < 0.3 ? 9 : m.u.x < 0 ? p.x : W - p.x,
          over = (p.x - m.c.x) * m.u.x + (p.y - m.c.y) * m.u.y;
        if (over > -0.6) p.mvT = Math.max(p.mvT || 0, 2 * DT); // am gezeichneten Punkt bremst er und wartet auf den Biss, statt weiterzulaufen
        if (d && !m.bit && e > d.react * 0.6 && R() < biteK(d, p) * (d.tp === 'agg' ? K.dmAgg : 1) * (dist(d, p) > 5 ? K.dmFar : 1) * DT) {
          m.bit = t;
          m.d = d;
          lure(d, m.u.x * 5.5, m.u.y * 5.5, d.tp === 'agg' ? 0.6 : 0.45);
          d.run = null;
        }
        if ((e >= K.dmMin && m.bit && t - m.bit >= 0.08) || e >= K.dmMax || room < 2.2 || over > K.dmOver) {
          const c = { x: p.x + m.u.x * 0.2, y: p.y + m.u.y * 0.2 },
            dx = c.x - m.c.x,
            dy = c.y - m.c.y;
          w[p.wi] = c;
          /* lange Wege enden, wo sie gezeichnet sind, nur kurze verschieben sich mit */
          const near = dist(m.c, w[p.wi + 1]) < 5;
          for (let j = p.wi + 1; near && j < w.length; j++)
            w[j] = { x: clamp(w[j].x + dx, 0.8, W - 0.8), y: Math.min(w[j].y + dy, S.back - 0.8) };
          if (p.end === 'sit') {
            p.sx = w[w.length - 1].x;
            p.sy = w[w.length - 1].y;
          }
          m.st = 2;
          m.t2 = t;
          p.mvDone = true;
          mvs.dn++;
          mvs.dt += e;
          if (m.bit) mvs.db++;
          say(
            t,
            `${p.label} Double Move, zweiter Break nach ${e.toFixed(1).replace('.', ',')} s: ${m.bit ? m.d.label + ' hat angebissen' : e >= K.dmMax ? 'niemand beißt, Zeitfenster zu Ende' : 'niemand beißt, kein Platz mehr'}`
          );
        }
        return;
      }
      if (p.mvB && t >= p.mvB.t) {
        const { d, k, sx, D } = p.mvB;
        p.mvB = null;
        const f = D < 1 ? 0.75 : D <= 3.5 ? 1 : D <= 5 ? 0.5 : 0.15,
          q = { jab: K.mvJab, wiggle: K.mvWig, split: K.mvSplit }[k] * f * biteK(d, p),
          hit = R() < Math.min(0.85, q);
        if (hit) {
          mvs.b++;
          if (k === 'split') lure(d, 0, 0, 0.3);
          else lure(d, -sx * 4.5, 0, k === 'wiggle' ? 0.36 : 0.28);
        }
        say(
          t,
          `${p.label} ${{ jab: 'Jab', wiggle: 'Wiggle', split: 'Split' }[k]}: ${d.label} ${hit ? (k === 'split' ? 'friert ein' : 'skatet auf die falsche Seite') : 'bleibt dran'}`
        );
      }
      if (p.mvDone || (m && m.st < 2) || p.wi >= w.length || w[p.wi].y < 2 || dist(p, w[p.wi]) > 2.2) return;
      const last = p.wi === w.length - 1,
        u0 = unit(p.wi ? w[p.wi - 1] : p.motion || { x: p.x0, y: p.y0 }, w[p.wi]),
        u1 = last ? null : unit(w[p.wi], w[p.wi + 1]),
        A = last ? (p.end === 'sit' ? 135 : 0) : dev(u0, u1);
      if (A < 40) return;
      p.mvDone = true;
      const d = covers(p);
      if (!d) return;
      const D = dist(d, p),
        sx = u1 && Math.abs(u1.x) > 0.2 ? Math.sign(u1.x) : d.x > p.x ? -1 : 1,
        tp = R() < 0.6 + (0.3 * p.r.decision) / 100 ? d.tp : 'neu',
        against = (d.x - p.x) * sx > 0.3;
      let k = s0(p.move);
      if (k === 'auto') {
        k = 'clean';
        if (D <= 3.5 && tp !== 'dis' && (tp === 'agg' || against))
          k =
            p.read === 1
              ? A >= 75
                ? 'jab'
                : 'split'
              : tp === 'agg' && A >= 75 && R() < 0.5
                ? 'wiggle'
                : A >= 75 && R() < 0.5
                  ? 'jab'
                  : 'split';
      }
      if ((k === 'jab' || k === 'wiggle') && A < 75) k = 'split';
      if (k === 'clean') return;
      p.mvT = { jab: 0.15, wiggle: 0.3, split: 0.25 }[k];
      mvs.n++;
      p.mvB = { d, k, sx, D, t: t + Math.min(p.mvT, 0.08 + d.react * 0.4) };
    }
    function s0(k) {
      return ['clean', 'jab', 'wiggle', 'split'].includes(k) ? k : 'auto';
    }
    /* angebissen: ein Schritt in die falsche Richtung, danach muss er das Momentum erst wieder drehen */
    const lured = d => {
      if (!d.fk) return false;
      d.fk.t -= DT;
      if (d.fk.t <= 0) {
        d.fk = null;
        return false;
      }
      steer(d, d.fk.vx, d.fk.vy, d.acc, DT);
      return true;
    };

    /* ---- Wegerecht des Blitzers und Abschirmen (Art. 6, 2-11-2, 9-1-1-g) ----
     Wegerecht hat, wer mit gehobener Hand ab 7 yd sofort und gerade auf den Snap-Punkt läuft. Abbiegen, Zögern oder Stehenbleiben beendet es.
     Laufende Offense-Spieler müssen seine Bahn freihalten. Wer steht, hat Platzrecht: Um ihn muss der Blitzer herum. */
    const spot0 = { x: Q.x, y: Q.y };
    let foul = null,
      hands = 0;
    for (const d of def)
      if (d.job === 'rush' && d.hand && d.y >= RULES.rushDist && d.delay < 0.6 && hands < RULES.maxRushers) {
        d.way = true;
        hands++;
      }
    const loseWay = (d, why) => {
      if (!d.way) return;
      d.way = false;
      if (!d.said.w) {
        d.said.w = 1;
        say(t, `${d.label} ${why} und verliert das Wegerecht`);
      }
    };
    /* Rub am Manndecker: Wer steht, hat Platzrecht. Wer im Lauf auf ihn zusteuert oder vor ihm abbremst, schirmt ab. Kreuzt er nur auf seiner Route, ist es Ermessenssache. */
    const rubs = [];
    function rubKind(o, d) {
      if (still(o)) return 'legal';
      const v = hyp(o.vx, o.vy),
        dx = d.x - o.x,
        dy = d.y - o.y,
        l = hyp(dx, dy) || 1,
        to = (o.vx * dx + o.vy * dy) / (v * l);
      return (to > K.rubAim && v > 1) || (v < K.rubSlowV && to > 0) ? 'pick' : 'risk';
    }
    function callFoul(o, d, m) {
      if (foul) return;
      foul = { by: o.id, y: Math.min(0, o.y), rub: /Manndecker/.test(m) };
      say(t, `Flagge: Abschirmen durch ${o.label} ${m}`);
    }
    const still = o => !(o.moved > 0.3) || hyp(o.vx, o.vy) < 0.4;
    /* Receiver hält die Bahn frei: Wer sie kreuzen würde, wartet kurz, wer in ihr läuft, weicht zur Seite */
    function yieldWay(p) {
      if (handed || faked || p === passer) return false;
      for (const d of def) {
        if (!d.way || d.y < p.y - 0.5) continue;
        const L = dist(d, spot0);
        if (L < 1) continue;
        const ux = (spot0.x - d.x) / L,
          uy = (spot0.y - d.y) / L,
          along = (p.x - d.x) * ux + (p.y - d.y) * uy,
          s = (p.x - d.x) * -uy + (p.y - d.y) * ux,
          vl = p.vx * -uy + p.vy * ux,
          va = p.vx * ux + p.vy * uy;
        if (along < 0) continue;
        const sp = Math.max(hyp(d.vx, d.vy), 0.55 * d.vmax),
          tm = along / Math.max(1, sp - va);
        if (tm > 0.95) continue;
        const s2 = s + vl * tm,
          cross = s * s2 < 0;
        if (Math.abs(s2) > K.laneW && !(cross && Math.abs(s) < 2 && Math.abs(s2) < 2)) continue;
        if (p.sees0 === undefined) {
          p.sees0 = R() < clamp(K.yieldP + 0.002 * (p.r.decision - 75), 0.5, 0.995);
        }
        if (!p.sees0) return false;
        if (!p.saidY) {
          p.saidY = 1;
          say(t, `${p.label} hält die Bahn von ${d.label} frei`);
        }
        if (Math.abs(s) > K.laneW && s * vl < 0) {
          steer(p, p.vx * 0.2, p.vy * 0.2, p.acc, DT);
          return true;
        }
        const nx = p.wi < p.wps.length ? p.wps[p.wi] : { x: p.x + p.ex, y: p.y + p.ey },
          side = (p.yS =
            p.yS ||
            (Math.abs(s) > 0.25 ? Math.sign(s) : Math.sign((Math.abs(nx.x - p.x) > 0.3 ? nx.x - p.x : 0) * -uy) || (R() < 0.5 ? -1 : 1)));
        const k = -uy * side,
          q = ux * side;
        steer(p, k * 5.5 + 0.5 * p.vx * Math.abs(ux), q * 5.5 + 0.35 * p.vy, p.acc, DT);
        return true;
      }
      return false;
    }
    /* Blitzer auf dem Weg: Hindernisse vor ihm. Liefert den Zielpunkt daneben */
    function around(d, gx, gy, c) {
      const l = hyp(gx - d.x, gy - d.y) || 1,
        ux = (gx - d.x) / l,
        uy = (gy - d.y) / l;
      let b = null,
        k = 2.6;
      for (const o of off) {
        if (o === c || (d.way && !still(o))) continue;
        const x = o.x - d.x,
          y = o.y - d.y,
          a = x * ux + y * uy,
          s = x * -uy + y * ux;
        if (a > 0.1 && a < Math.min(k, l) && Math.abs(s) < 0.85) {
          k = a;
          b = { o, s };
        }
      }
      if (!b) return null;
      const side = b.s > 0 ? -1 : 1;
      if (d.way) loseWay(d, `muss um ${b.o.label} herum`);
      return { x: b.o.x + -uy * side * 1.15, y: b.o.y + ux * side * 1.15 };
    }
    /* Wegerecht gilt nur bis zum ersten Ballwechsel oder Fake, egal welchem Auftrag der Blitzer danach folgt */
    function wayCheck() {
      if (handed || faked || passer !== Q) for (const d of def) d.way = false;
      for (const d of def) {
        if (d.job !== 'rush') continue;
        for (const o of off) {
          if (o === passer || o === Q || d.ab[o.id] || dist(o, d) > 0.75) continue;
          d.ab[o.id] = 1;
          if (still(o)) continue;
          if (d.way) {
            callFoul(o, d, `gegen den Blitzer ${d.label}`);
            d.slow = Math.max(d.slow, 0.35);
          } else d.slow = Math.max(d.slow, 0.2);
        }
      }
    }

    /* ---- Verhaltensregeln ---- */
    /* Spielt jemand mit Ball Richtung LOS, muss ein flacher Verteidiger den Lauf respektieren */
    const d0 = d => 0.3 + 0.4 * d.react + (d.tp === 'dis' ? 0.15 : d.tp === 'agg' ? -0.1 : 0);
    function contain() {
      if (!handed || S.noRun || phase !== 'live') return;
      const h = seen(passer, 5);
      if (t < fakeT + 0.3 || def.some(d => d.force)) return;
      const up = h.y >= -3.6 && h.vy >= 0.8,
        wide = Math.abs(h.vx) > 2;
      /* sieht nur die Bewegung, nicht den Call */ const need = !ballD;
      if (!up && !wide && !need) return;
      const sd = Math.abs(h.vx) > 1 ? Math.sign(h.vx) : h.x < W / 2 ? -1 : 1;
      let b = null,
        k = 10;
      const parked =
        offD &&
        offT &&
        offT.y < -1.2 &&
        hyp(offT.vx, offT.vy) < 1 &&
        t > fakeT + d0(offD); /* der Abgebende steht nur noch: sein Bewacher wird frei */
      for (const d of def)
        if (
          (d.job === 'zone' && !d.deep && d !== offD) ||
          (parked && d === offD && d !== ballD && d.job !== 'rush' && (need || (d.x - h.x) * sd > -1))
        ) {
          /* Wer hinter dem Läufer steht, hält die Rückseite gegen Reverse und Cutback */
          const q = dist(d, h) - (d.sees && (d.x - h.x) * sd > 0 ? 2.5 : 0);
          if (q < k) {
            k = q;
            b = d;
          }
        }
      /* Kein Flacher da und der Läufer biegt nach vorn ab: Der tiefe Äußere kommt hoch, wenn ihn kein Receiver tief bindet */
      if (!b && up && wide && h.y > -2.8)
        for (const d of def)
          if (
            d.job === 'zone' &&
            d.deep &&
            (d.x - h.x) * sd > -2 &&
            !rcv.some(r => {
              const g = seen(r, 5);
              return r !== passer && g.y > 5 && Math.abs(g.x - d.x) < 7;
            })
          ) {
            const q = dist(d, h);
            if (q < 18 && (!b || q < dist(b, h))) b = d;
          }
      if (b && b === offD) offD = null;
      if (b && (up || need || b.sees)) {
        b.force = 1;
        b.edge = b.sees ? sd : 0;
        say(t, b.edge ? `${b.label} spielt Contain außen` : `${b.label} kommt gegen den Lauf hoch`);
      }
    }
    const LAG = p => Math.max(1, Math.round((p.react + (faked && t < fakeT + 0.4 ? 0.08 : 0)) / DT));
    const seen = (p, lag) => p.hist[Math.max(0, p.hist.length - 1 - lag)] || p;
    /* Wer an der LOS steht, kann noch starten: Polster und Platz halten. Erst nach K.idleT bedroht er nichts mehr, und freie Verteidiger helfen beim nächsten tiefen Weg. */
    const stand = h => h.y < 1.7 && h.y > -0.8 && hyp(h.vx, h.vy) < 1.5,
      idle = h => t > K.idleT && stand(h);
    function help(d, not, reach) {
      let o = null,
        k = reach;
      for (const q of rcv) {
        if (q === not || q === passer) continue;
        const g = seen(q, LAG(d) + 1),
          z = hyp(g.x - d.x, g.y - d.y);
        if (g.y > 5 && z < k) {
          k = z;
          o = g;
        }
      }
      return o;
    }
    function manStep(d) {
      const r = d.wrong && t < d.wrongT ? d.wrong : d.man;
      if (phase !== 'run' && (handed || faked || Math.abs(r.vx) > 2.5) && r !== Q && r.y < -0.8 && d.y > 0.5 && !(r.vy > 1.5 && r.y > -2))
        return shade(d, r);
      /* Augen auf der Hüfte: Bremst der Receiver ab, sieht es ein guter Verteidiger früher. Der disziplinierte wartet, bis der Break sicher ist, der aggressive geht sofort. */
      const r0 = seen(r, 1),
        r4 = seen(r, 1 + Math.round(0.2 / DT)),
        dips = r !== passer && hyp(r4.vx, r4.vy) > 4 && hyp(r0.vx - r4.vx, r0.vy - r4.vy) > K.hipDv,
        rd = dips
          ? clamp(1 - (K.hipRead * ((d.r.coverage + d.r.decision) / 2 - 75)) / 25, 0.6, 1.4) *
            (d.tp === 'dis' ? K.hipDis : d.tp === 'agg' ? K.hipAgg : K.hipNeu)
          : 1;
      const h = seen(r, Math.max(1, Math.round((LAG(d) + 1) * (d.jt > 0 ? K.jumpLag : rd)))),
        side = r.x < W / 2 ? 1 : -1;
      const lev = d.lev < 0 ? side : -side; // Hebel innen / außen
      if (d.tp === 'agg' && phase === 'live' && r !== passer) {
        /* springt, wenn sein Mann abbremst; geht der doch tief (Double Move), ist er kurz geschlagen */
        if (d.jt > 0) {
          d.jt -= DT;
          d.lo = Math.min(d.lo, h.vy);
          if (h.vy > Math.max(3, d.lo + 1.5) && h.y > 2) {
            d.jt = 0;
            d.slow = Math.max(d.slow, 0.4);
            say(t, `${d.label} fällt auf den Double Move von ${r.label} herein`);
          }
        } else if (!d.said.j && d.pk > 5.5 && h.y > 2 && h.vy < d.pk - K.jumpV) {
          d.said.j = 1;
          d.lo = h.vy;
          d.jt = K.jumpT;
          say(t, `${d.label} springt auf den Break von ${r.label}`);
        }
        d.pk = Math.max(d.pk || 0, h.vy);
      }
      if (phase === 'live' && r !== passer && idle(h)) {
        const o = help(d, r, 11);
        toPoint(d, h.x + (o ? clamp(o.x - h.x, -4, 4) * 0.7 : 0), h.y + (o ? 5 : 3), d.vmax, d.acc, DT, true);
        return;
      } // sein Mann bleibt an der LOS: absinken und helfen
      const cush = d.y - h.y;
      let vm = d.vmax * (d.slow > 0 ? 0.45 : 1);
      /* Die Leseuhr läuft erst mit dem Start seines Mannes */
      if (phase === 'live' && r !== passer && stand(h)) {
        d.relT = Math.max(0, t - K.relLag);
        if (d.relT > 0 && cush > 1.5) {
          const v = d.tp === 'agg' ? (cush > 4 ? -K.creepAgg : 0) : d.tp === 'dis' ? (cush < 8 ? K.creepDis : 0) : 0;
          steer(d, clamp((h.x + lev * K.manLev - d.x) * 2, -2, 2), v, d.acc, DT);
          return;
        }
      }
      const tr = t - (d.relT || 0);
      /* Lesephase: langsame Schritte nach hinten, Hebel halten */
      if (phase === 'live' && r !== passer && tr < K.manRead && h.y > -0.8 && cush > 1.5) {
        steer(
          d,
          clamp((h.x + lev * K.manLev - d.x) * 2, -2, 2),
          tr > 0.15 ? K.readV * (d.tp === 'agg' ? 0.5 : d.tp === 'dis' ? 1.35 : 1) * clamp((8.5 - cush) / 2, 0, 1) : 0,
          d.acc,
          DT
        );
        return;
      }
      if (tr < 0.7 && Math.abs(h.vy) < 3 && Math.abs(h.vx) < 3 && cush > 1.5) {
        steer(d, clamp((h.x + lev * K.manLev - d.x) * 2, -2, 2), 0, d.acc, DT);
        return;
      }
      /* Pedal, bis das Polster bedroht ist. Dann Hüfte öffnen: Erst danach ist volles Tempo möglich. */
      const cl = h.vy - Math.max(0, d.vy),
        tb = d.tp === 'dis' ? K.manDis : d.tp === 'agg' ? -K.manAgg : 0,
        hot = h.vy > 3 && (cush < K.manGap + tb || (cl > 0 && (cush - 1.5 - tb) / cl < K.hipTau));
      if (hot && !d.open)
        d.open = t + (cush < 2 && d.tp !== 'agg' ? 0 : K.hipT); // dicht am Mann ist die Hüfte schon offen
      else if (!hot && d.open && cush > K.manGap + tb + 1 && t > d.open + 0.5) d.open = 0;
      if (!(d.open && t >= d.open) && h.vy > 3 && phase === 'live') vm *= K.pedal;
      if (h.vy > 3 && cush > 1.2 && !(d.jt > 0)) {
        steer(
          d,
          clamp((h.x + h.vx * 0.3 + lev * K.manLev - d.x) * 3, -vm * 0.7, vm * 0.7),
          clamp(h.vy * (1.14 - (cush - tb) * 0.085), 0, vm),
          d.acc,
          DT
        );
        return;
      }
      const vertical = h.vy > 3 && !(d.jt > 0) ? 1 : 0;
      const px = h.x + h.vx * (d.react + 0.2) + (vertical ? lev * 0.6 : 0);
      let py =
        h.y +
        (d.jt > 0 ? Math.min(0, h.vy) : h.vy) * (d.react + 0.1) +
        (vertical ? 0.8 : 0.2) +
        (d.jt > 0 ? -K.jumpY : (d.tp === 'dis' ? K.stayY : d.tp === 'agg' ? 0 : K.stayN) * clamp(1.5 - Math.abs(h.vx) / K.stayVx, 0, 1)); // nur gegen Abstoppen, Querläufer deckt er eng
      if (h.y < -0.8 && phase !== 'run') py = Math.max(py, r === passer ? 1 : r === offT ? 4.5 : 2.5); // Mann im Backfield: Tiefe halten, seitlich mitgehen
      const dx = px - d.x,
        dy = py - d.y,
        l = hyp(dx, dy),
        v = Math.min(vm, hyp(h.vx, h.vy) + l * 4);
      if (l < 0.05) steer(d, h.vx, h.vy, d.acc, DT);
      else steer(d, (dx / l) * v, (dy / l) * v, d.acc, DT);
    }
    /* Kreuzen zwei Receiver, übergeben die Manndecker (oder laufen durch). Geht das schief, decken kurz beide denselben. */
    const crossed = {};
    function manSwitches() {
      if (t < 0.35 || (manRule === 'run' && !eRate)) return;
      const m = def.filter(d => d.job === 'man' && d.man && d.man !== passer && !(d.wrong && t < d.wrongT));
      for (let i = 0; i < m.length; i++)
        for (let j = i + 1; j < m.length; j++) {
          const a = m[i],
            b = m[j],
            p = a.man,
            q = b.man,
            key = p.id + q.id;
          const side = Math.sign(p.x - q.x),
            was = crossed[key];
          crossed[key] = side;
          if (!was || was === side || Math.abs(p.y - q.y) > 3 || dist(a, b) > 5) continue;
          if ((a.fix || b.fix) && (live.includes(p) || live.includes(q))) continue; // feste Zuteilung gilt auch, wenn der Mann aus der Motion kommt
          if (dist(a, q) + dist(b, p) > dist(a, p) + dist(b, q) + 2.5) continue; // Übergabe lohnt sich nicht
          if (manRule === 'run' || (manRule === 'auto' && R() < 0.4)) continue;
          if (slip(a, K.eCross, 'cross')) {
            const w = R() < 0.5 ? a : b,
              o = w === a ? b : a,
              keep = w.man;
            w.man = o.man;
            o.man = keep;
            w.wrong = keep;
            w.wrongT = t + 0.9 + 0.8 * R();
            bust('man', `${a.label} und ${b.label} stimmen sich beim Kreuzen nicht ab, ${w.man.label} ist frei`);
          } else {
            a.man = q;
            b.man = p;
            say(t, `${a.label} und ${b.label} übergeben ${p.label} und ${q.label}`);
          }
        }
    }
    /* Receiver wechselt die Zone: der Nächste muss übernehmen, der Alte loslassen */
    const inZ = {};
    function zoneHandoffs() {
      if (t < 0.5) return;
      const zs = def.filter(d => d.job === 'zone');
      for (const r of rcv) {
        if (r === passer) continue;
        let b = null,
          k = 1;
        for (const d of zs) {
          const e = hyp((r.x - d.zone.x) / d.zone.rx, (r.y - d.zone.y) / d.zone.ry);
          if (e < k) {
            k = e;
            b = d;
          }
        }
        const a = inZ[r.id];
        if (!b) continue;
        inZ[r.id] = b;
        if (!a || a === b) continue;
        if (R() < 0.5) {
          if (slip(b, K.eZlate, 'zlate')) {
            b.ign[r.id] = t + 0.9 + 0.7 * R();
            bust('zone', `${b.label} übernimmt ${r.label} zu spät von ${a.label}`);
          }
        } else if (slip(a, K.eCarry, 'carry')) {
          a.carry = r;
          a.carryT = t + 1 + 0.8 * R();
          bust('zone', `${a.label} läuft mit ${r.label} aus seiner Zone und lässt sie offen`);
        }
      }
    }
    /* ---- Zonenregeln nach Nummern (#1 außen, #2 innen) ----
     Mehr tiefe Wege als tiefe Verteidiger: Der nächste Flache trägt den übrigen mit. Bleibt #1 kurz und #2 geht tief, sinkt der äußere Flache unter #2. */
    const nums = {};
    if (defense.match) for (const s of [-1, 1]) nums[s] = rcv.filter(r => (r.x - W / 2) * s > 1.5).sort((a, b) => (b.x - a.x) * s);
    let ruleT = 0;
    function zoneRules() {
      if (!defense.match || t < 0.35 || t < ruleT) return;
      ruleT = t + 0.05;
      const Z = def.filter(d => d.job === 'zone' && !d.force),
        deep = Z.filter(d => d.deep),
        und = Z.filter(d => !d.deep),
        V = [];
      for (const d of und)
        if (d.tr) {
          const h = seen(d.tr, LAG(d));
          if (d.tr === passer || (h.vy < 1 && h.y < 22) || hyp(h.x - d.x, h.y - d.y) > 9) d.tr = null;
        }
      for (const r of rcv) {
        if (r === passer) continue;
        const h = seen(r, 3);
        if ((h.vy > (deep.length < 2 ? 2.2 : 3) && h.y > (deep.length < 2 ? K.vertY1 : K.vertY)) || (h.y > 11 && h.vy > 1))
          V.push({ r, h });
      }
      const pr = [];
      for (const d of deep)
        for (const v of V) {
          const q = Math.abs(v.h.x - d.x);
          if (q < K.deepR) pr.push([q - v.h.y * 0.3, d, v]);
        }
      pr.sort((a, b) => a[0] - b[0]);
      const dT = new Set(),
        got = new Set();
      for (const [, d, v] of pr)
        if (!dT.has(d) && !got.has(v)) {
          dT.add(d);
          got.add(v);
        }
      for (const v of V) {
        const c = und.find(d => d.tr === v.r);
        if (c) continue;
        if (got.has(v)) continue;
        let b = null,
          k = K.carryR;
        for (const d of und) {
          if (
            d.tr ||
            d.stiff ||
            d.y < v.h.y - 3 ||
            (deep.length > 1 &&
              rcv.some(r => r !== v.r && r !== passer && r.y < 8 && Math.abs(r.x - d.zone.x) < d.zone.rx * 1.1 && !idle(r)))
          )
            continue;
          const q = hyp(v.h.x - d.x, v.h.y - d.y);
          if (q < k) {
            k = q;
            b = d;
          }
        }
        if (b) {
          b.tr = v.r;
          say(t, `${b.label} trägt ${v.r.label} tief mit, die Tiefen sind vergeben`);
        }
      }
      for (const s of [-1, 1]) {
        const [a, b] = nums[s];
        const d = und.filter(d => (d.zone.x - W / 2) * s > 1).sort((p, q) => (q.zone.x - p.zone.x) * s)[0];
        if (!d) continue;
        d.sink = null;
        if (!a || !b || a === passer || b === passer || d.tr || d.tp === 'agg' || t > 3) continue;
        const h = seen(a, LAG(d)),
          g = seen(b, LAG(d));
        if (t > 0.8 && h.y < 7 && h.vy < 1.5 && g.y > 5 && g.vy > 1.5 && Math.abs(g.x - d.x) < 8) {
          d.sink = b;
          if (!d.said.sk) {
            d.said.sk = 1;
            say(t, `${d.label} sinkt: ${a.label} bleibt kurz, ${b.label} geht tief`);
          }
        }
      }
    }
    /* ---- Bunch und Stack: vorher abgesprochener Tausch (Banjo) ----
     Wer nach außen geht, gehört dem Äußeren, wer nach innen geht, dem Inneren. */
    const banjos = [];
    function banjoSet() {
      const m = def.filter(d => d.job === 'man' && d.man && d.man !== passer && !d.fix);
      for (let i = 0; i < m.length; i++)
        for (let j = i + 1; j < m.length; j++)
          if (dist(m[i].man, m[j].man) < K.bunchR) {
            const [a, b] = m[i].x < m[j].x ? [m[i], m[j]] : [m[j], m[i]];
            banjos.push({ a, b, done: false });
          }
      if (banjos.length) say(0, `Banjo gegen ${banjos.map(q => q.a.man.label + '/' + q.b.man.label).join(', ')}`);
    }
    function banjoStep() {
      if (t > 1.8) return;
      for (const q of banjos) {
        const { a, b } = q;
        if (q.done || t < 0.45 || a.job !== 'man' || b.job !== 'man' || !a.man || !b.man) continue;
        const p = seen(a.man, 2),
          r = seen(b.man, 2);
        if (p.x + p.vx * 0.35 - r.x - r.vx * 0.35 < 0.3 || p.vx - r.vx < 1.5) continue;
        if (dist(a, b.man) + dist(b, a.man) > dist(a, a.man) + dist(b, b.man) + K.bunchC) continue;
        q.done = true;
        const k = a.man;
        a.man = b.man;
        b.man = k;
        crossed[a.man.id + b.man.id] = crossed[b.man.id + a.man.id] = 0;
        say(t, `${a.label} und ${b.label} tauschen wie abgesprochen: ${a.label} nimmt ${a.man.label}, ${b.label} nimmt ${b.man.label}`);
      }
    }
    const topped = x => def.some(q => q.job === 'zone' && q.deep && Math.abs(q.zone.x - x) < q.zone.rx * 1.2);
    /* Der Flache liest das Backfield mit: Läuft einer auf seine Seite zu, gehört der ihm, und er wartet an der LOS auf ihn, statt mit einem Receiver tief mitzulaufen. Den übernehmen die Tiefen. */
    function backTo(d) {
      if (d.deep || d.stiff || !d.sees || !def.some(q => q.job === 'zone' && q.deep)) return null;
      for (const o of off) {
        if (o.y > -0.8 || Math.abs(o.vx) < 2.5 || (o === passer && !canRun())) continue; // ein QB, der nicht laufen darf, hält keinen an der LOS
        const x = crossX(o),
          k = Math.abs(x - d.x);
        if (k > K.backR || def.some(q => q !== d && q.job === 'zone' && !q.deep && Math.abs(q.x - x) < k)) continue;
        return o;
      }
      return null;
    }
    function zoneStep(d) {
      if (phase === 'live' || phase === 'run') {
        const b = backTo(d);
        if (b) {
          d.carry = null;
          d.tr = null;
          return shade(d, b);
        }
      }
      if (d.carry && t < d.carryT) {
        const h = seen(d.carry, LAG(d) + 1);
        toPoint(d, clamp(h.x + h.vx * 0.4, 0.5, W - 0.5), Math.min(S.back - 0.8, h.y + h.vy * 0.4 + 0.8), d.vmax, d.acc, DT, true);
        return;
      }
      const z = d.zone,
        lag = LAG(d),
        flow = handed ? clamp((seen(passer, lag + 2).x - W / 2) * 0.3, -3, 3) * (d.deep ? 0.5 : 1) : 0, // Defense verschiebt mit dem Ball
        eye = (lastEye ? clamp((lastEye.x - z.x) * 0.1, -1.5, 1.5) : 0) + flow;
      if (d.tr && phase === 'live') {
        d.run = null;
        const h = seen(d.tr, lag),
          k = d.react + 0.15; // öffnet sich, bleibt oben und läuft mit
        toPoint(
          d,
          clamp(h.x + h.vx * k, 0.5, W - 0.5),
          Math.min(S.back - 0.8, h.y + h.vy * k + K.carryTop),
          d.vmax * (d.slow > 0 ? 0.45 : 1),
          d.acc,
          DT,
          false
        );
        return;
      }
      const solo = !d.deep && defense.match && t < 1.1 && phase === 'live' && def.filter(q => q.job === 'zone' && q.deep).length < 2; // nur ein Tiefer: erst Tiefe halten, dann auf Kurzes vorgehen
      let tx = z.x + eye,
        ty = z.y,
        best = null,
        bs = 1e9,
        cnt = 0,
        far = -9,
        vm = d.vmax * (d.slow > 0 ? 0.45 : 1),
        sx = 0;
      const late = clamp((t - 2) / 0.8, 0, 1); // langes Play: Zonenspieler decken den Nächsten eng
      /* Übergabe früh erkennen: läuft einer hinaus und ein anderer herein, wartet der Verteidiger auf den Neuen. Dazwischen ist die Schnittstelle kurz offen. */
      let inc = null;
      const eAt = (h, k) => hyp((h.x + h.vx * k - z.x) / z.rx, (h.y + h.vy * k - z.y) / z.ry),
        goes = h => eAt(h, 0.55) > 1.05 && eAt(h, 0.55) > eAt(h, 0) + 0.12 && hyp(h.vx, h.vy) > 2.5;
      if (d.sees && !d.deep && t > 0.6) {
        let k = 1;
        for (const r of rcv) {
          if (r === passer || d.ign[r.id] > t) continue;
          const h = seen(r, lag),
            a = eAt(h, 0),
            b = eAt(h, 0.65);
          if (a > 1 && b < k && b < a) {
            k = b;
            inc = r;
          }
        }
      }
      d.inc = inc;
      /* Läuft einer tief durch seine Zone und bedroht sonst niemand den Raum, läuft er unter ihm mit. Kommt ein Zweiter, muss er ihn abgeben. */
      if (!d.deep && !d.stiff && t > 0.6 && phase === 'live') {
        let m = null,
          k = 5.5,
          more = false;
        for (const r of rcv) {
          if (r === passer || d.ign[r.id] > t) continue;
          const h = seen(r, lag);
          if (idle(h)) continue;
          const q = hyp(h.x - d.x, h.y - d.y);
          if ((h.vy > 3 || (d.run === r && h.y > 6)) && h.y > 1.5 && (d.run === r || Math.abs(h.x - z.x) < z.rx * 1.1) && q < k) {
            if (m) more = true;
            m = r;
            k = q;
          } else if (eAt(h, 0) < 1.15 || eAt(h, 0.6) < 1.05) more = true;
        }
        if (m && !more) {
          const h = seen(m, lag);
          if (d.run !== m) {
            d.run = m;
            say(t, `${d.label} läuft mit ${m.label} mit, sonst bedroht niemand seine Zone`);
          }
          let ry = h.y + h.vy * (d.react + 0.1) - 0.3;
          if (h.vy > 1.5) ry = Math.max(ry, d.y);
          /* lässt ihn kommen, statt ihm entgegenzulaufen */ if (topped(h.x))
            ry = Math.min(ry, Math.max(d.y, z.y + z.ry * 1.25)); /* tiefer übernimmt der Tiefe */
          toPoint(d, clamp(h.x + h.vx * (d.react + 0.15), 0.5, W - 0.5), Math.min(S.back - 0.8, ry), vm, d.acc, DT, true);
          return;
        }
        d.run = null;
      }
      if (d.sink && phase === 'live') {
        const h = seen(d.sink, lag);
        toPoint(d, clamp(z.x * 0.45 + h.x * 0.55, 0.5, W - 0.5), clamp(h.y - 1.5, z.y, K.sinkY), vm, d.acc, DT, true);
        return;
      }
      let threat = 0,
        wait = 0, // 1 links, 2 rechts: dort steht noch einer
        stay = 0,
        jump = null,
        jr = null,
        br = null;
      const inz = [];
      d.two = null;
      for (const r of off) {
        if (r === passer || (r === Q && !handed) || d.ign[r.id] > t) continue;
        const h = seen(r, lag);
        /* Spätstarter auf seiner Seite: er zieht nicht zum Nachbarn hinein */
        if (t > K.relLag && Math.abs(h.x - z.x) < z.rx * 1.3) {
          if (stand(h)) d.ws[r.id] = t;
          if (!idle(h) && h.y < 4 && t - (d.ws[r.id] || -9) < 0.8) wait |= h.x < z.x ? 1 : 2;
        }
        if (d.sees && d.deep && t > 0.6) {
          // Break gelesen: wer kurz bleibt, ist nicht mehr seiner. Dreht er doch noch tief auf, kostet das Umdenken Zeit (Double Move)
          let c = d.brk[r.id] || 0;
          if (h.y < 9 && h.vy < 1.2 && !stand(h)) c = Math.min(d.tp === 'agg' ? 0.65 : d.tp === 'dis' ? 0.25 : 0.4, c + DT);
          else if (h.vy > 2.2) {
            if (d.jr === r && h.vy > 3 && !d.said.dm) {
              d.said.dm = 1;
              d.slow = Math.max(d.slow || 0, 0.6);
              say(t, `${d.label} fällt auf den Double Move von ${r.label} herein`);
            }
            c = Math.max(0, c - DT);
          }
          d.brk[r.id] = c;
          const near = Math.abs(h.x - z.x) < z.rx * 1.2;
          if (c >= 0.15) {
            if (d.tp === 'agg' && !d.lure && near && h.y > 5 && (!jump || h.y > jump.y)) {
              jump = h;
              jr = r;
            }
            if (near && !d.said.s && h.y > 1) {
              d.said.s = 1;
              say(t, `${d.label} liest: ${r.label} bleibt kurz`);
            }
            continue;
          }
          if (near && h.y > -0.8) threat++;
        }
        if (inc && r !== inc && goes(h) && eAt(h, 0) < 1.3) {
          if (!d.said.x) {
            d.said.x = 1;
            say(t, `${d.label} gibt ${r.label} ab und wartet auf ${inc.label}`);
          }
          continue;
        }
        if (idle(h)) {
          stay++;
          if (d.deep && Math.abs(h.x - z.x) < z.rx * 1.2 && threat) threat--;
          continue;
        }
        const la = d.deep ? K.zLookD : r === inc ? 0.65 : K.zLookU,
          fx = h.x + h.vx * la,
          fy = h.y + h.vy * 0.45;
        if (d.deep && h.vy > 2 && Math.abs(h.x - d.x) < 13 && fy > far) far = fy;
        if (d.deep) {
          if (Math.abs(fx - z.x) > z.rx * 1.2 + 0.5 || fy < Math.min(K.deepSee, z.y - z.ry - 1)) continue;
          const s = -fy + Math.abs(fx - z.x) * 0.25;
          sx += fx;
          cnt++;
          inz.push(r);
          if (s < bs) {
            bs = s;
            br = r;
            best = { x: fx, y: fy, vx: h.vx, vy: h.vy };
          }
        } else {
          const e = hyp((fx - z.x) / (z.rx * (1.15 + 0.2 * late)), (fy - z.y) / (z.ry * (1.25 + 0.2 * late)));
          if (e > 1) continue;
          cnt++;
          const s = hyp(fx - d.x, fy - d.y) + e * 3 + (h.vy > 2 && fy > z.y + 1 && topped(h.x) ? K.passOn : 0);
          inz.push(r);
          /* dahinter steht ein Tiefer: abgeben, der Kurze geht vor */ if (s < bs) {
            bs = s;
            br = r;
            best = { x: fx, y: fy, vx: h.vx, vy: h.vy };
          }
        }
      }
      if (!best && !d.deep && t > 0.9 && phase === 'live') {
        /* leere Zone: nächsten freien Mann übernehmen. Wer zu hart in seiner Zone bleibt, lässt ihn laufen */
        let fr = null,
          k = 1.95;
        for (const r of rcv) {
          if (r === passer || d.ign[r.id] > t) continue;
          const h = seen(r, lag);
          if (idle(h)) continue;
          const e = hyp((h.x - z.x) / z.rx, (h.y - z.y) / z.ry);
          if (e > k) continue;
          if (def.some(o => o !== d && o.job !== 'rush' && dist(o, h) < 3)) continue;
          k = e;
          fr = r;
        }
        if (fr) {
          if (d.stiff) {
            if (!d.stT) {
              d.stT = 1;
              bust('zone', `${d.label} bleibt starr in seiner leeren Zone, ${fr.label} ist daneben frei`);
            }
          } else {
            const h = seen(fr, lag);
            if (d.took !== fr) {
              d.took = fr;
              say(t, `${d.label} hat niemanden in der Zone und übernimmt ${fr.label}`);
            }
            const u = 0.85;
            toPoint(
              d,
              clamp(tx + (h.x + h.vx * 0.4 - tx) * u, 0.5, W - 0.5),
              Math.min(S.back - 0.8, ty + (h.y + h.vy * 0.4 + 0.5 - ty) * u),
              vm,
              d.acc,
              DT,
              true
            );
            return;
          }
        }
      }
      if (inz.length > 1) d.two = { on: br, all: inz };
      if (best) {
        if (d.deep && d.tp === 'dis') best.y += 0.8;
        if (d.deep) {
          tx = cnt > 1 ? best.x * 0.65 + (sx / cnt) * 0.35 : best.x * 0.85 + z.x * 0.15;
          /* Post, Corner, Wheel: dorthin, wo er seine Höhe kreuzt, nicht dorthin, wo er gerade läuft */
          if (best.vy > K.postV && Math.abs(best.vx) > 1.5 && phase === 'live' && !handed && !faked)
            tx = clamp(tx + best.vx * clamp((d.y - best.y) / best.vy, 0, K.postT), 1, W - 1);
          else if (best.vy > 3 && phase === 'live' && !handed && !faked) tx += clamp(z.x - tx, -K.zLev, K.zLev); // läuft er nur hoch, lehnt er sich hin, behält aber den Hebel, bis der Break kommt
          /* Polster zum Receiver, nicht zum Anker: er sinkt nur so weit, wie ihn jemand nach hinten zwingt. Bis overY bleibt er drüber, danach je nach Technik drüber, gleichauf oder dahinter. */
          const past = clamp((best.y - K.overY) / 4, 0, 1),
            tec = d.tp === 'agg' ? K.pastAgg : d.tp === 'dis' ? K.pastDis : K.pastNeu;
          ty =
            best.y +
            (K.zCush + Math.max(0, best.vy) * (d.tp === 'agg' ? K.dropAgg : d.tp === 'dis' ? K.dropDis : K.dropNeu)) * (1 - past) +
            tec * past;
          const fl = Math.min(z.y, K.dropY); // läuft einer nach hinten an, geht er ruhig im Pedal auf seine Tiefe und wartet dort
          if (ty < fl) ty = best.vy > K.brkV ? fl : Math.max(ty, Math.min(fl, d.y));
          if (best.vy < K.brkV && best.y < K.overY) ty = Math.min(ty, Math.max(d.y, best.y + K.zCush)); // bremst er ab, sinkt der Tiefe nicht weiter
          if (phase !== 'live' || handed || faked) ty = Math.max(z.y, best.y + K.zCush + (best.vy > 1.5 ? best.vy * K.zCushV : 0)); // nach dem Ballwechsel Tiefe halten
        } else {
          const k = Math.min(1, (cnt > 1 ? 0.8 : 0.96) + 0.14 * late);
          tx = tx * (1 - k) + (best.x + best.vx * 0.12) * k;
          ty = ty * (1 - k) + (best.y + (best.vy > 3 ? 0.8 : -0.1)) * k;
          if (best.vy > 1.5 && best.y < z.y + 1) ty = Math.max(ty, z.y); // Tiefe halten, bis er bricht, statt ihm entgegenzulaufen
          const ex = (tx - z.x) / z.rx,
            ey = (ty - z.y) / z.ry,
            e = hyp(ex, ey);
          const lim = 1.25 + 0.2 * late;
          if (e > lim) {
            tx = z.x + (ex / e) * z.rx * lim;
            ty = z.y + (ey / e) * z.ry * lim;
          }
        }
      }
      if (wait) tx = clamp(tx, wait & 2 ? z.x - K.idleLean : -9, wait & 1 ? z.x + K.idleLean : 99);
      if (solo) ty = Math.max(ty, K.soloY);
      if (!d.deep && !best && stay && phase === 'live') {
        const o = help(d, null, 16);
        if (o) {
          if (!d.said.h) {
            d.said.h = 1;
            say(t, `${d.label} hat nur Stehende vor sich und sinkt zur Hilfe ab`);
          }
          tx = z.x + clamp(o.x + o.vx * 0.5 - z.x, -7, 7) * 0.8;
          ty = clamp(o.y - 1.5, z.y, z.y + 7);
        }
      }
      if (d.deep && (d.sees || stay) && !best && !threat && t > 1) {
        /* niemand bedroht seine Tiefe: seitlich zum nächsten tiefen Weg helfen, der Tiefste bleiben */
        let o = null,
          k = stay ? 18 : 12;
        for (const r of rcv) {
          if (r === passer || (d.brk[r.id] || 0) >= 0.15 || idle(seen(r, lag))) continue;
          const h = seen(r, lag),
            q = Math.abs(h.x - d.x);
          if (h.y > 4 && q < k) {
            k = q;
            o = h;
          }
        }
        const rg = 4;
        if (o) {
          tx += clamp(o.x + o.vx * 0.5 - tx, -rg, rg) * 0.75;
          ty = Math.max(o.y + 3, z.y);
        }
      }
      if (jump) {
        d.jr = jr;
        tx = jump.x;
        ty = Math.max(jump.y + 2, 5);
        if (!d.said.j) {
          d.said.j = 1;
          say(t, `${d.label} springt auf den Break von ${jr.label}`);
        }
      }
      if (d.deep && phase === 'live' && !handed && !faked && d.sees && !jump) {
        const r = stick(d, lag);
        if (r) {
          /* Winkel statt Hinterherlaufen: dorthin, wo er ankommt. Ein Stück dahinter, der Abstand bleibt etwas größer als in Manndeckung. */
          const h = seen(r, lag),
            k = clamp(hyp(h.x - d.x, h.y - d.y) / d.vmax, K.stkLead, 1);
          toPoint(
            d,
            clamp(h.x + h.vx * k, 0.5, W - 0.5),
            Math.min(S.back - 0.8, h.y + Math.max(0, h.vy) * 0.3 + K.stkOver),
            vm,
            d.acc,
            DT,
            false
          );
          return;
        }
      }
      if (d.deep) {
        ty = Math.min(S.back - 0.8, Math.max(ty, Math.min(far + 1.5, ty + 7)));
        if (!best && phase === 'live' && !handed && !faked) ty = Math.min(ty, Math.max(d.y, Math.min(z.y, K.dropY))); // ohne Bedrohung nur bis auf die Grundtiefe
        if (phase === 'live' && !handed && !faked) return deepStep(d, tx, ty, vm, !!jump, lag);
      } else if (phase === 'live' && !handed && !faked && !d.stiff && ty < d.y - 0.2) {
        /* Nach vorn nur mit Grund: erst lesen, dann auf einen echten Break in seiner Zone */
        const go =
          t > (d.tp === 'agg' ? K.readAgg : d.tp === 'dis' ? K.readDis : K.readN) &&
          best &&
          best.vy < 1.5 &&
          (best.y > 2 || Math.abs(best.vx) > 2.5);
        d.fw = go ? d.fw + DT : 0;
        if (d.fw < K.fwHold) ty = d.y > z.y + 2.5 && !best ? d.y - 0.4 : d.y;
      }
      toPoint(d, clamp(tx, 0.5, W - 0.5), ty, vm, d.acc, DT, true);
    }
    /* Bricht einer in mittlerer Tiefe quer (Dig, Cross, Out), schaut der Tiefe zuerst, ob hinter ihm noch jemand tief geht. Ist er frei, nimmt er ihn. Läuft er zum Nachbarn und hat der die Hände frei, übergibt er. */
    const stuck = {};
    const busy = (d, r, lag) =>
      rcv.some(o => {
        if (o === r || o === passer || d.ign[o.id] > t) return false;
        const h = seen(o, lag);
        return (
          h.vy > 2.5 && h.y > 5 && Math.abs(h.x + h.vx * 0.4 - d.x) < K.busyX && !def.some(q => q !== d && q.job === 'man' && q.man === o)
        );
      });
    function stick(d, lag) {
      let b = null,
        k = K.stkR;
      for (const r of rcv) {
        if (r === passer || d.ign[r.id] > t) continue;
        const h = seen(r, lag),
          on = stuck[r.id] === d;
        if (
          h.y < (on ? K.stkLo - 1.5 : K.stkLo) ||
          h.y > d.y + 2 ||
          Math.abs(h.vx) < (on ? 1.5 : 2) ||
          h.vy > Math.abs(h.vx) * (on ? 0.9 : 0.75)
        )
          continue;
        const q = hyp(h.x - d.x, h.y - d.y) - (on ? 3 : 0);
        if (q > k || def.some(o => o !== d && ((o.job === 'man' && o.man === r) || (o.job !== 'rush' && dist(o, h) < 2)))) continue;
        k = q;
        b = r;
      }
      if (!b || busy(d, b, lag)) return null;
      const h = seen(b, lag),
        far = o => Math.abs(o.x - h.x - h.vx * 0.5) - (stuck[b.id] === o ? 2.5 : 0);
      for (const o of def) if (o !== d && o.job === 'zone' && o.deep && o.sees && far(o) < far(d) && !busy(o, b, lag)) return null;
      if (stuck[b.id] !== d) {
        const p = stuck[b.id];
        say(t, p ? `${p.label} übergibt ${b.label} an ${d.label}` : `${d.label} geht auf den Break von ${b.label}, dahinter droht niemand`);
        stuck[b.id] = d;
      }
      return b;
    }
    /* Gangarten der Tiefen: auf der Tiefe stehen oder seitlich schieben, im Pedal Tiefe gewinnen, gegen Tempo die Hüfte öffnen und laufen.
     Nach vorn geht es vor dem Wurf nur vorsichtig auf einen, der sichtbar stoppt, wenn sonst niemand tief geht. */
    function deepStep(d, tx, ty, vm, jump, lag) {
      const z = d.zone,
        cap = d.vmax * K.pedal;
      let fast = false,
        sit = null,
        deepT = false;
      if (d.lure == null) d.lure = d.tp === 'agg' && R() < K.lureP;
      for (const r of rcv) {
        if (r === passer || d.ign[r.id] > t) continue;
        const h = seen(r, lag),
          dx = Math.abs(h.x + h.vx * 0.5 - d.x),
          gap = d.y - h.y,
          near = Math.abs(h.x - z.x) < z.rx * 1.2 + 0.5;
        if (h.vy > 2 && dx < 11 && h.y > 2) {
          const cl = h.vy - Math.max(0, d.vy);
          if (gap < 14) deepT = true;
          if (gap < K.hipGap || (cl > 0 && (gap - 2) / cl < K.hipTau)) fast = true;
        } else if (near && h.y >= Math.min(K.sitY, z.y - 6) && h.vy < 1.2 && h.y < d.y && (!sit || h.y > sit.y)) sit = h;
      }
      if (ty - d.y > 4 || Math.abs(tx - d.x) > 5) fast = true; // weiter Weg zum Platz: gleich Crossover
      if (fast && !d.open) d.open = t + K.hipT;
      else if (!fast && d.open && t > d.open + 0.5) d.open = 0;
      if (jump) {
        toPoint(d, clamp(tx, 0.5, W - 0.5), ty, vm, d.acc, DT, true);
        return;
      }
      let v = Math.min(vm, d.open && t >= d.open ? d.vmax : cap);
      if (sit && !deepT && t > 0.9) {
        d.sitT += DT;
        const c = d.tp === 'agg' ? K.sitAgg : d.tp === 'dis' ? K.sitDis : K.sitN,
          y = Math.max(sit.y + c, z.y - 5);
        tx = clamp(sit.x * 0.75 + z.x * 0.25, 0.5, W - 0.5);
        if (d.lure) {
          if (!d.said.lu) {
            d.said.lu = 1;
            say(t, `${d.label} lauert mit Abstand auf den Wurf`);
          }
          ty = Math.max(d.y, sit.y + 2);
        } else if (y < d.y) {
          ty = y;
          v = Math.min(v, d.tp === 'agg' ? K.sitVAgg : d.tp === 'dis' ? K.sitVDis : K.sitVN);
          if (!d.said.si && d.y - y > 1) {
            d.said.si = 1;
            say(t, `${d.label} rückt ${d.tp === 'agg' ? 'schnell' : d.tp === 'dis' ? 'langsam' : 'vorsichtig'} auf`);
          }
        } else ty = Math.max(ty, y);
      } else {
        d.sitT = 0;
        if (ty < d.y) ty = d.y;
      }
      toPoint(d, clamp(tx, 0.5, W - 0.5), ty, v, d.acc, DT, true);
    }
    function chase(d, c, lead) {
      let tau = 0;
      for (let i = 0; i < 3; i++) tau = Math.min(1.6, hyp(c.x + c.vx * tau - d.x, c.y + c.vy * tau - d.y) / d.vmax);
      toPoint(d, c.x + c.vx * tau * lead, c.y + c.vy * tau * lead, d.vmax * (d.cd > 0 ? 0.6 : 1), d.acc, DT, false);
    }
    /* Contain: Außenschulter halten und den Ballträger nach innen zwingen */
    /* Contain am Mann: schnell heran, dann abbremsen und auf den Cut vorbereitet sein. Kostet Zeit gegenüber einem harten Rush. */
    const ctl = (d, c, q) =>
      Math.min(
        d.vmax,
        hyp(c.vx, c.vy) * 0.85 +
          d.vmax * clamp((d.tp === 'agg' ? K.ctlAgg : d.tp === 'dis' ? K.ctlDis : K.ctlNeu) + 0.13 * Math.max(0, q - 1), 0, 1)
      );
    /* Abfangwinkel: Wo treffe ich ihn? Hinter der LOS biegt ein Läufer noch nach vorn ab, das ist eingerechnet, ebenso die eigene Zeit zum Umdrehen. */
    const meetP = { x: 0, y: 0 };
    function aimAt(d, c, ball) {
      const sd = Math.sign(c.vx),
        turn = c.y < -0.3 && Math.abs(c.vx) > 2 && canRun() && ball,
        v = Math.max(5.5, hyp(c.vx, c.vy)),
        tx = turn ? clamp(c.x + sd * Math.min(6, K.dealX * 0.6 * -c.y), 1, W - 1) - c.x : 0,
        ty = turn ? 1 - c.y : 0,
        l = hyp(tx, ty) || 1,
        dv = d.vmax * (d.cd > 0 ? 0.6 : 1);
      let tau = dist(d, c) / dv;
      for (let i = 0; i < 4; i++) {
        tau = Math.min(tau, 1.8);
        if (turn) {
          const q = Math.min(l, v * tau);
          meetP.x = c.x + (tx / l) * q;
          meetP.y = c.y + (ty / l) * q + Math.max(0, v * tau - l);
        } else {
          /* im offenen Feld: quer wird er weniger, nach vorn bleibt er */
          const q = tau < 0.5 ? tau : 0.5 + (tau - 0.5) * 0.6;
          meetP.x = clamp(c.x + c.vx * q, 0.5, W - 0.5);
          meetP.y = c.y + c.vy * tau;
        }
        const px = meetP.x - d.x,
          py = meetP.y - d.y,
          m = hyp(px, py) || 1;
        tau = m / dv + (hyp((px / m) * dv - d.vx, (py / m) * dv - d.vy) / (2 * (d.dec || d.acc))) * K.aimTurn;
      }
    }
    /* Anlaufen mit Winkel statt Hinterherlaufen: erst zum Treffpunkt, auf den letzten Yards Tempo angleichen und kontrolliert an die Hüfte. off: Spur neben dem Treffpunkt für den zweiten Verfolger */
    function close(d, c0, off) {
      const c = seen(c0, Math.round(LAG(d) * K.closeLag)), // sieht einen Cut erst nach seiner Reaktionszeit
        q = dist(d, c0),
        top = d.vmax * (d.cd > 0 ? 0.6 : 1);
      if (q > K.brkD) {
        aimAt(d, c, c0 === passer || c0 === holder);
        /* kommt er ihm entgegen, nur so schnell, dass er vor ihm noch reagieren kann */
        const head = d.y > c.y + 1 && (c.vy > 1 || c.y < 0),
          v = head
            ? Math.min(
                top,
                (d.tp === 'agg' ? K.apAgg : d.tp === 'dis' ? K.apDis : K.apNeu) + Math.sqrt(2 * (d.dec || d.acc) * Math.max(0, q - 1.5))
              )
            : top;
        toPoint(d, clamp(meetP.x + (off || 0), 0.4, W - 0.4), meetP.y + 0.3, v, d.acc, DT, false);
        return;
      }
      if (hyp(d.vx - c0.vx, d.vy - c0.vy) < K.balV) d.bal = t + 0.3; // ausbalanciert ist nur, wer das Tempo des Läufers aufgenommen hat
      const gx = c.x + c.vx * 0.12 - d.x,
        gy = c.y + c.vy * 0.12 + 0.2 - d.y,
        l = hyp(gx, gy) || 1,
        w = 1.5 + Math.sqrt(2 * (d.dec || d.acc) * Math.max(0, q - 0.5));
      let vx = c.vx + (gx / l) * w,
        vy = c.vy + (gy / l) * w;
      const v = hyp(vx, vy);
      if (v > top) {
        vx *= top / v;
        vy *= top / v;
      }
      steer(d, vx, vy, d.acc, DT);
    }
    /* Kommt er auf mich zu, warte ich. Erst wenn er an mir vorbei will, gehe ich mit und bleibe leicht außen vor ihm. */
    function shade(d, c0) {
      const c = seen(c0, LAG(d)),
        e = Math.abs(c.vx) > 2.5 ? Math.sign(c.vx) : d.edge || 0,
        g = c.x + c.vx * K.mirT + e * K.mirX,
        wait = Math.abs(c.vx) > 2.5 && (d.x - g) * e > 0; // er läuft noch auf mich zu
      toPoint(
        d,
        clamp(wait ? d.x - e * Math.min(1.2, Math.max(0, (d.x - g) * e - K.mirMax)) : g, 0.8, W - 0.8),
        Math.max(d.tp === 'agg' ? K.mirAgg : d.tp === 'dis' ? K.mirDis : K.mirNeu, c.y + 2.5),
        d.vmax,
        d.acc,
        DT,
        true
      );
    }
    /* Spiegeln: Wer für einen Mann im Backfield zuständig ist, bleibt an der LOS, geht seitlich mit und hält Abstand. Erst wenn der nach vorn abbiegt, läuft er ihn an. */
    function mirror(d, c) {
      if ((c.y > K.mirGo && c.vy > 1.5) || c.y > -0.2 || dist(d, c) < 2.2) return close(d, c);
      shade(d, c);
    }
    function press(d, c) {
      if (!canRun() || c.y > 0.3 || dist(d, c) > 3.5) return close(d, c);
      const q = dist(d, c),
        side = d.edge || 0;
      if (q < 3) d.bal = t + 0.7;
      if (!d.said.c && q < 4) {
        d.said.c = 1;
        say(t, `${d.label} läuft ${c.label} kontrolliert an`);
      }
      /* geht die Bewegung des Läufers voll mit und dosiert nur das Aufrücken; Zielpunkt leicht vor dem Läufer */
      const gx = c.x + c.vx * 0.25 + side * Math.min(0.8, q * 0.3) - d.x,
        gy = c.y + c.vy * 0.25 + Math.min(0.6, q * 0.15) - d.y,
        l = hyp(gx, gy) || 1,
        cl = d.vmax * clamp((d.tp === 'agg' ? K.ctlAgg : d.tp === 'dis' ? K.prsDis : K.prsNeu) + 0.13 * Math.max(0, q - 1), 0, 1),
        m = clamp(1.25 - q / 8, 0, 1);
      let vx = c.vx * m + (gx / l) * Math.min(cl, l * 4),
        vy = c.vy * m + (gy / l) * Math.min(cl, l * 4);
      if (d.y > c.y) vy = Math.min(vy, 0);
      /* gibt keinen Boden preis */ const v = hyp(vx, vy),
        top = d.vmax * (d.cd > 0 ? 0.6 : 1);
      if (v > top) {
        vx *= top / v;
        vy *= top / v;
      }
      steer(d, vx, vy, d.acc, DT);
    }
    /* Gegenspieler ohne Ball: davor bleiben, spiegeln, bereit für Rückgabe, Lauf oder Route */
    function offBall(d, g) {
      toPoint(
        d,
        clamp(g.x + g.vx * 0.35 + clamp((passer.x - g.x) * 0.45, -2.2, 2.2), 0.5, W - 0.5),
        Math.max(g.y + g.vy * 0.35 + 3.5, Math.min(d.y, 4)),
        ctl(d, g, dist(d, g)),
        d.acc,
        DT,
        true
      );
    }
    /* Höchstens so viele wie eingestellt (Standard 2) gehen ins Backfield und decken dort gemeinsam, wer da ist. Hat die Defense selbst mehr Blitzer aufgestellt, gilt deren Zahl. */
    function setSlots() {
      slots = null;
      if (!(handed || faked) || passer.y > -0.3) return;
      const w = d =>
          (d.y < -0.7 ? -4 : 0) - (d.job === 'rush' ? 3 : 0) - (d === ballD ? 3 : 0) - (d === offD ? 2 : 0) + 0.2 * dist(d, passer),
        m = Math.max(invMax, nRush);
      slots = def
        .slice()
        .sort((a, b) => w(a) - w(b))
        .slice(0, m);
    }
    /* Der Spy ist, wer keinen Receiver hat: Sein Mann ist selbst im Backfield, oder seine flache Zone ist leer */
    function pickSpy() {
      late1 = null;
      rear = off.filter(o => o.y < -0.7);
      let k = 15;
      for (const d of def) {
        const own = d.inv === 'spy';
        if ((!useSpy && !own) || d === ballD || d === offD || d.job === 'rush' || d.spy || d === main) continue;
        if (!own && (d.job === 'man' ? d.man.y > -0.5 : d.deep || bound(d, -0.5, K.freeR))) continue;
        const q = dist(d, passer) - (own ? 30 : 0);
        if (q < k) {
          k = q;
          late1 = d;
        }
      }
      if (late1 && rear.length < 2) late1 = null;
      if (late1) say(t, `${late1.label} bleibt als Spy an der LOS`);
    }
    function spyStep(d) {
      const o = rear
        .filter(
          o =>
            o !== passer &&
            o.y < 2 &&
            o.y > -3 &&
            o.vy > 1.5 &&
            !def.some(q => q !== d && q.job === 'man' && q.man === o && q.y > o.y && dist(q, o) < 3.5)
        )
        .sort((a, b) => dist(a, d) - dist(b, d))[0];
      if (d === late1 && o && dist(o, d) < 12) {
        late1 = null;
        for (const q of def) if (q !== d && q.job === 'man' && q.man === o && d.job === 'man') q.man = d.man;
        if (offD && offT === o) offD = null;
        d.job = 'man';
        d.man = o;
        d.zone = null;
        d.force = 0;
        say(t, `${d.label} nimmt den späten Release von ${o.label} auf`);
        manStep(d);
        return;
      }
      /* spiegelt, wer am ehesten starten kann: den Schnellsten ohne Ball */
      const own = d.job === 'man' && d.man.y < -0.5 ? d.man : null;
      shade(d, own || rear.filter(o => o !== passer && o.y < 1).sort((a, b) => hyp(b.vx, b.vy) - hyp(a.vx, a.vy))[0] || passer);
    }
    /* true: d darf gerade nicht (weiter) ins Backfield oder spielt den Spy */
    const holds = d =>
      slots && ((d === late1 && !d.force) || (d.y < 1.5 && d.vy < 0.5 && !slots.includes(d) && (d.job !== 'man' || d.man.y < 0)));
    /* Ein Zeitschritt der Defense, ausgelagert: simulate() muss unter der Größe bleiben, bis zu der der JIT-Compiler optimiert */
    function defLive() {
      setSlots();
      sideSwap();
      for (const d of def) {
        if (lured(d)) continue;
        if (holds(d)) {
          spyStep(d);
          continue;
        }
        if (d.hes > 0 && !(d.bite > 0)) {
          d.hes -= DT;
          steer(d, 0, 0, d.acc, DT);
          continue;
        }
        if (d.spy) {
          if (handed || faked) {
            if (t < fakeT + 0.12 + 0.4 * d.react) {
              steer(d, 0, 0, d.acc, DT);
              continue;
            }
            d.spy = false;
            d.job = 'rush';
            d.man = null;
            d.delay = 0;
            d.force = 0;
            d.breakT = 0;
            say(t, `${d.label} blitzt von der LOS`);
          } else if (t < 0.55) {
            steer(d, 0, 0, d.acc, DT);
            continue;
          } else if (si >= steps.length) d.spy = false;
        } // kein Ballwechsel: zurück in die Coverage
        if (d.bite > 0 && biteP && d.job !== 'rush') {
          chase(d, biteP, 0.2); // nach dem Fake dürfen alle über die LOS (7-1-4-f)
          if (d.bite <= DT * 1.5 && (handed || faked) && d.y < 2 && biteP !== passer && dist(biteP, passer) < 6 && dist(d, passer) < 6) {
            d.job = 'rush';
            d.man = null;
            say(t, `${d.label} rusht nach dem Fake den QB`);
          }
          continue;
        }
        if ((d === hasty && t < hastyT) || (d === twin && t < twinT)) {
          chase(d, passer, 0.5);
          continue;
        }
        if (handed && d === offD && offT !== passer) {
          offStep(d);
          continue;
        }
        if (handed && t > fakeT + d.breakT && (d.man === passer || d.job === 'rush')) {
          if (d.job === 'rush') {
            if (!fill(d, passer)) press(d, passer);
            continue;
          }
          if (d !== ballD) {
            mirror(d, passer);
            continue;
          }
          if (!d.said.g) {
            d.said.g = 1;
            say(t, d.go ? `${d.label} geht auf ${passer.label} ins Backfield` : `${d.label} bleibt vorn gegen ${passer.label}`);
          }
          if (d.go || !canRun()) press(d, passer);
          else mirror(d, passer);
          continue;
        }
        if (d.force) {
          if (d === ballD && d.go) press(d, passer);
          else mirror(d, passer);
          continue;
        }
        if (d.bluff > 0) {
          if (handed || faked) d.bluff = 0;
          else {
            d.bluff -= DT;
            if (d.bluff > 0 && d.y > 1.5) {
              if (!d.said.b) {
                d.said.b = 1;
                say(t, `${d.label} täuscht einen Blitz an`);
              }
              toPoint(d, passer.x, passer.y, d.vmax * K.fakeBV, d.acc, DT, false);
              continue;
            }
            d.bluff = 0;
          }
        }
        if (d.job === 'rush' && blitz === 'qb' && rushOff(d)) continue;
        if (d.job === 'rush') rushStep(d);
        else if (d.job === 'man') manStep(d);
        else zoneStep(d);
      }
    }
    function defRun() {
      setSlots();
      for (const d of def) {
        if (!th && holder === passer && holds(d)) {
          spyStep(d);
          continue;
        }
        if (t < holderSince + (d.breakT2 || 0)) {
          if (d.job === 'man' && d.man !== holder) manStep(d);
          else if (d.job === 'zone') zoneStep(d);
          else if (d.job === 'rush') chase(d, prev, 0.3);
          else mirror(d, holder);
        } else if (!th && holder === passer && holder.y < -0.2 && d.job !== 'rush' && (d.force || d === ballD || d.man === holder)) {
          if (d === ballD && d.go) press(d, holder);
          else mirror(d, holder);
        } else if (!th && holder === passer && holder.y < K.coverY && stays(d)) {
          /* Solange er noch werfen kann, verlässt niemand seine Aufgabe */
          if (d.job === 'man') manStep(d);
          else zoneStep(d);
        } else if (holder === passer && !th && holder.y < 0.3 && dist(d, holder) < 5) {
          press(d, holder);
        } else if (!th && d === offD && holder !== offT && holder.y < -1 && !idleOff()) offStep(d);
        else if (!fill(d, holder)) {
          pursue(d, holder);
        }
      }
    }
    /* Wen nimmt ein Rusher? Der erste nach Zuteilung, weitere den jeweils anderen im Backfield */
    /* bleibt beim Abgebenden: im Backfield davor, startet er eine Route, deckt er ihn als Manndecker */
    function offStep(d) {
      const g = offT;
      if (d.job === 'zone' && !(g.vy > 2 && g.y > -3)) return bound(d, -0.5, K.freeR) ? zoneStep(d) : offBall(d, g);
      /* Zone halten, bis er wirklich losläuft */ if (d.job !== 'man' && g.y < -1.2 && g.vy < 1.5) return offBall(d, g);
      if (d.job !== 'man' || d.man !== g) {
        d.job = 'man';
        d.man = g;
        d.zone = null;
        d.force = 0;
        say(t, `${d.label} geht mit ${g.label} auf dessen Route mit`);
      }
      manStep(d);
    }
    /* Verfolgung mit Spuren: Wer nicht der Nächste ist, bleibt auf seiner Seite des Läufers, damit keine Lücke aufgeht */
    function pursue(d, c) {
      const q = dist(d, c);
      if (q < 2.2 || !def.some(o => o !== d && dist(o, c) < q)) return close(d, c);
      close(d, c, Math.sign(d.x - c.x) * Math.min(1.8, q * 0.25));
    }
    function aim(d) {
      if (handed) return passer;
      if (!back2 || (handed && passer.y > -3.8 && passer.vy > 1.2)) return passer; // Läufer kommt: alle zum Ball
      const oth = [Q, back2, theQB].find(p => p !== passer && p.y < -1);
      if (d === main) return blitz === 'qb' && theQB !== passer && !d.free ? theQB : passer;
      return main && main.job === 'rush' && handed && oth && !(blitz === 'qb' && theQB !== passer) ? oth : passer;
    }
    function rushOff(d) {
      const g = aim(d);
      if (g === passer) return false;
      if (d.delay > 0) {
        d.delay -= DT;
        return true;
      }
      if (!d.said.o) {
        d.said.o = 1;
        say(t, `${d.label} bleibt an ${g === theQB ? 'QB' : g.label} ohne Ball`);
      }
      if (g.y > -1.2 && !g.hold) {
        d.job = 'man';
        d.man = g;
        d.free = true;
        d.slow = Math.max(d.slow, 0.1);
        return false;
      }
      offBall(d, g);
      return true;
    }
    /* Der Blitzer kommt von innen: schließt die Bahn, in die der Contain-Spieler den Läufer zwingt */
    function fill(d, c) {
      const e = def.find(q => q.force && q.edge);
      if (!e || e === d || c.y > 1 || dist(d, c) < 2.4 || (d.x - c.x) * e.edge > 1) return false;
      const tau = Math.min(1.2, dist(d, c) / d.vmax);
      toPoint(
        d,
        c.x + c.vx * tau * 0.8 - e.edge * 0.6,
        Math.max(c.y + c.vy * tau * 0.8, d.y < 0.5 ? c.y : -0.5),
        d.vmax * (d.cd > 0 ? 0.6 : 1),
        d.acc,
        DT,
        false
      );
      return true;
    }
    /* Blitzer: gerade zum Snap-Punkt, solange er Wegerecht hat. Kurz vor dem QB bremst er ab und geht auf eine Schulter, damit der QB nur zur anderen Seite wegkann. */
    const brkV = (d, q) => {
      const e = d.tp === 'agg' ? K.brkAgg : d.tp === 'dis' ? K.brkDis : K.brkNeu,
        p = d.tp === 'agg' ? K.rushPace * K.paceAgg : d.tp === 'dis' ? K.rushPace * K.paceDis : K.rushPace;
      return q > K.brkR ? p : e + (p - e) * clamp((q - 1.2) / (K.brkR - 1.2), 0, 1);
    };
    function rushStep(d) {
      if (d.delay > 0) {
        d.delay -= DT;
        return;
      }
      let c = t < fakeT + (d.breakT || 0) ? prev : passer;
      if (d.bite > 0 && biteP) c = biteP;
      const k = d.vmax,
        q0 = dist(d, c);
      if (!handed && !faked) {
        d.vmax = k * brkV(d, q0);
        if (q0 < K.brkR && d.tp !== 'agg') d.bal = t + 0.3;
      }
      if (d.slow > 0) d.vmax = k * 0.5;
      if (d.way && (handed || faked || c !== Q)) d.way = false;
      if (d.way && dist(c, spot0) > K.wayTurn) loseWay(d, 'biegt ab');
      if (d.way && dist(d, c) > 2) {
        const o = around(d, spot0.x, spot0.y, c);
        toPoint(d, o ? o.x : spot0.x, o ? o.y : spot0.y, d.vmax, d.acc, DT, false);
        d.vmax = k;
        return;
      }
      const o = around(d, c.x, c.y, c);
      if (o) {
        toPoint(d, o.x, o.y, d.vmax * 0.9, d.acc, DT, false);
        d.vmax = k;
        return;
      }
      if ((handed || faked) && q0 < 3.5) d.vmax *= K.rushSlow; // kontrolliert anlaufen
      if (!handed && !faked && d.rs && q0 > 1.1 && q0 < 6) {
        const a = K.shldr * clamp((q0 - 0.6) / 1.5, 0, 1),
          tau = Math.min(0.5, q0 / d.vmax);
        toPoint(d, clamp(c.x + c.vx * tau + d.rs * a, 0.4, W - 0.4), c.y + c.vy * tau, d.vmax * (d.cd > 0 ? 0.6 : 1), d.acc, DT, false);
      } else chase(d, c, 0.55);
      d.vmax = k;
    }
    /* ---- Lauflücke ----
     Der Läufer sieht die Verteidiger mit seiner Reaktionszeit, vergleicht Wege mit höchstens einem Cut und nimmt den, der am weitesten trägt. Die zweite Reihe zählt mit. */
    const eyes = c => {
      const l = Math.max(1, Math.round((0.16 + 0.004 * (90 - c.r.decision)) / DT)),
        k = l * DT;
      return def
        .filter(d => d.cd <= 0.5)
        .map(d => {
          const h = seen(d, l);
          return { x: h.x + h.vx * k, y: h.y + h.vy * k, v: d.vmax * K.qRun, r: d.react };
        });
    };
    const laneVal = y => Math.min(y, S.goal) + (y >= S.need || y >= S.goal ? K.runFd : 0);
    function planRun(c) {
      const D = eyes(c),
        nD = D.length,
        v = c.vmax * 0.92,
        st = 0.15,
        gm = c.acc * st,
        head = Math.atan2(c.vx, c.vy),
        nz = c.ln || (c.ln = RUN_DIRS.map(() => R.g())),
        sg = K.runNoise * (1.75 - c.r.decision / 100) * 0.6,
        top = S.goal + (S.need <= S.goal ? K.runFd : 0);
      let bs = -1e9,
        ba = 0,
        cut = false;
      /* erst die geraden Wege, dann die mit Cut: So fallen aussichtslose früh weg */
      for (let pass = 0; pass < 2; pass++)
        for (let i = 0; i < RUN_DIRS.length; i++)
          for (let j = pass ? 0 : i; j < (pass ? RUN_DIRS.length : i + 1); j++) {
            if (pass && i === j) continue;
            const a = RUN_DIRS[i],
              b = RUN_DIRS[j],
              fix = 0.25 * Math.abs(a - head) + (pass ? K.runCut : 0) - nz[j] * sg + (c.dir !== undefined ? 0.35 * Math.abs(a - c.dir) : 0);
            if (top - fix <= bs) continue;
            const ax = Math.sin(a) * v,
              ay = Math.cos(a) * v,
              bx = Math.sin(b) * v,
              by = Math.cos(b) * v;
            for (const sw of pass ? LANE_SW : LANE_0) {
              let x = c.x,
                y = c.y,
                soft = 0,
                ux = c.vx,
                uy = c.vy;
              for (let k = st; k < K.runHor; k += st) {
                const on = k <= sw,
                  ex = (on ? ax : bx) - ux,
                  ey = (on ? ay : by) - uy,
                  l = Math.sqrt(ex * ex + ey * ey) || 1,
                  g = l > gm ? gm / l : 1; // aus dem Querlauf dreht er nicht sofort nach vorn
                ux += ex * g;
                uy += ey * g;
                const nx = x + ux * st,
                  ny = y + uy * st;
                if (nx < 0.7 || nx > W - 0.7) break;
                let m = 2;
                const kk = on ? k : k - K.runFreeze;
                for (let q = 0; q < nD; q++) {
                  const d = D[q],
                    re = kk > d.r ? d.v * (kk - d.r) : 0,
                    dx = d.x - nx,
                    dy = d.y - ny,
                    q2 = dx * dx + dy * dy,
                    lim = re + m;
                  if (q2 < lim * lim) m = Math.sqrt(q2) - re;
                }
                if (m < K.runR0) break;
                x = nx;
                y = ny;
                if (y > S.goal) break;
                if (m < 2) soft += 0.05 * (2 - m);
                if (y + v * (K.runHor - k) + K.runFd - soft - fix < bs) break; // kann den besten nicht mehr einholen
              }
              const s = laneVal(y) - soft - fix;
              if (s > bs) {
                bs = s;
                ba = a;
                cut = pass > 0;
              }
            }
          }
      c.pv = bs;
      c.pc = cut;
      return ba;
    }
    /* So weit trüge der gezeichnete Weg */
    function drawnVal(c) {
      const D = eyes(c);
      let x = c.x,
        y = c.y,
        i = c.wi,
        a = Math.atan2(c.vx, c.vy);
      for (let k = 0.15; k < K.runHor; k += 0.15) {
        let s = c.vmax * 0.92 * 0.15;
        for (; i < c.wps.length; i++) {
          const w = c.wps[i],
            l = hyp(w.x - x, w.y - y);
          if (l > 0.01) a = Math.atan2(w.x - x, w.y - y);
          if (l > s) break;
          x = w.x;
          y = w.y;
          s -= l;
        }
        if (i >= c.wps.length) a *= 0.7;
        x = clamp(x + Math.sin(a) * s, 0.9, W - 0.9);
        y += Math.cos(a) * s;
        if (y > S.goal) break;
        if (D.some(d => hyp(d.x - x, d.y - y) - d.v * Math.max(0, k - d.r) < K.runR0)) break;
      }
      return laneVal(y);
    }
    /* Lohnt es sich, den gezeichneten Weg zu verlassen? Erst wenn er den Ball kurz sicher hat. */
    function leaves(p) {
      if (t - holdT < K.runHold || (p.pn -= DT) > 0) return false;
      p.pn = K.runT;
      p.dir = undefined;
      const a = planRun(p);
      if (p.pv < drawnVal(p) + K.runKeep) return false;
      p.dir = a;
      return true;
    }
    function carrierStep(c) {
      if (!(c.pn > 0) || c.dir === undefined) {
        c.dir = planRun(c);
        c.pn = K.runT;
      }
      c.pn -= DT;
      const v = c.vmax * (c.gather > 0 ? 0.7 : c.pc && c.y < 1 && nearD(c) < 4 ? K.runPress : K.runGo);
      if (c.gather > 0) c.gather -= DT;
      steer(c, Math.sin(c.dir) * v, Math.cos(c.dir) * v, c.acc * 0.9, DT);
    }
    function tryPull(c) {
      for (const d of def)
        if (d.cd <= 0 && dist(d, c) < (d.bal > t ? K.pullRb : K.pullR)) {
          if (R() < pullProb(d, c)) return d;
          d.cd = K.pullCd;
          missed = true;
          say(t, `${d.label} greift daneben`);
        }
      return null;
    }

    /* Gefangen wird nur im Feld: Ball und Fänger müssen innerhalb der Linien sein */
    const inB = (b, d) => b.x >= 0 && b.x <= W && b.y <= S.back && d.x >= 0.15 && d.x <= W - 0.15 && d.y <= S.back - 0.1;
    /* ---- Scramble ----
     Muss der QB aus dem Play, hält jeder seine Tiefe und kommt auf ihr quer in Richtung QB, setzt sich in Löcher und in den Rücken der Verteidiger. Von den Tiefen (ab 20 yd) kommt höchstens einer zurück. */
    let scrT = null,
      plT = null,
      escT = null,
      escP = null, // wer ausgebrochen ist. Gibt er den Ball ab, gilt das nicht für den Nächsten
      escTry = false;
    const levels = [];
    /* Hitch und Sitz: den Punkt 1 bis 2 s halten, dann erst arbeiten. Steht ihm einer auf den Füßen, kürzer. */
    const satAt = {};
    function sitOver(p) {
      if (satAt[p.id] == null) {
        if (hyp(p.x - p.sx, p.y - p.sy) > 0.6 && hyp(p.vx, p.vy) > 1.5) return false;
        satAt[p.id] = t;
      }
      let k = 9;
      for (const d of def) k = Math.min(k, dist(d, p));
      return t - satAt[p.id] > (k < K.sitNear ? K.sitMin : K.sitMax);
    }
    function scramble() {
      if (scrT == null) {
        const el = t - ownT;
        let td = 9;
        for (const d of def) if (d.job === 'rush' || handed) td = Math.min(td, dist(d, passer));
        if (si < steps.length || el < K.scrMin || !(el > K.scrT || escT != null)) return;
        scrT = t;
        plT = t + K.plaster * (0.7 + 0.6 * R());
        const L = off.filter(
            p => p !== passer && !(p === Q && !handed) && !p.hold && p.scr !== 'route' && !p.stance && (p.wps.length || p.y > 0.5)
          ),
          deep = L.filter(p => p.y >= K.scrDeep),
          back = deep
            .filter(p => p.scr === 'back')
            .concat(deep.filter(p => p.scr === 'auto').sort((a, b) => Math.abs(a.x - passer.x) - Math.abs(b.x - passer.x)))[0];
        for (const p of L) {
          p.sm = p.scr === 'deep' || (p.y < K.scrDeep && p.scr === 'back') ? p.scr : p === back ? 'back' : 'level';
          p.lv =
            p.sm === 'back'
              ? Math.max(4, p.y - (p.y >= K.scrDeep ? K.scrBack : 5))
              : p.sm === 'deep'
                ? Math.min(S.back - 1, p.y + 12)
                : clamp(p.y, S.noRun ? 1 : 1.5, S.back - 1);
          p.scN = 0;
          p.scD = t + K.scrReact * (0.6 + 0.8 * R());
          levels.push(p);
        }
        if (L.length)
          say(
            t,
            `Scramble: ${L.map(p => p.label + (p.sm === 'back' ? ' kommt zurück' : p.sm === 'deep' ? ' geht tief' : ' hält seine Tiefe')).join(', ')}`
          );
      }
      for (const p of levels) {
        if (p === passer || t < p.scD || (p.scN -= DT) > 0) continue;
        if (!p.sOn && p.wps.length && p.end === 'sit' && (!p.done || !sitOver(p))) continue; // erst die Route zu Ende und den Punkt halten
        p.scN = 0.25;
        if (!p.sOn) {
          p.sOn = true;
          if (p.sm === 'level') p.lv = clamp(p.y + (Math.sign(p.vy) * p.vy * p.vy) / (2 * p.dec), S.noRun ? 1 : 1.5, S.back - 1);
          /* Tiefe nach dem Abbremsen */ p.wi = p.wps.length;
          p.done = true;
          p.opt = 1;
          p.end = 'sit';
          p.sv = p.vmax * K.scrV;
          p.sx = p.x;
          p.sy = p.lv;
          p.dm = null;
          p.mvDone = true;
        }
        let b = -1e9,
          bx = p.sx,
          by = p.sy;
        for (let k = -4; k <= 6; k++)
          for (const e of p.sm === 'level' ? [-1, 0, 1] : [0]) {
            const u = passer.x >= p.x ? 1 : -1,
              x = p.x + u * k * 1.4,
              y = p.lv + e;
            if (x < 1 || x > W - 1 || y > S.back - 0.8 || y < 0.8) continue;
            let m = 7,
              blind = 0;
            for (const d of def) {
              if (d.job === 'rush') continue;
              const h = seen(d, 3),
                dx = x - h.x - h.vx * 0.3,
                dy = y - h.y - h.vy * 0.3,
                q = hyp(dx, dy),
                bk = dy > 1.2 && Math.abs(dx) < 3.5 && q < 6;
              if (bk) blind = 1;
              m = Math.min(m, q + (bk ? K.scrBlind : 0));
            }
            let mate = 9;
            for (const o of levels) if (o !== p) mate = Math.min(mate, hyp(o.sx - x, o.sy - y));
            const v =
              m * 1.2 +
              0.4 * blind -
              K.scrQB * Math.abs(x - passer.x) -
              0.25 * Math.abs(x - p.sx) -
              (mate < 4 ? 1.2 * (4 - mate) : 0) +
              0.15 * R.g();
            if (v > b) {
              b = v;
              bx = x;
              by = y;
            }
          }
        p.sx = bx;
        p.sy = by;
      }
      /* Die Defense löst beim Scramble ihre Zonen auf: Jeder nimmt den nächsten freien Receiver in Manndeckung */
      if (plT != null && t >= plT) {
        plT = null;
        const Z = def.filter(d => d.job === 'zone' && !d.force),
          F = rcv.filter(q => q !== passer && !def.some(d => d.job === 'man' && d.man === q)),
          pr = [];
        for (const d of Z) for (const q of F) if (!d.deep || q.y > 9) pr.push([dist(d, q) - (d.deep ? 3 : 0), d, q]);
        /* ein Tiefer nimmt nur, wer wirklich tief ist */ pr.sort((a, b) => a[0] - b[0]);
        const L = [];
        for (const [k, d, q] of pr)
          if (k < K.plR && d.job === 'zone' && !L.some(e => e[1] === q)) {
            d.job = 'man';
            d.man = q;
            d.wrong = null;
            L.push([d, q]);
          }
        if (L.length) say(t, `Defense löst die Zonen auf: ${L.map(e => `${e[0].label} nimmt ${e[1].label}`).join(', ')}`);
      }
    }
    /* ---- Hauptschleife ---- */
    let guard = 0;
    const base = K.qRead1;
    while (!result && guard++ < 340) {
      for (const p of all) {
        p.hist.push({ x: p.x, y: p.y, vx: p.vx, vy: p.vy });
        if (p.slow > 0) p.slow -= DT;
        if (p.cd > 0) p.cd -= DT;
        if (p.bite > 0) p.bite -= DT;
      }
      /* Verkehr: Manndecker müssen um andere Spieler herum (natürliche Rubs) */
      for (const d of def)
        if (d.job === 'man' && d.man && phase === 'live')
          for (const o of all)
            if (o !== d && o !== d.man && o !== Q && !d.rub[o.id] && dist(o, d) < 0.95 && hyp(d.vx, d.vy) > 2) {
              d.rub[o.id] = 1;
              d.slow = K.rubSlow + 0.3 * R();
              if (o.side === 'o') {
                const q = rubKind(o, d);
                rubs.push({ o: o.id, r: d.man.id, k: q });
                if (q !== 'legal' && R() < (q === 'pick' ? K.rubPick : K.rubCall)) callFoul(o, d, `gegen den Manndecker ${d.label}`);
              }
            }

      /* Offense */
      const ballCarrier = phase === 'run' ? holder : go && phase === 'live' ? passer : null;
      if (phase === 'live' && K.scrOn) scramble();
      for (const p of off) {
        if (p === ballCarrier) {
          if (p.scripted && p.wi < p.wps.length) {
            const near = def.some(d => dist(d, p) < 2.3 && d.cd <= 0);
            if (near || p.y > 1.5 || leaves(p)) p.scripted = false;
          }
          if (p.scripted && p.wi < p.wps.length) routeStep(p, S, DT);
          else {
            p.scripted = false;
            carrierStep(p);
          }
          continue;
        }
        if (phase === 'air' && p === th.r) {
          const rem = Math.max(0.05, th.t0 + th.T - t),
            late = t - th.t0 < 0.5 * th.T,
            dx = (late ? th.ax : th.lx) - p.x,
            dy = (late ? th.ay : th.ly) - p.y,
            l = hyp(dx, dy),
            v = Math.min(p.vmax, l / rem);
          if (l > 0.1) steer(p, sideV(p, (dx / l) * v), (dy / l) * v, p.acc * 1.1, DT);
          else steer(p, 0, 0, p.acc, DT);
          continue;
        }
        if (phase === 'pitch' && p === pt.r) {
          const rem = Math.max(0.05, pt.t0 + pt.T - t),
            dx = pt.lx - p.x,
            dy = pt.ly - p.y,
            l = hyp(dx, dy),
            v = Math.min(p.vmax, l / rem);
          if (l > 0.1) steer(p, (dx / l) * v, (dy / l) * v, p.acc * 1.1, DT);
          else steer(p, 0, 0, p.acc, DT);
          continue;
        }
        if (p === passer && phase === 'live') {
          const cs = flow && (handed || faked) && steps[si] && steps[si].k === 'pitch' ? null : steps[si];
          if (cs && cs.k !== 'pitch' && cs.p !== p) {
            const T = cs.p,
              dx = T.x - p.x,
              dy = T.y - p.y,
              d = hyp(dx, dy),
              v = hyp(T.vx, T.vy); // zum Mesh-Punkt entgegengehen, wenn der Weg des Mitspielers zu weit vorbeiführt
            if (v > 1.5 && d < 4.5 && dx * T.vx + dy * T.vy < 0.5 && T.y < -0.6) {
              const k = Math.max(0, -(dx * T.vx + dy * T.vy) / (v * v)),
                mx = dx + T.vx * k,
                my = dy + T.vy * k,
                m = hyp(mx, my);
              if (m > 1.6) {
                steer(p, (mx / m) * 4.5, (my / m) * 4.5, p.acc, DT);
                continue;
              }
            }
          }
          if (steps.length && p.wi < p.wps.length && p.wps[p.wi].y > -0.6 && !(canRun() && fin !== 'pass') && nearD(p) > 2.8) {
            steer(p, 0, 0, p.acc, DT);
            continue;
          }
          if (p === Q && cs && cs.k !== 'pitch' && !handed && !faked && !def.some(d => d.job === 'rush' && dist(d, p) < 2.5)) {
            steer(p, 0, 0, p.acc, DT);
            continue;
          }
          /* ausgebrochen: zur Seite laufen und hinter der LOS Zeit gewinnen */
          if (escP === p && t < escT + K.escRun) {
            const wall = p.escS > 0 ? W - p.x : p.x;
            steer(p, p.escS * p.vmax * clamp((wall - 1.5) / 3, 0, 0.85), p.y > -1.5 ? -1 : 0.4, p.acc, DT);
            if (p.y > -0.4) {
              p.y = -0.4;
              p.vy = 0;
            }
            p.x = clamp(p.x, 0.5, W - 0.5);
            continue;
          }
          /* Pocket-Verhalten; Passer darf die LOS nicht überqueren */
          let thr = null,
            td = 9;
          for (const d of def) {
            const q = dist(d, p);
            if (q < td && (d.job === 'rush' || handed)) {
              td = q;
              thr = d;
            }
          }
          if (thr && td < 4.2 && !(p.wi < p.wps.length && td > 2.8)) {
            const ax = p.x - thr.x,
              s = Math.abs(ax) > 0.25 ? Math.sign(ax) : p.x < W / 2 ? 1 : -1;
            let ex = s * 0.95,
              ey = -0.35;
            if (p.x < 2.5) ex = 0.6;
            if (p.x > W - 2.5) ex = -0.6;
            if (p.y < S.own + 1.5) ey = 0.2;
            steer(p, ex * p.vmax * 0.8, ey * p.vmax * 0.8, p.acc, DT);
          } else if (p.wi < p.wps.length) routeStep(p, S, DT);
          else toPoint(p, p.sx || p.x, p.sy || p.y, 3, p.acc, DT, true);
          if (p.y > -0.4) {
            p.y = -0.4;
            p.vy = 0;
          }
          p.x = clamp(p.x, 0.5, W - 0.5);
          continue;
        }
        if (p.isQB && !handed) {
          steer(p, 0, 0, p.acc, DT);
          continue;
        }
        p.hold =
          phase !== 'run' &&
          phase !== 'air' &&
          steps.some((q, i) => i >= si && q.p === p && q.k === 'pitch') &&
          !(flow && (handed || faked) && t - Math.max(holdT, fakeT) > 1.3 && phase === 'live');
        /* Pitch-Mann einer Option: seitlich versetzt und etwas dahinter mitlaufen, damit er den Ball in vollem Lauf bekommt.
           Endet sein Weg als fester Punkt im Backfield, bleibt es beim gezeichneten Punkt */
        p.rel = flow && !p.hold ? 2 : 0;
        if (p.hold && phase === 'live' && p.wait <= 0 && !(p.end === 'sit' && p.wps.length && p.wps[p.wps.length - 1].y < -0.6)) {
          const k = steps.findIndex((q, i) => i >= si && q.k === 'pitch'),
            h = k > si ? steps[k - 1].p : passer,
            sd = Math.sign(p.x - h.x);
          if (steps[k].p === p && h !== p && k - si < 2 && h.vx * sd > 3 && Math.abs(p.x - h.x) < 14) {
            const room = sd > 0 ? W - 1.2 - p.x : p.x - 1.2,
              dv = Math.max(0, Math.abs(h.vx) - Math.abs(p.vx)),
              dx = h.x + sd * (K.relX + (dv * dv) / (1.6 * p.acc)) - p.x, // rechtzeitig antreten, damit er beim Pitch sein Tempo hat
              vx = h.vx + 2.2 * dx,
              m = Math.sqrt(2 * p.dec * K.dPlan * Math.max(0, room));
            steer(p, sd * clamp(vx * sd, 0, Math.min(p.vmax, m)), clamp((Math.min(-0.9, h.y - K.relY) - p.y) * 2.5, -4, 4), p.acc, DT);
            p.rel = 1;
            while (p.wi < p.wps.length - 1 && p.wps[p.wi].y <= -0.6) p.wi++;
            continue;
          }
        }
        /* Freier Ablauf: Wer keine Route mehr hat, bietet sich seitlich versetzt hinter dem Ball wieder an */
        if (
          flow &&
          mates &&
          nx > 0 &&
          nx < K.flowMax &&
          phase === 'live' &&
          !p.hold &&
          mates.includes(p) &&
          p.y < -0.5 &&
          (p.done || !p.wps.length) &&
          !(p.end === 'sit' && p.wps.length)
        ) {
          const sd = Math.sign(p.x - passer.x) || 1,
            dx = clamp(passer.x + sd * K.supX, 1.2, W - 1.2) - p.x,
            dy = Math.min(-1.5, passer.y - K.relY) - p.y,
            l = hyp(dx, dy) || 1,
            v = Math.min(p.vmax * 0.9, l * 2.2);
          steer(p, (dx / l) * v, (dy / l) * v, p.acc, DT);
          p.rel = 1;
          continue;
        }
        /* Handoff ohne eigene Route danach: weiterspielen, als hätte er den Ball */
        if (handed && p === offT && !p.wps.length && si >= steps.length && t < fakeT + K.boot && !S.noRun && phase !== 'air') {
          const s = Math.abs(passer.vx) > 1 ? -Math.sign(passer.vx) : p.x < W / 2 ? 1 : -1;
          steer(p, s * K.bootV, 0, p.acc, DT);
          continue;
        }
        if (p.hold && p.wi < p.wps.length && p.wps[p.wi].y > -0.6) {
          steer(p, 0, 0, p.acc, DT);
          continue;
        } // wartet hinter der LOS auf den Ball
        if (phase === 'run' && p.done) {
          steer(p, 0, 0, p.acc, DT);
          continue;
        }
        /* Optionsrouten */
        if (!p.opt && p.option !== 'none' && p.wps.length && p.wi === p.wps.length - 1 && dist(p, p.wps[p.wi]) < 1.6) {
          p.opt = 1;
          let nd = null,
            k = 99;
          for (const d of def) {
            const q = dist(d, p);
            if (q < k) {
              k = q;
              nd = d;
            }
          }
          const manRead = looksMan(p, nd);
          if (p.option === 'sitzone') {
            p.end = manRead ? 'go' : 'sit';
            say(t, `${p.label} liest ${manRead ? 'Man → läuft weiter' : 'Zone → setzt sich ins Loch'}`);
          }
          if (p.option === 'choice') {
            const s = nd ? (nd.x > p.x ? -1 : 1) : p.x < W / 2 ? -1 : 1;
            if (manRead || k < 2.5) {
              p.end = 'go';
              p.ex = s;
              p.ey = 0.05;
              say(t, `${p.label} bricht nach ${s < 0 ? 'links' : 'rechts'} aus (weg vom Hebel)`);
            } else {
              p.end = 'sit';
              say(t, `${p.label} setzt sich ins Loch`);
            }
          }
        }
        if (p.done && p.end === 'sit' && !p.sm && sitOver(p)) {
          let nd = null,
            k = 99;
          for (const d of def) {
            const q = dist(d, p);
            if (q < k) {
              k = q;
              nd = d;
            }
          }
          const w = p.wps[p.wps.length - 1];
          if (nd && w && k < 4) {
            const reach = t > 3.2 ? 3.5 : 1.3;
            const dx = (p.x - nd.x) / (k || 1);
            p.sx = clamp(p.sx + dx * 2 * DT, Math.max(0.8, w.x - reach), Math.min(W - 0.8, w.x + reach));
          }
        }
        if (p.stance && phase === 'live') {
          if (!p.saidS) {
            p.saidS = 1;
            say(t, 'Center bleibt im Snap-Stance stehen und hat Platzrecht');
          }
          if (p.wait > 0) p.wait -= DT;
          else if (p.wd) p.stance = false;
          steer(p, 0, 0, p.acc, DT);
          if (p.stance) continue;
        }
        if (phase === 'live' && yieldWay(p)) continue;
        if (moves && phase === 'live' && p !== Q) routework(p);
        routeStep(p, S, DT);
      }

      if (phase === 'live' && passer.y > -0.4) {
        passer.y = -0.4;
        passer.vy = Math.min(0, passer.vy);
      } // auch beim Abbremsen nicht über die LOS

      /* Ballweg im Backfield */
      if (phase === 'live' && (si < steps.length || (flow && nx))) stepLogic();
      if (go && phase === 'live') {
        if (passer.y >= -0.6) startRun();
        else if (t - go > 0.4 && nearD(passer) < 3.5 && runY(passer.x, passer.y, passer.vmax, 0, passer) < 0.5) {
          go = 0;
          noGo = t + 0.5;
          say(t, `${passer.label} bricht den Lauf ab`);
        }
      }
      if (phase === 'live' && si >= steps.length && fin === 'run' && canRun()) startRun();
      contain();

      /* Defense */
      if (phase === 'live') {
        if (defense.banjo && !banjos.set) {
          banjos.set = 1;
          banjoSet();
        }
        banjoStep();
        manSwitches();
        zoneHandoffs();
        zoneRules();
      }
      if (phase === 'live' || phase === 'pitch') defLive();
      else if (phase === 'air')
        for (const d of def) {
          if (!lured(d)) airStep(d);
        }
      else defRun();
      for (const p of off) p.moved = Math.max(p.moved || 0, dist(p, p.s0 || (p.s0 = { x: p.x, y: p.y })));
      if (phase === 'live') wayCheck();
      if (phase === 'live' && !handed && !faked)
        for (const d of def)
          if (d.job !== 'rush' && d.y < 0.3) {
            d.y = 0.3;
            if (d.vy < 0) d.vy = 0;
          } // 7-1-4-f
      for (const p of all) {
        p.y = clamp(p.y, S.own - EZ + 0.3, S.back + 0.5);
        if (p.side === 'd') p.x = clamp(p.x, 0, W);
      }
      t = Math.round((t + DT) * 1000) / 1000;

      /* Ball & Ereignisse */
      if (phase === 'live') {
        ball.x = passer.x;
        ball.y = passer.y;
        ball.z = 1;
        /* Flag-Pull am Passer */
        let td = 99;
        for (const d of def)
          if (d.job === 'rush' || handed || faked) {
            const q = dist(d, passer);
            if (q < td) td = q;
          }
        if (def.some(d => d.bluff > 0 && inView(d.x, d.y))) {
          td = Math.min(td, K.qPressR - 0.1);
        }
        let sacked = null;
        for (const d of def)
          if ((d.job === 'rush' || handed || faked) && d.cd <= 0 && dist(d, passer) < K.sackR) {
            if (R() < (perfect ? 1 : pullProb(d, passer) * K.sackK)) sacked = d;
            else {
              d.cd = K.sackCd;
              say(t, `${passer === Q ? qn : passer.label} weicht ${d.label} aus`);
            }
          }
        if (sacked) {
          say(t, passer === Q ? `Sack durch ${sacked.label}` : `Flag von ${passer.label} hinter der LOS gezogen (${sacked.label})`);
          finish('sack', Math.min(passer.y, -0.5));
          snap();
          break;
        }
        if (t >= RULES.passClock && !handed) {
          // 7-1-3-g: Uhr endet mit Wurf oder Handoff
          say(t, 'Passzeit abgelaufen');
          finish('sack', 0, { clock: true });
          snap();
          break;
        }
        const waiting = si < steps.length && !(flow && (handed || faked || steps[si].k === 'pitch'));
        if (!waiting && !reads.length && canRun()) startRun(`${passer.label} läuft`);
        else if (!waiting && guard % 2 === 0 && t - readT0 > 0.8 && reads.length) {
          if (!cov2 && t > 0.8) {
            cov2 = true;
            const was = cov;
            cov = guess(clamp(K.covOk + 0.003 * (passer.r.decision - 75), 0.7, 0.98));
            cov0 = cov;
            if (cov !== was && (useHot || hidden)) {
              reads = order();
              say(t, `${passer === Q ? qn : passer.label} erkennt ${cov ? CN[cov] : 'eine Mischdeckung'}`);
            }
            const h = reads[0];
            if (h && h.hot && h.hot === cov) say(t, `Hot gegen ${CN[cov]}: ${h.label} zuerst`);
          }
          if (t - noiseT > 0.35) {
            noiseT = t;
            for (const r of reads) evNoise[r.id] = R.g() * K.qNoise * sharp(passer);
          }
          if (!gz || reads[gz.i] !== gz.r) {
            const o = gz;
            gz = null;
            lookAt(0);
            if (o) gz.at = t + K.qFix;
          }
          const el = t - readT0,
            dwell = K.qDwell / tempo(passer),
            end = gz.n === 1 ? readT0 + base / Math.sqrt(tempo(passer)) : gz.at + dwell;
          see();
          readRot();
          perT = -1;
          const cur = gz.r;
          if (cur.id !== eyeId) {
            eyeId = cur.id;
            lastEye = cur;
            say(t, `${passer === Q ? qn : passer.label} liest ${gz.i + 1}. ${cur.label}`);
          }
          /* Blitzer fast da: einmal je Play die Chance, ihn aussteigen zu lassen und das Play zu verlängern */
          if (K.scrOn && td < K.escR && !escTry && t - ownT > K.scrMin - 0.2) {
            escTry = true;
            const d = def.filter(d => d.job === 'rush' || handed).sort((a, b) => dist(a, passer) - dist(b, passer))[0];
            if (
              d &&
              dist(d, passer) < K.escR &&
              R() <
                clamp(
                  K.escP +
                    K.escDec * (passer.r.decision - 75) +
                    0.006 * (passer.r.agility - 75) -
                    0.004 * (d.r.agility - 75) +
                    K.escV * (hyp(d.vx, d.vy) / d.vmax - 0.55),
                  0.05,
                  0.9
                )
            ) {
              escT = t;
              escP = passer;
              d.slow = Math.max(d.slow, K.escSlow);
              d.cd = Math.max(d.cd, K.escSlow);
              passer.escS =
                d.job === 'rush' && d.rs && !handed
                  ? R() < K.escOpen
                    ? -d.rs
                    : d.rs
                  : passer.x > d.x + 0.3
                    ? 1
                    : passer.x < d.x - 0.3
                      ? -1
                      : passer.x < W / 2
                        ? 1
                        : -1;
              say(
                t,
                `${passer === Q ? qn : passer.label} lässt ${d.label} aussteigen und bricht nach ${passer.escS > 0 ? 'rechts' : 'links'} aus`
              );
            }
          }
          const free = escP === passer && t < escT + K.escHold,
            press = !free && td < K.qPressR,
            imminent = td < (free ? 1 : K.qHitR);
          let best = null;
          for (let i = 0; i < reads.length; i++) {
            const r = reads[i];
            if (!inView(r.x, r.y)) continue;
            let e = evaluate(r, passer);
            if (e && e.m < 1.6 && e.nid && r.bl === undefined) {
              r.bl = qSlip(K.qeBlind, passer.r.decision, 'blind') ? e.nid : null;
              if (r.bl) e = evaluate(r, passer);
            }
            if (!e || (i > gz.i && gz.n <= reads.length && !imminent && e.m < 3.2)) continue; // außer der Reihe nur, wenn einer ganz frei im Sichtfeld steht
            e.score = e.ev + prioV(r, el) + evNoise[r.id] - (r !== cur ? 0.5 : 0);
            if (!best || e.score > best.score) best = e;
          }
          const needV = value(S.need) * K.qNeedV;
          let thr = Math.min(K.qThr, Math.max(K.qThrMin, needV)) - Math.max(0, el - 1.4) * K.qThrFade;
          if (press) thr -= K.qPress;
          if (free) thr = Math.max(thr, K.escThr);
          thr = imminent ? clamp(thr, -1, K.qNeed) : Math.max(thr, 1.2); // in der Not reicht jeder Wurf, der mehr bringt als ein Wegwerfer
          if (S.down >= 4 && imminent) thr = -6;
          const due = t >= ownT + K.qMax - DT;
          if (t > ownT + K.qMax - K.qLate) thr = S.down >= 4 ? -3 : Math.min(thr, K.qForce - 1.6 * (sharp(passer) - 1)); // schwache Entscheider erzwingen am Ende den Wurf, gute werfen den Ball weg
          if (flow && canRun() && !imminent && t - holdT > 0.35 && passer.y > -2.6) {
            const ry = runY(passer.x, passer.y, passer.vmax, 0, passer);
            if (ry + 0.8 * R.g() > 4.5 && value(Math.min(ry, 14)) > (best ? best.score : -9) - K.runBias) {
              startRun(`${passer.label} sieht die Lücke und läuft`);
              snap();
              continue;
            }
          }
          if (fin === 'option' && canRun()) {
            // Lauf-Pass-Option: Laufweg gegen besten Wurf abwägen
            const ry = runY(passer.x, passer.y, passer.vmax, 0, passer),
              rs = value(Math.min(ry, 14)) * 0.9 + (0.8 * R.g()) / decSkill(passer),
              bs = best ? best.score : -9,
              edge = passer.y > -1 || imminent;
            if (rs > bs && ry > 0 && (rs > thr || (edge && rs > 0.8))) {
              startRun(`${passer.label} entscheidet sich für den Lauf`);
              snap();
              continue;
            }
          }
          if (brave == null) brave = qSlip(K.qeForce, passer.r.decision, 'force');
          const thr0 = thr,
            dare = brave && !imminent && !due && best && best.m > -0.6 && best.r === cur && el > 0.3;
          if (dare) thr -= K.qeForceT;
          if (best) {
            passEv = best.score;
            passT = t;
          }
          const fire =
            best &&
            best.score > thr &&
            !(go && best.score < value(Math.min(14, runY(passer.x, passer.y, passer.vmax, 0, passer))) + K.goPass) &&
            !(escP === passer && t < escT + K.escNo && !imminent);
          if (fire && !gz.go) {
            gz.go = t + lag();
            if (!late && !imminent && !due && qSlip(K.qeLate, passer.r.decision, 'late'))
              late = { r: best.r, t: Math.min(gz.go + K.qeLateT * (0.7 + 0.6 * R()), ownT + K.qMax - 2 * DT) };
          } else if (!best) gz.go = 0;
          if (late && !late.done) {
            if (t < late.t && !imminent) {
              snap();
              continue;
            }
            late.done = true;
            const e = inView(late.r.x, late.r.y) && evaluate(late.r, passer);
            if (e && e.m > -0.6) {
              qBust('late', `${who()} wirft zu spät auf ${late.r.label}, das Fenster geht zu`);
              doThrow(e, press);
              snap();
              continue;
            }
          }
          if (fire && (t >= gz.go || imminent || due) && dare && best.score <= thr0) forced = true;
          if (fire && (t >= gz.go || imminent || due)) doThrow(best, press || (escP === passer && t < escT + 1.8));
          else if (fire) {
            /* hat das Fenster gesehen, holt aus */
          } else if (!due && t >= end && t >= gz.at && !imminent && reads.length > 1 && nextRead(cur)) lookAt((gz.i + 1) % reads.length);
          else if (due && canRun()) startRun(`${passer.label} hat keine Zeit mehr und läuft`);
          else if (due) {
            say(t, `Niemand offen – ${passer === Q ? qn : passer.label} wirft den Ball weg`);
            finish('inc', 0, { thrownAway: true });
            snap();
            break;
          } else if (imminent) {
            if (canRun()) startRun(`${passer.label} läuft selbst`);
            else if (R() < K.qSafe + K.qSafeK * passer.r.decision) {
              say(t, 'QB wirft den Ball weg');
              finish('inc', 0, { thrownAway: true, pressure: true });
              snap();
              break;
            }
          }
        }
      } else if (phase === 'pitch') {
        const u = clamp((t - pt.t0) / pt.T, 0, 1);
        ball.x = pt.fx + (pt.lx - pt.fx) * u;
        ball.y = pt.fy + (pt.ly - pt.fy) * u;
        ball.z = 1.3 + 1.2 * u * (1 - u);
        const lost = m => {
          say(t, m);
          ball.x = pt.fx;
          ball.y = pt.fy;
          finish('lost', pt.fy, { why: 'pitch' });
        }; // tot, wo der Ball zuletzt kontrolliert war (7-2-3)
        if (u > 0.1)
          for (const d of def)
            if (!pt.hit.has(d.id) && hyp(d.x - ball.x, d.y - ball.y) < 0.8) {
              pt.hit.add(d.id);
              const k = R();
              if (k < 0.25 && inB(ball, d)) {
                say(t, `INTERCEPTION – ${d.label} fängt den Rückwärtspass ab`);
                finish('int', 0, { by: d.id, why: 'pitch' });
                break;
              }
              if (k < 0.65) {
                lost(`${d.label} schlägt den Rückwärtspass zu Boden`);
                break;
              }
            }
        if (result) {
          snap();
          break;
        }
        if (u >= 1) {
          const p = pt.r,
            dr = hyp(p.x - pt.lx, p.y - pt.ly);
          if (
            R() > (qRate ? (K.pitBase + K.pitHands * p.r.hands) * (1 - K.pitDist * pt.d) : 1) * (dr < 1 ? 1 : clamp(2 - dr, 0, 1)) ||
            p.x < 0.15 ||
            p.x > W - 0.15
          ) {
            lost(`Rückwärtspass an ${p.label} fällt zu Boden`);
            snap();
            break;
          }
          holder = p;
          phase = 'live';
          holdT = ownT = t;
          readT0 = t - 0.45;
          noiseT = -1;
          say(t, `${p.label} hat den Ball`);
        }
      } else if (phase === 'air') {
        const u = clamp((t - th.t0) / th.T, 0, 1);
        ball.x = th.fx + (th.lx - th.fx) * u;
        ball.y = th.fy + (th.ly - th.fy) * u;
        ball.z = 2 + (1.4 - 2) * u + ((4 * th.arc) / 4) * u * (1 - u);
        if (u > 0.12 && u < 0.88 && ball.z < K.laneZ)
          for (const d of def)
            if (!th.hit.has(d.id) && hyp(d.x - ball.x, d.y - ball.y) < K.laneR) {
              th.hit.add(d.id);
              const k = R();
              const pl = d.job === 'rush' || ball.y < 1.5 ? K.laneIntR : d.drop ? K.laneIntZ * 2 : K.laneIntZ; // an der Linie wird abgewehrt, kaum gefangen
              if (k < pl && inB(ball, d)) {
                say(t, `INTERCEPTION – ${d.label} sitzt in der Wurflinie`);
                finish('int', 0, { by: d.id, why: 'lane' });
                break;
              }
              if (k < K.laneHit) {
                say(t, `${d.label} schlägt den Ball in der Wurflinie weg`);
                finish('inc', 0, { by: d.id, why: 'lane' });
                break;
              }
            }
        if (result) {
          snap();
          break;
        }
        if (u >= 1) {
          const r = th.r,
            dr = hyp(r.x - th.lx, r.y - th.ly);
          let nd = null,
            dd = 99;
          for (const d of def) {
            const q = hyp(d.x - th.lx, d.y - th.ly);
            if (q < dd) {
              dd = q;
              nd = d;
            }
          }
          const oob = r.x < 0.15 || r.x > W - 0.15 || r.y > S.back - 0.1 || th.lx < -0.4 || th.lx > W + 0.4 || th.ly > S.back + 0.4;
          let pc =
            (qRate ? (K.catchBase + K.catchHands * r.r.hands) * (1 - K.catchDist * th.d) : 1) *
            (dr < 0.9 ? 1 : clamp(1 - (dr - 0.9) / 1.1, 0, 1));
          pc *= dd < 0.5 ? K.catchCont : dd < K.contR ? K.catchCont + ((1 - K.catchCont) * (dd - 0.5)) / (K.contR - 0.5) : 1;
          let pi =
            dd < (nd.drop ? K.intRD : K.intR) && inB({ x: th.lx, y: th.ly }, nd)
              ? (K.intBase +
                  K.intHands * nd.r.hands +
                  (dd < dr ? K.intFirst : 0) +
                  (nd.drop ? K.intDrop : 0) +
                  (nd.air === 'phase' && th.ly < th.ay - 0.8 ? K.airShort : 0)) *
                (nd.air === 'beat' ? K.airBlind : 1) // wer nur den Receiver sieht, fängt kaum
              : 0;
          const k = R();
          ball.x = th.lx;
          ball.y = th.ly;
          near = nd.id;
          if (k < pi) {
            say(t, `INTERCEPTION durch ${nd.label}`);
            finish('int', 0, { by: nd.id, why: 'cover' });
            snap();
            break;
          }
          if (oob || k > pi + (1 - pi) * pc) {
            const why = oob ? 'oob' : dr > (qRate ? 1.1 : 0.9) ? 'overthrow' : dd < (qRate ? 1.3 : Math.max(1.3, K.contR)) ? 'pbu' : 'drop';
            say(
              t,
              {
                oob: 'Incomplete – im Aus',
                overthrow: 'Incomplete – Wurf ungenau',
                pbu: `Incomplete – ${nd.label} verteidigt`,
                drop: `Incomplete – ${r.label} lässt fallen`
              }[why]
            );
            finish('inc', 0, { why, by: why === 'pbu' ? nd.id : undefined });
            snap();
            break;
          }
          holder = r;
          phase = 'run';
          holderSince = t;
          r.gather = 0.2;
          r.dir = undefined;
          th.cy = r.y;
          for (const d of def) d.breakT2 = 0;
          say(t, `Catch ${r.label} bei ${r.y.toFixed(0)} yd`);
          if (r.y >= S.goal) {
            say(t, 'TOUCHDOWN');
            finish('gain', r.y);
            snap();
            break;
          }
          if (S.noRun && r.y < 0) {
            say(t, 'Pass überquert die Line of Scrimmage nicht – in der No-Run-Zone nicht erlaubt');
            finish('inc', 0, { why: 'norun' });
            snap();
            break;
          }
        }
      } else {
        ball.x = holder.x;
        ball.y = holder.y;
        ball.z = 1;
        if (holder.y >= S.goal) {
          say(t, 'TOUCHDOWN');
          finish('gain', holder.y);
          snap();
          break;
        }
        if (holder.x <= 0.1 || holder.x >= W - 0.1) {
          say(t, `Aus bei ${holder.y.toFixed(0)} yd`);
          finish('gain', holder.y);
          snap();
          break;
        }
        const d = tryPull(holder);
        if (d) {
          say(t, `Flag gezogen von ${d.label} – ${holder.y.toFixed(0)} yd`);
          finish('gain', holder.y);
          snap();
          break;
        }
      }
      snap();
    }
    if (!result) finish(phase === 'run' ? 'gain' : 'inc', holder ? holder.y : 0, { why: 'timeout' });
    /* Strafe Abschirmen: 5 yd vom Basic Spot, Down wird wiederholt (9-2-2). Die Defense nimmt an, was für die Offense schlechter ist */
    if (foul) {
      const back = Math.min(-foul.y + 5, S.yard / 2),
        pen = Object.assign({}, result, {
          type: 'pen',
          yards: -back,
          td: false,
          fd: false,
          success: false,
          safety: false,
          target: null,
          thrownAway: false,
          clock: false,
          by: foul.by,
          why: 'pen',
          pressure: false
        });
      if (points(pen) < points(result)) {
        say(t, `Strafe angenommen: ${back.toFixed(0)} yd zurück, Down wird wiederholt`);
        result = pen;
      } else say(t, 'Strafe abgelehnt, das Ergebnis ist für die Defense besser');
    }
    result.frames = frames;
    result.log = log;
    result.meta = record ? all.map(p => ({ id: p.id, label: p.label, side: p.side })) : null;
    result.call = call;
    result.miss = missed;
    result.rubs = rubs;
    result.foulRub = !!(foul && foul.rub);
    result.drop = result.type === 'int' && def.some(d => d.id === result.by && d.drop);
    result.defn = mixed ? defense.id : null;
    result.back2 = back2 ? react2 : null;
    result.run = phase === 'run' && !th && result.type !== 'pen';
    result.foul = foul ? foul.by : null;
    result.ant = !!(th && th.ant);
    result.scr = scrT != null;
    result.esc = escT != null;
    result.lv = levels.map(p => ({ id: p.id, sm: p.sm, y: p.lv }));
    result.done = done;
    result.skip = skip;
    result.errs = errs;
    result.qerrs = qerrs;
    result.mv = moves ? mvs : null;
    result.zsh = zsh;
    result.yac = th && th.cy !== undefined && result.type === 'gain' ? result.yards - Math.min(th.cy, S.goal) : 0;
    return result;
  }

  /* ---- Punktwert eines Ergebnisses: grob an erwartete Punkte angelehnt ---- */
  function points(r) {
    const S = r.S;
    if (r.type === 'illegal') return -2;
    if (r.type === 'pen') return S.tryP ? 0.3 * S.tryP : ((4 * r.yards) / 50) * (1 - 0.13 * (S.down - 1)) - 0.05; // gleiches Down von weiter hinten
    if (S.tryP) return r.td ? S.tryP : r.safety ? -1 : 0; // Try: 1 oder 2 Punkte, Safety 1 für den Gegner (8-1-1)
    if (r.td) return 6;
    if (r.type === 'int') return -3;
    if (r.safety) return -4;
    const ep = yard => 1.2 + 4 * (yard / 50);
    const y = r.yards,
      before = ep(S.yard) * (1 - 0.13 * (S.down - 1));
    if (r.fd) return ep(S.yard + y) - before;
    if (S.down >= 4) return -before - 0.8;
    const left = Math.max(1, S.need - y);
    return ep(S.yard + y) * (1 - 0.13 * S.down) * (1 - 0.006 * left) - before;
  }
  function emptyAgg() {
    return {
      n: 0,
      succ: 0,
      yards: 0,
      y2: 0,
      td: 0,
      fd: 0,
      int: 0,
      sack: 0,
      inc: 0,
      comp: 0,
      big: 0,
      att: 0,
      pts: 0,
      p2: 0,
      dfd: {},
      press: 0,
      illegal: 0,
      tt: 0,
      tgt: {},
      why: {},
      qb: 0,
      qbY: 0,
      qbI: 0,
      qkN: 0,
      qkY: 0,
      qkI: 0,
      qe: {},
      bust: 0,
      bustY: 0,
      bustS: 0,
      bMan: 0,
      bZone: 0,
      mvN: 0,
      mvB: 0,
      dmN: 0,
      dmB: 0,
      dmT: 0,
      pen: 0,
      runN: 0,
      runY: 0,
      runS: 0,
      lost: 0,
      skip: 0,
      passN: 0,
      passY: 0,
      passS: 0,
      pointsMap: [],
      best: null,
      worst: null,
      seeds: [],
      call: {},
      ok: []
    };
  }
  function addAgg(a, r) {
    const p = points(r);
    a.n++;
    a.pts += p;
    a.p2 += p * p;
    a.succ += r.success ? 1 : 0;
    a.yards += r.yards;
    a.y2 += r.yards * r.yards;
    a.td += r.td ? 1 : 0;
    a.fd += r.fd ? 1 : 0;
    a.press += r.pressure ? 1 : 0;
    if (r.type === 'illegal') a.illegal++;
    if (r.type === 'pen') {
      a.pen++;
      a.why.pen = (a.why.pen || 0) + 1;
    }
    if (r.mv) {
      a.mvN += r.mv.n;
      a.mvB += r.mv.b;
      a.dmN += r.mv.dn;
      a.dmB += r.mv.db;
      a.dmT += r.mv.dt;
    }
    if (r.skip && r.skip.length) a.skip++;
    if (r.errs && r.errs.length) {
      a.bust++;
      a.bustY += r.yards;
      a.bustS += r.success ? 1 : 0;
      if (r.errs.includes('man')) a.bMan++;
      if (r.errs.includes('zone')) a.bZone++;
    }
    if (r.qerrs && r.qerrs.length) {
      a.qb++;
      a.qbY += r.yards;
      a.qbI += r.type === 'int' ? 1 : 0;
      const k = r.qerrs[r.qerrs.length - 1],
        q = a.qe[k] || (a.qe[k] = { n: 0, y: 0, i: 0, c: 0 });
      q.n++;
      q.y += r.yards;
      q.i += r.type === 'int' ? 1 : 0;
      q.c += r.type === 'gain' ? 1 : 0;
    } else {
      a.qkN++;
      a.qkY += r.yards;
      a.qkI += r.type === 'int' ? 1 : 0;
    }
    if (r.type === 'lost') {
      a.lost++;
      a.why.pitch = (a.why.pitch || 0) + 1;
    }
    if (r.run) {
      a.runN++;
      a.runY += r.yards;
      a.runS += r.success ? 1 : 0;
    } else if (r.target) {
      a.passN++;
      a.passY += r.yards;
      a.passS += r.success ? 1 : 0;
    } else if (r.thrownAway) {
      a.passN++;
      a.att++;
      a.tt += r.t;
    } // Wegwerfer ist ein Passversuch
    if (r.type === 'int') a.int++;
    if (r.type === 'sack') {
      a.sack++;
      a.why.sack = (a.why.sack || 0) + 1;
    }
    if (r.type === 'inc') a.inc++;
    if (r.type === 'gain' && r.yards >= 15) a.big++;
    if (r.near) {
      const c = a.dfd[r.near] || (a.dfd[r.near] = { n: 0, c: 0, y: 0, int: 0, succ: 0 });
      c.n++;
      c.succ += r.success ? 1 : 0;
      if (r.type === 'gain') {
        c.c++;
        c.y += r.yards;
      }
      if (r.type === 'int') c.int++;
    }
    if (r.target) {
      const c = a.tgt[r.target] || (a.tgt[r.target] = { n: 0, c: 0, y: 0, open: 0, int: 0, succ: 0 });
      a.att++;
      a.tt += r.tThrow;
      c.n++;
      c.open += r.open ? 1 : 0;
      c.succ += r.success ? 1 : 0;
      if (r.type === 'gain') {
        c.c++;
        a.comp++;
        c.y += r.yards;
      }
      if (r.type === 'int') c.int++;
      if (a.pointsMap.length < 400)
        a.pointsMap.push([+r.at[0].toFixed(1), +r.at[1].toFixed(1), r.type === 'gain' ? 1 : r.type === 'int' ? 2 : 0]);
    }
    if (r.type === 'inc' || r.type === 'int') {
      const w = r.thrownAway ? 'throwaway' : r.type === 'int' ? 'int' : r.why || 'x';
      a.why[w] = (a.why[w] || 0) + 1;
    }
    if (!a.best || p > a.best.p || (p === a.best.p && r.yards > a.best.y)) a.best = { p, y: r.yards, seed: r.seed };
    if (!a.worst || p < a.worst.p) a.worst = { p, y: r.yards, seed: r.seed };
    if (r.call) {
      const c = a.call[r.call] || (a.call[r.call] = { n: 0, s: 0, y: 0, p: 0, cover0: 0, cover1: 0, one0: 0, one1: 0, two0: 0, two1: 0 });
      if (r.back2 && r.back2 !== 'norm') {
        c[r.back2 + '0']++;
        c[r.back2 + '1'] += r.success ? 1 : 0;
      }
      c.n++;
      c.s += r.success ? 1 : 0;
      c.y += r.yards;
      c.p += p;
    }
    if (a.seeds.length < 60) a.seeds.push([r.seed, p]);
    a.ok.push(r.success ? 1 : 0);
    return a;
  }
  /* Zufall des Versuchs i: überall derselbe, damit Varianten, Plays und Defenses unter gleichen Bedingungen verglichen werden */
  const seedOf = i => i * 7919 + 1;
  /* Zwei Teilläufe derselben Paarung zusammenzählen (b liegt im Zufall hinter a) */
  function addTo(a, b) {
    const sum = (x, y) => {
      for (const k in y) {
        const v = y[k];
        if (typeof v === 'number') x[k] = (x[k] || 0) + v;
        else if (v && !Array.isArray(v) && typeof v === 'object') sum((x[k] = x[k] || {}), v);
      }
    };
    const { best, worst, ...rest } = b;
    sum(a, rest);
    if (best && (!a.best || best.p > a.best.p || (best.p === a.best.p && best.y > a.best.y))) a.best = best;
    if (worst && (!a.worst || worst.p < a.worst.p)) a.worst = worst;
    a.seeds = a.seeds.concat(b.seeds).slice(0, 60);
    a.pointsMap = a.pointsMap.concat(b.pointsMap).slice(0, 400);
    a.ok = a.ok.concat(b.ok);
    return a;
  }
  /* Unschärfe (95 %): Quote, Yards und Unterschied zweier Fassungen mit gleichem Zufall */
  const ciP = a => (a.n ? Math.max(1.96 * Math.sqrt(((a.succ / a.n) * (1 - a.succ / a.n)) / a.n), 1 / a.n) : NaN);
  const ciY = a => (a.n ? 1.96 * Math.sqrt(Math.max(0, a.y2 / a.n - (a.yards / a.n) ** 2) / a.n) : NaN);
  /* Varianz des mittleren Punktwerts */
  const varP = a => (a.n > 1 ? Math.max(0, a.p2 / a.n - (a.pts / a.n) ** 2) / a.n : 0);
  function ciD(a, b) {
    const n = a.ok.length;
    if (!n || n !== b.ok.length) return Math.hypot(ciP(a), ciP(b));
    let s = 0,
      q = 0;
    for (let i = 0; i < n; i++) {
      const d = a.ok[i] - b.ok[i];
      s += d;
      q += d * d;
    }
    return Math.max(1.96 * Math.sqrt(Math.max(0, q / n - (s / n) ** 2) / n), 1 / n);
  }
  function merge(list, weights) {
    // gewichteter Mittelwert der Raten über mehrere Aggregate
    const o = { n: 0 };
    let w = 0;
    const keys = ['succ', 'yards', 'td', 'fd', 'int', 'sack', 'inc', 'comp', 'big', 'att', 'pts', 'press'];
    keys.forEach(k => (o[k] = 0));
    list.forEach((a, i) => {
      const g = weights ? weights[i] : 1;
      if (!a || !a.n || !g) return;
      w += g;
      o.n += a.n;
      keys.forEach(k => (o[k] += (g * a[k]) / a.n));
    });
    keys.forEach(k => (o[k] = w ? o[k] / w : 0));
    return o;
  }

  const API = {
    simulate,
    calls,
    lageOf,
    callW,
    pickCall,
    LAGE,
    ballPath,
    situation,
    points,
    emptyAgg,
    addAgg,
    addTo,
    merge,
    seedOf,
    ciP,
    ciY,
    ciD,
    varP,
    assignMan,
    vmaxOf,
    body,
    sprint,
    shuttle,
    RULES,
    W,
    EZ,
    FIELD,
    DT,
    clamp,
    DEFAULT_RATING
  };
  if (typeof module !== 'undefined') module.exports = API;
  root.Engine = API;
})(typeof self !== 'undefined' ? self : globalThis);
