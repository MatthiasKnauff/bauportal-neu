// Der Bauzeitenplan eines Projekts, wie ihn andere Apps lesen (Startseite, Bautagebuch): aus den Einträgen im Gerät gerechnet.
import type { Vorlage, Zeile } from '../kern/befehl';
import { planAus, type Plan } from '../module/bauzeitenplan/plan';
import type { L, VM } from '../module/bauzeitenplan/bearbeiten';
import type { Art } from '../module/bauzeitenplan/rechnung';
import { gemerkt, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { bundeslandVon, geltendeVersion } from './projekt';
import { datumKurz, heuteIso } from '../kern/datum';
import { einsatzAus } from '../module/bauzeitenplan/gewerke';
import { isoAus } from '../module/bauzeitenplan/kalender';

/** Die Versionen des Bauzeitenplans eines Projekts. */
export const planVersionen = (projekt: string): Zeile[] => lebende('version').filter((v) => v.werte.projekt === projekt && v.werte.bereich === 'bauzeitenplan');
/** Die Version, mit der man gerade arbeitet: die im Bauzeitenplan gewählte, sonst die gültige, sonst die erste. */
export const aktuelleVersion = (projekt: string): Zeile | undefined => geltendeVersion(projekt, 'bauzeitenplan');
/** Der Plan einer Version – je Version gemerkt, bis sich Leistungen, Verknüpfungen oder Kalender ändern (oder das Bundesland der Baustelle). */
export const planDerVersion = (version: string): Plan =>
  gemerkt([...PLANOBJEKTE, 'version', 'projekt'], `plan:${version}`, () => planMit(version, []));
export const PLANOBJEKTE = ['vorgang', 'verknuepfung', 'zeitplan', 'freier_tag'];
/** Derselbe Plan, wie er mit diesen Befehlen wäre – um eine Änderung zu zeigen, bevor sie gilt. */
export function planMit(version: string, befehle: Vorlage[]): Plan {
  const in_ = (o: string) => {
    const l = new Map(lebende(o).filter((x) => x.werte.version === version).map((x) => [x.id, { id: x.id, werte: x.werte }]));
    for (const b of befehle) if (b.objekt === o) {
      if (b.art === 'loeschen') l.delete(b.objektId);
      else if (b.art === 'aendern') { const da = l.get(b.objektId); if (da) l.set(b.objektId, { id: da.id, werte: { ...da.werte, ...b.werte } }); }
      else { const werte = b.art === 'wiederherstellen' ? sicht[o]?.[b.objektId]?.werte : b.werte; if (werte?.version === version) l.set(b.objektId, { id: b.objektId, werte }); }
    }
    return [...l.values()];
  };
  return planAus({ vorgaenge: in_('vorgang'), links: in_('verknuepfung'), zeitplan: in_('zeitplan')[0]?.werte, frei: in_('freier_tag'), land: bundeslandVon(String(sicht.version?.[version]?.werte.projekt ?? '')), heute: heuteIso() });
}

/** Ein Vorgang bzw. eine Verknüpfung in der Form, die module/bauzeitenplan/bearbeiten rechnet (Balkenplan, Karte, Leistungsfenster). */
export const alsVM = (v: Zeile): VM => ({ id: v.id, reihe: Number(v.werte.reihe ?? 0), ebene: Number(v.werte.ebene ?? 0), master: v.werte.master === true, kopieVon: (v.werte.kopie_von as string | null) || null });
export const alsL = (x: Zeile): L => ({ id: x.id, von: String(x.werte.von), nach: String(x.werte.nach), art: (x.werte.art || 'ea') as Art, abstand: Number(x.werte.abstand ?? 0),
  vonAbschnitt: x.werte.von_abschnitt == null ? null : Number(x.werte.von_abschnitt), nachAbschnitt: x.werte.nach_abschnitt == null ? null : Number(x.werte.nach_abschnitt) });
/** Vorgänge und Verknüpfungen einer Version in der Form, die vorgaengerSetzen rechnet (Karte des Vorgangs, Leistungsfenster). */
export const vorgaengerDaten = (version: string) => ({
  V: [...lebendeMit('vorgang', 'version', version)].sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0)).map(alsVM),
  L: lebendeMit('verknuepfung', 'version', version).map(alsL),
});
/** Datum kurz mit Wochentag (z. B. „Mo., 08.12.26“) – Termine im Bauzeitenplan */
export const tagKurz = (iso?: string) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' }) : '');

/** Termine einer Leistung aus dem gültigen Bauzeitenplan des Projekts: alle Vorgänge dieses Gewerks (VOB/C) oder dieser Firma – frühester
 *  Beginn, spätestes Ende, Unterbrechungen. Für die Angebotsbesprechung und die Angaben fürs Deckblatt (16.12.2026). */
export function planTermine(projekt: string, o: { gewerk?: string; firma?: string }): { beginn: string; fertig: string; unterbrechung: string; plan: string } | undefined {
  const v = aktuelleVersion(projekt); if (!v || (!o.gewerk && !o.firma)) return undefined;
  const ids = new Set(lebende('vorgang').filter((x) => x.werte.version === v.id && ((o.gewerk && x.werte.vob === o.gewerk) || (o.firma && x.werte.firma === o.firma))).map((x) => x.id));
  if (!ids.size) return undefined;
  const e = einsatzAus(planDerVersion(v.id), ids);
  if (!e.length) return undefined;
  return { beginn: isoAus(e[0]![0]), fertig: isoAus(e.at(-1)![1]), unterbrechung: e.length > 1 ? e.map(([a, b]) => `${datumKurz(isoAus(a))}–${datumKurz(isoAus(b))}`).join(', ') : '',
    plan: `Version „${String(v.werte.name ?? '')}“` };
}
