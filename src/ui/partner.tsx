// Partnerportal – Pläne zum Scribbeln (Stufe 3) und das Gebäude in 3D (/partner/<Schlüssel>/gebaeude): eigene kleine Seite ohne Anmeldung (/partner/<Schlüssel>/skizze/<Nr.>). Dieselben
// Bausteine wie im Bauportal – PDF-Ansicht, Zeichenebene, Werkzeug (mit der Stellschraube „ablage“) –, aber kein Abgleich, keine
// Sitzung: Striche kommen über die Wege des Links (server/partner.ts) und tragen die Freigabe als Absender. Die Striche des Büros
// sind zu sehen; löschen lassen sich nur die eigenen. Alle paar Sekunden kommt der neue Stand.
import { render } from 'solid-js/web';
import { Show, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import './stil.css';
import { angeheftet, type Strich } from '../kern/skizze';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { Ansicht3d, type Netz } from './baukasten/ansicht3d';
import { Skizzenebene, Skizzenwerkzeug, WERKZEUG_AB_WERK, auswahl, nachStrich, type Strichablage } from './baukasten/skizze';

type Gelesen = { name: string; wer: string; striche: { id: string; eigen: boolean; werte: Record<string, unknown> }[] };
const [, , s, , i] = location.pathname.split('/');
const basis = `/partner/${s}`;

function Partnerplan() {
  const [pdf] = createResource(async () => { const r = await fetch(`${basis}/datei/${i}`); if (!r.ok) throw new Error('Dieser Link gilt nicht (mehr).'); return r.blob(); });
  const [stand, setStand] = createSignal<Gelesen | null>(null), [fehler, setFehler] = createSignal('');
  const holen = async () => { try { const r = await fetch(`${basis}/striche/${i}`, { cache: 'no-store' }); if (!r.ok) throw new Error('Dieser Link gilt nicht (mehr).'); setStand(await r.json() as Gelesen); } catch (e) { setFehler((e as Error).message); } };
  onMount(() => { void holen(); const t = setInterval(() => void holen(), 6000); onCleanup(() => clearInterval(t)); });
  const [werkzeug, setWerkzeug] = createSignal(WERKZEUG_AB_WERK), [zeichnen, setZeichnen] = createSignal(true);
  const senden = async (methode: string, pfad: string, body?: unknown) => {
    const r = await fetch(pfad, { method: methode, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) setFehler(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Fehler ${r.status}`); else setFehler('');
    await holen();
  };
  const ablage: Strichablage = {
    striche: () => stand()?.striche ?? [],
    eigen: (z) => !!(z as { eigen?: boolean }).eigen,
    loeschen: (ids) => void Promise.all(ids.map((id) => senden('DELETE', `${basis}/striche/${i}/${id}`))),
  };
  const neu = (anker: string, st: Strich) => { setWerkzeug(nachStrich(werkzeug())); void senden('POST', `${basis}/striche/${i}`, { anker, form: st.form, farbe: st.farbe, punkte: st.punkte, text: st.text }); };
  const ebene = () => <Skizzenebene an={zeichnen} werkzeug={werkzeug} dicke={2.5} jePx={(a) => 1000 / a.getBoundingClientRect().width} bild={(id) => `${basis}/bild/${i}/${id}`}
    striche={() => angeheftet(stand()?.striche ?? []).map((x) => ({ ...x, gewaehlt: !!x.id && auswahl().has(x.id) }))} onStrich={neu} />;
  return (
    <div class="partner-plan">
      <header class="partner-kopf"><a class="knopf klein" href={basis}>‹ Zurück</a><b>{stand()?.name ?? 'Plan'}</b><span class="still-text klein-text">{stand()?.wer ? `Sie zeichnen als ${stand()!.wer}` : ''}</span>
        <button type="button" class="knopf klein" aria-pressed={zeichnen()} onClick={() => setZeichnen(!zeichnen())}>{zeichnen() ? 'Nur ansehen' : 'Einzeichnen'}</button>
        <a class="knopf klein nur-breit" href={`pdfeditor://open?u=${encodeURIComponent(`${location.origin}${basis}/editor/${i}`)}`} title="Im Bauportal PDF-Editor für Windows kommentieren (muss installiert sein)">Im Bauportal PDF-Editor</a></header>
      <Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
      <div class="partner-flaeche">
        <div class="partner-pdf"><Show when={pdf()} fallback={<p class="still-text">{pdf.error ? 'Dieser Link gilt nicht (mehr).' : 'Plan wird geladen …'}</p>}>{(b) => <PdfAnsicht inhalt={b()} titel={stand()?.name} darueber={ebene()} />}</Show></div>
        <Show when={zeichnen()}><aside class="partner-werkzeug"><Skizzenwerkzeug ziel={`partner:${s}:${i}`} wert={werkzeug()} onWert={setWerkzeug} ablage={ablage} /></aside></Show>
      </div>
    </div>
  );
}
/** Gebäude in 3D (wie im bisherigen Bauherrenportal): das Netz der freigegebenen Version – drehen, Geschosse ausblenden, nur ansehen. */
function Partnergebaeude() {
  const [netz] = createResource(async () => { const r = await fetch(`${basis}/netz`); if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? 'Dieser Link gilt nicht (mehr).'); return (await r.json()) as Netz; });
  const [gewaehlt, setGewaehlt] = createSignal(new Set<string>());
  return (
    <div class="partner-plan">
      <header class="partner-kopf"><a class="knopf klein" href={basis}>‹ Zurück</a><b>Gebäude</b><span class="still-text klein-text">Ziehen dreht, das Mausrad zoomt</span></header>
      <div class="partner-flaeche"><div class="partner-3d">
        <Show when={netz()} fallback={<p class="still-text">{netz.error ? (netz.error as Error).message : '3D-Ansicht wird geladen …'}</p>}>{(n) =>
          <Ansicht3d netz={n()} faerbungen={[]} gewaehlt={gewaehlt} onWahl={(k) => setGewaehlt(new Set(k ? [k] : []))} />}</Show>
      </div></div>
    </div>
  );
}
render(() => (location.pathname.split('/')[3] === 'gebaeude' ? <Partnergebaeude /> : <Partnerplan />), document.getElementById('partner')!);
