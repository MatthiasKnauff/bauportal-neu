// Honorar auf dem Handy (wie bisher honorar-handy.js): die Aufträge aller Projekte als Karten je Projekt – Tippen öffnet einen Auftrag
// mit der Summe (wahlweise oben angeheftet, je Gerät gemerkt) und drei Reitern: Übersicht, Phasen bzw. Leistung, Nebenkosten.
// Nur ansehen; erfassen lassen sich am Handy allein die Nebenkosten nach Aufwand. Gerechnet wird mit denselben Bausteinen wie am
// Computer (module/honorar/rechnen, Zeiten vom Server).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { datumText, heuteIso } from '../kern/datum';
import { ARTEN, STATUS, ZONEN, auftragAus, rechne, satzText } from '../module/honorar/rechnen';
import { euro, euro0, projektTitel } from '../kern/werttext';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { druckOeffnen } from './druck';
import { h, nkAufwandVon, zeitenVon } from './honorar';
import { appOeffnen } from './sprung';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const ART: Record<string, string> = Object.fromEntries(ARTEN);
const STAND: Record<string, string> = Object.fromEntries(STATUS);
const pct = (ist: number, soll: number) => (soll ? Math.round(ist / soll * 100) : 0);
const farbe = (s: unknown) => (s === 'beauftragt' || s === 'vertrag' || s === 'abrechnung' ? 'var(--gut)' : s === 'abgeschlossen' || s === 'abgelehnt' ? 'var(--text-still)' : 'var(--warn)');
const FEST = 'honorar:summe-fest';
const festGemerkt = () => { try { return localStorage.getItem(FEST) !== '0'; } catch { return true; } };

const [offen, setOffen] = createSignal<string | null>(null);
const [reiter, setReiter] = createSignal<'ue' | 'ph' | 'nk'>('ue');
const [fest, setFest] = createSignal(festGemerkt());

/** Aufwand gegen Honorar: Balken (rot, wenn darüber). */
const Balken = (p: { ist: number; soll: number }) =>
  <div class="mv-balken" classList={{ ueber: p.ist > p.soll }}><i style={{ width: `${Math.min(100, pct(p.ist, p.soll))}%` }} /></div>;

export function HonorarHandy(): JSX.Element {
  const auftrag = () => { const z = offen() ? sicht.honorar_auftrag?.[offen()!] : undefined; return z && !z.geloescht ? z : undefined; };
  return <Show when={auftrag()} fallback={<Liste />}>{(z) => <Auftrag z={z()} />}</Show>;
}

function Liste(): JSX.Element {
  const gruppen = createMemo(() => {
    const g = new Map<string, Zeile[]>();
    for (const a of lebende('honorar_auftrag')) { const p = String(a.werte.projekt ?? ''); g.set(p, [...(g.get(p) ?? []), a]); }
    const titel = (p: string) => projektTitel(sicht.projekt?.[p]?.werte) || '–';
    return [...g].map(([p, l]) => ({ titel: titel(p), l: l.sort((x, y) => String(x.werte.name ?? '').localeCompare(String(y.werte.name ?? ''), 'de')) }))
      .sort((x, y) => x.titel.localeCompare(y.titel, 'de'));
  });
  return (
    <div class="mv">
      <div class="mv-liste">
        <button type="button" class="mv-karte" onClick={() => appOeffnen('honorar', 'ueberschlag')}>
          <span class="mv-kopf"><b>Honorar überschlagen</b><span>›</span></span><small>Kosten, Zone, Satz – unterwegs schnell rechnen</small></button>
        <For each={gruppen()} fallback={<p class="still-text">Noch kein Honorarauftrag. Aufträge werden am Rechner angelegt.</p>}>{(g) => <>
          <h3 class="ph-unter">{g.titel}</h3>
          <For each={g.l}>{(a) => <AuftragKarte a={a} />}</For>
        </>}</For>
      </div>
      <p class="mv-fuss still-text">Nur Ansicht – am Handy lassen sich nur Nebenkosten erfassen.</p>
    </div>
  );
}

function AuftragKarte(p: { a: Zeile }): JSX.Element {
  const zeiten = zeitenVon(() => p.a);
  const k = createMemo(() => rechne(auftragAus(p.a.werte), zeiten()?.je ?? {}, nkAufwandVon(p.a.id)));
  return (
    <button type="button" class="mv-karte" onClick={() => { setOffen(p.a.id); setReiter('ue'); scrollTo(0, 0); }}>
      <span class="mv-kopf"><b><i class="ho-punkt" style={{ background: farbe(p.a.werte.status) }} />{String(p.a.werte.name ?? '')}</b><b>{euro0(k().netto)}</b></span>
      <span class="mv-zeile"><span><span class="pille">{ART[String(p.a.werte.art)] ?? ''}</span> · {STAND[String(p.a.werte.status)] ?? ''}</span>
        <Show when={k().istKosten > k().netto && k().netto}><span class="mv-offen">! über Honorar</span></Show></span>
      <Balken ist={k().istKosten} soll={k().netto} />
    </button>
  );
}

