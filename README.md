# Stunden pro Euro

Zeigt für beliebte Steam-Spiele, wie viele Stunden Spielzeit man für sein Geld bekommt, mit Preis, Bewertung und einem Urteil.

- `seite/`: die Webseite, `seite/games.json` enthält die Daten
- `abruf.py`: holt die Daten von Steam, braucht nur Python 3.13 und keinen Schlüssel
- `spiele.txt`: Steam-IDs der Spiele, neue aus den Steam-Charts kommen automatisch dazu
- `.github/workflows/nacht.yml`: aktualisiert und veröffentlicht die Seite jede Nacht

## Spielzeit

Median aus bis zu 300 Steam-Rezensionen, die mindestens 90 Tage alt sind. Spielzeiten unter einem Zehntel oder über dem Zehnfachen des ersten Medians gelten als Ausreißer und fallen weg. Danach wird der Median neu berechnet. Unter 30 Rezensionen gibt es kein Urteil. Die Grenzen stehen oben in `abruf.py`.

Wer eine Rezension schreibt, spielt oft länger als andere Käufer. Die Werte liegen deshalb eher zu hoch.

## Einrichten

Unter Settings > Pages bei „Source“ den Eintrag „GitHub Actions“ wählen und danach unter Actions den Ablauf einmal starten.

## Lokal ansehen

    python3 -m http.server -d seite

Kein Angebot von Valve oder Steam.
