#!/usr/bin/env python3
"""Holt Preise, Bewertungen und Spielzeiten direkt von Steam und schreibt seite/games.json.

Preise und Bewertungen werden bei jedem Lauf für alle Spiele erneuert, Spielzeiten
reihum (die ältesten zuerst). Fällt etwas aus, bleibt der bisherige Wert stehen.
Es werden nur Spielzeiten verarbeitet, keine Namen oder IDs von Spielern gespeichert.

Aufruf: python3 abruf.py [Anzahl Spiele, deren Spielzeit erneuert wird]
"""
import json
import pathlib
import statistics
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo

# --- Einstellungen ---------------------------------------------------------
AUSREISSER_FAKTOR = 10   # Spielzeiten unter 1/10 oder über dem 10-Fachen des Medians fallen weg
SEITEN_PRO_SPIEL = 3     # je 100 Rezensionen
MIN_REZENSIONEN = 30     # darunter gilt die Spielzeit als zu unsicher
MIN_ALTER_TAGE = 90      # nur ältere Rezensionen: deren Autoren hatten Zeit zum Spielen
SPIELZEITEN_PRO_LAUF = 500
ABFRAGEN_PRO_SEKUNDE = 4
# ---------------------------------------------------------------------------

ORDNER = pathlib.Path(__file__).resolve().parent
LISTE = ORDNER / "spiele.txt"
ZIEL = ORDNER / "seite" / "games.json"
API = "https://api.steampowered.com/"

_sperre = threading.Lock()
_naechste = 0.0


def hole(url, versuche=5):
    """JSON laden, dabei das Tempo begrenzen und bei Sperren (429) warten."""
    global _naechste
    for i in range(versuche):
        with _sperre:
            jetzt = time.monotonic()
            start = max(jetzt, _naechste)
            _naechste = start + 1 / ABFRAGEN_PRO_SEKUNDE
        time.sleep(start - jetzt)
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError, ValueError, ConnectionError) as e:
            if i == versuche - 1:
                raise
            gesperrt = isinstance(e, urllib.error.HTTPError) and e.code == 429
            print("Steam bremst, kurze Pause" if gesperrt else f"Neuer Versuch: {e}", flush=True)
            time.sleep((30 if gesperrt else 3) * (i + 1))


def dienst(pfad, anfrage):
    url = API + pfad + "?input_json=" + urllib.parse.quote(json.dumps(anfrage))
    return hole(url).get("response", {})


def median_ohne_ausreisser(minuten):
    """Gibt (Median ohne Ausreißer, Anzahl verwendeter Werte) zurück."""
    m = statistics.median(minuten)
    rest = [x for x in minuten if m / AUSREISSER_FAKTOR <= x <= m * AUSREISSER_FAKTOR]
    return round(statistics.median(rest)), len(rest)


def spielzeiten(appid, **zusatz):
    werte, cursor = [], "*"
    for _ in range(SEITEN_PRO_SPIEL):
        # filter 1 = neueste zuerst, purchase_type 1 = alle Käufe
        d = dienst("IUserReviewsService/GetAppReviews/v1/", {
            "appid": appid, "filter": 1, "languages": ["all"], "purchase_type": 1,
            "num_per_page": 100, "cursor": cursor, **zusatz})
        rezensionen = d.get("reviews") or []
        werte += [r["author"].get("playtime_forever", 0) for r in rezensionen]
        cursor = d.get("cursor")
        if len(rezensionen) < 100 or not cursor:
            break
    return [w for w in werte if w > 0]


def spielzeit(appid):
    grenze = int(time.time()) - MIN_ALTER_TAGE * 86400
    # Erst ein Jahr abfragen (für Steam viel schneller), nur bei zu wenigen Rezensionen alles
    werte = spielzeiten(appid, date_range_start=grenze - 365 * 86400, date_range_end=grenze)
    if len(werte) < SEITEN_PRO_SPIEL * 50:
        werte = spielzeiten(appid, date_range_start=1, date_range_end=grenze)
    if len(werte) < MIN_REZENSIONEN:  # neues Spiel: alle Rezensionen nehmen
        werte = spielzeiten(appid)
    return median_ohne_ausreisser(werte) if len(werte) >= MIN_REZENSIONEN else (0, len(werte))


