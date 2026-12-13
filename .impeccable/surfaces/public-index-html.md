---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: []
---

## Scope

Startseite, Lobby, Ergebnis und Spiel-Oberfläche (HUD) des neuen GiG-Clients. Modus: Operate.
Aufgabe: in einem Klick ins Spiel, mit Freunden per Code, im Spiel nur Spielfeld, Zeit, Punkte.

## Feedback des Betreibers (2026-12-12)

- Spieleabend ist die richtige Richtung.
- Erster Entwurf zu unübersichtlich: Meme-Dub-Kachel viel zu groß, alle Spiele gleich groß.
- Lobby erstellen und Code eingeben waren zu klein; das braucht eine eigene, große Fläche.
- Lobby-Code-Ablauf wie bisher beibehalten.

## Direction contract

THESIS: GiG ist ein Spieleabend auf dem Tisch: jedes Spiel eine farbige Schachtel, jeder Spieler eine Holzfigur. Verweigert wird die Portal-Wand aus hundert kleinen Vorschaubildern.
OWN-WORLD: Dunkle Tischkante #2b1f17 als Schale, Spielbrett-Karton #f1e6d3 als Grund. Jedes Spiel besitzt eine volle Farbe (Orange #e8662c, Ocker #e5a630, Ziegel #c2452f, Petrol #2f8a78, Pflaume #6b4a7a) mit dunkler Deckelkante unten. Holzfiguren als Spieler-Marker, flache Farben, IBM Plex Sans und Mono, runde Ecken 14–20 px, drückbare Knöpfe mit Unterkante.
STORY: Besucher sieht sofort zwei Wege: links „Mit Freunden“ (Lobby erstellen, Code eingeben), rechts das Regal mit sechs gleich großen Schachteln. Er versteht: ein Klick startet, Bots füllen auf. Er spielt, seine Figur rückt auf der Saison-Leiste vor.
FIRST VIEWPORT: Kopfzeile (Logo, Coins, Profil). Links 320 px Freunde-Fläche: großer Knopf „Lobby erstellen“, darunter sechs Code-Felder mit „Beitreten“. Rechts 3 × 2 gleich große Schachteln. Unten über volle Breite die Saison-Leiste mit Figur. Alles bei 1280 × 800 ohne Scrollen.
FORM: Spieleabend-Schachtelregal mit Punkteleiste, Kandidat 7 von 7 der eigenen Liste; seed:251bb1b4bcc815c6. Signatur: Holzfigur rückt auf der Punkteleiste vor (Saison, Lobby, Ergebnis).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
