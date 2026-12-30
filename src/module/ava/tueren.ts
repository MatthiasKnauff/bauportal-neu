// Fenster- & Türliste (wie im bisherigen Bauportal, neu gebaut): ausführliche Liste je Tür bzw. Fenster, kann sich aus dem
// Gebäudemodell füllen und speist das LV. Gleiche Ausführung = eine LV-Position (Menge = Stückzahl); je Gruppe (Fenster,
// Außentüren, Innentüren) ein Titel und davor eine Textposition „Systembeschreibung“ mit allem, was für alle gleich ist.
// Die Positionen tragen einen Schlüssel (Liste | Gruppe | Ausführung) – so bleiben LV und Liste abgleichbar (module/ava/lvplan.ts).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import { zahlLesen } from '../../kern/modell';
import { zahlBis } from '../../kern/werttext';
import type { Werte } from '../../kern/modell';
import { abdruck, type LvZeilePlan } from './lvplan';
import { alsSvg, aufbauSchluessel, aufbauText, aufbauVon, fensterMasse, inMm } from './fensterbau';
import { TUERBAU_TITEL, ZUBEHOER_ALLE, ZUBEHOER_TEXT, bauerVon, normText, normmass, tuerSvg, tuerbauAusZeilen, tuerbauText, tuerbauVon, tuerbauZeilen, zubehoerVon } from './tuerbau';

/** Die Ansicht einer Position: ohne Maßkette immer, mit Maßkette nur bei eingetragenen Maßen. */
function ansichtVon(w: Werte, alsFenster: boolean, kennung: string): { skizze: string; skizzeMass?: string; massVorgabe?: boolean } {
  const echt = !!(inMm(w.b) && inMm(w.h)), m = fensterMasse(w);
  const svg = (mitMass: boolean) => (alsFenster ? alsSvg(aufbauVon(w), m.b, m.h, mitMass ? 280 : 220, mitMass, kennung) : tuerSvg(w, 200, mitMass, kennung));
  return echt ? { skizze: svg(false), skizzeMass: svg(true), massVorgabe: true } : { skizze: svg(false) };
}
import { zubehoerMasshinweis, zubehoerDerListe, zubehoerPositionen, zubehoerVorbemerkung, type Gebaeudedaten, type ZubehoerArt } from './fensterzubehoer';

type E = { id: string; werte: Werte };
// erste Wahl leer – sonst stünde in jeder neuen Tür schon der erste Vorschlag
const o = (...w: string[]) => [{ wert: '', titel: '–' }, ...w.map((x) => ({ wert: x, titel: x }))];
const ARTEN = ['Innentür', 'Fenster', 'Fenstertür', 'Hebeschiebetür', 'Nebeneingangstür', 'Haustür', 'Außentür', 'Wohnungseingangstür', 'Funktionstür', 'Brandschutztür', 'Rauchschutztür', 'Schallschutztür', 'Schiebetür', 'Ganzglastür', 'Stahltür', 'Tor'];
/** Welche Arten Fenster sind (Fensterbau, Zubehör, Brüstung) – alle anderen und eigene Arten sind Türen (Zarge, Türblatt, Schloss …). Wunsch 07.12.2026: nur passende Angaben zeigen. */
export const FENSTER_ARTEN = ['Fenster', 'Fenstertür', 'Hebeschiebetür'];   // Hebeschiebetür als eigene Art (Wunsch 10.12.2026)
export const TUER_ARTEN = ARTEN.filter((w) => w && !FENSTER_ARTEN.includes(w));
/** Feld nur bei Fenstern bzw. nur bei Türen – ohne Art (leer) steht alles da. */
export const NUR_FENSTER = { art: ['', ...FENSTER_ARTEN] }, NUR_TUER = { art: ['', ...TUER_ARTEN, 'eigen'] };
/** Vorschläge, die nur bei Türen bzw. nur bei Fenstern passen (ohne Art steht alles da). */
const je = (v: { tuer: string[]; fenster: string[]; beide: string[] }) => [{ wert: '', titel: '–' },
  ...v.tuer.map((x) => ({ wert: x, titel: x, wenn: NUR_TUER })), ...v.fenster.map((x) => ({ wert: x, titel: x, wenn: NUR_FENSTER })), ...v.beide.map((x) => ({ wert: x, titel: x }))];

