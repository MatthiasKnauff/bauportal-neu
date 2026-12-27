// Eingabe von Hand ins Gebäudemodell (Entscheidung 37: „Jede Aussage über das Gebäude ist eine eigene Zeile – auch Werte von Hand“): Wer in
// einer Liste oder Karte einen Wert eines Bausteins einträgt, sagt etwas über das Gebäude – mit dem Beleg, den er dafür gewählt hat. Aus dem
// Befehl „Feld ändern“ werden hier die Aussagen und Beziehungen; das Feld selbst errechnet danach das Programm (darstellung.ts).
// Entscheidungen von Matthias, 23.12.2026: Wer mit demselben Beleg korrigiert, ändert dieselbe Aussage. Wer einen Wert leert, entfernt nur
// die Aussage des gewählten Belegs – sagt ein anderer Beleg noch etwas, gilt wieder der.
// Reine Rechnung: läuft im Gerät (vor dem Senden) und in den Tests.
import type { Vorlage, Zeile } from '../../kern/befehl';
import type { Feld, ObjektModell, Wert, Werte } from '../../kern/modell';
import { GIBT_ES, gibtEsFuer, type Zustand } from './aussagen';
import { endeVon, gehoertZumFeld, istBeziehungsfeld } from './darstellung';
import { istGefuehrt } from './gefuehrt';

/** Was die Übersetzung vom Bestand wissen muss. */
export interface Bestand {
  zeile(objekt: string, id: string): Zeile | undefined;
  /** die Aussagen, die an diesem Baustein hängen (nicht gelöscht) */
  aussagen(traeger: string): Zeile[];
  /** die Beziehungen, die von diesem Baustein ausgehen (nicht gelöscht) */
  beziehungen(von: string): Zeile[];
  quelle(beleg: string): string;
  neueKennung(): string;
}
/** `fest`: Der Zustand gilt ausdrücklich für diese Eingabe (z. B. Vorschläge des Raumbuchs: geplant; Werte von früher: je Projekt gewählt) –
 *  sonst steht der Baustein in dem Zustand, in dem an ihm schon etwas gesagt ist. */
export interface Wahl { beleg: string; zustand: Zustand; fest?: boolean; /** ein Mensch hat bestätigt, was die KI gelesen hat */ bestaetigt?: boolean }

/** Die Felder eines Befehls, die eine Aussage oder Beziehung werden: alle errechneten – auch die Pflicht-Verbindungen (Raum im Geschoss,
 *  Schicht im Aufbau …, Punkt 42): Baustein und Beziehung gehen als ein Vorgang, geprüft wird an dessen Ende. */
export const aussageFelder = (m: ObjektModell, werte: Werte | undefined): Feld[] => m.felder.filter((f) => f.errechnet && werte && f.name in werte);
/** Bausteine, zu denen „gibt es“ je Zustand gesagt wird (Entscheidung 7 vom 23.12.2026): Wer einen von Hand anlegt, sagt damit, dass es ihn
 *  im gewählten Zustand gibt. */
export const MIT_GIBT_ES = new Set(['geschoss', 'raum', 'aufbau', 'bauteil']);
/** Betrifft der Befehl Felder, die als Aussage gesagt werden? Nur Eingaben von Hand (ohne Herkunft) an Bausteinen, die nicht das Programm führt. */
export function istEingabe(m: ObjektModell | undefined, v: Vorlage, da: Zeile | undefined): m is ObjektModell {
  if (!m || v.herkunft || v.beleg || (v.art !== 'anlegen' && v.art !== 'aendern')) return false;
  if (!aussageFelder(m, v.werte).length && !(v.art === 'anlegen' && MIT_GIBT_ES.has(m.name) && !v.werte?.ursprung)) return false;
  const kennung = String((v.art === 'anlegen' ? v.werte?.kennung : da?.werte.kennung) ?? '');
  return !istGefuehrt(kennung);
}
const leer = (w: Wert | undefined) => w === null || w === undefined || w === '';
/** Werte von früher (Altbestand, Entscheidung 43): die errechneten Felder eines Bausteins, in denen ein Wert von Hand steht, zu dem es noch
 *  keine Aussage gibt (ohne Herkunft: nicht aus Plan, Schätzung, Katalog, und nicht schon aus einer Aussage) – null, wenn es keine gibt.
 *  Zeilen, die das Programm führt, und Arbeitsstände im Wärmeschutz zählen nicht. `auch`: Herkünfte, deren Werte hier ebenso gemeint sind (Übernahme aus dem alten Bauportal). */
