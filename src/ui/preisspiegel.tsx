// Angebote & Preisspiegel (wie im bisherigen Bauportal): der LV-Baum (Baustein in lvbearbeiten.tsx) mit einer Spalte je Bieter:in –
// EP direkt eintragen, je Titel und LV die Summe je Bieter:in, der günstigste Preis grün, mehr als 30 % vom Mittel orange, dazu das
// Mittel. Unten Summe, Nachlass (% und/oder €), Skonto, Wertung mit Rang und „Vergeben …“. Oben: Bieter:in hinzufügen,
// Vergabe aufheben (ui/vergabeaufheben), Nicht vergeben. Hinweistexte und Nachträge stehen nicht im Preisspiegel.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { istZuschlag, lvMenge, wertung, zaehlt, zahl } from '../module/ava/rechnung';
import { angeboteVon, gpMit, name, preiseVon } from './avadaten';
import { lvVon } from './avakopf';
import type { Mitte } from './baukasten/anpassung';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { LvBaum, lvSpalteLesen, setLvZeiger, zahlAus, zahlText, type BaumSpalte, type FussZeile } from './lvbearbeiten';
import { geld as eur } from '../kern/werttext';
import { besprechungOeffnen } from './besprechung';
import { gaebEinlesen } from './uebernahme';
import { angebotEinlesenOeffnen } from './angeboteinlesen';
import { lvWaehlen } from './avakopf';
import { projektId } from './projekt';
import { loeschAssistent } from './baukasten/loeschassistent';
import { zeigeMenue } from './baukasten/kontextmenue';
import { druckOeffnen } from './druck';
import { NICHT_GRUENDE } from '../module/ava/beipackzettel';
import { ergaenzungen } from '../kern/textergaenzung';
import { fehlendeAngaben, fehlendeText } from '../module/ava/bieterangaben';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { freigeben } from './freigaben';
import { verweisNeu } from './baukasten/feld';
import { hinweis } from './unterbau/meldungen';
import { datumText, heuteIso as heute } from '../kern/datum';
import { abweichungHtml, abweichungProzent } from '../kern/abweichung';
import { holenText, merkenText } from './unterbau/speicher';
import { ruhenderAuftrag, vergabeAufheben } from './vergabeaufheben';
import { freischaltText, onlineUngeprueft } from '../module/ava/onlineangebot';
import { bemerkungen, hatBemerkung, hoch } from '../module/ava/bemerkung';

/** Gewählte Bieter:in im Preisspiegel (Klick auf den Spaltenkopf, wie bisher) – rechts steht ihre Karte. */
export const [psAngebot, setPsAngebot] = createSignal<string | null>(null);
const nurLesen = (id: string, aus = false) => lvSpalteLesen(id, aus);

