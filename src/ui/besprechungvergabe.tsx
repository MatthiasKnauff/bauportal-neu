// Besprechung & Vergabe (wie im alten Bauportal, Mock „Besprechung“, Entscheidung 09.12.2026): ein Bereich je LV – oben das LV mit dem
// Auftragnehmer als Oval, darunter die Bieter:innen mit Rang, Wertung und Stand ihres Protokolls; Klick wählt die Bieter:in. Mit Protokoll
// steht es rechts (Reiter Am Bildschirm · Auf Papier · Zurück in die Plattform), ohne stehen in der Mitte die drei Wege (wie bisher:
// Am Bildschirm · Auf Papier · Zurück in die Plattform). Darunter die Vergabe – vergeben, Bauvertrag erst danach, Vergabe aufheben.
// Menüleiste wie bisher: Protokoll · Papier · Unterschreiben · Vergabe für die gewählte Bieter:in. Die Bausteine sind dieselben wie im
// Preisspiegel (Wertung, Vergabefenster) und an der Karte des Angebots.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Mitte } from './baukasten/anpassung';
import { lvVon } from './avakopf';
import { angeboteVon, name, positionenVon, preiseVon } from './avadaten';
import { wertung, zahl } from '../module/ava/rechnung';
import { VergabeFenster } from './preisspiegel';
import { vergabeAufheben } from './vergabeaufheben';
import { Detailkarte } from './baukasten/detailkarte';
import { karteVon } from './ansichten';
import { Abschliessen, ProtokollFunde, bauvertragOeffnen, besprechungAnlegen, besprechungEinlesen, besprechungImOrdnerSuchen, besprechungLoeschen, besprechungUnterschreiben, besprechungWiederOeffnen } from './besprechung';
import { druckOeffnen } from './druck';
import { mitProjektordner } from './projekt';
import { lebende, sicht } from './unterbau/abgleich';
import { darf, modell } from './unterbau/api';
import { geld as eur } from '../kern/werttext';
import { datumText } from '../kern/datum';

/** Stand des Protokolls einer Bieter:in: keins · Entwurf · abgeschlossen */
const STAND = { kein: { zeichen: '○', titel: 'kein Protokoll' }, entwurf: { zeichen: '◐', titel: 'Entwurf' }, fertig: { zeichen: '●', titel: 'abgeschlossen' } };

