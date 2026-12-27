// Ausschreibung: die Daten der Ansichten an einer Stelle – Angebote, Preise, EP des Auftrags, die Zahlen eines LV und die
// GAEB-Ausgabe. Ohne eigene Oberfläche, damit Kopf, Preisspiegel, LV, Besprechung, Aufträge und Rechnungen sie nutzen,
// ohne einander einzubinden (vorher lag das in ava.tsx – Kreise ava ↔ avakopf/preisspiegel/lvbearbeiten/besprechung).
import { lvStand, type LvStand } from '../module/ava/lvstand';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Wert } from '../kern/modell';
import { modell, neueKennung } from './unterbau/api';
import { ausgeschrieben, bedingungenAus, naechsterNachtrag, type Auftragsstand, type Bedingungen, gp, gpVon, istZuschlag, lvEp, lvMenge, nachKennung, nachOz } from '../module/ava/rechnung';
import { lvZahlenAus } from '../module/ava/zahlen';
import { standAus, zeilenBis } from '../module/ava/aufmass';
import { epAus } from '../module/ava/freigabe';
import { lvAlsPlanung, lvAlsX83, lvAlsX86 } from '../module/ava/gaeb';
import { herunterladen } from './unterbau/herunterladen';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, sicht, wirksameWerte } from './unterbau/abgleich';
import { NACHTRAGSSTAENDE } from '../module/ava/beipackzettel';
import { heuteIso } from '../kern/datum';
import { projektTitel } from '../kern/werttext';

/** „034 · Malerarbeiten“ eines LV (sonst leer) – einmal hier (Prüfung 07.12.2026). */
export const lvName = (id: unknown): string => { const l = sicht.lv?.[String(id ?? '')]?.werte; return l ? [l.nummer, l.name].filter(Boolean).join(' · ') : ''; };

export const name = (kontakt: unknown) => String(sicht.kontakt?.[String(kontakt ?? '')]?.werte.name ?? 'Bieter:in');
/** Positionen der Ausschreibung (ohne Nachträge) – Preisspiegel, Summen, GAEB. */
export const positionenVon = (lv: string) => nachOz(lebendeMit('lv_position', 'lv', lv).filter((p) => ausgeschrieben(p)));
/** Alle Positionen eines Auftrags, mit Nachträgen – Aufmaß und Abrechnung. */
export const allePositionenVon = (lv: string) => nachOz([...lebendeMit('lv_position', 'lv', lv)]);
/** Bedingungen der Rechnungen eines LV: Vertragsbedingungen (mit Erben) und Nachlass, Skonto des beauftragten Angebots. */
export const bedingungenVon = (lv: string): Bedingungen => bedingungenAus(wirksameWerte(modell('lv'), sicht.lv?.[lv]?.werte), angeboteVon(lv).find((a) => a.werte.beauftragt === true)?.werte,
  lebendeMit('zahlung', 'lv', lv).map((z) => z.werte));
export const angeboteVon = (lv: string) => [...lebendeMit('angebot', 'lv', lv)].sort((a, b) => name(a.werte.bieter).localeCompare(name(b.werte.bieter), 'de'));
/** Preise eines LV: „angebot:position“ → Eintrag. */
export const preiseVon = (angebote: Zeile[]) => { const ids = new Set(angebote.map((a) => a.id)); return new Map(lebende('angebot_preis').filter((x) => ids.has(String(x.werte.angebot))).map((x) => [`${x.werte.angebot}:${x.werte.position}`, x])); };
/** EP des Auftrags je Position (Nachtragspositionen: ihr eigener EP) – null: kein Preis. */
export const epVon = (lvId: string) => { const ang = angeboteVon(lvId); return epAus(ang, [...preiseVon(ang).values()]); };