export function Preisspiegel(m: Mitte): JSX.Element {
  const lv = () => lvVon(m);
  const vergeben = () => ['vergeben', 'abgerechnet'].includes(String(lv()?.werte.status ?? ''));
  // Live-Mitsehen (server/mitsehen.ts, Wunsch 11.12.2026): solange der Preisspiegel offen ist, alle 5 s melden – die Bieter:innen mit
  // Online-Angebot sehen dann einen blinkenden Rahmen mit Hinweis, ihre Eingaben kommen sofort an (öffentlich: erst ab der Eröffnung)
  const [live, setLive] = createSignal<{ ids: string[]; gesperrt: boolean } | null>(null);
  createEffect(on(() => (vergeben() ? null : lv()?.id), (id) => {
    setLive(null); if (!id) return;
    const melden = () => void ruf<{ ids: string[]; gesperrt: boolean }>('/api/online/mitsehen', { lv: id }).then(setLive, () => setLive(null));
    melden(); const t = setInterval(melden, 5000); onCleanup(() => clearInterval(t));
  }));
  const ang = createMemo(() => (lv() ? angeboteVon(lv()!.id) : []));
  const preise = createMemo(() => preiseVon(ang()));
  const preis = (a: string, q: string) => { const x = preise().get(`${a}:${q}`); return x && x.werte.ep != null && x.werte.ep !== '' ? zahl(x.werte.ep) : null; };
  const gewertet = () => ang().filter((a) => a.werte.ausgeschlossen !== true);
  /** Günstigster Preis und Mittel je Position (nur gewertete Angebote). */
  const vergleich = (q: Zeile) => { const v = gewertet().map((a) => preis(a.id, q.id)).filter((x): x is number => x != null); return { min: v.length > 1 ? Math.min(...v) : null, mittel: v.length ? v.reduce((s, x) => s + x, 0) / v.length : null }; };
  // Abweichung als Balken (Wunsch 10.12.2026): je Preis, Titelsumme und Summe – vom Mittelwert oder vom Schätzpreis, je Person gemerkt
  const [abw, setAbw] = createSignal(holenText('bp_ps_abweichung') ?? '');
  const abwSetzen = (x: string) => { setAbw(x); merkenText('bp_ps_abweichung', x); };
  const bezugGp = (pos: Zeile[]) => pos.filter(zaehlt).reduce((t, q) => t + (abw() === 'schaetzung' ? gpMit(q) : gpMit(q, lvMenge, (y) => vergleich(y).mittel)), 0);
  const abweichungVon = (a: Zeile, pos: Zeile[]) => { if (!abw() || a.werte.ausgeschlossen === true) return null;
    if (pos.length === 1 && !pos.some((q) => q.werte.art === 'titel')) { const q = pos[0]!; return abweichungProzent(preis(a.id, q.id), abw() === 'schaetzung' ? (q.werte.ep == null || q.werte.ep === '' ? null : zahl(q.werte.ep)) : vergleich(q).mittel); }
    return abweichungProzent(pos.filter(zaehlt).reduce((t, q) => t + gpMit(q, lvMenge, (y) => preis(a.id, y.id)), 0), bezugGp(pos)); };
  const positionen = () => (lv() ? lebende('lv_position').filter((q) => q.werte.lv === lv()!.id && !q.werte.nachtrag) : []);
  const w = createMemo(() => wertung(positionen(), ang(), preis));
  // Bemerkungen je Position und Bieter:in (17.12.2026): Nummer an der Zelle wie im Ausdruck, rot bei „unbrauchbar“, orange bei „kritisch“
  const bem = createMemo(() => new Map(bemerkungen(positionen(), ang(), [...preise().values()]).map((b) => [`${b.angebot}:${b.position}`, b])));
  const darfPreise = () => darf('angebot_preis', 'schreiben') && !vergeben();
  const setzen = (a: Zeile, q: Zeile, text: string): string | void => {
    const n = zahlAus(text); if (typeof n === 'string') return n;
    const alt = preise().get(`${a.id}:${q.id}`);
    if (alt) ausfuehren({ objekt: 'angebot_preis', art: 'aendern', objektId: alt.id, werte: { ep: n } }, `Preis ${name(a.werte.bieter)}`);
    else if (n != null) ausfuehren({ objekt: 'angebot_preis', art: 'anlegen', objektId: neueKennung(), werte: { projekt: lv()!.werte.projekt ?? null, angebot: a.id, position: q.id, ep: n } }, `Preis ${name(a.werte.bieter)}`);
  };
  // fehlende Angaben der Bieter:in (Fabrikat, Typ … ohne Vorschlag des Büros) – vor der Vergabe nachfordern (module/ava/bieterangaben.ts)
  const fehlendeVon = (a: Zeile, pos: Zeile[]) => fehlendeAngaben(pos.map((q) => ({ id: q.id, oz: String(q.werte.oz ?? ''), langtext: String(q.werte.langtext ?? '') })),
    (id) => { const x = preise().get(`${a.id}:${id}`)?.werte.angaben; return x == null ? undefined : String(x); }, (id) => preis(a.id, id) != null);
  // wie bisher geplant: die Telefonnotizen der Bieter:in im Tooltip über ihrem Namen (die letzten drei)
  const telefon = (a: Zeile) => { const n = [...lebendeMit('telefonnotiz', 'angebot', a.id)].sort((x, y) => String(y.werte.zeit ?? '').localeCompare(String(x.werte.zeit ?? ''))).slice(0, 3);
    return n.length ? `\nTelefonnotizen:\n${n.map((x) => `${datumText(String(x.werte.zeit ?? '').slice(0, 10))} ${String(x.werte.text ?? '')}`).join('\n')}` : ''; };
  const fragtNachAngaben = createMemo(() => positionen().some((q) => ergaenzungen(String(q.werte.langtext ?? '')).some((e) => e.pflicht)));
  const bieterSpalte = (a: Zeile): BaumSpalte => ({
    id: `a:${a.id}`, titel: name(a.werte.bieter), breite: 108, rechts: true, frei: true,
    kopf: () => <span class="ps-kopf-bieter" classList={{ aus: a.werte.ausgeschlossen === true, gewaehlt: psAngebot() === a.id }} role="button" tabIndex={0} title={`${a.werte.ausgeschlossen === true ? 'ausgeschlossen – nicht gewertet' : 'Klick: Angaben zum Angebot rechts'}${telefon(a)}`}
      onClick={(e) => { e.stopPropagation(); setLvZeiger(null); setPsAngebot(a.id); m.detailsZeigen?.(); }}>{name(a.werte.bieter)}{a.werte.beauftragt === true ? ' ✓' : ''}
      <Show when={onlineUngeprueft(a.werte)}><small class="ps-ungeprueft" title="Online abgegeben, noch nicht angesehen – erst freischalten, dann zählt es für die Vergabe">ungeprüft</small></Show></span>,
    wert: (q) => { const e = preis(a.id, q.id), b = bem().get(`${a.id}:${q.id}`); return `${e == null ? '' : `${eur(e)}${istZuschlag(q.werte.art) ? ' %' : ''}`}${b ? ` ${hoch(b.nr)}` : ''}`; }, roh: (q) => zahlText(preis(a.id, q.id)),
    // Bieterangaben (wie bisher): die Angabe der Bieter:in – fehlt sie, gilt der Vorschlag des Büros als angeboten (VHB 213 Nr. 8)
    hinweis: (q) => {
      const b = bem().get(`${a.id}:${q.id}`); if (b) return `Bemerkung ${b.nr}${b.unbrauchbar ? ' – macht das Angebot unbrauchbar' : b.kritisch ? ' – kritisch' : ''}${b.text ? `: ${b.text}` : ''}`;
      const x = preise().get(`${a.id}:${q.id}`)?.werte.angaben; if (x) return `Angaben der Bieter:in – ${String(x)}`;
      const f = fehlendeVon(a, [q])[0]; if (f) return `Angabe fehlt: ${f.fragen.join(', ')} – vor der Vergabe nachfordern`;
      const v = ergaenzungen(String(q.werte.langtext ?? '')).filter((e) => e.art === 'bieter' && e.wert).map((e) => `${e.frage}: ${e.wert}`);
      return v.length && preis(a.id, q.id) != null ? `Keine Angabe der Bieter:in – der Vorschlag gilt als angeboten: ${v.join(' · ')}` : undefined;
    },
    klasse: (q) => { const b = bem().get(`${a.id}:${q.id}`); if (b?.unbrauchbar) return 'unbrauchbar'; if (b?.kritisch) return 'kritisch';
      const e = preis(a.id, q.id); if (e == null || a.werte.ausgeschlossen === true) return undefined; const v = vergleich(q); return v.min != null && e === v.min ? 'guenstig' : v.mittel && Math.abs(e / v.mittel - 1) > 0.3 ? 'abweichend' : undefined; },
    summe: (pos) => pos.filter(zaehlt).reduce((s, q) => s + gpMit(q, lvMenge, (y) => preis(a.id, y.id)), 0),
    abweichung: (pos) => abweichungVon(a, pos),
    ...(darfPreise() ? { setzen: (q: Zeile, t: string) => setzen(a, q, t) } : {}),
  });
  const spalten = (): BaumSpalte[] => [nurLesen('menge'), nurLesen('einheit'), nurLesen('art'), nurLesen('kg', true),
    { ...nurLesen('ep'), id: 'schaetzung', titel: 'Schätzung', summe: (pos) => pos.filter(zaehlt).reduce((s, q) => s + gpMit(q), 0) },
    ...ang().map(bieterSpalte),
    ...(ang().length ? [{ id: 'mittel', titel: 'Mittel', breite: 96, rechts: true, frei: true, hilfe: 'Mittel der gewerteten Angebote', wert: (q: Zeile) => { const x = vergleich(q).mittel; return x == null ? '' : eur(x); } }] : []),
  ];
  // ---------- unter der Tabelle ----------
  const angebotVon = (s: BaumSpalte) => (s.id.startsWith('a:') ? ang().find((a) => a.id === s.id.slice(2)) : undefined);
  const wVon = (a: Zeile) => w().find((x) => x.angebot === a.id);
  const feld = (a: Zeile, f: 'nachlass' | 'nachlass_eur' | 'skonto' | 'skonto_tage', platz: string, titel: string) => (
    <input class="ps-feld" inputmode="decimal" placeholder={platz} aria-label={`${titel} ${name(a.werte.bieter)}`} value={zahlText(a.werte[f])} disabled={!darf('angebot', 'schreiben') || vergeben()}
      onChange={(e) => { const n = zahlAus(e.currentTarget.value); if (typeof n === 'string') { hinweis(n, { art: 'fehler' }); return; } ausfuehren({ objekt: 'angebot', art: 'aendern', objektId: a.id, werte: { [f]: n } }, `${titel} ${name(a.werte.bieter)}`); }} />
  );
  const fuss = (): FussZeile[] => !ang().length ? [] : [
    { titel: 'Summe netto', wert: (s, pos) => { const a = angebotVon(s); if (s.id === 'schaetzung') return eur(s.summe!(pos) ?? 0); if (!a) return ''; const x = wVon(a), d = abweichungVon(a, positionen()); return <>{eur(x?.netto ?? 0)}<Show when={d != null}><br /><span innerHTML={abweichungHtml(d!)} /></Show><Show when={x?.fehlend}><br /><small class="still-text">{x!.fehlend} {x!.fehlend === 1 ? 'Preis fehlt' : 'Preise fehlen'}</small></Show></>; } },
    ...(fragtNachAngaben() ? [{ titel: 'Fehlende Angaben', wert: (s: BaumSpalte, pos: Zeile[]) => { const a = angebotVon(s); if (!a) return ''; const l = fehlendeVon(a, pos);
      return l.length ? <span class="ps-fehlt" title={`Vor der Vergabe nachfordern: ${fehlendeText(l)}`}>{l.length} {l.length === 1 ? 'Position' : 'Positionen'}</span> : <span class="still-text">–</span>; } }] : []),
    { titel: 'Nachlass in % und/oder €', wert: (s) => { const a = angebotVon(s); return a ? <span class="ps-felder">{feld(a, 'nachlass', '%', 'Nachlass in %')}{feld(a, 'nachlass_eur', '€', 'Nachlass in €')}</span> : ''; } },
    { titel: 'Skonto % innerhalb von … Tagen', wert: (s) => { const a = angebotVon(s); return a ? <span class="ps-felder">{feld(a, 'skonto', '%', 'Skonto in %')}{feld(a, 'skonto_tage', 'Tage', 'Skonto Tage')}</span> : ''; } },
    { titel: 'Wertung netto', klasse: 'stark', wert: (s) => { const a = angebotVon(s); if (!a) return ''; const x = wVon(a); return <>{a.werte.ausgeschlossen === true ? <small class="still-text">ausgeschlossen</small> : eur(x?.nachLass ?? 0)}<Show when={x?.rang}><br /><span class="pille" classList={{ gut: x!.rang === 1 }}>Rang {x!.rang}</span></Show></>; } },
    { titel: '', wert: (s) => { const a = angebotVon(s); if (!a) return ''; return a.werte.beauftragt === true ? <span class="pille gut">beauftragt</span>
      : <Show when={darf('angebot', 'schreiben') && !vergeben()}><button type="button" class="knopf klein" disabled={a.werte.ausgeschlossen === true || !wVon(a)?.netto} onClick={() => setVergabe(a)}>Vergeben …</button></Show>; } },
  ];
  // ---------- Vergabe ----------
  const [vergabe, setVergabe] = createSignal<Zeile | null>(null);
  const [bieterOffen, setBieterOffen] = createSignal(false);
  // vor dem Druck die Bieter:innen wählen (Wunsch 07.12.2026): Preisspiegel nur mit diesen Spalten, Angebots-LV je gewählter Bieter:in eine Seite
  const [bieterDruck, setBieterDruck] = createSignal<'preisspiegel' | 'angebot_lv' | null>(null);
  const aufheben = () => { if (lv()) vergabeAufheben(lv()!); };
  // Nicht vergeben (wie bisher mit Grund und Tag) – noch einmal: zurücknehmen, das LV steht wieder in der Vergabe
  const nichtVergeben = (grund: string) => { if (lv()) ausfuehren({ objekt: 'lv', art: 'aendern', objektId: lv()!.id, werte: { status: 'aufgehoben', nicht_vergeben_grund: grund, nicht_vergeben_am: heute() } }, 'Nicht vergeben'); hinweis('Das LV wird nicht vergeben – es zählt nicht mehr für Budget, Prognose und To-dos. Die Angebote bleiben erhalten.'); };
  const nichtVergebenZurueck = () => { if (lv()) ausfuehren({ objekt: 'lv', art: 'aendern', objektId: lv()!.id, werte: { status: ang().length ? 'angebote' : 'versendet', nicht_vergeben_grund: '', nicht_vergeben_am: '' } }, '„Nicht vergeben“ zurücknehmen'); hinweis('„Nicht vergeben“ zurückgenommen.'); };
  // Angebot einlesen (PDF, Scan, Excel …) – auch ohne LV: dann entsteht es aus dem Angebot
  const einlesen = () => { const pr = String(lv()?.werte.projekt ?? projektId() ?? ''); if (pr) angebotEinlesenOeffnen({ projekt: pr, lv: vergeben() ? null : lv()?.id ?? null, bieter: ang().find((a) => a.id === psAngebot())?.werte.bieter as string ?? null, onFertig: (id) => lvWaehlen(m, id) }); };
  const knoepfe = () => [
    ...(darf('angebot', 'schreiben') && (lv() ? !vergeben() : !!projektId()) ? [{ titel: 'Angebot', zeichen: 'import', gruppe: 'Neu', tun: einlesen }] : []),
    ...(darf('angebot', 'schreiben') && lv() && !vergeben() ? [{ titel: 'Bieter:in', zeichen: 'person_neu', gruppe: 'Neu', tun: () => setBieterOffen(true) }] : []),
    // Online-Angebot freischalten (16.12.2026): für das rechts gewählte, solange es ungeprüft ist
    ...(darf('angebot', 'schreiben') && ang().some((x) => onlineUngeprueft(x.werte)) ? [{ titel: 'Freischalten', zeichen: 'haken', gruppe: 'Vergabe',
      gesperrt: !ang().some((x) => x.id === psAngebot() && onlineUngeprueft(x.werte)), hinweis: 'Das rechts gewählte Online-Angebot ist angesehen – es zählt dann für die Vergabe',
      tun: () => { const x = ang().find((y) => y.id === psAngebot()); if (x) onlineFreischalten(x); } }] : []),
    ...(lv() ? [{ titel: 'Besprechung', zeichen: 'vertrag', gruppe: 'Vergabe', gesperrt: !ang().length, tun: () => { const a = ang().find((x) => x.id === psAngebot()) ?? ang().find((x) => x.werte.beauftragt === true) ?? ang().find((x) => wVon(x)?.rang === 1); if (a) besprechungOeffnen(a); } }] : []),
    // Freigabe der Vergabe durch die Bauherr:in online (08.12.2026): Link über das Partnerportal; auf Papier über Drucken → Vergabevorschlag
    ...(lv() && darf('freigabe', 'schreiben') ? [{ titel: 'Freigabe Bauherr:in', zeichen: 'senden', gruppe: 'Vergabe', gesperrt: !ang().length, hinweis: ang().length ? 'Den Vergabevorschlag online freigeben lassen' : 'erst mit Angeboten',
      tun: () => freigeben({ projekt: String(lv()!.werte.projekt), inhalt: 'vergabe', titel: 'Vergabevorschlag', lv: lv()!.id, lvTitel: [lv()!.werte.nummer, lv()!.werte.name].filter(Boolean).join(' ') }) }] : []),
    ...(lv() && darf('lv', 'schreiben') && vergeben() ? [{ titel: 'Vergabe aufheben', zeichen: 'zurueck', gruppe: 'Vergabe', tun: aufheben }] : []),
    ...(lv() && darf('lv', 'schreiben') && !vergeben() ? [lv()!.werte.status === 'aufgehoben'
      ? { titel: 'Nicht vergeben', zeichen: 'schliessen', gruppe: 'Vergabe', an: true, tun: nichtVergebenZurueck }
      : { titel: 'Nicht vergeben', zeichen: 'schliessen', gruppe: 'Vergabe', tun: (e: MouseEvent) => zeigeMenue(e, NICHT_GRUENDE.map((g) => ({ titel: g.wert ? g.titel : 'ohne Angabe eines Grunds', tun: () => nichtVergeben(g.wert) }))) }] : []),
    ...(lv() && ang().length ? [{ titel: 'Abweichung', zeichen: 'kosten', gruppe: 'Ansicht', an: !!abw(), hinweis: 'Je Preis ein kleiner Balken mit der Abweichung in %',
      tun: (e: MouseEvent) => zeigeMenue(e, [{ titel: 'aus', tun: () => abwSetzen('') }, { titel: 'vom Mittelwert', tun: () => abwSetzen('mittel') }, { titel: 'vom Schätzpreis', tun: () => abwSetzen('schaetzung') }]) }] : []),
    // Drucken (Wunsch 07.12.2026): Preisspiegel, das Angebots-LV einer Bieter:in und das LV – in der Vorschau jeweils „Mit Langtexten“
    ...(lv() ? [{ titel: 'Drucken', zeichen: 'drucken', gruppe: 'Datei', rechts: true, tun: (e: MouseEvent) => zeigeMenue(e, [
      { titel: 'Preisspiegel …', hinweis: ang().length ? undefined : 'erst mit Angeboten', gesperrt: !ang().length, tun: () => druckOeffnen('ava.preisspiegel', lv()!.id) },   // die Bieter:innen wählt die Vorschau (Auswahlliste mit Häkchen, 10.12.2026)
      { titel: 'Angebots-LV …', hinweis: ang().length ? undefined : 'erst mit Angeboten', gesperrt: !ang().length, tun: () => setBieterDruck('angebot_lv') },
      { titel: 'Eröffnungsprotokoll …', hinweis: ang().length ? undefined : 'erst mit Angeboten', gesperrt: !ang().length, tun: () => druckOeffnen('ava.eroeffnung', lv()!.id) },
      { titel: 'Vergabevorschlag …', hinweis: ang().length ? undefined : 'erst mit Angeboten', gesperrt: !ang().length, tun: () => druckOeffnen('ava.vergabevorschlag', lv()!.id) },
      { titel: 'LV …', tun: () => druckOeffnen('ava.lv', lv()!.id) }]) }] : []),
    // Löschen … (17.12.2026): oben rechts wie überall – die rechts gewählte Bieter:in, sonst das LV, im Löschassistenten
    ...(lv() && darf('angebot', 'loeschen') ? [{ titel: 'Löschen …', zeichen: 'loeschen', gruppe: 'Löschen', rot: true, rechts: true,
      tun: () => { const a = ang().find((x) => x.id === psAngebot()); loeschAssistent(a ? { objekt: 'angebot', id: a.id } : { objekt: 'lv', id: lv()!.id }); } }] : []),
    ...((lv() || projektId()) && darf('angebot', 'schreiben') ? [{ titel: 'Import', zeichen: 'import', gruppe: 'Datei', rechts: true, tun: (e: MouseEvent) => zeigeMenue(e, [
      { titel: 'GAEB-Angebot (X84) …', gesperrt: !lv(), tun: () => gaebEinlesen(String(lv()!.werte.projekt), lv()!.id) },
      { titel: 'Angebot aus PDF, Scan, Foto, Word oder Excel …', gesperrt: !!lv() && !darfPreise(), tun: einlesen }]) }] : []),
  ];
  return (<>
    <LvBaum m={m} spalten={spalten} speicher="bp_spalten_ps" ohneHinweise knoepfe={knoepfe} fuss={fuss()}
      oben={() => <><Show when={!ang().length}><p class="hinweis-kasten lvt-hinweis-oben">Noch keine Angebote. Mit „Angebot“ das Angebot einer Firma einlesen (PDF, Scan, Foto, Word, Excel), mit „Bieter:in“ eine Firma hinzufügen und Preise eintragen – oder ihre GAEB-Datei (X84) unter „Import“.</p></Show>
      {/* Live-Mitsehen: solange der Preisspiegel offen ist */}
      <Show when={live()?.ids.length}><p class="ps-live" title="Die Bieter:innen mit Online-Angebot sehen einen Hinweis, dass das Büro mitsieht – ihre Eingaben kommen hier sofort an">● Live – Bieter:innen mit Online-Angebot sehen, dass du mitsiehst</p></Show></>} />
    <Show when={bieterOffen() && lv()}><BieterDazu lv={lv()!} onZu={() => setBieterOffen(false)} /></Show>
    <Show when={bieterDruck() && lv()}><BieterDruckWahl art={bieterDruck()!} lv={lv()!} angebote={ang()} onZu={() => setBieterDruck(null)} /></Show>
    <Show when={vergabe()} keyed>{(a) => <VergabeFenster lv={lv()!} angebot={a} summe={wVon(a)?.nachLass ?? 0} onZu={() => setVergabe(null)} />}</Show>
  </>);
}

