# Architektur: Aufgabenverwaltung mit automatischer Priorisierung

Dieses Dokument beschreibt die Architektur für den MVP aus [`requirements.md`](requirements.md).

## 1. Überblick

Die Anwendung ist eine **responsive Web-App** (Desktop und Smartphone) mit **Node.js, TypeScript und Express** als modularem Monolithen und einer **PostgreSQL-Datenbank**. Express rendert HTML-Seiten mit EJS und verarbeitet Formularanfragen. Die Priorität einer Aufgabe wird bei jeder Abfrage berechnet und nicht gespeichert.

## 2. Architekturvarianten

| Kriterium | A: Modularer Monolith | B: Microservices |
| --- | --- | --- |
| Aufbau | Ein Backend mit Modulen (Konto, Haushalt, Aufgaben, Priorisierung), eine Datenbank | Eigener Service pro Bereich, API-Gateway, Message Queue für Neuberechnungen |
| Entwicklungsaufwand | Gering, ein Projekt, ein Build | Hoch, mehrere Projekte, Service-Kommunikation |
| Betrieb und Kosten | Ein Container + eine Datenbank | Mehrere Container, Gateway, Broker |
| Performance (< 100 ms) | Gut, Aufrufe innerhalb des Prozesses | Schlechter, Netzwerkaufrufe zwischen Services |
| Skalierbarkeit | Ausreichend für Haushalte (wenige Nutzer pro Haushalt) | Sehr hoch, wird für den MVP nicht benötigt |
| Passt zum Team und Semester | Ja | Nein, zu viel Infrastruktur |

**Entscheidung: Variante A.** Sie erfüllt alle MVP-Anforderungen mit deutlich weniger Aufwand. Durch klare Module kann später ein Teil ausgelagert werden, falls nötig. Details: [ADR-0001](adr/0001-modularer-monolith.md).

## 3. Technologieauswahl

| Bereich | Technologie | Begründung |
| --- | --- | --- |
| Anwendung | Node.js (LTS), TypeScript, Express | Ein Projekt für Seiten, Formularverarbeitung und Fachlogik |
| Oberfläche | EJS, CSS | Responsive HTML-Seiten für Desktop und Smartphone (NFA-02) ohne separaten Frontend-Build |
| Datenbank | PostgreSQL | Relationale Daten (Haushalte, Mitglieder, Aufgaben); zuverlässige Speicherung über mindestens 1 Jahr (NFA-03) |
| Datenzugriff | `pg`, versionierte SQL-Migrationen | PostgreSQL-Anbindung für Fachmodule und Better Auth. Schemaänderungen bleiben im Repository nachvollziehbar. |
| Authentifizierung | Better Auth mit Session-Cookie (HttpOnly) | Registrierung, Login und Passwort-Reset. Die Anwendung prüft zusätzlich die Haushaltsmitgliedschaft (NFA-04). |
| E-Mail | SMTP-Dienst | Für Einladungen und Passwort-Reset |
| Auslieferung | Ein Docker-Image mit der Express-Anwendung | Ein Anwendungsdeployment mit EJS-Vorlagen und statischen Dateien |

## 4. Architekturdiagramm

Containerdiagramm nach C4 (Ebene 2), inklusive der Module in der Anwendung:

```mermaid
flowchart TB
    user(["Haushaltsmitglied<br/>(Browser, Desktop oder Smartphone)"])

    subgraph app["Aufgabenverwaltung"]
        subgraph backend["Node.js + Express (modularer Monolith)"]
            web["Web-Routen und EJS-Vorlagen"]
            auth["Konto-Modul<br/>Registrierung, Login, Passwort-Reset"]
            hh["Haushalt-Modul<br/>Haushalte, Mitglieder, Einladungen"]
            task["Aufgaben-Modul<br/>Aufgaben, Status, Zuständigkeit, Punkte"]
            prio["Priorisierungs-Modul<br/>Priorität und Gründe berechnen"]
        end
        db[("PostgreSQL")]
    end

    mail["SMTP-Dienst<br/>(extern)"]

    user -->|HTTPS| web
    web --> auth
    web --> hh
    web --> task
    task --> prio
    task --> hh
    hh --> auth
    backend -->|pg| db
    auth -->|Reset-Mail| mail
    hh -->|Einladungs-Mail| mail
```

