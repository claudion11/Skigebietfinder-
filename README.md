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
index.html, styles.css     Oberfläche im iOS-/macOS-Stil (eine Akzentfarbe, hell/dunkel)
manifest.webmanifest, sw.js  Web-App fürs iPhone: Vollbild, Icon, offline
assets/icons/              App-Icons · assets/photos/  Fotos der Gebiete (Wikimedia Commons)
config/resorts.json        Skigebiete: Koordinaten Tal/Gipfel, Höhe, Anfahrt, Snowcard
config/weights.json        Gewichtungen + Schwellenwerte des Scores
src/core/                  Logik ohne Oberfläche – läuft im Browser UND in Node
  dates.js                 Welches Datum ist "Samstag"/"Sonntag"?
  weather.js               Open-Meteo abfragen, Stundenwerte → Tageswerte
  stations.js              Gemessene Schneehöhen der Tiroler Messstationen
  avalanche.js             Lawinenwarnstufe (lawinen.report), nur zur Info
  scoring.js               Score 0–100, Punkte je Kriterium, Begründung
  recommend.js             Alles zusammen: Config rein → Empfehlung (JSON) raus
  trend.js                 Vergleich mit der Vorwoche (liest history/)
  message.js               Text der Freitags-Benachrichtigung
scripts/notify.js          Freitags-Job: berechnen, per ntfy senden, speichern
.github/workflows/         GitHub Action, die notify.js freitags startet
history/                   Gespeicherte Empfehlungen (schreibt der Job selbst)
src/ui/app.js              Steuerung: Daten laden, Zustand, iPhone- oder Mac-Layout
src/ui/views.js            HTML-Bausteine (Karten, Zeilen, Detailansicht, Erklärung)
src/ui/sheet.js            Bottom Sheet mit Wisch-Gesten (iPhone)
src/ui/gestures.js         Ziehen zum Aktualisieren, Wischen zwischen Sa/So
src/ui/spring.js           Feder-Animation nach Apple (Dämpfung + Reaktionszeit)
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
4. Parallel holt `stations.js` die **gemessenen** Schneehöhen der
   Messstationen des Lawinenwarndiensts Tirol. Welche Station zu welchem
   Gebiet gehört, steht in `resorts.json` → `snowStations`. Für die
   Bewertung zählt der Messwert am Berg; fehlt er, der Modellwert.
   Sind die Stationen nicht erreichbar, läuft die App trotzdem weiter.
5. `scoring.js` bewertet jedes Gebiet (Werte vom **Gipfel**).
6. Die Oberfläche zeigt oben den Sieger je Tag, darunter das Ranking.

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

## Bedienung & Aufbau der Oberfläche

**iPhone** (als App vom Homescreen: Safari → Teilen → „Zum Home-Bildschirm“)
- Großer Titel, der beim Scrollen in eine durchscheinende Titelleiste übergeht.
- Oben die Empfehlungen für Sa und So als Foto-Karten (seitlich wischbar).
- Ranking als gruppierte Liste. Tippen öffnet die Details als **Sheet**:
  folgt dem Finger, lässt sich mit Schwung nach unten wegwischen, jederzeit
  wieder greifen; am oberen Rand federt es (Gummiband).
- Über die Liste nach links/rechts wischen wechselt zwischen Sa und So.
- Ganz oben herunterziehen lädt neue Daten.
- Offline: Die App startet auch ohne Netz und zeigt den letzten Stand.

**Mac / großer Bildschirm** (ab 900 px Breite): Seitenleiste mit
Empfehlungen und Ranking links, Details rechts – wie in macOS-Apps.

**Bewegung:** Alle Animationen sind Federn (`src/ui/spring.js`) mit Apples
Parametern *damping* (1 = ohne Nachfedern) und *response* (Sekunden).
Nachfedern gibt es nur nach einem schnellen Wisch. Ist am Gerät
„Bewegung reduzieren“ an, entfallen die Federwege; bei „Transparenz
reduzieren“ werden Glas-Flächen deckend.

**Fotos:** frei lizenziert von Wikimedia Commons, Fotograf und Lizenz stehen
in `resorts.json` → `photo` und in der App unter „Datenquellen & Fotos“.
Für Ehrwald und St. Johann gab es kein passendes Winterfoto – dort steht eine
gezeichnete Bergsilhouette.

## Selbst anpassen

- **Gewichtungen:** `config/weights.json` → `weights`. Müssen nicht 100
  ergeben, sie werden ins Verhältnis gesetzt.
- **Neues Skigebiet:** Eintrag in `config/resorts.json` kopieren, `id`,
  Koordinaten, Höhen, `travelMinutes` und `snowcardTirol` anpassen.
  Mit `"enabled": false` blendet man ein Gebiet aus.
- **Anderer Skipass:** Feld `snowcardTirol` je Gebiet auf `true`/`false`.

## Hosting: GitHub Pages (kostenlos)

Einmalig im Repo auf GitHub: **Settings → Pages → Build and deployment →
Source „Deploy from a branch“ → Branch `claude/weekend-ski-finder-p4d4x3`,
Ordner `/ (root)` → Save.** Nach 1–2 Minuten ist die Seite unter
`https://claudion11.github.io/Skigebietfinder-/` erreichbar und
aktualisiert sich bei jedem Push von selbst.

Die Datei `.nojekyll` sorgt dafür, dass GitHub die Dateien unverändert
ausliefert.

## Phase 2: Freitags-Push per ntfy

Jeden Freitag um 17 Uhr startet GitHub die Action `Freitags-Push`
(`.github/workflows/friday-push.yml`). Sie

1. führt `node scripts/notify.js` aus – dieselbe Logik wie die Webseite,
2. schickt die Empfehlung an dein ntfy-Topic (Titel, Sieger je Tag mit
   Begründung, Zweitplatzierter, Sieger der Vorwoche, Link zur Seite),
3. speichert das Ergebnis als `history/<datum>.json` und committet es.
   Die Webseite zeigt daraus den Vergleich mit der Vorwoche (▲/▼ am Score).

Einrichtung (einmalig): ntfy-App installieren, ein geheimes Topic
abonnieren und denselben Namen auf GitHub als Secret `NTFY_TOPIC`
hinterlegen (Settings → Secrets and variables → Actions). Testen über
Actions → Freitags-Push → Run workflow.

Lokal ausprobieren ohne zu senden:

```bash
node scripts/notify.js --dry-run          # echte Daten
node scripts/notify.js --dry-run --demo   # erfundene Daten
```

## Datenquellen

- Wetter & Schneehöhe (Modell): [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, kein Key)
- Schneehöhe gemessen: „Wetterstationsdaten Tirol“, Land Tirol –
  Lawinenwarndienst, CC BY 4.0 (data.gv.at). GeoJSON, ca. alle 10 Minuten
  aktualisiert, mit CORS-Freigabe → direkt im Browser nutzbar.
- Lawinenwarnstufe: lawinen.report (Euregio Tirol–Südtirol–Trentino),
  CC BY 4.0. Bayerische Gebiete sind dort nicht enthalten.
- Pistenkilometer, Lifte, Tageskartenpreis: Richtwerte in `resorts.json`
  → `info`, ohne Gewähr – bitte selbst aktualisieren.
- Lifte/Pisten: Link zur offiziellen Seite je Gebiet. Optional
  `bergfexUrl` in `resorts.json` für einen Bergfex-Link. **Kein Scraping**:
  Bergfex blockiert automatische Abrufe (Bot-Schutz) und bietet keine
  offene Schnittstelle.
