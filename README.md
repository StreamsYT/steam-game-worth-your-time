# Stunden pro Euro

Zeigt für beliebte Steam-Spiele, wie viele Stunden Spielzeit man für sein Geld bekommt, mit Preis, Bewertung und einem Urteil.

- `seite/`: die Webseite (Schrift Sofia Sans, Open Font License). Alle HTML-Seiten sind per `noindex` vor Suchmaschinen verborgen, zum Freigeben die Zeile entfernen
- `abruf.py`: holt die Daten von Steam, braucht nur Python 3.13 und keinen Schlüssel
- `.github/workflows/nacht.yml`: aktualisiert und veröffentlicht die Seite jede Nacht
- Zweig `daten`: die abgerufenen Daten, immer nur der neueste Stand

## Was wie oft erneuert wird

Preise, Rabatte und Bewertungen aller erhältlichen Spiele jede Nacht. Spielzeiten nach Alter des Spiels: im ersten Jahr wöchentlich, bis drei Jahre alle 45 Tage, danach jährlich. Bekommt ein Spiel plötzlich viele neue Rezensionen, kommt es früher dran.

## Spielzeit

Median aus bis zu 300 Steam-Rezensionen, die mindestens 90 Tage alt sind, bei neuen Spielen auch jüngere. Spielzeiten unter einem Zehntel oder über dem Zehnfachen des ersten Medians gelten als Ausreißer und fallen weg. Danach wird der Median neu berechnet. Unter 30 Rezensionen gibt es kein Urteil. Alle Grenzen und Abstände stehen oben in `abruf.py`.

Wer eine Rezension schreibt, spielt oft länger als andere Käufer. Die Werte liegen deshalb eher zu hoch.

## Lokal ansehen

    python3 abruf.py 1
    cp -r daten/spiele-*.json daten/cover daten/tag daten/neu.json seite/
    python3 -m http.server -d seite

Kein Angebot von Valve oder Steam.
