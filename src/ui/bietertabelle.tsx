// Bieter:innen eines LV (wie im bisherigen Bauportal, ava-versand.js): je Firma eine kompakte Zeile – Klick auf ▸ klappt darunter
// die Einzelheiten auf: Ansprechperson und E-Mail-Adresse, Anrede, Stand mit „zugesagt bis“ bzw. Grund, Telefonnotizen (höchstens 10)
// mit „📞 angerufen“ und nächstem Anruf. Ein Baustein für „Versand & Rücklauf“ (ein LV) und „Nachverfolgen“ (alle LVs).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { RUECKMELDUNGEN } from '../module/ava/beipackzettel';
import { anredeFuer, personenAus, type Person } from '../module/ava/bieterversand';
import { nachfassenFaellig, ruecklaufVon, type Ruecklauf } from '../module/ava/rechnung';
import { Auswahlliste } from './baukasten/auswahlliste';
import { FeldEingabe } from './baukasten/feld';
import { zeigeMenue } from './baukasten/kontextmenue';
import { spaltenwahl } from './baukasten/spalten';
import { Spaltenfeld } from './baukasten/spaltenfeld';
import { Zeichen } from './baukasten/zeichen';
import { name, lvName } from './avadaten';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung } from './unterbau/api';
import { alsFensterOeffnen } from './baukasten/detailkarte';
import { loeschAssistent } from './baukasten/loeschassistent';
import { hinweis } from './unterbau/meldungen';
import { datumKurz as kurz, heuteIso, datumText } from '../kern/datum';
import { nummerUndName, projektNummer, projektTitel } from '../kern/werttext';
import { fokus } from './baukasten/fokus';

export const heute = heuteIso;
const jetzt = () => { const d = new Date(); return `${d.toLocaleDateString('sv')}T${d.toTimeString().slice(0, 5)}`; };
export const datum = (w: unknown) => (w ? new Date(String(w).slice(0, 10)).toLocaleDateString('de-DE') : '–');
const zeitText = (w: unknown) => { const s = String(w ?? ''); return s ? `${datumText(s)}${s.length > 10 ? ` ${s.slice(11, 16)}` : ''}` : ''; };
export const STAND_RUECKLAUF: Record<Ruecklauf, string> = { abgegeben: 'abgegeben', will_abgeben: 'will abgeben', gibt_nicht_ab: 'gibt nicht ab', offen: 'offen' };
export const HOECHSTENS_NOTIZEN = 10;

/** Telefonnotizen einer Bieter:in, älteste zuerst. */
export const notizenVon = (a: Zeile) => [...lebendeMit('telefonnotiz', 'angebot', a.id)].sort((x, y) => String(x.werte.zeit ?? '').localeCompare(String(y.werte.zeit ?? '')));
/** Ansprechpersonen der Firma (Adressen, Kontaktwege „Ansprechpartner:in“). */
export const personenDer = (kontakt: string): Person[] => personenAus(lebendeMit('kontaktweg', 'kontakt', kontakt).map((w) => w.werte), String(sicht.kontakt?.[kontakt]?.werte.email ?? ''));
/** An wen die Mails an diese Bieter:in gehen: eigene Wahl, sonst die Adresse der Firma. */
export const adresseVon = (a: Zeile) => String(a.werte.an_email || sicht.kontakt?.[String(a.werte.bieter ?? '')]?.werte.email || '');
/** Anrede für die Mails an diese Bieter:in: eigene, sonst die der gewählten Ansprechperson, sonst „Damen und Herren“. */
export const anredeVonAngebot = (a: Zeile) => String(a.werte.anrede || '') || anredeFuer(personenDer(String(a.werte.bieter ?? '')).find((x) => x.name === a.werte.ansprechpartner));
/** Zuletzt: die jüngste Telefonnotiz (☎) oder Mail (✉) an diese Bieter:in. */
export function zuletztVon(a: Zeile): { weg: '☎' | '✉'; zeit: string } | null {
  const tel = notizenVon(a).at(-1)?.werte.zeit;
  const mails = lebende('nachricht').filter((n) => n.werte.quelle === `angebot|${a.id}`).map((n) => String(n.werte.verschickt_am || '')).filter(Boolean).sort();
  const mail = mails.at(-1) || (a.werte.angeschrieben ? String(a.werte.angeschrieben) : '');
  if (!tel && !mail) return null;
  return String(tel ?? '') > mail ? { weg: '☎', zeit: String(tel) } : { weg: '✉', zeit: mail };
}

