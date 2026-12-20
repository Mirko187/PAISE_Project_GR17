# Teststrategie, Testumfang und Qualitätsmetriken

Dieses Dokument beschreibt die Teststrategie für den MVP, die Rückverfolgbarkeit auf die Anforderungen aus Phase 1, den Einsatz von AI bei der Testentwicklung sowie die erhobenen Qualitätsmetriken. Der systematische AI-Code-Review und die durchgeführten Korrekturen sind in [`docs/code-review.md`](code-review.md) dokumentiert.

## 1. Teststrategie

Die Teststrategie trennt zustandsfreie Fachlogik von Schnittstellen- und Systemverhalten entlang der Modulgrenzen aus [ADR-0001](adr/0001-modularer-monolith.md):

| Ebene | Gegenstand | Werkzeuge | Ausführung |
| --- | --- | --- | --- |
| **Unit-Tests** | Reine Fach- und Validierungslogik ohne Datenbank oder HTTP (`src/priority.ts`, `src/rooms.ts`, `src/validation.ts`, `src/problem.ts`) | Node.js `node:test`, `node:assert/strict` | `npm test` |
| **Integrationstests** | Zusammenspiel von Express-Routen, EJS-Templates, Better Auth, PostgreSQL-Transaktionen und SMTP (Mailpit) | `node:test`, `pg`, `fetch`, Mailpit-API | `npm run test:integration` |
| **UI-, Persistenz- & Lastprüfung** | Darstellung bei Desktop und Smartphone, Datenerhalt nach Neustart/Restore, Antwortzeiten (NFA-05) | `playwright-core`, Docker Compose, `pg_dump`/`pg_restore`, `scripts/benchmark.mjs` | `BROWSER_EXECUTABLE=... npm run test:integration`, `npm run benchmark` |

Zustandsfreie Regeln (Priorisierung, Punkte, Raumzuordnung, Eingabevalidierung, Open-Redirect-Schutz) werden isoliert und deterministisch per Unit-Test geprüft. Routen, SQL-Constraints, `FOR UPDATE`-Sperren, Session-Handling und E-Mail-Flows werden gegen die echte lokale PostgreSQL-17-Datenbank und Mailpit integriert getestet.

**Reproduzierbarkeit:** Jeder Integrationstest erzeugt über `randomUUID()` isolierte Testkonten, Haushalte und Aufgaben. `requireLocalFixtures()` stellt sicher, dass Tests ausschließlich gegen lokale Dienste laufen.

## 2. Rückverfolgbarkeit auf Anforderungen (Phase 1)