const rechnungenDes = (lvId: string) => [...lebendeMit('rechnung', 'lv', lvId)].sort((a, b) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')));
/** Aufgemessene Menge je Position bis heute (alle Aufmaße des LV) – Leistungsstand und Karte der Position. */
export const aufmassStand = (lvId: string, rechnungen = rechnungenDes(lvId)) => standAus(zeilenBis(lebendeMit('aufmass', 'lv', lvId), rechnungen, null));

/** Die Zahlen eines LV an einer Stelle (Karte, Aufträge, Kostenkontrolle): Schätzung, bestes Angebot, Auftrag, Nachträge, abgerechnet. */
export interface LvZahlen { schaetzung: number; bestes: number | null; besterAngebot: string | null; besterBieter: string; auftrag: Zeile | undefined; haupt: number; nachlass: number; stand: Auftragsstand; leistung: number; abgerechnet: number; rechnungen: number; angebote: number /* gewertete Angebote */ }
export function lvZahlen(lvId: string): LvZahlen {
  const angebote = angeboteVon(lvId);
  const z = lvZahlenAus({ lv: sicht.lv?.[lvId], positionen: allePositionenVon(lvId), angebote, preise: [...preiseVon(angebote).values()],
    nachtraege: lebendeMit('nachtrag', 'lv', lvId), rechnungen: rechnungenDes(lvId), aufmass: lebendeMit('aufmass', 'lv', lvId) });
  return { ...z, auftrag: z.auftrag as Zeile | undefined, besterBieter: name(angebote.find((a) => a.id === z.besterAngebot)?.werte.bieter) };
}

/** Das Auftrags-LV als GAEB X86 herunterladen (wie bisher nach der Vergabe): Preise des Auftrags, Nachträge außer abgelehnten. */
export function gaebX86Ausgeben(lv: Zeile): void {
  const projekt = sicht.projekt?.[String(lv.werte.projekt)]?.werte;
  const weg = new Set(lebende('nachtrag').filter((n) => n.werte.lv === lv.id && n.werte.stand === 'abgelehnt').map((n) => n.id));
  // die Angaben der beauftragten Firma (Fabrikat, Typ …) stehen im Auftrag (wie bisher geplant: X86 mit den Bietertextergänzungen)
  const auftrag = angeboteVon(lv.id).find((a) => a.werte.beauftragt === true), P = auftrag ? preiseVon([auftrag]) : undefined;
  const x = lvAlsX86(lv.werte, allePositionenVon(lv.id).filter((q) => !weg.has(String(q.werte.nachtrag ?? ''))), projektTitel(projekt), epVon(lv.id),
    auftrag ? (q) => { const a = P!.get(`${auftrag.id}:${q.id}`)?.werte.angaben; return a == null ? undefined : String(a); } : undefined);
  herunterladen(x.xml, x.name, 'application/xml');
}
/** Das LV als GAEB-Datei für andere Planer:innen oder AVA-Programme: X81 Leistungsbeschreibung (ohne Preise), X82 Kostenansatz (geschätzte EP). */
export function gaebPlanungAusgeben(lv: Zeile, dp: '81' | '82'): void {
  const projekt = sicht.projekt?.[String(lv.werte.projekt)]?.werte;
  const x = lvAlsPlanung(lv.werte, allePositionenVon(lv.id), projektTitel(projekt), dp, lvEp);
  herunterladen(x.xml, x.name, 'application/xml');
}
/** Das LV als GAEB-Datei herunterladen: X83 Angebotsaufforderung (ohne Preise). */
export function gaebAusgeben(lv: Zeile): void {
  const projekt = sicht.projekt?.[String(lv.werte.projekt)]?.werte;
  const x = lvAlsX83(lv.werte, allePositionenVon(lv.id), projektTitel(projekt));
  herunterladen(x.xml, x.name, 'application/xml');
}


/** GP einer Position mit Menge und EP aus derselben Quelle – bei einer Zuschlagsposition auf die GP ihrer Positionen im LV. */
export function gpMit(q: Zeile, menge: (y: Zeile) => number = lvMenge, ep: (y: Zeile) => number | null = lvEp): number {
  return istZuschlag(q.werte.art) ? gpVon(q, nachKennung(allePositionenVon(String(q.werte.lv ?? ''))), menge, ep) : gp(menge(q), ep(q) ?? 0);
}

/** Neuer Nachtrag des LV („N3“, angemeldet heute) als Befehl – für „Nachtrag anlegen“ (Aufträge, Aufmaß) und NT am Gliederungspunkt. */
export function nachtragNeu(lv: Zeile, name: string): { id: string; nr: string; befehl: Vorlage } {
  const nr = naechsterNachtrag(lebendeMit('nachtrag', 'lv', lv.id)), id = neueKennung();
  return { id, nr, befehl: { objekt: 'nachtrag', art: 'anlegen', objektId: id, werte: { projekt: lv.werte.projekt ?? null, lv: lv.id, nummer: nr, name, stand: 'angemeldet', angemeldet: heuteIso() } } };
}

/** Schalter „ist ein Nachtrag“ an einer Position oder einem Gliederungspunkt (ids: er und alles darunter): macht daraus einen neuen Nachtrag – oder,
 *  wenn es schon einer ist, wieder normale Positionen; der Nachtrag geht weg, wenn nichts mehr daran hängt. */
export function nachtragUmschalten(zeile: Zeile, ids: string[], aufheben: string): void {
  const setze = (nachtrag: string | null) => ids.map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x, werte: { nachtrag } }));
  if (zeile.werte.nachtrag) {
    const alt = String(zeile.werte.nachtrag), bleibt = lebende('lv_position').some((x) => x.werte.nachtrag === alt && !ids.includes(x.id));
    ausfuehrenMehrere([...setze(null), ...(bleibt ? [] : [{ objekt: 'nachtrag', art: 'loeschen' as const, objektId: alt }])], aufheben);
    return;
  }
  const lv = sicht.lv?.[String(zeile.werte.lv)]; if (!lv) return;
  const n = nachtragNeu(lv, String(zeile.werte.kurztext ?? ''));
  ausfuehrenMehrere([n.befehl, ...setze(n.id)], `Nachtrag ${n.nr}`);
}

