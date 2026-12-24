#!/usr/bin/env python3
"""Holt Preise, Bewertungen und Spielzeiten aller Spiele direkt von Steam in den Ordner daten/.

Preise und Bewertungen werden bei jedem Lauf für den ganzen Katalog erneuert. Spielzeiten
kommen dazu, solange die Zeit reicht: erst fehlende (beliebteste zuerst), dann veraltete.
Es werden nur Spielzeiten verarbeitet, keine Namen oder IDs von Spielern gespeichert.

Aufruf: python3 abruf.py [Minuten für Spielzeiten]
"""
import hashlib
import itertools
import json
import math
import os
import pathlib
import shutil
import statistics
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from zoneinfo import ZoneInfo

# --- Einstellungen ---------------------------------------------------------
AUSREISSER_FAKTOR = 10   # Spielzeiten unter 1/10 oder über dem 10-Fachen des Medians fallen weg
SEITEN_PRO_SPIEL = 3     # je 100 Rezensionen
MIN_REZENSIONEN = 30     # darunter gilt die Spielzeit als zu unsicher
MIN_ALTER_TAGE = 90      # nur ältere Rezensionen: deren Autoren hatten Zeit zum Spielen
# Spielzeit erneuern: (Spiel höchstens so viele Tage alt, Abstand in Tagen)
ABSTAENDE = [(365, 7), (3 * 365, 45), (float("inf"), 365)]
ABSTAND_ZU_WENIG_DATEN = 90
ANSTURM = 1.2            # 20 % mehr Rezensionen seit der letzten Messung: Spiel kommt früher dran
MINUTEN_PRO_LAUF = 110
ABFRAGEN_PRO_SEKUNDE = 6
PARALLEL = 8
ERSTER_TEIL = 5000       # so viele Spiele lädt die Webseite sofort, den Rest danach
# Kategorien der Webseite und die Steam-Tags, die dazu zählen
KATEGORIEN = {
    "Action": [19], "Abenteuer": [21], "Rollenspiel": [122], "Strategie": [9], "Simulation": [599],
    "Shooter": [1774, 1663], "Aufbau & Management": [1643, 4328, 12472], "Survival": [1662],
    "Open World": [1695], "Roguelike": [1716, 3959], "Rätsel": [1664], "Plattformer": [1625],
    "Horror": [1667], "Sport": [701], "Rennspiel": [699], "MMO": [128, 1754], "Visual Novel": [3799], "Gelegenheitsspiel": [597],
}
# Block "Neu und lohnenswert": je Steam-Kategorie ein Spiel. Dahinter die Hauptkategorie, die
# bei dem Spiel weit vorn stehen muss (None: die Steam-Kategorie allein genügt).
NEU_KATEGORIEN = {
    "Action": "Action", "Abenteuer": "Abenteuer", "Rollenspiel": "Rollenspiel", "Strategie": "Strategie",
    "Simulation": "Simulation", "Shooter": "Shooter", "Management": "Aufbau & Management",
    "Survival": "Survival", "Open World": "Open World", "Roguelike": "Roguelike", "Rätsel": "Rätsel",
    "Plattformer": "Plattformer", "Horror": "Horror", "Sport": "Sport", "Rennspiel": "Rennspiel",
    "Visual Novel": "Visual Novel", "Gelegenheitsspiel": "Gelegenheitsspiel", "Koop": None,
}
NEU_TAGE = (90, 180, 365)  # erst die frischesten, notfalls ältere
NEU_MIN_REZENSIONEN = 300
NEU_MIN_STICHPROBE = 80    # Spielzeiten nach Abzug der Ausreißer
NEU_MIN_POSITIV = 85
NEU_MAX_KOSTEN = 0.5       # Euro je Stunde zum Normalpreis, also mindestens "Sehr gut"
NEU_OHNE = ["Idler", "Desktop-Begleiter", "Clicker"]  # laufen nebenher, ihre Stunden sagen wenig aus
MIN_TAG_ANTEIL = 0.3     # Tags mit weniger als 30 % der Stimmen des drittstärksten Tags zählen nicht
MIN_TAG_ANTEIL_FILTER = 0.1  # dasselbe für den Filter mit allen Steam-Kategorien
MIN_SPIELE_JE_TAG = 5    # seltenere Tags erscheinen nicht im Filter
COVER_TEILE = 100
GRUPPEN = ["Spielmodus", "Genre", "Thema und Stil", "Funktionen und Controller", "Plattform und Sprache"]
GENRES = set("""Strategie|Action|Abenteuer|Rollenspiel|Indie|Gelegenheitsspiel|Simulation|Rennspiel|Sport|Plattformer
Metroidvania|Bausimulation|Tower Defense|Hack and Slash|Survival|Ego-Shooter|Rätsel|3-Gewinnt|Kartenspiel|Horror|4X
Echtzeitstrategie|Schleichspiel|Open World|Point-&-Click|Roguelike|MOBA|Dungeon Crawler|Psycho-Horror
Action-Echtzeitstrategie|Sokoban|Wimmelbilder|Rundenbasierte Strategie|Kampfspiel|Rhythmus|MMORPG|Brettspiel|Arcade
Shooter|Sidescroller|Visual Novel|Sandbox|Echtzeittaktik|Third-Person-Shooter|Präzisionsplattformer|Rail Shooter
Charakterbasiertes Actionspiel|Roguelite|Survival-Horror|Kampfrennspiel|Action-Abenteuer|Beat ’em up
Action-Rollenspiel|Shoot ’em up|Städtebausimulation|Globalstrategie|JRPG|CRPG|Choose Your Own Adventure|Farm-Spiel
Vogelperspektive-Shooter|Kriegsspiel|Wirtschaftssimulation|2D-Kampfspiel|Twin-Stick-Shooter|Göttersimulation
2D-Plattformer|3D-Plattformer|Rätsel-Plattformer|Arena-Shooter|Sammelmarathon|Kugelhagel|Laufsimulation|3D Fighter
Flipper|Partyspiel|Runner|Immersive Simulation|Sammelkartenspiel|Dating-Simulation|Lebenssimulation|Quiz
Gruppenbasiertes Rollenspiel|Interaktive Erzählung|Management|Solitär|Rundenbasierte Taktik|Weltraumsimulation
Strategie-Rollenspiel|Gesellschaftsspiel|Taktisches Rollenspiel|Wortspiel|Politiksimulation|Soulslike|Otome
Deckbuilding|Mahjong|Jobsimulation|Falling Blocks|Combat Flight Simulator|Action-Roguelike|Schienen-Shooter
Landwirtschaftssimulation|Ladensimulation|Battle Royale|Rätsel-Dungeon|Siedlungssimulation|Automation|Musou
Looter-Shooter|Clicker|Traditionelles Roguelike|Inkrementell|Idler|Helden-Shooter|Bullet Heaven|Soziale Deduktion
Escape Game|Kartenkampfspiel|Kreaturensammler|Boomer-Shooter|Auto Battler|Roguelike-Deckbuilding
Ausbruchssimulation|Fahrzeugsimulation|Medizinische Simulation|Open-World-Survival-Craft|Extraction-Shooter
Hobbysimulation""".replace("\n", "|").split("|"))
# Steam liefert für diese Einträge noch keinen deutschen Namen
FEHLENDE_NAMEN = {80: "Im eigenen Tempo spielbar", 81: "Ohne Sehen spielbar", 82: "Kontrasteinstellungen"}
# ---------------------------------------------------------------------------

