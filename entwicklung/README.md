# Entwicklung

Quelltext, Tests und Messwerkzeuge zu Flag Lab 5v5. Die App im Hauptordner entsteht daraus.

```
node build.js                 # baut Flag-Lab-5v5.html und github-pages/
node tests/basis.js           # ein Test, alle liegen in tests/
node tools/sensitivitaet.js aus.json 40 - rushPace,biteAgg   # Konstanten ±20 %, welche Play-Rangfolgen kippen
node tools/drives.js - 4000   # ganze Drives als Plausibilitätsprobe
```

- Die `ui-*`-Tests brauchen Playwright mit Chromium und einen vorherigen Lauf von `build.js`.
- Alle Stellwerte stehen in `src/konstanten.js`, samt Herkunft. „Annahme“ heißt: nicht gemessen.
- Bitte keine Playbooks, Gegnerdaten oder Auswertungen hier ablegen.
- Wie der Code gegliedert ist, steht in `AUFBAU.md`.