/** Reiter „Bemerkungen“ einer Position im Preisspiegel (17.12.2026): je Bieter:in Text, „kritisch“ und „macht Angebot unbrauchbar“ – am
 *  Angebotspreis (fehlt er, entsteht er ohne EP). „Unbrauchbar“ schließt das Angebot im selben Schritt aus (Herkunft „unbrauchbar“); der letzte
 *  Haken weg nimmt nur diesen Ausschluss zurück, nicht einen von Hand. Bietertexte (Angaben aus GAEB/Online-Angebot) stehen als Vorschlag dabei. */
export const bemerkungenAnzahl = (q: Zeile) => lebendeMit('angebot_preis', 'position', q.id).filter((x) => hatBemerkung(x.werte)).length;
export function PositionBemerkungen(p: { pos: Zeile }): JSX.Element {
  const lv = () => sicht.lv?.[String(p.pos.werte.lv ?? '')];
  const ang = createMemo(() => (lv() ? angeboteVon(lv()!.id) : []));
  const preisVon = (a: Zeile) => lebendeMit('angebot_preis', 'angebot', a.id).find((x) => x.werte.position === p.pos.id);
  const gesperrt = () => !darf('angebot_preis', 'schreiben') || ['vergeben', 'abgerechnet'].includes(String(lv()?.werte.status ?? ''));
  const setzen = (a: Zeile, werte: Werte, titel: string) => {
    const x = preisVon(a), unbr = werte.unbrauchbar;
    const preisBefehl = x ? { objekt: 'angebot_preis', art: 'aendern' as const, objektId: x.id, werte }
      : { objekt: 'angebot_preis', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: a.werte.projekt ?? null, angebot: a.id, position: p.pos.id, ...werte } };
    const zA = sicht.angebot?.[a.id] ?? a;
    const andere = lebendeMit('angebot_preis', 'angebot', a.id).some((y) => y.id !== x?.id && y.werte.unbrauchbar === true);
    const ausschluss = unbr === true && zA.werte.ausgeschlossen !== true ? [{ objekt: 'angebot', art: 'aendern' as const, objektId: a.id, werte: { ausgeschlossen: true }, herkunft: 'unbrauchbar' }]
      : unbr === false && !andere && zA.herkunft?.ausgeschlossen === 'unbrauchbar' ? [{ objekt: 'angebot', art: 'aendern' as const, objektId: a.id, werte: { ausgeschlossen: false } }] : [];
    ausfuehrenMehrere([preisBefehl, ...ausschluss], `${titel} ${name(a.werte.bieter)}`);
  };
  return (
    <div class="ps-bemerkungen">
      <Show when={ang().length} fallback={<p class="still-text">Noch keine Angebote.</p>}>
        <For each={ang()}>{(a) => { const x = () => preisVon(a)?.werte; const angaben = () => String(x()?.angaben ?? '').trim();
          return <div class="ps-bemerkung" classList={{ unbrauchbar: x()?.unbrauchbar === true, kritisch: x()?.kritisch === true && x()?.unbrauchbar !== true }}>
            <div class="reihe"><b>{name(a.werte.bieter)}</b><span class="abstand" /><span class="still-text">{x()?.ep == null || x()?.ep === '' ? 'ohne EP' : `EP ${eur(zahl(x()!.ep))} €`}</span></div>
            <FeldEingabe feld={{ name: 'bemerkung', titel: 'Bemerkung', art: 'langtext', zeilen: 2 }} wert={(x()?.bemerkung as string) ?? null} gesperrt={gesperrt()}
              onWert={(w) => setzen(a, { bemerkung: String(w ?? '').trim() || null }, 'Bemerkung')} />
            <Show when={angaben() && !String(x()?.bemerkung ?? '').trim() && !gesperrt()}>
              <p class="still-text klein-text">Bietertext: „{angaben()}“ <button type="button" class="knopf klein still" onClick={() => setzen(a, { bemerkung: angaben() }, 'Bemerkung')}>Als Bemerkung übernehmen</button></p></Show>
            <div class="reihe">
              <label class="haken-zeile"><input type="checkbox" disabled={gesperrt()} checked={x()?.kritisch === true} onChange={(e) => setzen(a, { kritisch: e.currentTarget.checked }, 'Kritisch')} /> Kritisch</label>
              <label class="haken-zeile ps-unbrauchbar"><input type="checkbox" disabled={gesperrt()} checked={x()?.unbrauchbar === true} onChange={(e) => setzen(a, { unbrauchbar: e.currentTarget.checked }, 'Unbrauchbar')} /> Macht Angebot unbrauchbar</label>
            </div>
          </div>; }}</For>
        <p class="still-text klein-text">Die Nummer steht im Preisspiegel an der Zelle und im Ausdruck als Fußnote („Bemerkungen als Fußnoten“ in der Druckvorschau). „Unbrauchbar“ nimmt das Angebot aus der Wertung.</p>
      </Show>
    </div>
  );
}

