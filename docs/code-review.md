# Systematischer AI-Code-Review und Bug Fixes

Dieses Dokument protokolliert den systematischen AI-gestützten Code-Review des MVP-Repositories (`src/`, `views/`, `migrations/`, `tests/`, `compose.yaml`, `Dockerfile`), die kritische Bewertung aller Befunde und die umgesetzten Korrekturen.

## 1. Prüfumfang und Methode

Das Repository wurde mithilfe eines LLM systematisch entlang von fünf Qualitätsdimensionen geprüft:

1. Potenzielle Bugs und Logikfehler
2. Fehlerbehandlung und Eingabevalidierung
3. Sicherheitsprobleme
4. Codequalität und Wartbarkeit
5. Unnötige Komplexität und Duplikationen

## 2. Verifizierte Stärken der Implementierung

Der Review bestätigte, dass die zentralen Sicherheits- und Konsistenzanforderungen (NFA-03, NFA-04) solide umgesetzt sind:

- **Zugriffsschutz (`src/domain.ts`):** Haushalts- und Aufgabenabfragen prüfen die Mitgliedschaft serverseitig (`JOIN memberships`, `requireMembership()`) und liefern Nichtmitgliedern HTTP `404` ohne Existenz-Leak.
- **Nebenläufigkeit und Konsistenz (`src/domain.ts`):** Schreibende Haushalts- und Aufgabenaktionen sperren den Haushalt per `SELECT ... FOR UPDATE`. Gleichzeitiges Übernehmen (`claim`) ist atomar geschützt; beim Austritt laufen Aufgabenfreigabe, Mitgliedschaftslöschung und Admin-Nachfolge in derselben Transaktion. Beim Wiederöffnen (`reopen`) wird ein bereits ausgetretener Verantwortlicher automatisch entfernt.
- **Web-Sicherheit (`src/app.ts`, `views/`):** Parameterisierte SQL-Abfragen, HTML-Escaping in EJS (`<%= ... %>`), restriktive CSP (`default-src 'none'`), signierte `HttpOnly`-CSRF-Cookies mit `timingSafeEqual`, Open-Redirect-Schutz in `pickNext()` sowie SHA-256-gehashte Einladungs-Tokens.
- **Datenintegrität (`migrations/001-domain.sql`, `002-task-rooms.sql`):** Datenbankseitige `CHECK`-Constraints sichern Wertebereiche und Statuskonsistenz (`(status = 'DONE') = (completed_at IS NOT NULL)`) zusätzlich zur Anwendungsebene ab.

## 3. Bewertung der AI-Review-Befunde

### 3.1 Behobene Probleme

| ID | Datei | Kategorie | Befund | Maßnahme |
| --- | --- | --- | --- | --- |
| **CR-01** | `src/app.ts`, `src/domain.ts` | Logik / Performance (NFA-03, NFA-05) | `listTasks()` enthielt einen SQL-Statusfilter (`$2 = 'ALL' OR t.status = $2`), aber `renderList()` übergab immer `"ALL"` (für die Raumzähler) und filterte erst im Speicher. Bei ≥ 1 Jahr Aufbewahrung werden dadurch bei jedem Laden der offenen Liste alle historischen `DONE`-Aufgaben aus der DB gelesen. | **Behoben:** `renderList()` übergibt den tatsächlichen `status` an `listTasks()`. Bei `status = "OPEN"` entstehen die Raumzähler direkt aus der gefilterten Liste; nur bei `status = "DONE"` ermittelt `domain.openRoomCounts()` die offenen Raumzahlen per SQL-`GROUP BY`. |
| **CR-02** | `src/app.ts` | Betrieb / Sicherheit | `app.set("trust proxy", 1)` fehlte, obwohl `docs/hosting.md` den Betrieb hinter einem HTTPS-Reverse-Proxy (Azure/Render) vorsieht. | **Behoben:** `trust proxy` wird aktiviert, sobald `APP_BASE_URL` `https:` verwendet. |
| **CR-03** | `src/app.ts`, `src/domain.ts`, `src/problem.ts` | Wartbarkeit / Kompatibilität / Validierung | Reine Validierungshelfer lagen privat in `src/app.ts`, und `Problem` hing an `src/domain.ts` (`config.ts`), sodass keine isolierten Unit-Tests ohne `.env`/PostgreSQL möglich waren. Zudem verwendete `Problem` eine TypeScript Parameter Property (`public status: number`), die im nativen Type-Stripping-Modus von Node.js (`npm test`, `npm run dev`) zu `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` führte, und `due_date`, `effort_minutes` sowie `exertion` wurden vor der Prüfung nicht getrimmt. | **Behoben:** `src/problem.ts` (ohne Parameter Property) und `src/validation.ts` (mit Whitespace-Trimming) extrahiert und vollständig in `tests/validation.test.ts` abgedeckt. |
| **CR-04** | `tests/integration.test.ts`, `tests/priority.test.ts`, `tests/rooms.test.ts` | Testqualität | Alle Integrationsprüfungen lagen in einem einzigen Testblock; `src/rooms.ts` hatte keine Unit-Tests; Grenzfälle (Score `0`, Jahreswechsel, Schaltjahr, `1 Min.`, negative Validierungsfälle) fehlten. | **Behoben:** Aufgeteilt in vier unabhängige Integrationstests; `tests/rooms.test.ts` angelegt und Grenzfälle ergänzt. |

