Webseite:
https://multiplayergames-gig.onrender.com/

## Projektanleitungen

- [v7.1: Erstellerprofil, Abzeichen und neue Spielcover](UPDATE-v7.1.md)

- [v7: Dein Charakter, deine Crew – sechs Spiele, Spielmenü und Pixelanimationen](UPDATE-v7.md)

- [v6: lebendige Pixelavatare und Kontofortschritt](UPDATE-v6.md)
- [v5-Update und Installation](UPDATE-v5.md)
- [Firebase, Supabase, Render und lokale Entwicklung](SETUP.md)

## Update v7.2

Garage mit Fahrzeug-Vorschauen und Spuren, neue Karosserien, mehr Platz und Anpassung im Profil, kompakter Teammodus sowie einheitliche Cover für alle 26 Spiele: [Details und Validierung](UPDATE-v7.2.md).

## Update v7.3

Lobby- und Profilkorrekturen, sichere Overlay-Bedienung, zuverlässiger Banner-Upload, goldenes Erstellerprofil sowie private Favoriten, Spieleabende und Rückblicke: [Details und Validierung](UPDATE-v7.3.md).

## Update v7.4

Freies Zeichnen und gemeinsame Galerie in Sketch Suspect, stabile Zeitsteuerung, erreichbare One-Tap-Ziele und Mehrspieler-/Zuschauerprüfungen für alle 26 Spiele: [Details und Validierung](UPDATE-v7.4.md).

## Update v8.0

Alle 26 Spielansichten überarbeitet, Monster Trails mit Checkpoints und getrennter Balance-Steuerung, sechs neue Golfbahnen samt gemeinsamer Scorecard, neue 3D-Fahrzeuge und Kamera sowie korrigierter Ping und weicher Bannerübergang: [Änderungen und Prüfungen](UPDATE-v8.md).

## Update v9.0

Freundesliste mit Suche und Präsenz, Lobby-Einladungen, private Nachrichten und Vergleiche, Wunschlisten und Geschenke, erspielbare Kosmetik, Avatar-Reaktionen und gespeicherte Steuerung. Dazu Pixel Relay mit freien Farben, direkte Revanche, gemeinsame Lobby-Rückkehr und wesentlich längere Monster Trails: [Änderungen, Betrieb und Prüfungen](UPDATE-v9.md).

## Update v10.0

Deutsch/English, eigene Freundespalte, Benachrichtigungsglocke mit Erstellerneuigkeiten und optionalen Coin-Aktionen, Soundboard in jedem Spiel, Shop-Anprobe und höhere Preise. Dazu faire feste Belohnungen für längere Spiele, kräftigere Golfschläge und Meme-Dub-Start erst mit eigener Audiospur: [Bedienung, Betrieb und Prüfungen](UPDATE-v10.md).

## Update v11.0

Automatisch gesicherte Pixel-Relay-Zeichnungen, klarere Freunde und Einladungen, direkte Soundboard-Buttons in jedem Spiel, Flaggen und ein größerer Open-Source-Bereich. Dazu echte Fehlermeldungen und Ideen mit privatem Ersteller-Postfach, Status und Antwort sowie ein persönliches Shop-Sparziel: [Bedienung, Betrieb und Prüfungen](UPDATE-v11.md).

## Update v12.0

Size It Up als verdeckte Multiplayer-Tageschallenge mit 625 Größenvergleichen und einem gewerteten Versuch pro Tag. Dazu ein geschützter Entwicklerbereich für Feedback, Aufgaben, Neuigkeiten, Kontosperren und Wartung, korrigierte Freundedialoge sowie sichtbarere Begleiter in Profil, Lobby und Podium: [Bedienung, Betrieb und Prüfungen](UPDATE-v12.md).

## Gemeinsamer Server für alle GiG-Spiele

Auf Render läuft GiG Games zusammen mit GiG-Drift (`/drift/`) und GiG-Race (`/race/`) in einem Dienst. So reichen die freien Stunden für alle drei. `gig.js` verteilt die Anfragen, `scripts/gig-build.sh` holt beim Bauen die beiden anderen Spiele frisch von GitHub nach `apps/`.

| Render-Feld | Wert |
|---|---|
| Build Command | `bash scripts/gig-build.sh` |
| Start Command | `node gig.js` |
| Health Check Path | `/health` |

Ein neuer Stand von GiG-Drift oder GiG-Race kommt erst mit dem nächsten Deploy dieses Dienstes online. `node server.js` startet GiG Games weiter allein.
