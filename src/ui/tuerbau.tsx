// Baustein Türbauer (Entscheidung 08.12.2026) in der Karte einer Zeile der Türliste: zwei Bauer – Innentür und Außentür –, je Schritt
// für Schritt zum Anklicken (Türart, Flügel und Anschlag, Türblatt, Lichtausschnitt, Zarge/Rahmen, Beschlag, Anforderungen, Zubehör).
// Links die Ansicht von der Bandseite mit dem Normmaß nach DIN 18101 aus dem Rohbaumaß. Jede Wahl ist ein Befehl (Rückgängig);
// eigene Werte bleiben in den Feldern der Karte möglich. Rechnung und Ansicht: module/ava/tuerbau.ts.
import { zahlBis } from '../kern/werttext';
import { MassPlatz } from './baukasten/massplatz';
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { NORM_BREITEN, NORM_BREITEN_2FLG, NORM_HOEHEN, SCHRITTE, ZUBEHOER_TEXT, bauerVon, maulweite, massSetzen, normEinzel, normmass, oberlichtHoehe, seitenteilBreite, tuerSvg, tuerbauVon, wahlSetzen, wertVon, zweifluegelig, kettenMass, type Schritt, type TuerMass } from '../module/ava/tuerbau';
import { AUSSTATTUNG, istFensterArt } from '../module/ava/tueren';
import { aufbauVon, inMm, typAusArt, typSetzen, typenZurArt } from '../module/ava/fensterbau';
import { ausfuehren } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { FensterErgebnis, Fensterbau, Wahl } from './fensterbau';

/** Tür (Türbauer) oder Fenster (Fensterbau)? Ohne Art gilt die Zeile als Tür, wie in der Liste. */
const istTuer = (z: Zeile) => !istFensterArt(z.werte.art);
const nr = (z: Zeile) => String(z.werte.nr || 'Tür');
const mm = (n: number) => zahlBis(n, 3);

/** Ansicht neben den Angaben: Fenster → Fensterbau, Türen → Ansicht aus dem Türbauer mit Normmaß. */
// Haustür / Außentür (Wunsch 09.12.2026): Ansicht und Teilung aus dem Fensterbauer (Felder, Pfosten, Maßketten), dazu die Schritte des Türbauers
const imFensterbau = (z: Zeile) => !istTuer(z) || bauerVon(z.werte.art) === 'aussen';
export function ElementErgebnis(p: { zeile: Zeile }): JSX.Element {
  return <Show when={!imFensterbau(p.zeile)} fallback={<FensterErgebnis zeile={p.zeile} />}><TuerErgebnis zeile={p.zeile} /></Show>;
}
/** Werkzeuge bei den Maßen: Fensterbau bzw. Türbauer. */
export function ElementBau(p: { zeile: Zeile }): JSX.Element {
  return <><ElementArt zeile={p.zeile} />
    <Show when={istTuer(p.zeile)} fallback={<Fensterbau zeile={p.zeile} />}><Show when={bauerVon(p.zeile.werte.art) === 'aussen'}><Fensterbau zeile={p.zeile} /></Show><Tuerbau zeile={p.zeile} /></Show></>;
}

/** Art des Elements – immer da, gleich ob es als Fenster, Tür oder Haustür begonnen wurde (Wunsch 14.12.2026; vorher nur beim Fenster,
 *  bei der Tür nur Tür/Haustür, und bei der Haustür verschwand sie). Die Art bestimmt Liste und Bauer; ein schon gezeichneter Aufbau
 *  bekommt die passende Bauart. */
