/* node tests/gleich.js <alte engine> <neue engine>: gleiche Seeds -> bitgleiche Abläufe? (nur für Umbauten ohne Wertänderung) */
const p = require('path'),
  A = require(p.resolve(process.argv[2])),
  _ = delete globalThis.Konst,
  B = require(p.resolve(process.argv[3])),
  D = require('../src/plays.js');
let n = 0,
  bad = 0;
for (const sit of [
  { yard: 5, down: 1 },
  { yard: 40, down: 4 },
  { yard: 46, down: 2 }
])
  for (const pl of D.plays)
    for (const d of D.defenses)
      for (const m of [true, false])
        for (const perfect of [false, true])
          for (let s = 0; s < 1; s++) {
            n++;
            const q = [{ ...pl, moves: m }, { ...d, perfect, level: s * 8 }, sit, null, s * 7919 + n, true];
            if (JSON.stringify(A.simulate(...q)) !== JSON.stringify(B.simulate(...q))) bad++;
          }
console.log(n, 'Abläufe, abweichend:', bad);
process.exitCode = bad ? 1 : 0;
