// Projektordner nach der Projektvorlage des Büros (wie bisher): nach „Anlegen“ eines Projekts fragt ein Fenster, ob der Ordner auf
// dem Dateiserver nach der Vorlage angelegt werden soll; liegen dort schon lose Dateien, steht je Datei ein Vorschlag, wohin sie gehört.
// Gibt es den Ordner schon mit Unterordnern, wird er nur zugeordnet. Ist die Ablage nicht eingerichtet, passiert nichts.
// Der Testserver liest die Ablage nur – er sagt das im Fenster und legt nichts an. Server: server/ablage.ts (/api/ablage/projektordner).
import { For, Show, createSignal } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ausfuehren, beimServer, nachEigenemSchritt, sicht } from './unterbau/abgleich';
import { ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { darf } from './unterbau/api';
import type { Knopf } from './baukasten/menueleiste';
import { OrdnerFenster } from './ordnerfenster';

interface Stand { zustand: 'neu' | 'leer' | 'dateien' | 'fertig' | 'ohne_vorlage'; pfad: string; kuerzel: string; vorlage: string; ordner: string[]; dateien: { name: string; ziel: string }[]; testserver: boolean; zugeordnet: boolean }

const [offen, setOffen] = createSignal<{ projekt: string; stand: Stand } | null>(null);
const name = (id: string) => String(sicht.projekt?.[id]?.werte.name ?? '');
const zuordnen = (id: string, pfad: string) => ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: id, werte: { ordner: pfad } }, `Ordner von „${name(id)}“ zuordnen`);

/** Nach dem Anlegen eines Projekts (Anpassung „nachNeu“, Projektwahl) – oder nachträglich über „Projektordner anlegen …“
 *  (ausdruecklich, 08.12.2026: z. B. war die Ablage beim Anlegen noch nicht erreichbar): fragt den Dateiserver und öffnet bei Bedarf
 *  das Fenster. Nach dem Anlegen passiert ohne Ablage still nichts (wie bisher); auf Zuruf sagt es, warum nicht. */
export async function projektordnerFragen(projekt: string, ausdruecklich = false): Promise<void> {
  await beimServer(projekt);   // erst wenn der Server das neue Projekt kennt
  let s: Stand;
  try { s = await ruf<Stand>(`/api/ablage/projektordner?projekt=${encodeURIComponent(projekt)}`); }
  catch (e) { if (ausdruecklich) fehlerMelden(e); return; }   // Ablage nicht eingerichtet oder nicht erreichbar
  if (s.zustand === 'fertig') {
    if (!s.zugeordnet) { zuordnen(projekt, s.pfad); hinweis(`Den Projektordner „${s.pfad}“ gibt es schon – er ist jetzt zugeordnet.`); }
    else if (ausdruecklich) hinweis(`Das Projekt hat seinen Ordner schon: „${s.pfad}“.`);
    return;
  }
  if (s.zustand === 'ohne_vorlage') {
    if (ausdruecklich) hinweis('In der Freigabe gibt es keine Projektvorlage (Ordner „… Projektvorlage …“ oder Verwaltung → Ablage & Server → Projektvorlage) – den Ordner bitte von Hand anlegen und zuordnen.', { art: 'fehler' });
    return;
  }
  setOffen({ projekt, stand: s });
}

/** Knopf für Pläne & Dateien: solange dem Projekt kein Ordner zugeordnet ist (dieselbe Frage wie nach dem Anlegen). */
export const projektordnerKnopf = (projekt: string | undefined): Knopf[] =>
  (projekt && !String(sicht.projekt?.[projekt]?.werte.ordner ?? '').trim() && darf('projekt', 'schreiben')
    ? [{ titel: 'Projektordner anlegen …', zeichen: 'dateien', gruppe: 'Ansicht', tun: () => void projektordnerFragen(projekt, true) }] : []);

