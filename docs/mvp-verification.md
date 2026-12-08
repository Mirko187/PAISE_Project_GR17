# MVP-Verifikation

## Funktionsprüfung

Der TypeScript-Build und die drei Tests für Priorität, Punkte und Sortierung waren erfolgreich. Der Integrationstest lief gegen die gestartete Docker-Compose-Anwendung mit PostgreSQL 17 und Mailpit. Er prüfte Registrierung, Einladungen inklusive Ablauf, falscher Adresse und Wiederverwendung, Zugriff durch Nichtmitglieder, gleichzeitige Übernahme, Aufgabenstatus, Admin-Nachfolge, Freigabe offener Aufgaben, ausgeblendete Datensätze, Passwort-Reset und Logout. Chrome prüfte die Anmeldung und den Wechsel von Aufgabenliste zu Aufgabendetail bei 390 und 1280 Pixeln Breite.

Nach einem Neustart von PostgreSQL und App stimmten Anzahl und Prüfsumme der 2.002 Aufgaben mit dem Ausgangszustand überein. Nach einem `pg_dump` und `pg_restore` in eine separate Testdatenbank stimmten beide Werte erneut überein.

## Antwortzeit (NFA-05)

`npm run benchmark` lief lokal auf Windows gegen die Docker-Desktop-Installation mit acht für die App verfügbaren logischen CPUs. Zehn parallele Clients arbeiteten in je einem Haushalt mit 100 Aufgaben. Der Client maß bis zum Ende der HTTP-Antwort. Registrierung, Datenerzeugung und Aufwärmen fanden vor der Messung statt. Login und Einladungsversand an Mailpit wurden mitgemessen. Bei Reset-Anfragen wurde die HTTP-Antwort gemessen, da die Zustellung danach im Hintergrund weiterläuft.

| Anfrage | Anzahl | p50 | p99 | Unter 100 ms |
| --- | ---: | ---: | ---: | ---: |
| Aufgabenliste | 1.600 | 30,8 ms | 83,2 ms | 99,56 % |
| Aufgabe speichern | 100 | 46,4 ms | 111,1 ms | 97,00 % |
| Login | 100 | 138,8 ms | 285,9 ms | 0,00 % |
| Passwort-Reset anfordern | 100 | 33,7 ms | 49,4 ms | 100,00 % |
| Einladung senden | 100 | 66,7 ms | 103,9 ms | 97,00 % |
| **Gesamt** | **2.000** | **32,3 ms** | **195,9 ms** | **94,35 %** |

Die geforderten 99 % unter 100 ms wurden in diesem Lastfall verfehlt. Der Login verursachte 100 der 113 Überschreitungen. Die Vergrößerung des Node.js-Worker-Pools auf acht Threads verschlechterte das Gesamtergebnis im Vergleichslauf auf 93,15 %. Die Anwendung verwendet die Standardeinstellung.

## Offene Abnahme

Die lokale Demo und die automatisierten Funktionsprüfungen sind abgeschlossen. Eine moderierte Bedienungsprüfung mit Testpersonen steht aus. Die Messwerte gelten für die lokale Umgebung. Ein späteres öffentliches Deployment muss mit dessen Infrastruktur und E-Mail-Dienst separat gemessen werden.
