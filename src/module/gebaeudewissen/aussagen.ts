// Gebäudewissen, Ebene 2 – Aussagen mit Beleg (Neuaufbau des Gebäudemodells, GO 22.12.2026). Ein Gebäude ist zuerst eine Sammlung
// von Aussagen: „Außenwand, Dicke, 30 cm, aus der Baualtersklasse angenommen“. Mehrere Aussagen zur selben Eigenschaft stehen
// nebeneinander; eine gilt. Nichts wird gelöscht – eine überholte Annahme bleibt als Prüffall stehen (lag der spätere Messwert
// in der angenommenen Spanne?). Reine Rechnung ohne Datenbank und ohne KI: läuft im Browser, auf dem Server und in den Tests.

/** Die vier Informationsklassen im Wortlaut des Konzepts: A gemessen oder dokumentiert · B aus Plänen oder Unterlagen übernommen ·
 *  C aus Regeln und Typologien abgeleitet · D geschätzt oder unbekannt. */
export type Stufe = 'A' | 'B' | 'C' | 'D';
export const STUFE: Record<Stufe, string> = { A: 'gemessen oder dokumentiert', B: 'aus Plänen oder Unterlagen übernommen', C: 'aus Regeln und Typologien abgeleitet', D: 'geschätzt oder unbekannt' };
const RANG: Record<Stufe, number> = { A: 0, B: 1, C: 2, D: 3 };

/** Zustand des Gebäudes, für den eine Aussage gilt – die fünf Zustände aus dem Konzept (Entscheidung 22.12.2026: alle eigens gespeichert):
 *  wie gebaut · Bestand heute (nach früheren Modernisierungen) · geplant · während der Ausführung · fertiggestellt.
 *  Die Maßnahme ist der Unterschied zwischen Bestand und Ziel. Die Schlüssel „bestand“ und „ziel“ sind die bisherigen. */
export type Zustand = 'ursprung' | 'bestand' | 'ziel' | 'ausfuehrung' | 'fertig';
export const ZUSTAENDE: Record<Zustand, string> = {
  ursprung: 'Wie gebaut (vor jeder Maßnahme)', bestand: 'Bestand heute (nach früheren Modernisierungen)', ziel: 'Geplanter Zustand',
  ausfuehrung: 'Während der Ausführung', fertig: 'Fertiggestellt',
};
/** Wovon ein Zustand erbt, solange für ihn nichts anderes gesagt ist: Was nicht modernisiert wurde, ist wie gebaut; was die Planung nicht
 *  anfasst, bleibt Bestand; auf der Baustelle gilt der Bestand, bis etwas ausgeführt ist; fertiggestellt ist wie geplant, bis eine
 *  Abweichung festgehalten wird. */
export const ERBT_VON: Record<Zustand, Zustand | null> = { ursprung: null, bestand: 'ursprung', ziel: 'bestand', ausfuehrung: 'bestand', fertig: 'ziel' };
/** Warum ein Wert offen ist: im Bestand eine unbekannte Tatsache (man kann nachmessen, es gibt Häufigkeiten),
 *  im Neubau und beim Ziel eine noch nicht getroffene Entscheidung (man muss entscheiden, es gibt keine Wahrscheinlichkeit). */
export type Offen = 'unbekannt' | 'unentschieden';
export type Wert = string | number | boolean;

