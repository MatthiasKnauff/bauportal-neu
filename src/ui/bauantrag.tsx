// App Bauantrag in der Oberfläche (wie bisher): Schritte als Abfolge oben, je Schritt die Angaben mit Herkunft. Jede Angabe steht dort, wo
// sie hingehört (Antrag, Projekt, Adressen, Konto, Büro) – geändert wird sie dort, mit denselben Bausteinen wie überall (Feldeingabe,
// Detailkarte-Raster, Auswahlliste). Leere Felder zeigen, was die Quellen vorschlagen (wie das Erben). Gerechnet: module/bauantrag/antrag.ts.
import { For, Show, createMemo, createResource, createSignal, onCleanup, useContext, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { gilt, type Feld, type Wert } from '../kern/modell';
import { ANTRAG_FELDER, BAUVORLAGEN, SCHRITTE, ZIEL_OBJEKT, bvStand, erkennen, fehlt, giltFeld, nachFrist, vorschlaege, type AntragFeld, type Datei, type SchrittId, type Ziel } from '../module/bauantrag/antrag';
import { BV_STAENDE, WEGE } from '../module/bauantrag/beipackzettel';
import { PLATZ_FELDER, QUELLE_NRW, anlageFuer, ausfuellen, falt, platzText, texte, type Antragswerte, type Formularfeld, type Platzierung } from '../module/bauantrag/formular';
import { Dialog } from './baukasten/dialog';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { mailSchreiben } from './versand';
import { base64 } from './baukasten/bilder';
import { BUERO_ID, KONTO_FELDER } from '../module/verwaltung/beipackzettel';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { projektId, mitProjektordner } from './projekt';
import { planDerVersion, planVersionen } from './plandaten';
import { feldAendern } from './baukasten/detailkarte';
import { FeldEingabe } from './baukasten/feld';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Auswahlliste } from './baukasten/auswahlliste';
import { AppUmgebung } from './baukasten/rahmen';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { datumText as kurz, heuteIso } from '../kern/datum';
import { ausfertigungen } from '../module/bauantrag/anschreiben';
import { dokumenteAblegen } from './dokumentablage';
import { OrdnerFenster } from './dateien';
import { dateiZeigen } from './baukasten/ansehen';

/** Der Eintrag dieses Antrags (je Version einer – angelegt, sobald etwas eingetragen wird). */
const antragVon = (p: Mitte): Zeile | undefined => p.alle()[0];
const projekt = () => { const id = projektId(); return id ? sicht.projekt?.[id] : undefined; };
const gebaeude = () => {
  const pr = projektId(); if (!pr) return [];
  const v = lebende('version').filter((x) => x.werte.projekt === pr && x.werte.bereich === 'gebaeudemodell');
  const g = v.find((x) => x.werte.gueltig) ?? v[0];
  return g ? lebende('gebaeude').filter((x) => x.werte.version === g.id).map((x) => x.werte) : [];
};

/** Was beim Einreichen festgehalten wird: die wirksamen Angaben je „ziel.feld“ und die Werte für die Vordrucke. */
interface Festgehalten { felder: Record<string, Wert>; werte: Antragswerte }

/** Alles, was ein Schritt braucht: Einträge je Ziel, Vorschläge, wirksame Werte, Schreiben. */
function antragDaten(p: Mitte) {
  const a = () => antragVon(p);
  const vs = () => vorschlaege({ projekt: projekt()?.werte ?? {}, antrag: a()?.werte ?? {}, buero: sicht.buero?.[BUERO_ID]?.werte ?? {},
    ich: { id: ich().id, werte: sicht.benutzer?.[ich().id]?.werte ?? {} }, gebaeude: gebaeude() });
  const eigen = (ziel: Ziel, feld: string): Wert | undefined => zeile(ziel)?.werte[feld];
  const lebend = (ziel: Ziel, feld: string): Wert | undefined => { const w = eigen(ziel, feld); return w === null || w === undefined || w === '' ? vs()[`${ziel}.${feld}`]?.wert : w; };
  /** Stand beim Einreichen (GO 30.11.2026): solange der Antrag nicht Entwurf ist, gelten die Werte der letzten Einreichung – spätere
   *  Änderungen im Projekt, in den Adressen oder am Büro ändern den eingereichten Antrag nicht. Der Stand selbst bleibt änderbar. */
  const fest = (): Festgehalten | null => {
    const z = a(); if (!z || txt(z.werte.stand || 'entwurf') === 'entwurf') return null;
    const e = lebende('einreichung').filter((x) => x.werte.version === z.werte.version && x.werte.stand_json).sort((x, y) => txt(y.werte.datum).localeCompare(txt(x.werte.datum)))[0];
    try { return e ? JSON.parse(String(e.werte.stand_json)) as Festgehalten : null; } catch { return null; }
  };
  const wirksam = (ziel: Ziel, feld: string): Wert | undefined => {
    const f = fest(), k = `${ziel}.${feld}`;
    return f && k in f.felder && !(ziel === 'antrag' && ['stand', 'aktenzeichen', 'eingereicht_am'].includes(feld)) ? f.felder[k] : lebend(ziel, feld);
  };
  function zeile(ziel: Ziel): Zeile | undefined {
    if (ziel === 'antrag') return a();
    if (ziel === 'projekt') return projekt();
    if (ziel === 'buero') return sicht.buero?.[BUERO_ID];
    if (ziel === 'bauherr') { const k = projekt()?.werte.bauherrschaft; return k ? sicht.kontakt?.[String(k)] : undefined; }
    const e = wirksam('antrag', 'entwurf'); return e ? sicht.benutzer?.[String(e)] : undefined;
  }
  const darfZiel = (ziel: Ziel, feld: string) => {
    if (ziel === 'entwurf') { const z = zeile('entwurf'); return !!z && (darf('benutzer', 'schreiben') || (z.id === ich().id && KONTO_FELDER.includes(feld))); }
    return darf(ZIEL_OBJEKT[ziel], 'schreiben') && (ziel === 'antrag' || !!zeile(ziel));
  };
  const schreiben = (ziel: Ziel, f: Feld, w: Wert): string | undefined => {
    const z = zeile(ziel);
    if (ziel === 'antrag' && !z) {
      const fest = p.fest();
      // Auswahlfelder ohne Wert bekämen beim Anlegen ihre erste Möglichkeit – die Entwurfsverfasser:in richtet sich aber nach dem Vorschlag
      ausfuehren({ objekt: 'bauantrag', art: 'anlegen', objektId: neueKennung(), werte: { projekt: fest.projekt ?? null, version: fest.version ?? null, ev_wahl: vs()['antrag.ev_wahl']?.wert ?? null, [f.name]: w } }, `${f.titel} eintragen`);
      return undefined;
    }
    if (!z) return 'Dazu fehlt noch der Eintrag';
    // eigenes Konto: über „Mein Konto“ (Benutzer ändert sonst nur die Verwaltung)
    if (ziel === 'entwurf' && z.id === ich().id && !darf('benutzer', 'schreiben')) {
      void ruf('/api/konto/einstellung', { feld: f.name, wert: w ?? '' }).catch((e: Error) => hinweis(e.message, { art: 'fehler' }));
      return undefined;
    }
    return feldAendern(modell(ZIEL_OBJEKT[ziel]), z, f, w);
  };
  const giltA = (af: AntragFeld) => {
    if (!giltFeld(af, String(wirksam('antrag', 'ev_wahl') ?? ''))) return false;
    if (af.ziel !== 'antrag') return true;
    const f = modell('bauantrag').felder.find((x) => x.name === af.feld)!;
    return gilt(f, { ...Object.fromEntries(['bezug', 'stand'].map((n) => [n, wirksam('antrag', n) ?? null])), ...a()?.werte });
  };
  return { a, vs, zeile, wirksam, lebend, fest, darfZiel, schreiben, giltA };
}

