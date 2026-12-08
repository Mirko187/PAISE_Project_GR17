# Implementierungsplan für den MVP

**Status:** Arbeitsentwurf. Die Checklisten und Vorschläge können im Team direkt ergänzt und geändert werden.

Der MVP ist fertig, wenn ein Haushaltsmitglied ein Konto erstellen, einen Haushalt anlegen und eine zweite Person einladen kann. Beide können Aufgaben erfassen und nach berechneter Priorität sortieren. Die zweite Person kann eine Aufgabe übernehmen, abschließen und wieder öffnen. Die Liste zeigt, warum eine Aufgabe weiter oben steht.

Grundlage sind die [Anforderungen](requirements.md), der [MVP-Umfang](mvp.md) und die [Architektur](architecture.md). Der Stack besteht aus Node.js, TypeScript, Express, EJS, PostgreSQL, `pg`, Better Auth und SMTP. Die Anwendung bleibt ein modularer Monolith mit den Bereichen Konto, Haushalt, Aufgaben und Priorisierung.

## Entscheidungen vor der Umsetzung der jeweiligen Funktion

Die folgenden Vorschläge sind noch nicht beschlossen. Die Einrichtung des Projekts kann parallel beginnen.

| Entscheidung | Vorschlag zur Diskussion | Benötigt für |
| --- | --- | --- |
| Rechte im Haushalt | Ersteller wird Admin. Admins können umbenennen, löschen und einladen. Mitglieder können Aufgaben bearbeiten, übernehmen und zuweisen. Festlegen, wer Aufgaben löschen, abschließen oder wieder öffnen darf und was beim Austritt des letzten Admins passiert. -> OK | Haushalt, Aufgaben |
| Aufgabenstatus | `OPEN → IN_PROGRESS → DONE`. Festlegen, ob „Bearbeitung starten“ eine eigene Aktion ist (Nein), ob ein direkter Abschluss aus `OPEN` erlaubt ist (Ja) und welchen Status eine wieder geöffnete Aufgabe erhält (Open). | Aufgaben |
| Prioritätsregel | Mit einem additiven Score starten. Wichtigkeit, Dringlichkeit und Fälligkeit tragen getrennt bei. Überfällige Aufgaben erhalten einen Zuschlag, Aufgaben ohne Termin keinen Fälligkeitszuschlag. Gewichtung und Beitrag der Zeitkategorie anhand gemeinsamer Beispielaufgaben entscheiden. | Priorisierung |
| Aufgabenpunkte und Zeitkategorie | Punkteformel aus Minuten und Anstrengung (1–5) festlegen. Vorschlag für die aus Minuten abgeleitete Kategorie: bis 30, 31 bis 60 und über 60 Minuten. -> OK | Aufgaben, Priorisierung |
| Datum und Aktualisierung | Ein gemeinsames Datum in einer festgelegten Zeitzone verwenden (UTC + Lokalizierung). Festlegen, ob für eine offen gelassene Liste neben der Neuberechnung beim Abruf auch eine automatische Aktualisierung nötig ist. | Priorisierung |
| Löschung und Aufbewahrung | Klären, wie die geforderte Aufbewahrung von mindestens einem Jahr für abgeschlossene Aufgaben und für ausdrücklich gelöschte Aufgaben oder Haushalte gilt. | Datenmodell, Betrieb |
| Messung der Antwortzeit | Vor dem Test Datensatz, parallele Nutzer, Testumgebung und einbezogene Routen festlegen. E-Mail-Versand und Passwortoperationen ausdrücklich bei der Festlegung berücksichtigen. | Abnahme |

Die Reihenfolge bei gleicher Priorität ist bereits in [ADR-0002](adr/0002-prioritaet-zur-abfragezeit.md) festgelegt: zuerst Fälligkeit, danach Erstellungsdatum. Für die Umsetzung noch festlegen, wo fehlende Fälligkeiten stehen und in welche Richtung nach Erstellungsdatum sortiert wird.

## 1. Projektgrundlage und lokale Entwicklung

- [] TypeScript- und Express-Projekt mit EJS einrichten. Startseite, Layout und CSS für Desktop und Smartphone anlegen.
- [ ] PostgreSQL für die lokale Entwicklung bereitstellen und versionierte SQL-Migrationen einrichten. Better-Auth-Schema vor den Fachmigrationen anwenden, die auf Benutzer verweisen.
- [ ] Start-, Build- und Testbefehle dokumentieren. Eine Beispielkonfiguration für Datenbank, Basis-URL, Authentifizierung und SMTP ohne echte Zugangsdaten einchecken.
- [ ] Einen lokalen Mailfänger für Einladungs- und Reset-Tests einrichten.

