# Aufgabenverwaltung mit automatischer Priorisierung

Projekt im Kurs **Principles of AI-based Software Engineering**, FH Technikum Wien.
**Gruppe 17:** Marko, Süleyman, Raul

## Projektüberblick

Eine Anwendung zur gemeinsamen Verwaltung von Haushaltsaufgaben. Mitglieder eines Haushalts legen Aufgaben an, schätzen Aufwand und Anstrengung ein und übernehmen Zuständigkeiten. Das System berechnet für jede Aufgabe automatisch eine Priorität und zeigt, welche Aufgabe als Nächstes erledigt werden sollte und warum.

Das Projekt ist in drei Ausbaustufen geplant: ein **MVP** mit der Kernfunktionalität, eine **V2** mit Aufgabenserien, Punktekonto und automatischer Zuweisung sowie eine **V3** mit erweiterter Priorisierung, automatischer Planung und Integrationen.

## Zielgruppe

- Studierende (z. B. Wohngemeinschaften)
- Berufstätige
- Familien

## Stakeholder

- **Nutzer:** Mitglieder eines Haushalts
- **Admin:** Haushaltsverwaltung

## Ausbaustufen

### MVP

- **Benutzerkonto:** registrieren, anmelden, abmelden, Passwort zurücksetzen
- **Haushalt:** erstellen, bearbeiten/umbenennen, löschen, Mitglieder einladen, verlassen; offene Aufgaben beim Austritt freigeben
- **Aufgaben:** erstellen, bearbeiten, löschen, Fälligkeit festlegen
- **Aufgabenbewertung und Punkte:** Aufwand in Minuten, Anstrengung auf fester Skala, Dringlichkeit und Wichtigkeit (Ja/Nein), Zeitaufwand (30 min, 60 min, 60+ min); daraus werden Aufgabenpunkte berechnet
- **Bearbeitungsstatus:** Status verfolgen, Erledigung bestätigen, erledigte Aufgaben wieder öffnen
- **Zuständigkeit:** Aufgaben manuell zuweisen oder freiwillig übernehmen
- **Aufgabenübersicht:** Haushalts- und persönliche Liste, Filter nach Status und Verantwortlichen, Sortierung nach Priorität
- **Automatische Priorisierung:** berücksichtigt manuelle Einschätzung, Fälligkeit, Überfälligkeit und Aufgaben ohne Fälligkeit; wird bei Änderungen und Zeitablauf neu berechnet und zeigt die Gründe für die berechnete Priorität

Details: [`docs/requirements.md`](docs/requirements.md)

### V2

- **Transparenz:** Berechnungsregel und verwendete Werte der Priorität anzeigen
- **Aufgabenserien:** wiederkehrende Aufgaben mit Periode, Start und Ende; einzelne Termine verschieben oder absagen; Änderungen auf einen, folgende oder alle Termine anwenden; Serien pausieren, bestimmte Wochentage
- **Erinnerungen und Benachrichtigungen:** vor Fälligkeit, bei Überfälligkeit, bei neuen Zuweisungen, tägliche Zusammenfassung, Anzeige in der App
- **Benutzerprofil:** Anzeigename, Profilbild, Sprache
- **Haushaltsverwaltung:** Rollen vergeben, Mitglieder entfernen, Einladungen widerrufen, Administration übertragen
- **Erweiterte Aufgabenfunktionen:** private Aufgaben, Archivieren, Wiederherstellen, frühester Bearbeitungsbeginn, Mehrfachbearbeitung, Duplizieren, Schutz vor gleichzeitigem Überschreiben, Pausieren und Fortsetzen
- **Aufgabenorganisation:** Räume, Kategorien, Checklisten, Vorlagen, Anleitungen
- **Zusammenarbeit:** Kommentare und Fotos an Aufgaben
- **Aufgabenübersicht:** Stichwortsuche, Kalenderansicht, Filter nach Raum und Kategorie
- **Verfügbarkeit und automatische Zuweisung:** verfügbare Zeiten und Abwesenheiten, Berücksichtigung von Aufgabenlast, Rotation bei wiederkehrenden Aufgaben, Zuweisungen ablehnen, begonnene Aufgaben vor Neuzuweisung schützen
- **Punktekonto und Punkteübersicht:** Gutschrift bei Erledigung, Rücknahme beim Wiederöffnen, Schutz vor Mehrfachgutschrift, konfigurierbare Berechnungsregel, Korrekturen mit Begründung, Punkte pro Mitglied und Zeitraum vergleichen

### V3