// ---------- Bauvorlagen: Dateien im Projektordner (je Projekt einmal gelesen, „↻“ liest neu) ----------
const [neuLesen, setNeuLesen] = createSignal(0);
const [dateien] = createResource(() => [projektId(), neuLesen()] as const, async ([pr]) => {
  if (!pr) return [] as Datei[];
  try { return (await ruf<{ dateien: Datei[] }>(`/api/ablage/alle?projekt=${pr}`)).dateien; } catch { return [] as Datei[]; }
});
/** Von Hand dazu (wie bisher): Dokumente an der Bauvorlage – vom Rechner abgelegt oder aus dem Projektordner gewählt –, dazu frühere Pfade (Übernahme). */
const handDateien = (w: Zeile | undefined): Datei[] => [
  ...String(w?.werte.dateien ?? '').split('\n').filter(Boolean).map((pfad) => ({ pfad })),
  ...(w ? lebende('dokument').filter((d) => d.werte.bezug_objekt === 'bauvorlage' && d.werte.bezug === w.id)
    .map((d) => ({ pfad: d.werte.ort === 'ablage' ? String(d.werte.pfad ?? '') : '', name: String(d.werte.name ?? ''), dok: d.id })) : [])];   // pfad: nur, was im Projektordner liegt (das Paket liest dort)
const vorgaengeDesPlans = () => {
  const pr = projektId(); if (!pr) return [];
  const v = planVersionen(pr).find((x) => x.werte.gueltig) ?? planVersionen(pr)[0];
  return v ? planDerVersion(v.id).zeilen.filter((z) => z.termin && !z.termin.gruppe) : [];
};
const beginnVon = (id: string) => vorgaengeDesPlans().find((z) => z.id === id)?.termin.anfang;

/** Für „Alles offen“: Bauvorlagen „wird nachgereicht“ mit ihrer Frist (die Leistung im Bauzeitenplan des jeweiligen Projekts). */
export function nachzureichen(nurProjekt?: string | null) {
  return lebende('bauvorlage').filter((b) => b.werte.stand === 'nachgereicht' && (!nurProjekt || b.werte.projekt === nurProjekt)).map((b) => {
    const pr = String(b.werte.projekt ?? ''), pv = planVersionen(pr).find((x) => x.werte.gueltig) ?? planVersionen(pr)[0];
    const beginn = (id: string) => (pv ? planDerVersion(pv.id).zeilen.find((z) => z.id === id)?.termin.anfang : undefined);
    return { id: b.id, projekt: pr, frist: nachFrist(b.werte, beginn), titel: BAUVORLAGEN.find((x) => x.schluessel === b.werte.schluessel)?.titel ?? 'Bauvorlage',
      liefert: b.werte.liefert ? String(sicht.kontakt?.[String(b.werte.liefert)]?.werte.name ?? '') : '', antrag: String(sicht.version?.[String(b.werte.version)]?.werte.name ?? '') };
  });
}

function bauvorlagenStand(p: Mitte) {
  const eintraege = () => lebende('bauvorlage').filter((b) => b.werte.version === p.fest().version);
  return () => BAUVORLAGEN.map((b) => {
    const e = eintraege().find((x) => x.werte.schluessel === b.schluessel);
    const funde = [...erkennen(b.schluessel, dateien() ?? []), ...handDateien(e)];
    return { ...b, eintrag: e, dateien: funde, stand: bvStand(b.schluessel, e?.werte, funde.length) };
  });
}

/** Was fehlt – für die Abfolge (Zahl je Schritt) und „Prüfen“. */
function offenVon(p: Mitte) {
  const d = antragDaten(p), bv = bauvorlagenStand(p);
  return () => fehlt((af) => d.wirksam(af.ziel, af.feld), d.giltA, bv());
}

/** Online-Formular der Statistischen Ämter (Bt-online): Land wählen, ausfüllen, PDF erzeugen – keine Schnittstelle, das PDF kommt auf die Zeile „Statistik“ */
const STATISTIK_ONLINE = 'https://bau.statistik-bw.de/baut/servlet/LaenderServlet';
const dateiLink = (x: Datei) => (x.dok ? `/api/dokument/original/${x.dok}` : `/api/ablage/datei?projekt=${projektId()}&pfad=${encodeURIComponent(x.pfad)}`);

/** Ein Schritt mit Angaben: Abschnitte wie in der Karte, jedes Feld mit seiner Herkunft. */
function Angaben(p: Mitte & { schritt: SchrittId }): JSX.Element {
  const d = antragDaten(p), vsM = createMemo(d.vs);
  const felder = () => ANTRAG_FELDER.filter((a) => a.schritt === p.schritt && d.giltA(a));
  const abschnitte = () => [...new Set(felder().map((a) => a.abschnitt ?? ''))];
  const [fehler, setFehler] = createSignal<Record<string, string | undefined>>({});
  const feldVon = (a: AntragFeld): Feld => {
    const f = modell(ZIEL_OBJEKT[a.ziel]).felder.find((x) => x.name === a.feld)!;
    const anzeige: Feld = { ...f, titel: a.titel ?? f.titel, pflicht: !!a.pflicht, kartenBreite: f.kartenBreite ?? (['langtext'].includes(f.art) ? undefined : 3) };
    // „zum Antrag“: die anderen Anträge dieses Projekts zur Auswahl
    if (a.ziel === 'antrag' && a.feld === 'ursprung') return { ...anzeige, art: 'auswahl', alsListe: true, ziel: undefined,
      optionen: [{ wert: '', titel: '–' }, ...lebende('version').filter((v) => v.werte.projekt === projektId() && v.werte.bereich === 'bauantrag' && v.id !== p.fest().version).map((v) => ({ wert: v.id, titel: String(v.werte.name ?? '') }))] };
    return anzeige;
  };
  // eingereicht (wie bisher): die Angaben stehen fest – Änderungen als neue Version „Änderung“ oder Stand zurück auf Entwurf
  const eingereicht = () => !!d.a() && txt(d.wirksam('antrag', 'stand')) !== 'entwurf';
  const hinweisOhne = (ziel: Ziel) => (ziel === 'bauherr' ? 'Erst oben die Bauherrschaft aus den Adressen wählen.' : ziel === 'entwurf' ? 'Erst die bauvorlageberechtigte Person wählen.' : '');
  return (
    <div class="blatt frei ba-schritt">
      <Kartenrahmen label={SCHRITTE.find((s) => s.id === p.schritt)!.titel} ohneKopf>
        <Show when={eingereicht()}><p class="ba-fest">Der Antrag ist {modell('bauantrag').felder.find((f) => f.name === 'stand')!.optionen!.find((o) => o.wert === txt(d.wirksam('antrag', 'stand')))?.titel} – die Angaben stehen fest. Für Änderungen eine neue Version „Änderung“ anlegen oder unter „Verfahren“ den Stand zurück auf Entwurf stellen.</p></Show>
        <For each={abschnitte()}>{(ab) => (
          <fieldset data-gruppe={ab}><legend>{ab}</legend>
            <For each={felder().filter((a) => (a.abschnitt ?? '') === ab)}>{(a) => {
              const k = `${a.ziel}.${a.feld}`, f = feldVon(a);
              const v = () => vsM()[k];
              return <FeldEingabe feld={f} wert={d.fest() ? d.wirksam(a.ziel, a.feld) ?? null : d.zeile(a.ziel)?.werte[a.feld] ?? null} objekt={ZIEL_OBJEKT[a.ziel]} zusammenhang={d.zeile(a.ziel)?.werte ?? { projekt: projektId() }}
                erbe={v() && !d.fest() ? { wert: v()!.wert, von: v()!.von } : undefined} gesperrt={!d.darfZiel(a.ziel, a.feld) || (eingereicht() && a.abschnitt !== 'Stand')}
                fehler={fehler()[k] ?? (d.zeile(a.ziel) || a.ziel === 'antrag' || felder().find((x) => x.ziel === a.ziel) !== a ? undefined : hinweisOhne(a.ziel) || undefined)}
                onWert={(w) => setFehler({ ...fehler(), [k]: d.schreiben(a.ziel, modell(ZIEL_OBJEKT[a.ziel]).felder.find((x) => x.name === a.feld)!, w) })} />;
            }}</For>
          </fieldset>
        )}</For>
      </Kartenrahmen>
    </div>
  );
}