### 3.2 Dokumentierte Hinweise für V2 / Produktivbetrieb

| ID | Datei | Kategorie | Befund | Einordnung |
| --- | --- | --- | --- | --- |
| **CR-05** | `src/app.ts` | Sicherheit | Kein eigenes Rate-Limiting auf `POST /login` und `POST /password-reset` (serverseitige `auth.api.*`-Aufrufe umgehen den HTTP-Limiter von Better Auth). | Für die lokale Docker-Demo unkritisch; vor produktivem Hosting am Reverse-Proxy oder per Express-Middleware ergänzen. |
| **CR-06** | `src/app.ts` | Sicherheit | Das CSRF-Cookie (`form-csrf`) wird nach Login, Registrierung und Logout nicht rotiert. | Geringes Risiko im MVP, da Better Auth das Session-Cookie rotiert und `form-csrf` signiert, `HttpOnly` und `SameSite=Lax` ist. Als Hardening für V2 vorgemerkt. |
| **CR-07** | `src/app.ts` | Fehlerbehandlung / UX | Ungültige Haushaltsnamen (`POST /households`, `POST /households/:id/edit`) rendern `error.ejs` mit `400` statt das Formular erneut anzuzeigen. | Kein Sicherheits- oder Logikfehler; HTML-Validierung fängt normale Fehleingaben ab. Vereinheitlichung in V2. |

### 3.3 Abgelehnte / fehlerhafte AI-Vorschläge

| ID | Datei | AI-Vorschlag | Begründung der Ablehnung |
| --- | --- | --- | --- |
| **CR-08** | `src/app.ts` (`POST /password-reset`) | Vorschlag, `auth.api.requestPasswordReset(...)` in ein leeres `try/catch` zu kapseln, um HTTP `500` zu vermeiden. | **Fehlerhaft.** Better Auth verhindert Account-Enumeration bereits intern. Ein leeres `catch {}` würde echte Datenbank- oder Infrastrukturfehler stumm schlucken und fälschlich Erfolg (`/password-reset/sent`) anzeigen, statt den zentralen Express-Error-Handler auszulösen. |
| **CR-09** | `src/validation.ts` | Erster Refactoring-Entwurf führte ein zweites identisches Interface (`ValidatedTaskInput` neben `TaskInput`) ein. | **Duplikation.** Korrigiert auf eine einzige `TaskInput`-Definition. |
| **CR-10** | `src/app.ts` (`POST /tasks/:id/:action`) | Hinweis, dass Quick-Actions aus `/me/tasks` einen ungenutzten `assignee`-Parameter in die Redirect-URL schreiben würden. | **Praktisch irrelevant.** Bei regulärer Nutzung über die Oberfläche ist `assignee` auf `/me/tasks` leer und wird von `listLink()` gar nicht angehängt. |

## 4. Bug-Fix-Analyse (Root Cause Analysis)

- **CR-01 (`renderList` / `openRoomCounts`):** Ursache war, dass die Raumkacheln auch bei aktivem Statusfilter immer die Anzahl offener Aufgaben zeigen und `listTasks()` deshalb pauschal mit `"ALL"` aufgerufen wurde. Dadurch blieb der SQL-Statusfilter wirkungslos. Die Trennung zwischen gefilterter Aufgabenabfrage und dedizierter `GROUP BY`-Zählung (nur bei `status = "DONE"`) beseitigt den unnötigen Full-Scan historischer Aufgaben und wird durch Integrationstest 1 verifiziert.
- **CR-02 (`trust proxy`):** Ursache war die Entwicklung gegen lokales HTTP (`localhost:3000`) ohne vorgeschalteten Proxy. Durch Aktivierung von `trust proxy` bei `https:` arbeitet Express hinter Reverse-Proxys gemäß `docs/hosting.md` korrekt.
- **CR-03 (Validierung, Testbarkeit & Type-Stripping):** Ursache war die Kopplung reiner Formularhelfer an `src/app.ts` sowie der `Problem`-Klasse an `src/domain.ts` (`config.ts`), kombiniert mit einer im Node.js-Strip-Only-Modus nicht unterstützten TypeScript Parameter Property. Durch Auslagerung in `src/problem.ts` (Standard-Feldzuweisung) und `src/validation.ts` (inklusive `.trim()`) laufen alle Unit-Tests ohne Build-Schritt, `.env` oder Datenbank mit 100 % Zeilenabdeckung.
- **CR-04 (Testsuite):** Ursache war das schrittweise Wachsen eines einzelnen Abnahmetests während der MVP-Umsetzung. Die Aufteilung in vier unabhängige Integrationstests und die Ergänzung von `tests/rooms.test.ts`, `tests/validation.test.ts` sowie neuer Grenzfälle in `tests/priority.test.ts` macht Fehler präzise lokalisierbar.

## 5. Reflexion

Der AI-Code-Review lieferte konkrete, umsetzbare Verbesserungen (CR-01 bis CR-04) und dokumentierte sinnvolle Punkte für den Produktivbetrieb (CR-05 bis CR-07). Gleichzeitig zeigte die Überprüfung, dass AI-Vorschläge nicht blind übernommen werden dürfen: Ein leeres `try/catch` (CR-08) hätte die Fehlerbehandlung verschlechtert, der erste Refactoring-Entwurf erzeugte Typ-Duplikate (CR-09), und erst das reale Ausführen der Unit-Tests deckte den `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`-Fehler in `src/problem.ts` auf.