const ELEMENT_ARTEN: [string, string][] = [['Fenster', 'Fenster'], ['Fenstertür', 'Fenstertür'], ['Hebeschiebetür', 'Hebeschiebetür'], ['Schiebefenster', 'Schiebefenster'], ['Innentür', 'Tür (innen)'], ['Haustür', 'Haustür / Außentür']];
function ElementArt(p: { zeile: Zeile }): JSX.Element {
  const art = () => String(p.zeile.werte.art ?? '');
  const passend = () => ELEMENT_ARTEN.find(([a]) => a === art())?.[0] ?? (istTuer(p.zeile) ? (bauerVon(art()) === 'aussen' ? 'Haustür' : 'Innentür') : typAusArt(art()) === 'hst' ? 'Hebeschiebetür' : 'Fenster');
  const waehlen = (neu: string) => {
    if (neu === art()) return;
    const a = p.zeile.werte.aufbau ? aufbauVon(p.zeile.werte) : null;
    const umbau = a && !typenZurArt(neu).includes(a.typ) ? typSetzen(a, typAusArt(neu)) : null;
    const gespeichert = umbau && (({ blatt: _b, klingel: _k, ...rest }) => rest)(umbau);   // nur zum Zeichnen – nicht speichern
    ausfuehren({ objekt: 'tuer', art: 'aendern', objektId: p.zeile.id, werte: { art: neu, ...(gespeichert ? { aufbau: JSON.stringify(gespeichert) } : {}) } }, `${nr(p.zeile)}: Art ${neu}`);
  };
  // eine Art aus der Liste, die hier nicht steht (z. B. „Brandschutztür“), bleibt als eigene Kachel sichtbar
  const eigene = () => (art() && !ELEMENT_ARTEN.some(([a]) => a === art()) ? [[art(), art()] as [string, string]] : []);
  return <Wahl titel="Elementart" werte={[...ELEMENT_ARTEN, ...eigene()]} wert={art() || passend()} gesperrt={!darf('tuer', 'schreiben')} onWert={waehlen} />;
}

function TuerErgebnis(p: { zeile: Zeile }): JSX.Element {
  const w = () => p.zeile.werte;
  const innen = () => bauerVon(w().art) !== 'aussen';
  const n = createMemo(() => (innen() ? normmass(w().b, w().h, w().flg, tuerbauVon(w()).kante) : null));
  const b = () => inMm(w().b), h = () => inMm(w().h);
  return (
    <section class="fb-ergebnis tb-ergebnis" aria-label="Ansicht der Tür">
      {/* Maße der Kette anklicken und eintippen – wie im Fensterbau (Baustein Maßplatz, 17.12.2026) */}
      <MassPlatz klasse="tb-ansicht" svg={tuerSvg(w(), 300, true, `k${p.zeile.id}`)} onMass={darf('tuer', 'schreiben') ? (k, v) => ausfuehren({ objekt: 'tuer', art: 'aendern', objektId: p.zeile.id,
        werte: kettenMass(w(), k as TuerMass, v) as Zeile['werte'] }, `${nr(p.zeile)}: Maß`) : undefined} />
      <div class="fb-kennzahlen">
        <div><span>Rohbaumaß</span><b>{b() && h() ? `${mm(b())} × ${mm(h())} mm` : '– bitte Breite und Höhe eintragen'}</b></div>
        <Show when={n()} fallback={<div><span>{innen() ? 'Normmaß' : 'Rahmenaußenmaß'}</span><b>{innen() ? '–' : b() && h() ? `ca. ${mm(b() - 20)} × ${mm(h() - 10)} mm` : '–'}</b></div>}>
          {(x) => <><div><span>Baurichtmaß (DIN 18101)</span><b>{mm(x().brm.b)} × {mm(x().brm.h)} mm</b></div>
            <div><span>Türblatt {tuerbauVon(w()).kante === 'stumpf' ? 'stumpf' : 'gefälzt'}</span><b>{mm(x().blatt.b)} × {mm(x().blatt.h)} mm</b></div>
            <div><span>Zargenfalzmaß</span><b>{mm(x().falz.b)} × {mm(x().falz.h)} mm</b></div>
            <div><span>lichter Durchgang</span><b>ca. {mm(x().licht.b)} × {mm(x().licht.h)} mm</b></div></>}
        </Show>
        <Show when={maulweite(w().wand)}><div><span>Maulweite der Zarge</span><b>{mm(maulweite(w().wand))} mm</b></div></Show>
      </div>
      <Show when={n() && !n()!.passt}>
        <p class="hinweis-kasten">Die Rohbauöffnung weicht vom Normmaß ab: {n()!.abweichung.b ? `Breite ${n()!.abweichung.b > 0 ? '+' : ''}${n()!.abweichung.b} mm` : ''}{n()!.abweichung.b && n()!.abweichung.h ? ', ' : ''}{n()!.abweichung.h ? `Höhe ${n()!.abweichung.h > 0 ? '+' : ''}${n()!.abweichung.h} mm` : ''} gegenüber der Wandöffnung {mm(n()!.wand.b)} × {mm(n()!.wand.h)} mm – Normtür mit breiterer Fuge oder Sondermaß.</p>
      </Show>
      <Show when={innen() && b() > 0 && h() > 0 && !n()}><p class="hinweis-kasten">Für diese Öffnung gibt es kein Normmaß nach DIN 18101 – Sondermaß.</p></Show>
      <p class="still-text klein-text">Ansicht von der Bandseite (die Seite, zu der die Tür aufgeht). {innen() ? 'Wandöffnung nach DIN 18100 = Baurichtmaß + 10 mm in der Breite und + 5 mm in der Höhe.' : 'Außentüren haben kein Normmaß nach DIN 18101 – das Rahmenaußenmaß ergibt sich aus dem Rohbaumaß abzüglich der Anschlussfugen.'}</p>
    </section>
  );
}