function Auftrag(p: { z: Zeile }): JSX.Element {
  const a = createMemo(() => auftragAus(p.z.werte));
  const zeiten = zeitenVon(() => p.z);
  const k = createMemo(() => rechne(a(), zeiten()?.je ?? {}, nkAufwandVon(p.z.id)));
  const [nkNeu, setNkNeu] = createSignal(false);
  const anheften = () => { const an = !fest(); setFest(an); try { localStorage.setItem(FEST, an ? '1' : '0'); } catch { /* nur für diese Sitzung */ } };
  const Summe = () => (
    <div class="mv-karte ho-summe">
      <span class="mv-kopf"><span>Honorar netto</span><button type="button" class="ho-pin" classList={{ an: fest() }} onClick={anheften}
        title={fest() ? 'Summe nur unter „Übersicht“ zeigen' : 'Summe oben anheften'} aria-label={fest() ? 'Summe lösen' : 'Summe anheften'}>📌</button></span>
      <b class="ho-gross">{euro(k().netto)}</b><small>brutto {euro(k().brutto)}</small>
      <span class="mv-zeile"><span>Aufwand laut Zeiten {h(k().istMin)} · {euro0(k().istKosten)}</span>{pct(k().istKosten, k().netto)} %</span>
      <Balken ist={k().istKosten} soll={k().netto} />
    </div>);
  const Z = (q: { t: string; w: string }) => <span class="mv-zeile"><span>{q.t}</span>{q.w}</span>;
  const nk = () => lebende('honorar_nk').filter((n) => n.werte.auftrag === p.z.id).sort((x, y) => String(y.werte.datum ?? '').localeCompare(String(x.werte.datum ?? '')));
  const fahrt = () => (zeiten()?.je as Record<string, { min: number }> | undefined)?.fahrt?.min ?? 0;
  const NKART: Record<string, string> = { plot: 'Plotauftrag', fahrt: 'Fahrt', sonst: 'Sonstiges' };
  return (
    <div class="mv">
      <div class="mv-oben">
        <div class="ho-kopf"><button type="button" class="mv-zurueck" onClick={() => setOffen(null)} aria-label="Zurück zur Liste">‹ Aufträge</button>
          <button type="button" class="knopf klein" onClick={() => druckOeffnen('honorar.angebot', p.z.id)}>PDF</button></div>
        <h2 class="mv-titel">{String(p.z.werte.name ?? '')}</h2>
        <Show when={fest()}><Summe /></Show>
        <div class="ph-umschalter" role="tablist">
          <For each={[['ue', 'Übersicht'], ['ph', a().art === 'hoai' ? 'Phasen' : 'Leistung'], ['nk', 'Nebenkosten']] as const}>{([t, n]) =>
            <button role="tab" aria-selected={reiter() === t} classList={{ an: reiter() === t }} onClick={() => setReiter(t)}>{n}</button>}</For>
        </div>
      </div>
      <div class="mv-liste">
        <Show when={reiter() === 'ue'}>
          <Show when={!fest()}><Summe /></Show>
          <div class="mv-karte">
            <Z t="Projekt" w={projektTitel(sicht.projekt?.[String(p.z.werte.projekt ?? '')]?.werte)} />
            <Z t="Art" w={ART[a().art] ?? ''} /><Z t="Stand" w={STAND[String(p.z.werte.status)] ?? ''} />
            <Show when={p.z.werte.auftraggeber}><Z t="Auftraggeber:in" w={String(sicht.kontakt?.[String(p.z.werte.auftraggeber)]?.werte.name ?? '')} /></Show>
            <Show when={p.z.werte.datum}><Z t="Datum" w={datumText(p.z.werte.datum)} /></Show>
          </div>
          <Show when={a().art === 'hoai'}><div class="mv-karte">
            <Z t="Anrechenbare Kosten" w={euro(a().kosten)} /><Z t="Honorarzone" w={ZONEN[a().zone - 1] ?? ''} /><Z t="Honorarsatz" w={satzText(a().satz)} />
            <Show when={a().umbau}><Z t="Umbauzuschlag" w={`${a().umbau.toLocaleString('de-DE')} %`} /></Show>
          </div></Show>
          <div class="mv-karte">
            <Z t={a().art === 'stunden' ? 'Aufwand (abgerechnet)' : a().art === 'pauschal' ? 'Pauschalhonorar' : 'Leistungsphasen'} w={euro(k().summeLph)} />
            <Show when={k().umbau}><Z t={`Umbauzuschlag ${a().umbau.toLocaleString('de-DE')} %`} w={euro(k().umbau)} /></Show>
            <Z t="Nebenkosten" w={euro(k().nk)} /><Z t="zzgl. 19 % USt." w={euro(k().mwst)} />
            <Show when={a().art === 'hoai'}><Z t="erbracht" w={euro(k().erbracht)} /></Show>
          </div>
          <Show when={k().warnungen.length}><ul class="ho-warnungen"><For each={k().warnungen}>{(w) => <li>{w}</li>}</For></ul></Show>
        </Show>
        <Show when={reiter() === 'ph'}>
          <Show when={a().art === 'hoai'} fallback={
            <div class="mv-karte"><Show when={a().art === 'pauschal'} fallback={<><Z t="Abrechnung je angefangene" w={`${Number(p.z.werte.einheit) || 15} min`} />
              <Z t="Stundensatz" w={p.z.werte.satz_h ? `${euro(Number(p.z.werte.satz_h))}/h` : 'je Person'} /><Z t="abgerechnet" w={euro(k().summeLph)} /></>}>
              <Z t="Pauschalhonorar" w={euro(a().pauschal)} /></Show>
              <Z t="Aufwand laut Zeiten" w={`${h(k().istMin)} · ${euro0(k().istKosten)}`} />
              <Show when={zeiten()?.personen.length}><small>{zeiten()!.personen.map((x) => `${x.name} ${h(x.min)}`).join(' · ')}</small></Show>
            </div>}>
            <For each={k().phasen}>{(ph) => (
              <details class="mv-karte" classList={{ still: !ph.an }}>
                <summary class="ho-ph"><span class="mv-kopf"><b>LPh {ph.key.slice(3)} {ph.name}</b><b>{ph.an ? euro(ph.honorar) : '–'}</b></span>
                  <span class="mv-zeile"><span>{ph.an ? `${ph.p.toLocaleString('de-DE')} % · erbracht ${ph.erbracht.toLocaleString('de-DE')} %` : 'nicht beauftragt'}</span>{ph.istMin ? h(ph.istMin) : ''}</span>
                  <Show when={ph.an}><Balken ist={ph.istKosten} soll={ph.honorar} /></Show></summary>
                <Show when={ph.an}><small>HOAI {ph.vorgabe.toLocaleString('de-DE')} % · Aufwand {h(ph.istMin)} · {euro0(ph.istKosten)}{ph.honorar ? ` – ${pct(ph.istKosten, ph.honorar)} % des Honorars dieser Phase` : ''}</small></Show>
              </details>)}</For>
          </Show>
        </Show>
        <Show when={reiter() === 'nk'}>
          <div class="mv-karte"><Z t="Abrechnung" w={a().nk_art === 'aufwand' ? 'nach Aufwand' : `pauschal ${a().nk_p.toLocaleString('de-DE')} % vom Honorar`} /><Z t="Summe" w={euro(k().nk)} /></div>
          <Show when={a().nk_art === 'aufwand'} fallback={<p class="still-text klein-text">Pauschale Nebenkosten – Einzelbeträge gibt es nur bei „nach Aufwand“ (am Rechner umstellen).</p>}>
            <For each={nk()} fallback={<p class="still-text">Noch keine Nebenkosten.</p>}>{(n) => (
              <div class="mv-karte"><Z t={String(n.werte.text || NKART[String(n.werte.art)] || '')} w={euro(Number(n.werte.betrag) || 0)} />
                <small>{[datumText(n.werte.datum), NKART[String(n.werte.art)]].filter(Boolean).join(' · ')}</small></div>)}</For>
            <Show when={fahrt()}><p class="still-text klein-text">Fahrzeit laut Zeiten: {h(fahrt())} – bei Bedarf als Fahrt eintragen.</p></Show>
            <Show when={darf('honorar_nk', 'schreiben')}><button type="button" class="knopf haupt" onClick={() => setNkNeu(true)}>＋ Nebenkosten</button></Show>
          </Show>
        </Show>
      </div>
      <Show when={nkNeu()}><NebenkostenNeu z={p.z} zu={() => setNkNeu(false)} /></Show>
    </div>
  );
}

