'use strict';
// Browser behalten die Seite bis zu 10 Minuten im Zwischenspeicher. Ist online eine neuere Fassung,
// lädt sich die Seite einmal selbst neu. Die Nummer trägt der Ablauf beim Veröffentlichen ein.
const FASSUNG = new URL(document.currentScript.src).searchParams.get('v');
if (FASSUNG && performance.getEntriesByType('navigation')[0]?.type !== 'reload')
  fetch('fassung.txt', { cache: 'no-store' }).then(r => r.ok ? r.text() : FASSUNG).then(v => { if (v.trim() !== FASSUNG) location.reload(); }).catch(() => {});
const $ = i => document.getElementById(i);
const nf = (x, d = 0) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = c => c ? nf(c / 100, 2) + ' €' : 'Kostenlos';
const std = m => nf(m / 60, m < 600 ? 1 : 0) + '\u00a0Std.';
const num = x => nf(x, x < 9.95 ? 1 : 0);
// Element bauen. Texte landen immer als Text im Dokument, nie als HTML.
const el = (t, a = {}, ...kinder) => {
  const e = document.createElement(t);
  for (const [k, v] of Object.entries(a)) k in e && k !== 'style' ? e[k] = v : e.setAttribute(k, v);
  e.append(...kinder.filter(x => x != null && x !== ''));
  return e;
};

const URTEILE = ['Hervorragend', 'Sehr gut', 'Gut', 'Mäßig', 'Teuer'];
const GRENZEN = [.25, .5, 1, 2, Infinity]; // Euro je Stunde
const TOENE = ['#1f3a5f', '#5b2333', '#23483f', '#4a3b78', '#6b3e1d', '#2f4858', '#6a2c5b', '#3d4a1f'];
const BILDER = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/';
const PREISE = [['', 'Alle Preise'], ['0', 'Kostenlos'], ['500', 'Bis 5 €'], ['1000', 'Bis 10 €'], ['2000', 'Bis 20 €'], ['4000', 'Bis 40 €']];
const SEITE = matchMedia('(min-width:2200px)').matches ? 50 : 25; // zweispaltige Liste braucht mehr Spiele
const SCHNELL = ['Einzelspieler', 'Mehrspieler', 'Koop', 'Action', 'Abenteuer', 'Rollenspiel', 'Strategie', 'Simulation', 'Roguelike', 'Shooter', 'Survival', 'Horror', 'Rätsel', 'Open World'];

let alle = [], kategorien = [], typisch = [], jetzt = null, fertig = false, zeigen = SEITE, markiert = -1, preis = '', gruppen = [], tags = [], vorne = 0;
const raus = new Set(); // ausgeschlossene Kategorien
const gewaehlt = new Set(); // ausgewählte Kategorien, ein Spiel muss zu allen passen