export function ProjektordnerFenster() {
  return <><Show when={offen()}>{(o) => <Fenster projekt={o().projekt} stand={o().stand} />}</Show>
    <Show when={namen()} keyed>{(o) => <Namen projekt={o.projekt} stand={o.stand} stammAn={o.stammAn} />}</Show></>;
}

// ---------- Ordnernamen angleichen (08.12.2026) ----------
// Für Projekte, die ihren Ordner schon haben: Unterordner und Dateien mit dem Kürzel der Vorlage („A000 …“) bekommen das Kürzel des
// Projekts, der Stammordner heißt wie das Projekt. Immer erst die Vorschau; umbenannt wird nur auf dem Produktivserver.
interface Namenstand { pfad: string; kuerzel: string; vorlagenKuerzel: string; umbenennen: { pfad: string; name: string }[]; stamm: { alt: string; neu: string; vorschlag: boolean } | null; testserver: boolean }
const [namen, setNamen] = createSignal<{ projekt: string; stand: Namenstand; stammAn?: boolean } | null>(null);
/** Fragt den Dateiserver und öffnet die Vorschau – sagt es, wenn nichts anzugleichen ist. stamm: auch dann öffnen, wenn nur der Stammordner anders heißt (nach geändertem Projektnamen). */
export async function ordnernamenFragen(projekt: string, nurWennNoetig = false, nachNamen = false): Promise<void> {
  let s: Namenstand;
  try { s = await ruf<Namenstand>(`/api/ablage/ordnernamen?projekt=${encodeURIComponent(projekt)}`); }
  catch (e) { if (!nurWennNoetig) fehlerMelden(e); return; }
  if (!s.umbenennen.length && !s.stamm) { if (!nurWennNoetig) hinweis('Die Namen im Projektordner passen schon – es ist nichts anzugleichen.'); return; }
  if (nachNamen && !s.stamm) return;   // nach geändertem Projektnamen nur fragen, wenn der Stammordner jetzt anders heißt
  setNamen({ projekt, stand: s, stammAn: nachNamen });
}
/** Knopf für Pläne & Dateien, sobald dem Projekt ein Ordner zugeordnet ist. */
export const ordnernamenKnopf = (projekt: string | undefined): Knopf[] =>
  (projekt && String(sicht.projekt?.[projekt]?.werte.ordner ?? '').trim() && darf('projekt', 'schreiben')
    ? [{ titel: 'Ordnernamen angleichen …', zeichen: 'dateien', gruppe: 'Ansicht', tun: () => void ordnernamenFragen(projekt) }] : []);

// Projektname (oder -nummer) geändert und das Projekt hat schon seinen Ordner: fragen, ob die Namen auf dem Dateiserver mitgehen
// (Wunsch 08.12.2026) – nicht bei Rückgängig/Wiederholen; die Vorschau zeigt, was umbenannt würde.
nachEigenemSchritt.add(({ wieder }) => {
  for (const v of wieder) {
    if (v.objekt !== 'projekt' || v.art !== 'aendern' || !v.werte || !('name' in v.werte || 'nummer' in v.werte)) continue;
    if (!String(sicht.projekt?.[v.objektId]?.werte.ordner ?? '').trim() || !darf('projekt', 'schreiben')) continue;
    void beimServer(v.objektId).then(() => ordnernamenFragen(v.objektId, true, true));
  }
});