| Anforderung | Abdeckung | Geprüfte Erfolgs-, Fehler- und Grenzfälle |
| --- | --- | --- |
| **US-01–US-03, FA-01, FA-02** (Aufgaben verwalten) | `tests/validation.test.ts`, `tests/integration.test.ts` (Tests 1, 2, 4) | Erstellen, Bearbeiten, Soft-Delete; Whitespace-Trimming; Ablehnung leerer Titel (`"   "`), Überlänge (> 150 / > 2000 Zeichen), `effort_minutes` (`0`, `-5`, `12.5`, Int32-Overflow) und `exertion` (`0`, `6`) mit HTTP `400` |
| **US-04, FA-03** (Fälligkeit) | `tests/priority.test.ts`, `tests/validation.test.ts`, `tests/integration.test.ts` (Test 4) | Gültige Deadlines, Jahreswechsel (`2026-12-31` → `2027-01-01`), Schaltjahr (`2028-02-29`), fehlende Fälligkeit (`null`), Ablehnung ungültiger Kalenderdaten (`2026-02-29`, `2026-02-31`, `08.12.2026`) mit HTTP `400` |
| **US-05, US-06, FA-04–FA-06** (Priorisierung & Punkte) | `tests/priority.test.ts`, `tests/integration.test.ts` (Test 1) | Alle Fälligkeitsgrenzen (`null`, `-1`, `0`, `+1`, `+2`, `+7`, `+8` Tage), Score `0` ohne Begründung, Punkte- und Zeitkategoriegrenzen (`1`, `15`, `16`, `30`, `31`, `60`, `61` Min.), Tie-Breaking, Anzeige der Gründe („Überfällig“) im HTML |
| **US-07, FA-07** (Status) | `tests/integration.test.ts` (Test 1) | Abschluss (`OPEN → DONE`), Ausblendung aus der offenen Liste, Anzeige über `?status=DONE`, Wiederöffnen (`DONE → OPEN`) mit Erhalt der aktiven Filter |
| **Haushalt, Räume & Zuständigkeit** | `tests/rooms.test.ts`, `tests/integration.test.ts` (Tests 1, 3) | Feste Räume, Ablehnung ungültiger Raum-IDs (`""`, `"garage"`, `"__proto__"`, `"toString"`), abgelaufene Einladung (`410`), falsche E-Mail (`403`), Wiederverwendung (`410`), zweiter Haushalt (`409`), parallele Übernahme (`Promise.all` → `[303, 409]`), Admin-Nachfolge und Aufgabenfreigabe beim Austritt |
| **NFA-02** (Desktop & Smartphone) | `tests/integration.test.ts` (Test 1, Playwright) | Login, Raumauswahl und Navigation bei `390 px` und `1280 px` ohne horizontalen Überlauf (`scrollWidth <= innerWidth`) |
| **NFA-03** (≥ 1 Jahr Speicherung) | `tests/integration.test.ts` (Test 3), [`docs/mvp-verification.md`](mvp-verification.md) | Direkte DB-Prüfung auf `deleted_at IS NOT NULL` nach Löschen; Neustart-Persistenz und `pg_dump`/`pg_restore` |
| **NFA-04** (Zugriffsschutz) | `tests/validation.test.ts`, `tests/integration.test.ts` (Tests 2, 4) | Open-Redirect-Schutz (`pickNext`), HTTP `404` für Nichtmitglieder, HTTP `403` für normale Mitglieder auf Admin-Routen und fremde Aufgabenlöschung, HTTP `403` bei fehlendem CSRF-Token, Einmaligkeit von Reset-Tokens, Redirect auf `/login` nach Logout |
| **NFA-05** (99 % < 100 ms) | `scripts/benchmark.mjs`, [`docs/mvp-verification.md`](mvp-verification.md) | 2.000 Anfragen mit 10 parallelen Clients (94,35 % unter 100 ms; Abweichung durch Passwort-Hashing beim Login dokumentiert) |

## 3. Struktur der automatisierten Tests

### Unit-Tests (`npm test` – 10 Tests, 10 bestanden)

- **`tests/priority.test.ts` (5 Tests):** Prüft alle Schwellenwerte der Prioritätsberechnung, Score `0` ohne Begründung, Aufgaben ohne Termin (`"Keine Fälligkeit"`), Jahreswechsel und Schaltjahr, Punkte- und Zeitkategoriegrenzen (`1` bis `61` Min.) sowie Tie-Breaking ohne Mutation der Eingabeliste.
- **`tests/validation.test.ts` (4 Tests):** Prüft gültige Aufgabeneingaben inklusive Whitespace-Trimming, 13 negative Validierungsfälle (HTTP `400`), E-Mail-Prüfung, Open-Redirect-Schutz in `pickNext()`, Datumsformatierung und Filter-URLs.
- **`tests/rooms.test.ts` (1 Test):** Prüft die vier festen MVP-Räume, den Default-Raum `"other"` sowie die Ablehnung ungültiger Werte und Prototype-Keys (`__proto__`, `toString`).

### Integrationstests (`npm run test:integration` – 4 Tests, 4 bestanden, ~2,1 s)

`tests/integration.test.ts` umfasst vier unabhängig ausführbare Integrationstests:

1. **Vollständiger MVP-Ablauf:** Zwei Konten, Haushalt erstellen, Einladung über Mailpit annehmen, Aufgabe erstellen, Raumfilter und Raumwechsel prüfen, Aufgabe übernehmen, persönliche Liste prüfen, abschließen, wieder öffnen, optionaler Responsive-Check (`390 px` / `1280 px`).
2. **Zugriffsschutz, Rollen und CSRF:** Isolation gegenüber Nichtmitgliedern (`404`), Admin-Beschränkungen für normale Mitglieder (`403`) und Ablehnung fehlender CSRF-Tokens (`403`).
3. **Einladungen, Concurrency, Nachfolge und Retention:** Abgelaufene Einladung (`410`), falsche Adresse (`403`), Wiederverwendung (`410`), zweiter Haushalt (`409`), paralleles Übernehmen (`Promise.all` → `[303, 409]`), Admin-Nachfolge, Aufgabenfreigabe und Soft-Delete (`deleted_at`).
4. **Eingabevalidierung und Passwort-Reset:** Serverseitige `400`-Prüfungen für Aufgabenfelder sowie vollständiger Passwort-Reset über Mailpit inklusive Ablehnung zu kurzer Passwörter (`400`), Einmaligkeit des Reset-Tokens, Login mit neuem Passwort und Logout.