export function werteVonFrueher(m: ObjektModell, z: Zeile, auch: string[] = []): Werte | null {
  const fremd = (feld: string) => { const h = z.herkunft?.[feld]; return !!h && !auch.includes(h); };
  const kennung = String(z.werte.kennung ?? '');
  if (z.geloescht || istGefuehrt(kennung) || z.werte.ursprung) return null;
  const aus: Werte = {};
  for (const f of m.felder) { const w = z.werte[f.name];
    // „gibt es“ ist zu einem Baustein von früher noch nicht gesagt: Das Feld „Zustand“ geht mit, auch leer (zählt als neu) – so wird es für den
    // je Projekt gewählten Zustand gesagt (Entscheidung von Matthias, 23.12.2026)
    if (f.errechnet === 'gibt_es') { if (!fremd(f.name)) aus[f.name] = (w ?? '') as Wert; continue; }
    if (f.errechnet && !leer(w) && !(f.art === 'ja_nein' && w === false) && !fremd(f.name)) aus[f.name] = w!; }
  return Object.keys(aus).length ? aus : null;
}
/** Der Wert eines Felds als Wert einer Aussage: eine Zahl – oder ein Wort (ja/nein, der Eintrag einer Auswahl, Text). */
export const alsWert = (f: Feld, w: Wert): { zahl: number } | { wort: string } => (f.art === 'zahl' ? { zahl: Number(w) } : { wort: f.art === 'ja_nein' ? (w === true ? 'ja' : 'nein') : String(w) });

/** Aus einer Eingabe die Befehle, die wirklich gesendet werden: der Baustein ohne die gesagten Felder, dazu je Feld eine Aussage oder Beziehung
 *  (neu, geändert oder entfernt). `hinweise`: was der Mensch wissen muss (ein geleerter Wert gilt weiter aus einem anderen Beleg). */