**Abnahme.** Ein Teammitglied kann einen frischen Checkout mit einer leeren Datenbank starten und die Startseite öffnen.

## 2. Konten, Haushalte und Einladungen

- [ ] Registrierung, Login, Logout und Passwort-Reset mit Better Auth und EJS-Formularen umsetzen.
- [ ] Haushalte und Mitgliedschaften anlegen. Erstellen, Anzeigen, Umbenennen, Löschen und Verlassen nach den vereinbarten Rollenregeln umsetzen.
- [ ] Einladungen per E-Mail verschicken. Ablauf, einmalige Annahme und Bindung an die eingeladene Adresse prüfen.
- [ ] Sitzung und Mitgliedschaft auf dem Server durchsetzen. Schreibende Formulare gegen CSRF schützen.

**Abnahme.** Zwei getrennte Konten können über eine Einladung demselben Haushalt beitreten. Ein drittes Konto kann dessen Daten auch über eine direkte URL weder sehen noch ändern. Ein Passwort-Reset funktioniert mit einem gültigen Link.

## 3. Aufgaben und Zuständigkeit

- [ ] Aufgaben mit Titel, Beschreibung, optionaler Fälligkeit, geschätzten Minuten, Anstrengung, Dringlichkeit und Wichtigkeit erfassen. Erstellen, Anzeigen, Bearbeiten und Löschen umsetzen und Eingaben auf dem Server prüfen.
- [ ] Aufgaben manuell an Haushaltsmitglieder zuweisen und freiwillige Übernahme ermöglichen. Gleichzeitige Übernahmeversuche dürfen nur einen Gewinner haben.
- [ ] Statusübergänge für Start, Abschluss und Wiederöffnung nach der vereinbarten Regel umsetzen. Beim Austritt eines Mitglieds dessen offene Zuständigkeiten zusammen mit der Mitgliedschaft in einer Transaktion ändern.
- [ ] Haushaltsliste und persönliche Liste umsetzen. Status und Zuständigkeit als Filter in der Haushaltsliste anbieten.

**Abnahme.** Zwei Mitglieder können eine Aufgabe erstellen, bearbeiten, zuweisen oder übernehmen, abschließen und wieder öffnen. Die Ansichten zeigen den aktuellen Zustand. Beim Austritt werden offene Aufgaben wieder verfügbar.

## 4. Priorität und Aufgabenpunkte

- [ ] Priorität, Begründungen, Zeitkategorie und Punkte als TypeScript-Funktionen implementieren. Der Prioritätsfunktion das aktuelle Datum als Eingabe übergeben, damit Grenzfälle reproduzierbar bleiben.
- [ ] Ergebnisse beim Abruf ableiten und in den EJS-Ansichten anzeigen. Priorisierte Listen nach Score und bei Gleichstand nach ADR-0002 sortieren.
- [ ] Mit festen Beispielen prüfen, wie sich Dringlichkeit, Wichtigkeit, Zeitkategorie, Änderungen der Fälligkeit und der Wechsel von heute zu überfällig auswirken. Aufgaben ohne Fälligkeit und Gleichstände abdecken.

**Abnahme.** Die Liste zeigt zu jeder Aufgabe ihre Punkte und verständliche Gründe für die Priorität. Ein erneuter Abruf mit einem späteren Datum aktualisiert die Reihenfolge, wenn sich die Prioritäten ändern.

## 5. Bereitstellung und MVP-Abnahme

- [ ] Eine Instanz der Anwendung als Docker-Container mit PostgreSQL, HTTPS und SMTP bereitstellen. Migrationen beim Deployment einplanen und persistente Speicherung sowie Backups mit einem Wiederherstellungstest prüfen.
- [ ] Den vollständigen Ablauf vom ersten Konto bis zur Wiederöffnung einer Aufgabe mit zwei Konten auf Desktop und Smartphone durchspielen. Abgelaufene Einladungen und Reset-Links, unberechtigte Zugriffe und gleichzeitige Übernahmeversuche gezielt prüfen.
- [ ] Die Antwortzeiten unter den vereinbarten Testbedingungen messen. Für NFA-05 müssen mindestens 99 % der gemessenen Anfragen unter 100 ms liegen. Messbedingungen, Ergebnisse und offene Abweichungen dokumentieren.
- [ ] Startanleitung, Demo-Ablauf und bekannte Einschränkungen festhalten. Rückmeldung von Testpersonen zur Bedienung dokumentieren.

**Abnahme.** Die Demo ist aus einem frischen Deployment reproduzierbar. Die Ergebnisse zu den funktionalen und nicht-funktionalen Anforderungen sind dokumentiert.

Wiederkehrende Aufgaben, Benachrichtigungen, automatische Zuweisung und Punktekonten gehören zu V2. KI-gestützte Planung gehört zu V3.
