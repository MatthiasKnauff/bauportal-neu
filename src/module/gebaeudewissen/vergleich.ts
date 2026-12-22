// Zustandsvergleich: Was an einem Bauteil zu tun ist, ergibt sich aus dem Unterschied zwischen seinem Aufbau im Bestand und seinem
// Aufbau im Ziel – nicht aus einer Liste fertiger Maßnahmen. Ein Aufbau ist eine Liste von Schichten (Lagen), von außen nach innen
// (Decken und Dächer von oben nach unten). Der Bestand kommt aus dem, was über das Gebäude bekannt oder angenommen ist; das Ziel
// behält, was bleiben soll, und nimmt Neues aus den Bauteilvorlagen des Katalogs (Schichten mit ihren Positionen).
// Fünf Arten der Veränderung je Schicht: bleibt, neu, ersetzt, entfällt, erneuert (liegt vor einer geänderten Schicht und muss
// deshalb weg und wieder neu). Ein Bauteil ohne Bestand ist neu (Neubau, Ausbau), eines ohne Ziel entfällt (Abbruch).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import { optionText, type Option, type Teil, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { zeichenSchicht } from '../gebaeudemodell/schichtangaben';

/** Eine Schicht eines Bauteils in einem Zustand. */
export interface Lage {
  /** Stelle im Bauteil: Dieselbe id in Bestand und Ziel ist dieselbe Schicht – gleicher Text heißt „bleibt“, anderer „ersetzt“. */
  id: string;
  name: string;
  /** Material bzw. Variante als Text. */
  text: string;
  /** Positionen, um die Schicht herzustellen (Code und Menge je Einheit des Bauteils) – im Bestand leer. */
  teile: Teil[];
  /** Echte Schicht des Querschnitts? Nur sie zählen beim Freilegen. Ohne Angabe nach dem Namen (Zulagen, Anschlüsse … sind keine). */
  schicht?: boolean;
  /** Hohlraum (Luftschicht): Wird er gefüllt oder entfällt er, ist nichts zurückzubauen. */
  hohl?: boolean;
  /** Lässt sich einbringen, ohne die Schichten davor zu öffnen (Einblasen, Injektion) – löst kein Freilegen aus. */
  frei?: boolean;
}

export type Aenderung = 'bleibt' | 'neu' | 'ersetzt' | 'entfaellt' | 'erneuert';

/** Von welcher Seite gearbeitet wird; ohne Angabe je geänderter Schicht die Seite mit weniger Schichten davor. `ohne`: Schichten, die der Bearbeiter vom Erneuern ausnimmt. */
export interface Freilegen { seite?: 'aussen' | 'innen'; ohne?: string[] }

export interface Schichtvergleich {
  id: string;
  schicht: string;
  aenderung: Aenderung;
  /** Material bzw. Variante im Bestand und im Ziel – leer, wenn es die Schicht dort nicht gibt. */
  bestand: string;
  ziel: string;
  /** Positionen, die neu zu leisten sind (Code und Menge je Einheit des Bauteils). */
  leisten: Teil[];
  /** Was zurückzubauen ist: Schicht und Material des Bestands. Die Positionen dazu kommen aus der Rückbau-Zuordnung. */
  rueckbau: { schicht: string; variante: string } | null;
  /** Bei „erneuert“: die geänderte Schicht, deretwegen diese mit erneuert wird. */
  wegen?: string;
}

export interface Bauteilvergleich {
  /** Das ganze Bauteil: bleibt (nichts ändert sich), geändert (einzelne Schichten), ersetzt (nichts bleibt), neu, entfällt. */
  bauteil: 'bleibt' | 'geaendert' | 'ersetzt' | 'neu' | 'entfaellt';
  schichten: Schichtvergleich[];
  /** Immer enthaltene Positionen der Ziel-Vorlage – nur, wenn das Bauteil neu entsteht oder ganz ersetzt wird. */
  fest: Teil[];
}

const echt = (l: Lage) => l.schicht ?? zeichenSchicht(l.name);
const gleich = (a: Lage, b: Lage) => a.text === b.text && JSON.stringify(a.teile) === JSON.stringify(b.teile);
const weg = (l: Lage) => (l.hohl ? null : { schicht: l.name, variante: l.text });

