# Aufbau

`node build.js` fügt alles zu einer Datei zusammen (`Flag-Lab-5v5.html`) und legt die Fassung für die Webseite in `github-pages/` ab.

## Rechnen (`src/`, ohne Oberfläche, läuft auch in Node)

| Datei | Inhalt |
|---|---|
| `konstanten.js` | alle Stellwerte mit Beschreibung und Herkunft |
| `engine.js` | ein Spielzug: `simulate(play, defense, lage, kader, seed, aufzeichnen)`, dazu Zählen (`addAgg`) und Unschärfe (`ciP`) |
| `plays.js` | Beispiel-Plays und Defense-Vorlagen |
| `recog.js` | erkennt Routen in PDF-Skizzen |

In `simulate` stehen die Regeln nach Aufgabe, zum Finden am besten nach dem Namen suchen:

| Aufgabe | Funktionen |
|---|---|
| Bewegung | `steer`, `toPoint`, `steerIn`, `routeStep`, `carrierStep` |
| QB liest und wirft | `lookAt`, `evaluate`, `margin`, `predictCatch`, `doThrow` |
| Ballwechsel im Backfield | `stepLogic`, `flowLogic`, `exchange`, `deal`, `startRun` |
| Manndeckung | `manStep`, `manSwitches`, `banjoStep` |
| Zone | `zoneStep`, `deepStep`, `zoneHandoffs`, `zoneRules` |
| Blitz und Wegerecht | `rushStep`, `wayCheck`, `around` |
| Lauf stoppen | `contain`, `edgeStep`, `press`, `pursue`, `tryPull` |
| Scramble | `scramble` |

Gleicher Seed heißt gleicher Ablauf. Felder der Spieler stehen alle in `blank()`. Neue bitte dort ergänzen, sonst wird die Engine langsam.

## Oberfläche (`src/app/`)

Eine Datei je Bereich. Alle teilen sich einen Gültigkeitsbereich, die Nummer gibt die Reihenfolge vor. Dazu `index.html`, `style.css`, `help.html` und `rules.html`.

## Arbeiten

- Format: `npx prettier@3 --write src tests tools build.js`
- Tests: `node tests/<name>.js`, jede Datei beschreibt oben, was sie prüft. Die `ui-*`-Tests brauchen Playwright und vorher `node build.js`.