/** Nachtrag anlegen (Aufträge, Aufmaßprüfung, Kontextmenü einer Position, Nachtragsangebot): „N1“ mit Gliederungspunkt, auf Wunsch
 *  gleich mit Positionen darunter und eigenen Angaben zum Nachtrag (z. B. Stand „angeboten“) – ein Schritt zum Rückgängigmachen. */
/** Stand eines Nachtrags setzen (beauftragt: mit Datum, wenn es noch fehlt) – an der Karte des Auftrags und im Kontextmenü der Aufträge. */
export const nachtragStandSetzen = (n: Zeile, st: string) => ausfuehren({ objekt: 'nachtrag', art: 'aendern', objektId: n.id,
  werte: { stand: st, ...(st === 'beauftragt' && !n.werte.beauftragt_am ? { beauftragt_am: heuteIso() } : {}) } }, `Nachtrag ${String(n.werte.nummer ?? '')}: ${NACHTRAGSSTAENDE.find((x) => x.wert === st)?.titel ?? st}`);
export function nachtragAnlegen(lv: Zeile, name: string, positionen: Record<string, Wert>[] = [], angaben: Record<string, Wert> = {}): { nr: string; id: string; titel: string; position?: string } {
  const { id, nr, befehl } = nachtragNeu(lv, name), titel = neueKennung(), ids = positionen.map(() => neueKennung());
  const p = lv.werte.projekt ?? null;
  ausfuehrenMehrere([
    { ...befehl, werte: { ...befehl.werte, ...angaben } },
    { objekt: 'lv_position', art: 'anlegen', objektId: titel, werte: { projekt: p, lv: lv.id, nachtrag: id, oz: nr, art: 'titel', kurztext: name } },
    ...positionen.map((x, i) => ({ objekt: 'lv_position', art: 'anlegen' as const, objektId: ids[i]!, werte: { projekt: p, lv: lv.id, nachtrag: id, oz: `${nr}.${String((i + 1) * 10).padStart(4, '0')}`, art: 'normal', ...x } })),
  ], `Nachtrag ${nr}`);
  return { nr, id, titel, position: ids[0] };
}

/** Stand eines LV aus seinen Daten (module/ava/lvstand.ts, Wunsch 09.12.2026: nicht mehr von Hand) – „aufgehoben“ setzt nur „Nicht vergeben“. */
export function lvStandVon(lv: Zeile): LvStand {
  const ang = lebendeMit('angebot', 'lv', lv.id);
  return lvStand({ aufgehoben: lv.werte.status === 'aufgehoben', angeschrieben: ang.filter((a) => a.werte.angeschrieben).length,
    eingegangen: ang.filter((a) => a.werte.eingang || lebendeMit('angebot_preis', 'angebot', a.id).length).length, vergeben: ang.some((a) => a.werte.beauftragt === true),
    abgerechnet: !lv.werte.auftrag_ruht && lebendeMit('rechnung', 'lv', lv.id).length > 0 });
}
/** Wie der Stand in Listen heißt, mit seiner Farbe. */
export const LV_STAND: Record<LvStand, [string, string]> = { bearbeitung: ['Entwurf', 'entwurf'], versendet: ['versandt', 'versandt'], angebote: ['Angebote da', 'versandt'], vergeben: ['vergeben', 'vergeben'], abgerechnet: ['abgerechnet', 'abgerechnet'], aufgehoben: ['aufgehoben', 'aufgehoben'] };
/** Liegt das LV schon bei den Bieter:innen (und ist noch nicht vergeben)? Dann gehen Änderungen als Ergänzung hinaus. */
export const lvVersandt = (lv: Zeile): boolean => ['versendet', 'angebote'].includes(lvStandVon(lv));