const aendern = (a: Zeile, werte: Werte, titel: string) => ausfuehren({ objekt: 'angebot', art: 'aendern', objektId: a.id, werte }, `${name(a.werte.bieter)}: ${titel}`);
/** Telefonnotiz anlegen (höchstens 10 je Firma, wie bisher). */
export function notizAnlegen(a: Zeile, text: string): void {
  if (!text.trim()) return;
  if (notizenVon(a).length >= HOECHSTENS_NOTIZEN) { hinweis(`Höchstens ${HOECHSTENS_NOTIZEN} Telefonnotizen je Firma – eine ältere löschen.`, { art: 'fehler' }); return; }
  ausfuehren({ objekt: 'telefonnotiz', art: 'anlegen', objektId: neueKennung(), werte: { projekt: a.werte.projekt ?? null, angebot: a.id, zeit: jetzt(), wer: ich().name, text: text.trim() } }, `${name(a.werte.bieter)}: Telefonnotiz`);
}

/** Bieter:in aus dem LV nehmen: Angebot mit Preisen und Notizen in den Papierkorb – ein Rückgängig für alles. Schon angeschrieben:
 *  wie bisher auf Wunsch gleich eine Mail „Bitte nicht beachten“ (über den Mail-Dialog, gesendet wird erst dort).
 *  Mehrere Angebote (18.12.2026: Mülleimer im gemeinsamen Versand – die Firma aus allen gewählten LVs) gehen in einem Schritt. */