/** Vorschläge je Feld (eigene Werte sind erlaubt). */
export const TUER_WERTE: Record<string, { wert: string; titel: string; wenn?: Record<string, string[]> }[]> = {
  art: o(...ARTEN),
  flg: o('1-flg.', '2-flg.', '2-flg. ungleich', 'Schiebetür', 'Pendeltür'), din: o('DIN L', 'DIN R', 'oben'),
  brand: je({ tuer: ['T30', 'T30-RS', 'T90', 'T90-RS', 'RS', 'EI2 30', 'EI2 90'], fenster: ['EI 30', 'EI 90', 'E 30'], beide: ['G30'] }), schall: o('27 dB', '32 dB', '37 dB', '42 dB', '47 dB'), rc: o('RC2', 'RC3', 'RC4'), klima: o('I', 'II', 'III'),
  zarge: o('Stahl-Umfassungszarge', 'Stahl-Eckzarge', 'Stahl-Blockzarge', 'Holz-Umfassungszarge', 'Holz-Blockzarge', 'Alu-Rahmen', 'Kunststoff-Rahmen', 'Holz-Rahmen', 'Holz-Alu-Rahmen', 'Stahl-Rahmen thermisch getrennt', 'Ganzglas-Beschläge', 'zargenlos (flächenbündig)'),
  blatt: o('Röhrenspan', 'Vollspan', 'Stahl doppelwandig', 'Alu-Rahmen mit Füllung', 'flügelüberdeckende Füllung', 'Ganzglas ESG', 'Holz massiv', 'Brandschutzeinlage'),
  // Fenster und Türen haben eigene Oberflächen, Gläser und Brandschutzklassen (Wunsch 09.12.2026: CPL gibt es nicht am Fenster)
  oberfl: je({ tuer: ['CPL', 'HPL', 'Lack weiß', 'Lack RAL nach Wahl', 'Furnier', 'grundiert'], fenster: ['Kunststoff weiß', 'Holz lasiert', 'Holz deckend lackiert', 'eloxiert'], beide: ['Dekorfolie', 'pulverbeschichtet'] }),
  glas: je({ tuer: ['Klarglas VSG', 'Satinato ESG', 'Drahtglas'], fenster: ['Wärmeschutzglas 2-fach', 'Schallschutzglas', 'Sonnenschutzglas'], beide: ['Wärmeschutzglas 3-fach', 'Wärmeschutzglas 3-fach, VSG', 'Satinato', 'Ornamentglas', 'Brandschutzglas'] }),
  schloss: o('BB', 'PZ', 'PZ Mehrfachverriegelung', 'WC', 'Panik', 'Motorschloss', 'ohne'),
  beschlag: o('Drücker/Drücker Edelstahl', 'Drücker/Knauf', 'Stoßgriff', 'Muschelgriff', 'Drücker/Drücker Alu', 'Stoßgriff außen / Drücker innen', 'Knauf außen / Drücker innen'),
};
export const istFensterArt = (art: unknown) => FENSTER_ARTEN.includes(String(art ?? ''));
/** Fenster- und Türliste getrennt (Entscheidung 07.12.2026): zwei Ansichten über denselben Listen – Fenster ist, was im LV unter
 *  „Fenster“ steht (Fenster, Fenstertür, Hebeschiebetür …), alles andere ist Tür. Jede Gattung geht für sich ins LV: ihre Quelle heißt
 *  „<Liste>#fenster“ bzw. „<Liste>#tuer“. */
