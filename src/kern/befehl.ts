// Befehle: Jede Änderung an den Daten ist ein Befehl.
// Der Server schreibt jeden Befehl ins Protokoll; die Oberfläche wendet dieselben
// Befehle auf ihren lokalen Datenbestand an. Rückgängig ist ein Gegenbefehl.

import type { Feld, Werte } from './modell';

export type BefehlArt = 'anlegen' | 'aendern' | 'loeschen' | 'wiederherstellen';
export const BEFEHL_ARTEN: BefehlArt[] = ['anlegen', 'aendern', 'loeschen', 'wiederherstellen'];

export interface Befehl {
  id: string;        // vom Absender vergeben – doppelt gesendete Befehle wirken nur einmal
  objekt: string;    // Modellname, z. B. "kontakt"
  art: BefehlArt;
  objektId: string;
  werte?: Werte;     // bei anlegen: alle Felder, bei aendern: nur die geänderten
  gesehen?: number;  // Protokollstand, den der Absender kannte – daran erkennt der Server gleichzeitige Änderungen (ohne: der jetzige Stand, für Befehle des Servers)
  herkunft?: string; // woher die Werte stammen, wenn nicht von Hand eingegeben: z. B. „ifc“, „geschaetzt“, „assistent“
  /** Für welche Felder die Herkunft gilt, wenn der Absender sie ausdrücklich nennt. Ohne: beim Anlegen nur die nicht-leeren (ein Formular liefert
   *  alle Felder). Wer auch die leeren führt – der Server bei Zeilen, die er aus anderen ableitet –, nennt sie hier: „steht ausdrücklich leer da“. */
  herkunftFelder?: string[];
  /** Beleg der Werte (Kennung eines Belegs – Stufe, Methode, Quelle; Gebäudemodell, 22.12.2026): Er gilt für dieselben Felder wie die Herkunft.
   *  Der Kern trägt nur die Kennung je Feld mit; was ein Beleg bedeutet, sagt das Modul. Ein Befehl ohne Beleg nimmt ihn seinen Feldern wieder. */
  beleg?: string;
  /** Gehört zu einem Vorgang (23.12.2026): Befehle mit derselben Kennung, die das Gerät hintereinander sendet, gelten zusammen – alle oder keiner,
   *  geprüft wird am Ende (z. B. ein Raum und seine Verbindung zum Geschoss). Ohne: der Befehl ist sein eigener Vorgang. */
  vorgang?: string;
}

/** Herkunft der Werte, die nicht von Hand eingegeben wurden. Von Hand = keine Angabe. */
export const HERKUNFT: Record<string, string> = { zensus: 'aus dem Zensus 2022', geometrie: 'aus den Umrissen', gebaeudewissen: 'vom Assistenten', gebaeudemodell: 'aus dem Gebäudemodell', liste: 'aus der Fenster- & Türliste', daten: 'aus den Daten', ifc: 'aus IFC', geschaetzt: 'geschätzt', ki: 'von der KI', katalog: 'aus dem Katalog', wetterdienst: 'vom Wetterdienst', kataster: 'aus dem Kataster', assistent: 'vom Assistenten', plan: 'aus dem Plan', uebernahme: 'übernommen', aufraeumen: 'beim Aufräumen', pruef_ki: 'von der Prüf-KI', gaeb: 'aus GAEB', dokument: 'aus dem Dokument', netz: 'aus dem Netz (OpenStreetMap)', raumbuch: 'aus dem Raumbuch', kosten: 'aus der Kostenermittlung', unbrauchbar: 'wegen einer unbrauchbaren Position (Preisspiegel)' };
/** Herkunft von Zeilen, die der Server selbst aus anderen führt (z. B. Bauteile aus dem Raumbuch): eine Kopie der Version kopiert sie nicht – sie entstehen dort neu.
 *  Nicht dabei: was aus dem Gebäudewissen geführt wird – dort bleibt von Hand Geändertes stehen, die Zeilen wandern deshalb mit in die Kopie
 *  (wiedergefunden über ihr Element und ihre Kennung) und werden dort nur nachgeführt. */
export const ABGELEITET = new Set(['raumbuch', 'geometrie']);
/**
 * Für welche Felder eines Befehls die Herkunft gilt: für die Felder, die der Absender wirklich geliefert hat –
 * nicht für Vorgaben, die das Modell beim Anlegen ergänzt. Im Protokoll stehen sie ausdrücklich (herkunftFelder).
 */
export const herkunftsfelder = (b: Pick<Befehl, 'art' | 'werte' | 'herkunftFelder'>): string[] =>
  b.herkunftFelder ?? Object.entries(b.werte ?? {}).filter(([, w]) => b.art !== 'anlegen' || (w !== '' && w !== null && w !== false)).map(([k]) => k);

export interface Ueberschrieben { wert: Werte[string]; von: string; vonId: string }

/** Ein Befehl, wie er im Protokoll steht. */
export interface Protokolliert extends Befehl {
  seq: number;
  zeit: string;
  benutzerId: string;
  benutzerName: string;
  ueberschrieben?: Record<string, Ueberschrieben>;   // Felder, die jemand anderes gleichzeitig geändert hatte
  herkunftFelder?: string[];                         // Felder, für die „herkunft“ gilt
}

export interface Zeile { id: string; geloescht: boolean; werte: Werte; herkunft?: Record<string, string> /* je Feld, nur wenn nicht von Hand */; beleg?: Record<string, string> /* je Feld: Kennung des Belegs */;
  /** Nummer des Protokolls, mit der ein Wert der Zeile zuletzt geändert wurde (Löschen und Zurückholen zählen nicht) – daran ist abzulesen, welche von zwei Zeilen die jüngere ist. Fehlt bei Zeilen, die ein Gerät vor dem 25.12.2026 geladen hat. */ seq?: number }