export function BesprechungVergabe(m: Mitte): JSX.Element {
  const lv = () => lvVon(m);   // nur ein LV dieser Ansicht (keine Einträge „ohne LV“)
  const ang = createMemo(() => (lv() ? angeboteVon(lv()!.id) : []));
  const w = createMemo(() => {
    const l = lv(); if (!l) return [];
    const pr = preiseVon(ang());
    return wertung(positionenVon(l.id), ang(), (a, p) => { const x = pr.get(`${a}:${p}`)?.werte.ep; return x == null || x === '' ? null : zahl(x); });
  });
  const protokoll = (a: Zeile) => lebende('besprechung').find((b) => b.werte.angebot === a.id);
  // in der Reihenfolge des Rangs (ungewertete und ausgeschlossene hinten) – so blättert auch die Karte
  const zeilen = createMemo(() => ang().map((a) => ({ a, w: w().find((x) => x.angebot === a.id), p: protokoll(a) }))
    .sort((x, y) => (x.w?.rang ?? 999) - (y.w?.rang ?? 999) || name(x.a.werte.bieter).localeCompare(name(y.a.werte.bieter), 'de')));
  const beauftragt = () => ang().find((a) => a.werte.beauftragt === true);
  const stand = (p: Zeile | undefined) => (!p ? STAND.kein : p.werte.stand === 'abgeschlossen' ? STAND.fertig : STAND.entwurf);
  const [vergabe, setVergabe] = createSignal<Zeile | null>(null);
  const [abschluss, setAbschluss] = createSignal(false);
  // die drei Wege auch mit Protokoll erreichbar (Wunsch 17.12.2026: bisher nur, wenn man das Protokoll löscht) – mit Protokoll ab Werk das Protokoll
  const [wege, setWege] = createSignal(false);
  // gewählt ist eine Bieter:in (wie bisher) – mit Protokoll steht es rechts; ohne Wahl die beauftragte, sonst Rang 1
  const [bieter, setBieter] = createSignal<string | null>(null);
  // aus einem Sprung (Angebotsbesprechung öffnen, Suche): die Bieter:in dieses Protokolls (Fehler 11.12.2026: stand bei der beauftragten)
  const ausSprung = () => { const id = m.gewaehlt(); return id ? String(sicht.besprechung?.[id]?.werte.angebot ?? '') || null : null; };
  const gewaehlt = createMemo(() => { const l = zeilen(), wahl = bieter() ?? ausSprung();
    return l.find((z) => z.a.id === wahl) ?? l.find((z) => z.a.werte.beauftragt === true) ?? l[0]; });
  createEffect(on(() => lv()?.id, () => setBieter(null), { defer: true }));
  createEffect(on(() => gewaehlt()?.a.id, () => setWege(false), { defer: true }));
  // Mock „Protokoll“ (10.12.2026): links die Bieter:innen, daneben groß das Protokoll – nicht im schmalen Detailbereich
  const waehlen = (a: Zeile) => setBieter(a.id);
  const anlegen = (a: Zeile) => { const id = besprechungAnlegen(a); if (id) setBieter(a.id); return id; };
  // Blanko, Einlesen, Suchen brauchen das Protokoll – fehlt es, wird es vorausgefüllt angelegt (wie bisher)
  const mitProtokoll = (a: Zeile, tun: (p: Zeile) => void) => { const id = besprechungAnlegen(a); const p = id ? lebende('besprechung').find((x) => x.id === id) : undefined; if (p) tun(p); };
  let datei!: HTMLInputElement;
  const einlesen = () => datei.click();
  createEffect(() => {
    const z = gewaehlt(), l = lv(); if (!z || !l) { m.setKnoepfe([]); return; }
    const p = z.p, fest = p?.werte.stand === 'abgeschlossen', schreiben = darf('besprechung', 'schreiben'), an = beauftragt();
    m.setKnoepfe([
      ...(schreiben ? [!p ? { titel: 'Anlegen', zeichen: 'neu', gruppe: 'Protokoll', haupt: true, hilfe: `Protokoll für ${name(z.a.werte.bieter)} vorausgefüllt anlegen`, tun: () => void anlegen(z.a) }
        : fest ? { titel: 'Wieder öffnen', zeichen: 'bearbeiten', gruppe: 'Protokoll', tun: () => besprechungWiederOeffnen(p) }
          : { titel: 'Abschließen …', zeichen: 'erledigt', gruppe: 'Protokoll', haupt: true, hilfe: 'Was im Gespräch geklärt wurde, geht in Adressen und LV', tun: () => setAbschluss(true) },
        { titel: 'Löschen', zeichen: 'loeschen', gruppe: 'Protokoll', rot: true, gesperrt: !p, tun: () => { if (p) besprechungLoeschen(p); } }] : []),
      { titel: 'Blanko drucken', zeichen: 'drucken', gruppe: 'Papier', hilfe: 'Blanko für die Baustelle – Kopf, Bieter:in, Angebot und Klärungspunkte stehen drin', gesperrt: !p && !schreiben,
        tun: () => mitProtokoll(z.a, (x) => druckOeffnen('ava.besprechung_blanko', x.id)) },
      ...(schreiben && darf('dokument', 'schreiben') ? [{ titel: 'Einlesen …', zeichen: 'datei_hoch', gruppe: 'Papier', hilfe: 'Ausgefülltes Blatt als Scan oder Foto einlesen', tun: einlesen },
        { titel: 'Im Ordner suchen', zeichen: 'suche', gruppe: 'Papier', gesperrt: !mitProjektordner(String(l.werte.projekt ?? '')), hilfe: 'Im Projektordner nach dem unterschriebenen Protokoll suchen',
          tun: () => mitProtokoll(z.a, (x) => void besprechungImOrdnerSuchen(x)) }] : []),
      // ein Knopf statt „Digital“ und „PDF“ (12.12.2026): die Druckvorschau – dort PDF, Drucken und Unterschreiben (erst die Bauleitung, dann die Bieter:in)
      { titel: 'Drucken', zeichen: 'drucken', gruppe: 'Protokoll', gesperrt: !p && !schreiben, hilfe: 'Druckvorschau: PDF, Drucken, digital unterschreiben – auch als Zwischenstand',
        tun: () => mitProtokoll(z.a, besprechungUnterschreiben) },
      ...(!an && darf('angebot', 'schreiben') ? [{ titel: 'Vergeben …', zeichen: 'haken', gruppe: 'Vergabe', gesperrt: z.a.werte.ausgeschlossen === true || !z.w?.rang, hilfe: `Nach der Besprechung: an ${name(z.a.werte.bieter)} vergeben`, tun: () => setVergabe(z.a) }] : []),
      ...(an && an.id === z.a.id && (darf('bauvertrag', 'schreiben') || lebende('bauvertrag').some((b) => b.werte.angebot === an.id)) ? [{ titel: 'Bauvertrag', zeichen: 'vertrag', gruppe: 'Vergabe', tun: () => bauvertragOeffnen(an) }] : []),
      ...(an && darf('lv', 'schreiben') ? [{ titel: 'Vergabe aufheben', zeichen: 'zurueck', gruppe: 'Vergabe', hilfe: `Beauftragung von ${name(an.werte.bieter)} zurücknehmen`, tun: () => vergabeAufheben(l) }] : []),
    ]);
  });
  onCleanup(() => m.setKnoepfe([]));
  return (
    <Show when={lv()} fallback={<p class="still-text bv-leer">Links ein LV wählen.</p>}>{(l) => (
      <div class="bv">
        <div class="bv-links">
        <div class="bv-kopf"><b>{[l().werte.nummer, l().werte.name].filter(Boolean).join(' ')}</b>
          <Show when={beauftragt()}>{(a) => <span class="pille lvt-firma bv-an" title="Auftragnehmer:in">AN: {name(a().werte.bieter)}</span>}</Show></div>
        <Show when={zeilen().length} fallback={<p class="still-text">Noch keine Angebote – erst unter „Angebote“ eintragen.</p>}>
          <ul class="bv-bieter" role="list">
            <For each={zeilen()}>{(z) => (
              <li classList={{ gewaehlt: gewaehlt()?.a.id === z.a.id, aus: z.a.werte.ausgeschlossen === true }}>
                <button type="button" class="bv-zeile" onClick={() => waehlen(z.a)} title={z.p ? 'Protokoll rechts zeigen' : 'Bieter:in wählen'}>
                  <span class="bv-name"><b>{name(z.a.werte.bieter)}</b><Show when={z.a.werte.beauftragt === true}> <span class="pille lvt-firma">beauftragt</span></Show>
                    <br /><small class="still-text">{z.w?.rang ? `Rang ${z.w.rang}` : 'nicht gewertet'}{z.w ? ` · ${eur(z.w.nachLass)} €` : ''}</small></span>
                  <span />
                  <span class="bv-stand" title={stand(z.p).titel}>{stand(z.p).zeichen} {stand(z.p).titel}</span>
                </button>
              </li>
            )}</For>
          </ul>
        </Show>
        <p class="still-text klein-text">Klick wählt die Bieter:in – daneben steht ihr Protokoll.</p>
        <div class="bv-vergabe">
          <h3>Vergabe</h3>
          <Show when={beauftragt()} fallback={<>
            <p class="still-text">Noch nicht vergeben. Der Bauvertrag erscheint erst nach der Vergabe.</p>
            <Show when={darf('angebot', 'schreiben')}><div class="reihe"><For each={zeilen().filter((z) => z.w?.rang && z.a.werte.ausgeschlossen !== true).slice(0, 3)}>{(z) =>
              <button type="button" class="knopf" classList={{ haupt: z.w?.rang === 1 }} onClick={() => setVergabe(z.a)}>An {name(z.a.werte.bieter)} vergeben …</button>}</For></div></Show>
          </>}>{(a) => (
            <div class="bv-auftrag">
              <span>An <b>{name(a().werte.bieter)}</b> vergeben{a().werte.auftragsdatum ? ` am ${datumText(String(a().werte.auftragsdatum))}` : ''}</span>
              <span class="reihe">
                <Show when={darf('bauvertrag', 'schreiben') || lebende('bauvertrag').some((b) => b.werte.angebot === a().id)}>
                  <button type="button" class="knopf" onClick={() => bauvertragOeffnen(a())}>Bauvertrag …</button></Show>
                <Show when={darf('lv', 'schreiben')}><button type="button" class="knopf still" onClick={() => vergabeAufheben(l())}>Vergabe aufheben</button></Show>
              </span>
            </div>
          )}</Show>
        </div>
        </div>
        <div class="bv-rechts">
        <Show when={gewaehlt()}>{(z) => <>
          <Show when={z().p && !wege()}><button type="button" class="knopf klein still bv-zu-wegen" onClick={() => setWege(true)}>Am Bildschirm · Auf Papier · Zurück in die Plattform …</button></Show>
          <Show when={!wege() && z().p}>{(p) => <Detailkarte modell={modell('besprechung')} zeile={sicht.besprechung?.[p().id] ?? p()} {...karteVon('besprechung')} breit kopfTitel={() => `Angebotsbesprechung · ${name(z().a.werte.bieter)}`} verborgen={['projekt', 'lv', 'angebot']} />}</Show>
          <Show when={(!z().p || wege()) && darf('besprechung', 'schreiben')}>
            <div class="bv-wege">
              <div><b>Am Bildschirm</b><span>Vorausgefüllt aus Projekt, Angebot und Preisspiegel – im Gespräch ergänzen, „Abschließen“ übernimmt Nachlass und Skonto.</span>
                <Show when={z().p} fallback={<button type="button" class="knopf haupt" onClick={() => void anlegen(z().a)}>Protokoll anlegen</button>}>
                  <button type="button" class="knopf haupt" onClick={() => setWege(false)}>Protokoll öffnen</button></Show></div>
              <div><b>Auf Papier</b><span>Blanko für die Baustelle: Kopf, Bieter:in, Angebot und Klärungspunkte stehen drin, die Gesprächsfelder sind Linien.</span>
                <button type="button" class="knopf" onClick={() => mitProtokoll(z().a, (x) => druckOeffnen('ava.besprechung_blanko', x.id))}>Blanko drucken</button></div>
              <div><b>Zurück in die Plattform</b><span>Ausgefülltes Blatt als Scan oder Foto einlesen – oder im Projektordner suchen lassen.</span>
                <span class="reihe"><Show when={darf('dokument', 'schreiben')}><button type="button" class="knopf" onClick={einlesen}>Einlesen …</button></Show>
                  <Show when={mitProjektordner(String(l().werte.projekt ?? ''))}><button type="button" class="knopf" onClick={() => mitProtokoll(z().a, (x) => void besprechungImOrdnerSuchen(x))}>Suchen</button></Show></span></div>
            </div>
          </Show>
          <Show when={!wege() && z().p}>{(p) => <ProtokollFunde z={p()} />}</Show>
          <input ref={datei} type="file" accept=".pdf,image/*" hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; mitProtokoll(z().a, (x) => besprechungEinlesen(x, f)); }} />
          <Show when={abschluss() && z().p}>{(p) => <Abschliessen z={p()} onZu={() => setAbschluss(false)} />}</Show>
        </>}</Show>
        </div>
        <Show when={vergabe()}>{(a) => <VergabeFenster lv={l()} angebot={a()} summe={w().find((x) => x.angebot === a().id)?.nachLass ?? 0} onZu={() => setVergabe(null)} />}</Show>
      </div>
    )}</Show>
  );
}