ORDNER = pathlib.Path(__file__).resolve().parent
DATEN = ORDNER / "daten"
ZEITEN = DATEN / "spielzeiten.json"  # {id: [Minuten, Stichprobe, Datum, Rezensionen damals]}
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


def spielzeit(appid, rezensionen):
    grenze = int(time.time()) - MIN_ALTER_TAGE * 86400
    werte = []
    if rezensionen > 1000:  # nur ein Jahr abzufragen ist bei großen Spielen viel schneller
        werte = spielzeiten(appid, date_range_start=grenze - 365 * 86400, date_range_end=grenze)
    if len(werte) < SEITEN_PRO_SPIEL * 50:
        werte = spielzeiten(appid, date_range_start=1, date_range_end=grenze)
    if len(werte) < MIN_REZENSIONEN:  # neues Spiel: alle Rezensionen nehmen
        werte = spielzeiten(appid)
    return median_ohne_ausreisser(werte) if len(werte) >= MIN_REZENSIONEN else (0, len(werte))


def cover(s):
    """Dateiname des Titelbilds, leer beim Standardnamen header.jpg."""
    name = s.get("assets", {}).get("header", "").split("?")[0]
    return "" if name == "header.jpg" else name


def tag_ids(tags, anteil):
    """Tags mit genug Stimmen, wichtigste zuerst.

    Maßstab ist der drittstärkste Tag, denn "Kostenlos spielbar" überragt oft alle anderen.
    """
    if not tags:
        return []
    tags = sorted(tags, key=lambda t: -t.get("weight", 0))
    grenze = tags[min(2, len(tags) - 1)].get("weight", 0) * anteil
    return [t["tagid"] for t in tags if t.get("weight", 0) >= grenze]