/** Bauvorlagen: Checkliste mit erkannten Dateien und Stand; „wird nachgereicht“ mit wer und bis wann. */
function Bauvorlagen(p: Mitte): JSX.Element {
  const liste = createMemo(bauvorlagenStand(p));
  const schreiben = () => darf('bauvorlage', 'schreiben');
  const setzen = (schluessel: string, eintrag: Zeile | undefined, werte: Record<string, Wert>, titel: string) => {
    if (eintrag) ausfuehren({ objekt: 'bauvorlage', art: 'aendern', objektId: eintrag.id, werte }, titel);
    else ausfuehren({ objekt: 'bauvorlage', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, schluessel, ...werte } }, titel);
  };
  const feld = (n: string) => modell('bauvorlage').felder.find((f) => f.name === n)!;
  const vorgaenge = createMemo(() => vorgaengeDesPlans().map((z) => ({ wert: z.id, titel: `${z.name} – Beginn ${kurz(z.termin.anfang)}` })));
  p.setKnoepfe([{ titel: 'Projektordner neu einlesen', zeichen: 'aktualisieren', gruppe: 'Datei', tun: () => setNeuLesen(neuLesen() + 1) }]);
  // Dateien von Hand (wie bisher): vom Rechner (auch hineinziehen) in den Projektordner, oder aus dem Projektordner wählen – an der Bauvorlage nur der Verweis
  const eintragFuer = (b: { schluessel: string; eintrag?: Zeile }): string => {
    if (b.eintrag) return b.eintrag.id;
    const id = neueKennung();
    ausfuehren({ objekt: 'bauvorlage', art: 'anlegen', objektId: id, werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, schluessel: b.schluessel } }, 'Bauvorlage');
    return id;
  };
  const vomRechner = (b: { schluessel: string; titel: string; eintrag?: Zeile }, f: File[]) =>
    dokumenteAblegen(f, { zu: { objekt: 'bauvorlage', id: eintragFuer(b), titel: `Bauvorlage ${b.titel}`, art: 'bauvorlage' } });
  const [ausOrdner, setAusOrdner] = createSignal<{ schluessel: string; titel: string; eintrag?: Zeile } | null>(null);
  const gewaehlt = async (pfad: string, bytes: number) => {
    const b = ausOrdner()!; setAusOrdner(null);
    try { await ruf('/api/dokument/verweis', { id: neueKennung(), projekt: projektId(), pfad, groesse: bytes, art: `Bauvorlage ${b.titel}`, bezug_objekt: 'bauvorlage', bezug: eintragFuer(b) }); hinweis(`„${pfad.split('/').pop()}“ gehört jetzt zu „${b.titel}“.`); }
    catch (e) { hinweis((e as Error).message, { art: 'fehler' }); }
  };
  const loesen = (x: Datei, b: { titel: string }) => ausfuehren({ objekt: 'dokument', art: 'loeschen', objektId: x.dok! }, `„${x.name ?? x.pfad}“ nicht mehr bei „${b.titel}“`);
  return (
    <div class="blatt ba-vorlagen">
      <Show when={ausOrdner()}><OrdnerFenster start="" datei={{ projekt: projektId()!, onDatei: (x, n) => void gewaehlt(x, n) }} onWahl={() => setAusOrdner(null)} onZu={() => setAusOrdner(null)} /></Show>
      <Show when={dateien.loading}><p class="still-text klein-text">Projektordner wird gelesen …</p></Show>
      <ul class="ba-liste">
        <For each={liste()}>{(b) => (
          <li class="ba-vorlage" classList={{ fehlt: b.stand === 'offen' && b.pflicht, weg: b.stand === 'entfaellt' }}
            onDragOver={(e) => { if (schreiben() && b.schluessel !== 'antrag' && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); } }}
            onDrop={(e) => { const f = [...(e.dataTransfer?.files ?? [])]; if (!f.length || !schreiben() || b.schluessel === 'antrag') return; e.preventDefault(); e.stopPropagation(); vomRechner(b, f); }}>
            <div class="ba-vorlage-kopf">
              <b>{b.titel}{b.pflicht ? ' *' : ''}</b>
              <div class="auswahl klein" role="radiogroup" aria-label={`Stand ${b.titel}`}>
                <For each={BV_STAENDE}>{(s) => <button type="button" role="radio" aria-checked={b.stand === s.wert} classList={{ aktiv: b.stand === s.wert }} disabled={!schreiben() || b.schluessel === 'antrag'}
                  onClick={() => setzen(b.schluessel, b.eintrag, { stand: s.wert }, `${b.titel}: ${s.titel}`)}>{s.titel}</button>}</For>
              </div>
            </div>
            <Show when={b.schluessel === 'antrag'}><small class="still-text">kommt aus „Vordrucke“ (amtlicher Vordruck, aus dem Antrag ausgefüllt)</small></Show>
            <Show when={b.schluessel !== 'antrag' && schreiben() && darf('dokument', 'schreiben')}>{(_) => { let wahl!: HTMLInputElement; return (
              <div class="ba-dazu">
                <button type="button" class="knopf klein still" title="Dateien vom Rechner (oder auf die Zeile ziehen) – sie werden im Projektordner abgelegt" onClick={() => wahl.click()}>📎 Vom Rechner …</button>
                <input ref={wahl} type="file" multiple hidden accept="application/pdf,.pdf,image/*,.tif,.tiff" onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length) vomRechner(b, f); }} />
                <Show when={mitProjektordner(projektId() ?? '')}><button type="button" class="knopf klein still" title="Eine Datei aus dem Projektordner – sie bleibt, wo sie ist" onClick={() => setAusOrdner(b)}>📁 Aus dem Projektordner …</button></Show>
                <Show when={b.schluessel === 'statistik'}><a class="knopf klein still" href={STATISTIK_ONLINE} target="_blank" rel="noopener" title="Bogen bei den Statistischen Ämtern online ausfüllen, das erzeugte PDF speichern und hier mit „Vom Rechner …“ (oder Hineinziehen) dazunehmen. Ohne das füllt das Bauportal den leeren Bogen unter „Vordrucke“ aus dem Antrag.">🌐 Online ausfüllen ↗</a></Show>
              </div>); }}</Show>
            <Show when={b.dateien.length}>
              <div class="ba-dateien"><For each={b.dateien}>{(x) => <span class="ba-datei">
                <a href={dateiLink(x)} title={x.pfad} onClick={(e) => { e.preventDefault(); dateiZeigen([{ name: x.name || x.pfad.split('/').pop()!, url: dateiLink(x), laden: dateiLink(x) }], x.name || x.pfad.split('/').pop()!); }}>{x.name || x.pfad.split('/').pop()}</a>
                <Show when={x.dok && schreiben()}><button type="button" class="ba-loesen" title="Zuordnung lösen (die Datei bleibt im Projektordner)" aria-label={`${x.name ?? ''} lösen`} onClick={() => loesen(x, b)}>✕</button></Show></span>}</For>
                <Show when={!b.eintrag?.werte.stand && b.stand === 'da'}><small class="still-text">erkannt am Dateinamen</small></Show></div>
            </Show>
            <Show when={b.stand === 'nachgereicht'}>
              <div class="ba-nach">
                <FeldEingabe feld={{ ...feld('liefert'), kartenBreite: undefined }} wert={b.eintrag?.werte.liefert ?? null} gesperrt={!schreiben()} zusammenhang={{ projekt: projektId() }} objekt="bauvorlage"
                  onWert={(w) => setzen(b.schluessel, b.eintrag, { liefert: w }, `${b.titel}: liefert`)} />
                <FeldEingabe feld={feld('bis')} wert={b.eintrag?.werte.bis ?? null} gesperrt={!schreiben() || !!b.eintrag?.werte.vorgang}
                  onWert={(w) => setzen(b.schluessel, b.eintrag, { bis: w }, `${b.titel}: bis`)} />
                <div class="feld"><label>oder vor Beginn von (Bauzeitenplan)</label>
                  <Auswahlliste titel="Leistung im Bauzeitenplan" platzhalter={vorgaenge().length ? 'Leistung wählen …' : 'kein Bauzeitenplan'} wert={(b.eintrag?.werte.vorgang as string | null) ?? null} gesperrt={!schreiben() || !vorgaenge().length}
                    optionen={[{ wert: '', titel: '(festes Datum)' }, ...vorgaenge()]} onWert={(w) => setzen(b.schluessel, b.eintrag, { vorgang: w || null }, `${b.titel}: vor Beginn von`)} /></div>
                <Show when={b.eintrag?.werte.vorgang}>
                  <FeldEingabe feld={feld('vorlauf')} wert={b.eintrag?.werte.vorlauf ?? null} gesperrt={!schreiben()} onWert={(w) => setzen(b.schluessel, b.eintrag, { vorlauf: w }, `${b.titel}: Tage vorher`)} />
                </Show>
                <Show when={nachFrist(b.eintrag?.werte ?? {}, beginnVon)}>{(fr) => <b class="ba-frist">Frist {kurz(fr())}</b>}</Show>
                <Show when={b.eintrag?.werte.liefert}>
                  {/* vorbereitete Nachfrage (wie bisher) – geht über den Postausgang, nie von selbst */}
                  <div><button type="button" class="knopf klein" onClick={() => mailSchreiben({ titel: 'Nachfrage Bauvorlage', projekt: projektId() ?? undefined, ids: [String(b.eintrag!.werte.liefert)],
                    betreff: `${b.titel} – ${String(projekt()?.werte.name ?? '')}`, quelle: () => `bauvorlage|${b.eintrag!.id}`,
                    text: `{anrede}\n\nfür den Bauantrag ${String(projekt()?.werte.name ?? '')} fehlt uns noch: ${b.titel}.${nachFrist(b.eintrag!.werte, beginnVon) ? ` Bitte senden Sie uns die Unterlage bis zum ${kurz(nachFrist(b.eintrag!.werte, beginnVon))}.` : ''}\n\nMit freundlichen Grüßen\n${String(sicht.buero?.[BUERO_ID]?.werte.name ?? '')}` })}>✉ Jetzt nachfragen …</button></div>
                </Show>
              </div>
            </Show>
          </li>
        )}</For>
      </ul>
    </div>
  );
}

