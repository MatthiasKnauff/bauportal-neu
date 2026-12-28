// Allplan-Kundenkataloge aus dem Bauteil-Baukasten (wie im bisherigen Bauportal „Allplan-Katalog“): die Standardelemente – übliche
// Kombinationen der Optionen einer Vorlage – als Kataloge im Textformat des Allplan-Elementkatalogs (NEM_ELE), fünf nach Bauteilart.
// In Allplan wählt man beim Bauteil unter Material/Qualität einen Eintrag; sein Text beginnt mit dem Code (z. B. 331.02.004), am
// IFC-Import erkennt das Gebäudemodell daran den Aufbau. Codes und Reihenfolge wie bisher – vorhandene Allplan-Modelle passen weiter.
// Reine Rechnung: auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { zip } from '../../kern/xlsx';
import { optionText, preisVon, vorlageLesen, type Teil, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { SCHICHT_KATEGORIEN, dickenVon, type Familie } from './schichten';
import { rundAuf } from '../../kern/werttext';

export const MAX_STD = 96;   // höchstens so viele Standardelemente je Vorlage (wie bisher)

export interface Element { code: string; vorlage: string; wahl: number[]; name: string; bez: string; lang: string; einheit: string; kg: string; teile: Teil[] }

/** Kombinationen der üblichen Optionen (je Schicht alle, wenn keine markiert), gleichmäßig ausgedünnt auf MAX_STD – erste Schicht läuft am langsamsten. */
export function kombis(d: VorlageDaten): number[][] {
  const L = d.schichten.map((s) => { const o = s.optionen.flatMap((x, i) => (x.std ? [i] : [])); return o.length ? o : s.optionen.map((_, i) => i); });
  let aus: number[][] = [[]];
  for (const l of L) aus = aus.flatMap((a) => l.map((i) => [...a, i]));
  if (aus.length > MAX_STD) { const schritt = aus.length / MAX_STD; aus = Array.from({ length: MAX_STD }, (_, i) => aus[Math.floor(i * schritt)]!); }
  return aus;
}

/** Standardelemente aller Vorlagen; Nummer = Stelle in den Kombinationen (auch wenn eine ohne Preis wegfällt, wie bisher). */
export function standardelemente(vorlagen: Werte[], positionen: Record<string, Werte | undefined>): Element[] {
  const aus: Element[] = [];
  for (const v of [...vorlagen].sort((a, b) => String(a.code).localeCompare(String(b.code), 'de', { numeric: true }))) {
    const d = vorlageLesen(v.aufbau);
    kombis(d).forEach((wahl, n) => {
      const teile: Teil[] = [...d.fest], ks: string[] = [], ts: string[] = [];
      d.schichten.forEach((s, i) => { const o = s.optionen[wahl[i]!]!; teile.push(...o.teile); if (o.k) ks.push(o.k); if (o.t) ts.push(`${s.name}: ${optionText(o)}`); });
      if (!(preisVon(teile, positionen).mittel > 0)) return;
      const name = String(v.name ?? ''), bezug = String(v.bezug ?? '');
      aus.push({ code: `${String(v.code)}.${String(n + 1).padStart(3, '0')}`, vorlage: String(v.code), wahl, name, bez: [name, ...ks].join(', '), einheit: String(v.einheit ?? ''), kg: String(v.kg ?? ''), teile,
        lang: [String(v.lang ?? '').trim(), ...ts, ...(bezug ? [`Menge: ${bezug}`] : [])].join('\n') });
    });
  }
  return aus;
}

/** Ein Code aus dem Text eines Materials (Allplan → IFC): „331.02.004 KS 17,5, …“ → Vorlage 331.02, Element 4. */
export function codeAusText(t: string): { vorlage: string; nr: number } | null {
  const m = /(?:^|\s)(\d{3}\.\d{2})\.(\d{3})(?=\s|$|,)/.exec(t);
  return m ? { vorlage: m[1]!, nr: Number(m[2]) } : null;
}

export const KATALOGE: { id: string; titel: string; passt: (kg: string) => boolean }[] = [
  { id: 'kukat1', titel: 'Wände', passt: (k) => ['33', '34'].includes(k.slice(0, 2)) && !['334', '338', '344', '347'].includes(k) },
  { id: 'kukat2', titel: 'Decken, Böden, Gründung', passt: (k) => ['32', '35'].includes(k.slice(0, 2)) && k !== '352' },
  { id: 'kukat3', titel: 'Dächer', passt: (k) => k.slice(0, 2) === '36' && !['362', '366'].includes(k) },
  { id: 'kukat4', titel: 'Fenster, Türen, Öffnungen', passt: (k) => ['334', '338', '344', '347', '352', '362', '366'].includes(k) },
  { id: 'kukat5', titel: 'Weitere (Baugrube, Einbauten, Technik)', passt: () => true },
];

/** Je Vorlage nur die gängigen Aufbauten: erst je Tragschicht (erste Schicht) eine Variante, höchstens ~ziel Einträge je Katalog. */
export function auswahl(el: Element[], ziel = 320): Element[] {
  const je = new Map<string, Element[]>();
  for (const e of el) (je.get(e.vorlage) ?? je.set(e.vorlage, []).get(e.vorlage)!).push(e);
  if (!je.size) return el;
  const k = Math.max(2, Math.min(8, Math.floor(ziel / je.size)));
  return [...je.keys()].sort().flatMap((v) => {
    const L = je.get(v)!, gesehen = new Set<number>(), wahl: Element[] = [];
    for (const e of L) if (!gesehen.has(e.wahl[0] ?? 0)) { gesehen.add(e.wahl[0] ?? 0); wahl.push(e); }
    return [...wahl, ...L.filter((e) => !wahl.includes(e))].slice(0, k);
  });
}

// ---------- Textformat (Windows-1252, CRLF) ----------
const ERSATZ: [RegExp, string][] = [[/–/g, '-'], [/[„“”]/g, '"'], [/’/g, "'"], [/×/g, 'x'], [/²/g, '2'], [/³/g, '3'], [/≤/g, '<='], [/≥/g, '>='], [/Ø/g, 'D']];
const ers = (t: string) => ERSATZ.reduce((s, [r, n]) => s.replace(r, n), t);
const CP = new Map<number, number>([[0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a],
  [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98], [0x2122, 0x99],
  [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f]]);
/** Text → Windows-1252 (Unbekanntes als „?“). */
export function cp1252(t: string): Uint8Array {
  const aus: number[] = [];
  for (const z of ers(t)) { const c = z.codePointAt(0)!; aus.push(c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : CP.get(c) ?? 0x3f); }
  return Uint8Array.from(aus);
}
const datei = (zeilen: string[]) => cp1252(zeilen.map((z) => `${z}\r\n`).join(''));
const zeile = (ref: string, t: string) => ref.padEnd(18) + ers(t).slice(0, 60).padEnd(60);
/** Langtext in Zeilen zu 40 Zeichen (Wortgrenzen). */
export function umbrechen(t: string, breite = 40): string[] {
  const aus: string[] = [];
  for (const absatz of ers(t).split('\n')) {
    let z = '';
    for (const w of absatz.split(/\s+/).filter(Boolean)) {
      if (z && (z + ' ' + w).length > breite) { aus.push(z); z = ''; }
      z = z ? `${z} ${w}` : w;
      while (z.length > breite) { aus.push(z.slice(0, breite)); z = z.slice(breite); }
    }
    aus.push(z);
  }
  return aus;
}

const LIESMICH = (uebersicht: string[]) => `Bauteilkataloge des Bauportals fuer Allplan

${uebersicht.join('\n')}

Einrichten (einmal):
1. Die Ordner kukat1 ... kukat5 in den Buerostandard kopieren (...\\Allplan\\Daten\\std\\).
   Liegen dort schon eigene Kundenkataloge, diese vorher sichern.
2. Allplan: Optionen -> Kataloge -> Katalogzuordnung:
     Wand -> Kundenkatalog 1, Decke/Bodenplatte -> 2, Dach -> 3, Fenster/Tuer/Oeffnung -> 4, Sonstiges -> 5.
3. Beim Bauteil unter Material/Qualitaet den Eintrag waehlen. Je Vorlage stehen nur die gaengigen Aufbauten
   drin; die genaue Ausfuehrung (Schichten) legt man spaeter im Gebaeudemodell mit "Aus dem Baukasten ..." fest.

Mehrschichtige Bauteile: Ganz oben im Katalog stehen die Schichtmaterialien. Je Schicht eins waehlen;
die Dicke nimmt das Bauportal aus der Allplan-Schicht. Beim IFC-Einlesen wird daraus der Aufbau zusammengesetzt.
Ein ganzes Element (z. B. 331.01.001) in einer Schicht hat Vorrang.

Rueckweg: Der Text beginnt mit dem Code (z. B. 331.02.004). Im IFC-Export steht er am Material bzw. an der
Qualitaet; das Gebaeudemodell des Bauportals uebernimmt beim IFC-Import genau diesen Aufbau mit Preis.

Aufbau: KUKATn.KAT ist das Verzeichnis (erste Zeile "*") mit den Kostengruppen; jede Zeile verweist auf eine
Datei im selben Ordner (k331.kat -> Vorlagen, k33101.kat -> Eintraege). Immer den ganzen Ordner kopieren.
`;

/** Die Kataloge als ZIP (Ordner kukat1–5 und LIESMICH.txt) und die Zahl der Einträge. */
export function allplanZip(el: Element[], positionen: Record<string, Werte | undefined>, kgNamen: Record<string, string>, familien: Map<string, Familie> = new Map()): { zip: Uint8Array; anzahl: number; dateien: [string, Uint8Array][] } {
  const dateien: [string, Uint8Array][] = [], uebersicht: string[] = [];
  let rest = [...el], anzahl = 0;
  const KOPF_I = ['*', 'REFNAM            KURZT', ''], KOPF_E = ['#', 'REFNAM            KURZT', ''], KOPF_T = ['#', 'REFNAM            LANGT', ''];
  for (const k of KATALOGE) {
    const hier = rest.filter((e) => k.passt(e.kg));
    rest = rest.filter((e) => !hier.includes(e));
    const sel = auswahl(hier).sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
    if (!sel.length) continue;
    const stamm = [...KOPF_I], kgs = new Map<string, Map<string, Element[]>>();
    // Ebene 0 (Wände, Decken, Dächer): Schichtmaterialien für mehrschichtige Bauteile – die Dicke kommt aus der Allplan-Schicht
    const fam = ['kukat1', 'kukat2', 'kukat3'].includes(k.id) ? [...familien.values()].filter((f) => [...f.kgs].some(k.passt)) : [];
    if (fam.length) {
      stamm.push(zeile('k000', 'Schichtmaterialien (je Schicht wählen, Dicke aus Allplan)'));
      const gr = [...KOPF_I];
      [...SCHICHT_KATEGORIEN.map(([g]) => g), 'Sonstiges'].forEach((gname, i) => {
        const L = fam.filter((f) => f.gruppe === gname).sort((a, b) => b.haeufig - a.haeufig || (a.schluessel.toLowerCase() < b.schluessel.toLowerCase() ? -1 : a.schluessel.toLowerCase() > b.schluessel.toLowerCase() ? 1 : 0));
        if (!L.length) return;
        const dn = `k000${String(i + 1).padStart(2, '0')}`;
        gr.push(zeile(dn, gname));
        const kat = [...KOPF_E], ktx = [...KOPF_T];
        for (const f of L) {
          const dd = dickenVon(f);
          kat.push(zeile(f.schluessel, f.text));
          ktx.push(f.schluessel.padEnd(18));
          const Z = [...umbrechen(`${f.name}: ${f.text}`), ...umbrechen('Dicke kommt aus der Allplan-Schicht.'),
            ...(dd.length ? umbrechen(`Im Baukasten: ${dd.map((d) => String(d).replace('.', ',')).join(', ')} cm`) : []), ...umbrechen(`KG ${[...f.kgs].sort().join(', ')}`)];
          ktx.push(...Z.map((x) => ' '.repeat(18) + x.slice(0, 40)));
        }
        dateien.push([`${k.id}/${dn}.kat`, datei(kat)], [`${k.id}/${dn}.ktx`, datei(ktx)]);
      });
      dateien.push([`${k.id}/k000.kat`, datei(gr)]);
      anzahl += fam.length;
    }
    for (const e of sel) { const g = kgs.get(e.code.slice(0, 3)) ?? kgs.set(e.code.slice(0, 3), new Map()).get(e.code.slice(0, 3))!; (g.get(e.vorlage) ?? g.set(e.vorlage, []).get(e.vorlage)!).push(e); }
    for (const [kg3, vorlagen] of kgs) {
      stamm.push(zeile(`k${kg3}`, `${kg3} ${kgNamen[kg3] ?? ''}`.trim()));
      const zweig = [...KOPF_I];
      for (const [vid, els] of vorlagen) {
        const dn = `k${vid.replace('.', '')}`, vn = els[0]!.name;
        zweig.push(zeile(dn, `${vid} ${vn}`.trim()));
        const kat = [...KOPF_E], ktx = [...KOPF_T];
        for (const e of els) {
          const ref = e.code.slice(0, 17).padEnd(18);
          const txt = vn && e.bez.startsWith(vn) && e.bez.length > vn.length + 2 ? e.bez.slice(vn.length).replace(/^[, ]+/, '') : e.bez;
          kat.push(zeile(ref, `${e.code} ${txt}`));
          ktx.push(ref);
          const L = [...umbrechen(e.bez), ...e.lang.split('\n').flatMap((a) => umbrechen(a)), ers(`Einheit: ${e.einheit}, KG ${e.kg}`), ers(`Bestandteile je ${e.einheit}:`),
            ...e.teile.flatMap(([c, f]) => umbrechen(`${String(rundAuf(f, 3)).replace('.', ',')} ${String(positionen[c]?.einheit ?? '')} ${String(positionen[c]?.kurz ?? c)}`))];
          ktx.push(...L.map((x) => ' '.repeat(18) + x.slice(0, 40)));
        }
        dateien.push([`${k.id}/${dn}.kat`, datei(kat)], [`${k.id}/${dn}.ktx`, datei(ktx)]);
      }
      dateien.push([`${k.id}/k${kg3}.kat`, datei(zweig)]);
    }
    const N = k.id.toUpperCase();
    dateien.push([`${k.id}/${N}.KAT`, datei(stamm)], [`${k.id}/${N}.KTX`, datei(KOPF_T)],
      [`${k.id}/${N}.KTM`, datei(['>', 'REFNAM             KUPD GEW ABR PRIOR SCH     DICKE LAYER BER SMF', '', ''])]);
    anzahl += sel.length;
    uebersicht.push(`  ${k.id}  ${ers(k.titel)}: ${sel.length} Eintraege`);
  }
  dateien.push(['LIESMICH.txt', cp1252(LIESMICH(uebersicht).replace(/\n/g, '\r\n'))]);
  return { zip: zip(dateien), anzahl, dateien };
}
