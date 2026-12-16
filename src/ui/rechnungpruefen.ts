// Prüfung einer Rechnung – an EINER Stelle für Aufmaßprüfung, Rechnungen und „Schritt für Schritt“: der Leistungsstand, wie ihn die
// Prüfung gerade ergibt (nach Aufmaß: Stand je Position × EP des Auftrags; ohne Aufmaß: Zeilen von Hand oder der eingetragene
// Betrag), Abschließen (Aufmaß und Betrag stehen fest) und Zurücknehmen (nur die letzte geprüfte ihrer Kette).
import type { Wert } from '../kern/modell';
import { createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { aktuelleRechnung, geprueft as istGeprueft, ketteVon, nachAufmass, neueGesperrt, reihe, standAus, vorige, zeilenBis } from '../module/ava/aufmass';
import { RECHNUNGSARTEN } from '../module/ava/beipackzettel';
import { zeigeMenue } from './baukasten/kontextmenue';
import { neueKennung } from './unterbau/api';
import { NUR_BEAUFTRAGTE, abrechenbar, leistungAus } from '../module/ava/freigabe';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { angeboteVon, bedingungenVon, epVon } from './avadaten';
import { sicherheitStand } from '../module/ava/rechnung';
import { geld } from '../kern/werttext';
export { epVon };
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { hinweis } from './unterbau/meldungen';
import { heuteIso as heute, heuteIso } from '../kern/datum';

/** Gewählte Rechnung (Aufmaßprüfung, Rechnungen) – sonst die offene. */
export const [rechnungWahl, setRechnungWahl] = createSignal<string | null>(null);

export const rechnungenVon = (lvId: string) => reihe(lebendeMit('rechnung', 'lv', lvId));
type E = { id: string; werte: Werte };
export const zeilenDer = (r: E) => lebendeMit('rechnungszeile', 'rechnung', r.id);

/** Leistungsstand netto, wie die Prüfung ihn gerade ergibt (Rechnung in module/ava/freigabe.ts). */
export function leistungJetzt(r: E, ep = epVon(String(r.werte.lv ?? ''))): number {
  const lvId = String(r.werte.lv ?? '');
  return leistungAus({ rechnungen: rechnungenVon(lvId), positionen: abrechenbar(lebendeMit('lv_position', 'lv', lvId), lebendeMit('nachtrag', 'lv', lvId), NUR_BEAUFTRAGTE(sicht.buero?.[BUERO_ID]?.werte)), aufmass: lebendeMit('aufmass', 'lv', lvId), zeilen: zeilenDer(r) }, r, ep);
}

/** Zurücknehmen nur bei der letzten geprüften Rechnung ihrer Kette (spätere bauen sonst darauf auf). */
export function zuruecknehmbar(r: Zeile): boolean {
  if (!istGeprueft(r) || r.werte.status === 'bezahlt') return false;
  const R = rechnungenVon(String(r.werte.lv ?? '')), k = ketteVon(r);
  return k === null || !R.slice(R.findIndex((x) => x.id === r.id) + 1).some((x) => ketteVon(x) === k && istGeprueft(x));
}
/** Löschen geht bei der letzten Rechnung des LV, solange sie nicht geprüft ist (nach „Prüfung zurücknehmen“ wieder) – in Rechnungen und Aufmaß gleich (16.12.2026). */
export const rechnungLoeschbar = (r: Zeile | undefined | null): boolean => !!r && !istGeprueft(r) && rechnungenVon(String(r.werte.lv ?? '')).at(-1)?.id === r.id;
/** Die Rechnung mit ihren Mengen laut Firma, Zeilen und ihrem Aufmaß in den Papierkorb – ein Schritt, ein Rückgängig (16.12.2026: das Aufmaß
 *  blieb vorher stehen und zählte ohne Rechnung weiter). Zum Aufmaß gehören die ihr zugeordneten Zeilen und die laufenden des LV ohne Rechnung –
 *  sie gehören zur offenen letzten Rechnung. */
export function rechnungWegwerfen(r: Zeile): void {
  if (!rechnungLoeschbar(r)) return;
  const weg = (objekt: string, Z: Zeile[]): Vorlage[] => Z.map((x) => ({ objekt, art: 'loeschen' as const, objektId: x.id }));
  const aufmass = lebendeMit('aufmass', 'lv', String(r.werte.lv ?? '')).filter((z) => z.werte.rechnung === r.id || (!z.werte.rechnung && ketteVon(r) !== null));
  ausfuehrenMehrere([...weg('aufmass', aufmass), ...weg('rechnungsmenge', lebendeMit('rechnungsmenge', 'rechnung', r.id)), ...weg('rechnungszeile', zeilenDer(r)), { objekt: 'rechnung', art: 'loeschen', objektId: r.id }], 'Rechnung in den Papierkorb');
  hinweis(`Rechnung${aufmass.length ? ` mit ${aufmass.length} Aufmaßzeile${aufmass.length === 1 ? '' : 'n'}` : ''} im Papierkorb.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  if (rechnungWahl() === r.id) setRechnungWahl(null);
}
/** Prüfung abschließen: laufende Aufmaßzeilen gehören dann zu dieser Rechnung, der geprüfte Leistungsstand steht fest. */
export function abschliessen(r: Zeile): void {
  const lvId = String(r.werte.lv ?? ''), betrag = leistungJetzt(r);
  const laufend = nachAufmass(r) && ketteVon(r) !== null ? lebende('aufmass').filter((z) => z.werte.lv === lvId && !z.werte.rechnung) : [];
  const b: Vorlage[] = [...laufend.map((z) => ({ objekt: 'aufmass', art: 'aendern' as const, objektId: z.id, werte: { rechnung: r.id } })),
    { objekt: 'rechnung', art: 'aendern', objektId: r.id, werte: { status: 'geprueft', geprueft: betrag, geprueft_am: heute() } }];
  ausfuehrenMehrere(b, `Prüfung ${String(r.werte.nummer ?? '')} abgeschlossen`);
  hinweis(`Geprüft: Leistungsstand netto ${betrag.toLocaleString('de-DE', { minimumFractionDigits: 2 })} € – ${nachAufmass(r) ? 'das Aufmaß steht fest' : 'der Betrag steht fest'}.`);
}
export function zuruecknehmen(r: Zeile): void {
  const fest = nachAufmass(r) && ketteVon(r) !== null ? lebendeMit('aufmass', 'rechnung', r.id) : [];
  ausfuehrenMehrere([...fest.map((z) => ({ objekt: 'aufmass', art: 'aendern' as const, objektId: z.id, werte: { rechnung: null } })),
    { objekt: 'rechnung', art: 'aendern', objektId: r.id, werte: { status: 'offen', geprueft_am: null } }], `Prüfung ${String(r.werte.nummer ?? '')} zurückgenommen`);
}

/** Alles, was Aufmaßprüfung und Karte gemeinsam brauchen – für ein LV (reaktiv). */
export function aufmassVon(lvId: () => string | undefined) {
  const rechnungen = createMemo(() => (lvId() ? rechnungenVon(lvId()!) : []));
  const r = createMemo(() => rechnungen().find((x) => x.id === rechnungWahl()) ?? aktuelleRechnung(rechnungen()));
  const zeilen = createMemo(() => (lvId() ? lebende('aufmass').filter((a) => a.werte.lv === lvId()) : []));
  const stand = createMemo(() => standAus(zeilenBis(zeilen(), rechnungen(), r())));
  const vor = createMemo(() => { const v = vorige(rechnungen(), r()); return v ? standAus(zeilenBis(zeilen(), rechnungen(), v)) : new Map<string, number>(); });
  const auftrag = createMemo(() => (lvId() ? angeboteVon(lvId()!).find((a) => a.werte.beauftragt === true) : undefined));
  const epf = createMemo(() => (lvId() ? epVon(lvId()!) : () => null));
  const ep = (q: Zeile) => epf()(q);
  const firma = createMemo(() => new Map(lebendeMit('rechnungsmenge', 'rechnung', r()?.id).map((m) => [String(m.werte.position), m])));
  const fest = () => !!r() && istGeprueft(r()!);
  /** Zeilen dieser Rechnung für eine Position – nur ihre, nie die früherer Rechnungen (09.12.2026): offen die laufenden, geprüft und
   *  bei Stundenlohn ihre eigenen. Was früher aufgemessen wurde, steht nur als Summe in „bis zur vorigen“. */
  const eigene = (pos: string) => zeilen().filter((z) => z.werte.position === pos && (r() && (ketteVon(r()!) === null || fest()) ? z.werte.rechnung === r()!.id : !z.werte.rechnung));
  return { rechnungen, r, zeilen, stand, vor, ep, firma, fest, eigene, auftrag };
}

/** Die gewählte Rechnung eines LV – sonst die offene (Aufmaßprüfung, Rechnungen, Karte rechts). */
export function gewaehlteRechnung(lvId: string): Zeile | null { const R = rechnungenVon(lvId); return R.find((x) => x.id === rechnungWahl()) ?? aktuelleRechnung(R); }

/** Neue Rechnung (Menü am Knopf): offene Rechnung derselben Kette erst prüfen – sie baut auf ihr auf. */
/** Darf eine neue Rechnung dieser Art angelegt werden? Freigabe der Sicherheit: nur, wenn noch etwas einbehalten ist (si: der Stand). */
const sperreVon = (R: Zeile[], lv: Zeile, art: string) => {
  const si = art === 'sicherheit' ? sicherheitStand(R, bedingungenVon(lv.id)) : null;
  return { si, grund: neueGesperrt(R, art) ?? (si && si.offen <= 0.5 ? 'Es ist nichts einbehalten, das freigegeben werden könnte.' : null) };
};
/** Neue Rechnung des Auftrags anlegen (Menü „＋ Rechnung“, Karte des Auftrags „Sicherheit freigeben …“): die Freigabe der Sicherheit
 *  vorbelegt mit dem, was noch einbehalten ist; der Prüfweg wie bei der letzten Rechnung dieser Art. Gibt die Kennung oder den Grund, warum nicht. */
export function rechnungAnlegen(lv: Zeile, art: string, dazu: Record<string, Wert> = {}): { id?: string; grund?: string } {
  const R = rechnungenVon(lv.id), auftrag = angeboteVon(lv.id).find((a) => a.werte.beauftragt === true), titel = RECHNUNGSARTEN.find((a) => a.wert === art)?.titel ?? 'Rechnung';
  const { si, grund } = sperreVon(R, lv, art);
  if (grund) return { grund };
  const id = neueKennung(), vor = [...R].reverse().find((x) => x.werte.art === art);
  ausfuehren({ objekt: 'rechnung', art: 'anlegen', objektId: id, werte: { projekt: lv.werte.projekt ?? null, lv: lv.id, firma: auftrag?.werte.bieter ?? null, art, status: 'offen', eingang: heuteIso(),
    ...(art === 'abschlag' || art === 'schluss' || art === 'nachtrag' ? { pruefweg: String(vor?.werte.pruefweg ?? 'aufmass') } : {}), ...(si ? { betrag: si.offen } : {}), ...dazu } }, `Neue ${titel}`);
  return { id };
}

export function neueRechnung(e: MouseEvent, lv: Zeile, danach: (id: string) => void): void {
  const R = rechnungenVon(lv.id);
  const arten = RECHNUNGSARTEN.filter((a) => (lv.werte.ohne_lv ? a.wert === 'einzel' || a.wert === 'stundenlohn' : a.wert !== 'einzel'));
  zeigeMenue(e, arten.map((a) => {
    const { si, grund } = sperreVon(R, lv, a.wert);
    return { titel: grund ? `${a.titel} – gesperrt` : si ? `${a.titel} (noch einbehalten ${geld(si.offen)} €)` : a.titel, tun: () => {
      const x = rechnungAnlegen(lv, a.wert);
      if (x.grund) hinweis(x.grund); else danach(x.id!);
    } };
  }));
}