// ---------- Vordrucke: amtliche Formulare des Landes, aus dem Antrag ausgefüllt ----------
const txt = (w: Wert | undefined) => (w === null || w === undefined ? '' : String(w));
/** Die Werte des Antrags in den Teilen, in denen Vordrucke sie brauchen. */
function antragswerte(d: ReturnType<typeof antragDaten>, bv: string[]): Antragswerte {
  const f = d.fest(); if (f) return { ...f.werte, bauvorlagen: bv };
  const k = (id: Wert | undefined) => (id ? sicht.kontakt?.[String(id)]?.werte ?? {} : {});
  const bh = d.zeile('bauherr')?.werte ?? {}, ev = d.zeile('entwurf')?.werte ?? {}, bu = d.zeile('buero')?.werte ?? {};
  const W = (z: Ziel, f: string) => txt(d.wirksam(z, f)), zahl = (z: Ziel, f: string) => { const v = Number(d.wirksam(z, f)); return Number.isFinite(v) && d.wirksam(z, f) != null && d.wirksam(z, f) !== '' ? v : null; };
  const persoenlich = W('antrag', 'ev_wahl') === 'persoenlich';
  return {
    behoerde: txt(k(d.wirksam('projekt', 'behoerde')).name), bh_name: txt(bh.name), bh_vertreter: txt(k(d.wirksam('projekt', 'bh_vertreter')).name),
    bh_strasse: txt(bh.strasse), bh_plz: txt(bh.plz), bh_ort: txt(bh.ort), bh_tel: txt(bh.telefon), bh_mail: txt(bh.email),
    ev_name: persoenlich ? txt(ev.name) : txt(bu.name), ev_beruf: txt(ev.beruf), ev_kammer: txt(ev.kammer), ev_kammernr: txt(ev.kammernr),
    ev_strasse: txt(bu.strasse), ev_plz: txt(bu.plz), ev_ort: txt(bu.ort), ev_tel: txt(bu.telefon), ev_mail: persoenlich ? txt(ev.email) || txt(bu.email) : txt(bu.email),
    gs_strasse: W('projekt', 'strasse'), gs_plz: W('projekt', 'plz'), gs_ort: W('projekt', 'ort'), gemarkung: W('projekt', 'gemarkung'), flur: W('projekt', 'flur'), flurstueck: W('projekt', 'flurstueck'),
    bezeichnung: W('antrag', 'bezeichnung'), rohbau: zahl('antrag', 'rohbau'), herstellung: zahl('antrag', 'herstellung'),
    verfahren: W('antrag', 'verfahren'), verfahrensart: W('antrag', 'verfahrensart'), gebaeudeklasse: W('projekt', 'gebaeudeklasse'), sonderbau: W('projekt', 'sonderbau'),
    bauvorlagen: bv, heute: heuteIso(),
  };
}
const felderVon = (v: Zeile): Formularfeld[] => { try { return JSON.parse(String(v.werte.felder ?? '[]')) as Formularfeld[]; } catch { return []; } };
const platzierungenVon = (v: Zeile): Platzierung[] => { try { return JSON.parse(String(v.werte.platzierungen ?? '[]')) as Platzierung[]; } catch { return []; } };

/** Platzieren (wie bisher): Werte auf einen Vordruck ohne Formularfelder setzen – wählen, was, dann auf die Stelle klicken; ✕ nimmt es weg.
 *  Gilt für den Vordruck (in jedem Antrag); gedruckt wird der jeweilige Wert des Antrags. */
