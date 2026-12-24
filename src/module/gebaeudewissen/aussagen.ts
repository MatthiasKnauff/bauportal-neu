// Gebäudewissen, Ebene 2 – Angaben mit Beleg (Neuaufbau des Gebäudemodells, GO 22.12.2026). Ein Gebäude ist zuerst eine Sammlung
// von Angaben: „Außenwand, Dicke, 30 cm, aus der Baualtersklasse angenommen“. Mehrere Angaben zur selben Eigenschaft stehen
// nebeneinander; eine gilt. Nichts wird gelöscht – eine überholte Annahme bleibt als Prüffall stehen (lag der spätere Messwert
// in der angenommenen Spanne?). Reine Rechnung ohne Datenbank und ohne KI: läuft im Browser, auf dem Server und in den Tests.
// (Im Programm heißt die Angabe für die Rechnung „Aussage“; gespeichert wird sie als Objekt „angabe“ mit ihrem Beleg.)
import type { Werte } from '../../kern/modell';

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
  beleg?: string;             // Kennung des Belegs, bei gespeicherten Aussagen
  /** Die älteren Stände derselben Quelle (Kennungen ihrer Belege): Was sie zur selben Eigenschaft gesagt haben, ist durch diese Aussage überholt. */
  loestAb?: string[];
  zustand: Zustand;
  seit?: number;              // Jahr, seit dem der Wert gilt (Baujahr, Jahr der Modernisierung, Fertigstellung) – die zeitliche Gültigkeit
  gewicht?: number;           // Häufigkeit dieser Möglichkeit (nur bei „unbekannt“, Stufen C und D); Summe je Eigenschaft = 1
  /** Die Möglichkeit gilt nur, wenn andere Eigenschaften desselben Elements bestimmte Werte haben (die Dämmstärke nur bei gedämmter Wand, der
   *  Stein je nach Bauart): Annahmen, die sich gegenseitig beeinflussen. Die Gewichte summieren dann je Bedingung auf 1. */
  wenn?: { eigenschaft: string; wert: Wert }[];
  sonst?: Wert;               // der Wert der Eigenschaft, wenn keine der Bedingungen zutrifft (0 cm Dämmung bei ungedämmter Wand)
  vonKi?: boolean;            // aus der KI-Schicht: ein Vorschlag – gilt erst, wenn ein Mensch ihn bestätigt hat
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
  vorschlag: Aussage[];       // unbestätigte Vorschläge der KI: stehen zur Bestätigung da und gelten nicht
}

const schluessel = (element: string, eigenschaft: string, zustand: Zustand) => `${element}|${eigenschaft}|${zustand}`;

/** Welche Aussage gilt: A vor B vor C vor D. Ein Vorschlag der KI gilt nie, solange ihn kein Mensch bestätigt hat (Entscheidung 27 vom
 *  22.12.2026; vorher zählte er eine Stufe schwächer und konnte damit von selbst gelten) – er steht unter `vorschlag` zur Bestätigung da.
 *  Auf Stufe C/D dürfen mehrere Möglichkeiten nebeneinander stehen – dann gilt keine, die Eigenschaft ist offen.
 *  Ein Zustand erbt vom vorhergehenden, solange für ihn nichts gesagt ist (ERBT_VON): Eine Wand, die nicht angefasst wird, bleibt. */
export function geltung(alle: Aussage[], element: string, eigenschaft: string, zustand: Zustand): Geltung {
  const hier = alle.filter((a) => a.element === element && a.eigenschaft === eigenschaft);
  const vorschlag = hier.filter((a) => a.vonKi && !a.bestaetigt && a.zustand === zustand), gueltig = hier.filter((a) => !(a.vonKi && !a.bestaetigt));
  let da: Aussage[] = [];
  for (let z: Zustand | null = zustand; z && !da.length; z = ERBT_VON[z]) { const von = z; da = gueltig.filter((a) => a.zustand === von); }
  if (!da.length) return { gilt: null, offen: null, moeglich: [], widerspruch: [], ueberholt: [], vorschlag };
  // ein neuerer Stand derselben Quelle (eine Datei, erneut eingelesen) überholt, was der ältere zur selben Eigenschaft gesagt hat – das ist kein
  // Widerspruch; wozu der neuere nichts Neues sagt, das gilt weiter am älteren Beleg (Entscheidung 48 vom 23.12.2026)
  const alt = new Set(da.flatMap((a) => a.loestAb ?? [])), abgeloest = da.filter((a) => a.beleg && alt.has(a.beleg));
  if (abgeloest.length) da = da.filter((a) => !abgeloest.includes(a));
  const rang = (a: Aussage) => RANG[a.stufe];
  const best = Math.min(...da.map(rang)), oben = da.filter((a) => rang(a) === best), ueberholt = [...abgeloest, ...da.filter((a) => rang(a) !== best)];
  const werte = [...new Set(oben.map((a) => String(a.wert)))];
  // eine Möglichkeit, die nur unter einer Bedingung gilt, gilt nie von selbst – auch wenn sie die einzige ist
  if (werte.length === 1 && !oben.some((a) => a.wenn?.length)) return { gilt: oben.at(-1)!, offen: null, moeglich: [], widerspruch: [], ueberholt, vorschlag };
  if (best <= 1) return { gilt: oben.at(-1)!, offen: null, moeglich: [], widerspruch: oben, ueberholt, vorschlag };   // belegte Quellen widersprechen sich: die jüngste gilt, der Widerspruch steht da
  const mitGewicht = oben.some((a) => a.gewicht != null);
  return { gilt: null, offen: mitGewicht ? 'unbekannt' : 'unentschieden', moeglich: oben, widerspruch: [], ueberholt, vorschlag };
}