export function bieterEntfernen(e: MouseEvent, angebot: Zeile | Zeile[], bitteNichtBeachten: (a: Zeile) => void): void {
  const alle = Array.isArray(angebot) ? angebot : [angebot];
  if (!alle.length) return;
  const wer = name(alle[0]!.werte.bieter);
  // aus der Liste nehmen (Wunsch 18.12.2026): nur die Bieter:in – mit Angebot und Preisen in den Papierkorb, Rückgängig im Hinweis; den
  // Löschassistenten nur, wenn sie den Auftrag hat (dann hängen Nachträge und Rechnungen daran)
  const weg = () => {
    const beauftragt = alle.find((a) => a.werte.beauftragt === true);
    if (beauftragt) { loeschAssistent({ objekt: 'angebot', id: beauftragt.id }); return; }
    ausfuehrenMehrere(alle.map((a) => ({ objekt: 'angebot', art: 'loeschen' as const, objektId: a.id })), `${wer} aus der Bieterliste`);
    hinweis(`${wer} aus der Bieterliste genommen.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  const angeschrieben = alle.filter((a) => a.werte.angeschrieben);
  if (!angeschrieben.length) { weg(); return; }
  zeigeMenue(e, [{ titel: `Entfernen (angeschrieben am ${datum(angeschrieben[0]!.werte.angeschrieben)})`, gefahr: true, tun: weg },
    { titel: 'Entfernen und „Bitte nicht beachten“ senden …', gefahr: true, tun: () => { angeschrieben.forEach(bitteNichtBeachten); weg(); } }]);
}

/** Spaltenbreiten ab Werk (die Tabelle ist fest eingeteilt, damit jede Firma einzeilig bleibt und nichts waagerecht rollt) */
// Nachverfolgen ebenso fest (12.12.2026: ohne feste Breiten verteilte der Browser die Spalten bei jedem Wechsel des Stands neu – „Stand“ sprang,
// „zuletzt“ brach nach jedem Buchstaben um); dort teilen sich die Spalten den Platz nach Anteilen (28.12.2026: „die Bieter:in nimmt den Rest“ hieß
// auf einem Laptop neben der Karte rechts – kein Rest, die Firma war weg)
const BREITE: Record<string, string> = { bieter: '34%', an: '24%', stand: '9.5rem', zuletzt: '6rem', senden: '6rem', angeschrieben: '6.5rem', nachfassen: '9rem', eingang: '7rem', fragen: '7rem' };
const ANTEIL: Record<string, number> = { bieter: 27, an: 20, stand: 20, zuletzt: 12, angeschrieben: 13, nachfassen: 22, eingang: 15, projekt: 14, lv: 15, abgabe: 11, fragen: 11, tun: 19 };
const ANTEIL_SONST = 14;

/** angeklickte Bieter:in (Angebot) – rechts steht dann ihre Adresskarte (Versand & Rücklauf, Nachverfolgen; 12.12.2026) */
export const [vrGewaehlt, setVrGewaehlt] = createSignal<string | null>(null);

/** Spalten aus den Adressen, die die Tabellen des Versands zusätzlich zeigen können (Wunsch 16.12.2026). */
export const ADRESS_SPALTEN: [string, string][] = [['ansprechpartner', 'Ansprechpartner:in'], ['telefon', 'Telefon'], ['mobil', 'Mobil'], ['strasse', 'Straße, Nr.'], ['plz', 'PLZ'], ['ort', 'Ort'], ['gewerk', 'Gewerk'], ['web', 'Internet'], ['tags', 'Tags']];

export function BieterTabelle(p: { bieter: Zeile[]; mitLv?: boolean; /** Spalte Projekt (Nachverfolgen über alle Projekte, 09.12.2026) */ mitProjekt?: boolean; onLv?: (lv: string) => void; onEinzeln?: (a: Zeile) => void; onBitteNichtBeachten?: (a: Zeile) => void;
  onErinnern?: (a: Zeile) => void;   // Nachverfolgen: je Firma „📞 angerufen“ und „✉ erinnern“ (nur diese Firma)
  speicher?: string }): JSX.Element {
  const schreiben = () => darf('angebot', 'schreiben');
  const telefon = (a: Zeile) => { const k = sicht.kontakt?.[String(a.werte.bieter ?? '')]?.werte; return String(k?.telefon || k?.mobil || ''); };
  const [auf, setAuf] = createSignal<Set<string>>(new Set());
  const umschalten = (id: string) => setAuf((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Spalten wählen und ordnen (Baustein Spaltenwahl, Rechtsklick auf den Kopf) – Bieter:in bleibt immer
  type Sp = { name: string; titel: string; fest?: boolean; zelle: (a: Zeile) => JSX.Element };
  const SPALTEN: Sp[] = [
    // Projekt und LV in einer schmalen Spalte (Nachverfolgen über alle Projekte, 09.12.2026): „M-001 · 034“, voll im Tooltip, Klick öffnet den Versand
    ...(p.mitProjekt ? [{ name: 'projekt', titel: 'Projekt · LV', zelle: (a: Zeile) => { const l = sicht.lv?.[String(a.werte.lv)]?.werte, w = sicht.projekt?.[String(l?.projekt ?? '')]?.werte;
      return <button type="button" class="link-knopf" title={`${projektTitel(w)} · LV ${lvName(a.werte.lv)}`} onClick={() => p.onLv?.(String(a.werte.lv))}>{[projektNummer(w) || projektTitel(w), String(l?.nummer ?? '')].filter(Boolean).join(' · ')}</button>; } }] : []),
    ...(p.mitLv ? [{ name: 'lv', titel: 'LV', zelle: (a: Zeile) => <button type="button" class="link-knopf" onClick={() => p.onLv?.(String(a.werte.lv))}>{lvName(a.werte.lv)}</button> },
      { name: 'abgabe', titel: 'Abgabe', zelle: (a: Zeile) => <>{datum(sicht.lv?.[String(a.werte.lv)]?.werte.abgabe)}</> }] : []),
    { name: 'bieter', titel: 'Bieter:in · Telefon', fest: true, zelle: (a) => <>
      <span class="vr-name"><button type="button" class="vr-auf" aria-expanded={auf().has(a.id)} title="Einzelheiten: Ansprechperson, Anrede, Telefonnotizen" onClick={() => umschalten(a.id)}>{auf().has(a.id) ? '▾' : '▸'}</button>
        <span class="vr-firma"><span>{name(a.werte.bieter)}</span><Show when={telefon(a)}> · <a class="klein-text" href={`tel:${telefon(a).replace(/[^+\d]/g, '')}`}>{telefon(a)}</a></Show></span>
        <Show when={!p.mitLv && !p.onErinnern && darf('angebot', 'loeschen')}><button type="button" class="knopf klein still vr-weg" title="Aus der Bieterliste nehmen – mit Angebot und Preisen in den Papierkorb (in den Adressen bleibt die Firma)" aria-label={`${name(a.werte.bieter)} entfernen`}
          onClick={(e) => bieterEntfernen(e, a, (x) => p.onBitteNichtBeachten?.(x))}><Zeichen name="loeschen" groesse={14} /></button></Show></span></> },
    { name: 'an', titel: 'An', zelle: (a) => <Show when={adresseVon(a)} fallback={<span class="gefahr-text klein-text">keine E-Mail</span>}><span class="klein-text vr-kurz" title={adresseVon(a)}>{adresseVon(a)}</span></Show> },
    { name: 'angeschrieben', titel: 'ange­schrieben', zelle: (a) => <>{datum(a.werte.angeschrieben)}</> },
    // änderbar, auch „abgegeben“ lässt sich zurücknehmen (Wunsch 04.12.2026) – die Rückmeldung gilt dann wieder, der Eingang ist weg
    { name: 'stand', titel: 'Stand', zelle: (a) => { const st = ruecklaufVon(a); return <><Show when={schreiben()} fallback={<b class={`vr-${st}`}>{STAND_RUECKLAUF[st]}</b>}>
      <Auswahlliste titel={`Rückmeldung ${name(a.werte.bieter)}`} wert={st === 'abgegeben' ? 'abgegeben' : String(a.werte.rueckmeldung || 'offen')} optionen={[...RUECKMELDUNGEN, { wert: 'abgegeben', titel: STAND_RUECKLAUF.abgegeben }]}
        onWert={(w) => (w === 'abgegeben' ? aendern(a, { eingang: heute() }, 'Angebot eingegangen') : aendern(a, { rueckmeldung: w, eingang: null }, st === 'abgegeben' ? 'Abgabe zurückgenommen' : 'Rückmeldung'))} /></Show>
      <Show when={st === 'will_abgeben' && a.werte.zusage_bis}><small> bis {kurz(a.werte.zusage_bis)}</small></Show></>; } },
    // Bieterfragen (Entscheidung 10.12.2026): keine eigene Seite – sie stehen hier bei der Bieter:in (dazu das To-do je LV); ein Klick öffnet die Frage
    // mit dem Feld für die Antwort, die über Versand → „Bieterfragen beantworten“ an alle geht
    { name: 'fragen', titel: 'Fragen', zelle: (a) => { const f = [...lebendeMit('bieterfrage', 'angebot', a.id)].sort((x, y) => String(y.werte.eingang ?? '').localeCompare(String(x.werte.eingang ?? '')));
      const offen = f.filter((x) => !String(x.werte.antwort ?? '').trim()).length;
      // Frage vom Büro eintragen (Entscheidung 11.12.2026, z. B. nach einem Anruf – seit die eigene Seite weg ist, ging das nicht mehr):
      // legt die Frage bei dieser Bieter:in an und öffnet sie zum Schreiben
      const neu = () => { const id = neueKennung();
        ausfuehren({ objekt: 'bieterfrage', art: 'anlegen', objektId: id, werte: { projekt: a.werte.projekt ?? null, lv: a.werte.lv ?? null, angebot: a.id, eingang: heute(), frage: 'Frage am Telefon – hier eintragen' } }, 'Bieterfrage eintragen');
        alsFensterOeffnen(modell('bieterfrage'), id); };
      const plus = () => <Show when={darf('bieterfrage', 'schreiben')}><button type="button" class="knopf klein still" title="Frage dieser Bieter:in eintragen (z. B. nach einem Anruf)" aria-label={`Frage eintragen: ${name(a.werte.bieter)}`} onClick={neu}>＋</button></Show>;
      return <Show when={f.length} fallback={<><span class="still-text">–</span>{plus()}</>}>
        <button type="button" class="link-knopf" classList={{ 'gefahr-text': offen > 0 }} title={f.map((x) => `${String(x.werte.frage ?? '')}${x.werte.antwort ? `\n→ ${String(x.werte.antwort)}` : '\n→ noch nicht beantwortet'}`).join('\n\n')}
          onClick={() => alsFensterOeffnen(modell('bieterfrage'), (offen ? f.find((x) => !String(x.werte.antwort ?? '').trim()) : f[0])!.id)}>{f.length} {f.length === 1 ? 'Frage' : 'Fragen'}{offen ? ` · ${offen} offen` : ''}</button>{plus()}</Show>; } },
    { name: 'zuletzt', titel: 'zuletzt', zelle: (a) => { const z = zuletztVon(a); return <>{z ? `${z.weg} ${kurz(z.zeit)}` : '–'}</>; } },
    { name: 'nachfassen', titel: 'nächster Anruf', zelle: (a) => { const st = ruecklaufVon(a); return <Show when={schreiben() && st !== 'abgegeben' && st !== 'gibt_nicht_ab'} fallback={<>{a.werte.nachfassen ? datum(a.werte.nachfassen) : ''}</>}>
      <FeldEingabe feld={{ name: 'nachfassen', titel: '', art: 'datum' }} wert={a.werte.nachfassen ?? null} onWert={(w) => aendern(a, { nachfassen: w || null }, 'Nächster Anruf')} />
      <Show when={nachfassenFaellig(a, heute())}><small class="gefahr-text"> fällig</small></Show></Show>; } },
    { name: 'eingang', titel: 'Angebot', zelle: (a) => <Show when={a.werte.eingang} fallback={<Show when={schreiben() && ruecklaufVon(a) !== 'gibt_nicht_ab'}><button type="button" class="knopf klein" onClick={() => aendern(a, { eingang: heute() }, 'Angebot eingegangen')}>eingegangen</button></Show>}>
      {datum(a.werte.eingang)}</Show> },
    // weitere Spalten aus den Adressen (16.12.2026) – ab Werk aus, über die Spaltenwahl
    ...ADRESS_SPALTEN.map(([n, t]): Sp => ({ name: `k_${n}`, titel: t, zelle: (a) => { const v = sicht.kontakt?.[String(a.werte.bieter ?? '')]?.werte[n]; return <span class="klein-text">{v == null ? '' : String(v)}</span>; } })),
    // Versand: je Firma senden bzw. erneut senden (Wunsch 06.12.2026) – Mail-Dialog nur für diese Firma, gesendet wird erst dort
    ...(p.onEinzeln && !p.onErinnern ? [{ name: 'senden', titel: '', zelle: (a: Zeile) => <Show when={darf('nachricht', 'schreiben') && adresseVon(a).includes('@') && ruecklaufVon(a) !== 'gibt_nicht_ab'}>
      <button type="button" class="knopf klein" title={a.werte.angeschrieben ? 'Die Anfrage noch einmal an diese Firma – im Mail-Dialog, gesendet wird erst dort' : 'Anfrage nur an diese Firma – im Mail-Dialog, gesendet wird erst dort'}
        onClick={() => p.onEinzeln!(a)}>{a.werte.angeschrieben ? '✉ erneut' : '✉ senden'}</button></Show> }] : []),
    ...(p.onErinnern ? [{ name: 'tun', titel: '', zelle: (a: Zeile) => <Show when={schreiben() && ruecklaufVon(a) !== 'abgegeben' && ruecklaufVon(a) !== 'gibt_nicht_ab'}><span class="vr-tun">
      <Show when={darf('telefonnotiz', 'schreiben')}><button type="button" class="knopf klein" title="Telefonnotiz „angerufen“ mit jetzt" onClick={() => notizAnlegen(a, 'angerufen')}>📞 angerufen</button></Show>
      <Show when={a.werte.angeschrieben && darf('nachricht', 'schreiben')}><button type="button" class="knopf klein" title="Erinnerung nur an diese Firma – im Mail-Dialog, gesendet wird erst dort" onClick={() => p.onErinnern!(a)}>✉ erinnern</button></Show></span></Show> }] : []),
  ];
  // ab Werk wie bisher: Versand – Firma, An, Stand, zuletzt; Nachverfolgen – Projekt, LV, Firma, Stand, zuletzt, nächster Anruf, angerufen/erinnern (der Rest in der Spaltenwahl)
  // Nachverfolgen (09.12.2026): dazu „Projekt · LV“ – Abgabe steht schon in der Zeile des LV
  const abWerk = (n: string) => !n.startsWith('k_') && (p.onErinnern ? ['projekt', 'bieter', 'stand', 'zuletzt', 'nachfassen', 'fragen', 'tun'].includes(n) : p.mitLv ? n !== 'an' : ['bieter', 'an', 'stand', 'zuletzt', 'fragen', 'senden'].includes(n));
  const spw = spaltenwahl(p.speicher ?? (p.mitLv ? 'bp_spalten_nachverfolgen2' : 'bp_spalten_versand3'), SPALTEN.map((x) => ({ name: x.name, titel: x.titel.replace('­', ''), inListe: abWerk(x.name), fest: x.fest })));
  const [feld, setFeld] = createSignal<{ x: number; y: number } | null>(null);
  const sichtbar = () => spw.sichtbare().map((x) => SPALTEN.find((y) => y.name === x.name)!);
  let tab!: HTMLTableElement;
  const nachverfolgen = !!p.mitLv || !!p.onErinnern;
  const anteil = (n: string) => ANTEIL[n] ?? ANTEIL_SONST;
  const anteile = createMemo(() => sichtbar().reduce((summe, x) => summe + anteil(x.name), 0));
  const breite = (n: string) => (nachverfolgen ? `${(100 * anteil(n)) / anteile()}%` : BREITE[n]);
  return (
    <div class="ps-rollen">
      <table class="preisspiegel versand vr-fest" classList={{ 'vr-kompakt': nachverfolgen }} ref={tab} style={spw.tabellenStil()}>
        <thead><tr title="Rechtsklick: Spalten wählen und ordnen" onContextMenu={(e) => { e.preventDefault(); setFeld({ x: e.clientX, y: e.clientY }); }}>
          <For each={sichtbar()}>{(x) => <th style={{ width: spw.kopfBreite(x.name, breite(x.name)) }} {...spw.ziehbar(x.name)}>{x.titel}<i class="griff" {...spw.griff(x.name, { vorher: () => spw.festhaltenAus(tab), passend: () => spw.passendAus(tab) })} /></th>}</For></tr></thead>
        <tbody>
          <For each={p.bieter}>{(a) => (<>
            <tr classList={{ 'vr-faellig': nachfassenFaellig(a, heute()), 'vr-ab': ruecklaufVon(a) === 'gibt_nicht_ab', 'vr-offen': auf().has(a.id), gewaehlt: vrGewaehlt() === a.id }}
              onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a, input, select, textarea, .auswahlliste')) setVrGewaehlt(a.id); }}>
              <For each={sichtbar()}>{(x) => <td class={`vr-sp-${x.name}`}>{x.zelle(a)}</td>}</For>
            </tr>
            <Show when={auf().has(a.id)}><tr class="vr-det"><td colSpan={sichtbar().length}><BieterEinzelheiten a={a} onEinzeln={p.onEinzeln} /></td></tr></Show>
          </>)}</For>
        </tbody>
      </table>
      <Show when={feld()}>{(o) => <Spaltenfeld spalten={spw} ort={o()} onZu={() => setFeld(null)} />}</Show>
    </div>
  );
}

/** Aufgeklappt (wie bisher): An wen, Anrede, Stand mit „zugesagt bis“ / Grund, Telefonnotizen mit „angerufen“ und nächstem Anruf. */
function BieterEinzelheiten(p: { a: Zeile; onEinzeln?: (a: Zeile) => void }): JSX.Element {
  const a = () => p.a, kontakt = () => String(a().werte.bieter ?? '');
  const schreiben = () => darf('angebot', 'schreiben');
  const personen = () => personenDer(kontakt());
  const firmaMail = () => String(sicht.kontakt?.[kontakt()]?.werte.email ?? '');
  const mails = () => [...new Set([firmaMail(), ...lebende('kontaktweg').filter((w) => w.werte.kontakt === kontakt() && w.werte.art === 'email').map((w) => String(w.werte.wert ?? '')), ...personen().map((x) => x.email)].filter((m) => m.includes('@')))];
  const person = (n: string) => {
    const x = personen().find((y) => y.name === n);
    aendern(a(), { ansprechpartner: n, an_email: x && x.email !== firmaMail() ? x.email : '', anrede: '' }, 'Ansprechperson');
  };
  const st = () => ruecklaufVon(a()), fertig = () => st() === 'abgegeben' || st() === 'gibt_nicht_ab';
  // wie bisher: dieselbe Firma auch für ein anderes LV des Projekts anfragen (das noch nicht vergeben ist und sie noch nicht hat)
  const andereLvs = () => { const hat = new Set(lebende('angebot').filter((x) => x.werte.bieter === kontakt()).map((x) => String(x.werte.lv)));
    return lebende('lv').filter((l) => l.werte.projekt === a().werte.projekt && !hat.has(l.id) && !['vergeben', 'aufgehoben'].includes(String(l.werte.status ?? '')) && !l.werte.archiviert)
      .map((l) => ({ wert: l.id, titel: `LV ${nummerUndName(l.werte)}` })); };
  const notizen = () => notizenVon(a());
  let eingabe!: HTMLInputElement;
  const [inArbeit, setInArbeit] = createSignal<string | null>(null);
  return (
    <div class="vr-einzel">
      <div class="vr-einzel-an">
        <Show when={mails().length} fallback={<span class="gefahr-text">keine E-Mail-Adresse in den Adressen</span>}>
          {/* Felder über den Baustein FeldEingabe mit Stellschraube innen (19.12.2026, vorher eigenes Markup mit CSS von außen) */}
          <FeldEingabe innen feld={{ name: 'ansprechpartner', titel: 'Ansprechperson', art: 'auswahl', alsListe: true,
            optionen: [{ wert: '', titel: 'Firma allgemein' }, ...personen().map((x) => ({ wert: x.name, titel: [x.name, x.funktion].filter(Boolean).join(' · ') }))] }}
            gesperrt={!schreiben()} wert={String(a().werte.ansprechpartner ?? '')} onWert={(w) => person(String(w ?? ''))} />
          <FeldEingabe innen feld={{ name: 'an_email', titel: 'An', art: 'auswahl', alsListe: true, optionen: mails().map((m) => ({ wert: m, titel: m })) }}
            gesperrt={!schreiben()} wert={adresseVon(a())} onWert={(w) => aendern(a(), { an_email: w === firmaMail() ? '' : String(w ?? '') }, 'E-Mail-Adresse')} />
        </Show>
        <FeldEingabe innen feld={{ name: 'anrede', titel: 'Anrede', art: 'text' }} platzhalter={anredeVonAngebot({ ...a(), werte: { ...a().werte, anrede: '' } })}
          gesperrt={!schreiben()} wert={String(a().werte.anrede ?? '')} onWert={(w) => aendern(a(), { anrede: String(w ?? '').trim() }, 'Anrede')} />
        <Show when={andereLvs().length && darf('angebot', 'schreiben')}>
          <FeldEingabe innen feld={{ name: 'auch_lv', titel: 'Auch anfragen für', art: 'auswahl', alsListe: true, optionen: andereLvs() }} platzhalter="weiteres LV wählen …" wert={null}
            onWert={(w) => { if (!w) return; ausfuehren({ objekt: 'angebot', art: 'anlegen', objektId: neueKennung(), werte: { projekt: a().werte.projekt ?? null, lv: String(w), bieter: kontakt() } }, `${name(kontakt())} auch für ein weiteres LV`);
              hinweis(`${name(kontakt())} steht jetzt auch bei ${andereLvs().find((x) => x.wert === w)?.titel ?? 'dem LV'} – angeschrieben wird dort.`); }} />
        </Show>
        <p class="still-text klein-text">{a().werte.angeschrieben ? `angeschrieben am ${datum(a().werte.angeschrieben)}` : 'noch nicht angeschrieben'}
          </p>
      </div>
      <div class="vr-einzel-stand">
        <Show when={st() === 'will_abgeben'}><FeldEingabe feld={{ name: 'zusage_bis', titel: 'Abgabe zugesagt bis', art: 'datum' }} gesperrt={!schreiben()} wert={a().werte.zusage_bis ?? null} onWert={(w) => aendern(a(), { zusage_bis: w || null }, 'zugesagt bis')} /></Show>
        <Show when={st() === 'gibt_nicht_ab'}><FeldEingabe feld={{ name: 'absage_grund', titel: 'Grund der Absage', art: 'text', vorschlagen: true }} objekt="angebot" gesperrt={!schreiben()} wert={a().werte.absage_grund ?? ''} onWert={(w) => aendern(a(), { absage_grund: w }, 'Grund der Absage')} /></Show>
        <Show when={st() === 'abgegeben'}><p class="still-text klein-text">Angebot eingegangen am {datum(a().werte.eingang)} – Preise unter „Angebote & Preisspiegel“.</p></Show>
      </div>
      <div class="vr-notizen" aria-label="Telefonnotizen">
        {/* per Klick änderbar (Wunsch 12.12.2026 – keine Dokumentationspflicht): Enter oder Verlassen speichert, Esc verwirft */}
        <For each={notizen()}>{(n, i) => <div class="vr-notiz"><i>{i() + 1}</i><span class="vr-zeit">{zeitText(n.werte.zeit)}</span>
          <Show when={inArbeit() === n.id} fallback={<span class="vr-notiz-text" classList={{ aenderbar: darf('telefonnotiz', 'schreiben') }} title={darf('telefonnotiz', 'schreiben') ? 'Klicken zum Ändern' : undefined}
            onClick={() => { if (darf('telefonnotiz', 'schreiben')) setInArbeit(n.id); }}>{String(n.werte.text ?? '')}<Show when={n.werte.wer}><small> · {String(n.werte.wer)}</small></Show></span>}>
            <input class="vr-notiz-feld" value={String(n.werte.text ?? '')} aria-label="Telefonnotiz ändern" ref={fokus}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.currentTarget.value = String(n.werte.text ?? ''); e.currentTarget.blur(); } }}
              onBlur={(e) => { const t = e.currentTarget.value.trim(); setInArbeit(null); if (t && t !== String(n.werte.text ?? '')) ausfuehren({ objekt: 'telefonnotiz', art: 'aendern', objektId: n.id, werte: { text: t } }, 'Telefonnotiz ändern'); }} />
          </Show>
          <Show when={darf('telefonnotiz', 'loeschen')}><button type="button" class="knopf klein still" aria-label="Notiz löschen" onClick={() => ausfuehren({ objekt: 'telefonnotiz', art: 'loeschen', objektId: n.id }, 'Telefonnotiz löschen')}>✕</button></Show></div>}</For>
        <Show when={a().werte.nachfassen && !fertig()}><div class="vr-notiz naechst"><i>↻</i><span class="vr-zeit">{datum(a().werte.nachfassen)}</span><span>wieder anrufen</span></div></Show>
        <Show when={!fertig() && darf('telefonnotiz', 'schreiben')}>
          <Show when={notizen().length < HOECHSTENS_NOTIZEN} fallback={<small class="still-text">{HOECHSTENS_NOTIZEN} von {HOECHSTENS_NOTIZEN} Notizen</small>}>
            <div class="reihe vr-notiz-neu">
              <div class="feld"><input ref={eingabe} placeholder="Telefonnotiz … (Enter)" aria-label="Telefonnotiz" onKeyDown={(e) => { if (e.key === 'Enter') { notizAnlegen(a(), e.currentTarget.value); e.currentTarget.value = ''; } }} /></div>
              <button type="button" class="knopf klein" title="Notiz „angerufen“ mit jetzt anlegen" onClick={() => { notizAnlegen(a(), eingabe.value.trim() || "angerufen"); eingabe.value = ""; }}>📞 angerufen</button>
              <FeldEingabe klein feld={{ name: 'nachfassen', titel: 'nächster Anruf', art: 'datum' }} wert={a().werte.nachfassen ?? null} onWert={(w) => aendern(a(), { nachfassen: w || null }, 'Nächster Anruf')} />
            </div>
          </Show>
        </Show>
      </div>
    </div>
  );
}

/** „Antwort an“ unter der Antwort einer Bieterfrage (16.12.2026): Pulldown mit Häkchen – „Alle Bieter:innen“ (Vorgabe) oder einzelne,
 *  die Fragende zuerst. Leer heißt alle; der Lauf „Bieterfragen beantworten“ schickt jeder Bieter:in nur die Antworten an sie. */
export function AntwortAn(p: { z: Zeile }): JSX.Element {
  const ALLE = '*';
  const gewaehlt = () => String(p.z.werte.antwort_an ?? '').split(',').filter(Boolean);
  const bieter = () => [...lebendeMit('angebot', 'lv', p.z.werte.lv)].filter((a) => a.werte.angeschrieben || a.id === p.z.werte.angebot)
    .sort((a, b) => Number(b.id === p.z.werte.angebot) - Number(a.id === p.z.werte.angebot) || name(a.werte.bieter).localeCompare(name(b.werte.bieter), 'de'));
  const setzen = (l: string[]) => ausfuehren({ objekt: 'bieterfrage', art: 'aendern', objektId: p.z.id, werte: { antwort_an: l.join(',') || null } }, 'Antwort an');
  const MEHR = '+';   // angezeigt, wenn mehrere einzelne gewählt sind (wie die Projektwahl in Nachverfolgen)
  const wert = () => (!gewaehlt().length ? ALLE : gewaehlt().length === 1 ? gewaehlt()[0]! : MEHR);
  return <div class="feld"><label>Antwort an</label>
    <Auswahlliste titel="Antwort an" wert={wert()} gesperrt={!darf('bieterfrage', 'schreiben')}
      optionen={[{ wert: ALLE, titel: 'Alle Bieter:innen' }, ...(gewaehlt().length > 1 ? [{ wert: MEHR, titel: `${gewaehlt().length} Bieter:innen` }] : []),
        ...bieter().map((a) => ({ wert: a.id, titel: `${name(a.werte.bieter)}${a.id === p.z.werte.angebot ? ' (hat gefragt)' : ''}` }))]}
      haken={{ titel: 'Antwort an', an: (w) => (w === ALLE ? !gewaehlt().length : gewaehlt().includes(w)),
        onHaken: (w, an) => setzen(w === ALLE || w === MEHR ? [] : an ? [...gewaehlt(), w] : gewaehlt().filter((x) => x !== w)) }}
      onWert={(w) => { if (w !== MEHR) setzen(!w || w === ALLE ? [] : [String(w)]); }} /></div>;
}
