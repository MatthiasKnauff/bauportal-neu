// KI-Gespräch (Wunsch 29.12.2026: wie in der Fitness-App, volle Bedienung samt Netzrecherche): ein Fenster zum Reden und Schreiben. Die KI sieht
// selbst nach, fragt zurück und schlägt vor; geändert wird erst nach dem Ja. Das Gespräch lebt im Gerät, bis jemand ein neues beginnt oder die
// Seite neu lädt – der Server behält nur das Protokoll des KI-Ausgangs. Ohne KI gibt es das Fenster nicht, alles andere läuft weiter.
import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from 'solid-js';
import { ZUTUN_REGELN } from '../module/post/zutun';
import { heuteIso } from '../kern/datum';
import { euro } from '../kern/werttext';
import { Kennungen, antwortLesen, jaOderNein, verlaufKuerzen, type Antwort } from '../kern/kigespraech';
import { Netzquellen, kiFrage } from './baukasten/ki';
import { externAus, kiAn, kiAnbindungen, kiDa, kiGewaehlt } from './baukasten/kistand';
import { sichtbareKnoepfe } from './baukasten/menueleiste';
import { Schwebefenster } from './baukasten/schwebefenster';
import { Zeichen } from './baukasten/zeichen';
import { letzteSchritte, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, zustand } from './unterbau/api';
import { BUNDESLAENDER } from '../module/bauzeitenplan/kalender';
import { bundeslandVon, projektId, setProjektId } from './projekt';
import { springeZu } from './sprung';
import { AKTIONEN, kennungSeite, seiteVon } from './kiaktionen';
import { alleModelle, modellNamens, nachsehen, nachsehenText, rechteText, type Umfang } from './kinachsehen';
import type { Netzfund } from '../kern/preisrecherche';
import { steuerung } from './kisteuerung';
import { vorbereiten, type Fertig } from './kivorschlag';
import { kannSprechen, sprechenBeginnen, type Sprechen, type Sprechlage } from './sprechen';

/** So viel geht höchstens an die KI (der KI-Ausgang nimmt 150.000 Zeichen) und so oft fragt eine Antwort nach, bevor sie stehen bleiben muss. */
const GRENZE = 140000, RUNDEN = 12;
interface Beitrag { wer: 'ich' | 'ki' | 'stand' | 'fehler'; text: string; netz?: Netzfund[]; vorschlag?: { fertig: Fertig; lage: () => 'offen' | 'laeuft' | 'ja' | 'nein' } }

const [offen, setOffen] = createSignal(false);
const [beitraege, setBeitraege] = createSignal<Beitrag[]>([]);
const [tut, setTut] = createSignal('');       // was gerade geschieht; leer: nichts
const [kosten, setKosten] = createSignal(0);
const [offenerVorschlag, setOffenerVorschlag] = createSignal<{ fertig: Fertig; lage: () => string; setLage: (l: 'offen' | 'laeuft' | 'ja' | 'nein') => void } | null>(null);
let kennungen = new Kennungen(), verlauf: { text: string; ergebnis?: boolean }[] = [], projekte = new Set<string>(), nurBuero = false, lauf = 0, gespraech = 0;   // lauf: die laufende Antwort, gespraech: zählt mit „Neues Gespräch“
const dazu = (b: Beitrag) => setBeitraege((l) => [...l, b]);

export function neuesGespraech(): void {
  lauf++; gespraech++; kennungen = new Kennungen(); verlauf = []; projekte = new Set(); nurBuero = false;
  setBeitraege([]); setTut(''); setKosten(0); setOffenerVorschlag(null);
}
/** Das Gespräch öffnen, auf Wunsch gleich mit einem Satz (Suche über alles). */
export function kiGespraechOeffnen(satz = ''): void { setOffen(true); if (satz) void sagen(satz); }