/** „gibt es“ (Entscheidung 7 von Matthias, 23.12.2026; Konzept: „jedes Bauteil mit einer zeitlichen und sachlichen Gültigkeit versehen“): Ob es
 *  einen Baustein – Raum, Geschoss, Aufbau, Bauteil – in einem Zustand gibt, sagt eine eigene Aussage je Zustand mit Beleg (ja/nein). Wie
 *  jede Aussage erbt sie vom Zustand davor: Was es im Bestand gibt, gibt es geplant weiter – bis für geplant „nein“ gesagt ist (Abbruch). */
export const GIBT_ES = 'gibt_es';
/** Gibt es den Baustein im Zustand? null: Dazu ist nichts gesagt (oder es ist offen). */
export function gibtEs(alle: Aussage[], element: string, zustand: Zustand): { ja: boolean; aussage: Aussage } | null {
  const g = geltung(alle, element, GIBT_ES, zustand).gilt;
  return g ? { ja: g.wert === 'ja', aussage: g } : null;
}
/** Das Feld „Zustand“ eines Bauteils aus „gibt es“ im Bestand heute und geplant: Bestand (bleibt), Abbruch (entfällt), '' (neu) –
 *  undefined, wenn zu keinem der beiden etwas gesagt ist. */
export function zustandAusGibtEs(alle: Aussage[], element: string): { wert: '' | 'bestand' | 'abbruch'; aussage: Aussage } | undefined {
  const b = gibtEs(alle, element, 'bestand'), z = gibtEs(alle, element, 'ziel');
  if (!b && !z) return undefined;
  if (b?.ja) return z && !z.ja ? { wert: 'abbruch', aussage: z.aussage } : { wert: 'bestand', aussage: b.aussage };
  return { wert: '', aussage: (z ?? b)!.aussage };
}
/** Was über „gibt es“ zu sagen ist, damit das Feld „Zustand“ den Wert bekommt: je Zustand ja, nein – oder null (dazu nichts sagen). */
export const gibtEsFuer = (feldwert: string): { bestand: 'ja' | null; ziel: 'ja' | 'nein' | null } =>
  (feldwert === 'bestand' ? { bestand: 'ja', ziel: null } : feldwert === 'abbruch' ? { bestand: 'ja', ziel: 'nein' } : { bestand: null, ziel: 'ja' });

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

/** Was die Rechnung von einem Beleg braucht (Objekt „beleg“). */
export interface BelegDaten { stufe: Stufe; quelle: string; vonKi?: boolean; kennung?: string; loestAb?: string[]; /** zeigt die Quelle das ganze Gebäude oder einen Teil (ohne: nicht gesagt) */ umfang?: 'ganz' | 'teil' }
/** Der Beleg eines errechneten Werts: der schwächste seiner Eingänge (Entscheidung zum Entwurf, 23.12.2026: „errechneter Wert zeigt die
 *  schwächste Stufe seiner Eingänge“) – bei gleicher Stufe der erste. null: Einem Eingang fehlt der Beleg, dann steht am Ergebnis keiner. */
export function schwaechster(eingaenge: (string | null | undefined)[], stufe: (beleg: string) => Stufe | undefined): string | null {
  let aus: string | null = null, rang = -1;
  for (const id of eingaenge) { const s = id ? stufe(id) : undefined; if (!id || !s) return null; if (RANG[s] > rang) { rang = RANG[s]; aus = id; } }
  return aus;
}
/** Was nach der Maßnahme dasteht, jedes Bauteil einmal: ohne Abbruch, und ohne den Bestand, neben dem sein geplanter Nachfolger steht
 *  (`ersetzt`: die Beziehungen „wird ersetzt durch“) – eine gedämmte Wand ist eine Wand, nicht zwei. */
export function nachherDa<Z extends { id: string; werte: Werte }>(bauteile: Z[], ersetzt: { werte: Werte }[]): Z[] {
  const alt = new Set(ersetzt.map((z) => z.werte.von));
  return bauteile.filter((b) => b.werte.zustand !== 'abbruch' && !alt.has(b.id));
}
/** So beginnt die Kennung eines Belegs, den das Programm für eine Bibliothek führt (Häufigkeiten, Katalog, Regel) – dahinter die Prüfsumme
 *  ihres Inhalts. Ändert sich die Bibliothek, entsteht ein neuer Beleg; die Annahmen des alten bleiben daneben stehen (Entscheidung 38). */
