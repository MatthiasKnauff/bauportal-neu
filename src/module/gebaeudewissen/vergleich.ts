// Zustandsvergleich: Was an einem Bauteil zu tun ist, ergibt sich aus dem Unterschied zwischen seinem Aufbau im Bestand und seinem
// Aufbau im Ziel – nicht aus einer Liste fertiger Maßnahmen. Beide Aufbauten kommen aus den Bauteilvorlagen des Katalogs
// (Schichten, je Schicht eine gewählte Variante mit ihren Positionen). Vier Arten der Veränderung: bleibt, neu, ersetzt, entfällt;
// ein Bauteil ohne Bestand ist neu (Neubau, Ausbau), eines ohne Ziel entfällt (Abbruch).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import { optionText, type Option, type Teil, type VorlageDaten } from '../gebaeudemodell/baukasten';

/** Ein Aufbau in einem Zustand: Vorlage aus dem Katalog und je Schicht die gewählte Variante. */
export interface Aufbauzustand { vorlage: string; daten: VorlageDaten; wahl: number[] }

export type Aenderung = 'bleibt' | 'neu' | 'ersetzt' | 'entfaellt';

export interface Schichtvergleich {
  schicht: string;
  aenderung: Aenderung;
  /** Variante im Bestand bzw. im Ziel als Text – leer, wenn die Schicht dort fehlt. */
  bestand: string;
  ziel: string;
  /** Positionen, die neu zu leisten sind (Code und Menge je Einheit des Bauteils). */
  leisten: Teil[];
  /** Was zurückzubauen ist: Schicht und Variante des Bestands. Die Positionen dazu kommen aus der Rückbau-Zuordnung. */
  rueckbau: { schicht: string; variante: string } | null;
}

export interface Bauteilvergleich {
  /** Das ganze Bauteil: bleibt (nichts ändert sich), geändert (einzelne Schichten), ersetzt (andere Vorlage), neu, entfällt. */
  bauteil: 'bleibt' | 'geaendert' | 'ersetzt' | 'neu' | 'entfaellt';
  schichten: Schichtvergleich[];
  /** Immer enthaltene Positionen der Ziel-Vorlage – nur, wenn das Bauteil neu entsteht oder ganz ersetzt wird. */
  fest: Teil[];
}

const gewaehlt = (z: Aufbauzustand, i: number): Option | undefined => z.daten.schichten[i]?.optionen[z.wahl[i] ?? 0];
/** Eine Schicht ist da, wenn ihre Variante etwas leistet – „ohne“ und „bleibt“ haben keine Positionen. */
const vorhanden = (o: Option | undefined): o is Option => !!o && o.teile.length > 0;
const gleich = (a: Option, b: Option) => a.k === b.k && a.t === b.t && JSON.stringify(a.teile) === JSON.stringify(b.teile);

const nurBestand = (z: Aufbauzustand): Schichtvergleich[] => z.daten.schichten.flatMap((s, i) => {
  const o = gewaehlt(z, i);
  return vorhanden(o) ? [{ schicht: s.name, aenderung: 'entfaellt' as const, bestand: optionText(o), ziel: '', leisten: [], rueckbau: { schicht: s.name, variante: optionText(o) } }] : [];
});
const nurZiel = (z: Aufbauzustand): Schichtvergleich[] => z.daten.schichten.flatMap((s, i) => {
  const o = gewaehlt(z, i);
  return vorhanden(o) ? [{ schicht: s.name, aenderung: 'neu' as const, bestand: '', ziel: optionText(o), leisten: o.teile, rueckbau: null }] : [];
});

/** Unterschied zwischen Bestand und Ziel eines Bauteils. `null` heißt: In diesem Zustand gibt es das Bauteil nicht. */
export function vergleiche(bestand: Aufbauzustand | null, ziel: Aufbauzustand | null): Bauteilvergleich {
  if (!bestand && !ziel) return { bauteil: 'bleibt', schichten: [], fest: [] };
  if (!bestand) return { bauteil: 'neu', schichten: nurZiel(ziel!), fest: ziel!.daten.fest };
  if (!ziel) return { bauteil: 'entfaellt', schichten: nurBestand(bestand), fest: [] };
  // Andere Vorlage: Das Bauteil wird als Ganzes ersetzt – alles Alte weg, alles Neue her.
  if (bestand.vorlage !== ziel.vorlage) return { bauteil: 'ersetzt', schichten: [...nurBestand(bestand), ...nurZiel(ziel)], fest: ziel.daten.fest };
  const schichten = ziel.daten.schichten.map((s, i): Schichtvergleich => {
    const alt = gewaehlt(bestand, i), neu = gewaehlt(ziel, i);
    const a = vorhanden(alt), n = vorhanden(neu);
    const weg = a ? { schicht: s.name, variante: optionText(alt) } : null;
    if (a && n && gleich(alt, neu)) return { schicht: s.name, aenderung: 'bleibt', bestand: optionText(alt), ziel: optionText(neu), leisten: [], rueckbau: null };
    if (a && n) return { schicht: s.name, aenderung: 'ersetzt', bestand: optionText(alt), ziel: optionText(neu), leisten: neu.teile, rueckbau: weg };
    if (n) return { schicht: s.name, aenderung: 'neu', bestand: '', ziel: optionText(neu), leisten: neu.teile, rueckbau: null };
    if (a) return { schicht: s.name, aenderung: 'entfaellt', bestand: optionText(alt), ziel: '', leisten: [], rueckbau: weg };
    return { schicht: s.name, aenderung: 'bleibt', bestand: '', ziel: '', leisten: [], rueckbau: null };
  });
  const geaendert = schichten.some((s) => s.aenderung !== 'bleibt');
  return { bauteil: geaendert ? 'geaendert' : 'bleibt', schichten, fest: [] };
}

/** Alle neu zu leistenden Positionen eines Vergleichs, gleiche Codes zusammengefasst. */
export function leistungen(v: Bauteilvergleich): Teil[] {
  const summe = new Map<string, number>();
  for (const [code, faktor] of [...v.fest, ...v.schichten.flatMap((s) => s.leisten)]) summe.set(code, (summe.get(code) ?? 0) + faktor);
  return [...summe];
}

/** Alles, was zurückzubauen ist – Grundlage für die Rückbau-Positionen. */
export const rueckbauten = (v: Bauteilvergleich) => v.schichten.flatMap((s) => (s.rueckbau ? [s.rueckbau] : []));
