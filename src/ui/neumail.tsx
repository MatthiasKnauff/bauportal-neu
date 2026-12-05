// Verwaltung → Neuigkeiten-Mail (wie im bisherigen Bauportal seit 30.11.2026, Mock „Neuigkeiten-Mail“ N-1 … N-4 alle A): Meldungen
// zusammenstellen und als gestaltete Mail an eine Adresse schicken. Links, was in der Mail steht (↑ ↓ ✕) und „Was ist neu“ zum Aufnehmen
// (verschickte grau); Mitte An, Betreff, Einleitung und die gewählte Meldung; rechts die Vorschau – dieselbe Mail wie beim Versand
// (kern/rundmail.ts). Jede Änderung ist ein Befehl (Rückgängig); Texte werden beim Verlassen des Felds übernommen.
// Je Person ein Entwurf (Objekt „rundmail“); gesendet wird über den Postausgang (server/rundmail.ts).
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { NEUIGKEITEN } from '../kern/neuigkeiten';
import { FARBE, mailHtml, meldungenLesen, type Meldung } from '../kern/rundmail';
import { Rahmen } from './baukasten/rahmen';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { pngSenden } from './baukasten/unterschrift';
import { verkleinern } from './buerodatei';
import { ausfuehren, sicht } from './unterbau/abgleich';
import { ich, neueKennung, ruf, zustand } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { datumText as datum } from '../kern/datum';

const GROESSE = 400 * 1024;   // wie der Baustein Bild (server/bild.ts)

/** Bild für die Mail: im Browser verkleinert (PNG, bis es in den Baustein Bild passt), dann abgelegt – Antwort: seine Kennung. */
async function bildAblegen(datei: File): Promise<string> {
  let rand = { breite: 1100, hoehe: 1600 }, png = await verkleinern(datei, rand);
  for (let i = 0; png.size > GROESSE && i < 5; i++) { rand = { breite: Math.round(rand.breite * 0.75), hoehe: Math.round(rand.hoehe * 0.75) }; png = await verkleinern(datei, rand); }
  return (await pngSenden('/api/bild', png)).id!;
}