/** Die Lage, wie die KI sie jedes Mal neu bekommt: wer, wo, was es gibt – Titel und Kennungen, keine Inhalte. */
function lageText(extern: boolean): string {
  const s = steuerung(), o = s.ort(), p = projektId(), k = kennungen;
  const eintrag = o.eintrag && modellNamens(o.eintrag.objekt), z = o.eintrag && sicht[o.eintrag.objekt]?.[o.eintrag.id];
  const land = p && BUNDESLAENDER.find((x) => x.wert === bundeslandVon(p))?.titel;
  if (p) projekte.add(p);
  return [`Heute: ${heuteIso()} (${new Date().toLocaleDateString('de-DE', { weekday: 'long' })})`, `Es spricht: ${k.zu('benutzer', ich().id)} ${ich().name}`,
    `Offen ist: ${o.titel}${o.seite ? ` (Seite ${o.app}.${o.seite})` : ''}${p ? `; gewähltes Projekt: ${k.zu('projekt', p)} ${verweisname('projekt', p)}${land ? `, Baustelle in ${land}` : ''}` : '; kein Projekt gewählt'}${eintrag && z && !(extern && eintrag.kiNurBuero) ? `; offener Eintrag: ${k.zu(eintrag.name, z.id)} ${eintrag.titel} „${verweisname(eintrag.name, z.id)}“` : ''}`,
    `Knöpfe der Menüleiste: ${sichtbareKnoepfe().map((b) => b.titel).join(' | ') || 'keine'}`,
    `Letzte Schritte der Person: ${letzteSchritte(5).join(' | ') || 'keine'}`, '',
    'Objekte (Name – Titel – was die Person darf):', ...alleModelle().filter((m) => darf(m.name, 'lesen')).map((m) => `${m.name} – ${m.titelMehrzahl} – ${extern && m.kiNurBuero ? 'nur für die KI im Büro' : rechteText(m)}`), '',
    'Seiten (Kennung: Titel – App → Abschnitt):', ...s.seiten().filter((x) => !x.stelle).map((x) => `${kennungSeite(x)}: ${x.titel} – ${x.unter.replace(/^Seite · /, '')}`), '',
    'Aktionen (Kennung – was sie tut – Angaben):', ...AKTIONEN.map((a) => `${a.id} – ${a.was} – ${a.angaben}`), '',
    `Regeln der Benachrichtigungen: ${ZUTUN_REGELN.map((r) => `${r.key}=${r.titel}`).join(' | ')}`].join('\n');
}

function oeffnen(o: NonNullable<Antwort['oeffnen']>): string {
  const s = steuerung();
  if (o.seite) { const x = seiteVon(o.seite, s); s.onSeite(x); return `Seite „${x.titel}“ ist offen.`; }
  const ort = kennungen.ort(o.eintrag), z = ort && sicht[ort.objekt]?.[ort.id], m = ort && modellNamens(ort.objekt);
  if (!ort || !z || !m || z.geloescht) throw new Error(`Den Eintrag „${o.eintrag}“ gibt es nicht`);
  // ein Projekt ist in jeder App das oben gewählte – es bekommt keine eigene Seite, man bleibt, wo man ist
  if (m.name === 'projekt') { setProjektId(z.id); return `Projekt „${verweisname('projekt', z.id)}“ ist gewählt.`; }
  // die App, zu der das Objekt gehört, geht vor einer anderen, die es auch zeigt
  const zeigt = zustand()!.module.filter((x) => x.ansichten.some((a) => a.objekt === m.name && !a.ohneEintraege)), app = zeigt.find((x) => x.objekte.some((y) => y.name === m.name)) ?? zeigt[0];
  if (!app) throw new Error(`${m.titelMehrzahl} haben keine eigene Seite – öffne den Eintrag, zu dem dieser gehört`);
  springeZu(m.name, z.id, { modul: app.id, projekt: m.projektFeld ? String(z.werte[m.projektFeld] ?? '') || null : null, version: m.versionsBereich ? String(z.werte.version ?? '') || null : null });
  return `${m.titel} „${verweisname(m.name, z.id)}“ ist offen.`;
}

/** Ein Satz der Person → was die KI dazu sagt (auch zum Vorlesen). */
export async function sagen(satz: string): Promise<string> {
  if (tut()) return '';
  const v = offenerVorschlag(), wort = v ? jaOderNein(satz) : null;
  dazu({ wer: 'ich', text: satz }); verlauf.push({ text: `Person: ${satz}` });
  if (wort === 'ja') return ausfuehren();
  if (wort === 'nein') { verwerfen(); return 'Gut, dann nicht.'; }
  if (v) verwerfen();   // wer weiterredet, hat nicht Ja gesagt
  const meiner = ++lauf, gilt = () => meiner === lauf;
  try { return await antworten(gilt); }
  catch (e) { if (gilt()) dazu({ wer: 'fehler', text: (e as Error).message }); return gilt() ? (e as Error).message : ''; }
  finally { if (gilt()) setTut(''); }
}