## 4. AI-Einsatz bei Tests und kritische Bewertung

AI wurde eingesetzt, um fehlende Grenzfälle zu identifizieren, Validierungs- und Raumtests zu generieren und den bisherigen Gesamt-Integrationstest in vier unabhängige Tests aufzuteilen.

| AI-Ergebnis | Problem | Korrektur |
| --- | --- | --- |
| **Parameter Property in `src/problem.ts`** | Die AI übernahm `constructor(public status: number, ...)` direkt in `src/problem.ts`. Beim Ausführen von `npm test` im nativen Type-Stripping-Modus von Node.js brach `tests/validation.test.ts` mit `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` ab. | Explizite Felddeklaration (`status: number;`) und Zuweisung im Konstruktor verwendet. |
| **Typ-Duplikation im ersten Entwurf von `src/validation.ts`** | Die AI legte neben `TaskInput` in `src/domain.ts` ein zweites identisches Interface `ValidatedTaskInput` an. | Auf eine zentrale Definition (`TaskInput` in `src/validation.ts`, re-exportiert in `src/domain.ts`) vereinheitlicht. |
| **Fehlende Grenzfälle in ersten Prioritätstests** | Erste Vorschläge deckten weder Jahreswechsel/Schaltjahre noch Aufgaben mit Score `0` ab. | Grenzfälle gezielt in `tests/priority.test.ts` ergänzt. |
| **Stilbruch in generierten Tests** | Die AI fügte redundante Erklär-Kommentare und Präfixe (`IT-01:`) ein, die nicht zum Stil des Repositories passten. | Bereinigt und an den Stil der bestehenden Tests angepasst. |

## 5. Qualitätsmetriken und Einordnung

### Unit-Test-Coverage (`npm run test:coverage`)

Gemessen über die integrierte V8-Coverage von Node.js (`--experimental-test-coverage`):

| Datei | Line Coverage | Branch Coverage | Function Coverage |
| --- | ---: | ---: | ---: |
| `src/priority.ts` | 100,00 % | 96,30 % | 100,00 % |
| `src/problem.ts` | 100,00 % | 100,00 % | 100,00 % |
| `src/rooms.ts` | 100,00 % | 100,00 % | 100,00 % |
| `src/validation.ts` | 100,00 % | 93,62 % | 100,00 % |
| **Gesamt** | **100,00 %** | **95,00 %** | **100,00 %** |

### Weitere Metriken

- **TypeScript-Compiler (`npm run build`):** `strict: true`, 0 Fehler.
- **Unit-Tests (`npm test`):** 10 von 10 Tests bestanden (~103 ms).
- **Integrationstests (`npm run test:integration`):** 4 von 4 unabhängigen Testsuiten bestanden (~2,1 s).
- **Antwortzeiten (NFA-05, siehe [`docs/mvp-verification.md`](mvp-verification.md)):** 94,35 % unter 100 ms (Aufgabenliste: 99,56 %, Login: 0,00 %).

### Einordnung

100 % Zeilen- und 95 % Branch-Abdeckung in den Unit-Tests belegen, dass die reine Berechnungs- und Validierungslogik vollständig durchlaufen wird, ersetzen aber keine Systemprüfung. Transaktionssicherheit (`FOR UPDATE`), Zugriffsschutz, CSRF-Prüfung, SQL-Constraints und Mailversand werden erst durch die fachlichen Assertions in den vier Integrationstests verifiziert. Für NFA-01 (Bedienbarkeit) steht weiterhin eine Prüfung mit realen Testpersonen aus.

## 6. Reproduzierbare Ausführung

```sh
npm ci
npm run build
npm test
npm run test:coverage
docker compose up --build --wait --detach
npm run test:integration