// g: id, name, preis, normalpreis, positiv, rezensionen, minuten, stichprobe, jahr, kategorien, cover
const proEuro = (g, p = g.preis) => g.minuten && p ? g.minuten / 60 / (p / 100) : 0;
const rabatt = g => g.normalpreis > g.preis ? Math.min(g.preis ? 99 : 100, Math.round(100 * (1 - g.preis / g.normalpreis))) : 0;
// Bei Rabatt stehen Preis und Stunden pro Euro ohne Rabatt überall in Klammern dahinter
const klammer = g => rabatt(g) ? el('span', { className: 'normal', title: 'Preis ohne Rabatt' }, ` (${eur(g.normalpreis)})`) : '';
const minus = g => '−' + rabatt(g) + ' %';
const klammerWert = g => rabatt(g) && g.minuten ? el('span', { className: 'normal neben-wert ' + farbe(g, g.normalpreis), title: 'Stunden pro Euro ohne Rabatt' }, ` (${num(proEuro(g, g.normalpreis))})`) : '';
const stufe = (g, p = g.preis) => Math.min(4, GRENZEN.findIndex(x => 1 / proEuro(g, p) <= x) + (g.positiv < 40 ? 2 : g.positiv < 70 ? 1 : 0));
const folgt = g => g.stichprobe < 0 && g.rezensionen >= 30;
// Farbe je Urteil von Grün (f0) bis Rot (f4), ohne Urteil grau
const farbe = (g, p = g.preis) => proEuro(g, p) ? 'f' + stufe(g, p) : g.minuten ? '' : 'ohne-urteil';
const urteil = (g, p = g.preis) => !g.minuten ? folgt(g) ? 'Spielzeit folgt' : 'Zu wenig Daten' : p ? URTEILE[stufe(g, p)] : 'Kostenlos';
// Von-bis-Felder der erweiterten Suche: Kürzel, Name, Einheit, Wert (null = keine Angabe, passt dann nie), Gruppe
const FELDER = [
  ['preis', 'Preis jetzt', '€', g => g.preis / 100, 'preis'],
  ['original', 'Originalpreis', '€', g => g.normalpreis / 100, 'preis'],
  ['rabatt', 'Rabatt', '%', g => rabatt(g), 'preis'],
  ['stunden', 'Stunden pro Euro jetzt', '', g => proEuro(g) || null, 'zeit'],
  ['stunden0', 'Stunden pro Euro ohne Rabatt', '', g => proEuro(g, g.normalpreis) || null, 'zeit'],
  ['spielzeit', 'Spielzeit', 'Std.', g => g.minuten ? g.minuten / 60 : null, 'zeit'],
  ['positiv', 'Positiv bewertet', '%', g => g.rezensionen ? g.positiv : null, 'wertung'],
  ['rezensionen', 'Rezensionen', '', g => g.rezensionen, 'wertung'],
  ['jahr', 'Erscheinungsjahr', '', g => g.jahr || null, 'wertung'],
];
const shop = g => 'https://store.steampowered.com/app/' + Number(g.id) + '/';
// Wann die Angaben zuletzt aktualisiert wurden: Preise und Bewertungen für alle Spiele gleich, Spielzeiten je Spiel
let stand = '';
const stellen = n => String(n).padStart(2, '0');
const standText = lang => { const [d, zeit] = stand.split('T'), [j, m, t] = d.split('-'); return `${t}.${m}.${lang ? j : ''}` + (zeit ? `, ${zeit}` + (lang ? ' Uhr' : '') : ''); };
const gemessen = (g, lang) => { if (!g.gemessen) return ''; const d = new Date(g.gemessen * 864e5), j = String(d.getUTCFullYear()); return `${stellen(d.getUTCDate())}.${stellen(d.getUTCMonth() + 1)}.${lang ? j : j.slice(2)}`; };
const aktuell = g => el('span', { className: 'aktuell', title: 'Zuletzt aktualisiert' }, el('span', {}, 'Preis: ' + standText()), g.gemessen ? el('span', {}, 'Spielzeit: ' + gemessen(g)) : '');
const stufen = s => el('span', { className: 'stufen f' + s, ariaHidden: 'true' }, ...URTEILE.map((_, i) => el('i', { className: i < 5 - s ? 'an' : '' })));

