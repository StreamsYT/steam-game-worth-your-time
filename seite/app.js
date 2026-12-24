'use strict';
const $ = i => document.getElementById(i);
const nf = (x, d = 0) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = c => c ? nf(c / 100, 2) + ' €' : 'Kostenlos';
const std = m => nf(m / 60, m < 600 ? 1 : 0) + ' Std.';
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
const SEITE = 25;
const SCHNELL = ['Einzelspieler', 'Mehrspieler', 'Koop', 'Action', 'Abenteuer', 'Rollenspiel', 'Strategie', 'Simulation', 'Roguelike', 'Shooter', 'Survival', 'Horror', 'Rätsel', 'Open World'];

let alle = [], kategorien = [], typisch = [], jetzt = null, fertig = false, zeigen = SEITE, markiert = -1, preis = '', gruppen = [], tags = [];
const gewaehlt = new Set(); // ausgewählte Kategorien, ein Spiel muss zu allen passen

// g: id, name, preis, normalpreis, positiv, rezensionen, minuten, stichprobe, kategorien, cover
const proEuro = (g, p = g.preis) => g.minuten && p ? g.minuten / 60 / (p / 100) : 0;
const rabatt = g => g.normalpreis > g.preis ? Math.min(g.preis ? 99 : 100, Math.round(100 * (1 - g.preis / g.normalpreis))) : 0;
const minus = g => '−' + rabatt(g) + ' %';
const stufe = (g, p = g.preis) => Math.min(4, GRENZEN.findIndex(x => 1 / proEuro(g, p) <= x) + (g.positiv < 40 ? 2 : g.positiv < 70 ? 1 : 0));
const folgt = g => g.stichprobe < 0 && g.rezensionen >= 30;
const urteil = (g, p = g.preis) => !g.minuten ? folgt(g) ? 'Spielzeit folgt' : 'Zu wenig Daten' : p ? URTEILE[stufe(g, p)] : 'Kostenlos';
const shop = g => 'https://store.steampowered.com/app/' + Number(g.id) + '/';
const stufen = s => el('span', { className: 'stufen', ariaHidden: 'true' }, ...URTEILE.map((_, i) => el('i', { className: i < 5 - s ? 'an' : '' })));

