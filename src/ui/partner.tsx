// Partnerportal – Plan zum Einzeichnen (18.12.2026, wieder): eigene kleine Seite ohne Anmeldung (/partner/<Schlüssel>), auch auf dem eigenen
// Server des Partnerportals. Dieselben Bausteine wie im Bauportal – PDF-Ansicht, Zeichenebene, Werkzeug (mit der Stellschraube „ablage“) –,
// aber kein Abgleich, keine Sitzung: Striche gehen über die Wege des Links (server/partner.ts) als Eingang ans Bauportal und tragen die
// Freigabe und den Namen, den die Person beim ersten Öffnen einträgt (Entscheidung 18.12.2026). Die Striche des Büros sind zu sehen; löschen
// lassen sich nur die eigenen. Alle paar Sekunden kommt der neue Stand (auf dem eigenen Server: was das Bauportal alle 30 s schickt).
import { render } from 'solid-js/web';
import { Show, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import './stil.css';
import { angeheftet, type Strich } from '../kern/skizze';
import { datumText } from '../kern/datum';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { Skizzenebene, Skizzenwerkzeug, WERKZEUG_AB_WERK, auswahl, nachStrich, type Strichablage } from './baukasten/skizze';

type Gelesen = { name: string; wer: string; buero: string; projekt: string; bis: string | null; striche: { id: string; eigen: boolean; von: string | null; werte: Record<string, unknown> }[] };
const s = location.pathname.split('/')[2] ?? '';
const basis = `/partner/${s}`;
const NAME = `bp.partner.name.${s}`;
const gemerkt = () => { try { return localStorage.getItem(NAME) ?? ''; } catch { return ''; } };

function Partnerplan() {
  const [pdf] = createResource(async () => { const r = await fetch(`${basis}/datei`); if (!r.ok) throw new Error('Dieser Link gilt nicht (mehr).'); return r.blob(); });
  const [stand, setStand] = createSignal<Gelesen | null>(null), [fehler, setFehler] = createSignal('');
  const holen = async () => { try { const r = await fetch(`${basis}/striche`, { cache: 'no-store' }); if (!r.ok) throw new Error('Dieser Link gilt nicht (mehr).'); setStand(await r.json() as Gelesen); } catch (e) { setFehler((e as Error).message); } };
  // alle 2 s, solange die Seite sichtbar ist (18.12.2026, vorher 6 s) – im Hintergrund nicht
  onMount(() => { void holen(); const t = setInterval(() => { if (document.visibilityState === 'visible') void holen(); }, 2000); onCleanup(() => clearInterval(t)); });
  // der Name an den eigenen Strichen: einmal eintragen, im Browser gemerkt, jederzeit änderbar
  const [name, setName] = createSignal(gemerkt()), [nameFrage, setNameFrage] = createSignal(!gemerkt());
  const nameSetzen = (n: string) => { const t = n.replace(/\s+/g, ' ').trim().slice(0, 60); if (!t) return; setName(t); try { localStorage.setItem(NAME, t); } catch { /* nur für diesen Besuch */ } setNameFrage(false); };
  const [werkzeug, setWerkzeug] = createSignal(WERKZEUG_AB_WERK), [zeichnen, setZeichnen] = createSignal(true);
  const senden = async (methode: string, pfad: string, body?: unknown) => {
    const r = await fetch(pfad, { method: methode, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) setFehler(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Fehler ${r.status}`); else setFehler('');
    await holen();
  };
  const ablage: Strichablage = {
    striche: () => stand()?.striche ?? [],
    eigen: (z) => !!(z as { eigen?: boolean }).eigen,
    loeschen: (ids) => void Promise.all(ids.map((id) => senden('DELETE', `${basis}/striche/${id}`))),
  };
  const neu = (anker: string, st: Strich) => {
    if (!name()) { setNameFrage(true); return; }
    setWerkzeug(nachStrich(werkzeug())); void senden('POST', `${basis}/striche`, { anker, form: st.form, farbe: st.farbe, punkte: st.punkte, text: st.text, name: name() });
  };
  const ebene = () => <Skizzenebene an={() => zeichnen() && !!name()} werkzeug={werkzeug} dicke={2.5} jePx={(a) => 1000 / a.getBoundingClientRect().width}
    striche={() => angeheftet(stand()?.striche ?? []).map((x) => ({ ...x, gewaehlt: !!x.id && auswahl().has(x.id) }))} onStrich={neu} />;
  let feld!: HTMLInputElement;
  return (
    <div class="partner-plan">
      <header class="partner-kopf"><b>{stand()?.name ?? 'Plan'}</b>
        <span class="still-text klein-text">{[stand()?.buero, stand()?.projekt].filter(Boolean).join(' · ')}{stand()?.bis ? ` · Link gültig bis ${datumText(stand()!.bis!)}` : ''}</span>
        <Show when={name()}><button type="button" class="knopf klein still" title="Name ändern" onClick={() => setNameFrage(true)}>Sie zeichnen als {name()} ✎</button></Show>
        <button type="button" class="knopf klein" aria-pressed={zeichnen()} onClick={() => setZeichnen(!zeichnen())}>{zeichnen() ? 'Nur ansehen' : 'Einzeichnen'}</button>
        <a class="knopf klein" href={`${basis}/datei?laden=1`}>PDF herunterladen</a></header>
      <Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
      <Show when={nameFrage()}>
        <form class="partner-name" onSubmit={(e) => { e.preventDefault(); nameSetzen(feld.value); }}>
          <label>Ihr Name – er steht an Ihren Strichen, damit das Büro sieht, von wem sie sind
            <input ref={feld} value={name()} maxLength={60} autofocus aria-label="Ihr Name" /></label>
          <button type="submit" class="knopf haupt">Weiter</button>
        </form>
      </Show>
      <div class="partner-flaeche">
        <div class="partner-pdf"><Show when={!pdf.error && pdf()} fallback={<p class="still-text">{pdf.error ? 'Dieser Link gilt nicht (mehr).' : 'Plan wird geladen …'}</p>}>{(b) => <PdfAnsicht inhalt={b()} titel={stand()?.name} darueber={ebene()} />}</Show></div>
        <Show when={zeichnen() && name()}><aside class="partner-werkzeug"><Skizzenwerkzeug ziel={`partner:${s}`} wert={werkzeug()} onWert={setWerkzeug} ablage={ablage} /></aside></Show>
      </div>
    </div>
  );
}
render(() => <Partnerplan />, document.getElementById('partner')!);
