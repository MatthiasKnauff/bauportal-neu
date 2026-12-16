// Was das Deckblatt eines Ausdrucks zeigt (alles vor dem ersten Umbruch): die Felder seiner Platzhalter – abgelesen am Ausdruck selbst,
// damit eine Änderung am Deckblatt auch die Prüfung ändert. Gebraucht vor dem Versand eines LV (Wunsch 15.12.2026: „Alles, was in den
// Deckblättern des LV erscheint“ muss da sein – sonst fragt der Assistent danach).
import type { Ausdruck } from './druck';
import { istLeer } from './erben';
import { mitProjektnummer } from './werttext';
import type { ObjektModell, Werte } from './modell';

/** Eine Angabe des Deckblatts: ihr Feld (am Objekt oder am Projekt) mit den Feldern, die sie ebenso erfüllen ({a|b}). */
export interface DeckblattAngabe { feld: string; amProjekt: boolean; oder: string[] }

/** Die Felder der Platzhalter auf dem Deckblatt, die es an diesem Objekt bzw. am Projekt gibt – Angaben des Büros ({buero…}) nicht. */
export function deckblattAngaben(a: Ausdruck, objekt: ObjektModell, projekt: ObjektModell): DeckblattAngabe[] {
  const texte: string[] = [];
  for (const b of a.bloecke) {
    if (b.art === 'umbruch' && (!a.deckblattBis || b.id === a.deckblattBis)) break;
    if (b.art === 'titel') texte.push(b.text, b.unter ?? '');
    else if (b.art === 'absatz' || b.art === 'kapitel') texte.push(b.text);
    else if (b.art === 'angaben') for (const z of b.zeilen) texte.push(...('paar' in z ? z.paar.map((x) => x.text) : [z.text]));
    else if (b.art === 'felder') texte.push(...b.felder.map((f) => `{${f}}`));   // z. B. die Vertragsbedingungen auf Seite 2 des LV
  }
  const gibt = (n: string) => (n.startsWith('projekt.') ? projekt.felder.some((f) => f.name === n.slice(8)) : objekt.felder.some((f) => f.name === n));
  const aus: DeckblattAngabe[] = [];
  for (const t of texte) for (const [, roh] of t.matchAll(/\{([^}]+)\}/g)) {
    // ohne „Projektnummer verwenden“ (Büro) steht die Nummer nirgends – also auch nicht danach fragen (16.12.2026)
    const oder = roh!.split('|').map((x) => x.trim()).filter((x) => !x.startsWith('buero') && gibt(x) && !a.deckblattOhne?.includes(x) && (x !== 'projekt.nummer' || mitProjektnummer()));
    if (!oder.length || aus.some((x) => x.oder.join('|') === oder.join('|'))) continue;
    const erstes = oder[0]!;
    aus.push({ feld: erstes.replace(/^projekt\./, ''), amProjekt: erstes.startsWith('projekt.'), oder });
  }
  return aus;
}

/** Angaben, die fehlen: keins ihrer Felder hat einen Wert (Werte des Objekts wirksam, also mit dem, was es vom Projekt/Büro erbt). */
export function fehlendeAngaben(angaben: DeckblattAngabe[], werte: Werte, projektwerte: Werte): DeckblattAngabe[] {
  const wert = (n: string) => (n.startsWith('projekt.') ? projektwerte[n.slice(8)] : werte[n]);
  return angaben.filter((x) => x.oder.every((n) => istLeer(wert(n))));
}
