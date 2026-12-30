// Baustein „KI“: ein Fenster für alle langen Textfelder (der Baustein „Feld“ ruft es auf) und die Einrichtung
// einer Anbindung in der Verwaltung. Die KI schlägt nur vor – übernommen wird erst nach Bestätigung.
import { merkmalSetzen, type Werte } from '../../kern/modell';
import { vomServer } from '../unterbau/vomserver';
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { ausfuehren, sicht } from '../unterbau/abgleich';
import { ruf } from '../unterbau/api';
import { Dialog } from './dialog';
import { FormularDialog } from './formular';
import { hinweis } from '../unterbau/meldungen';
import { holen, holen as aus, merken } from '../unterbau/speicher';
import { geld as eur } from '../../kern/werttext';
import { pruefzeile } from './pruefzeile';
import { FeldEingabe } from './feld';
import { datumText } from '../../kern/datum';
import type { Netzfund } from '../../kern/preisrecherche';

/** Eingeschaltete Anbindungen, die der Benutzer sehen darf – die KI im Büro zuerst. Mit Projekt: ohne externe, wenn das Projekt sie
 *  ausschließt („Keine externe KI“, Vorgabe der Bauherrschaft – der KI-Ausgang lehnt sie dann ohnehin ab). */
export const externAus = (projekt?: string) => !!projekt && sicht.projekt?.[projekt]?.werte.ki_extern_aus === true;
export const kiAnbindungen = (projekt?: string): Zeile[] => Object.values(sicht.ki_anbindung ?? {}).filter((z) => !z.geloescht && z.werte.aktiv === true && z.werte.modell
  && (z.werte.art === 'ollama' || !externAus(projekt)))
  .sort((a, b) => Number(b.werte.art === 'ollama') - Number(a.werte.art === 'ollama') || String(a.werte.name).localeCompare(String(b.werte.name), 'de'));
// Felder mit nurMit „ki_extern“ (z. B. „Keine externe KI“ am Projekt) gibt es erst, wenn eine externe KI eingerichtet ist
merkmalSetzen('ki_extern', () => kiAnbindungen().some((z) => z.werte.art !== 'ollama'));

// ---------- KI-Modus (Wunsch 20.12.2026): jede Person schaltet die KI in der Kopfleiste an oder aus – gemerkt je Gerät. Hat die
// Verwaltung alle Anbindungen ausgeschaltet, ist der Schalter weg und nichts fragt die KI. Alle Stellen gehen über kiAn()/kiFragen().
const MODUS = 'bp_ki_modus';
const [modus, setModus] = createSignal(holen<boolean>(MODUS, true));
/** Ist die KI für diese Person da? Eingeschaltet in der Verwaltung UND im eigenen Schalter (mit Projekt: unter dessen Vorgabe). */
export const kiDa = (projekt?: string) => kiAnbindungen(projekt).length > 0;
export const kiAn = (projekt?: string) => modus() && kiDa(projekt);
export const kiModus = modus;
export const kiModusSetzen = (an: boolean) => { setModus(an); merken(MODUS, an); };
/** Die KI, die diese Person gewählt hat (im KI-Fenster gemerkt) – sonst die erste (die im Büro zuerst). */
export const kiGewaehlt = (projekt?: string): Zeile | undefined => { const L = kiAnbindungen(projekt), g = holen<{ anbindung?: string }>(MERKER, {}).anbindung; return L.find((z) => z.id === g) ?? L[0]; };
/** Die eine Stelle, an der die Oberfläche die KI fragt: Aufgabe und Text zum KI-Ausgang, Antwort als Vorschlag. Mit json: geparst.
 *  Ist die KI aus, kommt null – die Stelle macht dann ohne KI weiter. Fehler stehen als Hinweis, nie als Absturz. */