// Bildnamen der selteneren Spiele liegen in 100 kleinen Dateien und werden nur bei Bedarf geladen
const namen = {};
const covernamen = n => namen[n] ??= fetch(`cover/${n}.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));

function cover(g, sofort, ohneLink) {
  const a = el(ohneLink ? 'span' : 'a', { className: 'cover', ...!ohneLink && { href: shop(g), ariaLabel: g.name + ' auf Steam ansehen' }, style: '--ton:' + TOENE[Math.floor(g.id / 10) % 8] }, el('span', { ariaHidden: 'true' }, g.name));
  const b = el('img', { alt: '', loading: sofort ? 'eager' : 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', width: 460, height: 215 });
  const quelle = name => BILDER + Number(g.id) + '/' + (/^[\w./-]+$/.test(name || '') ? name : 'header.jpg');
  b.onerror = async () => {
    b.onerror = () => b.remove(); // dann bleibt das farbige Feld mit dem Namen
    if (g.cover === undefined) g.cover = (await covernamen(g.id % 100))[g.id] || '';
    g.cover ? b.src = quelle(g.cover) : b.remove();
  };
  b.src = quelle(g.cover);
  a.append(b);
  return a;
}

function strichcode(id) {
  let x = 0, d = '';
  for (const c of `${id}7${id * 7}${id * 3}`.slice(0, 22)) {
    const w = 1 + c % 4;
    if (x + w > 150) break;
    d += `M${x} 0h${w}v34h-${w}z`;
    x += w + 1 + (c * 3 + 1) % 4;
  }
  return d;
}

function eigenerPreis() {
  const s = $('mein').value.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(s * 100) : null;
}

function schild() {
  const g = jetzt;
  if (!g) return;
  const mein = eigenerPreis(), p = mein ?? g.preis, v = proEuro(g, p), r = mein == null && rabatt(g);
  const ref = mein != null ? g.preis : g.normalpreis, vr = proEuro(g, ref), zwei = v && vr && ref !== p;
  $('oben').querySelector('.cover')?.remove();
  $('oben').prepend(cover(g, true));
  $('name').textContent = g.name;
  $('rabatt').hidden = !r;
  $('rabatt').textContent = r ? minus(g) : '';
  $('arten').textContent = (g.kategorien || []).slice(0, 3).map(i => kategorien[i] + (typisch[i] ? ` (typisch ${std(typisch[i])})` : '')).join(', ');
  $('vor').textContent = !g.minuten ? 'Noch kein Urteil' : p ? '1 € bringt dir' : 'Kostet nichts, bringt dir';
  $('zahl').textContent = !g.minuten ? '?' : p ? num(v) : nf(g.minuten / 60, g.minuten < 600 ? 1 : 0);
  $('statt').replaceChildren(...mein != null ? ['Steam: ' + eur(g.preis), klammer(g)] : []);
  $('preis').replaceChildren(eur(p), mein == null ? klammer(g) : '');
  $('balken').hidden = !zwei;
  $('balken').replaceChildren(...!zwei ? [] : [[mein != null ? 'Dein Preis' : 'Mit Rabatt', v, p], [mein != null ? 'Steam-Preis' : 'Ohne Rabatt', vr, ref]].map(([l, x, q]) =>
    el('div', {}, el('span', {}, l), el('i', { className: farbe(g, q), style: `--w:${x / Math.max(v, vr) * 100}%` }), el('b', {}, num(x) + ' Std.'))));
  $('spruch').textContent = urteil(g, p);
  $('spruch').className = $('zahlzeile').className = farbe(g, p);
  $('stufen').replaceChildren(...v ? [stufen(stufe(g, p))] : []);
  $('zahlnormal').replaceChildren(r ? klammerWert(g) : '');
  const euro = k => k < .005 ? 'weniger als 1 Cent' : k < .995 ? 'etwa ' + nf(k * 100) + ' Cent' : 'etwa ' + nf(k, 2) + ' €';
  const kosten = v ? 1 / v : 0, normal = r && vr ? URTEILE[stufe(g, ref)] : '';
  $('grund').textContent = !g.minuten ? folgt(g) ? 'Die Spielzeit für dieses Spiel wird noch geladen.' : 'Es gibt noch zu wenige Rezensionen für eine verlässliche Spielzeit.'
    : (!p ? 'Hier riskierst du nur deine Zeit. Käufe im Spiel sind nicht eingerechnet.'
      : `Eine Stunde kostet dich ${euro(kosten)}${r && vr ? ` (ohne Rabatt ${euro(1 / vr)})` : ''}.`)
    + (normal && normal !== urteil(g, p) ? ` Zum Normalpreis wäre das Urteil „${normal.toLowerCase()}“.` : '')
    + (p && g.positiv < 70 ? ' Schwache Bewertungen drücken das Urteil.' : '');
  $('zeit').textContent = g.minuten ? std(g.minuten) : 'unbekannt';
  $('positiv').textContent = g.rezensionen ? g.positiv + ' % von ' + nf(g.rezensionen) : 'keine Bewertungen';
  $('jahr').textContent = g.jahr || 'unbekannt';
  $('aktuell').textContent = `Zuletzt aktualisiert: Preis und Bewertung ${standText(true)}` + (g.gemessen ? `, Spielzeit ${gemessen(g, true)}` : '') + '.';
  $('shop').href = shop(g);
  $('code').setAttribute('d', strichcode(g.id));
}

function waehle(g, hoch) {
  jetzt = g;
  $('mein').value = $('q').value = '';
  $('treffer').replaceChildren();
  schild();
  if (hoch) $(matchMedia('(max-width:900px)').matches ? 'schild' : 'start').scrollIntoView();
}

function regal() {
  const a = alle.filter(g => rabatt(g) && proEuro(g) && g.positiv >= 80 && g.rezensionen >= 1000).sort((x, y) => proEuro(y) - proEuro(x)).slice(0, 8);
  $('angebote').hidden = !a.length;
  $('regal').replaceChildren(...a.map(g => el('article', {}, cover(g), el('button', { onclick: () => waehle(g, true) },
    el('span', {}, el('span', {}, g.name), el('span', { className: 'marke' }, minus(g))),
    el('span', {}, el('span', { className: 'v' }, el('b', { className: farbe(g) }, num(proEuro(g))), klammerWert(g), el('span', { className: 'einheit' }, 'Std. pro Euro')), el('span', { className: 'p' }, el('b', {}, eur(g.preis)), klammer(g))), aktuell(g)))));
}

// Neu und lohnenswert: ein Spiel je Kategorie, ausgewählt beim nächtlichen Datenabruf
async function ladeNeu() {
  try {
    const r = await fetch('neu.json', { cache: 'no-cache' });
    if (!r.ok) return;
    const j = await r.json();
    const karten = j.spiele.map((z, i) => ({ g: Object.fromEntries(j.felder.map((f, k) => [f, z[k]])), t: tags.find(t => t.name === j.kategorien[i]), seit: j.erschienen[i].split('-').reverse().join('.') })).filter(k => k.t);
    $('neu').hidden = $('neulink').hidden = !karten.length;
    $('neuliste').replaceChildren(...karten.map(({ g, t, seit }) => el('button', { type: 'button', onclick: () => zeigeKategorie(t, g.id) },
      el('strong', {}, t.name), cover(g, false, true),
      el('span', { className: 'titel' }, el('b', {}, g.name), el('small', {}, 'Seit ' + seit + ', ' + g.positiv + ' % positiv')),
      el('span', { className: 'werte' }, el('span', { className: 'v' }, el('b', { className: farbe(g) }, num(proEuro(g))), klammerWert(g), el('span', { className: 'einheit' }, 'Std. pro Euro')),
        el('span', { className: 'p' }, el('b', {}, eur(g.preis)), klammer(g))),
      aktuell(g),
      el('span', { className: 'weiter' }, `Alle in ${t.name}`))));
  } catch { /* ohne diese Datei bleibt der Block ausgeblendet */ }
}
function zeigeKategorie(t, id) {
  setzeZurueck();
  vorne = id; // das angeklickte Spiel steht in der Liste oben
  $('sort').value = 'n';
  $('viele').value = '100'; // neue Spiele haben oft noch keine 1.000 Rezensionen
  schalte(t);
  $('spiele').scrollIntoView();
}

function liste() {
  const min = +$('min').value, viele = +$('viele').value, s = $('sort').value, gratis = preis === '0';
  const erw = erweitert(), ersetzt = i => erw.grenzen.some(x => x.id === i);
  for (const [i, ...felder] of [['min', 'positiv'], ['viele', 'rezensionen']]) $(i).disabled = felder.some(ersetzt); // genauere Angabe geht vor
  for (const b of $('preise').querySelectorAll('button')) b.disabled = ersetzt('preis');
  const auswahl = [...gewaehlt], laedt = [...auswahl, ...raus].some(t => !t.passt), imFilter = laedt ? [] : auswahl.length ? alle.filter(g => auswahl.every(t => t.passt(g))) : alle;
  const a = imFilter.filter(g => ($('viele').disabled || g.rezensionen >= viele) && ($('min').disabled || !min || g.rezensionen && g.positiv >= min)
    && (ersetzt('preis') || preis === '' || (gratis ? !g.preis : g.preis && g.preis <= +preis)) && (!$('nurrabatt').checked || rabatt(g)) && (g.minuten || $('ohne').checked || erw.urteile.has('Zu wenig Daten') || erw.urteile.has('Spielzeit folgt')) && erw.passt(g));
  const wert = { v: g => gratis ? g.minuten : proEuro(g), o: g => gratis ? g.minuten : proEuro(g, g.normalpreis), d: rabatt, c: g => g.rezensionen, t: g => g.minuten, p: g => -g.preis, pt: g => g.preis, b: g => g.rezensionen ? g.positiv : -1, j: g => g.jahr || 0, n: g => g.id === vorne ? Infinity : (g.jahr || 0) * 1e6 + proEuro(g, g.normalpreis), tk: g => g.minuten ? -g.minuten : -Infinity }[s];
  a.sort((x, y) => (wert(y) > wert(x)) - (wert(y) < wert(x)) || y.rezensionen - x.rezensionen);
  $('typisch').textContent = '';
  const zeiten = auswahl.length ? imFilter.filter(g => g.minuten).map(g => g.minuten).sort((x, y) => x - y) : [];
  if (zeiten.length > 4) $('typisch').append(`Typische Spielzeit in „${auswahl.map(t => t.name).join(' + ')}“: `, el('b', {}, std(zeiten[zeiten.length >> 1])));
  $('anzahl').textContent = laedt ? 'Kategorie wird geladen' : a.length ? nf(a.length) + (a.length === 1 ? ' Spiel' : ' Spiele') : auswahl.length && imFilter.length ? `Zur Kategorie ${imFilter.length === 1 ? 'gehört 1 Spiel, es passt' : `gehören ${nf(imFilter.length)} Spiele, sie passen`} aber nicht zu den übrigen Filtern.` : 'Kein Spiel passt zu diesen Filtern.';
  const td = (l, ...x) => { const t = el('td', {}, ...x); t.dataset.l = l; return t; };
  $('zeilen').replaceChildren(...a.slice(0, zeigen).map(g => {
    const v = proEuro(g), r = rabatt(g);
    return el('tr', {},
      el('th', { scope: 'row' }, el('span', { className: 'spiel' }, cover(g), el('button', { onclick: () => waehle(g, true) }, g.name, el('small', { title: 'Erscheinungsjahr und letzte Aktualisierung von Preis und Bewertung' }, g.jahr ? el('span', { className: 'ganz' }, String(g.jahr)) : '', el('span', { className: 'ganz' }, 'Stand ' + standText()))))),
      td('Preis', el('b', {}, eur(g.preis)), klammer(g), r ? el('small', {}, el('b', {}, minus(g))) : ''),
      td('Spielzeit', g.minuten ? std(g.minuten) : '–', g.gemessen ? el('small', { title: 'Spielzeit zuletzt aktualisiert' }, gemessen(g)) : ''),
      td('Positiv', g.rezensionen ? g.positiv + ' %' : '–'),
      td('Std. pro Euro', el('span', { className: 'std ' + farbe(g) }, v ? num(v) : '–'), klammerWert(g)),
      td('Urteil', el('b', { className: farbe(g) }, urteil(g)), v ? stufen(stufe(g)) : ''));
  }));
  $('mehr').hidden = a.length <= zeigen;
}

function knoepfe(box, eintraege, aktiv, setze) {
  box.replaceChildren(...eintraege.map(([w, l]) => el('button', { type: 'button', ariaPressed: String(w === aktiv), onclick: e => {
    for (const b of box.children) b.ariaPressed = String(b === e.currentTarget);
    setze(w);
    neu();
  } }, l)));
}

// Kategorien: Auswahl und häufige als Knöpfe, alle übrigen im aufklappbaren Feld mit Suche
const schalte = t => setzeTag(t, gewaehlt, raus);
async function setzeTag(t, menge, andere) {
  if (!menge.delete(t)) {
    menge.add(t);
    andere.delete(t); // gleichzeitig verlangen und ausschließen ergäbe nie einen Treffer
  }
  zeigeKategorien();
  neu();
  if (menge.has(t)) await ladeKategorie(t, menge);
}
async function ladeKategorie(t, menge) {
  if (!t.passt) {
    try {
      const r = await fetch(`tag/${t.datei}.json`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      let id = 0;
      const ids = new Set((await r.json()).map(d => id += d)); // gespeichert sind nur die Abstände
      t.passt = g => ids.has(g.id);
    } catch {
      menge.delete(t);
      zeigeKategorien();
      neu();
      $('anzahl').textContent = `„${t.name}“ konnte nicht geladen werden. Versuch es bitte noch einmal.`;
      return;
    }
    neu();
  }
}
const katknopf = (t, zahl) => el('button', { type: 'button', ariaPressed: String(gewaehlt.has(t)), onclick: () => schalte(t) }, t.name, zahl && t.anzahl ? el('small', {}, nf(t.anzahl)) : '');
function zeigeKategorien() {
  zeigeChips.forEach(f => f());
  const fokus = document.activeElement?.closest('#kategorien button')?.firstChild?.data, imFeld = !!document.activeElement?.closest('#alletags');
  const vorn = [...gewaehlt, ...tags.filter(t => t.schnell && !gewaehlt.has(t)).sort((a, b) => SCHNELL.indexOf(a.name) - SCHNELL.indexOf(b.name))];
  $('schnell').replaceChildren(el('button', { type: 'button', ariaPressed: String(!gewaehlt.size), onclick: () => { gewaehlt.clear(); zeigeKategorien(); neu(); } }, 'Alle'), ...vorn.map(t => katknopf(t)));
  const q = norm($('tagsuche').value);
  $('tagliste').replaceChildren(...gruppen.map((name, i) => {
    const l = tags.filter(t => t.gruppe === i && norm(t.name).includes(q));
    return l.length ? el('div', {}, el('h3', {}, name), el('div', {}, ...l.map(t => katknopf(t, true)))) : '';
  }));
  if (!$('tagliste').children.length) $('tagliste').append(el('p', {}, 'Keine Kategorie mit diesem Namen.'));
  if (fokus) [...$(imFeld ? 'tagliste' : 'schnell').querySelectorAll('button')].find(b => b.firstChild.data === fokus)?.focus({ preventScroll: true });
}
$('tagsuche').oninput = zeigeKategorien;

// Erweiterte Suche
const zahl = s => { // "1.000", "14,99" und "14.99" verstehen
  s = s.trim();
  if (!s) return null;
  const x = Number(s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(x) && x >= 0 ? x : NaN;
};
function erweitert() {
  const grenzen = [];
  for (const [id, , , wert] of FELDER) {
    const [von, bis] = ['von', 'bis'].map(r => {
      const f = $(id + r), x = zahl(f.value);
      f.setAttribute('aria-invalid', String(Number.isNaN(x)));
      return Number.isNaN(x) ? null : x;
    });
    if (von != null || bis != null) grenzen.push({ id, passt: g => { const x = wert(g); return x != null && (von == null || x >= von) && (bis == null || x <= bis); } });
  }
  const urteile = new Set([...$('urteile').querySelectorAll('[aria-pressed=true]')].map(b => b.dataset.wert)), name = norm($('namefilter').value);
  const n = grenzen.length + (urteile.size > 0) + !!name + gewaehlt.size + raus.size;
  $('aktiv').textContent = n ? ` (${n} aktiv)` : '';
  return { grenzen, urteile, passt: g => grenzen.every(x => x.passt(g)) && (!urteile.size || urteile.has(urteil(g)))
    && (!name || (g.q ??= norm(g.name)).includes(name)) && ![...raus].some(t => t.passt(g)) };
}
// Tagfelder: Mehrfachauswahl mit Vorschlägen beim Tippen, nur vorhandene Steam-Tags
const VORSCHLAG = [1, 2, 0, 3, 4]; // ohne Eingabe stehen Genres und Themen vor Funktionen und Plattformen
function tagfeld(id, titel, hilfe, menge, andere) {
  let an = -1, treffer = [];
  const chips = el('div', { className: 'chips' });
  const liste = el('ul', { id: id + 'liste', role: 'listbox', ariaLabel: titel, ariaMultiSelectable: 'true', hidden: true });
  const feld = el('input', { id, role: 'combobox', autocomplete: 'off', placeholder: 'Tag suchen, z. B. Horror', ariaAutoComplete: 'list', ariaExpanded: 'false', 'aria-controls': id + 'liste' });
  const zu = () => { an = -1; liste.hidden = true; feld.ariaExpanded = 'false'; feld.removeAttribute('aria-activedescendant'); };
  const markiere = i => {
    liste.children[an]?.classList.remove('an');
    an = i;
    const l = liste.children[an];
    l?.classList.add('an');
    l?.scrollIntoView({ block: 'nearest' });
    if (l) feld.setAttribute('aria-activedescendant', l.id); else feld.removeAttribute('aria-activedescendant');
  };
  const auf = () => {
    const q = norm(feld.value), rang = t => q ? !norm(t.name).startsWith(q) : VORSCHLAG.indexOf(t.gruppe);
    treffer = tags.filter(t => norm(t.name).includes(q)).sort((a, b) => rang(a) - rang(b) || (b.anzahl || 0) - (a.anzahl || 0));
    liste.replaceChildren(...treffer.map((t, i) => el('li', { id: id + i, role: 'option', ariaSelected: String(menge.has(t)), onclick: () => waehleTag(t) }, el('span', {}, t.name), t.anzahl ? el('small', {}, nf(t.anzahl)) : '')));
    if (!treffer.length) liste.append(el('li', { className: 'leer' }, 'Diesen Tag gibt es bei Steam nicht.'));
    liste.hidden = false;
    liste.scrollTop = 0;
    feld.ariaExpanded = 'true';
    markiere(q && treffer.length ? 0 : -1);
  };
  const waehleTag = t => { setzeTag(t, menge, andere); feld.value = ''; auf(); feld.focus({ preventScroll: true }); };
  liste.onmousedown = e => e.preventDefault(); // der Klick soll das Feld nicht verlassen
  feld.onfocus = feld.onclick = () => { if (liste.hidden) auf(); };
  feld.oninput = auf;
  feld.onblur = () => { feld.value = ''; zu(); };
  feld.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (liste.hidden) return auf();
      const n = treffer.length;
      if (n) markiere(e.key === 'ArrowDown' ? (an + 1) % n : (Math.max(an, 0) - 1 + n) % n);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (treffer[an] && !liste.hidden) waehleTag(treffer[an]);
    } else if (e.key === 'Escape') {
      feld.value = '';
      zu();
    } else if (e.key === 'Backspace' && !feld.value && menge.size) {
      setzeTag([...menge].pop(), menge, andere);
      if (!liste.hidden) auf();
    }
  };
  $('tagfelder').append(el('div', { className: 'tagfeld ' + id }, el('label', { htmlFor: id }, titel, el('small', {}, hilfe)), chips, feld, liste));
  return () => chips.replaceChildren(...[...menge].map(t => el('button', { type: 'button', ariaLabel: t.name + ' entfernen', onclick: () => { setzeTag(t, menge, andere); if (matchMedia('(pointer:fine)').matches) feld.focus({ preventScroll: true }); } }, t.name + ' ×')));
}
const zeigeChips = [tagfeld('tagmit', 'Muss enthalten', 'Das Spiel hat alle diese Tags', gewaehlt, raus), tagfeld('tagohne', 'Ausschließen', 'Das Spiel hat keinen dieser Tags', raus, gewaehlt)];
let warten;
const gleich = () => { clearTimeout(warten); warten = setTimeout(neu, 250); };
for (const [id, name, einheit, , gruppe] of FELDER) $('felder-' + gruppe).append(el('fieldset', { id: 'feld-' + id }, el('legend', {}, name + (einheit ? ` in ${einheit}` : '')),
  ...['von', 'bis'].map(r => el('input', { id: id + r, inputMode: 'decimal', autocomplete: 'off', placeholder: r, ariaLabel: `${name} ${r}`, oninput: gleich }))));
// Am Computer steht die Suche immer offen neben der Liste, sonst klappt sie auf
const breit = matchMedia('(min-width:1180px)');
breit.onchange = () => { $('erweitert').open = breit.matches; };
breit.onchange();
$('urteile').replaceChildren(...[...URTEILE, 'Kostenlos', 'Zu wenig Daten', 'Spielzeit folgt'].map(u => el('button', { type: 'button', ariaPressed: 'false', 'data-wert': u, onclick: e => {
  const b = e.currentTarget;
  b.ariaPressed = String(b.ariaPressed !== 'true');
  neu();
} }, u)));
$('namefilter').oninput = gleich;
const VORGABE = Object.fromEntries(['min', 'viele', 'sort'].map(i => [i, $(i).value]));
$('zurueck').onclick = () => { setzeZurueck(); neu(); };
function setzeZurueck() {
  vorne = 0;
  for (const f of $('erweitert').querySelectorAll('input')) f.value = '';
  for (const b of $('urteile').children) b.ariaPressed = 'false';
  raus.clear();
  gewaehlt.clear();
  for (const [i, w] of Object.entries(VORGABE)) $(i).value = w;
  $('nurrabatt').checked = $('ohne').checked = false;
  preis = '';
  [...$('preise').lastElementChild.children].forEach((b, i) => { b.ariaPressed = String(!i); });
  zeigeKategorien();
}

async function ladeKategorien() {
  try {
    const r = await fetch('tag/liste.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    gruppen = j.gruppen;
    tags = j.tags.map(([datei, name, gruppe, anzahl]) => ({ datei, name, gruppe, anzahl, schnell: SCHNELL.includes(name) }));
  } catch { // ohne die vollständige Liste bleiben die Hauptkategorien aus den Spieldaten
    tags = kategorien.map((name, i) => ({ name, schnell: true, passt: g => g.kategorien?.includes(i) }));
    $('alletags').hidden = true;
  }
  $('kategorien').hidden = !tags.length;
  zeigeKategorien();
}

function neu() { zeigen = SEITE; liste(); }

const norm = s => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '');
function suche() {
  const q = norm($('q').value);
  markiert = -1;
  if (!q) return $('treffer').replaceChildren();
  const m = alle.filter(g => (g.q ??= norm(g.name)).includes(q))
    .sort((a, b) => (b.q === q) - (a.q === q) || b.q.startsWith(q) - a.q.startsWith(q) || b.rezensionen - a.rezensionen).slice(0, 7);
  $('treffer').replaceChildren(...m.map(g => el('li', {}, el('button', { type: 'button', onclick: () => waehle(g) }, el('span', {}, g.name), el('span', {}, eur(g.preis), klammer(g))))));
  if (!m.length) $('treffer').append(el('li', {}, el('p', {}, fertig ? 'Dieses Spiel gibt es im deutschen Steam-Shop gerade nicht.' : 'Die übrigen Spiele laden noch.')));
}
$('q').oninput = suche;
$('q').onkeydown = e => {
  const b = [...$('treffer').querySelectorAll('button')];
  if (e.key === 'Escape') $('treffer').replaceChildren();
  if (!b.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    markiert = e.key === 'ArrowDown' ? (markiert + 1) % b.length : (Math.max(markiert, 0) - 1 + b.length) % b.length;
    [...$('treffer').children].forEach((l, i) => l.classList.toggle('an', i === markiert));
  }
  if (e.key === 'Enter') b[Math.max(0, markiert)].click();
};
document.addEventListener('click', e => { if (!e.target.closest('.suche')) $('treffer').replaceChildren(); });
$('mein').oninput = schild;
for (const i of ['min', 'viele', 'sort', 'nurrabatt', 'ohne']) $(i).onchange = neu;
$('mehr').onclick = () => { zeigen += SEITE; liste(); };
knoepfe($('preise').lastElementChild, PREISE, preis, w => { preis = w; });

async function lade(datei) {
  const r = await fetch(datei, { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  const j = await r.json();
  alle = alle.concat(j.spiele.map(z => Object.fromEntries(j.felder.map((f, i) => [f, z[i]]))));
  return j;
}

(async () => {
  try {
    const j = await lade('spiele-1.json');
    stand = j.stand;
    $('stand').textContent = 'Stand: ' + standText(true) + '.';
    if (j.kategorien?.length) {
      kategorien = j.kategorien;
      typisch = j.kategorie_minuten || [];
    }
  } catch {
    $('name').textContent = 'Die Spieldaten konnten nicht geladen werden.';
    return;
  }
  ladeKategorien().then(ladeNeu);
  $('feld-jahr').hidden = !alle[0].jahr;
  waehle(alle.find(g => g.id === 1091500) || alle[0]);
  regal();
  liste();
  try {
    await lade('spiele-2.json');
    fertig = true;
    $('gesamt').textContent = nf(alle.length) + ' Spiele';
  } catch {
    $('gesamt').textContent = 'Seltene Spiele konnten nicht geladen werden';
  }
  regal();
  liste();
  if ($('q').value) suche();
})();
