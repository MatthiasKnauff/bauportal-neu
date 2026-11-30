// App Bauantrag in der Oberfläche (wie bisher): Schritte als Abfolge oben, je Schritt die Angaben mit Herkunft. Jede Angabe steht dort, wo
// sie hingehört (Antrag, Projekt, Adressen, Konto, Büro) – geändert wird sie dort, mit denselben Bausteinen wie überall (Feldeingabe,
// Detailkarte-Raster, Auswahlliste). Leere Felder zeigen, was die Quellen vorschlagen (wie das Erben). Gerechnet: module/bauantrag/antrag.ts.
import { For, Show, createMemo, createResource, createSignal, useContext, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { gilt, type Feld, type Wert } from '../kern/modell';
import { ANTRAG_FELDER, BAUVORLAGEN, SCHRITTE, ZIEL_OBJEKT, bvStand, erkennen, fehlt, giltFeld, nachFrist, vorschlaege, type AntragFeld, type Datei, type SchrittId, type Ziel } from '../module/bauantrag/antrag';
import { BV_STAENDE } from '../module/bauantrag/beipackzettel';
import { BUERO_ID, KONTO_FELDER } from '../module/verwaltung/beipackzettel';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { projektId } from './projekt';
import { planDerVersion, planVersionen } from './plandaten';
import { feldAendern } from './baukasten/detailkarte';
import { FeldEingabe } from './baukasten/feld';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Auswahlliste } from './baukasten/auswahlliste';
import { AppUmgebung } from './baukasten/rahmen';
import type { Anpassung, Mitte } from './baukasten/anpassung';

/** Der Eintrag dieses Antrags (je Version einer – angelegt, sobald etwas eingetragen wird). */
const antragVon = (p: Mitte): Zeile | undefined => p.alle()[0];
const projekt = () => { const id = projektId(); return id ? sicht.projekt?.[id] : undefined; };
const gebaeude = () => {
  const pr = projektId(); if (!pr) return [];
  const v = lebende('version').filter((x) => x.werte.projekt === pr && x.werte.bereich === 'gebaeudemodell');
  const g = v.find((x) => x.werte.gueltig) ?? v[0];
  return g ? lebende('gebaeude').filter((x) => x.werte.version === g.id).map((x) => x.werte) : [];
};

/** Alles, was ein Schritt braucht: Einträge je Ziel, Vorschläge, wirksame Werte, Schreiben. */
function antragDaten(p: Mitte) {
  const a = () => antragVon(p);
  const vs = () => vorschlaege({ projekt: projekt()?.werte ?? {}, antrag: a()?.werte ?? {}, buero: sicht.buero?.[BUERO_ID]?.werte ?? {},
    ich: { id: ich().id, werte: sicht.benutzer?.[ich().id]?.werte ?? {} }, gebaeude: gebaeude() });
  const eigen = (ziel: Ziel, feld: string): Wert | undefined => zeile(ziel)?.werte[feld];
  const wirksam = (ziel: Ziel, feld: string): Wert | undefined => { const w = eigen(ziel, feld); return w === null || w === undefined || w === '' ? vs()[`${ziel}.${feld}`]?.wert : w; };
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
  return { a, vs, zeile, wirksam, darfZiel, schreiben, giltA };
}

// ---------- Bauvorlagen: Dateien im Projektordner (je Projekt einmal gelesen, „↻“ liest neu) ----------
const [neuLesen, setNeuLesen] = createSignal(0);
const [dateien] = createResource(() => [projektId(), neuLesen()] as const, async ([pr]) => {
  if (!pr) return [] as Datei[];
  try { return (await ruf<{ dateien: Datei[] }>(`/api/ablage/alle?projekt=${pr}`)).dateien; } catch { return [] as Datei[]; }
});
const handDateien = (w: Zeile | undefined): Datei[] => String(w?.werte.dateien ?? '').split('\n').filter(Boolean).map((pfad) => ({ pfad }));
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