def kategorien(tags):
    """Nummern der passenden Hauptkategorien, wichtigste zuerst, z. B. [2, 0]."""
    ids = tag_ids(tags, MIN_TAG_ANTEIL)
    treffer = ((min((ids.index(t) for t in liste if t in ids), default=-1), i)
               for i, liste in enumerate(KATEGORIEN.values()))
    return [i for rang, i in sorted(treffer) if rang >= 0]


def steam_kategorien():
    """Alle Kategorien, nach denen man bei Steam filtern kann: ({Steam-ID: Name}, {Name: Gruppe}).

    Steam-IDs sind ("k", Nummer) für Spielmodi und Funktionen, ("t", Nummer) für Tags.
    """
    deutsch = urllib.parse.quote('{"language":"german"}')
    namen, gruppe = {}, {}
    for k in hole(API + "IStoreBrowseService/GetStoreCategories/v1/?input_json=" + deutsch)["response"]["categories"]:
        nr, art = k["categoryid"], k.get("type", 0)
        name = FEHLENDE_NAMEN.get(nr) or k["display_name"]
        if art and not name.startswith("#"):
            namen["k", nr] = name
            gruppe.setdefault(name, 0 if art == 1 else 3)
    for t in hole(API + "IStoreService/GetTagList/v1/?language=german")["response"]["tags"]:
        namen["t", t["tagid"]] = t["name"]
        gruppe.setdefault(t["name"], 1 if t["name"] in GENRES else 2)
    return namen, gruppe


def plattformen(s):
    """Plattformen und Sprachen eines Spiels als Namen für den Filter."""
    p = s.get("platforms", {})
    deck = p.get("steam_deck_compat_category", 0)  # 2 = spielbar, 3 = verifiziert
    sprachen = {x["elanguage"]: x for x in s.get("supported_languages", []) if x.get("supported")}
    deutsch = sprachen.get(1, {})  # 0 = Englisch, 1 = Deutsch
    return [name for name, passt in {
        "Windows": p.get("windows"), "Mac": p.get("mac"), "Linux": p.get("steamos_linux"),
        "Steam Deck: verifiziert": deck == 3, "Steam Deck: mindestens spielbar": deck >= 2,
        "Auf Deutsch": 1 in sprachen, "Deutsche Sprachausgabe": deutsch.get("full_audio"),
        "Deutsche Untertitel": deutsch.get("subtitles"), "Auf Englisch": 0 in sprachen,
    }.items() if passt]