export type Gattung = 'fenster' | 'tuer';
export const gattungVon = (w: Werte): Gattung => (tuerGruppe(w) === 'Fenster' ? 'fenster' : 'tuer');
export const quellenId = (liste: string, g: Gattung) => `${liste}#${g}`;
/** Liste und Gattung einer Quelle („<Liste>#fenster“); ältere Quellen ohne Gattung stehen für beide. */
export const quelleLesen = (q: string): { liste: string; gattung?: Gattung } => { const [liste, g] = q.split('#'); return { liste: liste!, ...(g === 'fenster' || g === 'tuer' ? { gattung: g } : {}) }; };
/** Ausstattung (angehakt oder nicht) – auch alles Zubehör des Türbauers (14.12.2026: Magnet- und Bürstendichtung fehlten, der Server wies das Häkchen ab). */
export const AUSSTATTUNG: { wert: string; titel: string }[] = [['licht', 'Lichtausschnitt'], ['umfz', 'Umfassungszarge'], ['lueft', 'Lüftungsöffnung'], ['otsch', 'Obentürschließer'],
  ['frl', 'Feststellanlage'], ['oberlicht', 'Oberlicht'], ['seitenteil', 'Seitenteil'], ['bodend', 'Bodendichtung'], ['schwelle', 'schwellenlos'], ['bf', 'barrierefrei'],
  ['panik', 'Panik EN 1125'], ['notaus', 'Notausgang EN 179'], ['eoeff', 'E-Öffner'], ['antrieb', 'Antrieb'], ['zk', 'Zutrittskontrolle'], ['rm', 'Riegelkontakt'],
  ['sa', 'Schließanlage'], ['stopper', 'Türstopper'], ['kanten', 'Kantenschutz'], ['nass', 'Feuchtraum'],
  ['magnetd', 'Magnet-/Anschlagdichtung'], ['buerste', 'Bürstendichtung']].map(([wert, titel]) => ({ wert: wert!, titel: titel! }));

/** Wo die Tür sitzt – gehört nicht zur Ausführung (zwei Türen mit gleicher Ausführung an verschiedenen Orten sind eine Position). */
/** Felder, die nur sagen, wo ein Element sitzt (und ob es ins LV geht) – alles andere ist seine Ausführung. */
export const PLATZ_FELDER = ['nr', 'geschoss', 'raum', 'raumname', 'zu', 'bem', 'anzahl', 'liste', 'projekt', 'bauteil', 'reihe', 'nicht_ins_lv'];
// für den Vergleich der Ausführung zählen Aufbau und Zubehör gesondert (ohne Kennungen bzw. als Positionen)
const ORT = new Set([...PLATZ_FELDER, 'aufbau', 'zubehoer']);
/** Ist das Häkchen der Ausstattung bei dieser Zeile Zubehör mit eigener Position? (nur Türen) */
const istZubehoer = (w: Werte, a: string) => !istFensterArt(w.art) && ZUBEHOER_ALLE.has(a);   // Zubehör: eigene Positionen, nicht Teil der Ausführung
/** Merkmale in der Reihenfolge der LV-Texte. */
const MERKMALE: [string, string][] = [['art', 'Typ'], ['flg', 'Flügel'], ['din', 'Öffnungsrichtung'], ['bruestung', 'Brüstungshöhe'],
  ['wand', 'Wanddicke'], ['zarge', 'Zarge'], ['blatt', 'Türblatt'],
  ['oberfl', 'Oberfläche'], ['farbe', 'Farbe'], ['glas', 'Verglasung'], ['brand', 'Ausführung'], ['schall', 'Schallschutz'], ['rc', 'Einbruchhemmung'],
  ['klima', 'Klimaklasse'], ['schloss', 'Schloss'], ['beschlag', 'Beschlag']];