const kurz = (iso: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');
const dateiLink = (pfad: string) => `/api/ablage/datei?projekt=${projektId()}&pfad=${encodeURIComponent(pfad)}`;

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
  const hinweisOhne = (ziel: Ziel) => (ziel === 'bauherr' ? 'Erst oben die Bauherrschaft aus den Adressen wählen.' : ziel === 'entwurf' ? 'Erst die bauvorlageberechtigte Person wählen.' : '');
  return (
    <div class="blatt frei ba-schritt">
      <Kartenrahmen label={SCHRITTE.find((s) => s.id === p.schritt)!.titel} ohneKopf>
        <For each={abschnitte()}>{(ab) => (
          <fieldset data-gruppe={ab}><legend>{ab}</legend>
            <For each={felder().filter((a) => (a.abschnitt ?? '') === ab)}>{(a) => {
              const k = `${a.ziel}.${a.feld}`, f = feldVon(a);
              const v = () => vsM()[k];
              return <FeldEingabe feld={f} wert={d.zeile(a.ziel)?.werte[a.feld] ?? null} objekt={ZIEL_OBJEKT[a.ziel]} zusammenhang={d.zeile(a.ziel)?.werte ?? { projekt: projektId() }}
                erbe={v() ? { wert: v()!.wert, von: v()!.von } : undefined} gesperrt={!d.darfZiel(a.ziel, a.feld)}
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
  return (
    <div class="blatt ba-vorlagen">
      <Show when={dateien.loading}><p class="still-text klein-text">Projektordner wird gelesen …</p></Show>
      <ul class="ba-liste">
        <For each={liste()}>{(b) => (
          <li class="ba-vorlage" classList={{ fehlt: b.stand === 'offen' && b.pflicht, weg: b.stand === 'entfaellt' }}>
            <div class="ba-vorlage-kopf">
              <b>{b.titel}{b.pflicht ? ' *' : ''}</b>
              <div class="auswahl klein" role="radiogroup" aria-label={`Stand ${b.titel}`}>
                <For each={BV_STAENDE}>{(s) => <button type="button" role="radio" aria-checked={b.stand === s.wert} classList={{ aktiv: b.stand === s.wert }} disabled={!schreiben() || b.schluessel === 'antrag'}
                  onClick={() => setzen(b.schluessel, b.eintrag, { stand: s.wert }, `${b.titel}: ${s.titel}`)}>{s.titel}</button>}</For>
              </div>
            </div>
            <Show when={b.schluessel === 'antrag'}><small class="still-text">kommt aus dem Bauportal (amtlicher Vordruck, nächste Stufe)</small></Show>
            <Show when={b.dateien.length}>
              <div class="ba-dateien"><For each={b.dateien}>{(x) => <a href={dateiLink(x.pfad)} target="_blank" rel="noopener" title={x.pfad}>{x.pfad.split('/').pop()}</a>}</For>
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
              </div>
            </Show>
          </li>
        )}</For>
      </ul>
    </div>
  );
}

/** Prüfen: was vor dem Einreichen noch fehlt – je Schritt, mit Sprung dorthin. */
function Pruefen(p: Mitte): JSX.Element {
  const app = useContext(AppUmgebung);
  const offen = createMemo(offenVon(p));
  const titel = (a: AntragFeld) => a.titel ?? modell(ZIEL_OBJEKT[a.ziel]).felder.find((f) => f.name === a.feld)?.titel ?? a.feld;
  const schritte = () => SCHRITTE.filter((s) => s.id !== 'pruefen' && s.id !== 'bauvorlagen').map((s) => ({ ...s, felder: offen().feld.filter((a) => a.schritt === s.id) })).filter((s) => s.felder.length);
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
    </div>
  );
}

/** Abfolge oben (wie bisher): die Schritte, rot mit Zahl, wo Pflichtangaben fehlen. */
function abfolge(p: Mitte, ansicht: string) {
  const offen = offenVon(p)();
  const zahl = (s: SchrittId) => (s === 'bauvorlagen' ? offen.bauvorlagen.length : s === 'pruefen' ? 0 : offen.feld.filter((a) => a.schritt === s).length);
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
  'bauantrag.bauvorlagen': { mitte: (p) => <Bauvorlagen {...p} /> },
  'bauantrag.pruefen': { mitte: (p) => <Pruefen {...p} /> },
};