def katalog():
    """Alle erhältlichen Spiele im deutschen Shop, dazu Erscheinungsdatum und Steam-Kategorien.

    {id: [Name, Preis, Normalpreis, % positiv, Rezensionen, Kategorien, Cover]},
    {id: (Datum der aktuellen Fassung, Datum der ersten) als Unix-Zeit}, {Name der Steam-Kategorie: [ids]}
    """
    def seite(start):
        return dienst("IStoreQueryService/Query/v1/", {
            "query": {"start": start, "count": 1000, "sort": 2,
                      "filters": {"type_filters": {"include_games": True}}},
            "context": {"language": "german", "country_code": "DE"},
            "data_request": {"include_reviews": True, "include_release": True,
                             "include_tag_count": 20, "include_assets": True,
                             "include_platforms": True, "include_supported_languages": True}})

    erste = seite(0)
    gesamt = erste["metadata"]["total_matching_records"]
    spiele, erschienen, gelesen = {}, {}, 0
    namen, gruppe = steam_kategorien()
    filter_ = {}
    with ThreadPoolExecutor(4) as pool:
        for d in itertools.chain([erste], pool.map(seite, range(1000, gesamt, 1000))):
            for s in d.get("store_items", []):
                gelesen += 1
                if s.get("type") != 0 or not s.get("visible") or s.get("is_coming_soon"):
                    continue
                kauf = s.get("best_purchase_option") or {}
                if s.get("is_free"):
                    preis = normal = 0
                elif "final_price_in_cents" in kauf:
                    preis = int(kauf["final_price_in_cents"])
                    normal = max(preis, int(kauf.get("original_price_in_cents", preis)))
                else:
                    continue  # in Deutschland nicht käuflich
                r = s.get("reviews", {}).get("summary_filtered", {})
                spiele[s["appid"]] = [s["name"], preis, normal,
                                      r.get("percent_positive", 0), r.get("review_count", 0),
                                      kategorien(s.get("tags")), cover(s)]
                daten = s.get("release", {})
                fassung = daten.get("steam_release_date", 0)
                # Jahr: erste Veröffentlichung, auch im Early Access oder vor Steam
                erste_fassung = min((d for d in (fassung, daten.get("original_steam_release_date", 0),
                                                 daten.get("original_release_date", 0)) if d > 10**8), default=0)
                erschienen[s["appid"]] = (fassung, erste_fassung)
                eigene = {("k", n) for liste in s.get("categories", {}).values() for n in liste}
                eigene |= {("t", n) for n in tag_ids(s.get("tags"), MIN_TAG_ANTEIL_FILTER)}
                for name in plattformen(s):
                    gruppe[name] = 4
                    filter_.setdefault(name, []).append(s["appid"])
                modi = {namen[e] for e in eigene if e[0] == "k" and e in namen}
                for name in modi | {namen[e] for e in eigene if e[0] == "t" and e in namen
                                    and gruppe[namen[e]] in (1, 2)}:
                    filter_.setdefault(name, []).append(s["appid"])
    print(f"{gelesen} von {gesamt} Einträgen gelesen, {len(spiele)} erhältliche Spiele", flush=True)
    if gelesen < gesamt * 0.95:
        sys.exit("Katalog unvollständig, die bisherigen Daten bleiben unverändert.")
    return spiele, erschienen, [(n, gruppe[n], sorted(a)) for n, a in filter_.items() if len(a) >= MIN_SPIELE_JE_TAG]


def faellig(messung, rezensionen, erschienen, heute):
    """Wie überfällig eine Spielzeit ist: ab 1 wird sie erneuert."""
    _, stichprobe, datum, damals = messung
    tage = (heute - date.fromisoformat(datum)).days
    alter = (heute - date.fromtimestamp(erschienen)).days
    abstand = next(a for grenze, a in ABSTAENDE if alter <= grenze)
    if rezensionen > damals * ANSTURM + 50:
        abstand = min(abstand, ABSTAENDE[0][1])
    elif stichprobe < MIN_REZENSIONEN:
        abstand = min(abstand, ABSTAND_ZU_WENIG_DATEN)
    return tage / abstand


def neu_dabei(g, erste_fassung):
    """Kommt das Spiel für den Block "Neu und lohnenswert" in Frage (abgesehen von der Spielzeit)?"""
    return (time.time() - erste_fassung < NEU_TAGE[-1] * 86400 and g[2] > 0
            and g[3] >= NEU_MIN_POSITIV and g[4] >= NEU_MIN_REZENSIONEN)