/** Unterschied zwischen zwei Schichtlisten desselben Bauteils. Eine leere Liste heißt: In diesem Zustand gibt es das Bauteil nicht. */
export function vergleicheLagen(bestand: Lage[], ziel: Lage[], freilegen: Freilegen = {}): Bauteilvergleich {
  const imBestand = new Map(bestand.map((l) => [l.id, l])), imZiel = new Map(ziel.map((l) => [l.id, l]));
  // Eine Reihenfolge für beide Zustände: Die gemeinsamen Schichten sind die Anker; dazwischen erst das Neue, dann das Wegfallende.
  type Zeile = { b?: Lage; z?: Lage };
  const zeilen: Zeile[] = [], nurBestand = bestand.filter((l) => !imZiel.has(l.id));
  let offen = 0;   // wie weit der Bestand schon eingereiht ist
  const bisAnker = (id: string | null) => {
    const ende = id === null ? bestand.length : bestand.findIndex((l) => l.id === id);
    for (const l of nurBestand) { const i = bestand.indexOf(l); if (i >= offen && i < ende) zeilen.push({ b: l }); }
    offen = Math.max(offen, ende);
  };
  const neue: Zeile[] = [];
  for (const z of ziel) {
    const b = imBestand.get(z.id);
    if (!b) { neue.push({ z }); continue; }
    zeilen.push(...neue.splice(0)); bisAnker(z.id); zeilen.push({ b, z });
  }
  zeilen.push(...neue); bisAnker(null);

  const schichten = zeilen.map(({ b, z }): Schichtvergleich => {
    const l = (z ?? b)!, kopf = { id: l.id, schicht: l.name };
    if (b && z) return gleich(b, z) ? { ...kopf, aenderung: 'bleibt', bestand: b.text, ziel: z.text, leisten: [], rueckbau: null }
      : { ...kopf, aenderung: 'ersetzt', bestand: b.text, ziel: z.text, leisten: z.teile, rueckbau: weg(b) };
    return z ? { ...kopf, aenderung: 'neu', bestand: '', ziel: z.text, leisten: z.teile, rueckbau: null }
      : { ...kopf, aenderung: 'entfaellt', bestand: b!.text, ziel: '', leisten: [], rueckbau: weg(b!) };
  });
  // Freilegen: Was vor einer geänderten Schicht liegt und bleiben sollte, muss weg und wieder neu – außer das Neue lässt sich ohne
  // Öffnen einbringen (`frei`) oder der Bearbeiter nimmt die Schicht heraus (`ohne`).
  const da = (i: number) => schichten[i]!.aenderung === 'bleibt' && echt(zeilen[i]!.z!);
  const davor = (i: number, seite: 'aussen' | 'innen') => schichten.map((_, j) => j).filter((j) => (seite === 'aussen' ? j < i : j > i) && da(j));
  schichten.forEach((s, i) => {
    const l = (zeilen[i]!.z ?? zeilen[i]!.b)!;
    if (s.aenderung === 'bleibt' || s.aenderung === 'erneuert' || !echt(l) || l.frei) return;
    const seite = freilegen.seite ?? (davor(i, 'aussen').length <= davor(i, 'innen').length ? 'aussen' : 'innen');
    for (const j of davor(i, seite)) {
      const z = zeilen[j]!.z!;
      if (freilegen.ohne?.includes(z.name)) continue;
      schichten[j] = { ...schichten[j]!, aenderung: 'erneuert', leisten: z.teile, rueckbau: weg(z), wegen: s.schicht };
    }
  });
  const bleibt = schichten.filter((s) => s.aenderung === 'bleibt').length;
  const bauteil = !bestand.length && !ziel.length ? 'bleibt' : !bestand.length ? 'neu' : !ziel.length ? 'entfaellt' : bleibt === schichten.length ? 'bleibt' : bleibt === 0 ? 'ersetzt' : 'geaendert';
  return { bauteil, schichten, fest: [] };
}

/** Ein Aufbau aus einer Bauteilvorlage des Katalogs: je Schicht die gewählte Variante. */
export interface Aufbauzustand { vorlage: string; daten: VorlageDaten; wahl: number[] }

/** Die Schichten eines Aufbaus aus der Vorlage als Lagen. Eine Schicht ist da, wenn ihre Variante etwas leistet – „ohne“ und „bleibt“ haben keine Positionen. */
export function lagenAus(z: Aufbauzustand): Lage[] {
  return z.daten.schichten.flatMap((s, i) => {
    const o: Option | undefined = s.optionen[z.wahl[i] ?? 0];
    return o && o.teile.length ? [{ id: `${z.vorlage}:${i}`, name: s.name, text: optionText(o), teile: o.teile }] : [];
  });
}

/** Unterschied zwischen zwei Aufbauten aus Bauteilvorlagen. `null` heißt: In diesem Zustand gibt es das Bauteil nicht.
 *  Bei verschiedenen Vorlagen wird das Bauteil als Ganzes ersetzt – alles Alte weg, alles Neue her. */
export function vergleiche(bestand: Aufbauzustand | null, ziel: Aufbauzustand | null, freilegen: Freilegen = {}): Bauteilvergleich {
  const v = vergleicheLagen(bestand ? lagenAus(bestand) : [], ziel ? lagenAus(ziel) : [], freilegen);
  // die immer enthaltenen Positionen der Vorlage gehören zum neuen oder ganz ersetzten Bauteil
  return { ...v, fest: ziel && (v.bauteil === 'neu' || v.bauteil === 'ersetzt') ? ziel.daten.fest : [] };
}

/** Alle neu zu leistenden Positionen eines Vergleichs, gleiche Codes zusammengefasst. */
export function leistungen(v: Bauteilvergleich): Teil[] {
  const summe = new Map<string, number>();
  for (const [code, faktor] of [...v.fest, ...v.schichten.flatMap((s) => s.leisten)]) summe.set(code, (summe.get(code) ?? 0) + faktor);
  return [...summe];
}

/** Alles, was zurückzubauen ist – Grundlage für die Rückbau-Positionen. */
export const rueckbauten = (v: Bauteilvergleich) => v.schichten.flatMap((s) => (s.rueckbau ? [s.rueckbau] : []));
