// Listen aus Word (.docx) oder Text als Tabelle (18.12.2026, To-do-Listen einlesen): Absätze in der Aufzählung sind Einträge, ein Absatz
// außerhalb der Aufzählung ist eine Überschrift (Gruppe, z. B. das Projekt „A480 Knauf“) oder – wenn gruppe nein sagt – eine Notiz zum
// Eintrag davor. Durchgestrichen heißt erledigt. Ergebnis: Spalten Gruppe · Eintrag · Notiz · Erledigt („x“), wie eine Tabelle aus Excel.
// Reine Textfunktion bis auf das Entpacken: läuft im Browser und in Node gleich.
import { zipLesen, type Tabelle } from './tabellendatei';
import { DateiFehler, officeLesen } from './xlsdatei';
import { kinder, xmlLesen, type XmlKnoten } from './xml';

export interface Absatz { text: string; liste: boolean; durch: boolean }
export const LISTEN_KOPF = ['Gruppe', 'Eintrag', 'Notiz', 'Erledigt'];

/** Alle Knoten eines Namens unter k, in Reihenfolge (auch in Tabellenzellen). */
const alle = (k: XmlKnoten, name: string): XmlKnoten[] => k.kinder.flatMap((c) => (c.name === name ? [c] : alle(c, name)));
const an = (k: XmlKnoten | undefined) => !!k && !['0', 'false', 'off'].includes(k.attr.val ?? '');

/** Absätze eines Word-Dokuments: Text, ob in einer Aufzählung (numPr), ob (überwiegend) durchgestrichen. */
export const wordAbsaetze = (b: Uint8Array): Promise<Absatz[]> => officeLesen('Word', () => absaetzeAus(b));
async function absaetzeAus(b: Uint8Array): Promise<Absatz[]> {
  const datei = (await zipLesen(b)).get('word/document.xml');
  if (!datei) throw new DateiFehler('Die Datei ist kein Word-Dokument (.docx).');
  const doc = xmlLesen(new TextDecoder().decode(await datei()));
  return alle(doc, 'p').map((p) => {
    const pPr = p.kinder.find((c) => c.name === 'pPr');
    const laeufe = alle(p, 'r').map((r) => ({ text: kinder(r, 't').map((t) => t.text).join('') + (kinder(r, 'tab').length ? ' ' : ''),
      durch: an(r.kinder.find((c) => c.name === 'rPr')?.kinder.find((c) => c.name === 'strike' || c.name === 'dstrike')) }));
    const text = laeufe.map((l) => l.text).join('').replace(/\s+/g, ' ').trim();
    const mitText = laeufe.filter((l) => l.text.trim()), durch = mitText.length > 0 && mitText.filter((l) => l.durch).reduce((n, l) => n + l.text.length, 0) * 2 > mitText.reduce((n, l) => n + l.text.length, 0);
    return { text, liste: !!pPr?.kinder.some((c) => c.name === 'numPr'), durch };
  });
}

const PUNKT = /^\s*(?:[-–•*·▪◦]|\d{1,3}[.)]|\[[ xX]?\])\s+/;
/** Ein Text ist eine Aufzählung, wenn mindestens zwei Zeilen mit „-“, „•“, „1.“ oder „[ ]“ beginnen. */
export const istAufzaehlung = (t: string) => t.split(/\r?\n/).filter((z) => PUNKT.test(z)).length >= 2;
/** Zeilen eines Texts als Absätze: mit Aufzählungszeichen = Eintrag („[x]“ = erledigt), sonst Überschrift oder Notiz. */
export const textAbsaetze = (t: string): Absatz[] => t.split(/\r?\n/).map((z) => {
  let r = z, durch = false;
  while (PUNKT.test(r)) { durch ||= /^\s*\[[xX]\]/.test(r); r = r.replace(PUNKT, ''); }   // „- [x] …“: Aufzählungszeichen und Kästchen
  return { text: r.trim(), liste: r !== z, durch };
});

/** Absätze → Tabelle. Leere Absätze fallen weg; eine durchgestrichene Überschrift macht ihre Einträge nicht erledigt (das steht je Eintrag). */
export function listeAlsTabelle(absaetze: Absatz[], gruppe: (text: string) => boolean = () => true): Tabelle {
  const zeilen: string[][] = [];
  let aktuell = '';
  for (const a of absaetze) {
    if (!a.text) continue;
    if (a.liste) { zeilen.push([aktuell, a.text, '', a.durch ? 'x' : '']); continue; }
    const letzte = zeilen[zeilen.length - 1];
    if (!gruppe(a.text) && letzte && letzte[0] === aktuell) { letzte[2] = letzte[2] ? `${letzte[2]}\n${a.text}` : a.text; continue; }
    aktuell = a.text;
  }
  if (!zeilen.length) throw new Error('In der Datei steht keine Aufzählung – Einträge bitte als Liste (Aufzählungszeichen oder Nummern).');
  return { kopf: LISTEN_KOPF, zeilen };
}