function Platzieren(p: { vordruck: Zeile; onZu: () => void }): JSX.Element {
  const [pdf] = createResource(() => p.vordruck.id, async (id) => { const r = await fetch(`/api/vordruck/${id}`); if (!r.ok) throw new Error('Vordruck nicht lesbar'); return r.blob(); });
  const [was, setWas] = createSignal('bh_name'), [text, setText] = createSignal(''), [groesse, setGroesse] = createSignal(10);
  const liste = () => platzierungenVon(sicht.vordruck?.[p.vordruck.id] ?? p.vordruck);
  const speichern = (l: Platzierung[], titel: string) => ausfuehren({ objekt: 'vordruck', art: 'aendern', objektId: p.vordruck.id, werte: { platzierungen: JSON.stringify(l) } }, titel);
  const titelVon = (x: Platzierung) => (x.feld.startsWith('a:') || x.feld === 'frei' ? x.text ?? '' : PLATZ_FELDER.find((f) => f.wert === x.feld)?.titel ?? x.feld);
  const setzen = (e: MouseEvent) => {
    const blatt = (e.target as HTMLElement).closest<HTMLElement>('[data-ziel^="seite:"]'); if (!blatt) return;
    const r = blatt.getBoundingClientRect(), seite = Number(blatt.dataset.ziel!.slice(6));
    const w = was(), t = text().trim();
    if ((w === 'frei' || w === 'angabe') && !t) { hinweis(w === 'frei' ? 'Erst den Text eintragen.' : 'Erst die Bezeichnung der Angabe eintragen.'); return; }
    const neu: Platzierung = { id: neueKennung(), feld: w === 'angabe' ? `a:${falt(t).replace(/ /g, '_').slice(0, 70)}` : w, ...(w === 'frei' || w === 'angabe' ? { text: t } : {}),
      seite, x: Math.round(((e.clientX - r.left) / r.width) * 10000) / 10000, y: Math.round(((e.clientY - r.top) / r.height) * 10000) / 10000, groesse: groesse() };
    speichern([...liste(), neu], 'Wert platzieren');
  };
  // Marken über den Seiten: Lage aus den Seiten (neu gemessen, wenn sich die Breite ändert oder Seiten fertig gezeichnet sind)
  const [takt, setTakt] = createSignal(0);
  let ebene!: HTMLDivElement;
  // erst wenn das PDF geladen ist, gibt es die Ebene über den Seiten – dann die Seiten beobachten
  const beobachten = (el: HTMLDivElement) => {
    ebene = el;
    queueMicrotask(() => {
      const c = el.parentElement; if (!c) return;
      const ro = new ResizeObserver(() => setTakt(takt() + 1)), mo = new MutationObserver(() => setTakt(takt() + 1));
      ro.observe(c); mo.observe(c, { subtree: true, attributes: true, attributeFilter: ['style'] });
      onCleanup(() => { ro.disconnect(); mo.disconnect(); });
    });
  };
  const lage = (x: Platzierung) => {
    void takt();
    const b = ebene?.parentElement?.querySelector<HTMLElement>(`[data-ziel="seite:${x.seite}"]`); if (!b) return { display: 'none' };
    return { left: `${b.offsetLeft + x.x * b.offsetWidth}px`, top: `${b.offsetTop + x.y * b.offsetHeight}px`, 'font-size': `${x.groesse * (b.offsetWidth / 595)}pt` };
  };
  return (
    <Dialog titel={`Platzieren – ${String(p.vordruck.werte.titel ?? '')}`} gross onAbbrechen={p.onZu} knoepfe={<button type="button" class="knopf haupt" onClick={p.onZu}>Fertig</button>}>
      <div class="ba-platz">
        <div class="ba-platz-wahl">
          <div class="feld"><label>Was setzen?</label>
            <Auswahlliste titel="Was setzen" wert={was()} optionen={[...PLATZ_FELDER, { wert: 'angabe', titel: 'Angabe (gilt im ganzen Projekt) …' }]} onWert={(w) => setWas(w || 'bh_name')} /></div>
          <Show when={was() === 'frei' || was() === 'angabe'}>
            <div class="feld"><label>{was() === 'frei' ? 'Text' : 'Bezeichnung der Angabe'}</label><input type="text" value={text()} onInput={(e) => setText(e.currentTarget.value)} /></div>
          </Show>
          <div class="feld"><label>Schriftgröße (pt)</label><input type="text" inputMode="decimal" value={String(groesse())} onChange={(e) => setGroesse(Math.min(30, Math.max(5, Number(e.currentTarget.value.replace(',', '.')) || 10)))} /></div>
          <p class="still-text klein-text">Dann auf die Stelle im Vordruck klicken (links unten am Text). {liste().length} platziert.</p>
        </div>
        <div class="ba-platz-pdf" onClick={setzen}>
          <Show when={pdf()} fallback={<p class="still-text">{pdf.error ? 'Der Vordruck lässt sich nicht laden.' : 'Vordruck wird geladen …'}</p>}>{(b) => (
            <PdfAnsicht inhalt={b()} titel="Vordruck" darueber={<div class="ba-platz-ebene" ref={beobachten}>
              <For each={liste()}>{(x) => <span class="ba-platz-marke" style={lage(x)} title={titelVon(x)} onClick={(e) => e.stopPropagation()}>{titelVon(x)}
                <button type="button" aria-label={`${titelVon(x)} entfernen`} onClick={() => speichern(liste().filter((y) => y.id !== x.id), 'Platzierung entfernen')}>✕</button></span>}</For>
            </div>} />
          )}</Show>
        </div>
      </div>
    </Dialog>
  );
}

/** Vordrucke eines Antrags: die des Landes, der Vorschlag zum Verfahren, die gewählten, die Angaben und die Werte je Vordruck. */
function vordruckWahl(p: Mitte, d: ReturnType<typeof antragDaten>) {
  const bv = createMemo(bauvorlagenStand(p));
  const land = () => txt(d.wirksam('antrag', 'bundesland'));
  const desLandes = createMemo(() => lebende('vordruck').filter((v) => v.werte.land === land() && v.werte.entfallen !== true)
    .sort((a, b) => txt(a.werte.nr).localeCompare(txt(b.werte.nr), 'de', { numeric: true }) || txt(b.werte.fassung).localeCompare(txt(a.werte.fassung))));
  const vorschlag = () => { const nr = anlageFuer(txt(d.wirksam('antrag', 'verfahren')), txt(d.wirksam('projekt', 'sonderbau')), txt(d.wirksam('antrag', 'verfahrensart'))); return desLandes().find((v) => v.werte.nr === nr); };
  const gewaehlt = () => { const g = txt(d.a()?.werte.vordrucke); return g ? g.split(',').filter(Boolean) : vorschlag() ? [vorschlag()!.id] : []; };
  const angaben = createMemo(() => Object.fromEntries(lebende('vordruck_angabe').filter((x) => x.werte.projekt === projektId()).map((x) => [txt(x.werte.schluessel), txt(x.werte.wert)])));
  const W = createMemo(() => antragswerte(d, bv().filter((b) => b.stand === 'da').map((b) => b.schluessel)));
  const werteVon = (v: Zeile) => ausfuellen(felderVon(v), W(), angaben(), v.id);
  /** Platzierte Werte (Vordrucke ohne Formularfelder) als Texte an ihrer Stelle. */
  const stempelVon = (v: Zeile) => { const T = texte(W()); return platzierungenVon(v).map((x) => ({ seite: x.seite, x: x.x, y: x.y, groesse: x.groesse, text: platzText(x, T, angaben(), W().heute) })).filter((x) => x.text); };
  return { bv, land, desLandes, vorschlag, gewaehlt, angaben, W, werteVon, stempelVon };
}