/** Im LV immer mit ja/nein genannt (wie bisher), sonst nur, wenn angehakt. */
const JA_NEIN: Record<string, string[]> = { Innentüren: ['licht', 'umfz', 'lueft'] };
export const GRUPPEN = ['Fenster', 'Außentüren', 'Innentüren'] as const;
export const ROHBAU = 'Alle Maße sind Rohbaumaße (Maueröffnung). Die Fenstermaße ermittelt der Auftragnehmer am Bau unter Berücksichtigung der Anschlussfugen. Die Ansichten sind von innen gesehen.';

const t = (w: Werte, k: string) => String(w[k] ?? '').trim();
const ausstattung = (w: Werte) => new Set(t(w, 'ausstattung').split(',').map((x) => x.trim()).filter(Boolean));
/** Maß in m oder mm → Text in m („1,01“). */
const mass = (v: unknown) => { const n = zahlLesen(v) ?? NaN; return Number.isFinite(n) && n ? zahlBis(n > 20 ? n / 1000 : n, 3) : String(v ?? ''); };

/** Titel im LV: Fenster, Außentüren, Innentüren. */
export function tuerGruppe(w: Werte): (typeof GRUPPEN)[number] {
  const a = t(w, 'art').toLowerCase();
  if (a.includes('fenster') || a.includes('hebeschiebe')) return 'Fenster';
  if (/^(außen|aussen|nebeneingang|haus|tor)/.test(a)) return 'Außentüren';
  return 'Innentüren';
}

/** Die Ausführung einer Tür als Text (alles außer dem Ort) – gleiche Ausführung, gleiche Position. */
export function ausfuehrung(w: Werte, dinTrennen = true): string {
  // der Aufbau (Fensterbau) zählt ohne seine Kennungen: gleich gebaute Fenster sind eine Position
  // Türen (Türbauer, 08.12.2026): kein Fensterbau; Zubehör (Türstopper, Obentürschließer …) sind eigene Positionen und zählen nicht zur Ausführung
  const tuer = !istFensterArt(w.art);
  return ((w.aufbau && !tuer) || bauerVon(w.art) === 'aussen' ? `${aufbauSchluessel(aufbauVon(w))}|` : '') + JSON.stringify(Object.keys(w).filter((k) => !ORT.has(k) && (dinTrennen || k !== 'din') && w[k] !== null && w[k] !== '' && w[k] !== false).sort()
    .map((k) => [k, k === 'ausstattung' ? [...ausstattung(w)].filter((a) => !tuer || !ZUBEHOER_ALLE.has(a)).sort().join(',') : w[k]]).filter(([, v]) => v !== ''));
}
const zeileMerkmal = (k: string, titel: string, v: string) => `${titel}: ${k === 'din' ? ({ 'DIN L': 'L', 'DIN R': 'R' } as Record<string, string>)[v] ?? v : k === 'bruestung' ? mass(v) : k === 'brand' ? v.replace('-', '') : v}`;

/** Text der Systembeschreibung: was für alle Türen der Gruppe gleich ist. */
function systemText(gruppe: string, gemeinsam: Werte, zubehoer: string[] = []): string {
  const z: string[] = [];
  for (const [k, titel] of MERKMALE.slice(1)) if (k in gemeinsam && !['din', 'brand', 'art'].includes(k)) z.push(zeileMerkmal(k, titel, t(gemeinsam, k)));
  for (const a of AUSSTATTUNG) if (ausstattung(gemeinsam).has(a.wert) && !(JA_NEIN[gruppe] ?? []).includes(a.wert) && !(gruppe !== 'Fenster' && ZUBEHOER_ALLE.has(a.wert))) z.push(a.titel);
  // Fenster (Entscheidung 06.12.2026): die Maße sind Rohbaumaße – einmal hier, nicht in jeder Position
  if (gruppe === 'Fenster') z.unshift(ROHBAU);
  z.push(...zubehoer);   // Zeilen der Vorbemerkung: Fensterbänke, Rollläden, Sonnenschutz …
  return z.length ? z.join('\n') : '(Hersteller/System, Profile, Oberfläche, Beschläge, Anschlüsse – bitte ergänzen)';
}
/** Langtext einer Position: Einbaupositionen, Räume, Typ, Maße und was von der Systembeschreibung abweicht. */
/** Schlusssatz jeder Fenster- und Türposition (Wunsch 17.12.2026) */
const liefern = (gruppe: string) => (gruppe === 'Fenster' ? 'Das Fenster wie beschrieben liefern und montieren.' : 'Die Tür wie beschrieben liefern und montieren.');

