// Abnahme vor Ort (Post & Vorgänge, wie im bisherigen Bauportal): Schritt für Schritt (Baustein Schrittweise) – Angaben,
// Mängel mit Fotos, Erklärung, Unterschreiben. Jede Eingabe gilt sofort (Befehle mit Rückgängig). Sobald Auftraggeber:in oder
// Auftragnehmer:in unterschrieben hat, ist der Inhalt fest (Sperre im Modell, entschieden in der Datenbank); danach gehen nur noch
// die übrigen Unterschriften und „Abschließen“. Ergänzungen danach: Nachtrag (eine neue Abnahme mit Bezug).
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { PARTEIEN, alleDa, fehltNoch, gewaehrleistung } from '../module/post/abnahme';
import { Schrittweise } from './baukasten/schrittweise';
import { Detailkarte } from './baukasten/detailkarte';
import { Unterliste } from './baukasten/unterliste';
import { Auswahlliste } from './baukasten/auswahlliste';
import { UnterschriftFenster } from './baukasten/unterschrift';
import { fotosHochladen } from './baukasten/bilder';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { ausfuehren, ausfuehrenMehrere, fest, lebende, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { druckOeffnen } from './druck';
import { bauherrVon } from './projekt';
import { datumText as de, heuteIso as heute } from '../kern/datum';

const [offen, setOffen] = createSignal<string | null>(null);   // die Abnahme, die gerade vor Ort bearbeitet wird

/** Neue Abnahme (oder Nachtrag zu einer festen): mit Datum heute, „abgenommen“, 4 Jahre (VOB/B), Teilnehmer:innen wie bisher vorbelegt. */
export function abnahmeNeu(projekt: string, nachtragZu?: string): string {
  const p = sicht.projekt?.[projekt]?.werte, alt = nachtragZu ? sicht.abnahme?.[nachtragZu]?.werte : undefined;
  const w: Werte = alt
    ? { ...Object.fromEntries(['firma', 'lv', 'arbeiten', 'auftrag_vom', 'ort', 'teilnehmer_ag', 'teilnehmer_arch', 'teilnehmer_an', 'gw_jahre', 'frist'].map((k) => [k, alt[k] ?? null])),
      vorbehalt: true, nachtrag_zu: nachtragZu ?? null }
    : { abgenommen: true, gw_jahre: '4', teilnehmer_arch: ich().name, teilnehmer_ag: (p && bauherrVon(p, sicht.kontakt)) || null };
  const id = neueKennung();
  ausfuehren({ objekt: 'abnahme', art: 'anlegen', objektId: id, werte: { ...w, projekt, abnahme_am: heute() } }, nachtragZu ? 'Nachtrag zur Abnahme anlegen' : 'Abnahme anlegen');
  setOffen(id);
  return id;
}

/** In der Karte einer Abnahme: Stand, „Abnahme vor Ort“ (Schritt für Schritt), PDF und – wenn fest – „Nachtrag“. */
export function AbnahmeKnoepfe(p: { z: Zeile }) {
  const w = () => p.z.werte;
  return (
    <div class="abnahme-knoepfe">
      <p class="still-text klein-text">{w().abgeschlossen ? `Abgeschlossen am ${String(w().abgeschlossen)}${w().inhalt_fest ? ' – unterschrieben und gesperrt' : ' – noch änderbar (nur die Architekt:in hat unterschrieben)'}`
        : w().inhalt_fest ? 'Unterschrieben – der Inhalt ist fest, es fehlen noch Unterschriften oder das Abschließen.' : 'Entwurf – wird laufend gespeichert.'}</p>
      <div class="knopf-reihe">
        <button type="button" class="knopf haupt" onClick={() => setOffen(p.z.id)}>Abnahme vor Ort öffnen</button>
        <button type="button" class="knopf" onClick={() => druckOeffnen('post.abnahme', p.z.id)}>PDF</button>
        <Show when={w().inhalt_fest && darf('abnahme', 'schreiben')}><button type="button" class="knopf" onClick={() => abnahmeNeu(String(w().projekt), p.z.id)}>Nachtrag …</button></Show>
      </div>
    </div>
  );
}

/** Das Fenster „Abnahme vor Ort“ – einmal in der App eingehängt, öffnet sich für die gewählte Abnahme. */
export function AbnahmeVorOrt() {
  return <Show when={offen() && sicht.abnahme?.[offen()!] ? offen() : null} keyed>{(id) => <Ablauf id={id} />}</Show>;
}

function Ablauf(p: { id: string }) {
  const z = () => sicht.abnahme![p.id]!;
  const w = () => z().werte;
  const m = modell('abnahme');
  const maengel = () => lebende('abnahme_mangel').filter((x) => x.werte.abnahme === p.id);
  const zu = () => fest('abnahme', w());
  const schreiben = () => darf('abnahme', 'schreiben');
  const setzen = (werte: Werte, titel: string) => ausfuehren({ objekt: 'abnahme', art: 'aendern', objektId: p.id, werte }, titel);
  const titel = () => `${w().nachtrag_zu ? 'Nachtrag zur Abnahme' : 'Abnahme'}${w().firma ? ` · ${verweisname('kontakt', String(w().firma))}` : ''}`;

  // Angaben: der Auftrag aus der Ausschreibung (beauftragte Angebote) füllt Firma, Arbeiten und Auftragsdatum
  const auftraege = () => lebende('angebot').filter((a) => a.werte.beauftragt === true && sicht.lv?.[String(a.werte.lv)]?.werte.projekt === w().projekt)
    .map((a) => { const lv = sicht.lv![String(a.werte.lv)]!; return { wert: a.id, titel: `${verweisname('kontakt', String(a.werte.bieter))} – ${String(lv.werte.name ?? '')}`, a, lv }; });
  const auftragWaehlen = (wert: string | null) => { const x = auftraege().find((o) => o.wert === wert); if (!x) return;
    setzen({ firma: x.a.werte.bieter ?? null, lv: x.lv.id, arbeiten: x.lv.werte.name ?? null, auftrag_vom: x.lv.werte.zuschlag ?? null }, 'Auftrag übernehmen'); };
  const angaben = () => (<>
    <Show when={!zu() && auftraege().length}>
      <div class="feld"><span>Auftrag aus der Ausschreibung</span>
        <Auswahlliste titel="Auftrag wählen" platzhalter="– Auftrag wählen –" wert={auftraege().find((o) => o.lv.id === w().lv)?.wert ?? null} optionen={auftraege()} onWert={auftragWaehlen} /></div>
    </Show>
    <Detailkarte modell={m} zeile={z()} ohneKopf ohneRahmen nurGruppen={['Angaben', 'Teilnehmer:in']} verborgen={['projekt', 'lv']} />
  </>);

  const maengelSchritt = () => <AbnahmeMaengel id={p.id} />;

  // Erklärung: angekreuzt, was zutrifft; die Mängelliste ergibt sich aus den eingetragenen Mängeln
  const erklaerung = () => (<>
    <Detailkarte modell={m} zeile={z()} ohneKopf ohneRahmen nurGruppen={['Erklärung']} verborgen={['projekt']} />
    <ErklaerungHinweis id={p.id} />
  </>);

  // Unterschreiben: nacheinander am Gerät (Baustein Unterschrift); wer nicht da ist: „nicht anwesend“
  const [wer, setWer] = createSignal<'ag' | 'an' | 'arch' | null>(null);
  const fehlt = () => fehltNoch(w(), maengel().length);
  const unterschreiben = (k: 'ag' | 'an' | 'arch', bild: string, text: string) => {
    const neu: Werte = { [`unterschrift_${k}`]: bild, [`name_${k}`]: text.split(' · ')[0] ?? '', [`fehlt_${k}`]: false, [`zeit_${k}`]: new Date().toISOString() };
    if (!w()[`teilnehmer_${k}`] && neu[`name_${k}`]) neu[`teilnehmer_${k}`] = neu[`name_${k}`]!;   // wer unterschreibt, war dabei
    // Auftraggeber:in oder Auftragnehmer:in unterschreibt: ab jetzt ist der Inhalt fest (wie bisher)
    if (k !== 'arch') neu.inhalt_fest = true;
    setzen(neu, `Unterschrift ${PARTEIEN.find((x) => x.k === k)!.titel}`);
  };
  const [laeuft, setLaeuft] = createSignal(false);
  const abschliessen = async () => {
    setLaeuft(true);
    try {
      const jetzt = new Date();
      const inhalt = JSON.stringify({ w: w(), maengel: maengel().map((x) => x.werte.text) });
      const summe = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(inhalt)))].map((b) => b.toString(16).padStart(2, '0')).join('');
      setzen({ abgeschlossen: `${jetzt.toLocaleDateString('de-DE')} ${jetzt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`, pruefsumme: summe }, 'Abnahme abschließen');
      const folgen: string[] = [];
      // Folgen wie bisher: das Abnahmedatum (und die Gewährleistung) in die Ausschreibung – Sicherheiten, Schlussrechnung, Verjährung
      const lv = w().lv ? sicht.lv?.[String(w().lv)] : undefined;
      if (lv && w().abgenommen === true && w().abnahme_am && lv.werte.abnahme !== w().abnahme_am && darf('lv', 'schreiben')) {
        ausfuehren({ objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { abnahme: w().abnahme_am ?? null, ...(Number(w().gw_jahre) ? { gewaehrleistung_jahre: Number(w().gw_jahre) } : {}) } }, 'Abnahme in die Ausschreibung');
        folgen.push(`Abnahme am ${de(w().abnahme_am)} in der Ausschreibung eingetragen`);
      }
      // wie bisher: die Mängel als To-do mit der Frist, drei Monate vor dem Ende der Gewährleistung eine Erinnerung (To-do) – ein Schritt
      const firma = w().firma ? verweisname('kontakt', String(w().firma)) : '', todos: Vorlage[] = [];
      const todo = (titel: string, faellig: string, notiz: string) => todos.push({ objekt: 'aufgabe', art: 'anlegen', objektId: neueKennung(),
        werte: { titel, faellig, notiz, projekt: w().projekt ?? null, personen: ich().id, von: ich().id } });
      if (maengel().length && w().frist && darf('aufgabe', 'schreiben')) {
        todo(`Mängel aus der Abnahme beseitigen: ${firma} (${maengel().length})`.replace(':  (', ' ('), String(w().frist),
          `${maengel().map((x, i) => `${i + 1}. ${String(x.werte.text ?? '')}`).join('\n')}\n\nAus der Abnahme vom ${de(w().abnahme_am)}`);
        folgen.push(`${maengel().length} ${maengel().length === 1 ? 'Mangel' : 'Mängel'} als To-do mit Frist ${de(w().frist)}`);
      }
      const gw = gewaehrleistung(w());
      if (gw?.ende && darf('aufgabe', 'schreiben')) {
        const vor = new Date(`${gw.ende}T12:00:00`); vor.setDate(vor.getDate() - 90);
        const tag = vor.toLocaleDateString('sv');
        if (tag > heute()) {
          todo(`Gewährleistung ${firma} endet am ${de(gw.ende)} – Mängel vorher rügen`.replace('Gewährleistung  endet', 'Gewährleistung endet'), tag,
            `Abnahme vom ${de(w().abnahme_am)}, Gewährleistung ${Number(w().gw_jahre ?? 4)} Jahre`);
          folgen.push(`Erinnerung drei Monate vor Ende der Gewährleistung (${de(gw.ende)})`);
        }
      }
      if (todos.length) ausfuehrenMehrere(todos, 'Folgen der Abnahme');
      // das PDF in den Projektordner („Abnahmen + Mängel“) – der Testserver legt nichts ab
      if (zustand()?.umgebung === 'test') folgen.push('PDF nicht abgelegt (Testserver darf den Projektordner nur lesen)');
      else { const r = await ruf<{ pfad: string }>('/api/druck/ablegen', { ausdruck: 'post.abnahme', objekt: p.id }); setzen({ pdf: r.pfad.split('/').pop() ?? r.pfad }, 'PDF abgelegt'); folgen.push(`Im Projektordner abgelegt: ${r.pfad}`); }
      hinweis(['Abnahme abgeschlossen.', ...folgen].join(' · '));
    } catch (err) { fehlerMelden(err); }
    finally { setLaeuft(false); }
  };
  const unterschriften = () => (<>
    <Show when={fehlt().length}><div class="warn-kasten">Es fehlt noch: {fehlt().join(' · ')}</div></Show>
    <Show when={zu() && !w().abgeschlossen}><div class="warn-kasten">Der Inhalt ist fest – es fehlen nur noch Unterschriften bzw. das Abschließen. Ergänzungen danach als Nachtrag.</div></Show>
    <p class="still-text">Nacheinander unterschreiben lassen – mit dem Finger, am besten das Handy quer halten. Wer nicht da ist: „nicht anwesend“.</p>
    <div class="abnahme-unterschriften">
      <For each={PARTEIEN}>{(x) => {
        const bild = () => String(w()[`unterschrift_${x.k}`] ?? ''), weg = () => w()[`fehlt_${x.k}`] === true;
        return (
          <div class="abnahme-unterschrift" classList={{ da: !!bild() || weg() }}>
            <small>{x.titel}</small>
            <b>{String(w()[`name_${x.k}`] || w()[`teilnehmer_${x.k}`] || '–')}</b>
            <Show when={bild()} fallback={<Show when={weg()} fallback={
              <Show when={schreiben() && !fehlt().length}><button type="button" class="knopf" onClick={() => setWer(x.k)}>✍ hier unterschreiben</button></Show>}>
              <em>nicht anwesend</em></Show>}>
              <img src={`/api/bild/${bild()}`} alt={`Unterschrift ${x.titel}`} />
            </Show>
            <Show when={schreiben() && !bild() && !w().abgeschlossen}>
              <label class="klein-text"><input type="checkbox" checked={weg()} onChange={(e) => setzen({ [`fehlt_${x.k}`]: e.currentTarget.checked }, `${x.titel} nicht anwesend`)} /> nicht anwesend</label>
            </Show>
          </div>);
      }}</For>
    </div>
    <div class="knopf-reihe">
      <button type="button" class="knopf" onClick={() => druckOeffnen('post.abnahme', p.id)}>Vorschau als PDF</button>
      <Show when={schreiben()}>
        <button type="button" class="knopf haupt" disabled={laeuft() || !!fehlt().length || !alleDa(w())} onClick={() => void abschliessen()}>
          {w().abgeschlossen ? 'Erneut abschließen & ablegen' : 'Abschließen & ablegen'}</button>
      </Show>
    </div>
    <p class="still-text klein-text">Fest wird die Abnahme, sobald Auftraggeber:in oder Auftragnehmer:in unterschrieben hat – solange nur die Architekt:in
      unterschreibt, bleibt sie auch nach dem Abschließen änderbar.</p>
    <Show when={wer()}>{(k) => <UnterschriftFenster anderer={k() === 'arch' ? undefined : String(w()[`teilnehmer_${k()}`] || PARTEIEN.find((x) => x.k === k())!.titel)}
      knopf="Unterschrift übernehmen" hinweis="Die Unterschrift steht in der Niederschrift. Unterschreibt Auftraggeber:in oder Auftragnehmer:in, ist der Inhalt danach fest."
      onFertig={(g) => { unterschreiben(k(), g.bild, g.text); setWer(null); }} onZu={() => setWer(null)} />}</Show>
  </>);

  let oeffnen!: () => void;
  queueMicrotask(() => oeffnen());
  return (
    <Schrittweise knopf="Abnahme vor Ort" titel={titel()} steuer={(o) => (oeffnen = o)} onZu={() => setOffen(null)} schritte={[
      { titel: 'Angaben', inhalt: angaben },
      { titel: 'Mängel', inhalt: maengelSchritt },
      { titel: 'Erklärung', inhalt: erklaerung },
      { titel: 'Unterschreiben', inhalt: unterschriften },
    ]} />
  );
}