export function NeuigkeitenMail() {
  const alle = () => Object.values(sicht.rundmail ?? {}).filter((x) => !x.geloescht);
  const entwurf = createMemo(() => alle().filter((x) => x.werte.von === ich().id && x.werte.stand !== 'verschickt')[0]);   // je Person ein Entwurf
  const M = createMemo(() => meldungenLesen(entwurf()?.werte.meldungen));
  const verschickt = createMemo(() => { const v = new Map<string, string>(); for (const x of alle()) if (x.werte.stand === 'verschickt') for (const m of meldungenLesen(x.werte.meldungen)) if (m.nid) v.set(m.nid, String(x.werte.verschickt_am ?? '').slice(0, 10)); return v; });
  const [akt, setAkt] = createSignal('');
  const [suche, setSuche] = createSignal('');
  const [frage, setFrage] = createSignal(false);
  const m = () => M().find((x) => x.k === akt()) ?? M()[0];
  const module = () => zustand()?.module ?? [];
  const appName = (id: string) => module().find((x) => x.id === id)?.name ?? (id || 'Überall');

  /** Ein Schritt: Felder der Mail ändern – gibt es noch keinen Entwurf, entsteht er dabei. */
  const setzen = (werte: Record<string, string>, titel: string) => {
    const e = entwurf();
    if (e) ausfuehren({ objekt: 'rundmail', art: 'aendern', objektId: e.id, werte }, titel);
    else ausfuehren({ objekt: 'rundmail', art: 'anlegen', objektId: neueKennung(), werte: { von: ich().id, stand: 'entwurf', betreff: 'Neu im Bauportal', meldungen: '[]', ...werte } }, titel);
  };
  const meldungenSetzen = (l: Meldung[], titel: string) => setzen({ meldungen: JSON.stringify(l) }, titel);
  const aendern = (k: string, w: Partial<Meldung>, titel: string) => meldungenSetzen(M().map((x) => (x.k === k ? { ...x, ...w } : x)), titel);
  const aufnehmen = (x: Meldung) => { meldungenSetzen([...M(), x], `„${x.titel || 'Freie Meldung'}“ in die Mail`); setAkt(x.k); };
  const neueK = () => Math.random().toString(36).slice(2, 12);

  const neuigkeiten = createMemo(() => {
    const drin = new Set(M().map((x) => x.nid).filter(Boolean)), w = suche().toLowerCase().split(/\s+/).filter(Boolean);
    return [...NEUIGKEITEN].sort((a, b) => b.zeit.localeCompare(a.zeit)).filter((n) => !drin.has(n.id) && w.every((x) => `${n.titel} ${n.text} ${appName(n.app ?? '')}`.toLowerCase().includes(x))).slice(0, 80);
  });
  const vorschau = createMemo(() => mailHtml({ betreff: String(entwurf()?.werte.betreff ?? 'Neu im Bauportal'), einleitung: String(entwurf()?.werte.einleitung ?? ''), meldungen: M() },
    { buero: String(Object.values(sicht.buero ?? {})[0]?.werte.name ?? ''), farbe: FARBE, logo: Object.values(sicht.buero ?? {})[0]?.werte.logo ? '/api/buero/datei/logo' : '', wer: ich().name,
      adresse: location.origin, bild: (id) => `/api/bild/${id}` }));

  const bild = async (datei: File | undefined) => {
    const x = m(); if (!datei || !x) return;
    if (!/^image\//.test(datei.type)) { hinweis('Bitte ein Bild wählen (PNG, JPG oder WebP).', { art: 'fehler' }); return; }
    try { aendern(x.k, { bild: await bildAblegen(datei) }, 'Bild einfügen'); } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); }
  };
  const senden = async (test: boolean) => {
    const e = entwurf(); if (!e) return;
    try { const r = await ruf<{ an: string }>('/api/rundmail/senden', { id: e.id, test }); hinweis(test ? `Test an ${r.an} – steht im Postausgang.` : `An ${r.an} – steht im Postausgang und geht gleich hinaus.`); }
    catch (err) { hinweis((err as Error).message, { art: 'fehler' }); }
  };

  const links = () => (
    <div class="nm-li">
      <h3 class="nm-g">In dieser Mail ({M().length})</h3>
      <Show when={M().length} fallback={<p class="still-text klein-text">Noch leer – unten eine Neuigkeit anklicken oder „Freie Meldung“.</p>}>
        <For each={M()}>{(x, i) => (
          <div class="nm-e" classList={{ an: x.k === m()?.k }} onClick={() => setAkt(x.k)}>
            <span><b>{x.titel || '(ohne Überschrift)'}</b><small>{x.quelle === 'neu' ? appName(x.app) : 'frei'} · {x.schild === 'gewusst' ? 'Schon gewusst?' : 'Neu'}</small></span>
            <span class="nm-k" onClick={(ev) => ev.stopPropagation()}>
              <button type="button" title="nach oben" disabled={!i()} onClick={() => { const l = [...M()]; [l[i() - 1], l[i()]] = [l[i()]!, l[i() - 1]!]; meldungenSetzen(l, 'Reihenfolge ändern'); }}>↑</button>
              <button type="button" title="nach unten" disabled={i() === M().length - 1} onClick={() => { const l = [...M()]; [l[i() + 1], l[i()]] = [l[i()]!, l[i() + 1]!]; meldungenSetzen(l, 'Reihenfolge ändern'); }}>↓</button>
              <button type="button" title="aus der Mail nehmen" onClick={() => meldungenSetzen(M().filter((y) => y.k !== x.k), `„${x.titel}“ aus der Mail nehmen`)}>✕</button>
            </span>
          </div>)}</For>
      </Show>
      <h3 class="nm-g">Aus „Was ist neu“</h3>
      <input type="search" class="nm-q" placeholder="Suchen …" aria-label="Neuigkeiten suchen" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} />
      <For each={neuigkeiten()}>{(n) => (
        <div class="nm-e" classList={{ weg: verschickt().has(n.id) }} title="In die Mail aufnehmen"
          onClick={() => aufnehmen({ k: neueK(), quelle: 'neu', nid: n.id, schild: 'neu', titel: n.titel, text: n.text, schritte: [], bild: '', app: n.app ?? '', ansicht: n.ansicht ?? '' })}>
          <span>{n.titel}<small>{appName(n.app ?? '')} · {datum(n.zeit)}{verschickt().has(n.id) ? ` · verschickt am ${datum(verschickt().get(n.id)!)}` : ''}</small></span><span class="nm-k">＋</span>
        </div>)}</For>
    </div>
  );

  const feld = (id: string, titel: string, wert: string, setze: (v: string) => void, lang = false, platz = '') => (
    <div class="feld"><label for={id}>{titel}</label>
      {lang ? <textarea id={id} rows={4} placeholder={platz} value={wert} onChange={(e) => setze(e.currentTarget.value.trim())} />
        : <input id={id} placeholder={platz} value={wert} onChange={(e) => setze(e.currentTarget.value.trim())} />}</div>);

  const mitte = () => (
    <section class="blatt frei nm-ed" onPaste={(e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f && m()) { e.preventDefault(); void bild(f); } }}>
      <Kartenrahmen label="Neuigkeiten-Mail" titel="Neuigkeiten-Mail"><div class="nm-formular">
      {feld('nm-an', 'An (E-Mail)', String(entwurf()?.werte.an ?? ''), (v) => setzen({ an: v }, 'Empfänger:in ändern'), false, 'name@buero.de')}
      {feld('nm-betreff', 'Betreff', String(entwurf()?.werte.betreff ?? 'Neu im Bauportal'), (v) => setzen({ betreff: v }, 'Betreff ändern'))}
      {feld('nm-einl', 'Einleitung (optional)', String(entwurf()?.werte.einleitung ?? ''), (v) => setzen({ einleitung: v }, 'Einleitung ändern'), true, 'Hallo zusammen, …')}
      <Show when={m()} keyed>{(x) => (
        <div class="nm-bl">
          <div class="nm-ch">Schild:
            <button type="button" class="knopf klein" classList={{ haupt: x.schild === 'neu' }} onClick={() => aendern(x.k, { schild: 'neu' }, 'Schild „Neu“')}>Neu</button>
            <button type="button" class="knopf klein" classList={{ haupt: x.schild === 'gewusst' }} onClick={() => aendern(x.k, { schild: 'gewusst' }, 'Schild „Schon gewusst?“')}>Schon gewusst?</button></div>
          {feld(`nm-t-${x.k}`, 'Überschrift', x.titel, (v) => aendern(x.k, { titel: v }, 'Überschrift ändern'))}
          {feld(`nm-x-${x.k}`, 'Erklärung', x.text, (v) => aendern(x.k, { text: v }, 'Erklärung ändern'), true)}
          <div class="feld"><span class="still-text klein-text">Bild (optional) – Datei wählen oder ein Bildschirmfoto mit Strg+V hier einfügen</span>
            <div class="melden-bild">
              <Show when={x.bild} fallback={<label class="knopf">＋ Bild …<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void bild(e.currentTarget.files?.[0])} /></label>}>
                <div class="melden-vorschau"><img src={`/api/bild/${x.bild}`} alt="Bild der Meldung" /><button type="button" class="knopf klein" aria-label="Bild entfernen" onClick={() => aendern(x.k, { bild: '' }, 'Bild entfernen')}>✕</button></div>
              </Show></div></div>
          {feld(`nm-s-${x.k}`, 'Schritte (optional, je Zeile einer)', x.schritte.join('\n'), (v) => aendern(x.k, { schritte: v.split('\n').map((s) => s.trim()).filter(Boolean) }, 'Schritte ändern'), true)}
          <Show when={x.quelle === 'frei'} fallback={<p class="still-text klein-text">Der Knopf „Im Bauportal ansehen“ öffnet {appName(x.app)} und zeigt diese Neuigkeit an ihrer Stelle.</p>}>
            <div class="feld"><label>Knopf „Im Bauportal ansehen“ öffnet</label>
              <Auswahlliste titel="App" wert={x.app} optionen={[{ wert: '', titel: 'keinen Knopf' }, ...module().map((y) => ({ wert: y.id, titel: y.name }))]}
                onWert={(w) => aendern(x.k, { app: w, ansicht: '' }, 'Ziel des Knopfs ändern')} /></div>
            <Show when={x.app}>
              <div class="feld"><label>Ansicht</label>
                <Auswahlliste titel="Ansicht" wert={x.ansicht} optionen={[{ wert: '', titel: 'erste Ansicht' }, ...(module().find((y) => y.id === x.app)?.ansichten ?? []).map((a) => ({ wert: a.id, titel: a.titel }))]}
                  onWert={(w) => aendern(x.k, { ansicht: w }, 'Ziel des Knopfs ändern')} /></div>
            </Show>
          </Show>
        </div>)}</Show>
      </div></Kartenrahmen>
    </section>
  );

  return (
    <>
      <Rahmen schluessel="verwaltung.neumail"
        knoepfe={[{ titel: 'Freie Meldung', gruppe: 'Neu', tun: () => aufnehmen({ k: neueK(), quelle: 'frei', nid: '', schild: 'gewusst', titel: '', text: '', schritte: [], bild: '', app: '', ansicht: '' }) },
          { titel: 'Test an mich', gruppe: 'Senden', gesperrt: !M().length, tun: () => void senden(true) },
          { titel: 'Senden …', gruppe: 'Senden', haupt: true, gesperrt: !M().length, tun: () => setFrage(true) }]}
        baum={links()} baumTitel="Meldungen" inhalt={mitte()}
        details={<iframe class="nm-vs" title="Vorschau der Mail" sandbox="allow-same-origin" srcdoc={vorschau()} />} detailsTitel="Vorschau" />
      <Show when={frage()}>
        <Dialog titel="Mail senden?" onAbbrechen={() => setFrage(false)}
          knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setFrage(false)}>Abbrechen</button>
            <button type="button" class="knopf haupt" onClick={() => { setFrage(false); void senden(false); }}>Senden</button></>}>
          <p>Die Mail mit {M().length === 1 ? 'einer Meldung' : `${M().length} Meldungen`} an {String(entwurf()?.werte.an || '(keine Adresse)')} senden? Sie geht über den Postausgang hinaus.</p>
        </Dialog>
      </Show>
    </>
  );
}