/** Nebenkosten erfassen – das einzige, was am Handy geändert werden kann (wie bisher); ein Befehl, also Rückgängig wie überall. */
function NebenkostenNeu(p: { z: Zeile; zu: () => void }): JSX.Element {
  const m = modell('honorar_nk');
  const [w, setW] = createSignal<Record<string, unknown>>({ art: 'fahrt', datum: heuteIso(), text: '', betrag: null });
  const feld = (n: string) => m.felder.find((f) => f.name === n)!;
  const eintragen = () => {
    if (w().betrag == null || w().betrag === '') { hinweis('Bitte einen Betrag eingeben.', { art: 'fehler' }); return; }
    ausfuehren({ objekt: 'honorar_nk', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.z.werte.projekt ?? null, auftrag: p.z.id, ...w() } as never }, 'Nebenkosten eingetragen');
    p.zu();
  };
  return (
    <Dialog titel="Nebenkosten erfassen" vonUnten onAbbrechen={p.zu} geaendert={() => w().betrag != null || !!w().text}>
      <div class="ho-nk-neu">
        <For each={['art', 'betrag', 'text', 'datum']}>{(n) => <FeldEingabe feld={feld(n)} wert={w()[n] as never} onWert={(x) => setW({ ...w(), [n]: x })} />}</For>
        <button type="button" class="knopf haupt" onClick={eintragen}>Eintragen</button>
      </div>
    </Dialog>
  );
}