- **Berechtigungen:** festlegen, wer Aufgaben sehen, bearbeiten, löschen und zuweisen darf
- **Mehrere Haushalte** mit einem Konto, Aufgaben zwischen Haushalten kopieren
- **Aufgabenabhängigkeiten:** Voraussetzungen, Schutz vor Zirkeln, blockierte Aufgaben kennzeichnen und freigeben
- **Erweiterte Priorisierung:** Hygiene, Sicherheit, Abhängigkeiten, betroffene Mitglieder, Besuche, Aufschubfristen; konfigurierbare Gewichtung, Regeln je Kategorie, manuelles (zeitlich begrenztes) Überschreiben, Verlauf und Simulation von Regeländerungen
- **Fähigkeiten und Präferenzen** der Mitglieder bei der Zuweisung berücksichtigen
- **Gemeinsame Aufgabenverteilung:** Aufgabentausch, mehrere Verantwortliche, Punkte aufteilen
- **Automatische Planung (KI-gestützt):** nächste Aufgabe vorschlagen, Wochenpläne, saisonale Aufgaben, Bündelung nach Raum, Ruhezeiten, Wetter, Übernahme offener Aufgaben in den nächsten Tag
- **Qualitätskontrolle:** Abnahme von Aufgaben, Rückgabe zur Nachbearbeitung, Punkte erst nach Bestätigung
- **Zeiterfassung:** tatsächliche Bearbeitungszeit erfassen, Schätzungen daraus vorschlagen
- **Materialien und Einkaufsbedarf:** Bestände, Mindestmengen, Einkaufseinträge automatisch erzeugen
- **Protokoll und Auswertung:** Änderungsprotokoll, Aufwand und Punkteverteilung im Zeitverlauf
- **Integration und Zugriff:** Kalendersynchronisation, Offline-Bearbeitung, QR-Codes am Einsatzort, CSV-Export
- **Weitere Komfortfunktionen:** gespeicherte Filter, Mehrfachzuweisung, persönliche Belastungsgrenzen und Benachrichtigungszeiten

## Dokumentation

Der MVP ist eine modulare Node.js-Anwendung mit TypeScript und Express. EJS rendert die Seiten auf dem Server, PostgreSQL speichert die Daten.

| Datei | Inhalt |
|---|---|
| [`docs/requirements.md`](docs/requirements.md) | Anforderungen und User Stories (MVP) |
| [`docs/mvp.md`](docs/mvp.md) | MVP-Scope, enthaltene und ausgeschlossene Funktionen |
| [`docs/architecture.md`](docs/architecture.md) | Technologieauswahl, Module, Datenmodell und Web-Routen |
| [`docs/hosting.md`](docs/hosting.md) | Hosting für die Node.js-Anwendung und PostgreSQL |
| [`docs/ai_usage.md`](docs/ai_usage.md) | AI-Einsatz, Prompts, Ergebnisse und kritische Bewertung |
| [`docs/mvp-implementation-final.md`](docs/mvp-implementation-final.md) | Bestätigter Implementierungsplan |
| [`docs/mvp-verification.md`](docs/mvp-verification.md) | Funktionsprüfung, Backup-Test und Lastmessung |
| [`docs/testing.md`](docs/testing.md) | Teststrategie, Testumfang, AI-Testbewertung und Qualitätsmetriken |
| [`docs/code-review.md`](docs/code-review.md) | Systematischer AI-Code-Review, Bewertung und Bug Fixes |

## Lokal starten

Mit Docker und Compose:

```sh
docker compose up --build --wait --detach
```

Die Anwendung ist unter [localhost:3000](http://localhost:3000) erreichbar. [Mailpit](http://localhost:8025) empfängt Einladungen und Links zum Zurücksetzen des Passworts. Die App wendet beim Start die Migrationen an. `docker compose stop` stoppt die Container. PostgreSQL-Daten bleiben im lokalen Datenvolume gespeichert.

Für die Entwicklung außerhalb des App-Containers Node.js 24 verwenden. `.env.example` nach `.env` kopieren, dann diese Befehle ausführen:

```sh
docker compose up --wait --detach db mail
npm ci
npm run migrate
npm run dev
```

`npm run build` kompiliert TypeScript und `npm start` startet den Build. `npm test` prüft Priorität und Punkte. `npm run test:integration` prüft die Web-Anwendung mit laufendem PostgreSQL und Mailpit. Mit `BROWSER_EXECUTABLE` als Pfad zu Chrome oder Edge prüft der Test zusätzlich die Aufgabenseiten bei 390 und 1280 Pixeln Breite. `npm run benchmark` misst den dokumentierten lokalen Lastfall. Integrationstest und Benchmark legen eigene Testkonten und Daten in der lokalen Datenbank an.

## Demo

1. Ein Konto mit einer Adresse unter `example.test` registrieren und einen Haushalt erstellen.
2. Unter „Haushalt verwalten“ eine zweite Adresse einladen. Die Einladung in Mailpit öffnen und mit dieser Adresse ein Konto registrieren. Für die beiden Konten getrennte Browserprofile verwenden.
3. Aufgaben mit unterschiedlichen Räumen, Fälligkeiten und Aufwänden erfassen. Raumkacheln öffnen und Prioritätsgründe und Punkte in der Aufgabenliste vergleichen.
4. Mit dem zweiten Konto eine Aufgabe übernehmen, abschließen, über den Filter „Erledigt“ finden und wieder öffnen.

Für 40 Beispielaufgaben einen Haushalt öffnen und seine ID aus der URL übernehmen. Die [Testdatenmigration](migrations/test-data/002-wg-test-tasks.sql) wird separat ausgeführt. Ersetze in PowerShell `UUID` durch die Haushalts-ID:

```powershell
Get-Content -Raw migrations/test-data/002-wg-test-tasks.sql |
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -v household_id=UUID -U household -d household
```

Die Testdaten enthalten 32 offene und 8 erledigte Aufgaben. Fälligkeiten sind relativ zum UTC-Datum beim Einspielen. Bereits eingespielte Aufgaben mit ihrer ursprünglichen Testdatenkennung werden bei erneutem Aufruf übersprungen.