// Bildnamen der selteneren Spiele liegen in 100 kleinen Dateien und werden nur bei Bedarf geladen
const namen = {};
const covernamen = n => namen[n] ??= fetch(`cover/${n}.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));

function cover(g, sofort) {
  const a = el('a', { className: 'cover', href: shop(g), ariaLabel: g.name + ' auf Steam ansehen', style: '--ton:' + TOENE[Math.floor(g.id / 10) % 8] }, el('span', { ariaHidden: 'true' }, g.name));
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
  $('statt').textContent = mein != null ? 'Steam: ' + eur(g.preis) : r ? 'statt ' + eur(g.normalpreis) : '';
  $('preis').textContent = eur(p);
  $('balken').hidden = !zwei;
  $('balken').replaceChildren(...!zwei ? [] : [[mein != null ? 'Dein Preis' : 'Mit Rabatt', v], [mein != null ? 'Steam-Preis' : 'Ohne Rabatt', vr]].map(([l, x]) =>
    el('div', {}, el('span', {}, l), el('i', { style: `--w:${x / Math.max(v, vr) * 100}%` }), el('b', {}, num(x) + ' Std.'))));
  $('spruch').textContent = urteil(g, p);
  $('stufen').replaceChildren(...v ? [stufen(stufe(g, p))] : []);
  const kosten = v ? 1 / v : 0, normal = r && vr ? URTEILE[stufe(g, ref)] : '';
  $('grund').textContent = !g.minuten ? folgt(g) ? 'Die Spielzeit für dieses Spiel wird noch geladen.' : 'Es gibt noch zu wenige Rezensionen für eine verlässliche Spielzeit.'
    : (!p ? 'Hier riskierst du nur deine Zeit. Käufe im Spiel sind nicht eingerechnet.'
      : kosten < .005 ? 'Eine Stunde kostet dich weniger als 1 Cent.' : `Eine Stunde kostet dich etwa ${kosten < .995 ? nf(kosten * 100) + ' Cent' : nf(kosten, 2) + ' €'}.`)
    + (normal && normal !== urteil(g, p) ? ` Zum Normalpreis wäre das Urteil „${normal.toLowerCase()}“.` : '')
    + (p && g.positiv < 70 ? ' Schwache Bewertungen drücken das Urteil.' : '');
  $('zeit').textContent = g.minuten ? std(g.minuten) : 'unbekannt';
  $('positiv').textContent = g.rezensionen ? g.positiv + ' % von ' + nf(g.rezensionen) : 'keine Bewertungen';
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
    el('span', {}, el('span', { className: 'v' }, el('b', {}, num(proEuro(g))), 'Std. pro Euro'), el('span', { className: 'p' }, el('s', {}, eur(g.normalpreis)), el('b', {}, eur(g.preis))))))));
}

function liste() {
  const min = +$('min').value, viele = +$('viele').value, s = $('sort').value, gratis = preis === '0';
  const auswahl = [...gewaehlt], laedt = auswahl.some(t => !t.passt), imFilter = laedt ? [] : auswahl.length ? alle.filter(g => auswahl.every(t => t.passt(g))) : alle;
  const a = imFilter.filter(g => g.rezensionen >= viele && (!min || g.rezensionen && g.positiv >= min)
    && (preis === '' || (gratis ? !g.preis : g.preis && g.preis <= +preis)) && (!$('nurrabatt').checked || rabatt(g)) && (g.minuten || $('ohne').checked));
  const wert = { v: g => gratis ? g.minuten : proEuro(g), o: g => gratis ? g.minuten : proEuro(g, g.normalpreis), d: rabatt, c: g => g.rezensionen, t: g => g.minuten, p: g => -g.preis }[s];
  a.sort((x, y) => wert(y) - wert(x) || y.rezensionen - x.rezensionen);
  $('typisch').textContent = '';
  const zeiten = auswahl.length ? imFilter.filter(g => g.minuten).map(g => g.minuten).sort((x, y) => x - y) : [];
  if (zeiten.length > 4) $('typisch').append(`Typische Spielzeit in „${auswahl.map(t => t.name).join(' + ')}“: `, el('b', {}, std(zeiten[zeiten.length >> 1])));
  $('anzahl').textContent = laedt ? 'Kategorie wird geladen' : a.length ? nf(a.length) + (a.length === 1 ? ' Spiel' : ' Spiele') : auswahl.length && imFilter.length ? `Zur Kategorie ${imFilter.length === 1 ? 'gehört 1 Spiel, es passt' : `gehören ${nf(imFilter.length)} Spiele, sie passen`} aber nicht zu den übrigen Filtern.` : 'Kein Spiel passt zu diesen Filtern.';
  const td = (l, ...x) => { const t = el('td', {}, ...x); t.dataset.l = l; return t; };
  $('zeilen').replaceChildren(...a.slice(0, zeigen).map(g => {
    const v = proEuro(g), r = rabatt(g);
    return el('tr', {},
      el('th', { scope: 'row' }, el('span', { className: 'spiel' }, cover(g), el('button', { onclick: () => waehle(g, true) }, g.name))),
      td('Preis', el('b', {}, eur(g.preis)), r ? el('small', {}, el('s', {}, eur(g.normalpreis)), ' ', el('b', {}, minus(g))) : ''),
      td('Spielzeit', g.minuten ? std(g.minuten) : '–'),
      td('Positiv', g.rezensionen ? g.positiv + ' %' : '–'),
      td('Std. pro Euro', el('span', { className: 'std' }, v ? num(v) : '–'), r && g.minuten ? el('small', {}, num(proEuro(g, g.normalpreis)) + ' ohne Rabatt') : ''),
      td('Urteil', el('b', {}, urteil(g)), v ? stufen(stufe(g)) : ''));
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
async function schalte(t) {
  if (!gewaehlt.delete(t)) gewaehlt.add(t);
  zeigeKategorien();
  neu();
  if (gewaehlt.has(t) && !t.passt) {
    try {
      const r = await fetch(`tag/${t.datei}.json`);
      if (!r.ok) throw new Error(r.status);
      let id = 0;
      const ids = new Set((await r.json()).map(d => id += d)); // gespeichert sind nur die Abstände
      t.passt = g => ids.has(g.id);
    } catch {
      gewaehlt.delete(t);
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
  $('treffer').replaceChildren(...m.map(g => el('li', {}, el('button', { type: 'button', onclick: () => waehle(g) }, el('span', {}, g.name), el('span', {}, eur(g.preis))))));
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
    $('stand').textContent = 'Stand: ' + j.stand.split('-').reverse().join('.') + '.';
    if (j.kategorien?.length) {
      kategorien = j.kategorien;
      typisch = j.kategorie_minuten || [];
    }
  } catch {
    $('name').textContent = 'Die Spieldaten konnten nicht geladen werden.';
    return;
  }
  ladeKategorien();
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