export interface Aussage {
  id: string;
  element: string;            // Kennung des Elements (Wand, Raum, Gebäude …)
  eigenschaft: string;        // z. B. „bauart“, „daemmung_cm“
  wert: Wert;
  stufe: Stufe;
  quelle: string;             // woher: „Aufmaß 12.11.“, „IWU 2018, Tabelle 23“, „Baubeschreibung S. 2“
  zustand: Zustand;
  seit?: number;              // Jahr, seit dem der Wert gilt (Baujahr, Jahr der Modernisierung, Fertigstellung) – die zeitliche Gültigkeit
  gewicht?: number;           // Häufigkeit dieser Möglichkeit (nur bei „unbekannt“, Stufen C und D); Summe je Eigenschaft = 1
  /** Die Möglichkeit gilt nur, wenn andere Eigenschaften desselben Elements bestimmte Werte haben (die Dämmstärke nur bei gedämmter Wand, der
   *  Stein je nach Bauart): Annahmen, die sich gegenseitig beeinflussen. Die Gewichte summieren dann je Bedingung auf 1. */
  wenn?: { eigenschaft: string; wert: Wert }[];
  sonst?: Wert;               // der Wert der Eigenschaft, wenn keine der Bedingungen zutrifft (0 cm Dämmung bei ungedämmter Wand)
  vonKi?: boolean;            // aus der KI-Schicht: gilt als ungeprüft, bis ein Mensch bestätigt
  bestaetigt?: boolean;
}

/** Was es im Bestand nur unter einer Bedingung gibt: Die Dämmstärke gibt es nur bei gedämmtem Bauteil – sonst ist sie 0. Daran hängen die
 *  Häufigkeiten (sie gelten unter der Bedingung) und die Rechnung (steht fest, dass nicht gedämmt ist, braucht die Dämmstärke keine Aussage). */
export const NUR_WENN: Record<string, { eigenschaft: string; wert: Wert; sonst: Wert }> = {
  daemmung_cm: { eigenschaft: 'gedaemmt', wert: 'ja', sonst: 0 }, ogd_daemmung_cm: { eigenschaft: 'ogd_gedaemmt', wert: 'ja', sonst: 0 }, dach_daemmung_cm: { eigenschaft: 'dach_gedaemmt', wert: 'ja', sonst: 0 },
};

export interface Geltung {
  gilt: Aussage | null;       // die eine geltende Aussage – null, solange mehrere Möglichkeiten offen sind
  offen: Offen | null;
  moeglich: Aussage[];        // die offenen Möglichkeiten (mit Gewicht bei „unbekannt“)
  widerspruch: Aussage[];     // gleichrangige belegte Aussagen mit verschiedenen Werten – wird angezeigt, nicht still aufgelöst
  ueberholt: Aussage[];       // was durch Besseres abgelöst ist (bleibt als Prüffall)
}

const schluessel = (element: string, eigenschaft: string, zustand: Zustand) => `${element}|${eigenschaft}|${zustand}`;

/** Welche Aussage gilt: A vor B vor C vor D; eine unbestätigte KI-Aussage zählt eine Stufe schwächer als ihre Quelle.
 *  Auf Stufe C/D dürfen mehrere Möglichkeiten nebeneinander stehen – dann gilt keine, die Eigenschaft ist offen.
 *  Ein Zustand erbt vom vorhergehenden, solange für ihn nichts gesagt ist (ERBT_VON): Eine Wand, die nicht angefasst wird, bleibt. */
export function geltung(alle: Aussage[], element: string, eigenschaft: string, zustand: Zustand): Geltung {
  let da: Aussage[] = [];
  for (let z: Zustand | null = zustand; z && !da.length; z = ERBT_VON[z]) { const von = z; da = alle.filter((a) => a.element === element && a.eigenschaft === eigenschaft && a.zustand === von); }
  if (!da.length) return { gilt: null, offen: null, moeglich: [], widerspruch: [], ueberholt: [] };
  const rang = (a: Aussage) => Math.min(3, RANG[a.stufe] + (a.vonKi && !a.bestaetigt ? 1 : 0));
  const best = Math.min(...da.map(rang)), oben = da.filter((a) => rang(a) === best), ueberholt = da.filter((a) => rang(a) !== best);
  const werte = [...new Set(oben.map((a) => String(a.wert)))];
  // eine Möglichkeit, die nur unter einer Bedingung gilt, gilt nie von selbst – auch wenn sie die einzige ist
  if (werte.length === 1 && !oben.some((a) => a.wenn?.length)) return { gilt: oben.at(-1)!, offen: null, moeglich: [], widerspruch: [], ueberholt };
  if (best <= 1) return { gilt: oben.at(-1)!, offen: null, moeglich: [], widerspruch: oben, ueberholt };   // belegte Quellen widersprechen sich: die jüngste gilt, der Widerspruch steht da
  const mitGewicht = oben.some((a) => a.gewicht != null);
  return { gilt: null, offen: mitGewicht ? 'unbekannt' : 'unentschieden', moeglich: oben, widerspruch: [], ueberholt };
}