function Vordrucke(p: Mitte): JSX.Element {
  const d = antragDaten(p), { land, desLandes, vorschlag, gewaehlt, W, angaben, stempelVon } = vordruckWahl(p, d);
  const [platzieren, setPlatzieren] = createSignal<Zeile | null>(null);
  const umschalten = (id: string) => {
    const neu = gewaehlt().includes(id) ? gewaehlt().filter((x) => x !== id) : [...gewaehlt(), id];
    d.schreiben('antrag', modell('bauantrag').felder.find((f) => f.name === 'vordrucke')!, neu.join(','));
  };
  const angabeSetzen = (schluessel: string, wert: string) => {
    const z = lebende('vordruck_angabe').find((x) => x.werte.projekt === projektId() && x.werte.schluessel === schluessel);
    if (z) ausfuehren({ objekt: 'vordruck_angabe', art: 'aendern', objektId: z.id, werte: { wert } }, 'Angabe im Vordruck');
    else ausfuehren({ objekt: 'vordruck_angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projektId(), schluessel, wert } }, 'Angabe im Vordruck');
  };
  const ansehen = async (v: Zeile) => {
    const fenster = window.open('', '_blank');
    try {
      const r = await fetch(`/api/vordruck/${v.id}/ausfuellen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ werte: ausfuellen(felderVon(v), W(), angaben(), v.id).werte, stempel: stempelVon(v) }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? 'Der Vordruck lässt sich nicht ausfüllen');
      const url = URL.createObjectURL(await r.blob());
      if (fenster) fenster.location.href = url; else window.open(url, '_blank');
    } catch (e) { fenster?.close(); hinweis((e as Error).message, { art: 'fehler' }); }
  };
  const hochladen = () => dateiWaehlen('.pdf', async (f) => {
    try { const r = await ruf<{ felder: number }>('/api/vordruck', { name: f.name, inhalt: await base64(f), land: land() }); hinweis(`Vordruck hochgeladen – ${r.felder} Formularfelder.`); }
    catch (e) { hinweis((e as Error).message, { art: 'fehler' }); }
  });
  const quelle = () => String(sicht.buero?.[BUERO_ID]?.werte.vordrucke_quelle ?? '').trim() || QUELLE_NRW;
  const abgleichen = () => void ruf<{ neu: string[]; geaendert: string[]; entfallen: string[]; fehler: string }>('/api/vordruck/abgleichen', {}).then((r) =>
    hinweis(r.fehler || [r.neu.length ? `${r.neu.length} neu` : '', r.geaendert.length ? `${r.geaendert.length} mit neuer Fassung` : '', r.entfallen.length ? `${r.entfallen.length} nicht mehr veröffentlicht` : ''].filter(Boolean).join(' · ') || 'Die Vordrucke sind aktuell.', r.fehler ? { art: 'fehler' } : {}),
  (e: Error) => hinweis(e.message, { art: 'fehler' }));
  p.setKnoepfe(darf('vordruck', 'schreiben') ? [{ titel: 'Vordruck hochladen …', zeichen: 'datei_hoch', gruppe: 'Datei', tun: hochladen },
    ...(land() === 'Nordrhein-Westfalen' ? [{ titel: 'Aus dem Netz holen', zeichen: 'aktualisieren', gruppe: 'Datei', tun: abgleichen }] : [])] : []);
  const kreuzFeld = (titel: string): Feld => ({ name: 'wert', titel, art: 'auswahl', optionen: [{ wert: '', titel: '–' }, { wert: 'ja', titel: 'angekreuzt' }, { wert: 'nein', titel: 'nicht angekreuzt' }] });
  return (
    <div class="blatt ba-vordrucke">
      <Show when={land() && !desLandes().some((v) => /statist|erhebungsbogen/i.test(txt(v.werte.titel)))}>
        {/* wie bisher: den leeren Statistikbogen erzeugen die Statistischen Ämter je Land – einmal herunterladen und hier hochladen */}
        <div class="ba-hinweis"><b>Statistischer Erhebungsbogen</b> – für {land()} liegt er noch nicht vor. Auf der Seite der Statistischen Ämter das Land wählen,
          „Leeren Erhebungsbogen für Baugenehmigung ausdrucken (PDF)“ → Ausführen, das PDF speichern und hier mit „Vordruck hochladen …“ hochladen – einmal fürs Büro.
          {' '}<a href={STATISTIK_ONLINE} target="_blank" rel="noopener">Statistische Ämter öffnen ↗</a></div>
      </Show>
      <Show when={land() === 'Nordrhein-Westfalen'}>
        {/* woher „Aus dem Netz holen“ (und der tägliche Abgleich) die Vordrucke liest – einstellbar fürs Büro */}
        <div class="ba-quelle">
          <span class="still-text klein-text">Vordrucke aus dem Netz von <a href={quelle()} target="_blank" rel="noopener">{quelle()} ↗</a></span>
          <Show when={darf('buero', 'schreiben')}>
            <FeldEingabe feld={modell('buero').felder.find((f) => f.name === 'vordrucke_quelle')!} wert={sicht.buero?.[BUERO_ID]?.werte.vordrucke_quelle ?? ''}
              onWert={(w) => ausfuehren({ objekt: 'buero', art: 'aendern', objektId: BUERO_ID, werte: { vordrucke_quelle: w } }, 'Adresse der Vordrucke')} />
          </Show>
        </div>
      </Show>
      <Show when={land()} fallback={<p class="still-text">Erst unter „Verfahren“ das Bundesland wählen.</p>}>
        <Show when={desLandes().length} fallback={<p class="still-text">Für {land()} liegen noch keine Vordrucke vor. {darf('vordruck', 'schreiben') ? '„Vordruck hochladen …“ oben – einmal fürs Büro, danach in jedem Antrag.' : 'Das Büro lädt sie einmal hoch.'}</p>}>
          <ul class="ba-liste">
            <For each={desLandes()}>{(v) => {
              const an = () => gewaehlt().includes(v.id);
              const f = createMemo(() => ausfuellen(felderVon(v), W(), angaben(), v.id));
              // Angaben: Formularfelder ohne Antragswert und platzierte Angaben (Vordrucke ohne Felder)
              const offen = () => [...f().angaben.filter((x) => !x.amt), ...platzierungenVon(v).filter((x) => x.feld.startsWith('a:') && !f().angaben.some((y) => y.schluessel === x.feld))
                .filter((x, i, l) => l.findIndex((y) => y.feld === x.feld) === i).map((x) => ({ schluessel: x.feld, titel: x.text ?? x.feld, feld: { name: x.feld, tu: x.text ?? '', typ: 'text' as const, an: '', zustaende: [], radio: false }, wert: angaben()[x.feld] ?? '', amt: false }))];
              return (
                <li class="ba-vorlage" classList={{ gewaehlt: an() }}>
                  <div class="ba-vorlage-kopf">
                    <button type="button" role="switch" aria-checked={an()} class="schalter" classList={{ aktiv: an() }} disabled={!darf('bauantrag', 'schreiben')} aria-label={`${txt(v.werte.titel)} im Antrag`} onClick={() => umschalten(v.id)}><span /></button>
                    <b>{v.werte.nr ? `Anlage ${txt(v.werte.nr)} – ` : ''}{txt(v.werte.titel)}</b>
                    <small class="still-text">{v.id === vorschlag()?.id ? 'passt zum Verfahren · ' : ''}{felderVon(v).length} Felder, {f().zugeordnet} aus dem Antrag{v.werte.fassung ? ` · Fassung ${txt(v.werte.fassung).split('-').reverse().join('.')}` : ''}</small>
                    <Show when={darf('vordruck', 'schreiben')}><button type="button" class="knopf klein" title="Werte auf den Vordruck setzen – für Vordrucke ohne Formularfelder" onClick={() => setPlatzieren(v)}>Platzieren …{platzierungenVon(v).length ? ` (${platzierungenVon(v).length})` : ''}</button></Show>
                    <button type="button" class="knopf klein" onClick={() => void ansehen(v)}>Ausgefüllt ansehen</button>
                  </div>
                  <Show when={an() && offen().length}>
                    <details class="ba-angaben"><summary>Angaben dieses Vordrucks · {offen().filter((x) => !x.wert).length} von {offen().length} offen</summary>
                      <div class="ba-nach">
                        <For each={offen()}>{(x) => <FeldEingabe feld={x.feld.typ === 'kreuz' ? kreuzFeld(x.titel) : { name: 'wert', titel: x.titel, art: 'text' }} wert={x.wert || null}
                          gesperrt={!darf('vordruck_angabe', 'schreiben')} onWert={(w) => angabeSetzen(x.schluessel, txt(w))} />}</For>
                      </div>
                    </details>
                  </Show>
                </li>
              );
            }}</For>
          </ul>
        </Show>
      </Show>
      <Show when={platzieren()}>{(v) => <Platzieren vordruck={v()} onZu={() => setPlatzieren(null)} />}</Show>
    </div>
  );
}

/** Prüfen: was vor dem Einreichen noch fehlt – je Schritt, mit Sprung dorthin. */
const PDF_OEFFNEN = async (pfad: string, body: unknown, fehlerText: string) => {
  const fenster = window.open('', '_blank');
  try {
    const r = await fetch(pfad, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? fehlerText);
    const fehlt = decodeURIComponent(r.headers.get('x-fehlt') ?? '');
    if (fehlt) hinweis(`Nicht im Paket (kein PDF oder nicht lesbar): ${fehlt}`);
    const url = URL.createObjectURL(await r.blob());
    if (fenster) fenster.location.href = url; else window.open(url, '_blank');
  } catch (e) { fenster?.close(); hinweis((e as Error).message, { art: 'fehler' }); }
};

/** Antragspaket (wie bisher): was hinein soll – Anschreiben, Vordrucke, Bauvorlagen-Dateien –, als Entwurf mit Aufdruck. */
function Paket(p: Mitte): JSX.Element {
  const d = antragDaten(p), v = vordruckWahl(p, d);
  const [aus, setAus] = createSignal<string[]>([]);   // abgewählt (je Sitzung)
  const an = (k: string) => !aus().includes(k), schalten = (k: string) => setAus(an(k) ? [...aus(), k] : aus().filter((x) => x !== k));
  const vordrucke = () => v.desLandes().filter((x) => v.gewaehlt().includes(x.id));
  // dieselbe Datei nur einmal – auch wenn sie zu zwei Bauvorlagen gehört (wie bisher, 30.11.2026)
  const dateien = () => v.bv().filter((b) => b.stand === 'da').flatMap((b) => b.dateien.filter((x) => /\.pdf$/i.test(x.pfad)).map((x) => ({ b, pfad: x.pfad })))
    .filter((x, i, alle) => alle.findIndex((y) => y.pfad === x.pfad) === i);
  const entwurf = () => txt(d.wirksam('antrag', 'stand')) === 'entwurf';
  // Ausfertigungen (wie bisher): 1–5 als Knöpfe oder freie Zahl bis 20 – die Zahl zählt alle Exemplare, eines davon für die Bauherrschaft
  const A = () => ausfertigungen(d.a()?.werte ?? {});
  const fest = () => !entwurf() || !darf('bauantrag', 'schreiben');
  const setze = (werte: Record<string, Wert>, was: string) => { const a = d.a(); if (a) ausfuehren({ objekt: 'bauantrag', art: 'aendern', objektId: a.id, werte }, was); };
  const zahl = (n: number) => { const z = Math.max(1, Math.min(20, Math.round(n))); if (z !== A().insgesamt) setze({ ausfertigungen: z }, `${z}-fache Ausfertigung`); };
  const erstellen = () => void PDF_OEFFNEN('/api/bauantrag/paket', {
    antrag: d.a()?.id,
    vordrucke: vordrucke().filter((x) => an(`v:${x.id}`)).map((x) => ({ id: x.id, werte: v.werteVon(x).werte, stempel: v.stempelVon(x) })),
    dateien: dateien().filter((x) => an(`d:${x.pfad}`)).map((x) => x.pfad),
    bauherrschaft: an('bh'), hintereinander: an('ausf'),
  }, 'Das Paket ließ sich nicht erstellen');
  const zeile = (k: string, titel: string, unter?: string, fest?: boolean) => (
    <label class="ba-paket-zeile"><input type="checkbox" checked={fest || an(k)} disabled={fest} onChange={() => schalten(k)} /> <span>{titel}{unter ? <small class="still-text"> · {unter}</small> : null}</span></label>);
  return (
    <section class="ba-paket"><h3>Antragspaket</h3>
      <Show when={d.a()} fallback={<p class="still-text">Erst Angaben eintragen – dann entsteht der Antrag.</p>}>
        <div class="ba-ausf">
          <span>Ausfertigungen insgesamt</span>
          <div class="auswahl" role="radiogroup" aria-label="Ausfertigungen insgesamt">
            <For each={[1, 2, 3, 4, 5]}>{(n) => <button type="button" role="radio" aria-checked={A().insgesamt === n} classList={{ aktiv: A().insgesamt === n }} disabled={fest()} onClick={() => zahl(n)}>{n}</button>}</For>
          </div>
          <label class="ba-ausf-frei">oder <input type="number" min="1" max="20" aria-label="Ausfertigungen, freie Zahl" placeholder="…" value={A().insgesamt > 5 ? A().insgesamt : ''} disabled={fest()}
            onChange={(e) => { if (e.currentTarget.value !== '') zahl(Number(e.currentTarget.value) || 1); }} /> (bis 20)</label>
          <small class="still-text">{A().bauherrschaft ? (A().insgesamt > 1 ? `davon ${A().behoerde} für die Bauaufsicht und 1 für die Bauherrschaft` : 'die eine Ausfertigung geht an die Bauaufsicht') : 'alle für die Bauaufsicht'}</small>
        </div>
        <label class="ba-paket-zeile"><input type="checkbox" checked={A().bauherrschaft} disabled={fest()} onChange={(e) => setze({ ohne_bh_anschreiben: !e.currentTarget.checked }, 'Anschreiben an die Bauherrschaft')} />
          <span>Anschreiben an die Bauherrschaft<small class="still-text"> · begleitet ihre Ausfertigung – eine der {A().insgesamt}</small></span></label>
        <Show when={A().bauherrschaft}>{zeile('bh', 'Anschreiben an die Bauherrschaft in dieses PDF', 'einmal vorne')}</Show>
        {zeile('anschreiben', `Anschreiben an die Bauaufsicht mit Anlagenliste (${A().behoerde}-fach)`, 'aus dem Druckwerk (Layout anpassbar)', true)}
        <For each={vordrucke()}>{(x) => zeile(`v:${x.id}`, `${x.werte.nr ? `Anlage ${txt(x.werte.nr)} – ` : ''}${txt(x.werte.titel)}`, 'ausgefüllt')}</For>
        <For each={dateien()}>{(x) => zeile(`d:${x.pfad}`, x.pfad.split('/').pop()!, x.b.titel)}</For>
        <Show when={A().insgesamt > 1}>{zeile('ausf', `${A().insgesamt} Ausfertigungen hintereinander`, `ein PDF zum Durchdrucken, jede mit dem Vermerk „Ausfertigung 1 von ${A().insgesamt}“`)}</Show>
        <div class="ba-paket-fuss">
          <button type="button" class="knopf haupt" onClick={erstellen}>Paket als PDF</button>
        </div>
      </Show>
    </section>
  );
}

/** Einreichen (wie bisher): Weg, Datum, Aktenzeichen, Notiz – stellt den Antrag auf „eingereicht“; jede Einreichung steht im Verlauf. */
function Einreichen(p: Mitte): JSX.Element {
  const d = antragDaten(p);
  const liste = () => lebende('einreichung').filter((x) => x.werte.version === p.fest().version).sort((a, b) => txt(b.werte.datum).localeCompare(txt(a.werte.datum)));
  const m = modell('einreichung'), f = (n: string) => m.felder.find((x) => x.name === n)!;
  const [w, setW] = createSignal<Record<string, Wert>>({ weg: 'papier', datum: heuteIso(), aktenzeichen: '', notiz: '' });
  const bv = createMemo(bauvorlagenStand(p));
  const einreichen = () => {
    const a = d.a(); if (!a) return;
    // Stand festhalten: was der Antrag in diesem Moment sagt (auch Projekt, Adressen, Büro) – gilt, solange er eingereicht ist
    const festgehalten: Festgehalten = { felder: Object.fromEntries(ANTRAG_FELDER.map((x) => [`${x.ziel}.${x.feld}`, d.lebend(x.ziel, x.feld) ?? null])),
      werte: antragswerte(d, bv().filter((b) => b.stand === 'da').map((b) => b.schluessel)) };
    ausfuehrenMehrere([
      { objekt: 'einreichung', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, ...w(), von: ich().id, stand_json: JSON.stringify(festgehalten) } },
      { objekt: 'bauantrag', art: 'aendern', objektId: a.id, werte: { stand: 'eingereicht', eingereicht_am: w().datum ?? null, ...(txt(w().aktenzeichen) ? { aktenzeichen: txt(w().aktenzeichen) } : {}) } },
    ], 'Antrag einreichen');
    setW({ ...w(), notiz: '' });
  };
  return (
    <section class="ba-einreichen"><h3>Einreichen</h3>
      <Show when={d.a() && darf('einreichung', 'schreiben')}>
        <div class="ba-nach">
          <For each={['weg', 'datum', 'aktenzeichen', 'notiz']}>{(n) => <FeldEingabe feld={{ ...f(n), kartenBreite: undefined }} wert={w()[n] ?? null} sofort onWert={(x) => setW({ ...w(), [n]: x })} />}</For>
        </div>
        <div><button type="button" class="knopf haupt" disabled={!w().datum} onClick={einreichen}>Als eingereicht vermerken</button></div>
      </Show>
      <Show when={liste().length}>
        <ul class="ba-verlauf"><For each={liste()}>{(x) => <li><b>{kurz(txt(x.werte.datum))}</b> {WEGE.find((g) => g.wert === x.werte.weg)?.titel ?? ''}{x.werte.aktenzeichen ? ` · Az. ${txt(x.werte.aktenzeichen)}` : ''}{x.werte.notiz ? ` · ${txt(x.werte.notiz)}` : ''}{x.werte.von ? <small class="still-text"> · {txt(sicht.benutzer?.[txt(x.werte.von)]?.werte.name)}</small> : null}</li>}</For></ul>
      </Show>
    </section>
  );
}

function Pruefen(p: Mitte): JSX.Element {
  const app = useContext(AppUmgebung);
  const offen = createMemo(offenVon(p));
  const titel = (a: AntragFeld) => a.titel ?? modell(ZIEL_OBJEKT[a.ziel]).felder.find((f) => f.name === a.feld)?.titel ?? a.feld;
  const schritte = () => SCHRITTE.filter((s) => !['pruefen', 'bauvorlagen', 'vordrucke'].includes(s.id)).map((s) => ({ ...s, felder: offen().feld.filter((a) => a.schritt === s.id) })).filter((s) => s.felder.length);
  return (
    <div class="blatt ba-pruefen">
      <Show when={offen().feld.length || offen().bauvorlagen.length} fallback={<p class="ba-ok">✓ Alle Pflichtangaben und Pflicht-Bauvorlagen sind da.</p>}>
        <For each={schritte()}>{(s) => (
          <section><h3>{s.titel} · {s.felder.length} fehlt</h3>
            <ul><For each={s.felder}>{(a) => <li>{titel(a)}</li>}</For></ul>
            <button type="button" class="knopf klein" onClick={() => app?.onReiter(s.id)}>Zu „{s.titel}“</button></section>
        )}</For>
        <Show when={offen().bauvorlagen.length}>
          <section><h3>Bauvorlagen · {offen().bauvorlagen.length} fehlt</h3>
            <ul><For each={offen().bauvorlagen}>{(k) => <li>{BAUVORLAGEN.find((b) => b.schluessel === k)?.titel}</li>}</For></ul>
            <button type="button" class="knopf klein" onClick={() => app?.onReiter('bauvorlagen')}>Zu „Bauvorlagen“</button></section>
        </Show>
      </Show>
      <Paket {...p} />
      <Einreichen {...p} />
    </div>
  );
}

/** Abfolge oben (wie bisher): die Schritte, rot mit Zahl, wo Pflichtangaben fehlen. */
function abfolge(p: Mitte, ansicht: string) {
  const offen = offenVon(p)();
  const zahl = (s: SchrittId) => (s === 'bauvorlagen' ? offen.bauvorlagen.length : s === 'pruefen' || s === 'vordrucke' ? 0 : offen.feld.filter((a) => a.schritt === s).length);
  const schritte = SCHRITTE.map((s) => ({ id: s.id, titel: s.titel, offen: zahl(s.id) }));
  const erster = schritte.find((s) => s.offen)?.id ?? 'pruefen';
  return { schritte, stand: erster, hier: ansicht };
}

export const BAUANTRAG_OBEN: Anpassung = { abfolge, ohneNeu: true, linksTitel: 'Antrag',
  detailsHinweis: 'Jede Angabe steht dort, wo sie hingehört: am Antrag, in den Projektdaten, in den Adressen, am Büro oder an deinem Konto – eine Änderung hier ändert sie dort. Ein grauer Wert ist ein Vorschlag (die Marke sagt, woher); er gilt, bis du etwas Eigenes einträgst.' };
export const BAUANTRAG_MITTE: Record<string, Anpassung> = {
  'bauantrag.verfahren': { mitte: (p) => <Angaben {...p} schritt="verfahren" /> },
  'bauantrag.beteiligte': { mitte: (p) => <Angaben {...p} schritt="beteiligte" /> },
  'bauantrag.grundstueck': { mitte: (p) => <Angaben {...p} schritt="grundstueck" /> },
  'bauantrag.vorhaben': { mitte: (p) => <Angaben {...p} schritt="vorhaben" /> },
  'bauantrag.vordrucke': { mitte: (p) => <Vordrucke {...p} /> },
  'bauantrag.bauvorlagen': { mitte: (p) => <Bauvorlagen {...p} /> },
  'bauantrag.pruefen': { mitte: (p) => <Pruefen {...p} /> },
};