/** Mängel der Abnahme (je Mangel eine Zeile, Fotos daran; offene Mängel der Firma aus dem Bautagebuch) – im Ablauf vor Ort und in der Karte
 *  derselbe Baustein (Wunsch 15.12.2026: in der Karte fehlten die Mängel). */
export function AbnahmeMaengel(p: { id: string }): JSX.Element {
  const w = () => sicht.abnahme?.[p.id]?.werte ?? {};
  const maengel = () => lebende('abnahme_mangel').filter((x) => x.werte.abnahme === p.id);
  const zu = () => fest('abnahme', w());
  const fotos = (mangel: string) => lebende('foto').filter((f) => f.werte.teil === mangel);
  const fotosDazu = (mangel: string, dateien: File[]) => void fotosHochladen('/api/foto', { projekt: w().projekt ?? null, bezug_objekt: 'abnahme', bezug: p.id, teil: mangel }, dateien);
  const ausBautagebuch = () => { const da = new Set(maengel().map((x) => String(x.werte.eintrag ?? '')));
    return w().firma ? lebende('bericht_eintrag').filter((e) => e.werte.projekt === w().projekt && e.werte.firma === w().firma && e.werte.art === 'mangel' && e.werte.erledigt !== true && !da.has(e.id)) : []; };
  const uebernehmen = () => { const n = maengel().length;
    ausfuehrenMehrere(ausBautagebuch().map((e, i) => ({ objekt: 'abnahme_mangel', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: w().projekt ?? null, abnahme: p.id, text: e.werte.text ?? '', reihe: n + i + 1, eintrag: e.id } })),
      'Offene Mängel aus dem Bautagebuch übernehmen'); };
  return (<>
    <Unterliste titel="Mängel" ohneTitel objekt="abnahme_mangel" fest={{ projekt: w().projekt ?? null, abnahme: p.id }} haupt="text" platzhalter="Mangel – Art und Ort"
      zusatz={(x) => (<span class="abnahme-fotos">
        <For each={fotos(x.id)}>{(f) => <img src={`/api/foto/vorschau/${f.id}`} alt={String(f.werte.name ?? '')} />}</For>
        <Show when={!zu() && darf('foto', 'schreiben')}><button type="button" class="knopf klein still" title="Foto aufnehmen oder wählen" aria-label="Foto zum Mangel"
          onClick={() => dateiWaehlen('image/*', (d) => fotosDazu(x.id, [d]))}>📷</button></Show>
      </span>)}
      neuFotos={darf('foto', 'schreiben') ? (mangel, d) => fotosDazu(mangel, d) : undefined} />
    <Show when={!maengel().length}><p class="still-text">Noch keine Mängel. Ohne Mängel unter „Erklärung“ „keine Mängel festgestellt“ wählen.</p></Show>
    <Show when={!zu() && ausBautagebuch().length}>
      <button type="button" class="knopf klein" onClick={uebernehmen}>Offene Mängel der Firma aus dem Bautagebuch übernehmen ({ausBautagebuch().length})</button>
    </Show>
  </>);
}

/** Unter der Erklärung: der Satz zur Mängelliste (steht von selbst dabei, sobald es Mängel gibt) und die Gewährleistungsfrist. */
export function ErklaerungHinweis(p: { id: string }): JSX.Element {
  const w = () => sicht.abnahme?.[p.id]?.werte ?? {};
  const n = () => lebende('abnahme_mangel').filter((x) => x.werte.abnahme === p.id).length;
  return <p class="still-text klein-text">{n() ? `„Die festgestellten Mängel sind in der anliegenden Mängelliste enthalten.“ steht automatisch dabei (${n()}).` : ''}{' '}
    {(() => { const g = gewaehrleistung(w()); return g ? `Gewährleistungsfrist – Beginn ${de(g.beginn)}, Ende ${de(g.ende)}.` : 'Die Gewährleistung beginnt erst mit der Abnahme („Die Leistungen werden abgenommen“).'; })()}</p>;
}