/** Bieter:in aus den Adressen ins LV (Preisspiegel, Versand) – passendes Gewerk zuerst; vorgabe: z. B. heute angeschrieben. */
export function BieterDazu(p: { lv: Zeile; onZu: () => void; vorgabe?: Record<string, string> }) {
  const da = new Set(angeboteVon(p.lv.id).map((a) => String(a.werte.bieter)));
  const gewerk = String(p.lv.werte.gewerk ?? '');
  const firmen = () => lebende('kontakt').filter((k) => !da.has(k.id) && k.werte.art !== 'person').map((k) => ({ wert: k.id, titel: [k.werte.name, k.werte.gewerk].filter(Boolean).join(' – '), passt: !!gewerk && String(k.werte.gewerk ?? '').includes(String(lebende('gewerk').find((g) => g.id === gewerk)?.werte.name ?? '\u0000')) }))
    .sort((a, b) => Number(b.passt) - Number(a.passt) || a.titel.localeCompare(b.titel, 'de'));
  const [wahl, setWahl] = createSignal<string | null>(null);
  const ok = () => { if (!wahl()) return; ausfuehren({ objekt: 'angebot', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.lv.werte.projekt ?? null, lv: p.lv.id, bieter: wahl(), ...(p.vorgabe ?? { eingang: heute() }) } }, `Bieter:in ${name(wahl())}`); p.onZu(); };
  return (
    <Dialog titel="Bieter:in hinzufügen" onAbbrechen={p.onZu} knoepfe={<><button class="knopf" onClick={p.onZu}>Abbrechen</button><button class="knopf haupt" disabled={!wahl()} onClick={ok}>Hinzufügen</button></>}>
      <div class="formular"><Auswahlliste titel="Firma" platzhalter="Firma suchen …" wert={wahl()} optionen={firmen()} onWert={setWahl}
        neu={verweisNeu(modell('angebot').felder.find((f) => f.name === 'bieter')!, setWahl)} />
        <p class="still-text">Firmen mit passendem Gewerk stehen oben. Wer noch nicht in den Adressen steht: Namen tippen und „als Kontakt anlegen“.</p></div>
    </Dialog>
  );
}