/** Alle offenen Eigenschaften eines Zustands – die Kandidaten für Rückfragen. */
export function offene(alle: Aussage[], zustand: Zustand): { element: string; eigenschaft: string; offen: Offen; moeglich: Aussage[] }[] {
  const gesehen = new Set<string>(), aus: { element: string; eigenschaft: string; offen: Offen; moeglich: Aussage[] }[] = [];
  for (const a of alle) {
    const k = schluessel(a.element, a.eigenschaft, zustand);
    if (gesehen.has(k)) continue; gesehen.add(k);
    const g = geltung(alle, a.element, a.eigenschaft, zustand);
    if (g.offen) aus.push({ element: a.element, eigenschaft: a.eigenschaft, offen: g.offen, moeglich: g.moeglich });
  }
  return aus;
}

/** Prüffall: Eine Annahme mit Häufigkeiten wurde durch einen Beleg (A oder B) abgelöst – welches Gewicht hatte der wahre Wert?
 *  Über viele Fälle zeigt sich, ob die Häufigkeiten stimmen (wer oft „10 %“ sagt und in der Hälfte der Fälle trifft, liegt falsch). */
export function prueffaelle(alle: Aussage[], zustand: Zustand = 'bestand'): { element: string; eigenschaft: string; wahr: Wert; gewicht: number; quelle: string }[] {
  const aus: { element: string; eigenschaft: string; wahr: Wert; gewicht: number; quelle: string }[] = [], gesehen = new Set<string>();
  for (const a of alle) {
    const k = schluessel(a.element, a.eigenschaft, zustand);
    if (gesehen.has(k) || a.zustand !== zustand) continue; gesehen.add(k);
    const g = geltung(alle, a.element, a.eigenschaft, zustand);
    if (!g.gilt || RANG[g.gilt.stufe] > 1) continue;
    const annahmen = g.ueberholt.filter((u) => u.gewicht != null);
    if (!annahmen.length) continue;
    const treffer = annahmen.find((u) => String(u.wert) === String(g.gilt!.wert));
    aus.push({ element: a.element, eigenschaft: a.eigenschaft, wahr: g.gilt.wert, gewicht: treffer?.gewicht ?? 0, quelle: annahmen[0]!.quelle });
  }
  return aus;
}

/** Aus den gespeicherten Zeilen (Objekt „wissen_aussage“) die Aussagen für die Rechnung: eine Zahl oder ein Wort je Zeile. */
export function aussagenAusZeilen(zeilen: { id: string; werte: Record<string, unknown> }[]): Aussage[] {
  return zeilen.flatMap(({ id, werte: w }): Aussage[] => {
    const wert = typeof w.zahl === 'number' ? w.zahl : typeof w.wort === 'string' && w.wort !== '' ? w.wort : null;
    if (wert == null || !w.element || !w.eigenschaft || !['A', 'B', 'C', 'D'].includes(String(w.stufe))) return [];
    return [{ id, element: String(w.element), eigenschaft: String(w.eigenschaft), wert, stufe: w.stufe as Stufe, quelle: String(w.quelle ?? ''), zustand: String(w.zustand) in ZUSTAENDE ? (w.zustand as Zustand) : 'bestand',
      ...(typeof w.seit === 'number' ? { seit: w.seit } : {}), ...(typeof w.gewicht === 'number' ? { gewicht: w.gewicht } : {}), ...(w.von_ki === true ? { vonKi: true } : {}), ...(w.bestaetigt === true ? { bestaetigt: true } : {}) }];
  });
}