export async function kiFragen(aufgabe: string, text: string, o: { projekt?: string; anbindung?: string; still?: boolean } = {}): Promise<string | null> {
  if (!kiAn(o.projekt)) return null;
  try { return (await kiFrage(aufgabe, text, { projekte: o.projekt ? [o.projekt] : [], anbindung: o.anbindung })).vorschlag; }
  catch (e) { if (!o.still) hinweis((e as Error).message, { art: 'fehler' }); return null; }
}
export interface KiAntwort { vorschlag: string; extern: boolean; ersetzt: number; euro: number; quellen?: { url: string; titel: string; stelle: string }[]; vorschlaege?: string }
/** Dieselbe Frage mit allem, was der KI-Ausgang dazu sagt (Quellen, Kosten); Fehler wirft sie. projekte: alle, aus denen etwas im Text steht. */
export async function kiFrage(aufgabe: string, text: string, o: { projekte?: string[]; anbindung?: string } = {}): Promise<KiAntwort> {
  const a = o.anbindung ? sicht.ki_anbindung?.[o.anbindung] : kiGewaehlt(o.projekte?.find(externAus) ?? o.projekte?.[0]);
  if (!a) throw new Error('Dafür ist keine KI eingeschaltet.');
  return ruf<KiAntwort>('/api/ki/text', { anbindung: a.id, aufgabe, text, projekte: o.projekte ?? [] });
}
/** Gewerk (VOB/C) zu Positionstexten – Vorbelegung für LVs und Angebote aus einer Datei; null ohne KI oder ohne sicheren Treffer (20.12.2026). */
export async function kiGewerk(kurztexte: string[], projekt?: string): Promise<string | null> {
  const G = Object.values(sicht.gewerk ?? {}).filter((g) => !g.geloescht && g.werte.norm);
  if (!G.length || !kurztexte.length || !kiAn(projekt)) return null;
  const text = [...G.map((g) => `${String(g.werte.norm).replace(/^ATV DIN 18/, '')}: ${String(g.werte.name)}`), '', 'Positionen:', ...kurztexte.slice(0, 40)].join('\n');
  const j = await kiFragenJson<{ gewerk?: string; p?: number }>('gewerk_raten', text, { projekt, still: true });
  if (!j?.gewerk || Number(j.p) < 0.6) return null;
  return G.find((g) => String(g.werte.norm).replace(/^ATV DIN 18/, '') === String(j.gewerk))?.id ?? null;
}
/** Eine Antwort, die nur aus JSON bestehen soll – mancher Anbieter setzt sie in einen Codeblock. Wirft, wenn sie nicht lesbar ist. */
export const kiJson = <T,>(text: string): T => JSON.parse(text.replace(/^```(?:json)?\s*|```\s*$/g, '').trim()) as T;
export async function kiFragenJson<T>(aufgabe: string, text: string, o: { projekt?: string; anbindung?: string; still?: boolean } = {}): Promise<T | null> {
  const t = await kiFragen(aufgabe, text, o); if (t == null) return null;
  try { return kiJson<T>(t); }
  catch { if (!o.still) hinweis('Die Antwort der KI war nicht lesbar – bitte noch einmal versuchen.', { art: 'fehler' }); return null; }
}