function positionsText(liste: E[], gemeinsam: Werte, gruppe: string): string {
  const w = liste[0]!.werte, z = [`Einbauposition: ${liste.map((x) => t(x.werte, 'nr') || '?').join(', ')}`];
  const raeume = liste.map((x) => t(x.werte, 'raumname') || t(x.werte, 'raum')).filter(Boolean);
  if (raeume.length) z.push(`Raum: ${raeume.join(', ')}`);
  z.push(zeileMerkmal('art', 'Typ', t(w, 'art')));
  if (t(w, 'b') || t(w, 'h')) z.push(`Maße (bxh): ${mass(w.b) || '?'}x${mass(w.h) || '?'}`);
  const tuer = !istFensterArt(w.art);
  if ((w.aufbau && !tuer) || bauerVon(w.art) === 'aussen') z.push(aufbauText(aufbauVon(w)), 'Ausführung nach Ansicht (von innen gesehen).');
  if (tuer) {   // Türbauer: Normmaß nach DIN 18101 aus dem Rohbaumaß (nur Innentüren, wenn die Öffnung zur Norm passt), dazu Kante, Lichtausschnitt, Seitenteil …
    const n = bauerVon(w.art) === 'innen' ? normmass(w.b, w.h, w.flg, tuerbauVon(w).kante) : null;
    if (n?.passt) z.push(normText(n, tuerbauVon(w).kante));
    if (inMm(w.b) && inMm(w.h)) z.push('Ausführung nach Ansicht (von der Bandseite gesehen).');
    z.push(...tuerbauZeilen(w));
  }
  for (const [k, titel] of MERKMALE.slice(1)) if (t(w, k) && (k === 'din' || k === 'brand' || !(k in gemeinsam))) z.push(zeileMerkmal(k, titel, t(w, k)));
  const hat = ausstattung(w);
  for (const k of JA_NEIN[gruppe] ?? []) z.push(`${AUSSTATTUNG.find((a) => a.wert === k)!.titel}: ${hat.has(k) ? 'ja' : 'nein'}`);
  for (const a of AUSSTATTUNG) if (hat.has(a.wert) && !(JA_NEIN[gruppe] ?? []).includes(a.wert) && !ausstattung(gemeinsam).has(a.wert) && !istZubehoer(w, a.wert)) z.push(a.titel);
  z.push(...[...new Set(liste.flatMap((x) => t(x.werte, 'bem').split('\n').map((b) => b.trim()).filter(Boolean)))].sort());   // jede Zeile der Bemerkungen einmal
  z.push(liefern(gruppe));   // am Ende immer „… liefern und montieren“ (Wunsch 17.12.2026)
  return z.join('\n');
}

/** Zeilen „Merkmal: Wert“ eines Positionstexts (das erste „: “ trennt). */
const merkmaleAus = (text: string): Map<string, string> => new Map(text.split('\n').flatMap((z) => { const i = z.indexOf(': '); return i > 0 ? [[z.slice(0, i).trim(), z.slice(i + 2).trim()] as [string, string]] : []; }));
/** Rückfluss aus dem LV (Wunsch 09.12.2026): Wer im Text einer Fenster- oder Türposition eine Merkmalszeile ändert, ändert das Element.
 *  alt: der Text, wie ihn die Liste erzeugt; neu: der Text der Position. Gibt die Werte, die am Element zu ändern sind – nur für Zeilen,
 *  die sich geändert haben und zu einem Feld der Liste oder des Türbaus gehören; freien Text nimmt freitextRueckfluss. */