export const BIBLIOTHEK = 'bibliothek:';
/** Die Belege eines Projekts für die Rechnung, aus ihren gespeicherten Zeilen – nach Kennung. */
export function belegeAusZeilen(zeilen: Iterable<{ id: string; werte: Record<string, unknown> }>): Map<string, BelegDaten> {
  const je = new Map<string, BelegDaten>();
  const vor = new Map<string, string>();
  for (const { id, werte: w } of zeilen) {
    if (!['A', 'B', 'C', 'D'].includes(String(w.stufe))) continue;
    je.set(id, { stufe: w.stufe as Stufe, quelle: String(w.quelle ?? ''), ...(w.von_ki === true ? { vonKi: true } : {}), ...(typeof w.kennung === 'string' && w.kennung ? { kennung: w.kennung } : {}), ...(w.umfang === 'ganz' || w.umfang === 'teil' ? { umfang: w.umfang } : {}) });
    if (typeof w.loest_ab === 'string' && w.loest_ab) vor.set(id, w.loest_ab);
  }
  // die Kette der älteren Stände je Beleg (Index D löst C ab, C löst B ab …)
  for (const [id, b] of je) {
    const kette: string[] = [];
    for (let v = vor.get(id); v && v !== id && !kette.includes(v); v = vor.get(v)) kette.push(v);
    if (kette.length) b.loestAb = kette;
  }
  return je;
}
/** Woran eine gespeicherte Aussage hängt: an ihrem Träger (Schicht, Aufbau, Bauteil, Raum, Wohnung, Geschoss, Gebäudeteil) – sonst am Gebäude. */
export const traegerVon = (w: Record<string, unknown>): string => String((typeof w.traeger === 'string' && w.traeger) || w.gebaeude || '');
/** Die Bedingung einer Annahme, wie sie gespeichert ist: „wenn“ als Liste [[Eigenschaft, Wert] …] – und zurück. Unlesbares ist keine Bedingung. */
export const wennText = (wenn: { eigenschaft: string; wert: Wert }[] | undefined): string => (wenn?.length ? JSON.stringify(wenn.map((b) => [b.eigenschaft, b.wert])) : '');
/** Der Ersatzwert einer bedingten Annahme, wie er gespeichert ist: als JSON – so bleibt auch „leer“ ('') ein Wert, und kein Ersatzwert ist das leere Feld. */
export const sonstText = (sonst: Wert | undefined): string => (sonst === undefined ? '' : JSON.stringify(sonst));
function sonstAus(text: unknown): Wert | undefined {
  if (typeof text !== 'string' || !text) return undefined;
  try { const x = JSON.parse(text) as unknown; return typeof x === 'string' || typeof x === 'number' ? x : undefined; } catch { return undefined; }
}
function wennAus(text: unknown): { eigenschaft: string; wert: Wert }[] {
  if (typeof text !== 'string' || !text) return [];
  try { const l = JSON.parse(text) as unknown; return Array.isArray(l) ? l.flatMap((b) => (Array.isArray(b) && typeof b[0] === 'string' && ['string', 'number', 'boolean'].includes(typeof b[1]) ? [{ eigenschaft: b[0], wert: b[1] as Wert }] : [])) : []; }
  catch { return []; }
}

/** Aus den gespeicherten Zeilen (Objekt „angabe“) die Aussagen für die Rechnung: eine Zahl oder ein Wort je Zeile, Stufe und Quelle aus
 *  ihrem Beleg. Eine Aussage, deren Beleg es nicht (mehr) gibt, zählt nicht – ohne Beleg hat sie keine Stufe. */
export function aussagenAusZeilen(zeilen: { id: string; werte: Record<string, unknown> }[], belege: Map<string, BelegDaten>): Aussage[] {
  return zeilen.flatMap(({ id, werte: w }): Aussage[] => {
    const wert = typeof w.zahl === 'number' ? w.zahl : typeof w.wort === 'string' && w.wort !== '' ? w.wort : null;
    const beleg = belege.get(String(w.beleg ?? '')), element = traegerVon(w);
    if (wert == null || !element || !w.eigenschaft || !beleg) return [];
    const wenn = wennAus(w.wenn), sonst = sonstAus(w.sonst);
    return [{ id, element, eigenschaft: String(w.eigenschaft), wert, stufe: beleg.stufe, quelle: beleg.quelle, beleg: String(w.beleg), zustand: String(w.zustand) in ZUSTAENDE ? (w.zustand as Zustand) : 'bestand',
      ...(typeof w.seit === 'number' ? { seit: w.seit } : {}), ...(typeof w.gewicht === 'number' ? { gewicht: w.gewicht } : {}), ...(wenn.length ? { wenn } : {}), ...(sonst !== undefined ? { sonst } : {}),
      ...(beleg.vonKi ? { vonKi: true } : {}), ...(beleg.loestAb ? { loestAb: beleg.loestAb } : {}), ...(w.bestaetigt === true ? { bestaetigt: true } : {}) }];
  });
}
