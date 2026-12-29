// Papierkorb (wie bisher eine Seite für alle Apps, Kachel im Apps-Menü): was gelöscht ist – je Schritt mit allem, was dabei mitging
// (z. B. ein Bericht mit seinen Fotos). „Wiederherstellen“ holt den ganzen Schritt zurück (Befehle, Rückgängig wie überall).
// Filter wie bisher: App, Person (Administration), Suche. Endgültig gelöscht wird nach der Frist im Büro (Vorgabe 30 Tage).
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { vomServer } from './unterbau/vomserver';
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { PapierkorbSchritt } from '../kern/papierkorb';
import { Rahmen } from './baukasten/rahmen';
import { ausfuehrenMehrere, geaendert, sicht } from './unterbau/abgleich';
import { modell, neueKennung, ruf, zustand } from './unterbau/api';
import { einVorgang } from '../kern/befehl';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { Dialog } from './baukasten/dialog';
import { projektTitel } from '../kern/werttext';

const wann = (t: string) => { const d = new Date(t); return `${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`; };
const tagGruppe = (t: string) => { const d = new Date(t), h = new Date(), tage = Math.floor((new Date(h.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  return tage <= 0 ? 'Heute' : tage === 1 ? 'Gestern' : tage < 7 ? 'Diese Woche' : tage < 31 ? 'Diesen Monat' : 'Älter'; };

export function Papierkorb(): JSX.Element {
  // neu laden, wenn irgendwo gelöscht oder wiederhergestellt wurde
  const [daten, { refetch }] = vomServer(() => Object.keys(sicht).map((o) => geaendert(o)).join(), () => ruf<{ alle: boolean; tage: number; schritte: PapierkorbSchritt[] }>('/api/papierkorb'), undefined as { alle: boolean; tage: number; schritte: PapierkorbSchritt[] } | undefined);
  const appVon = (objekt: string) => zustand()!.module.find((m) => m.objekte.some((o) => o.name === objekt));
  const [app, setApp] = createSignal(''), [person, setPerson] = createSignal(''), [suche, setSuche] = createSignal('');
  const schritte = createMemo(() => (daten()?.schritte ?? []).filter((s) => (!person() || s.wer === person()) && (!app() || appVon(s.eintraege[0]!.objekt)?.id === app())
    && (!suche().trim() || s.eintraege.some((e) => e.name.toLowerCase().includes(suche().trim().toLowerCase())))));
  const apps = createMemo(() => { const m = new Map<string, { titel: string; n: number }>();
    for (const s of daten()?.schritte ?? []) { const a = appVon(s.eintraege[0]!.objekt); if (a) m.set(a.id, { titel: a.name, n: (m.get(a.id)?.n ?? 0) + 1 }); }
    return [...m].sort((x, y) => x[1].titel.localeCompare(y[1].titel, 'de')); });
  const leute = createMemo(() => [...new Set((daten()?.schritte ?? []).map((s) => s.wer))].sort((a, b) => a.localeCompare(b, 'de')));
  // ein Vorgang: Was zusammengehört, gilt zusammen – sonst rechnete der Server schon über den halben Stand und legte Geschosse neu an, die gleich noch kommen (29.12.2026)
  const zurueck = (s: PapierkorbSchritt) => {
    ausfuehrenMehrere(einVorgang(s.eintraege.map((e) => ({ objekt: e.objekt, art: 'wiederherstellen' as const, objektId: e.id })), neueKennung), `„${s.eintraege[0]!.name}“ wiederhergestellt`);
    hinweis(`„${s.eintraege[0]!.name}“${s.eintraege.length > 1 ? ` mit ${s.eintraege.length - 1} weiteren` : ''} wiederhergestellt – an seiner alten Stelle.`); void refetch();
  };
  // wie bisher „Papierkorb leeren …“ (nur die Administration): was gerade gezeigt wird, endgültig – vorher die Frage
  const [leeren, setLeeren] = createSignal(false);
  const leerenJetzt = async () => {
    try { const r = await ruf<{ geloescht: number }>('/api/papierkorb/leeren', { eintraege: schritte().flatMap((s) => s.eintraege.map((x) => ({ objekt: x.objekt, id: x.id }))) });
      hinweis(`${r.geloescht} ${r.geloescht === 1 ? 'Eintrag' : 'Einträge'} endgültig gelöscht.`); setLeeren(false); void refetch(); }
    catch (err) { fehlerMelden(err); }
  };
  const gruppen = createMemo(() => { const g: [string, PapierkorbSchritt[]][] = [];
    for (const s of schritte()) { const t = tagGruppe(s.zeit), l = g.at(-1); if (l && l[0] === t) l[1].push(s); else g.push([t, [s]]); } return g; });
  return (
    <Rahmen schluessel="verwaltung.papierkorb" inhalt={<section class="blatt frei papierkorb"><Kartenrahmen label="Papierkorb" titel="Papierkorb"
      knoepfe={<Show when={daten()?.alle && schritte().length}><button type="button" class="knopf klein gefahr" onClick={() => setLeeren(true)}>Papierkorb leeren …</button></Show>}>
      <p class="still-text">{daten()?.alle ? 'Gelöschtes aus allen Apps und von allen Benutzer:innen – mit allem, was im selben Schritt mitging.' : 'Was du gelöscht hast – mit allem, was im selben Schritt mitging (Berichte, Fotos, Positionen …).'} „Wiederherstellen“ bringt es an seine alte Stelle.{daten() ? (daten()!.tage ? ` Nach ${daten()!.tage} Tagen wird endgültig gelöscht (Verwaltung → Büro → Papierkorb).` : ' Endgültig gelöscht wird nichts (Verwaltung → Büro → Papierkorb).') : ''}</p>
      <div class="pk-filter">
        <input class="suche" type="search" placeholder="Suchen …" aria-label="Im Papierkorb suchen" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} />
        <div class="pk-chips" role="group" aria-label="App">
          <button type="button" classList={{ an: !app() }} onClick={() => setApp('')}>Alle<small>{daten()?.schritte.length ?? 0}</small></button>
          <For each={apps()}>{([id, a]) => <button type="button" classList={{ an: app() === id }} onClick={() => setApp(id)}>{a.titel}<small>{a.n}</small></button>}</For>
        </div>
        <Show when={daten()?.alle && leute().length > 1}>
          <div class="pk-chips" role="group" aria-label="Gelöscht von">
            <button type="button" classList={{ an: !person() }} onClick={() => setPerson('')}>alle Personen</button>
            <For each={leute()}>{(w) => <button type="button" classList={{ an: person() === w }} onClick={() => setPerson(w)}>{w}</button>}</For>
          </div>
        </Show>
      </div>
      <Show when={daten()} fallback={<p class="still-text">Wird geladen …</p>}>
        <Show when={schritte().length} fallback={<p class="pk-leer">Der Papierkorb ist leer{app() || person() || suche() ? ' – für diese Auswahl' : ''}.</p>}>
          <For each={gruppen()}>{([titel, L]) => <>
            <h2 class="pk-gruppe">{titel}</h2>
            <ul class="pk-liste"><For each={L}>{(s) => { const e = s.eintraege[0]!, m = modell(e.objekt), p = e.projekt ? sicht.projekt?.[e.projekt]?.werte : undefined; return (
              <li class="pk-eintrag">
                <div class="pk-text"><span class="pk-art">{m.titel}{appVon(e.objekt) ? ` · ${appVon(e.objekt)!.name}` : ''}</span><b>{e.name || m.titel}</b>
                  <small>gelöscht {wann(s.zeit)}{daten()?.alle ? ` von ${s.wer}` : ''}{p ? ` · ${projektTitel(p)}` : ''}{s.eintraege.length > 1 ? ` · mit ${s.eintraege.length - 1} ${s.eintraege.length === 2 ? 'weiteren Eintrag' : 'weiteren Einträgen'}` : ''}</small></div>
                <button type="button" class="knopf klein" onClick={() => zurueck(s)}>Wiederherstellen</button>
              </li>); }}</For></ul></>}</For>
        </Show>
      </Show>
      <Show when={leeren()}>
        <Dialog titel="Papierkorb leeren" onAbbrechen={() => setLeeren(false)} knoepfe={<><button type="button" class="knopf" onClick={() => setLeeren(false)}>Abbrechen</button>
          <button type="button" class="knopf haupt gefahr" onClick={() => void leerenJetzt()}>Endgültig löschen</button></>}>
          <p>{app() || person() || suche() ? 'Die gezeigten' : 'Alle'} {schritte().reduce((n, s) => n + s.eintraege.length, 0)} Einträge werden endgültig gelöscht – mit ihrem Verlauf. Wiederherstellen geht danach nicht mehr.</p>
        </Dialog>
      </Show>
    </Kartenrahmen></section>} />
  );
}
