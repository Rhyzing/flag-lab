/* Mitgelieferte Beispiel-Plays und Defenses (alle frei bearbeitbar) */
(function (root) {
  'use strict';
  const P = (id, x, y, route, read, o) =>
    Object.assign(
      {
        id,
        label: id,
        x,
        y,
        route: route.map(r => ({ x: r[0], y: r[1] })),
        read: read || 0,
        end: 'go',
        option: 'none',
        delay: 0,
        motion: null,
        note: ''
      },
      o || {}
    );
  const Q = o => P('Q', 12.5, -5, [], 0, Object.assign({ end: 'sit' }, o || {}));
  const sit = { end: 'sit' },
    sz = { option: 'sitzone' };
  const play = (id, name, tags, notes, players, o) =>
    Object.assign({ id, name, tags, notes, players, action: 'pass', actor: null, image: null }, o || {});
  const QB = (r, read) => P('Q', 12.5, -3.4, r, read, { end: r.length ? 'go' : 'sit' });
  const pitch = (to, t, opt) => ({ k: 'pitch', to, t, opt: !!opt }),
    hand = (to, opt) => ({ k: 'handoff', to, t: 0, opt: !!opt });
  const plays = [
    play(
      'p_mesh',
      'Mesh',
      'Man-Beater, kurz',
      'X und Y kreuzen eng (Schulter an Schulter, kein Block!). Gegen Zone im Fenster hinsetzen, gegen Man durchlaufen.',
      [
        Q(),
        P(
          'C',
          12.5,
          -0.5,
          [
            [12.5, 5],
            [12.5, 10]
          ],
          4,
          { end: 'sit', note: 'Setz dich hinter dem Mesh' }
        ),
        P(
          'X',
          3,
          -0.5,
          [
            [6, 4.5],
            [13, 5],
            [22, 5.5]
          ],
          1,
          sz
        ),
        P(
          'Y',
          20,
          -0.5,
          [
            [17, 3.7],
            [12, 4],
            [3, 4.5]
          ],
          2,
          sz
        ),
        P(
          'Z',
          23.5,
          -0.5,
          [
            [23, 9],
            [15, 19]
          ],
          3
        )
      ]
    ),
    play(
      'p_smash',
      'Smash Doppel',
      'Cover 2-Beater',
      'Hoch-tief auf den äußeren Verteidiger. Bleibt er tief → Hitch, kommt er hoch → Corner.',
      [
        Q(),
        P('C', 12.5, -0.5, [[12.5, 5]], 5, { end: 'sit' }),
        P(
          'X',
          2.5,
          -0.5,
          [
            [2.5, 6],
            [3, 5]
          ],
          2,
          sit
        ),
        P(
          'Y',
          7.5,
          -0.5,
          [
            [7.5, 7],
            [2, 13.5]
          ],
          1
        ),
        P(
          'Z',
          20.5,
          -0.5,
          [
            [20.5, 7],
            [14.5, 14]
          ],
          3
        )
      ]
    ),
    play(
      'p_flood',
      'Flood / Sail rechts',
      'Zone-Beater (3-stufig)',
      'Drei Ebenen rechts: tief, mittel, flach. Reihenfolge Sail → Flat → Go.',
      [
        Q({ route: [{ x: 15, y: -5.5 }] }),
        P(
          'C',
          12.5,
          -0.5,
          [
            [16, 1.5],
            [23.5, 3]
          ],
          2
        ),
        P(
          'X',
          3,
          -0.5,
          [
            [3, 8],
            [14, 13]
          ],
          4
        ),
        P(
          'Y',
          18,
          -0.5,
          [
            [18, 7.5],
            [24, 9.5]
          ],
          1
        ),
        P('Z', 22.5, -0.5, [[22.5, 22]], 3)
      ]
    ),
    play('p_verts', 'Four Verticals', 'Shot Play', 'Alle vertikal, Abstände halten. C liest Mitte offen/geschlossen.', [
      Q({ route: [{ x: 12.5, y: -6.5 }] }),
      P('C', 12.5, -0.5, [[12.5, 9]], 3, { option: 'choice', note: 'Choice: weg vom Hebel' }),
      P('X', 2, -0.5, [[2, 24]], 4),
      P('Y', 8, -0.5, [[8, 24]], 1),
      P('Z', 19, -0.5, [[18, 24]], 2)
    ]),
    play('p_ycross', 'Y-Cross', 'Allround', 'Y läuft unter den ersten, über den zweiten Verteidiger. Read: Cross → Post → Checkdown.', [
      Q(),
      P(
        'C',
        12.5,
        -0.5,
        [
          [9, 2],
          [2, 2.5]
        ],
        3
      ),
      P(
        'X',
        2.5,
        -0.5,
        [
          [2.5, 9],
          [9, 20]
        ],
        2
      ),
      P(
        'Y',
        7,
        -0.5,
        [
          [9, 6],
          [23, 13]
        ],
        1,
        sz
      ),
      P(
        'Z',
        21.5,
        -0.5,
        [
          [21.5, 7],
          [20.5, 6]
        ],
        4,
        sit
      )
    ]),
    play('p_slantflat', 'Slant-Flat Doppel', 'Quick Game', 'Schnell raus mit dem Ball, vor dem Rush. Außen Slant, innen Flat.', [
      Q(),
      P('C', 12.5, -0.5, [[12.5, 7]], 4, sit),
      P(
        'X',
        3,
        -0.5,
        [
          [3, 3],
          [12, 9]
        ],
        1
      ),
      P(
        'Y',
        7,
        -0.5,
        [
          [3, 2],
          [1, 3]
        ],
        2
      ),
      P(
        'Z',
        22,
        -0.5,
        [
          [22, 3],
          [13, 11]
        ],
        3
      )
    ]),
    play('p_stick', 'Stick Trips', 'Quick Game, Zone', 'Trips rechts. Y Stick bei 5, C in die Flat, Z zieht die Seite tief leer.', [
      Q(),
      P(
        'C',
        12.5,
        -0.5,
        [
          [10, 2],
          [3, 3]
        ],
        4
      ),
      P(
        'X',
        16,
        -0.5,
        [
          [22, 1.5],
          [24, 3]
        ],
        2
      ),
      P('Y', 19, -0.5, [[19, 5.5]], 1, { option: 'choice', note: 'Choice bei 5' }),
      P('Z', 22.5, -0.5, [[22.5, 20]], 3)
    ]),
    play('p_drive', 'Drive / Levels', 'Man & Zone', 'Flacher Drag darunter, Dig dahinter: Linebacker hoch-tief lesen.', [
      Q(),
      P(
        'C',
        12.5,
        -0.5,
        [
          [12.5, 8],
          [7, 17]
        ],
        3
      ),
      P(
        'X',
        2.5,
        -0.5,
        [
          [5, 2.5],
          [22, 3.5]
        ],
        1,
        sz
      ),
      P(
        'Y',
        7,
        -0.5,
        [
          [7, 7.5],
          [21, 8]
        ],
        2,
        sz
      ),
      P('Z', 22, -0.5, [[22, 20]], 4)
    ]),
    play('p_postwheel', 'Post-Wheel', 'Shot vs Man', 'X zieht die Ecke mit dem Post nach innen, Y läuft die Wheel dahinter frei.', [
      Q({ route: [{ x: 11, y: -6.5 }] }),
      P(
        'C',
        12.5,
        -0.5,
        [
          [17, 5],
          [23, 6]
        ],
        3
      ),
      P(
        'X',
        3,
        -0.5,
        [
          [3, 6],
          [12, 17]
        ],
        2
      ),
      P(
        'Y',
        7,
        -0.5,
        [
          [2.5, 2],
          [1.7, 6],
          [1.7, 22]
        ],
        1
      ),
      P(
        'Z',
        21,
        -0.5,
        [
          [21, 6.5],
          [20, 5.5]
        ],
        4,
        sit
      )
    ]),
    play('p_choice', 'Center Choice', '3rd/4th & kurz', 'Alle räumen, C gewinnt sein 1-gegen-1 in der Mitte.', [
      Q(),
      P('C', 12.5, -0.5, [[12.5, 5.5]], 1, { option: 'choice', note: '1. Read, Choice bei 5: weg vom Hebel' }),
      P('X', 3, -0.5, [[3, 20]], 3),
      P(
        'Y',
        7,
        -0.5,
        [
          [5, 5],
          [1.5, 8]
        ],
        2
      ),
      P(
        'Z',
        22,
        -0.5,
        [
          [22, 9],
          [16, 19]
        ],
        4
      )
    ]),
    play(
      'p_jet',
      'Jet Sweep',
      'Lauf',
      'Y in Motion, Handoff vor dem QB, außen um die Ecke. Nicht in der No-Run-Zone vor der Goalline!',
      [
        Q(),
        P('C', 12.5, -0.5, [[8, 8]], 0),
        P('X', 3, -0.5, [[8, 14]], 0),
        P(
          'Y',
          4.5,
          -4,
          [
            [12.5, -4],
            [19, -2.5],
            [23.5, 2]
          ],
          0,
          { motion: { x: 9, y: -4 }, x: 2 }
        ),
        P('Z', 22, -0.5, [[16, 12]], 0)
      ],
      { action: 'run', actor: 'Y' }
    ),
    play(
      'p_jetpa',
      'Jet Fake – Leak',
      'Play-Action',
      'Sieht aus wie der Jet Sweep. C blockt nicht, sondern sickert tief durch.',
      [
        Q({ route: [{ x: 11, y: -6 }] }),
        P(
          'C',
          12.5,
          -0.5,
          [
            [10, 4],
            [7, 18]
          ],
          1
        ),
        P(
          'X',
          3,
          -0.5,
          [
            [3, 9],
            [17, 14]
          ],
          2
        ),
        P(
          'Y',
          2,
          -4,
          [
            [12.5, -4],
            [20, -2],
            [23.5, 3]
          ],
          3,
          { motion: { x: 9, y: -4 } }
        ),
        P('Z', 22, -0.5, [[22, 20]], 4)
      ],
      { action: 'fake', actor: 'Y' }
    ),
    play(
      'p_reversepass',
      'Jet Pass zurück zum QB',
      'Trick',
      'Handoff an Y, Y wirft. QB sickert auf der Gegenseite heraus.',
      [
        Q({
          route: [
            { x: 7, y: -3 },
            { x: 2.5, y: 8 }
          ],
          read: 2,
          end: 'go'
        }),
        P(
          'C',
          12.5,
          -0.5,
          [
            [14, 6],
            [20, 7]
          ],
          3
        ),
        P(
          'X',
          3,
          -0.5,
          [
            [3, 6],
            [15, 16]
          ],
          4
        ),
        P(
          'Y',
          2,
          -4,
          [
            [12.5, -4],
            [17, -5]
          ],
          0,
          { motion: { x: 9, y: -4 } }
        ),
        P(
          'Z',
          22,
          -0.5,
          [
            [22, 6],
            [21, 8],
            [22.5, 22]
          ],
          1
        )
      ],
      { action: 'handoffpass', actor: 'Y' }
    ),
    play(
      'p_swingpass',
      'Swing-Doppelpass',
      'Rückwärtspass, dann tief',
      'Schneller Rückwärtspass nach außen. Kommen die Verteidiger hoch, wirft Y tief. QB sickert auf der Gegenseite heraus.',
      [
        QB(
          [
            [9, -3],
            [3, 5]
          ],
          3
        ),
        P(
          'C',
          12.5,
          -0.5,
          [
            [9, 5],
            [3, 9]
          ],
          4
        ),
        P(
          'X',
          3,
          -0.5,
          [
            [3, 7],
            [11, 18]
          ],
          2
        ),
        P(
          'Y',
          17,
          -2.5,
          [
            [20, -4.4],
            [21.5, -4.2]
          ],
          0,
          sit
        ),
        P(
          'Z',
          23,
          -0.5,
          [
            [23, 4],
            [21, 6],
            [22, 22]
          ],
          1
        )
      ],
      { steps: [pitch('Y', 0.3)], fin: 'pass' }
    ),
    play(
      'p_speedopt',
      'Speed Option',
      'Run Option',
      'Handoff an Y, der die Ecke angreift. Kommt der Verteidiger auf Y, Pitch zurück an Z. Bleibt er bei Z, behält Y den Ball. Pitch nur vor der Line of Scrimmage!',
      [
        QB([]),
        P('C', 12.5, -0.5, [[8, 9]], 0),
        P('X', 3, -0.5, [[11, 15]], 0),
        P(
          'Y',
          7,
          -3.4,
          [
            [12.5, -3],
            [17, -1.8],
            [19, 2]
          ],
          0
        ),
        P(
          'Z',
          18.5,
          -2.2,
          [
            [20.5, -4],
            [22.3, -3.9],
            [23.5, 3]
          ],
          0,
          { delay: 0.4 }
        )
      ],
      { steps: [hand('Y'), pitch('Z', 0.3, true)], fin: 'run' }
    ),
    play(
      'p_rpo',
      'Jet-RPO Slant',
      'Read Option, Lauf oder Pass',
      'QB liest den flachen Verteidiger auf der Handoff-Seite. Laufweg offen: geben. Sonst ziehen und Slant werfen.',
      [
        QB([]),
        P('C', 12.5, -0.5, [[12.5, 6]], 3, sit),
        P(
          'X',
          3,
          -0.5,
          [
            [3, 3],
            [11, 9]
          ],
          1
        ),
        P(
          'Y',
          7,
          -3.4,
          [
            [12.5, -3],
            [18.5, -2.4],
            [23, 2]
          ],
          4
        ),
        P(
          'Z',
          22,
          -0.5,
          [
            [22, 6.5],
            [21, 6]
          ],
          2,
          sit
        )
      ],
      { steps: [hand('Y', true)], fin: 'run' }
    ),
    play(
      'p_throwback',
      'Throwback QB-Option',
      'Zwei Rückwärtspässe',
      'Pitch nach rechts, die Defense verschiebt mit, Rückwärtspass zurück zum QB. Er darf jetzt laufen oder werfen.',
      [
        QB(
          [
            [9.5, -4.7],
            [6.5, -4.7],
            [3.5, 3]
          ],
          0
        ),
        P(
          'C',
          12.5,
          -0.5,
          [
            [16, 5],
            [21, 6]
          ],
          3
        ),
        P(
          'X',
          3,
          -0.5,
          [
            [3, 6],
            [2, 17]
          ],
          1
        ),
        P(
          'Y',
          8,
          -0.5,
          [
            [8, 5],
            [7, 6]
          ],
          2,
          sit
        ),
        P('Z', 17, -2.5, [[18.5, -3.9]], 0, sit)
      ],
      { steps: [pitch('Z', 0.2), pitch('Q', 0.35)], fin: 'option' }
    ),
    play(
      'p_sweepopt',
      'Sweep-Option Lauf/Pass',
      'Lauf-Pass-Option',
      'Pitch an Y in Bewegung. Y greift die Ecke an: Kommt der flache Verteidiger hoch, Wurf dahinter auf Z oder C. Bleibt er tief, laufen.',
      [
        QB([]),
        P(
          'C',
          12.5,
          -0.5,
          [
            [16, 4],
            [22, 6]
          ],
          2
        ),
        P(
          'X',
          3,
          -0.5,
          [
            [6, 8],
            [16, 13]
          ],
          3
        ),
        P(
          'Y',
          11,
          -4.6,
          [
            [17, -4],
            [21, -2],
            [23, 3]
          ],
          0
        ),
        P(
          'Z',
          21,
          -0.5,
          [
            [21, 8],
            [24, 12]
          ],
          1
        )
      ],
      { steps: [pitch('Y', 0.2)], fin: 'option' }
    ),
    play(
      'p_reverse',
      'Reverse',
      'Lauf gegen die Bewegung',
      'Handoff an Y nach rechts, zweiter Handoff an Z zurück nach links. X und C räumen die linke Seite.',
      [
        QB([]),
        P('C', 12.5, -0.5, [[17, 9]], 0),
        P('X', 4, -0.5, [[12, 13]], 0),
        P(
          'Y',
          6,
          -3.6,
          [
            [12.5, -3],
            [17, -3.6],
            [20, 6]
          ],
          0
        ),
        P(
          'Z',
          22.5,
          -3.8,
          [
            [15.5, -4.2],
            [6, -3],
            [2.5, 3]
          ],
          0,
          { delay: 0.35 }
        )
      ],
      { steps: [hand('Y'), hand('Z')], fin: 'run' }
    )
  ];
  plays.forEach(p => {
    const b = root.Engine ? root.Engine.ballPath(p) : null;
    if (b) {
      p.steps = b.steps;
      p.fin = b.fin;
    }
    delete p.action;
    delete p.actor;
  });
  const D = (id, x, y, job, o) =>
    Object.assign({ id, label: id, x, y, job, target: 'auto', lev: 'in', align: true, delay: 0, zone: null, note: '' }, o || {});
  const Z = (x, y, rx, ry) => ({ zone: { x, y, rx, ry } });
  const def = (id, name, notes, players) => ({ id, name, notes, players, weight: 1, image: null });
  /* Wie oft der Gegner die Defense in welcher Lage spielt, 0–5. Annahme: kurz und an der Goalline enger und mit Mann, bei langen Downs tiefer */
  const CL = (norm, short, long, goal) => ({ norm, short, long, goal }),
    CALLS = {
      v_c0: CL(2, 3, 1, 4),
      v_c1: CL(2, 3, 1, 3),
      v_c3: CL(2, 1, 3, 1),
      v_c4: CL(1, 0, 3, 0),
      v_c2o: CL(2, 2, 2, 1),
      v_c2i: CL(2, 2, 2, 2),
      v_c2h: CL(2, 2, 2, 1),
      v_c2l: CL(2, 2, 2, 1)
    };
  const across = (id, name, notes, jobs, o, bx = 12.5) =>
    Object.assign(
      def(
        id,
        name,
        notes,
        [D('B', bx, 7.3, 'rush')].concat(
          jobs.map((j, i) =>
            D(['CL', 'SL', 'SR', 'CR'][i], [3.5, 9, 16, 21.5][i], 6, j[0] === 'man' ? 'man' : 'zone', j[0] === 'man' ? {} : Z(...j))
          )
        )
      ),
      { shell: true, fakeB: true, dd: true, match: true, banjo: true, calls: CALLS[id] },
      o || {}
    );
  const defenses = [
    def('d_c0', 'Cover 0 Man + Rush', '4x Mann, 1 Rusher, keine Hilfe tief.', [
      D('B', 14.5, 7, 'rush'),
      D('CL', 3, 5, 'man'),
      D('CR', 22, 5, 'man'),
      D('SL', 8, 5, 'man'),
      D('SR', 17, 5, 'man')
    ]),
    def('d_c1', 'Cover 1 Man (kein Rush)', '4x Mann, Free Safety tief. QB hat Zeit.', [
      D('F', 12.5, 13, 'zone', Z(12.5, 15, 11, 6)),
      D('CL', 3, 4.5, 'man'),
      D('CR', 22, 4.5, 'man'),
      D('SL', 8, 4.5, 'man'),
      D('SR', 17, 4.5, 'man')
    ]),
    def('d_22', 'Zone 2-2 + Rush (Cover 2)', '2 flach, 2 tief, 1 Rusher.', [
      D('B', 14.5, 7, 'rush'),
      D('CL', 6, 5, 'zone', Z(6, 5.5, 6.5, 4.5)),
      D('CR', 19, 5, 'zone', Z(19, 5.5, 6.5, 4.5)),
      D('SL', 7, 11, 'zone', Z(6.3, 14, 6.5, 5.5)),
      D('SR', 18, 11, 'zone', Z(18.7, 14, 6.5, 5.5))
    ]),
    def('d_13', 'Zone 1-3 + Rush (Cover 3)', '1 Hook-Spieler flach, 3 tiefe Drittel, 1 Rusher.', [
      D('B', 14.5, 7, 'rush'),
      D('M', 12.5, 5, 'zone', Z(12.5, 5.5, 8, 4.5)),
      D('CL', 4, 8, 'zone', Z(4.2, 12, 4.5, 7)),
      D('CR', 21, 8, 'zone', Z(20.8, 12, 4.5, 7)),
      D('F', 12.5, 12, 'zone', Z(12.5, 15, 5, 5.5))
    ]),
    def('d_31', 'Zone 3-1 + Rush', '3 flach, 1 tief, 1 Rusher. Stark gegen das kurze Spiel.', [
      D('B', 14.5, 7, 'rush'),
      D('CL', 4, 5, 'zone', Z(4.2, 6, 4.8, 5)),
      D('M', 12.5, 6, 'zone', Z(12.5, 6.5, 4.8, 5)),
      D('CR', 21, 5, 'zone', Z(20.8, 6, 4.8, 5)),
      D('F', 12.5, 13, 'zone', Z(12.5, 15, 11, 6))
    ]),
    def('d_32', 'Zone 3-2 (kein Rush)', '3 flach, 2 tief, alle in Coverage.', [
      D('CL', 4, 5, 'zone', Z(4.2, 5.5, 4.8, 4.5)),
      D('M', 12.5, 6, 'zone', Z(12.5, 6.5, 4.8, 4.5)),
      D('CR', 21, 5, 'zone', Z(20.8, 5.5, 4.8, 4.5)),
      D('SL', 7, 12, 'zone', Z(6.3, 15, 6.5, 6)),
      D('SR', 18, 12, 'zone', Z(18.7, 15, 6.5, 6))
    ]),
    def('d_dbl', 'Double Rush + 3 Zone', '2 Rusher, 1 flach, 2 tief. Hohes Risiko.', [
      D('B', 15.5, 7, 'rush'),
      D('W', 9.5, 7, 'rush'),
      D('M', 12.5, 5, 'zone', Z(12.5, 5, 9, 4.5)),
      D('SL', 6, 9, 'zone', Z(6.3, 11, 6.5, 6)),
      D('SR', 19, 9, 'zone', Z(18.7, 11, 6.5, 6))
    ]),
    def('d_match', 'Man außen, Zone innen + Rush', 'Corner in Mann, Mitte kurz und tief in Zone, 1 Rusher.', [
      D('B', 14.5, 7, 'rush'),
      D('CL', 3, 5, 'man', { target: '#1' }),
      D('CR', 22, 5, 'man', { target: '#4' }),
      D('M', 12.5, 5, 'zone', Z(12.5, 5.5, 7, 4.5)),
      D('F', 12.5, 12, 'zone', Z(12.5, 14, 8, 6))
    ]),
    /* Vorlagen: ein Blitzer, vier in einer Reihe, Rotation erst beim Snap */
    across(
      'v_c0',
      'C0 Off-Man + Blitz',
      '4x Mann mit 5–7 yd Abstand, keine Hilfe tief. Der Blitzer muss ankommen.',
      [['man'], ['man'], ['man'], ['man']],
      { offMan: true }
    ),
    across('v_c1', 'C1 Zone + Blitz', 'Einer tief in der Mitte, drei flache Zonen. Rotation beim Snap.', [
      [4.2, 6, 4.8, 5],
      [12.5, 6.5, 4.8, 5],
      [12.5, 15, 11, 6],
      [20.8, 6, 4.8, 5]
    ]),
    across('v_c3', 'C3 + Blitz', 'Drei tiefe Drittel, einer kurz in der Mitte. Schwachstelle: flach außen.', [
      [4.2, 12, 4.5, 7],
      [12.5, 15, 5, 5.5],
      [12.5, 5.5, 8, 4.5],
      [20.8, 12, 4.5, 7]
    ]),
    across('v_c4', 'C4 + Blitz', 'Vier tiefe Viertel, kurz ist alles offen. Für lange Downs.', [
      [3.2, 12, 3.4, 7],
      [9.4, 13, 3.4, 6.5],
      [15.6, 13, 3.4, 6.5],
      [21.8, 12, 3.4, 7]
    ]),
    across('v_c2o', 'C2 Outside Deep + Blitz', 'Die beiden Äußeren fallen in die tiefen Hälften, die Inneren spielen flach.', [
      [6.3, 14, 6.5, 5.5],
      [6, 5.5, 6.5, 4.5],
      [19, 5.5, 6.5, 4.5],
      [18.7, 14, 6.5, 5.5]
    ]),
    across('v_c2i', 'C2 Inside Deep + Blitz', 'Die beiden Inneren fallen in die tiefen Hälften, die Äußeren spielen flach.', [
      [6, 5.5, 6.5, 4.5],
      [6.3, 14, 6.5, 5.5],
      [18.7, 14, 6.5, 5.5],
      [19, 5.5, 6.5, 4.5]
    ]),
    across(
      'v_c2h',
      'C2 Heavy + Blitz',
      'Von der Strong Side aus: flach, tief, flach, tief. Der Weak-Side-Spieler außen fällt also tief. Gezeichnet: Strong Side rechts.',
      [
        [6.3, 14, 6.5, 5.5],
        [6, 5.5, 6.5, 4.5],
        [18.7, 14, 6.5, 5.5],
        [19, 5.5, 6.5, 4.5]
      ],
      { rot: 'heavy' },
      14
    ),
    across(
      'v_c2l',
      'C2 Light + Blitz',
      'Von der Strong Side aus: tief, flach, tief, flach. Der Weak-Side-Spieler außen bleibt also flach. Gezeichnet: Strong Side rechts.',
      [
        [6, 5.5, 6.5, 4.5],
        [6.3, 14, 6.5, 5.5],
        [19, 5.5, 6.5, 4.5],
        [18.7, 14, 6.5, 5.5]
      ],
      { rot: 'light' },
      14
    )
  ];
  const API = { plays, defenses };
  if (typeof module !== 'undefined') module.exports = API;
  root.Defaults = API;
})(typeof self !== 'undefined' ? self : globalThis);