def neue_spiele():
    """Aktuell viel gespielte und viel verkaufte Spiele laut Steam."""
    ids = []
    try:
        ids += [r["appid"] for r in hole(API + "ISteamChartsService/GetMostPlayedGames/v1/")["response"]["ranks"]]
        shop = hole("https://store.steampowered.com/api/featuredcategories?cc=de")
        for k in ("top_sellers", "new_releases", "specials"):
            ids += [i["id"] for i in shop[k]["items"] if i.get("type", 0) == 0]
    except Exception as e:
        print("Charts nicht erreichbar, weiter mit der bisherigen Liste:", e)
    return ids


def shopdaten(ids):
    gefunden = {}
    for i in range(0, len(ids), 50):
        d = dienst("IStoreBrowseService/GetItems/v1/", {
            "ids": [{"appid": a} for a in ids[i:i + 50]],
            "context": {"language": "german", "country_code": "DE"},
            "data_request": {"include_reviews": True}})
        for s in d.get("store_items", []):
            if s.get("success") != 1 or s.get("type", 0) != 0 or not s.get("visible"):
                continue
            kauf = s.get("best_purchase_option")
            if s.get("is_free"):
                preis = normal = 0
            elif kauf and "final_price_in_cents" in kauf:
                preis = int(kauf["final_price_in_cents"])
                normal = int(kauf.get("original_price_in_cents", preis))
            else:
                continue  # in Deutschland nicht käuflich
            r = s.get("reviews", {}).get("summary_filtered", {})
            if not r.get("review_count"):
                continue
            gefunden[s["appid"]] = {"id": s["appid"], "n": s["name"], "p": preis, "o": normal,
                                    "r": r["percent_positive"], "c": r["review_count"]}
    return gefunden


def speichern(spiele):
    zeilen = (json.dumps(g, ensure_ascii=False, separators=(",", ":")) for g in spiele.values())
    ZIEL.write_text("[\n" + ",\n".join(zeilen) + "\n]\n", encoding="utf-8")


def main():
    anzahl = int(sys.argv[1]) if len(sys.argv) > 1 else SPIELZEITEN_PRO_LAUF
    heute = datetime.now(ZoneInfo("Europe/Berlin")).date().isoformat()
    alt = {g["id"]: g for g in json.loads(ZIEL.read_text("utf-8"))} if ZIEL.exists() else {}
    bekannt = [int(z) for z in LISTE.read_text().split()]
    ids = list(dict.fromkeys(bekannt + neue_spiele()))

    spiele = shopdaten(ids)
    print(f"{len(spiele)} von {len(ids)} Spielen mit deutschem Preis")
    if len(spiele) < len(bekannt) * 0.7:
        sys.exit("Zu wenige Spiele erhalten, die bisherigen Daten bleiben unverändert.")

    for a, g in spiele.items():
        v = alt.get(a, {})
        g.update(m=v.get("m", 0), k=v.get("k", 0), z=v.get("z", ""), s=heute)

    dran = sorted(spiele, key=lambda a: spiele[a]["z"])[:anzahl]
    fehler = 0

    def erneuern(a):
        try:
            return a, spielzeit(a)
        except Exception as e:
            print("Spielzeit fehlt:", a, e)
            return a, None

    with ThreadPoolExecutor(4) as pool:
        for nr, (a, wert) in enumerate(pool.map(erneuern, dran), 1):
            if wert is None:
                fehler += 1
            else:
                spiele[a].update(m=wert[0], k=wert[1], z=heute)
            if nr % 50 == 0:
                print(nr, "Spiele fertig", time.strftime("%H:%M:%S"), flush=True)
                speichern(spiele)  # Zwischenstand, falls der Lauf abbricht
    print(f"{len(dran) - fehler} Spielzeiten erneuert, {fehler} Fehler")
    if dran and fehler > len(dran) / 2:
        sys.exit("Zu viele Fehler, die bisherigen Daten bleiben unverändert.")

    speichern(spiele)
    LISTE.write_text("".join(f"{a}\n" for a in bekannt + [a for a in ids if a in spiele and a not in set(bekannt)]))


if __name__ == "__main__":
    main()