export function textRueckfluss(alt: string, neu: string, werte: Werte): Werte | null {
  const a = merkmaleAus(alt), n = merkmaleAus(neu), w: Werte = {};
  for (const [k, titel] of MERKMALE) {
    if ((a.get(titel) ?? '') === (n.get(titel) ?? '')) continue;
    const v = n.get(titel) ?? '';
    w[k] = !v ? null : k === 'din' ? (/^(DIN\s*)?L/i.test(v) ? 'DIN L' : /^(DIN\s*)?R/i.test(v) ? 'DIN R' : v) : v;
  }
  const mA = a.get('Maße (bxh)') ?? '', mN = n.get('Maße (bxh)') ?? '';
  if (mA !== mN) { const m = /^\s*([\d.,]+)\s*[x×]\s*([\d.,]+)/.exec(mN); const zahl = (x: string) => { const q = Number(x.replace(/\./g, '').replace(',', '.')); return q > 20 ? q : Math.round(q * 1000); };   // wie eingetragen: m oder mm
    if (m) { if (zahl(m[1]!) !== inMm(werte.b)) w.b = zahl(m[1]!); if (zahl(m[2]!) !== inMm(werte.h)) w.h = zahl(m[2]!); } }
  if (!istFensterArt(w.art ?? werte.art)) { const bau = tuerbauAusZeilen(a, n, tuerbauVon(werte)); if (bau) w.tuerbau = tuerbauText(bau); }
  return Object.keys(w).length ? w : null;
}

/** Freier Text im LV (Entscheidung 09.12.2026): Zeilen, die jemand im Text der Position ergänzt und die zu keinem Merkmal gehören, kommen in die
 *  Bemerkung des Elements – so bleiben sie beim Abgleichen stehen und stehen in der Liste. dazu: neue freie Zeilen; weg: Zeilen, die nicht mehr im Text stehen. */
export function freitextRueckfluss(alt: string, neu: string): { dazu: string[]; weg: string[] } | null {
  const zeilen = (x: string) => x.split('\n').map((z) => z.trim()).filter(Boolean);
  const A = zeilen(alt), N = zeilen(neu), bekannt = new Set([...MERKMALE.map((m) => m[1]), ...TUERBAU_TITEL, ...merkmaleAus(alt).keys()]);
  const merkmal = (z: string) => z.includes(': ') && bekannt.has(z.slice(0, z.indexOf(': ')).trim());
  const dazu = N.filter((z) => !A.includes(z) && !merkmal(z)), weg = A.filter((z) => !N.includes(z));
  return dazu.length || weg.length ? { dazu, weg } : null;
}
/** Die Bemerkung eines Elements nach dem Rückfluss: ihre Zeilen ohne die entfernten, dazu die neuen (keine doppelt). null: unverändert. */
export function bemNach(bem: unknown, f: { dazu: string[]; weg: string[] }): string | null | undefined {
  const B = String(bem ?? '').split('\n').map((z) => z.trim()).filter(Boolean), N = [...B.filter((z) => !f.weg.includes(z)), ...f.dazu.filter((z) => !B.includes(z))];
  return N.join('\n') === B.join('\n') ? undefined : N.join('\n') || null;
}