function Namen(p: { projekt: string; stand: Namenstand; stammAn?: boolean }) {
  const id = p.projekt;
  const [s, setS] = createSignal(p.stand), [kz, setKz] = createSignal<string | null>(null), [liest, setLiest] = createSignal(false), [laeuft, setLaeuft] = createSignal(false);
  const [inhalt, setInhalt] = createSignal(true), [stamm, setStamm] = createSignal(!!p.stand.stamm?.vorschlag || (!!p.stammAn && !!p.stand.stamm));
  const neuLesen = async (k: string) => { setKz(k); setLiest(true);
    try { setS(await ruf<Namenstand>(`/api/ablage/ordnernamen?projekt=${encodeURIComponent(id)}&kuerzel=${encodeURIComponent(k)}`)); } catch (e) { fehlerMelden(e); } finally { setLiest(false); } };
  const zahl = () => (inhalt() ? s().umbenennen.length : 0) + (stamm() && s().stamm ? 1 : 0);
  const los = async () => {
    setLaeuft(true);
    try {
      const r = await ruf<{ testserver: boolean; umbenannt: number; stamm: boolean; fehler: string[] }>('/api/ablage/ordnernamen', { projekt: id, ...(kz() == null ? {} : { kuerzel: kz()! }), inhalt: inhalt(), stamm: stamm() });
      setNamen(null);
      if (r.testserver) { hinweis('Testserver: nichts umbenannt (die Ablage wird hier nur gelesen).'); return; }
      void import('./dateien').then((m) => m.ordnerNeuLesen(id));   // Pläne & Dateien liest die Ordner neu
      hinweis(`${r.umbenannt} ${r.umbenannt === 1 ? 'Name' : 'Namen'} angeglichen${r.stamm ? ', Stammordner umbenannt' : ''}.${r.fehler.length ? ` Nicht umbenannt: ${r.fehler.slice(0, 3).join(' · ')}` : ''}`, r.fehler.length ? { art: 'fehler' } : {});
    } catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  // Vorschau oben nach unten (der Server benennt die tiefsten zuerst um)
  const zeilen = () => [...s().umbenennen].sort((a, b) => a.pfad.localeCompare(b.pfad, 'de', { numeric: true }));
  return (
    <Dialog titel="Ordnernamen angleichen" breit onAbbrechen={() => setNamen(null)}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setNamen(null)}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={laeuft() || !zahl()} onClick={() => void los()}>{laeuft() ? 'benennt um …' : `${zahl()} umbenennen`}</button></>}>
      <p>Projektordner „{s().pfad}“ von „{name(id)}“: Diese Namen auf dem Dateiserver passen nicht zum Projekt. Nichts wird gelöscht oder verschoben – nur umbenannt; Dokumente des Projekts ziehen mit.</p>
      <Show when={s().stamm}>{(x) => <label class="haken-zeile"><input type="checkbox" checked={stamm()} onChange={(e) => setStamm(e.currentTarget.checked)} />
        <span><b>Stammordner:</b> „{x().alt}“ → „{x().neu}“</span></label>}</Show>
      <Show when={s().vorlagenKuerzel}>
        <div class="po-ort">
          <label class="haken-zeile"><input type="checkbox" checked={inhalt()} disabled={!s().umbenennen.length} onChange={(e) => setInhalt(e.currentTarget.checked)} /> <b>Ordner und Dateien darin:</b></label>
          <span class="still-text">Kürzel „{s().vorlagenKuerzel}“ →</span>
          <input class="po-kuerzel" value={s().kuerzel} aria-label="Kürzel des Projekts" onChange={(e) => void neuLesen(e.currentTarget.value.trim())} />
          <span class="still-text">{s().kuerzel ? '' : '(ohne Kürzel)'} {s().umbenennen.length} {s().umbenennen.length === 1 ? 'Name' : 'Namen'}</span>
          <Show when={liest()}><span class="still-text">liest …</span></Show>
        </div>
      </Show>
      <Show when={zeilen().length}><div class="tl-pruefung po-namen" role="list" aria-label="Vorschau der neuen Namen">
        <For each={zeilen().slice(0, 400)}>{(z) => <div role="listitem" class="po-name"><span class="still-text">{z.pfad}</span><span>→ <b>{z.name}</b></span></div>}</For>
        <Show when={zeilen().length > 400}><div class="po-name still-text">… und {zeilen().length - 400} weitere</div></Show>
      </div></Show>
      <Show when={s().testserver}><p class="hinweis-kasten">Testserver: Die Ablage wird nur gelesen – hier siehst du die Vorschau, umbenannt wird auf dem Produktivserver.</p></Show>
    </Dialog>
  );
}