/** Die KI, die für diese Person im Internet suchen kann: die gewählte, wenn sie außerhalb des Büros läuft, sonst die erste von dort – die im Büro kann es nicht. */
export const kiFuersNetz = (projekt?: string): Zeile | undefined => { const da = kiAnbindungen(projekt).filter((z) => z.werte.art !== 'ollama'); return da.find((z) => z.id === kiGewaehlt(projekt)?.id) ?? da[0]; };
/** Fundstellen einer Netzsuche mit Datum – überall, wo eine Antwort aus dem Internet steht. */
export function Netzquellen(p: { netz: Netzfund }): JSX.Element {
  return (
    <div class="netzquellen klein-text">
      <span class="still-text">Aus dem Internet, {datumText(p.netz.am)}:</span>
      <ul><For each={p.netz.quellen.filter((q) => /^https?:\/\//.test(q.url))}>{(q) => <li><a href={q.url} target="_blank" rel="noopener noreferrer" title={q.stelle || q.url}>{q.titel || q.url}</a></li>}</For></ul>
      <Show when={p.netz.vorschlaege}>{(h) => <iframe title="Suchvorschläge von Google" sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc={`<base target="_blank">${h()}`} />}</Show>
    </div>
  );
}

interface Auftrag { titel: string; text: string; projekt?: string /* Projekt des Eintrags (Keine externe KI) */; aufgaben?: string[] /* Stellschraube „ki“ des Felds: nur diese Aufgaben */; onUebernehmen: (text: string) => void }
const [auftrag, setAuftrag] = createSignal<Auftrag | null>(null);
export const kiOeffnen = (a: Auftrag) => setAuftrag(a);
/** Was eine App zu einem langen Text noch weiß und der KI als Grundlage mitgibt (z. B. die Schichten des Gebäudemodells zum Langtext einer LV-Position) –
 *  angemeldet je Objekt und Feld, gerechnet erst beim Klick; leer: nichts dazu. */
const GRUNDLAGEN = new Map<string, (werte: Werte) => string>();
export const kiGrundlageAnmelden = (objekt: string, feld: string, aus: (werte: Werte) => string) => void GRUNDLAGEN.set(`${objekt}.${feld}`, aus);
export const kiGrundlage = (objekt: string | undefined, feld: string, werte: Werte | undefined): string => (objekt && werte ? GRUNDLAGEN.get(`${objekt}.${feld}`)?.(werte) ?? '' : '');
const MERKER = 'bp_ki';
const [aufgaben] = vomServer(() => (auftrag() ? true : undefined), () => ruf<{ wert: string; titel: string; eigen?: boolean }[]>('/api/ki/aufgaben'), [] as { wert: string; titel: string; eigen?: boolean }[]);

function KiTextFenster(p: { auftrag: Auftrag }) {
  const zu = () => setAuftrag(null);
  const gemerkt = aus<{ anbindung?: string; aufgabe?: string }>(MERKER, {});
  const [anbindung, setAnbindung] = createSignal(kiAnbindungen(p.auftrag.projekt).find((z) => z.id === gemerkt.anbindung)?.id ?? kiAnbindungen(p.auftrag.projekt)[0]?.id ?? '');
  // Aufgaben des Felds (z. B. Langtext kurz · mittel · lang), sonst die allgemeinen
  const wahl = () => (aufgaben() ?? []).filter((a) => (p.auftrag.aufgaben ? p.auftrag.aufgaben.includes(a.wert) : !a.eigen));
  const [aufgabe, setAufgabe] = createSignal(p.auftrag.aufgaben ? (p.auftrag.aufgaben.includes(gemerkt.aufgabe ?? '') ? gemerkt.aufgabe! : p.auftrag.aufgaben[0]!) : gemerkt.aufgabe && !gemerkt.aufgabe.startsWith('langtext') ? gemerkt.aufgabe : 'ausformulieren');
  const [lage, setLage] = createSignal<{ art: 'bereit' } | { art: 'laeuft' } | { art: 'vorschlag'; ersetzt: number; extern: boolean } | { art: 'fehler'; text: string }>({ art: 'bereit' });
  const [vorschlag, setVorschlag] = createSignal('');
  const extern = () => sicht.ki_anbindung?.[anbindung()]?.werte.art !== 'ollama';
  const holen = async () => {
    merken(MERKER, { anbindung: anbindung(), aufgabe: aufgabe() });
    setLage({ art: 'laeuft' });
    try {
      const r = await ruf<{ vorschlag: string; extern: boolean; ersetzt: number }>('/api/ki/text', { anbindung: anbindung(), aufgabe: aufgabe(), text: p.auftrag.text, projekt: p.auftrag.projekt });
      setVorschlag(r.vorschlag); setLage({ art: 'vorschlag', ersetzt: r.ersetzt, extern: r.extern });
    } catch (e) { setLage({ art: 'fehler', text: (e as Error).message }); }
  };
  return (
    <Dialog titel={`KI – ${p.auftrag.titel}`} breit onAbbrechen={lage().art === 'laeuft' ? undefined : zu}
      knoepfe={<>
        <button class="knopf" disabled={lage().art === 'laeuft'} onClick={zu}>Abbrechen</button>
        <button class="knopf" classList={{ haupt: lage().art !== 'vorschlag' }} disabled={lage().art === 'laeuft' || !anbindung() || !p.auftrag.text.trim()} onClick={holen}>{lage().art === 'vorschlag' ? 'Neuer Vorschlag' : lage().art === 'laeuft' ? 'Die KI schreibt …' : 'Vorschlag holen'}</button>
        <Show when={lage().art === 'vorschlag'}><button class="knopf haupt" disabled={!vorschlag().trim()} onClick={() => { p.auftrag.onUebernehmen(vorschlag().trim()); zu(); }}>Übernehmen</button></Show>
      </>}>
      <Show when={p.auftrag.text.trim()} fallback={<p class="still-text">In diesem Feld steht noch nichts. Schreib ein paar Stichworte hinein – die KI macht daraus einen Text.</p>}>
        <FeldEingabe feld={{ name: 'aufgabe', titel: 'Was soll die KI tun?', art: 'auswahl', alsKnoepfe: true, optionen: wahl() }} wert={aufgabe()} onWert={(w) => setAufgabe(String(w))} />
        <Show when={kiAnbindungen(p.auftrag.projekt).length > 1}>
          <FeldEingabe feld={{ name: 'anbindung', titel: 'Welche KI?', art: 'auswahl', alsKnoepfe: true, optionen: kiAnbindungen(p.auftrag.projekt).map((z) => ({ wert: z.id, titel: String(z.werte.name) })) }} wert={anbindung()} onWert={(w) => setAnbindung(String(w))} />
        </Show>
        <p class="still-text klein-text">{extern()
          ? 'Diese KI läuft außerhalb des Büros. Namen, Anschriften, E-Mail-Adressen und Telefonnummern werden vor dem Senden durch Nummern ersetzt und in der Antwort wieder eingesetzt.'
          : 'Diese KI läuft im Büro. Der Text verlässt das Haus nicht.'}</p>
        <div class="ki-texte">
          <FeldEingabe ohneKi gesperrt feld={{ name: 'text', titel: 'Dein Text', art: 'langtext', zeilen: 9 }} wert={p.auftrag.text} onWert={() => {}} />
          <FeldEingabe sofort ohneKi feld={{ name: 'vorschlag', titel: `Vorschlag der KI${lage().art === 'vorschlag' ? ' – du kannst ihn noch ändern' : ''}`, art: 'langtext', zeilen: 9 }} gesperrt={lage().art !== 'vorschlag'}
            platzhalter={lage().art === 'laeuft' ? 'Die KI schreibt …' : ''} wert={vorschlag()} onWert={(w) => setVorschlag(String(w ?? ''))} />
        </div>
        {(() => { const l = lage();
          if (l.art === 'fehler') return <p class="feld-fehler" role="alert">{l.text}</p>;
          if (l.art === 'vorschlag' && l.extern) return <p class="still-text klein-text">{l.ersetzt ? `${l.ersetzt} Namen und Angaben wurden vor dem Senden ersetzt.` : 'Im Text stand nichts, was ersetzt werden musste.'}</p>;
          return null; })()}
      </Show>
    </Dialog>
  );
}

export function KiFenster() {
  return <Show when={auftrag()}>{(a) => <KiTextFenster auftrag={a()} />}</Show>;
}

/** Verwaltung → KI: unter der Karte einer Anbindung – Zugangsschlüssel, Modell aus der Liste des Anbieters wählen, ausprobieren. */
const zahl = (w: unknown) => Number(w) || 0;

export function KiEinrichten(p: { anbindung: Zeile }) {
  const z = () => p.anbindung;
  const [schluessel, setSchluessel] = createSignal(false);
  const [lage, { refetch }] = vomServer(() => z().id, (anbindung) => ruf<{ schluesselGesetzt: boolean }>('/api/ki/zustand', { anbindung }), undefined as { schluesselGesetzt: boolean } | undefined);
  const [modelle, setModelle] = createSignal<string[] | null>(null);
  // Verbrauch dieses Monats (nur Anbieter außerhalb): neu geholt, wenn sich Preise, Deckel oder Aufladung ändern
  type Verbrauch = { monat: { ein: number; aus: number; suchen: number; anfragen: number; euro: number; jeTag: number }; deckel: number | null; erreicht: boolean; guthaben: number | null };
  const [verbrauch, { refetch: verbrauchNeu }] = vomServer(() => (z().werte.art !== 'ollama' ? [z().id, z().werte.preis_ein, z().werte.preis_aus, z().werte.preis_suche, z().werte.deckel, z().werte.aufgeladen, z().werte.aufgeladen_am].join('|') : false),
    () => ruf<Verbrauch>('/api/ki/verbrauch', { anbindung: z().id }), undefined as Verbrauch | undefined);
  const pz = pruefzeile();
  const melde = (tun: () => Promise<string>) => pz.pruefen('Einen Moment …', tun);
  const abrufen = () => melde(async () => { const r = await ruf<{ modelle: string[] }>('/api/ki/modelle', { anbindung: z().id }); setModelle(r.modelle); return r.modelle.length ? `${r.modelle.length} Modelle gefunden – wähle eins aus.` : 'Der Anbieter hat keine Modelle gemeldet.'; });
  const probe = () => melde(async () => { const t = `Antwort der KI: ${(await ruf<{ vorschlag: string }>('/api/ki/text', { anbindung: z().id, aufgabe: 'ausformulieren', text: 'Bodenplatte betoniert, Wetter trocken, keine Mängel' })).vorschlag}`; void verbrauchNeu(); return t; });
  return (
    <fieldset>
      <legend>Einrichten und ausprobieren</legend>
      <Show when={z().werte.art !== 'ollama'}>
        <p class="still-text klein-text">Der Zugangsschlüssel des Anbieters wird verschlüsselt gespeichert und steht nie im Protokoll. {lage()?.schluesselGesetzt ? 'Es ist ein Schlüssel hinterlegt.' : 'Es ist noch kein Schlüssel hinterlegt.'} Texte gehen nur ohne Namen und Anschriften an diesen Anbieter.</p>
      </Show>
      <div class="reihe">
        <Show when={z().werte.art !== 'ollama'}><button class="knopf" onClick={() => setSchluessel(true)}>Zugangsschlüssel eintragen …</button></Show>
        <button class="knopf" onClick={abrufen}>Modelle abrufen</button>
        <button class="knopf haupt" disabled={!z().werte.modell || z().werte.aktiv !== true} title={z().werte.aktiv === true ? '' : 'Erst Modell wählen und einschalten'} onClick={probe}>Ausprobieren</button>
      </div>
      <Show when={modelle()?.length}>
        <div class="auswahl senkrecht ki-modelle" role="radiogroup" aria-label="Modell">
          <For each={modelle()}>{(m) => <button type="button" role="radio" aria-checked={z().werte.modell === m} classList={{ aktiv: z().werte.modell === m }}
            onClick={() => ausfuehren({ objekt: 'ki_anbindung', art: 'aendern', objektId: z().id, werte: { modell: m } }, `Modell von „${z().werte.name}“ ändern`)}>{m}</button>}</For>
        </div>
      </Show>
      <pz.Zeile />
      <Show when={verbrauch()}>{(v) => (
        <div class="ki-verbrauch">
          <h3>Verbrauch in diesem Monat</h3>
          <dl class="angaben">
            <dt>Anfragen</dt><dd>{v().monat.anfragen}</dd>
            <dt>Tokens</dt><dd>{v().monat.ein.toLocaleString('de-DE')} hinein · {v().monat.aus.toLocaleString('de-DE')} heraus</dd>
            <Show when={v().monat.suchen}><dt>Netzsuchen</dt><dd>{v().monat.suchen}</dd></Show>
            <dt>Kosten</dt><dd>{zahl(z().werte.preis_ein) || zahl(z().werte.preis_aus) ? <>{eur(v().monat.euro)} € · Ø {eur(v().monat.jeTag)} € je Tag</> : <span class="still-text">Preise unten unter „Kosten“ eintragen</span>}</dd>
            <dt>Kostendeckel</dt><dd classList={{ 'gefahr-text': v().erreicht }}>{v().deckel ? `${eur(Number(v().deckel))} € je Monat${v().erreicht ? ' – erreicht, der KI-Ausgang lehnt ab' : ''}` : 'keiner'}</dd>
            <Show when={v().guthaben != null}><dt>Guthaben</dt><dd classList={{ 'gefahr-text': v().guthaben! < 0 }}>{eur(v().guthaben!)} € (seit der Aufladung)</dd></Show>
          </dl>
        </div>
      )}</Show>
      <Show when={schluessel()}>
        <FormularDialog titel={`Zugangsschlüssel für „${z().werte.name}“`} onZu={() => setSchluessel(false)} knopf="Speichern" pfad="/api/ki/schluessel" fest={{ anbindung: z().id }} felder={[{ name: 'schluessel', titel: 'Zugangsschlüssel (API-Key) des Anbieters', typ: 'password', auto: 'new-password' }]}
            onFertig={() => { setSchluessel(false); hinweis('Zugangsschlüssel gespeichert.'); void refetch(); }} />
      </Show>
    </fieldset>
  );
}

// ---------- Befunde einer KI-Prüfung (Nachtrag prüfen, Kostenberechnung prüfen, …): eine Liste, gleiche Darstellung überall ----------
export interface KiBefund { kopf?: string; art: string; text: string; p: number; tun?: { titel: string; tun: () => void } }
/** Befunde als Hinweiskasten: Art, Text, Sicherheit; dazu je Befund ein Knopf zum Übernehmen, wenn es etwas zu übernehmen gibt. */
export function KiBefunde(p: { titel?: string; arten: Record<string, string>; befunde: KiBefund[]; nachsatz?: JSX.Element }): JSX.Element {
  return (
    <div class="kos-hinweis" role="note"><b>{p.titel ?? 'Prüfung der KI'}</b> <span class="still-text">– nur Hinweise, entschieden wird im Büro</span>
      <div class="kos-befunde-rahmen"><ul class="kos-befunde"><For each={p.befunde}>{(b) => <li>{b.kopf ? <b>{b.kopf}: </b> : null}<i>{p.arten[b.art] ?? b.art}</i> – {b.text} <span class="still-text">({Math.round(b.p * 100)} %)</span>
        <Show when={b.tun}>{(t) => <> <button type="button" class="knopf klein still" onClick={() => t().tun()}>{t().titel}</button></>}</Show></li>}</For></ul></div>
      {p.nachsatz}
    </div>
  );
}