| Modul | Verantwortung |
| --- | --- |
| Konto | Benutzerkonten, Login/Logout, Passwort zurücksetzen |
| Haushalt | Haushalte anlegen, bearbeiten, löschen; Mitglieder einladen; Austritt (offene Aufgaben werden freigegeben) |
| Aufgaben | Aufgaben anlegen, bearbeiten, löschen; Status, Zuständigkeit, Punkte; Filter und Sortierung |
| Priorisierung | Berechnet aus Wichtigkeit, Dringlichkeit, Fälligkeit und Überfälligkeit eine Priorität samt Begründung |

## 5. Datenmodell

Das Diagramm zeigt das fachliche Datenmodell. Better Auth verwaltet das Schema für Benutzerkonten, Zugangsdaten, Sitzungen und Passwort-Resets in derselben PostgreSQL-Datenbank. Fremdschlüssel auf Benutzer verwenden den ID-Typ des Better-Auth-Schemas.

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : "ist Mitglied"
    HOUSEHOLD ||--o{ MEMBERSHIP : "hat"
    HOUSEHOLD ||--o{ INVITATION : "verschickt"
    HOUSEHOLD ||--o{ TASK : "enthält"
    USER |o--o{ TASK : "zuständig für"
    USER {
        string id PK
        string email
        string display_name
        timestamp created_at
    }
    HOUSEHOLD {
        uuid id PK
        string name
        timestamp created_at
        timestamp deleted_at
    }
    MEMBERSHIP {
        string user_id FK
        uuid household_id FK
        string role "ADMIN | MEMBER"
        timestamp joined_at
    }
    INVITATION {
        string token_hash PK
        uuid household_id FK
        string email
        timestamp expires_at
        timestamp accepted_at
    }
    TASK {
        uuid id PK
        uuid household_id FK
        string assignee_id FK "optional"
        string created_by FK
        string title
        string description
        string room "kitchen | bathroom | living | other"
        date due_date "optional"
        int effort_minutes
        int exertion "1 bis 5"
        boolean urgent
        boolean important
        string status "OPEN | DONE"
        timestamp created_at
        timestamp completed_at
        timestamp deleted_at
    }
```

**Abgeleitete Werte werden nicht gespeichert:** Punkte (aus Aufwand und Anstrengung), Zeitkategorie (30 / 60 / 60+ min aus `effort_minutes`) und Priorität werden bei der Abfrage berechnet.

## 6. Web-Routen

Express rendert HTML-Seiten für GET-Anfragen und verarbeitet Änderungen über POST-Formulare. Nach einem erfolgreichen POST leitet Express auf die passende Seite weiter. Bei ungültigen Eingaben zeigt das Formular die Fehler an. Geschützte Routen prüfen die Sitzung und bei Haushaltsdaten zusätzlich die Mitgliedschaft. Schreibende Formulare verwenden CSRF-Schutz.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/register`, `/login`, `/password-reset`, `/password-reset/confirm` | Kontoformulare anzeigen |
| POST | `/register`, `/login`, `/logout`, `/password-reset`, `/password-reset/confirm` | Kontofunktionen über Better Auth ausführen |
| POST | `/households` | Haushalt erstellen |
| GET | `/households/:id` | Haushalt anzeigen |
| POST | `/households/:id/edit`, `/households/:id/delete` | Haushalt umbenennen oder löschen |
| POST | `/households/:id/invitations` | Mitglied einladen |
| GET · POST | `/invitations/:token/accept` | Einladung anzeigen oder annehmen |
| POST | `/households/:id/leave` | Haushalt verlassen und offene Aufgaben freigeben |
| GET | `/households/:id/tasks?room=&status=&assignee=&sort=priority` | Haushaltsaufgaben nach Raum, Status und Zuständigkeit filtern |
| GET | `/households/:id/tasks/new` | Formular für eine neue Aufgabe anzeigen |
| POST | `/households/:id/tasks` | Aufgabe erstellen |
| GET | `/tasks/:id`, `/tasks/:id/edit` | Aufgabe oder Bearbeitungsformular anzeigen |
| POST | `/tasks/:id/edit`, `/tasks/:id/delete` | Aufgabe bearbeiten oder löschen |
| POST | `/tasks/:id/claim`, `/tasks/:id/assignee` | Aufgabe übernehmen oder zuweisen |
| POST | `/tasks/:id/complete`, `/tasks/:id/reopen` | Aufgabe abschließen oder wieder öffnen |
| GET | `/me/tasks` | Persönliche Aufgabenliste anzeigen |

Die Aufgabenseiten erhalten die berechneten Punkte, den Prioritätswert und die Begründungen direkt als EJS-Vorlagendaten.

## 7. Regeln für den MVP

- Jedes Konto gehört höchstens einem aktiven Haushalt an. Der Ersteller ist Admin. Admins können einladen, umbenennen und den Haushalt löschen. Beim Austritt des letzten Admins übernimmt das Mitglied mit dem frühesten Beitrittsdatum. Bleibt niemand übrig, wird der Haushalt archiviert.
- Haushaltsmitglieder können Aufgaben erstellen, bearbeiten, zuweisen, übernehmen, abschließen und wieder öffnen. Nur der Aufgabenersteller und Admins können Aufgaben löschen. Gelöschte Haushalte und Aufgaben bleiben in der Datenbank und sind in der Anwendung ausgeblendet. Der MVP löscht sie auch nach einem Jahr nicht automatisch.
- Eine zugewiesene Aufgabe bleibt offen, bis ein Mitglied sie abschließt. Wiederöffnen setzt sie auf offen. Beim Austritt werden offene Aufgaben des Mitglieds freigegeben.
- Die Oberfläche verwendet vier feste Bereiche. Bestehende Aufgaben erhalten bei der Migration „Flur & Sonstiges“ und können danach einem anderen Raum zugeordnet werden.
- Priorität und Punkte werden beim Laden abgeleitet. Die Priorität addiert Wichtigkeit (30), Dringlichkeit (20), Fälligkeit (50 bei Überfälligkeit, 40 heute, 30 morgen, 15 in zwei bis sieben Tagen) und einen Bonus von 5 bis einschließlich 30 Minuten Aufwand. Punkte entsprechen der Anzahl angefangener 15-Minuten-Blöcke multipliziert mit der Anstrengung.
- Sortierung nach Priorität absteigend, dann nach Fälligkeit aufsteigend mit fehlendem Datum am Ende, danach nach Erstellungszeit und ID. Die Fälligkeit wird anhand des UTC-Datums ausgewertet. Der nächste Abruf zeigt die aktuelle Priorität.

## 8. AI-Einsatz

AI (Claude) wurde genutzt, um Varianten vorzuschlagen, Schwachstellen zu finden und Vorschläge zu prüfen.

| AI-Beitrag | Bewertung durch das Team | Ergebnis |
| --- | --- | --- |
| Vorschlag Microservices mit Message Queue für die Neuberechnung der Prioritäten | Zu komplex für Semester und Teamgröße; Netzwerkaufrufe erschweren das 100-ms-Ziel | Abgelehnt, modularer Monolith gewählt ([ADR-0001](adr/0001-modularer-monolith.md)) |
| Priorität speichern und per zeitgesteuertem Job regelmäßig neu berechnen | Werte veralten zwischen zwei Läufen; zusätzlicher Job nötig. Bei wenigen Aufgaben pro Haushalt ist die Berechnung bei der Abfrage schnell genug | Abgelehnt, Berechnung zur Abfragezeit ([ADR-0002](adr/0002-prioritaet-zur-abfragezeit.md)) |
| JWT mit Refresh-Tokens für die Anmeldung | Mehr Aufwand und Fehlerquellen (Speicherung, Widerruf), kein Vorteil bei einer Domain | Abgelehnt, Session-Cookie |
| Risiko: gleichzeitiges Bearbeiten derselben Aufgabe | Berechtigt | Optimistic Locking (Versionsfeld) bei Bedarf in V2 |
| Risiko: Missbrauch von Einladungs- und Reset-Links | Berechtigt | Tokens nur als Hash speichern, mit Ablaufzeit |