function Fenster(p: { projekt: string; stand: Stand }) {
  const id = p.projekt, start = p.stand;   // fest: nach dem Schließen gibt es die Angaben des Fensters nicht mehr
  // Ort abweichend vom Vorschlag (08.12.2026): übergeordneten Ordner wählen und/oder den Namen ändern – der Stand dort wird neu gelesen
  const [st, setSt] = createSignal(start), s = () => st();
  const teile = (x: string) => { const t = x.split('/'); return { oben: t.slice(0, -1).join('/'), name: t[t.length - 1] ?? '' }; };
  const [oben, setOben] = createSignal(teile(start.pfad).oben), [nameO, setNameO] = createSignal(teile(start.pfad).name);
  const [waehlen, setWaehlen] = createSignal(false), [liest, setLiest] = createSignal(false);
  const wunsch = () => [oben(), nameO().replace(/[\\/:*?"<>|]+/g, '-').trim()].filter(Boolean).join('/');
  const anders = () => wunsch() !== start.pfad;
  // Kürzel für Ordner und Dateien der Vorlage: Vorschlag vom Server (Projektnummer, sonst erstes Wort des Ordnernamens) – änderbar, auch leer
  const [kz, setKz] = createSignal<string | null>(null);
  const mit = () => `${anders() ? `&pfad=${encodeURIComponent(wunsch())}` : ''}${kz() == null ? '' : `&kuerzel=${encodeURIComponent(kz()!)}`}`;
  const neuLesen = async () => {
    if (!nameO().trim()) return;
    setLiest(true);
    try { const n = await ruf<Stand>(`/api/ablage/projektordner?projekt=${encodeURIComponent(id)}${mit()}`); setSt(n); setZiele(Object.fromEntries(n.dateien.map((d) => [d.name, d.ziel]))); }
    catch (e) { fehlerMelden(e); } finally { setLiest(false); }
  };
  const [ziele, setZiele] = createSignal<Record<string, string>>(Object.fromEntries(start.dateien.map((d) => [d.name, d.ziel])));
  const [laeuft, setLaeuft] = createSignal(false);
  const kopf = () => s().zustand === 'neu' ? `Für „${name(id)}“ gibt es auf dem Dateiserver noch keinen Projektordner.`
    : s().zustand === 'leer' ? `Der Projektordner von „${name(id)}“ ist noch leer.`
      : s().zustand === 'fertig' ? `Am gewählten Ort gibt es schon einen eingerichteten Ordner – er wird „${name(id)}“ nur zugeordnet.`
        : `Im Projektordner von „${name(id)}“ liegen ${s().dateien.length === 1 ? 'eine Datei' : `${s().dateien.length} Dateien`}, aber noch keine Ordner.`;
  const optionen = () => [{ wert: '', titel: 'bleibt liegen' }, ...s().ordner.map((o) => ({ wert: o, titel: o }))];
  const anlegen = async () => {
    setLaeuft(true);
    try {
      const r = await ruf<{ testserver: boolean; pfad: string; ordner: number; dateien: number; einsortiert: number; fehler: string[]; vorhanden?: boolean }>('/api/ablage/projektordner',
        { projekt: id, ...(anders() ? { pfad: wunsch() } : {}), ...(kz() == null ? {} : { kuerzel: kz()! }), zuordnung: Object.entries(ziele()).filter(([, z]) => z).map(([name, ziel]) => ({ name, ziel })) });
      setOffen(null);
      if (r.vorhanden) { zuordnen(id, r.pfad); hinweis(`Den Ordner „${r.pfad}“ gibt es schon – er ist jetzt zugeordnet.`); return; }
      if (r.testserver) { hinweis('Testserver: Projektordner nicht angelegt (die Ablage wird hier nur gelesen).'); return; }
      if (anders() || !sicht.projekt?.[id]?.werte.ordner) zuordnen(id, r.pfad);
      hinweis(`Projektordner angelegt – ${r.ordner} Ordner${r.dateien ? `, ${r.dateien} Datei${r.dateien === 1 ? '' : 'en'} aus der Vorlage` : ''}${r.einsortiert ? `, ${r.einsortiert} einsortiert` : ''}.${r.fehler.length ? ` Hinweise: ${r.fehler.slice(0, 3).join(' · ')}` : ''}`,
        r.fehler.length ? { art: 'fehler' } : {});
    } catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  return (
    <Dialog titel="Projektordner anlegen?" breit onAbbrechen={() => setOffen(null)}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setOffen(null)}>Nicht jetzt</button>
        <button type="button" class="knopf haupt" disabled={laeuft()} onClick={() => void anlegen()}>{laeuft() ? 'legt an …' : s().zustand === 'fertig' ? 'Zuordnen' : 'Anlegen'}</button></>}>
      <p>{kopf()}{s().zustand === 'fertig' ? '' : ' Soll er nach der Projektvorlage des Büros angelegt werden?'}</p>
      <div class="po-ort">
        <span class="still-text">Ort</span>
        <span class="po-oben" title={oben() || 'oberster Ordner der Freigabe'}>{oben() || 'oberster Ordner'} /</span>
        <input value={nameO()} aria-label="Name des Projektordners" onChange={(e) => { setNameO(e.currentTarget.value); void neuLesen(); }} />
        <button type="button" class="knopf klein" onClick={() => setWaehlen(true)}>ändern …</button>
        <Show when={anders() || kz() != null}><button type="button" class="knopf klein still" title="zurück zum Vorschlag" onClick={() => { setOben(teile(start.pfad).oben); setNameO(teile(start.pfad).name); setKz(null); setSt(start); setZiele(Object.fromEntries(start.dateien.map((d) => [d.name, d.ziel]))); }}>Vorschlag</button></Show>
        <Show when={liest()}><span class="still-text">liest …</span></Show>
      </div>
      <Show when={s().zustand !== 'fertig'}><div class="po-ort">
        <span class="still-text">Kürzel</span>
        <input class="po-kuerzel" value={s().kuerzel} aria-label="Kürzel für Ordner und Dateien" onChange={(e) => { setKz(e.currentTarget.value.trim()); void neuLesen(); }} />
        <span class="still-text">{s().kuerzel ? `steht vor jedem Ordner und jeder Datei aus der Vorlage – z. B. „${s().ordner[0] ?? s().kuerzel}“` : `ohne Kürzel – z. B. „${s().ordner[0] ?? ''}“`}</span>
      </div></Show>
      <Show when={s().vorlage}><p class="still-text">Vorlage: {s().vorlage}</p></Show>
      <Show when={s().ordner.length}><details class="po-ordner"><summary>{s().ordner.length} Ordner der Vorlage</summary><ul><For each={s().ordner}>{(o) => <li>{o}</li>}</For></ul></details></Show>
      <Show when={s().dateien.length}>
        <p><b>Dateien einsortieren</b> <span class="still-text">– Vorschlag je Datei, änderbar; was nicht passt, bleibt liegen</span></p>
        <div class="po-dateien"><For each={s().dateien}>{(d) => (
          <div class="po-datei"><span title={d.name}>{d.name}</span>
            <Auswahlliste titel={`Ziel für ${d.name}`} optionen={optionen()} wert={ziele()[d.name] ?? ''} onWert={(w) => setZiele({ ...ziele(), [d.name]: w ?? '' })} /></div>)}</For></div>
      </Show>
      <Show when={s().testserver}><p class="hinweis-kasten">Testserver: Die Ablage wird nur gelesen – es wird nichts angelegt oder verschoben.</p></Show>
      <Show when={waehlen()}><OrdnerFenster start={oben()} onZu={() => setWaehlen(false)} onWahl={(pfad) => { setWaehlen(false); setOben(pfad); void neuLesen(); }} /></Show>
    </Dialog>
  );
}
