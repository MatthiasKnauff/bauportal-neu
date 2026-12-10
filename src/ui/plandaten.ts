// Der Bauzeitenplan eines Projekts, wie ihn andere Apps lesen (Startseite, Bautagebuch): aus den Einträgen im Gerät gerechnet.
import type { Zeile } from '../kern/befehl';
import { planAus, type Plan } from '../module/bauzeitenplan/plan';
import { gemerkt, lebende } from './unterbau/abgleich';
import { geltendeVersion } from './projekt';
import { heuteIso } from '../kern/datum';

/** Die Versionen des Bauzeitenplans eines Projekts. */
export const planVersionen = (projekt: string): Zeile[] => lebende('version').filter((v) => v.werte.projekt === projekt && v.werte.bereich === 'bauzeitenplan');
/** Die Version, mit der man gerade arbeitet: die im Bauzeitenplan gewählte, sonst die gültige, sonst die erste. */
export const aktuelleVersion = (projekt: string): Zeile | undefined => geltendeVersion(projekt, 'bauzeitenplan');
/** Der Plan einer Version – je Version gemerkt, bis sich Leistungen, Verknüpfungen oder Kalender ändern. */
export const planDerVersion = (version: string): Plan =>
  gemerkt(['vorgang', 'verknuepfung', 'zeitplan', 'freier_tag'], `plan:${version}`, () => {
    const in_ = (o: string) => lebende(o).filter((x) => x.werte.version === version);
    return planAus({ vorgaenge: in_('vorgang'), links: in_('verknuepfung'), zeitplan: in_('zeitplan')[0]?.werte, frei: in_('freier_tag'), land: '', heute: heuteIso() });
  });

/** Vorgänge und Verknüpfungen einer Version in der Form, die vorgaengerSetzen rechnet (Karte des Vorgangs, Leistungsfenster). */
export const vorgaengerDaten = (version: string) => ({
  V: lebende('vorgang').filter((v) => v.werte.version === version).sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0))
    .map((v) => ({ id: v.id, reihe: Number(v.werte.reihe ?? 0), ebene: Number(v.werte.ebene ?? 0), master: v.werte.master === true, kopieVon: (v.werte.kopie_von as string | null) || null })),
  L: lebende('verknuepfung').filter((x) => x.werte.version === version).map((x) => ({ id: x.id, von: String(x.werte.von), nach: String(x.werte.nach), art: String(x.werte.art || 'ea') as never, abstand: Number(x.werte.abstand ?? 0),
    vonAbschnitt: x.werte.von_abschnitt == null ? null : Number(x.werte.von_abschnitt), nachAbschnitt: x.werte.nach_abschnitt == null ? null : Number(x.werte.nach_abschnitt) })),
});
/** Datum kurz mit Wochentag (z. B. „Mo., 08.12.26“) – Termine im Bauzeitenplan */
export const tagKurz = (iso?: string) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' }) : '');
