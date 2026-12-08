# Hosting

Zu hosten sind ein Docker-Container für die Node.js-Anwendung mit Express und EJS sowie eine PostgreSQL-Datenbank. Die Preise sind Stand November 2026 und können sich ändern.

## Vergleich

| Anbieter | Modell | Kosten pro Monat (ca.) | Datenbank | Aufwand | Bewertung |
| --- | --- | --- | --- | --- | --- |
| **Azure for Students** | PaaS (App Service + Azure Database for PostgreSQL) | 0 € für das Team: 100 $ Guthaben für 12 Monate, ohne Kreditkarte | Verwaltet | Mittel | Kostenlos für Studierende, verwaltete Datenbank, Erfahrung mit Azure DevOps im Team vorhanden |
| **Render** | PaaS | ca. 13 $ (Starter Web Service 7 $ + Postgres Basic 6 $) | Verwaltet | Gering | Sehr einfach (Deploy aus Git) |
| **Railway** | PaaS, nutzungsbasiert | ab 5 $ (Hobby, inkl. 5 $ Nutzung; darüber wird nach Verbrauch abgerechnet) | Verwaltet | Gering | Einfach, Kosten schwerer vorherzusagen |
| **Hetzner Cloud** | Eigener Server (VPS) | ca. 6 € (CX23) | Selbst betreiben (Docker Compose) | Hoch | Günstigster Server, aber Updates, Backups und Sicherheit liegen beim Team |

## Empfehlung

**Azure for Students.** Für die Projektdauer entstehen keine Kosten, die Datenbank wird verwaltet (Backups inklusive), und das Team kennt Azure bereits über Azure DevOps.

Falls das Guthaben aufgebraucht ist, ist **Render** die einfachste Alternative und **Hetzner** die günstigste.

## Quellen

- [Azure for Students: Angebot](https://azure.microsoft.com/en-us/offers/ms-azr-0170p/) und [FAQ](https://learn.microsoft.com/en-us/azure/education-hub/faq)
- [Render: Kosten für Web Service + Postgres](https://render.com/articles/how-much-does-cloud-application-hosting-cost-for-small-businesses)
- [Railway: Preispläne](https://docs.railway.com/pricing/plans)
- [Hetzner Cloud: Preise nach der Anpassung im Juni 2026 (Better Stack)](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/)

## Betrieb außerhalb der lokalen Demo

Das Docker-Image aus dem Repository ausliefern und den App-Port 3000 hinter einen HTTPS-Reverse-Proxy oder den HTTPS-Endpunkt der Hosting-Plattform legen. `APP_BASE_URL` auf die öffentliche HTTPS-Adresse setzen. Better Auth und der Formularschutz setzen damit sichere Cookies. `/healthz` prüft den Datenbankzugriff und ob die Fachmigration verfügbar ist.

Eine persistente PostgreSQL-Datenbank bereitstellen und `DATABASE_URL` mit der vom Anbieter vorgesehenen TLS-Konfiguration setzen. `BETTER_AUTH_SECRET` als zufälliges Geheimnis mit mindestens 32 Zeichen hinterlegen. Für den produktiven Mailversand `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` sowie bei Bedarf `SMTP_USER` und `SMTP_PASSWORD` konfigurieren. `SMTP_REQUIRE_TLS=true` verlangt STARTTLS, `SMTP_SECURE=true` verwendet direkt TLS. Lokale Compose-Zugangsdaten und Mailpit sind für die Demo vorgesehen.

Automatische Datenbank-Backups beim Anbieter aktivieren. Vor einem Update ein Backup anlegen und nach dem Start die Migration und `/healthz` prüfen. Für einen Restore-Test ein Backup in eine separate Datenbank einspielen und die Daten dort prüfen, bevor die Anwendung auf die wiederhergestellte Datenbank umgestellt wird.