/** Türen → Zeilen fürs LV, je Gruppe: Titel, Systembeschreibung (Hinweistext), Positionen „… gemäß vorangegangener Systembeschreibung“. */
/** Wie die Liste ins LV geht (Felder der Türliste, Gruppe „Ins LV“): links/rechts getrennt, Textform, Obertitel über den Gruppen. */
export interface InsLvArt { dinTrennen?: boolean; lang?: boolean; obertitel?: string; zubehoer?: ZubehoerArt[]; gebaeude?: Gebaeudedaten }
/** gebaeude: Daten des Gebäudes (Traufhöhe) – für die Varianten des Zubehörs aus den Katalogen. */
export const insLvArt = (liste: Werte, gebaeude?: Gebaeudedaten): InsLvArt => ({ dinTrennen: !liste.din_zusammen, lang: liste.lv_text === 'lang', obertitel: String(liste.obertitel ?? '').trim() || undefined, zubehoer: zubehoerDerListe(liste), gebaeude });
/** Kostengruppe nach DIN 276 (2018-12, gleich in 2008-12): Fenster und Außentüren 334 Außenwandöffnungen (mit Fensterbank, Insektenschutz,
 *  Lüfter), Rollladen und Sonnenschutz 338 Lichtschutz zur KG 330, Innentüren 344 Innenwandöffnungen. */