/** Online-Angebot freischalten (16.12.2026): angesehen – zählt jetzt im Preisspiegel und darf vergeben werden; Rückgängig wie überall. */
export function onlineFreischalten(a: Zeile): void {
  ausfuehren({ objekt: 'angebot', art: 'aendern', objektId: a.id, werte: { online_frei: freischaltText(new Date(), ich().name) } }, `Online-Angebot von ${name(a.werte.bieter)} freigeschaltet`);
  hinweis(`Online-Angebot von ${name(a.werte.bieter)} freigeschaltet.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
}

/** Vergeben (wie bisher nach dem Preisspiegel): an wen, Summe nach Nachlass, Auftragsdatum. */
export function VergabeFenster(p: { lv: Zeile; angebot: Zeile; summe: number; onZu: () => void }) {
  const [datum, setDatum] = createSignal(heute());
  const ungeprueft = () => onlineUngeprueft(sicht.angebot?.[p.angebot.id]?.werte ?? p.angebot.werte);
  const ok = () => {
    if (ungeprueft()) return;
    const bieter = name(p.angebot.werte.bieter), summe = p.summe;
    // ruht ein Auftrag an eine andere Firma (Vergabe aufgehoben, Nachträge/Rechnungen geblieben), gehörten die sonst plötzlich zur neuen
    const ruht = ruhenderAuftrag(p.lv);
    if (ruht && ruht.id !== p.angebot.id) { p.onZu(); hinweis(`Zu diesem LV ruht noch der Auftrag an ${name(ruht.werte.bieter)} mit Nachträgen oder Rechnungen – erst unter „Aufträge“ wieder beauftragen oder dessen Nachträge und Rechnungen löschen.`, { art: 'fehler' }); return; }
    ausfuehrenMehrere([
      ...angeboteVon(p.lv.id).filter((x) => x.werte.beauftragt === true && x.id !== p.angebot.id).map((x) => ({ objekt: 'angebot', art: 'aendern' as const, objektId: x.id, werte: { beauftragt: false } })),
      { objekt: 'angebot', art: 'aendern', objektId: p.angebot.id, werte: { beauftragt: true, auftragsdatum: datum() } },
      { objekt: 'lv', art: 'aendern', objektId: p.lv.id, werte: { status: 'vergeben', ...(ruht ? { auftrag_ruht: null } : {}) } },
    ], `Vergeben an ${bieter}`);
    p.onZu();
    hinweis(`Vergeben an ${bieter} – ${eur(summe)} € netto. Bauvertrag oder Auftragsschreiben unter „Aufträge“.`);
  };
  return (
    <Dialog titel="Vergeben" onAbbrechen={p.onZu} knoepfe={<><button class="knopf" onClick={p.onZu}>Abbrechen</button><button class="knopf haupt" disabled={ungeprueft()} title={ungeprueft() ? 'Erst das Online-Angebot ansehen und freischalten' : undefined} onClick={ok}>Vergeben</button></>}>
      <div class="formular">
        <Show when={ungeprueft()}><p class="ps-ungeprueft-hinweis">Das Online-Angebot ist noch <b>ungeprüft</b> – erst ansehen, dann freischalten. Vorher wird nicht vergeben.
          <Show when={darf('angebot', 'schreiben')}> <button type="button" class="knopf klein" onClick={() => onlineFreischalten(p.angebot)}>Freischalten</button></Show></p></Show>
        <p>An <b>{name(p.angebot.werte.bieter)}</b> · Wertung netto <b>{eur(p.summe)} €</b></p>
        <FeldEingabe feld={{ name: 'auftragsdatum', titel: 'Auftrag vom', art: 'datum' }} wert={datum()} onWert={(w) => setDatum(String(w ?? heute()))} />
        <p class="still-text">Danach sind die Positionen Vertragsinhalt (Änderungen als Nachtrag) und die Angebote stehen fest. „Vergabe aufheben“ nimmt das zurück.</p>
      </div>
    </Dialog>
  );
}


/** Vor dem Druck (Wunsch 07.12.2026): welche Bieter:innen in den Preisspiegel bzw. ins Angebots-LV kommen – ab Werk alle, ausgeschlossene nicht. */
function BieterDruckWahl(p: { art: 'preisspiegel' | 'angebot_lv'; lv: Zeile; angebote: Zeile[]; onZu: () => void }) {
  const [gewaehlt, setGewaehlt] = createSignal(new Set(p.angebote.filter((a) => a.werte.ausgeschlossen !== true).map((a) => a.id)));
  const schalten = (id: string) => { const n = new Set(gewaehlt()); if (n.has(id)) n.delete(id); else n.add(id); setGewaehlt(n); };
  const drucken = () => {
    // erst alles lesen, dann schließen – danach gibt es p nicht mehr (die Wahl hängt am Signal, das onZu leert)
    const art = p.art, lv = p.lv.id, ids = p.angebote.filter((a) => gewaehlt().has(a.id)).map((a) => a.id), ohne = p.angebote.filter((a) => !gewaehlt().has(a.id)).map((a) => `angebot:${a.id}`);
    p.onZu();
    if (art === 'preisspiegel') druckOeffnen('ava.preisspiegel', lv, undefined, undefined, ohne);
    else druckOeffnen('ava.angebot_lv', ids[0]!, ids);
  };
  return (
    <Dialog titel={p.art === 'preisspiegel' ? 'Preisspiegel drucken' : 'Angebots-LV drucken'} onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!gewaehlt().size} onClick={drucken}>Weiter zur Vorschau</button></>}>
      <p class="still-text">{p.art === 'preisspiegel' ? 'Diese Bieter:innen stehen im Preisspiegel nebeneinander:' : 'Für jede gewählte Bieter:in ihr LV mit den angebotenen Preisen – nacheinander in einem PDF:'}</p>
      <label class="haken-zeile"><input type="checkbox" checked={gewaehlt().size === p.angebote.length} onChange={(e) => setGewaehlt(new Set(e.currentTarget.checked ? p.angebote.map((a) => a.id) : []))} /> alle</label>
      <For each={p.angebote}>{(a) => <label class="haken-zeile"><input type="checkbox" checked={gewaehlt().has(a.id)} onChange={() => schalten(a.id)} /> {name(a.werte.bieter)}
        <Show when={a.werte.ausgeschlossen === true}> <span class="still-text">(ausgeschlossen)</span></Show></label>}</For>
    </Dialog>
  );
}
