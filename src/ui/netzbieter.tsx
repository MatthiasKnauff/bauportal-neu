// Bieter:innen aus dem Netz (16.12.2026, Entscheidung: OpenStreetMap + Impressum): in der Bieterwahl „Im Netz suchen …“ –
// Firmen des Gewerks am Ort der Baustelle, mit Anschrift, Telefon, Internet; fehlt die E-Mail, kommt sie beim Übernehmen aus
// dem Impressum der Internetseite. Übernommene Firmen werden Adressen (Notiz „aus dem Netz“) und gleich Bieter:innen.
// Hinaus gehen nur Gewerk und Ort bzw. die Internetseite der Firma – kein Projekt, kein Name des Büros.
import type { NetzFirma } from '../kern/osmberufe';
import { For, Show, createSignal, type JSX } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import type { Zeile } from '../kern/befehl';
import { ruecklaufVon } from '../module/ava/rechnung';
import { darf, neueKennung, ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { heuteIso, datumText } from '../kern/datum';
import { anschriftText } from '../kern/werttext';

const schluessel = (n: string) => n.toLowerCase().replace(/gmbh|&|co\.?|kg|e\.\s?k\.|[^a-zäöüß0-9]/g, '');

/** Suchwort fürs Gewerk (zum Lesen und Ändern im Feld): aus „Dachdeckungsarbeiten“ wird „Dachdeckung“ – der Server übersetzt es in die Berufe von OpenStreetMap (kern/osmberufe.ts) */
export const gewerkSuchwort = (gewerk: string) => gewerk.split(/[,;/]| und /)[0]!.replace(/arbeiten$/i, '').replace(/-$/, '').trim();

export function NetzBieter(p: { gewerk: string; ort: string; lvTitel: string; onFirmen: (ids: string[]) => void; onZu: () => void }): JSX.Element {
  const [gewerk, setGewerk] = createSignal(p.gewerk), [ort, setOrt] = createSignal(p.ort);
  const [treffer, setTreffer] = createSignal<NetzFirma[] | null>(null), [wahl, setWahl] = createSignal<Set<number>>(new Set());
  const [laeuft, setLaeuft] = createSignal(false);
  const vorhanden = () => new Map(lebende('kontakt').filter((k) => k.werte.art !== 'person').map((k) => [schluessel(String(k.werte.name ?? '')), k.id]));
  const suchen = async () => {
    setLaeuft(true);
    try { const r = await ruf<{ vorschlaege: NetzFirma[] }>('/api/bieter/netz', { gewerk: gewerk(), ort: ort() }); setTreffer(r.vorschlaege); setWahl(new Set<number>()); }
    catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  if (gewerk().trim().length >= 3 && ort().trim().length >= 2) void suchen();
  const umschalten = (i: number) => { const n = new Set(wahl()); if (n.has(i)) n.delete(i); else n.add(i); setWahl(n); };
  const uebernehmen = async () => {
    const l = [...wahl()].map((i) => treffer()![i]!), da = vorhanden();
    setLaeuft(true);
    try {
      // E-Mail aus dem Impressum, wo sie fehlt (nebeneinander; eine Seite, die nicht antwortet, lässt das Feld leer)
      const mit = await Promise.all(l.map(async (f) => (f.email || !f.web || da.has(schluessel(f.name)) ? f
        : { ...f, ...await ruf<{ email: string; telefon: string }>('/api/kontakt/impressum', { web: f.web }).then((k) => ({ email: k.email, telefon: f.telefon || k.telefon }), () => ({})) })));
      const ids: string[] = [], neu = mit.flatMap((f) => {
        const alt = da.get(schluessel(f.name));
        if (alt) { ids.push(alt); return []; }
        const id = neueKennung(); ids.push(id);
        return [{ objekt: 'kontakt', art: 'anlegen' as const, objektId: id, werte: { name: f.name, art: 'firma', gewerk: gewerk() || null, strasse: f.strasse || null, plz: f.plz || null, ort: f.ort || null,
          telefon: f.telefon || null, email: f.email || null, web: f.web || null, notiz: `aus dem Netz (OpenStreetMap) als Bieter:in für ${p.lvTitel}, ${datumText(heuteIso())}` } }];
      });
      if (neu.length) ausfuehrenMehrere(neu, neu.length === 1 ? 'Firma aus dem Netz anlegen' : `${neu.length} Firmen aus dem Netz anlegen`);
      p.onFirmen(ids);
    } catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  return <Dialog titel="Bieter:innen im Netz suchen" breit onAbbrechen={p.onZu} geaendert={() => wahl().size > 0}
    knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button>
      <button type="button" class="knopf haupt" disabled={!wahl().size || laeuft()} onClick={() => void uebernehmen()}>{wahl().size ? `${wahl().size} übernehmen` : 'Übernehmen'}</button></>}>
    <form class="reihe nb-suche" onSubmit={(e) => { e.preventDefault(); void suchen(); }}>
      <label>Gewerk <input type="text" value={gewerk()} onInput={(e) => setGewerk(e.currentTarget.value)} /></label>
      <label>Ort <input type="text" value={ort()} onInput={(e) => setOrt(e.currentTarget.value)} /></label>
      <button type="submit" class="knopf" disabled={laeuft()}>Suchen</button>
    </form>
    <p class="still-text klein-text">Aus OpenStreetMap: Firmen des passenden Berufs im Umkreis von 25 km – nur, wer dort eingetragen ist. Fehlt die E-Mail, wird sie beim Übernehmen aus dem Impressum der Internetseite gelesen.</p>
    <Show when={treffer()} fallback={<p class="still-text">{laeuft() ? 'Suche läuft …' : ''}</p>}>{(t) =>
      <Show when={t().length} fallback={<p class="still-text">Nichts gefunden – anderes Wort fürs Gewerk (z. B. „Dachdecker“ statt „Dachdeckung“) oder einen größeren Ort versuchen.</p>}>
        <ul class="nb-liste"><For each={t()}>{(f, i) => { const da = () => vorhanden().has(schluessel(f.name));
          return <li><label class="nb-treffer"><input type="checkbox" checked={wahl().has(i())} onChange={() => umschalten(i())} />
            <span><b>{f.name}</b><Show when={da()}> <small class="still-text">· schon in den Adressen</small></Show>
              <small class="still-text">{anschriftText(f)}</small>
              <small class="still-text">{[f.telefon, f.email, f.web.replace(/^https?:\/\//, '')].filter(Boolean).join(' · ') || 'ohne Telefon und E-Mail'}</small></span></label></li>; }}</For></ul>
      </Show>}</Show>
  </Dialog>;
}

/** Nach der Vergabe (Entscheidung 16.12.2026 „fragen, ob entfernen“): Firmen aus der Netzsuche, die nicht angeboten haben und sonst
 *  nirgends Bieter:in sind – aus den Adressen nehmen oder behalten. Gefragt wird einmal; „Behalten“ vermerkt es an der Adresse. */
export function NetzAufraeumen(p: { lv: Zeile }): JSX.Element {
  const kandidaten = () => {
    if (!['vergeben', 'aufgehoben'].includes(String(p.lv.werte.status ?? ''))) return [];
    const hier = lebendeMit('angebot', 'lv', p.lv.id);
    return hier.filter((a) => ruecklaufVon(a) !== 'abgegeben').map((a) => sicht.kontakt?.[String(a.werte.bieter)]).filter((k): k is Zeile => !!k && !k.geloescht
      && /^aus dem Netz/.test(String(k.werte.notiz ?? '')) && !/behalten/.test(String(k.werte.notiz ?? ''))
      && lebendeMit('angebot', 'bieter', k.id).every((x) => x.werte.lv === p.lv.id));
  };
  const entfernen = () => { const l = kandidaten();
    ausfuehrenMehrere(l.map((k) => ({ objekt: 'kontakt', art: 'loeschen' as const, objektId: k.id })), l.length === 1 ? 'Firma aus dem Netz entfernen' : `${l.length} Firmen aus dem Netz entfernen`);
    hinweis(`${l.length === 1 ? 'Die Firma ist' : `${l.length} Firmen sind`} aus den Adressen genommen (im Angebotsverlauf bleibt der Name).`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  const behalten = () => { const l = kandidaten();
    ausfuehrenMehrere(l.map((k) => ({ objekt: 'kontakt', art: 'aendern' as const, objektId: k.id, werte: { notiz: `${String(k.werte.notiz ?? '')} – behalten` } })), 'Firmen aus dem Netz behalten'); };
  return <Show when={kandidaten().length && darf('kontakt', 'loeschen')}>
    <div class="hinweis-kasten vr-jetzt"><span><b>{kandidaten().length} {kandidaten().length === 1 ? 'Firma' : 'Firmen'} aus der Netzsuche {kandidaten().length === 1 ? 'hat' : 'haben'} nicht angeboten</b>
      <small> {kandidaten().map((k) => String(k.werte.name ?? '')).join(', ')} – aus den Adressen entfernen?</small></span>
      <span class="reihe"><button type="button" class="knopf" onClick={behalten}>Behalten</button><button type="button" class="knopf haupt" onClick={entfernen}>Entfernen</button></span></div>
  </Show>;
}