export const kgVon = (gruppe: string, zubehoer?: string): string => (zubehoer === 'rollo' || zubehoer === 'sonne' ? '338' : gruppe === 'Innentüren' ? '344' : '334');
export function tuerenInsLv(tueren: E[], listeId: string, art: InsLvArt | boolean = true): LvZeilePlan[] {
  const { dinTrennen = true, lang = false, obertitel, zubehoer = [], gebaeude = {} } = typeof art === 'boolean' ? { dinTrennen: art } : art;
  const aus: LvZeilePlan[] = [];
  // Obertitel: Schlüssel = die Liste selbst – die Gruppen-Titel („Liste|Fenster“) stehen dann darunter
  if (obertitel && tueren.length) aus.push({ schluessel: listeId, art: 'titel', kurztext: obertitel, langtext: '', menge: null, einheit: '', herkunft: [] });
  for (const gruppe of GRUPPEN) {
    const T = tueren.filter((x) => tuerGruppe(x.werte) === gruppe);
    if (!T.length) continue;
    const je = new Map<string, E[]>();
    for (const x of T) { const k = ausfuehrung(x.werte, dinTrennen); (je.get(k) ?? je.set(k, []).get(k)!).push(x); }
    // gemeinsam: was alle Türen der Gruppe gleich haben (ohne Typ, Maße, Anschlag) – nur, wenn es mehrere Ausführungen gibt
    const gemeinsam: Werte = {};
    if (je.size > 1 && !lang) {
      const schluessel = new Set(T.flatMap((x) => Object.keys(x.werte)).filter((k) => !ORT.has(k) && !['din', 'b', 'h', 'art', 'typ', 'tuerbau'].includes(k)));
      for (const k of schluessel) {
        const w0 = k === 'ausstattung' ? null : t(T[0]!.werte, k);
        if (k === 'ausstattung') { const alle = [...ausstattung(T[0]!.werte)].filter((a) => T.every((x) => ausstattung(x.werte).has(a))); if (alle.length) gemeinsam.ausstattung = alle.join(','); }
        else if (w0 && T.every((x) => t(x.werte, k) === w0)) gemeinsam[k] = w0;
      }
    }
    aus.push({ schluessel: `${listeId}|${gruppe}`, art: 'titel', kurztext: gruppe, langtext: '', menge: null, einheit: '', herkunft: [] });
    const zv = gruppe === 'Fenster' ? zubehoerVorbemerkung(zubehoer, T, gebaeude) : [];
    if (!lang) aus.push({ schluessel: `${listeId}|${gruppe}|system`, art: 'hinweis', kurztext: `Systembeschreibung ${gruppe}`, langtext: systemText(gruppe, gemeinsam, zv), menge: null, einheit: '', herkunft: [] });
    else if (gruppe === 'Fenster') aus.push({ schluessel: `${listeId}|${gruppe}|vorbemerkung`, art: 'hinweis', kurztext: 'Vorbemerkung Fenster', langtext: [ROHBAU, ...zv].join('\n'), menge: null, einheit: '', herkunft: [] });
    for (const [k, zeilen] of je) {
      const w = zeilen[0]!.werte;
      aus.push({
        schluessel: `${listeId}|${gruppe}|${abdruck(k)}`, art: 'normal', kg: kgVon(gruppe), gewerkWort: gruppe === 'Fenster' ? 'fenster' : 'tür',
        // Textform „ausführlich“: jede Position mit allen Merkmalen, ohne Systembeschreibung
        kurztext: lang ? `${t(w, 'art') || (gruppe === 'Fenster' ? 'Fenster' : 'Tür')}${t(w, 'b') && t(w, 'h') ? ` ${t(w, 'b')} × ${t(w, 'h')}` : ''}` : `${t(w, 'art') || (gruppe === 'Fenster' ? 'Fenster' : 'Tür')} gemäß vorangegangener Systembeschreibung`,
        langtext: positionsText(zeilen, gemeinsam, gruppe), menge: zeilen.reduce((s, x) => s + Math.max(1, Math.round(Number(x.werte.anzahl ?? 1)) || 1), 0), einheit: 'St',
        herkunft: zeilen.map((x) => x.id),
        // die Ansicht steht in der Position (Entscheidung 06.12.2026) – auch ohne Maße (Wunsch 10.12.2026): dann mit den Vorgabemaßen, mit
        // denen Fensterbau und Türbauer zeichnen. Die Fassung mit Maßkette gibt es erst, wenn Breite und Höhe stehen; welche im LV steht,
        // entscheidet die Position (Feld „skizze_mass“; Vorgabe mit Maßen – Wunsch 09.12.2026). Fenster auch ohne Zeichnung im
        // Fensterbauer: die Grundform aus Art und Flügeln (aufbauVon)
        ...ansichtVon(w, gruppe === 'Fenster' || bauerVon(w.art) === 'aussen', `p${abdruck(k)}`),
      });
    }
    // Zubehör der Türen (Türbauer, 08.12.2026): je Art eine eigene Position – Menge = Türen, die es haben
    if (gruppe !== 'Fenster') for (const zk of [...ZUBEHOER_ALLE]) {
      const mit = T.filter((x) => zubehoerVon(x.werte).includes(zk)); if (!mit.length) continue;
      aus.push({ schluessel: `${listeId}|${gruppe}|zub|${zk}`, art: 'normal', kg: kgVon(gruppe), kurztext: ZUBEHOER_TEXT[zk]!.kurz, langtext: `${ZUBEHOER_TEXT[zk]!.lang}\nEinbauposition: ${mit.map((x) => t(x.werte, 'nr') || '?').join(', ')}`,
        menge: mit.reduce((s, x) => s + Math.max(1, Math.round(Number(x.werte.anzahl ?? 1)) || 1), 0), einheit: 'St', herkunft: mit.map((x) => x.id) });
    }
    // Zubehör je Ausführung (Fensterbänke, Rollläden …): Menge aus den Fenstern, Nummer und Preis aus den Katalogen
    if (gruppe === 'Fenster') for (const z of zubehoerPositionen(zubehoer, T, gebaeude)) aus.push({ schluessel: `${listeId}|${gruppe}|zub|${z.k}|${z.j}`, art: 'normal', kg: kgVon(gruppe, z.k), kurztext: z.kurztext,
      langtext: `Einbauposition: ${z.herkunft.map((id) => { const w = T.find((x) => x.id === id)!.werte; return `${t(w, 'nr') || '?'}${t(w, 'b') && t(w, 'h') ? ` (${t(w, 'b')} × ${t(w, 'h')})` : ''}`; }).join(', ')}\n${zubehoerMasshinweis(z.k)}\n${z.einheit === 'm' ? `In ${z.stueck} ${z.stueck === 1 ? 'Einzellänge' : 'Einzellängen'} liefern und montieren.` : 'Liefern und montieren.'}`, menge: z.menge, einheit: z.einheit, herkunft: z.herkunft,
      ...(z.code ? { katalog: z.code } : {}), ...(z.ep != null ? { ep: z.ep } : {}) });
  }
  return aus;
}