/** Wann eine gespeicherte Zeile zuletzt geändert wurde: Das Gerät führt es an der Zeile (`seq`), am Server steht es je Feld in ihrem Stand (`_stand`). */
export const zuletztGeaendert = (stand: unknown): number => (stand && typeof stand === 'object' ? Math.max(0, ...Object.values(stand as Record<string, { seq?: number }>).map((x) => Number(x?.seq) || 0)) : 0);
/** Eine Änderung, die der Server noch nicht bestätigt hat, ist jünger als alles Bestätigte. */
export const NOCH_NICHT_BESTAETIGT = Number.MAX_SAFE_INTEGER;

export type Vorlage = Pick<Befehl, 'objekt' | 'art' | 'objektId' | 'werte' | 'herkunft' | 'herkunftFelder' | 'beleg' | 'vorgang'>;

/** Mehrere Befehle als ein Vorgang: Der Server führt sie zusammen aus, alle oder keiner – und was daraus an anderer Stelle folgt (Nachlauf), rechnet erst mit dem fertigen Stand. */
export const einVorgang = (vs: Vorlage[], neueKennung: () => string): Vorlage[] => { if (vs.length < 2) return vs; const vorgang = neueKennung(); return vs.map((v) => ({ ...v, vorgang })); };

/** Wendet einen Befehl auf eine Zeile an (ohne Prüfung – geprüft wird auf dem Server). */
export function anwenden(z: Zeile | undefined, b: Pick<Befehl, 'art' | 'objektId' | 'werte' | 'herkunft' | 'beleg'> & { herkunftFelder?: string[]; seq?: number }): Zeile | undefined {
  const seq = b.seq ?? NOCH_NICHT_BESTAETIGT;
  // Herkunft und Beleg: Ein Befehl kennzeichnet seine Felder mit dem, was er mitbringt; jeder andere Wert, den er ändert, ist von Hand und verliert, was vorher an ihm stand (wie am Server).
  const marken = (name: 'herkunft' | 'beleg', alt?: Record<string, string>) => {
    const h = { ...(alt ?? {}) }, wert = b[name];
    for (const k of Object.keys(b.werte ?? {})) delete h[k];
    if (wert) for (const k of herkunftsfelder(b)) h[k] = wert;
    return Object.keys(h).length ? { [name]: h } : {};
  };
  switch (b.art) {
    case 'anlegen':
      return { id: b.objektId, geloescht: false, werte: { ...(b.werte ?? {}) }, ...marken('herkunft'), ...marken('beleg'), seq };
    case 'aendern': {
      if (!z) return z;
      const { herkunft: altHerkunft, beleg: altBeleg, ...rest } = z;
      return { ...rest, werte: { ...z.werte, ...(b.werte ?? {}) }, ...marken('herkunft', altHerkunft), ...marken('beleg', altBeleg), seq };
    }
    case 'loeschen':
      return z && { ...z, geloescht: true };
    case 'wiederherstellen':
      return z && { ...z, geloescht: false };
  }
}

/** Die Befehle, die einen anderen wieder aufheben. vorher = Zeile vor dem Befehl. Ein geänderter Wert kommt mit dem zurück, was vorher an ihm
 *  stand: seiner Herkunft und seinem Beleg – je Gruppe gleicher Kennzeichnung ein Befehl (vorher kam er als „von Hand“ zurück: Was geschätzt
 *  oder belegt war, galt nach dem Rückgängig als eingegeben). */
export const gegenVorgang = (v: string): string => (v.startsWith('r:') ? v.slice(2) : 'r:' + v);
export function gegenbefehle(vorher: Zeile | undefined, b: Vorlage, felder: Pick<Feld, 'name' | 'stempelVon'>[] = []): Vorlage[] {
  // Was zusammen galt, wird auch zusammen zurückgenommen – als eigener Vorgang, nicht als der des Schritts selbst
  const kopf = { objekt: b.objekt, objektId: b.objektId, ...(b.vorgang ? { vorgang: gegenVorgang(b.vorgang) } : {}) };
  switch (b.art) {
    case 'anlegen':
      return [{ ...kopf, art: 'loeschen' }];
    case 'loeschen':
      return [{ ...kopf, art: 'wiederherstellen' }];
    case 'wiederherstellen':
      return [{ ...kopf, art: 'loeschen' }];
    case 'aendern': {
      const gruppen = new Map<string, Vorlage>();
      // was der Server zu einem Haken mitgeführt hat (erledigt am …), gehört dazu
      const mit = felder.filter((f) => f.stempelVon && f.stempelVon in (b.werte ?? {}) && !(f.name in b.werte!) && vorher?.werte[f.name]).map((f) => f.name);
      for (const k of [...Object.keys(b.werte ?? {}), ...mit]) {
        const herkunft = vorher?.herkunft?.[k], beleg = vorher?.beleg?.[k], schluessel = `${herkunft ?? ''}|${beleg ?? ''}`;
        const g = gruppen.get(schluessel) ?? { ...kopf, art: 'aendern' as const, werte: {}, ...(herkunft ? { herkunft } : {}), ...(beleg ? { beleg } : {}) };
        g.werte![k] = vorher?.werte[k] ?? null;
        gruppen.set(schluessel, g);
      }
      return gruppen.size ? [...gruppen.values()] : [{ ...kopf, art: 'aendern', werte: {} }];
    }
  }
}