export function alsAussagen(m: ObjektModell, v: Vorlage, b: Bestand, wahl: Wahl): { befehle: Vorlage[]; hinweise: string[] } {
  const felder = aussageFelder(m, v.werte), namen = new Set(felder.map((f) => f.name));
  const rest: Werte = Object.fromEntries(Object.entries(v.werte ?? {}).filter(([k]) => !namen.has(k)));
  const befehle: Vorlage[] = [], hinweise: string[] = [], ja: Werte = wahl.bestaetigt ? { bestaetigt: true } : {};
  if (v.art === 'anlegen' || Object.keys(rest).length) befehle.push({ ...v, werte: rest });
  const da = v.art === 'aendern' ? b.zeile(m.name, v.objektId) : undefined;
  const zusammenhang: Werte = { projekt: (v.werte?.projekt ?? da?.werte.projekt ?? null) as Wert, version: (v.werte?.version ?? da?.werte.version ?? null) as Wert };
  const aussagen = v.art === 'aendern' ? b.aussagen(v.objektId) : [], beziehungen = v.art === 'aendern' ? b.beziehungen(v.objektId) : [];
  // der Zustand eines Bausteins ist sein eigener: Was an ihm schon gesagt ist, sagt, in welchem er steht – sonst der gewählte
  // – zuerst nach „gibt es“ (der früheste Zustand, in dem es ihn gibt; ein Bauteil, das als Bestand oder Abbruch eingetragen wird: Bestand heute)
  const gibt = aussagen.filter((z) => z.werte.eigenschaft === GIBT_ES), sonst = aussagen.filter((z) => z.werte.eigenschaft !== GIBT_ES);
  const feldGibt = felder.find((f) => f.errechnet === 'gibt_es'), sollFeld = feldGibt ? String(v.werte![feldGibt.name] ?? '') : '';
  const seit = (['ursprung', 'bestand', 'ziel', 'ausfuehrung', 'fertig'] as Zustand[]).find((z) => gibt.some((a) => a.werte.zustand === z && a.werte.wort === 'ja'));
  const zustand = wahl.fest ? wahl.zustand : sollFeld ? 'bestand' : String(seit ?? sonst[0]?.werte.zustand ?? beziehungen[0]?.werte.zustand ?? wahl.zustand);
  const sagAnlegen = (eigenschaft: string, wort: string, z: string) => befehle.push({ objekt: 'angabe', art: 'anlegen', objektId: b.neueKennung(), werte: { ...zusammenhang, traeger: v.objektId, traeger_art: m.name, eigenschaft, wort, zustand: z, beleg: wahl.beleg, ...ja } });
  // „gibt es“: ein neuer Baustein ohne ausdrücklichen Zustand gibt es im Zustand der Eingabe; das Feld „Zustand“ (Bestand, Abbruch, neu) sagt es
  // für Bestand heute und geplant
  if (v.art === 'anlegen' && MIT_GIBT_ES.has(m.name) && !sollFeld) sagAnlegen(GIBT_ES, 'ja', zustand);
  else if (feldGibt) {
    // „neu“ in einer Eingabe, die ausdrücklich für einen Zustand gilt (Werte von früher, Hinzufügen im Raum): Es gibt ihn in diesem Zustand
    const soll = !sollFeld && wahl.fest && wahl.zustand !== 'ziel' ? { bestand: wahl.zustand === 'bestand' || wahl.zustand === 'ursprung' ? 'ja' as const : null, ziel: wahl.zustand === 'bestand' || wahl.zustand === 'ursprung' ? null : 'ja' as const } : gibtEsFuer(sollFeld);
    for (const z of ['bestand', 'ziel'] as const) {
      const eigene = gibt.find((a) => a.werte.beleg === wahl.beleg && a.werte.zustand === z);
      // „Bestand“ heißt: Es bleibt. Hat ein anderer Beleg gesagt, dass es das geplant nicht mehr gibt, ist das ausdrücklich zu sagen – sonst stünde weiter „Abbruch“ da
      const will = soll[z] ?? (z === 'ziel' && sollFeld === 'bestand' && gibt.some((a) => a.werte.beleg !== wahl.beleg && a.werte.zustand === 'ziel' && a.werte.wort === 'nein') ? 'ja' : null);
      if (will === null) { if (eigene) befehle.push({ objekt: 'angabe', art: 'loeschen', objektId: eigene.id }); }
      else if (eigene) { if (eigene.werte.wort !== will) befehle.push({ objekt: 'angabe', art: 'aendern', objektId: eigene.id, werte: { wort: will } }); }
      else sagAnlegen(GIBT_ES, will, z);
    }
    const fremd = !sollFeld && gibt.find((a) => a.werte.beleg !== wahl.beleg && a.werte.zustand === 'bestand' && a.werte.wort === 'ja');
    if (fremd) hinweise.push(`„${feldGibt.titel}“: „${b.quelle(String(fremd.werte.beleg))}“ sagt weiter, dass es das im Bestand gibt – mit dem gewählten Beleg ist nur gesagt, dass es das geplant gibt.`);
  }
  for (const f of felder) {
    if (f.errechnet === 'gibt_es') continue;
    const w = v.werte![f.name]!, alsBeziehung = istBeziehungsfeld(f) ? f : null, ende = endeVon(f);
    const alle = alsBeziehung
      ? beziehungen.filter((z) => gehoertZumFeld(alsBeziehung, z.werte))
      : sonst.filter((z) => z.werte.eigenschaft === f.name);
    const eigene = alle.find((z) => z.werte.beleg === wahl.beleg && z.werte.zustand === zustand), objekt = alsBeziehung ? 'beziehung' : 'angabe';
    if (leer(w) || (f.art === 'ja_nein' && w === false && !eigene && !alle.length)) {
      if (leer(w) && !alle.length && da && !leer(da.werte[f.name])) { befehle.push({ objekt: m.name, art: 'aendern', objektId: v.objektId, werte: { [f.name]: w }, vorgang: v.vorgang ?? b.neueKennung() }); continue; }   // ein Wert von früher, zu dem es noch keine Aussage gibt (mit Vorgang: daran erkennt der Server das Rückgängig)
      if (eigene) befehle.push({ objekt, art: 'loeschen', objektId: eigene.id });
      const bleibt = alle.filter((z) => z !== eigene);
      if (leer(w) && bleibt.length) hinweise.push(eigene ? `„${f.titel}“: Deine Aussage ist entfernt – es gilt wieder, was „${b.quelle(String(bleibt.at(-1)!.werte.beleg))}“ sagt.`
        : `„${f.titel}“ kommt aus „${b.quelle(String(bleibt.at(-1)!.werte.beleg))}“ – mit dem gewählten Beleg ist dazu nichts gesagt, also bleibt der Wert.`);
      continue;
    }
    if (alsBeziehung) {
      if (eigene) { if (eigene.werte[ende.spalte] !== w) befehle.push({ objekt, art: 'aendern', objektId: eigene.id, werte: { [ende.spalte]: w } }); }
      else befehle.push({ objekt, art: 'anlegen', objektId: b.neueKennung(), werte: { ...zusammenhang, von: v.objektId, von_art: m.name, art: alsBeziehung.errechnet.beziehung, ...(alsBeziehung.errechnet.rolle ? { rolle: alsBeziehung.errechnet.rolle } : {}), [ende.spalte]: w, ...ende.mehr, zustand, beleg: wahl.beleg, ...ja } });
      continue;
    }
    const wert = alsWert(f, w);
    if (eigene) { if (eigene.werte.zahl !== ('zahl' in wert ? wert.zahl : null) || (eigene.werte.wort ?? '') !== ('wort' in wert ? wert.wort : '')) befehle.push({ objekt, art: 'aendern', objektId: eigene.id, werte: 'zahl' in wert ? { zahl: wert.zahl, wort: '' } : { wort: wert.wort, zahl: null } }); }
    else befehle.push({ objekt, art: 'anlegen', objektId: b.neueKennung(), werte: { ...zusammenhang, traeger: v.objektId, traeger_art: m.name, eigenschaft: f.name, ...wert, zustand, beleg: wahl.beleg, ...ja } });
  }
  // was aus einer Eingabe wird, gilt zusammen: ein Vorgang (alle oder keiner)
  if (befehle.length > 1) { const vorgang = v.vorgang ?? b.neueKennung(); for (const x of befehle) x.vorgang = vorgang; }
  return { befehle, hinweise };
}