async function antworten(gilt: () => boolean): Promise<string> {
  const netz: Netzfund[] = [], u: Umfang = { k: kennungen, extern: false, projekte, netz: (f) => netz.push(f), euro: (n) => { if (gilt()) setKosten(kosten() + n); } };
  const ergebnis = (t: string) => verlauf.push({ text: t, ergebnis: true });
  const fertig = (text: string, vorschlag?: Fertig) => {
    if (vorschlag) {
      const [lage, setLage] = createSignal<'offen' | 'laeuft' | 'ja' | 'nein'>('offen');
      dazu({ wer: 'ki', text, netz: [...netz], vorschlag: { fertig: vorschlag, lage } }); setOffenerVorschlag({ fertig: vorschlag, lage, setLage });
    } else dazu({ wer: 'ki', text, netz: [...netz] });
    return text;
  };
  for (let runde = 1; ; runde++) {
    setTut('denkt nach');
    // Ist ein Projekt dabei, das nicht hinaus darf, oder hat die KI im Büro hier schon geantwortet, bleibt das Gespräch im Haus: Was sie gesehen hat, steht im Verlauf
    const a = kiGewaehlt([...projekte].find(externAus) ?? projektId() ?? undefined);
    if (!a) throw new Error('Für dieses Projekt ist externe KI abgeschaltet, und eine KI im Büro ist nicht eingeschaltet.');
    if (nurBuero && a.werte.art !== 'ollama') throw new Error('Dieses Gespräch hat die KI im Büro geführt und bleibt dort. Für die andere KI beginne bitte ein neues.');
    u.extern = a.werte.art !== 'ollama'; nurBuero ||= !u.extern;
    const vorn = `${lageText(u.extern)}\n\nGespräch:\n`, schluss = runde >= RUNDEN ? '\n[Das Bauportal: Sieh jetzt nichts mehr nach. Antworte mit dem, was du weißt, und sag, was fehlt.]' : '';
    const r = await kiFrage('gespraech', vorn + verlaufKuerzen(verlauf, GRENZE - vorn.length - schluss.length) + schluss, { projekte: [...projekte], anbindung: a.id });
    if (!gilt()) return '';
    setKosten(kosten() + r.euro);
    let j: ReturnType<typeof antwortLesen>;
    try { j = antwortLesen(r.vorschlag); }
    catch { if (runde >= RUNDEN) throw new Error('Die Antwort der KI war nicht lesbar. Bitte sag es noch einmal.'); ergebnis('[Das Bauportal: Deine Antwort war kein gültiges JSON. Antworte noch einmal in der vorgegebenen Form.]'); continue; }
    verlauf.push({ text: `Du: ${lesbar({ antwort: j.antwort, ...(j.nachsehen.length ? { nachsehen: j.nachsehen } : {}), ...(j.oeffnen ? { oeffnen: j.oeffnen } : {}), ...(j.vorschlag ? { vorschlag: j.vorschlag } : {}) })}` });
    let nochmal = false;
    const zurueck = (t: string) => { ergebnis(t); nochmal = true; };
    if (j.fremd.length) zurueck(`[Das Bauportal: ${j.fremd.join('; ')}]`);
    if (j.oeffnen) { try { const t = oeffnen(j.oeffnen); dazu({ wer: 'stand', text: t }); ergebnis(`[Das Bauportal: ${t}]`); if (j.nachsehen.length) await gezeichnet(); } catch (e) { zurueck(`[Das Bauportal: ${(e as Error).message}]`); } }
    for (const n of j.nachsehen) { setTut(nachsehenText(n)); const t = await nachsehen(n, u); if (!gilt()) return ''; zurueck(`Ergebnis ${lesbar(n)}:\n${t}`); }
    // ein Vorschlag neben offenen Fragen wäre auf halbem Wissen gebaut: erst nachsehen, dann vorschlagen
    if (j.vorschlag && !nochmal) {
      const b = await vorbereiten(j.vorschlag, kennungen, steuerung()); if (!gilt()) return '';
      // was die Person gleich sieht, sieht auch die KI: Danach lässt sich weiterreden („und wann sind wir dann fertig?“)
      if (b.fertig) { ergebnis(`[Das Bauportal zeigt der Person: ${b.fertig.bilder.map((x) => `${x.titel}${x.zeilen.length ? ` – ${x.zeilen.map((z) => `${z.feld}: ${z.alt !== undefined ? `${z.alt} → ` : ''}${z.neu}`).join('; ')}` : ''}`).join(' · ')}]`); return fertig(j.antwort || 'Soll ich das so machen?', b.fertig); }
      zurueck(`[Das Bauportal: Der Vorschlag geht so nicht: ${b.fehler.join(' · ')}]`);
    }
    if (!nochmal && j.antwort) return fertig(j.antwort);
    if (!nochmal && j.oeffnen) return fertig('Bitte schön.');
    if (runde >= RUNDEN) return fertig(j.antwort || 'Ich komme hier nicht weiter. Sag es mir bitte noch einmal anders oder in kleineren Schritten.');
    if (!nochmal) ergebnis('[Das Bauportal: Die Antwort war leer.]');
  }
}
/** Für den Verlauf: wie JSON, aber ohne dessen Schrägstriche – sonst erkennt die Anonymisierung einen Namen mit Anführungszeichen nicht. */
const lesbar = (x: unknown) => JSON.stringify(x).replace(/\\n/g, ' ').replace(/\\(["\\])/g, '$1');
/** Bis die geöffnete Seite gezeichnet ist (zwei Bilder), damit „bildschirm“ sie schon zeigt. */
const gezeichnet = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

async function ausfuehren(): Promise<string> {
  const v = offenerVorschlag(); if (!v) return '';
  setOffenerVorschlag(null); v.setLage('laeuft'); setTut('führt aus');
  const meiner = lauf, lauf0 = gespraech;
  try { const t = await v.fertig.tun((spaet) => { if (lauf0 === gespraech) { dazu({ wer: 'stand', text: spaet }); verlauf.push({ text: `[Das Bauportal: ${spaet}]` }); } }); v.setLage('ja'); if (meiner === lauf) { dazu({ wer: 'stand', text: t }); verlauf.push({ text: `[Das Bauportal: Die Person hat Ja gesagt. „${v.fertig.titel}“: ${t}]` }); } return t; }
  catch (e) { const t = (e as Error).message; v.setLage('nein'); if (meiner === lauf) { dazu({ wer: 'fehler', text: t }); verlauf.push({ text: `[Das Bauportal: „${v.fertig.titel}“ ging nicht: ${t}]` }); } return t; }
  finally { if (meiner === lauf) setTut(''); }
}
function verwerfen(): void {
  const v = offenerVorschlag(); if (!v) return;
  v.setLage('nein'); setOffenerVorschlag(null); verlauf.push({ text: `[Das Bauportal: „${v.fertig.titel}“ wurde nicht ausgeführt.]` });
}

function Vorschlag(p: { v: NonNullable<Beitrag['vorschlag']> }) {
  return (
    <div class="kig-vorschlag" role="group" aria-label={`Vorschlag: ${p.v.fertig.titel}`}>
      <strong>{p.v.fertig.titel}</strong>
      <ul><For each={p.v.fertig.bilder}>{(b) => (
        <li class={`kig-${b.art}`}><span>{b.titel}</span>
          <Show when={b.zeilen.length}><dl class="angaben"><For each={b.zeilen}>{(z) => <><dt>{z.feld}</dt><dd><Show when={z.alt !== undefined}><span class="kig-alt">{z.alt}</span>{' → '}</Show>{z.neu}</dd></>}</For></dl></Show>
        </li>)}</For></ul>
      <Show when={p.v.lage() === 'offen'} fallback={<span class="still-text klein-text">{{ laeuft: 'Wird ausgeführt …', ja: 'Ausgeführt', nein: 'Nicht ausgeführt', offen: '' }[p.v.lage()]}</span>}>
        <div class="reihe"><button type="button" class="knopf" onClick={verwerfen}>Verwerfen</button><span class="luecke" /><button type="button" class="knopf haupt" onClick={() => void ausfuehren()}>Ja, ausführen</button></div>
      </Show>
    </div>
  );
}
/** Woher es kommt: Links mit dem Tag der Suche. Google verlangt, seine Suchvorschläge so zu zeigen, wie es sie liefert – eingesperrt in einem eigenen Rahmen. */
const LAGE: Record<Sprechlage, string> = { hoert: 'Ich höre zu …', denkt: 'Einen Moment …', spricht: 'Tippen unterbricht mich' };
function Fenster() {
  let liste!: HTMLDivElement, feld!: HTMLTextAreaElement;
  const [text, setText] = createSignal(''), [ruf, setRuf] = createSignal<Sprechen | null>(null), [sprechlage, setSprechlage] = createSignal<Sprechlage>('hoert'), [mit, setMit] = createSignal('');
  const extern = () => kiGewaehlt(projektId() ?? undefined)?.werte.art !== 'ollama';
  const netzDa = () => kiAnbindungen(projektId() ?? undefined).some((z) => z.werte.art !== 'ollama');
  const senden = () => { const t = text().trim(); if (!t || tut()) return; setText(''); void sagen(t); };
  const sprechen = () => setRuf(sprechenBeginnen({ lage: setSprechlage, mithoeren: setMit, frage: async (t) => { const a = await sagen(t); return offenerVorschlag() && !/\?\s*$/.test(a) ? `${a} Soll ich das so machen?` : a; },
    schluss: (grund) => { setRuf(null); setMit(''); if (grund) dazu({ wer: 'fehler', text: grund }); } }));
  onMount(() => feld.focus());
  onCleanup(() => ruf()?.auflegen());
  createEffect(on([beitraege, tut, mit], () => queueMicrotask(() => { liste.scrollTop = liste.scrollHeight; })));
  return (
    <Schwebefenster titel="KI-Gespräch" schluessel="kigespraech" breite={520} hoehe={640} onZu={() => setOffen(false)}
      kopfZusatz={<Show when={beitraege().length}><button type="button" class="knopf klein" title="Von vorn beginnen – das bisherige Gespräch ist dann weg" onClick={() => { ruf()?.auflegen(); neuesGespraech(); feld.focus(); }}>Neues Gespräch</button></Show>}
      fuss={<div class="kig-fuss">
        <Show when={ruf()} fallback={
          <div class="kig-eingabe">
            <textarea ref={feld} rows={2} aria-label="Was soll die KI tun?" placeholder="Frag etwas oder sag, was zu tun ist …" value={text()} onInput={(e) => setText(e.currentTarget.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); senden(); } }} />
            <Show when={kannSprechen()}><button type="button" class="knopf" aria-label="Sprechen" title="Sprechen: Das Gerät hört zu und liest die Antwort vor" disabled={!!tut()} onClick={sprechen}><Zeichen name="diktieren" /></button></Show>
            <button type="button" class="knopf haupt" disabled={!text().trim() || !!tut()} onClick={senden}>Senden</button>
          </div>}>{(r) => (
          <div class="kig-eingabe kig-ruf">
            <button type="button" class="knopf" onClick={() => r().auflegen()}>Auflegen</button>
            <button type="button" class={`kig-lage kig-lage-${sprechlage()}`} disabled={sprechlage() !== 'spricht'} aria-live="polite" onClick={() => r().unterbrechen()}>{mit() || LAGE[sprechlage()]}</button>
          </div>)}</Show>
        <p class="still-text klein-text">{ruf() ? 'Es wird nichts aufgenommen. Das Verstehen der Sprache übernimmt dein Browser, bei manchen auf den Servern des Herstellers.' : extern() ? 'Namen und Anschriften werden ersetzt, bevor etwas das Büro verlässt.' : netzDa() ? 'Diese KI läuft im Büro. Nur einzelne Fragen ans Internet gehen hinaus, ohne Namen.' : 'Diese KI läuft im Büro, nichts verlässt das Haus.'}{kosten() ? ` Dieses Gespräch: ${euro(kosten())}.` : ''}</p>
      </div>}>
      <div class="kig-liste" ref={liste} role="log" aria-label="Gespräch">
        <Show when={!beitraege().length}><div class="kig-anfang still-text">
          <p>Rede einfach drauflos, auch mehrere Wünsche in einem Satz. Ich sehe selbst nach, frage zurück, wenn etwas unklar ist, und suche auch im Internet. Geändert wird erst, wenn du Ja sagst.</p>
          <p class="klein-text">Zum Beispiel: „Parkett im ganzen Haus, nur nicht in den Schlafzimmern und Bädern.“ · „Denk beim Terminplan an die Sommerferien, da ist weniger los.“ · „Was ist diese Woche noch offen, und was davon kann warten?“</p></div></Show>
        <For each={beitraege()}>{(b) => (
          <div class={`kig-beitrag kig-von-${b.wer}`} role={b.wer === 'fehler' ? 'alert' : undefined}><p>{b.text}</p>
            <For each={b.netz}>{(n) => <Netzquellen netz={n} />}</For>
            <Show when={b.vorschlag}>{(v) => <Vorschlag v={v()} />}</Show>
          </div>)}</For>
        <Show when={tut()}><div class="kig-tut still-text" role="status"><span>Die KI {tut()} …</span><Show when={tut() !== 'führt aus'}><button type="button" class="knopf klein" onClick={() => { lauf++; setTut(''); dazu({ wer: 'stand', text: 'Angehalten.' }); }}>Anhalten</button></Show></div></Show>
      </div>
    </Schwebefenster>
  );
}
/** Steht einmal in der App; zu sehen, solange es offen ist und die Person die KI eingeschaltet hat. */
export function KiGespraech() {
  createEffect(() => { if (!kiAn() && kiDa()) setOffen(false); });
  return <Show when={offen() && kiAn()}><Fenster /></Show>;
}
