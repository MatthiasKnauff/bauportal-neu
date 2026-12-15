// Aufträge (wie im bisherigen Bauportal): derselbe LV-Baum wie im LV und im Preisspiegel (Baustein in lvbearbeiten.tsx), mit den
// Spalten des Auftrags – EP Auftrag (beauftragtes Angebot, bei Nachträgen ihr eigener EP), EP der Schätzung zum Vergleich, GP und
// abgerechnet (geprüfte Mengen × EP Auftrag). Nachträge stehen als Gliederungspunkt „N1 …“ mit ihren Positionen im Baum.
// Oben: Nachtrag (Gliederungspunkt, Position), Vertrag (Protokoll, Bauvertrag, Auftragsschreiben, Vergabe aufheben). Rechts die Karte des Auftrags.
import { Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { standAus, zeilenBis } from '../module/ava/aufmass';
import { istZuschlag, lvMenge, naechsteOz, zaehlt, zahl } from '../module/ava/rechnung';
import { angeboteVon, gpMit, lvZahlen, nachtragAnlegen, nachtragStandSetzen, preiseVon } from './avadaten';
import { NACHTRAGSSTAENDE } from '../module/ava/beipackzettel';
import type { Menuepunkt } from './baukasten/kontextmenue';
import { lvVon } from './avakopf';
import type { Mitte } from './baukasten/anpassung';
import { LV_SPALTEN, LvBaum, lvDateiKnoepfe, lvSpalteLesen, lvZeiger, setLvZeiger, zahlAus, zahlText, type BaumSpalte, type FussZeile } from './lvbearbeiten';
import { geld as eur } from '../kern/werttext';
import { bauvertragOeffnen, bauvertragVon, besprechungOeffnen } from './besprechung';
import { AuftragWegHinweis, RuhtHinweis, auftragLoeschen, geloeschterAuftrag, ruhenderAuftrag, vergabeAufheben } from './vergabeaufheben';
import { lvWiederherstellen } from './lvloeschen';
import { druckOeffnen } from './druck';
import { NachtragsangebotFenster, nachtragsangebotEinlesen } from './nachtragsangebot';
import { pruefablaufFuer } from './nachtragsakte';
import { FreiVergebenFenster, freiVergebenKnopf } from './rechnungen';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';


export function Auftraege(m: Mitte): JSX.Element {
  const lv = () => lvVon(m);
  const auftrag = createMemo(() => (lv() ? angeboteVon(lv()!.id).find((a) => a.werte.beauftragt === true) : undefined));
  const preise = createMemo(() => (auftrag() ? preiseVon([auftrag()!]) : new Map<string, Zeile>()));
  /** EP des Auftrags: Positionen der Ausschreibung aus dem beauftragten Angebot, Nachtragspositionen ihr eigener EP. */
  const epAuftrag = (q: Zeile): number | null => {
    if (q.werte.nachtrag) return q.werte.ep != null && q.werte.ep !== '' ? zahl(q.werte.ep) : null;
    const x = preise().get(`${auftrag()?.id}:${q.id}`); return x && x.werte.ep != null && x.werte.ep !== '' ? zahl(x.werte.ep) : null;
  };
  // abgerechnet: Stand des Aufmaßes (alle Rechnungen und das laufende) – wie die Kennzahl „Leistungsstand“
  const stand = createMemo(() => standAus(zeilenBis(lebende('aufmass').filter((a) => a.werte.lv === lv()?.id), lebende('rechnung').filter((r) => r.werte.lv === lv()?.id), null)));
  const geprueft = (q: Zeile) => stand().get(q.id) ?? null;
  // Ein beauftragter Nachtrag ist Vertragsinhalt wie der Hauptauftrag (wie bisher einzeln gesperrt) – erst den Stand zurücksetzen
  const ntBeauftragt = (q: Zeile) => sicht.nachtrag?.[String(q.werte.nachtrag ?? '')]?.werte.stand === 'beauftragt';
  const GESPERRT = 'Der Nachtrag ist beauftragt – Vertragsinhalt. Ändern erst, wenn sein Stand (rechts in der Karte) zurückgesetzt ist.';
  const abgelehnt = (q: Zeile) => sicht.nachtrag?.[String(q.werte.nachtrag ?? '')]?.werte.stand === 'abgelehnt';
  const nt = (q: Zeile) => !!q.werte.nachtrag && !ntBeauftragt(q) && darf('lv_position', 'schreiben');
  const aendern = (q: Zeile, werte: Record<string, unknown>, titel: string) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: q.id, werte: werte as never }, titel);
  const nurNachtrag = (s: BaumSpalte): BaumSpalte => ({ ...s, setzen: (q, t) => (!q.werte.nachtrag ? 'Positionen des Auftrags sind Vertragsinhalt – Änderungen als Nachtrag.' : ntBeauftragt(q) ? GESPERRT : s.setzen!(q, t)) });
  const spalten = (): BaumSpalte[] => [
    nurNachtrag(LV_SPALTEN.find((s) => s.id === 'menge')!), nurNachtrag(LV_SPALTEN.find((s) => s.id === 'einheit')!), lvSpalteLesen('art'),
    { ...nurNachtrag(LV_SPALTEN.find((s) => s.id === 'kg')!), aus: true },
    { id: 'ep_auftrag', titel: 'EP Auftrag', breite: 94, rechts: true, hilfe: 'Einheitspreis des Auftrags – bei Nachtragspositionen der Nachtragspreis (hier änderbar)',
      wert: (q) => { const e = epAuftrag(q); return e == null ? '' : eur(e); }, roh: (q) => zahlText(epAuftrag(q)),
      setzen: (q, t) => { if (q.werte.nachtrag && ntBeauftragt(q)) return GESPERRT; if (!nt(q)) return 'Der EP des Auftrags kommt aus dem beauftragten Angebot – Änderungen als Nachtrag.'; const n = zahlAus(t); if (typeof n === 'string') return n; aendern(q, { ep: n }, 'Nachtragspreis'); } },
    { id: 'ep_schaetz', titel: 'EP Schätz.', aus: true, breite: 84, rechts: true, wert: (q) => (q.werte.nachtrag || q.werte.ep == null || q.werte.ep === '' ? '' : eur(zahl(q.werte.ep))) },
    { id: 'gp_auftrag', titel: 'GP', breite: 98, rechts: true, wert: (q) => { const e = epAuftrag(q); return e == null || !zaehlt(q) ? '' : eur(gpMit(q, lvMenge, epAuftrag)); },
      summe: (pos) => pos.filter(zaehlt).reduce((s, q) => s + gpMit(q, lvMenge, epAuftrag), 0) },
    // Prognose wie bisher: was voraussichtlich kommt – Auftrag und Nachträge außer abgelehnten (vor Nachlass, je Zeile und als Summe)
    { id: 'prognose', titel: 'Prognose', breite: 98, rechts: true, hilfe: 'Auftrag und Nachträge (beauftragt und offen), ohne abgelehnte',
      wert: (q) => { const e = epAuftrag(q); return e == null || !zaehlt(q) || abgelehnt(q) ? '' : eur(gpMit(q, lvMenge, epAuftrag)); },
      summe: (pos) => pos.filter((q) => zaehlt(q) && !abgelehnt(q)).reduce((s, q) => s + gpMit(q, lvMenge, epAuftrag), 0) },
    { id: 'abgerechnet', titel: 'abgerechnet', aus: true, breite: 98, rechts: true, hilfe: 'geprüfte Menge (Aufmaß) × EP Auftrag', wert: (q) => { const g = geprueft(q), e = epAuftrag(q); return (g == null && !istZuschlag(q.werte.art)) || e == null || !zaehlt(q) ? '' : eur(gpMit(q, (y) => geprueft(y) ?? 0, epAuftrag)); },
      summe: (pos) => pos.filter(zaehlt).reduce((s, q) => { return s + gpMit(q, (y) => geprueft(y) ?? 0, epAuftrag); }, 0) },
  ];
  const z = createMemo(() => (lv() ? lvZahlen(lv()!.id) : undefined));
  const zeile = (titel: string, n: () => number | null | undefined, klasse?: string): FussZeile => ({ titel, klasse, wert: (s) => (s.id === 'gp_auftrag' && n() != null ? eur(n()!) : '') });
  const fuss = (): FussZeile[] => [
    { titel: 'Summe netto', wert: (s, pos) => { const n = s.summe?.(pos); return n == null ? '' : eur(n); } },
    ...(z()?.nachlass ? [zeile(`Hauptauftrag nach Nachlass ${String(z()!.nachlass).replace('.', ',')} %`, () => z()?.haupt)] : []),
    zeile('Auftrag aktuell (mit beauftragten Nachträgen)', () => z()?.stand.aktuell, 'stark'),
    zeile('Prognose (dazu offene Nachträge)', () => z()?.stand.prognose),
  ];
  // ---------- Nachträge anlegen (Gliederungspunkt „N1 …“ und Positionen darunter) ----------
  const nachtraege = () => (lv() ? lebende('nachtrag').filter((n) => n.werte.lv === lv()!.id) : []);
  const ntGliederung = () => {
    if (!lv() || !auftrag()) return;
    const n = nachtragAnlegen(lv()!, 'Neuer Nachtrag');
    setLvZeiger(n.titel);
    hinweis(`Nachtrag ${n.nr} angelegt – Bezeichnung in der Zeile ändern, dann „Position“ für die Leistungen; Stand rechts in der Karte.`);
  };
  /** Nachtrag der markierten Zeile (sonst der letzte). */
  const ntVonZeile = () => { const q = sicht.lv_position?.[lvZeiger() ?? '']; const id = q?.werte.nachtrag; return (id && sicht.nachtrag?.[String(id)]) || nachtraege().sort((a, b) => String(a.werte.nummer).localeCompare(String(b.werte.nummer), 'de', { numeric: true })).at(-1); };
  const ntPosition = () => {
    const n = ntVonZeile(); if (!lv() || !n) { hinweis('Erst einen Nachtrag anlegen („Gliederungspunkt“).', { art: 'fehler' }); return; }
    if (n.werte.stand === 'beauftragt') { hinweis(`${String(n.werte.nummer ?? 'Der Nachtrag')} ist beauftragt – für weitere Leistungen einen neuen Nachtrag anlegen.`, { art: 'fehler' }); return; }
    const eigene = lebende('lv_position').filter((q) => q.werte.nachtrag === n.id && q.werte.art !== 'titel'), id = neueKennung();
    ausfuehren({ objekt: 'lv_position', art: 'anlegen', objektId: id, werte: { projekt: lv()!.werte.projekt ?? null, lv: lv()!.id, nachtrag: n.id, oz: eigene.length ? naechsteOz(eigene) : `${String(n.werte.nummer)}.0010`, art: 'normal', kurztext: 'Neue Nachtragsposition', menge: null, einheit: 'Stk', ep: null } }, `Position in ${String(n.werte.nummer)}`);
    setLvZeiger(id);
  };
  const bauvertrag = () => { if (auftrag()) bauvertragOeffnen(auftrag()!); };
  const knoepfe = () => [
    ...freiVergebenKnopf(lv(), auftrag()),
    ...(darf('nachtrag', 'schreiben') ? [{ titel: 'Gliederungspunkt', zeichen: 'gruppe_neu', gruppe: 'Nachtrag', gesperrt: !auftrag(), tun: ntGliederung },
      { titel: 'Position', zeichen: 'neu', gruppe: 'Nachtrag', gesperrt: !auftrag() || !nachtraege().length, tun: ntPosition },
      { titel: 'Nachtragsangebot', zeichen: 'import', gruppe: 'Übernehmen', gesperrt: !auftrag(), tun: () => nachtragsangebotEinlesen(lv()!) }] : []),
    ...(auftrag() ? [{ titel: 'Protokoll', zeichen: 'protokoll', gruppe: 'Vertrag', tun: () => besprechungOeffnen(auftrag()!) },
      { titel: 'Bauvertrag', zeichen: 'vertrag', gruppe: 'Vertrag', tun: bauvertrag },
      { titel: 'Auftragsschreiben', zeichen: 'brief', gruppe: 'Vertrag', tun: () => { const id = bauvertragVon(auftrag()!); if (id) druckOeffnen('ava.auftragsschreiben', id); } },
      ...(darf('lv', 'schreiben') ? [{ titel: 'Vergabe aufheben', zeichen: 'zurueck', gruppe: 'Vertrag', tun: () => vergabeAufheben(lv()!) },
        // Löschen unter Aufträge (12.12.2026): nur der Auftrag mit seinem Baum – das LV bleibt, Rechnungen mit Warnung
        { titel: 'Auftrag löschen', zeichen: 'loeschen', gruppe: 'Vertrag', rot: true, tun: () => auftragLoeschen(lv()!) }] : [])] : []),
    // Nachträge einfach oder mit Prüfablauf (wie bisher je Projekt) – gilt für alle LVs des Projekts, die nichts eigenes haben
    ...(lv() && auftrag() && darf('projekt', 'schreiben') ? (['einfach', 'pruefung'] as const).map((w) => ({ titel: w === 'einfach' ? 'einfach' : 'mit Prüfablauf', zeichen: w === 'einfach' ? 'liste' : 'pruefung', gruppe: 'Nachträge',
      an: pruefablaufFuer(lv()!.id) === (w === 'pruefung'), tun: () => ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: String(lv()!.werte.projekt), werte: { lv_nachtrag_ablauf: w } }, `Nachträge ${w === 'einfach' ? 'einfach' : 'mit Prüfablauf'}`) })) : []),
    ...(lv() ? lvDateiKnoepfe(lv()!) : []),
  ];
  // Bezeichnung eines Nachtrags (Gliederungspunkt) ist sein Name – beides ändert sich zusammen
  const bezeichnung = { darf: (q: Zeile) => nt(q), setzen: (q: Zeile, t: string) => ausfuehrenMehrere([
    { objekt: 'lv_position', art: 'aendern', objektId: q.id, werte: { kurztext: t } },
    ...(q.werte.art === 'titel' ? [{ objekt: 'nachtrag', art: 'aendern' as const, objektId: String(q.werte.nachtrag), werte: { name: t } }] : [])], 'Bezeichnung') };
  // Kontextmenü wie bisher: am Nachtrag Positionen dazu, Stand, löschen; an einer Nachtragsposition löschen (mit Rückgängig)
  const ntDerZeile = (q: Zeile) => (q.werte.nachtrag ? sicht.nachtrag?.[String(q.werte.nachtrag)] : undefined);
  const titelMenue = (q: Zeile): Menuepunkt[] => { const n = ntDerZeile(q); if (!n || n.geloescht || !darf('nachtrag', 'schreiben')) return [];
    const nr = String(n.werte.nummer ?? '');
    return [{ titel: `Positionen zu ${nr} hinzufügen`, gesperrt: n.werte.stand === 'beauftragt', tun: () => { setLvZeiger(q.id); ntPosition(); } },
      { titel: `Stand ${nr}`, unter: NACHTRAGSSTAENDE.map((s) => ({ titel: s.titel, an: n.werte.stand === s.wert, tun: () => nachtragStandSetzen(n, s.wert) })) },
      ...(darf('lv_position', 'loeschen') ? [{ titel: `Nachtrag ${nr} löschen`, gefahr: true, gesperrt: n.werte.stand === 'beauftragt', tun: () => ausfuehrenMehrere([
        ...lebende('lv_position').filter((x) => x.werte.nachtrag === n.id).map((x) => ({ objekt: 'lv_position', art: 'loeschen' as const, objektId: x.id })),
        { objekt: 'nachtrag', art: 'loeschen', objektId: n.id }], `Nachtrag ${nr} löschen`) }] : [])]; };
  const menue = (q: Zeile): Menuepunkt[] => { const n = ntDerZeile(q);
    return n && darf('lv_position', 'loeschen') && n.werte.stand !== 'beauftragt' ? [{ titel: 'Diese Nachtragsposition löschen', gefahr: true, tun: () => ausfuehren({ objekt: 'lv_position', art: 'loeschen', objektId: q.id }, 'Nachtragsposition löschen') }] : []; };
  return <><NachtragsangebotFenster /><FreiVergebenFenster m={m} /><LvBaum m={m} spalten={spalten} speicher="bp_spalten_auftraege" mitNachtraegen knoepfe={knoepfe} fuss={fuss()} bezeichnung={bezeichnung} titelMenue={titelMenue} menue={menue}
    // LV gelöscht, die Kette ist geblieben (wie bisher): hier steht, dass es fehlt – mit „LV wiederherstellen“
    oben={() => (lv()?.werte.lv_weg ? <p class="hinweis-kasten lvt-hinweis-oben">Das LV ist gelöscht ({String(lv()!.werte.lv_weg)}) – Angebote, Auftrag und Rechnungen sind geblieben, in der Ausschreibung steht es nicht mehr.
      <Show when={darf('lv', 'schreiben')}> <button type="button" class="knopf klein" onClick={() => lvWiederherstellen(lv()!.id)}>LV wiederherstellen</button></Show></p>
      : auftrag() ? undefined : ruhenderAuftrag(lv()) ? <RuhtHinweis lv={lv()} /> : geloeschterAuftrag(lv()) ? <AuftragWegHinweis lv={lv()} /> : <p class="hinweis-kasten lvt-hinweis-oben">Dieses LV ist noch nicht vergeben – unter „Angebote & Preisspiegel“ mit „Vergeben …“ beauftragen. Nachträge gibt es erst mit Auftrag.</p>)} /></>;
}
