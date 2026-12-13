# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Schülerinnen und Schüler von 13 bis 18 Jahren, die in Pausen, Freistunden und nach der Schule
zusammen spielen. Sie öffnen die Seite statt großer Browser-Spieleportale: auf schwachen
Schul-Laptops mit Tastatur und Maus und genauso auf dem eigenen Handy. Meist spielen zwei bis
acht Leute, die sich kennen und im selben Raum oder Chat sitzen.

## Product Purpose

GiG ist eine Multiplayer-Spieleseite: sofort spielbar ohne Konto, mit Freunden per Lobby-Code,
mit wenigen, durchdachten Spielen von 5 bis 15 Minuten, die Aufbau haben (Upgrades, Comebacks,
Finale) und echte Interaktion zwischen den Spielern. Erfolg heißt: Nach einer Partie will die
Gruppe „noch eine Runde“.

## Positioning

Eigene Spiele statt Sammlung fremder Flash-Klone: wenige, gut gebaute Partien für eine Gruppe,
die sich kennt. Lobby per sechsstelligem Code, Bots füllen fehlende Plätze, alles im Browser.
Das Aushängeschild ist die Idee von Meme Dub Studio: Clips nachsprechen und automatisch nach
Lautstärke, Tonhöhe und Timing gewertet werden.

## Operating Context

- Schul-WLAN, schwache Laptops, oft ohne Mikrofon; Handy in der Pause.
- Gemessener Ping zum Render-Server rund 160 ms; der Server sendet 20 Zustände pro Sekunde.
- Lobby-Ablauf (Lobby erstellen, Code teilen, Beitreten, Bereit, Host startet) gefällt dem
  Betreiber und bleibt im Kern so.
- Der Betreiber (Jonas) pflegt die Seite selbst und braucht den Entwicklerbereich
  (Wartung, Sperren, Feedback).

## Capabilities and Constraints

- Stack: Node, Express, Socket.IO, Vanilla JS im Browser, Firebase (Konten), Supabase (Uploads),
  Render (Hosting). Kein Build-Schritt für den Client.
- Server rechnet alle Spiele autoritativ; der Browser schickt nur Eingaben.
- Gäste spielen sofort. Konten sind freiwillig, sichtbar und ohne Popup; sie speichern
  Coins, Avatar, Freunde und Käufe. Diese Daten dürfen nicht kaputtgehen.
- Coins gibt es nur für Runden mit mindestens zwei echten Menschen. Bots bekommen nie Coins und
  zählen nicht für Platzierungen bei Belohnungen.
- Coins kaufen nur Aussehen, Lobby-Spaß, Inhalte und Dinge für Freunde, nie einen Vorteil im
  Spiel. Gewünscht: Look im Spiel, Lobby-Spaß, freischaltbare Inhalte, Geschenke und
  gemeinsame Ziele mit Freunden.
- Spiele laufen ohne Mikrofon (außer Meme Dub), zu zweit, mit Bots oder solo, flüssig auf
  schwacher Hardware (Canvas 2D statt 3D für neue Spiele).
- Behaltene Spiele: Meme Dub Studio, Grand Prix, Sketch & Guess. Alle anderen werden nur
  ausgeblendet, nicht gelöscht.
- Offene Entscheidung: welche alten Konto-Funktionen (Freunde, Nachrichten, Shop, Glocke,
  Sparziel, Soundboard, Englisch) im ersten Schritt mitkommen.

## Brand Commitments

- Name: GiG (MultiplayerGames-GiG), Ersteller Jonas N.
- Eigene Namen, Grafiken und Sounds; keine Kopien fremder Spiele.
- Schrift: IBM Plex Sans und IBM Plex Mono, vom Betreiber ausdrücklich gewünscht.
- Geschmack des Betreibers: warme, aufeinander abgestimmte Farben mit einem passenden Akzent,
  weiche runde Ecken im Apple-Stil, ruhige Flächen, greifbare Bedienelemente, sehr übersichtlich.

## Evidence on Hand

- Live-Seite: https://multiplayergames-gig.onrender.com/
- 125 automatische Tests (`npm test`).
- Keine echten Nutzerzahlen oder Zitate vorhanden; nichts davon erfinden.

## Product Principles

1. Ein Klick bis zum Spiel. Nichts steht zwischen Startseite und Spielfeld.
2. Wenige Spiele, jedes fertig: Aufbau, Comeback, Finale, Feedback bei jeder Aktion.
3. Fair: gleiche Chancen für jede Stimme, jedes Gerät und jeden Ping; Coins nie für Vorteile.
4. Gemeinsam: jedes Spiel lebt von Interaktion zwischen den Spielern.
5. Im Spiel nur Spielfeld, Zeit und Punkte; alles ohne Scrollen sichtbar.

## Accessibility & Inclusion

- Texte mindestens 13 px auf dem Laptop und 16 px auf dem Handy; Kontrast nach WCAG AA.
- Bedienelemente mindestens 44 × 44 px auf Touch-Geräten.
- Nichts nur über Farbe; reduzierte Bewegung wird respektiert; Tastatur allein reicht.