def neu_und_lohnend(spiele, zeiten, erschienen, filter_):
    """Je Kategorie ein neues, gut bewertetes Spiel mit viel Spielzeit fürs Geld: [(Kategorie, id)]."""
    mitglieder = {name: set(ids) for name, _, ids in filter_}
    nebenher = set().union(*(mitglieder.get(n, set()) for n in NEU_OHNE))
    gut = {}
    for a, g in spiele.items():
        minuten, stichprobe = zeiten.get(a, [0, 0])[:2]
        if (a not in nebenher and neu_dabei(g, erschienen[a][1]) and stichprobe >= NEU_MIN_STICHPROBE
                and g[2] / 100 / (minuten / 60) <= NEU_MAX_KOSTEN):
            # Stunden pro Euro zum Normalpreis, gedämpft, dazu zählen gute und viele Bewertungen
            gut[a] = math.log(1 + minuten / 60 / (g[2] / 100)) * (g[3] / 100) ** 4 * math.log10(g[4]) ** 2
    haupt = list(KATEGORIEN)
    auswahl = {}
    for name, hauptkategorie in NEU_KATEGORIEN.items():
        passend = [a for a in mitglieder.get(name, set()) & gut.keys()
                   if hauptkategorie is None or haupt.index(hauptkategorie) in spiele[a][5][:3]]
        for tage in NEU_TAGE:
            frisch = [a for a in passend if time.time() - erschienen[a][1] < tage * 86400]
            if len(frisch) >= 3 or tage == NEU_TAGE[-1]:
                auswahl[name] = sorted(frisch, key=lambda a: -gut[a])
                break
    # Kategorien mit wenig Auswahl zuerst, damit kein Spiel doppelt vorkommt
    ergebnis = {}
    for name in sorted(auswahl, key=lambda n: len(auswahl[n])):
        frei = [a for a in auswahl[name] if a not in ergebnis.values()]
        if frei:
            ergebnis[name] = frei[0]
    return [(name, ergebnis[name]) for name in NEU_KATEGORIEN if name in ergebnis]


def speichern(spiele, zeiten, erschienen, filter_, stand):
    """Schreibt die Zustandsdatei und alle Dateien für die Webseite."""
    def kurz(x):
        return json.dumps(x, ensure_ascii=False, separators=(",", ":"))

    # Typische Spielzeit je Kategorie: Median über alle Spiele mit Spielzeit
    je_kategorie = [[] for _ in KATEGORIEN]
    for a, g in spiele.items():
        if zeiten.get(a, [0])[0]:
            for k in g[5]:
                je_kategorie[k].append(zeiten[a][0])
    kopf = {"stand": stand, "kategorien": list(KATEGORIEN),
            "kategorie_minuten": [round(statistics.median(w)) if w else 0 for w in je_kategorie]}
    felder = ["id", "name", "preis", "normalpreis", "positiv", "rezensionen", "minuten", "stichprobe", "jahr", "gemessen", "kategorien"]

    def datei(name, felder, zeilen):
        text = json.dumps({**kopf, "felder": felder}, ensure_ascii=False)[:-1]
        (DATEN / name).write_text(text + ', "spiele": [\n' + ",\n".join(map(kurz, zeilen)) + "\n]}\n", encoding="utf-8")

    def jahr(a):
        return date.fromtimestamp(erschienen[a][1]).year if erschienen[a][1] else 0

    def gemessen(a):
        """Tag der letzten Abfrage der Spielzeit, gezählt ab 1.1.1970, 0 ohne Abfrage."""
        return (date.fromisoformat(zeiten[a][2]) - date(1970, 1, 1)).days if a in zeiten else 0

    # Stichprobe -1: Spielzeit wurde noch nicht abgefragt
    alle = [[a, *g[:5], *zeiten.get(a, [0, -1])[:2], jahr(a), gemessen(a), *g[5:]] for a, g in spiele.items()]
    alle.sort(key=lambda z: -z[5])
    datei("spiele-1.json", felder + ["cover"], alle[:ERSTER_TEIL])
    datei("spiele-2.json", felder, [z[:-1] for z in alle[ERSTER_TEIL:]])
    zeile = {z[0]: z for z in alle}
    neu = neu_und_lohnend(spiele, zeiten, erschienen, filter_)
    (DATEN / "neu.json").write_text(kurz({
        "felder": felder + ["cover"], "kategorien": [n for n, _ in neu], "spiele": [zeile[a] for _, a in neu],
        "erschienen": [date.fromtimestamp(erschienen[a][1]).isoformat() for _, a in neu]}), encoding="utf-8")
    # Titelbilder der übrigen Spiele aufgeteilt nach id % 100, sonst wird spiele-2.json doppelt so groß
    (DATEN / "cover").mkdir(exist_ok=True)
    teile = [{} for _ in range(COVER_TEILE)]
    for z in alle[ERSTER_TEIL:]:
        if z[-1]:
            teile[z[0] % COVER_TEILE][z[0]] = z[-1]
    for i, teil in enumerate(teile):
        (DATEN / "cover" / f"{i}.json").write_text(kurz(teil))
    # Filter: je Steam-Kategorie eine Datei mit den Spiel-IDs, jeweils als Abstand zur vorigen ID.
    # Die Webseite lädt nur die Kategorien, die jemand auswählt.
    shutil.rmtree(DATEN / "tag", ignore_errors=True)
    (DATEN / "tag").mkdir()
    liste = []
    for name, gruppe, ids in sorted(filter_, key=lambda f: -len(f[2])):
        schluessel = hashlib.md5(name.encode()).hexdigest()[:8]  # bleibt gleich, solange der Name gleich ist
        (DATEN / "tag" / f"{schluessel}.json").write_text(kurz([b - a for a, b in zip([0] + ids, ids)]))
        liste.append([schluessel, name, gruppe, len(ids)])
    (DATEN / "tag" / "liste.json").write_text(kurz({"gruppen": GRUPPEN, "tags": liste}), encoding="utf-8")
    ZEITEN.write_text("{\n" + ",\n".join(f'"{a}":{json.dumps(z)}' for a, z in zeiten.items()) + "\n}\n")


