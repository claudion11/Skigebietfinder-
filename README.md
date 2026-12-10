# Wochenend-Skigebiet-Finder

Zeigt auf einen Blick, in welches Skigebiet man am Samstag bzw. Sonntag
von München aus am besten fährt. Statische Seite, kein Server, kein Login.

## Lokal starten

```bash
npm start          # startet http://localhost:8080 (braucht nur Python 3)
npm test           # Tests der Bewertungslogik (Node 18+)
```

`http://localhost:8080/?demo` zeigt erfundene Daten – praktisch zum Testen
ohne Internet oder wenn das Open-Meteo-Tageslimit erreicht ist.

## Aufbau

```
index.html, styles.css     Oberfläche (mobile-first, eine Akzentfarbe)
config/resorts.json        Skigebiete: Koordinaten Tal/Gipfel, Höhe, Anfahrt, Snowcard
config/weights.json        Gewichtungen + Schwellenwerte des Scores
src/core/                  Logik ohne Oberfläche – läuft im Browser UND in Node
  dates.js                 Welches Datum ist "Samstag"/"Sonntag"?
  weather.js               Open-Meteo abfragen, Stundenwerte → Tageswerte
  scoring.js               Score 0–100 + Begründungstext
  recommend.js             Alles zusammen: Config rein → Empfehlung (JSON) raus
src/ui/app.js              Zeichnet die Empfehlung ins HTML
src/dev/demo-data.js       Erfundene Wetterdaten im Open-Meteo-Format
test/                      Tests (node --test)
```

### Datenfluss

1. `app.js` lädt die beiden JSON-Dateien.
2. `weather.js` fragt **eine** Open-Meteo-Anfrage für alle Punkte ab
   (je Gebiet Talstation + Gipfel, mit der jeweiligen Höhe).
3. `summarizeDay` macht aus Stundenwerten pro Tag:
   - Sonne, Wind, Temperatur **während der Skizeit** (Standard 9–16 Uhr)
   - Neuschnee = Schneefall der **24 h vor Liftbeginn**
   - Schneehöhe um 12 Uhr (Modellwert von Open-Meteo)
4. `scoring.js` bewertet jedes Gebiet (Werte vom **Gipfel**).
5. Die Oberfläche zeigt oben den Sieger je Tag, darunter das Ranking.

### So entsteht der Score

Jedes Kriterium wird auf 0…1 abgebildet (linear zwischen den Schwellen in
`weights.json`), dann gewichtet gemittelt und ×100 genommen:

| Kriterium  | 0 Punkte bei …                        | volle Punkte bei …       |
|------------|---------------------------------------|--------------------------|
| Wetter     | keine Sonne, Wind ≥ 60 km/h            | ≥ 6 h Sonne, Wind ≤ 20   |
| Neuschnee  | 0 cm                                  | ≥ 20 cm                  |
| Schneehöhe | ≤ 30 cm                               | ≥ 150 cm                 |
| Anfahrt    | ≥ 4 h                                 | ≤ 1 h                    |
| Snowcard   | gilt nicht (zusätzlich −20 Punkte)    | gilt                     |

Wetter = 60 % Sonne + 40 % Wind (Böen zählen mit), sehr starke Kälte zieht
bis zu 20 % ab.

## Selbst anpassen

- **Gewichtungen:** `config/weights.json` → `weights`. Müssen nicht 100
  ergeben, sie werden ins Verhältnis gesetzt.
- **Neues Skigebiet:** Eintrag in `config/resorts.json` kopieren, `id`,
  Koordinaten, Höhen, `travelMinutes` und `snowcardTirol` anpassen.
  Mit `"enabled": false` blendet man ein Gebiet aus.
- **Anderer Skipass:** Feld `snowcardTirol` je Gebiet auf `true`/`false`.

## Hosting

Das Repo ist öffentlich → **GitHub Pages** (kostenlos):
Settings → Pages → Source „Deploy from a branch“ → `main` / root.
Alternativ Cloudflare Pages oder Netlify (ebenfalls kostenlos, kein Build-Schritt nötig).

## Phase 2 (vorbereitet, noch nicht gebaut)

`buildRecommendation()` liefert reines JSON und läuft auch in Node 18+.
Geplant:

- **GitHub Action**, freitags 17 Uhr (cron, Zeitzone beachten):
  `node scripts/notify.js` → ruft `buildRecommendation()` auf →
  schickt Kurztext per **ntfy.sh** (`POST https://ntfy.sh/<geheimes-topic>`)
  aufs Handy.
- **Trend:** Die Action speichert das Ergebnis als
  `history/YYYY-WW.json` im Repo; die Seite vergleicht mit der Vorwoche.

## Datenquellen

- Wetter & Schneehöhe: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, kein Key)
- Lifte/Pisten: vorerst Link zur offiziellen Seite je Gebiet