function Tuerbau(p: { zeile: Zeile }): JSX.Element {
  const w = () => p.zeile.werte;
  const darfIch = () => darf('tuer', 'schreiben');
  const bauer = () => bauerVon(w().art) ?? 'innen';
  const setzen = (werte: Record<string, unknown>, titel: string) => ausfuehren({ objekt: 'tuer', art: 'aendern', objektId: p.zeile.id, werte: werte as Zeile['werte'] }, `${nr(p.zeile)}: ${titel}`);
  // noch einmal auf die gewählte Kachel: Wahl zurücknehmen (außer bei der Türart – die bestimmt den Bauer)
  const waehlen = (f: Schritt['felder'][number], wert: string) => setzen(wahlSetzen(w(), f, wert === wertVon(w(), f) && f.feld !== 'art' && f.feld !== 'kante' ? '' : wert), f.titel);
  const haken = () => new Set(String(w().ausstattung ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  const hakenUm = (k: string) => { const h = haken(); if (h.has(k)) h.delete(k); else h.add(k); setzen({ ausstattung: [...h].join(',') || null }, hakenTitel(k)); };
  const hakenTitel = (k: string) => ZUBEHOER_TEXT[k]?.kurz ?? AUSSTATTUNG.find((a) => a.wert === k)?.titel ?? k;
  // eigener Wert im Feld (nicht unter den Kacheln): als Kachel mitzeigen, damit man sieht, was gilt
  const werte = (f: Schritt['felder'][number]) => { const v = wertVon(w(), f), l = f.wahl.map((o) => [o.wert, o.titel ?? o.wert] as [string, string]); return v && !f.wahl.some((o) => o.wert === v) ? [...l, [v, v] as [string, string]] : l; };
  const breiten = () => (zweifluegelig(w().flg) ? NORM_BREITEN_2FLG : NORM_BREITEN);
  const bau = () => tuerbauVon(w());
  const massWert = (feld: 'stB' | 'olH' | 'bk') => (feld === 'bk' ? Math.max(1, bau().bk ?? 1) : feld === 'stB' ? Math.round(seitenteilBreite(bau(), inMm(w().b) || 885)) : Math.round(oberlichtHoehe(bau(), inMm(w().h) || 2130)));
  return (
    <section class="fensterbau tuerbau" aria-label="Türbauer">
      <h3 class="fb-kopf">{bauer() === 'aussen' ? 'Haustür / Außentür' : 'Tür'} zusammenstellen <small class="still-text">Schritt für Schritt – jede Wahl ändert Ansicht und LV-Text</small></h3>
      <For each={SCHRITTE[bauer()]}>{(s, i) => (
        <div class="tb-schritt">
          <b class="tb-nr"><i>{i() + 1}</i>{s.titel}<Show when={s.k === 'zub'}> <small class="still-text">– im LV eigene Positionen</small></Show></b>
          <For each={s.felder}>{(f) => <>
            <Wahl titel={f.titel} werte={werte(f)} wert={wertVon(w(), f)} gesperrt={!darfIch()} onWert={(v) => waehlen(f, v)} />
            {/* eigener Wert statt der Kacheln (die Felder stehen in der Karte nicht noch einmal) – nur bei Feldern der Liste */}
            <Show when={!f.bau && f.feld !== 'din' && darfIch()}><input type="text" class="tb-eigen" placeholder={`${f.titel}: eigener Wert …`} aria-label={`${f.titel}: eigener Wert`} value={f.wahl.some((o) => o.wert === wertVon(w(), f)) ? '' : wertVon(w(), f)}
              onChange={(e) => { const v = e.currentTarget.value.trim(); if (v || !f.wahl.some((o) => o.wert === wertVon(w(), f))) setzen({ [f.feld]: v || null }, f.titel); }} /></Show>
          </>}</For>
          <For each={(s.masse ?? []).filter((m) => (m.nur ? String(bau()[m.wenn] ?? '') === m.nur : !!bau()[m.wenn]))}>{(m) => (
            <label class="fb-zeile"><span class="fb-titel">{m.titel}</span><input type="number" class="tb-eigen tb-mass" min={m.feld === 'bk' ? 1 : 150} step={m.feld === 'bk' ? 1 : 10} value={massWert(m.feld)} disabled={!darfIch()} aria-label={m.titel}
              onChange={(e) => setzen(massSetzen(w(), m.feld, Number(e.currentTarget.value) || null), m.titel)} /></label>)}</For>
          <Show when={s.k === 'blatt' || s.k === 'rahmen'}>
            <label class="fb-zeile"><span class="fb-titel">Farbe / RAL</span><input type="text" class="tb-eigen" value={String(w().farbe ?? '')} disabled={!darfIch()} placeholder="z. B. RAL 9010"
              onChange={(e) => setzen({ farbe: e.currentTarget.value.trim() || null }, 'Farbe')} /></label>
          </Show>
          {/* Normmaß nach DIN 18101: bei „Flügel und Anschlag“ der Innentür – setzt das Rohbaumaß auf die Wandöffnung nach DIN 18100 */}
          <Show when={bauer() === 'innen' && s.k === 'flg'}>
            <Wahl titel="Normbreite (Baurichtmaß, mm)" werte={breiten().map((n) => [String(n), mm(n)] as [string, string])} wert={String(normEinzel(w().b, 'b', w().flg) ?? '')} gesperrt={!darfIch()} onWert={(v) => setzen({ b: Number(v) + 10 }, 'Normbreite')} />
            <Wahl titel="Normhöhe (Baurichtmaß, mm)" werte={NORM_HOEHEN.map((n) => [String(n), mm(n)] as [string, string])} wert={String(normEinzel(w().h, 'h') ?? '')} gesperrt={!darfIch()} onWert={(v) => setzen({ h: Number(v) + 5 }, 'Normhöhe')} />
          </Show>
          <Show when={s.haken?.length}>
            <div class="wahl-chips" role="group" aria-label={`${s.titel}: Ausstattung`}>
              <For each={s.haken}>{(k) => <button type="button" role="checkbox" aria-checked={haken().has(k)} classList={{ aktiv: haken().has(k) }} disabled={!darfIch()} onClick={() => hakenUm(k)}>{hakenTitel(k)}</button>}</For>
            </div>
          </Show>
        </div>)}</For>
    </section>
  );
}