def main():
    minuten = float(sys.argv[1]) if len(sys.argv) > 1 else MINUTEN_PRO_LAUF
    heute = datetime.now(ZoneInfo("Europe/Berlin")).date()
    DATEN.mkdir(exist_ok=True)
    zeiten = {int(a): z for a, z in json.loads(ZEITEN.read_text()).items()} if ZEITEN.exists() else {}

    spiele, erschienen, filter_ = katalog()
    stand = datetime.now(ZoneInfo("Europe/Berlin")).strftime("%Y-%m-%dT%H:%M")  # so alt sind Preise und Bewertungen
    messbar = [a for a, g in spiele.items() if g[4] >= MIN_REZENSIONEN]
    fehlend = sorted((a for a in messbar if a not in zeiten), key=lambda a: -spiele[a][4])
    fehlend.sort(key=lambda a: not neu_dabei(spiele[a], erschienen[a][1]))  # neue lohnende Spiele zuerst
    rang = {a: faellig(zeiten[a], spiele[a][4], erschienen[a][0], heute) for a in messbar if a in zeiten}
    veraltet = sorted((a for a in rang if rang[a] >= 1), key=lambda a: -rang[a])
    dran = fehlend + veraltet
    ende = time.monotonic() + minuten * 60
    for grenze, abstand in ABSTAENDE:
        n = sum((heute - date.fromtimestamp(erschienen[a][0])).days <= grenze for a in messbar)
        print(f"  bis {grenze} Tage alt: {n} Spiele, Abstand {abstand} Tage")
    print(sum(neu_dabei(spiele[a], erschienen[a][1]) for a in messbar), "davon neu und gut bewertet")
    print(f"{len(messbar)} Spiele mit genug Rezensionen, {len(fehlend)} ohne Spielzeit, {len(veraltet)} veraltet", flush=True)

    def erneuern(a):
        try:
            return a, spielzeit(a, spiele[a][4])
        except Exception as e:
            print("Spielzeit fehlt:", a, e, flush=True)
            return a, None

    fertig = fehler = 0
    with ThreadPoolExecutor(PARALLEL) as pool:
        for i in range(0, len(dran), 100):
            if time.monotonic() > ende:
                break
            for a, wert in pool.map(erneuern, dran[i:i + 100]):
                if wert is None:
                    fehler += 1
                else:
                    zeiten[a] = [*wert, heute.isoformat(), spiele[a][4]]
                    fertig += 1
            if i % 500 == 0:
                print(fertig, "Spielzeiten fertig", time.strftime("%H:%M:%S"), flush=True)
            if fehler > 50 and fehler > fertig:
                print("Zu viele Fehler, Spielzeiten für heute beendet.")
                break
    offen = sum(a not in zeiten for a in messbar)
    print(f"{fertig} Spielzeiten geholt, {fehler} Fehler, {offen} noch offen")
    speichern(spiele, zeiten, erschienen, filter_, stand)

    if "GITHUB_OUTPUT" in os.environ:  # sagt dem Ablauf, ob noch ein Lauf nötig ist
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"weiter={'ja' if offen and fertig > fehler else 'nein'}\n")


if __name__ == "__main__":
    main()
