// Gebäudemodell, Ansicht „Nach Raum“: „Hinzufügen“ – eine Eingabe für alles (Entscheidung von Matthias zum Entwurf „Bad“, 23.12.2026, E).
// Gesucht wird im Baukasten und in der Positionsdatenbank; die Gruppe ergibt sich aus dem Treffer: eine Vorlage der Kostengruppen 353, 345,
// 354 ist Boden, Wand oder Decke des Raums („hat den Aufbau“ mit Rolle), alles andere ein Stückteil, das zum Raum gehört (Kostengruppe 410–450:
// Technik mit ihrer Bauteilart Sanitär, Heizung, Lüftung, Elektro). Dazu Menge, Zustand und der Beleg („Woher weißt du das?“). Und „Wie ein anderer Raum …“: die Ausstattung eines schon erfassten
// Raums übernehmen. Was hier entsteht, sind Aussagen und Beziehungen mit Beleg; die Felder errechnet das Programm.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { mengeText } from '../kern/werttext';
import { geltung, type Zustand } from '../module/gebaeudewissen/aussagen';
import { GRUPPE, gruppeVon, type Gruppe, type Treffer } from '../module/gebaeudewissen/raumansicht';
import { einheitBauteil, standardWahl, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { technikArt } from '../module/gebaeudemodell/beipackzettel';
import { RAUMFLAECHEN, RAUMTEILE } from '../module/gebaeudemodell/raumbuch';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Dialog } from './baukasten/dialog';
import { SchichtWahl, aufbauAusVorlage } from './baukastenwahl';
import { alleAussagen, belegWahl, gewaehlterZustand, imZustand, setBelegVorgabe } from './gebaeudeeingabe';
import { ausfuehrenMehrere, lebendeMit } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const istFlaeche = (g: Gruppe): g is 'boden' | 'wand' | 'decke' => g === 'boden' || g === 'wand' || g === 'decke';
/** Der Zustand, für den neu Eingetragenes gilt: geplant, solange nicht der Bestand gewählt ist. */
const zustandNeu = (): Zustand => (gewaehlterZustand() === 'ursprung' || gewaehlterZustand() === 'bestand' ? 'bestand' : 'ziel');
const kostengruppe = (nummer: string): string | null => (nummer ? lebendeMit('kostengruppe', 'nummer', nummer)[0]?.id ?? null : null);

/** Im Katalog suchen: zuerst nach den ganzen Wörtern, das Passendste zuerst (wie „ähnliche Positionen“); findet das nichts (halb getipptes
 *  Wort, Nummer), nach dem Text, wie er dasteht. */
async function suchen(name: 'bauteilvorlage' | 'position', text: string): Promise<{ werte: Werte }[]> {
  const holen = async (q: Record<string, string>) => {
    const r = await fetch(`/api/nachschlagen/${name}?${new URLSearchParams({ ...q, anzahl: '40' })}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error(String(r.status));
    return ((await r.json()) as { zeilen: { werte: Werte }[] }).zeilen;
  };
  const nachWort = await holen({ aehnlich: text });
  return nachWort.length ? nachWort : holen({ suche: text });
}

/** Die Beziehung „Raum hat den Aufbau“ für eine Rolle und einen Zustand – mit demselben Beleg dieselbe Zeile (Entscheidung 23.12.2026). */
function flaecheSagen(raum: Zeile, teil: string, aufbau: string, zustand: Zustand, beleg: string): Vorlage {
  const da = lebendeMit('beziehung', 'von', raum.id).find((z) => z.werte.art === 'hat_aufbau' && z.werte.rolle === teil && z.werte.zustand === zustand && z.werte.beleg === beleg);
  return da ? { objekt: 'beziehung', art: 'aendern', objektId: da.id, werte: { nach: aufbau } }
    : { objekt: 'beziehung', art: 'anlegen', objektId: neueKennung(), werte: { projekt: raum.werte.projekt ?? null, version: raum.werte.version ?? null, von: raum.id, von_art: 'raum', art: 'hat_aufbau', rolle: teil, nach: aufbau, nach_art: 'aufbau', zustand, beleg } };
}
/** Ein Stückteil im Raum: das Bauteil mit Menge, Zustand und Aufbau – die Übersetzung der Eingabe macht daraus Aussagen und Beziehungen. */
const stueckBefehl = (raum: Zeile, w: Werte): Vorlage => ({ objekt: 'bauteil', art: 'anlegen', objektId: neueKennung(),
  werte: { projekt: raum.werte.projekt ?? null, version: raum.werte.version ?? null, raum: raum.id, geschoss: raum.werte.geschoss ?? null, ...w } });

/** „Hinzufügen“ zu einem Raum – oder zu einer Maßnahme (24.12.2026): Dann ist, was gewählt wird, eine Leistung (Arbeit ohne Bauteil), ein Raum ist wählbar.
 *  `ohnePosition`: der Weg für eine Leistung, zu der es keine Position gibt. */
export function RaumHinzu(p: ({ raum: Zeile } | { massnahme: Zeile; ohnePosition: () => void }) & { onZu: () => void; onBauteil?: (id: string) => void }) {
  const fuer = 'massnahme' in p ? p.massnahme : null, ort = 'raum' in p ? p.raum : p.massnahme, projekt = String(ort.werte.projekt ?? ''), zus = { projekt: ort.werte.projekt ?? null, version: ort.werte.version ?? null };
  const [suche, setSuche] = createSignal(''), [treffer, setTreffer] = createSignal<Treffer[] | null>(null), [wahl, setWahl] = createSignal<Treffer | null>(null);
  const [menge, setMenge] = createSignal('1'), [zustand, setZustand] = createSignal<Zustand>(zustandNeu());
  // eine Position kann auch eine Leistung ohne Bauteil sein (Schlitze, Stundenlohn, Schutz) – sie hängt dann an einer Maßnahme (Entscheidung 23.12.2026)
  const [alsLeistung, setAlsLeistung] = createSignal(!!fuer), [massnahme, setMassnahme] = createSignal<string | null>(fuer?.id ?? null), [raum, setRaum] = createSignal<string | null>(fuer ? null : ort.id);
  const raeume = createMemo(() => (fuer ? lebendeMit('raum', 'version', zus.version).map((r) => ({ wert: r.id, titel: [r.werte.nummer, r.werte.name].filter(Boolean).join(' ') })).sort((a, b) => a.titel.localeCompare(b.titel, 'de', { numeric: true })) : []));
  /** Boden, Wand oder Decke des Raums – bei einer Maßnahme gibt es das nicht: Dort ist alles Leistung. */
  const flaeche = (g: Gruppe): g is 'boden' | 'wand' | 'decke' => !fuer && istFlaeche(g);
  const massnahmen = createMemo(() => lebendeMit('massnahme', 'version', zus.version).sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de')));
  const [wandTeil, setWandTeil] = createSignal<'wand' | 'wand_rest'>('wand');   // eine Wandvorlage: die (geflieste) Wand oder die übrige Wand darüber
  // eine Vorlage hat je Schicht Optionen (Belag, Dämmung, Abdichtung …): vorgewählt ist die übliche
  const vorlage = createMemo(() => { const t = wahl(); return t?.quelle === 'vorlage' ? vorlageLesen(t.werte.aufbau) : null; });
  const [optionen, setOptionen] = createSignal<number[]>([]);
  const waehlen = (t: Treffer) => { setWahl(t); setZustand(zustandNeu()); setOptionen(t.quelle === 'vorlage' ? standardWahl(vorlageLesen(t.werte.aufbau)) : []); };
  const beleg = belegWahl(projekt);
  let nr = 0, warte: ReturnType<typeof setTimeout> | undefined;
  const holen = async (text: string) => {
    const n = ++nr;
    if (text.trim().length < 2) { setTreffer(null); return; }
    try {
      const [v, pos] = await Promise.all([suchen('bauteilvorlage', text), suchen('position', text)]);
      if (n !== nr) return;
      setTreffer([
        ...v.map(({ werte: w }): Treffer => ({ quelle: 'vorlage', werte: w, gruppe: gruppeVon('vorlage', String(w.kg ?? w.code ?? '')), code: String(w.code ?? ''), name: String(w.name ?? ''), einheit: String(w.einheit ?? '') })),
        ...pos.map(({ werte: w }): Treffer => ({ quelle: 'position', werte: w, gruppe: gruppeVon('position', String(w.kg ?? '')), code: String(w.code ?? ''), name: String(w.kurz ?? ''), einheit: String(w.einheit ?? '') })),
      ]);
    } catch { hinweis('Baukasten und Positionen ließen sich nicht durchsuchen – keine Verbindung zum Server?', { art: 'fehler' }); }
  };
  const tippen = (t: string) => { setSuche(t); clearTimeout(warte); warte = setTimeout(() => void holen(t), 200); };
  const gruppen = createMemo(() => (Object.keys(GRUPPE) as Gruppe[]).map((g) => ({ g, liste: (treffer() ?? []).filter((t) => t.gruppe === g) })).filter((x) => x.liste.length));

  const ok = () => {
    const t = wahl(); if (!t) return;
    const stueck = !flaeche(t.gruppe), zahl = Number(menge().replace(',', '.')), leistung = stueck && alsLeistung();
    if (leistung && !massnahme()) { hinweis('Bitte die Maßnahme wählen, zu der die Leistung gehört.', { art: 'fehler' }); return; }
    if (stueck && !(zahl > 0)) { hinweis('Bitte die Menge nennen.', { art: 'fehler' }); return; }
    const b = beleg.fertig(); if (!b) return;
    setBelegVorgabe(projekt, b);
    const befehle: Vorlage[] = [];
    // der Aufbau: einer je Vorlage und Wahl ihrer Optionen, den sich die Räume teilen (wie im Raumbuch) – bei einer Position ein Aufbau mit genau dieser Position
    const art = flaeche(t.gruppe) ? RAUMTEILE.find((x) => x.teil === t.gruppe)!.art : 'sonstiges';
    let aufbau: string;
    if (t.quelle === 'vorlage') { const a = aufbauAusVorlage(zus, t.werte, vorlage()!, optionen(), art); aufbau = a.id; befehle.push(...a.befehle); }
    else { aufbau = neueKennung(); befehle.push({ objekt: 'aufbau', art: 'anlegen', objektId: aufbau, werte: { ...zus, name: t.name || t.code, art, einheit: einheitBauteil(t.einheit), teile: JSON.stringify([[t.code, 1]]) } }); }
    let neu: string | undefined;
    if (flaeche(t.gruppe)) befehle.push(flaecheSagen(ort, t.gruppe === 'wand' ? wandTeil() : t.gruppe, aufbau, zustand(), b));
    else if (leistung) { const id = neueKennung(); befehle.push({ objekt: 'leistung', art: 'anlegen', objektId: id, werte: { ...zus, name: t.name || t.code, massnahme: massnahme(), ...(raum() ? { raum: raum() } : {}), menge: zahl, einheit: einheitBauteil(t.einheit), aufbau } }); if (fuer) neu = id; }
    else { const s = stueckBefehl(ort, { art: technikArt(String(t.werte.kg ?? '')) ?? 'sonstiges', name: t.name || t.code, menge: zahl, einheit: einheitBauteil(t.einheit), zustand: zustand() === 'bestand' ? 'bestand' : '', aufbau, kostengruppe: kostengruppe(String(t.werte.kg ?? '')) }); neu = s.objektId; befehle.push(s); }
    ausfuehrenMehrere(befehle, `${leistung ? 'Leistung' : GRUPPE[t.gruppe]} in „${String(ort.werte.name ?? '')}“: ${t.name || t.code}`);
    p.onZu();
    if (neu) p.onBauteil?.(neu);
  };

  return (
    <Dialog titel={`${fuer ? 'Leistung' : 'Hinzufügen'} · ${String(ort.werte.name ?? '')}`} breit onAbbrechen={p.onZu} geaendert={() => !!wahl()}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!wahl()} onClick={ok}>OK</button></>}>
      <Show when={wahl()} fallback={<>
        <input class="bk-suche" type="search" placeholder={fuer ? 'Was ist zu tun? (z. B. Schlitze, Stundenlohn, Schutz)' : 'Was kommt dazu? (z. B. Steckdose, Bodenfliese, Waschtisch)'} aria-label={fuer ? 'Was ist zu tun?' : 'Was kommt dazu?'} value={suche()} onInput={(e) => tippen(e.currentTarget.value)} />
        <p class="still-text rh-hinweis">{treffer() === null ? `Gesucht wird im Baukasten und in den Positionen${fuer ? '.' : '; die Gruppe ergibt sich aus dem Treffer.'}` : treffer()!.length ? '' : 'Nichts gefunden.'}
          <Show when={'ohnePosition' in p ? p.ohnePosition : null}>{(tun) => <><button type="button" class="knopf klein" onClick={() => { p.onZu(); tun()(); }}>ohne Position eintragen …</button></>}</Show></p>
        <For each={gruppen()}>{(x) => <>
          <h4 class="rh-gruppe">{GRUPPE[x.g]}</h4>
          <ul class="bk-liste rh-liste">
            <For each={x.liste}>{(t) => <li><button type="button" class="bk-vorlage" onClick={() => waehlen(t)}>
              <span class="bk-nr">{t.code}</span><span>{t.name}</span><span class="still-text">{t.einheit}{t.quelle === 'vorlage' ? ' · Baukasten' : ''}</span></button></li>}</For>
          </ul></>}</For>
      </>}>{(t) => <>
        <p><b>{t().code} {t().name}</b> <span class="marke-klein">{fuer ? 'Leistung' : GRUPPE[t().gruppe]}</span> <button type="button" class="knopf klein" onClick={() => setWahl(null)}>etwas anderes …</button></p>
        <div class="rh-felder">
          <Show when={!flaeche(t().gruppe)} fallback={<p class="still-text">Die Menge folgt aus dem Raum ({t().gruppe === 'wand' ? 'Umfang × lichte Höhe' : 'Fläche'}).</p>}>
            <label class="rh-feld"><span>Menge in {t().einheit || 'Stück'}</span><input type="text" inputmode="decimal" aria-label="Menge" value={menge()} onInput={(e) => setMenge(e.currentTarget.value)} /></label>
          </Show>
          <Show when={!fuer && t().gruppe === 'wand'}><div class="rh-feld" role="radiogroup" aria-label="Welche Wandfläche"><span>Welche Wandfläche</span>
            <span><For each={[['wand', 'Wand (gefliest oder ganz)'], ['wand_rest', 'Wand, übrige (über den Fliesen)']] as ['wand' | 'wand_rest', string][]}>{([w, titel]) =>
              <button type="button" role="radio" class="chip" aria-checked={wandTeil() === w} classList={{ aktiv: wandTeil() === w }} onClick={() => setWandTeil(w)}>{titel}</button>}</For></span></div></Show>
          <Show when={fuer && raeume().length}><label class="rh-feld"><span>Raum (wenn es einer ist)</span><Auswahlliste titel="Raum" wert={raum() ?? ''} onWert={(w) => setRaum(w || null)} optionen={[{ wert: '', titel: 'keiner – ganze Maßnahme' }, ...raeume()]} /></label></Show>
          <Show when={!fuer && !flaeche(t().gruppe)}><div class="rh-feld" role="radiogroup" aria-label="Eintragen als"><span>Eintragen als</span>
            <span><For each={[[false, GRUPPE[t().gruppe]], [true, 'Leistung (ohne Bauteil)']] as [boolean, string][]}>{([l, titel]) =>
              <button type="button" role="radio" class="chip" aria-checked={alsLeistung() === l} classList={{ aktiv: alsLeistung() === l }} onClick={() => setAlsLeistung(l)}>{titel}</button>}</For></span></div></Show>
          <Show when={!fuer && !flaeche(t().gruppe) && alsLeistung()}><label class="rh-feld"><span>Maßnahme</span>
            <Show when={massnahmen().length} fallback={<span class="still-text">Noch keine Maßnahme – erst in der Ansicht „Maßnahmen“ eine anlegen.</span>}>
              <Auswahlliste titel="Maßnahme" wert={massnahme()} platzhalter="Maßnahme wählen …" onWert={setMassnahme} optionen={massnahmen().map((m) => ({ wert: m.id, titel: String(m.werte.name ?? '') }))} /></Show></label></Show>
          <Show when={!alsLeistung() || flaeche(t().gruppe)}><div class="rh-feld" role="radiogroup" aria-label="Im Zustand"><span>Im Zustand</span>
            <span><For each={[['ziel', 'Geplant · neu'], ['bestand', 'Bestand heute']] as [Zustand, string][]}>{([z, titel]) =>
              <button type="button" role="radio" class="chip" aria-checked={zustand() === z} classList={{ aktiv: zustand() === z }} onClick={() => setZustand(z)}>{titel}</button>}</For></span></div></Show>
        </div>
        <Show when={vorlage()?.schichten.length ? vorlage() : null}>{(d) => <><h4 class="rh-gruppe">Aufbau</h4><SchichtWahl daten={d()} wahl={optionen()} einheit={t().einheit} onWahl={setOptionen} /></>}</Show>
        <h4 class="rh-gruppe">Woher weißt du das?</h4>
        <beleg.Ansicht />
      </>}</Show>
    </Dialog>
  );
}

/** Was ein Raum im Zustand z hat: Boden, Wand, Decke (geltend) und die Bauteile, die zu ihm gehören. */
function ausstattung(raum: Zeile, z: Zustand): { flaechen: { teil: string; aufbau: string }[]; teile: Zeile[] } {
  const aus = alleAussagen('raum', raum.id);
  return { flaechen: RAUMFLAECHEN.flatMap((t) => { const g = geltung(aus, raum.id, t.teil, z).gilt; return g ? [{ teil: t.teil, aufbau: String(g.wert) }] : []; }),
    teile: lebendeMit('bauteil', 'raum', raum.id).filter((b) => imZustand(b.werte.zustand, z) !== null && imZustand(b.werte.zustand, z) !== 'entfällt') };
}

/** „Wie ein anderer Raum …“: Boden, Wand, Decke und die Stückteile eines schon erfassten Raums für diesen Raum übernehmen – als Aussagen
 *  mit dem hier gewählten Beleg, für den gewählten Zustand. Was der Raum dort schon hat, bleibt (kein zweiter Boden). */
export function WieAndererRaum(p: { raum: Zeile; onZu: () => void }) {
  const projekt = String(p.raum.werte.projekt ?? ''), z = zustandNeu();
  const quellen = createMemo(() => lebendeMit('raum', 'version', p.raum.werte.version).filter((r) => r.id !== p.raum.id)
    .map((r) => ({ r, a: ausstattung(r, z) })).filter((x) => x.a.flaechen.length || x.a.teile.length)
    .sort((a, b) => String(a.r.werte.name ?? '').localeCompare(String(b.r.werte.name ?? ''), 'de', { numeric: true })));
  const [von, setVon] = createSignal<string | null>(null);
  const beleg = belegWahl(projekt);
  const gewaehlt = () => quellen().find((x) => x.r.id === von());
  const ok = () => {
    const q = gewaehlt(); if (!q) return;
    const b = beleg.fertig(); if (!b) return;
    setBelegVorgabe(projekt, b);
    const hier = ausstattung(p.raum, z), schon = new Set(hier.flaechen.map((f) => f.teil));
    const befehle: Vorlage[] = [
      ...q.a.flaechen.filter((f) => !schon.has(f.teil)).map((f) => flaecheSagen(p.raum, f.teil, f.aufbau, z, b)),
      ...q.a.teile.map((t) => stueckBefehl(p.raum, { name: t.werte.name ?? '', art: t.werte.art ?? 'sonstiges', menge: t.werte.menge ?? null, einheit: t.werte.einheit ?? '', zustand: z === 'bestand' ? 'bestand' : '',
        aufbau: t.werte.aufbau ?? null, kostengruppe: t.werte.kostengruppe ?? null, abmessung: t.werte.abmessung ?? '' })),
    ];
    if (!befehle.length) { hinweis('Dieser Raum hat schon alles, was der andere hat.'); p.onZu(); return; }
    ausfuehrenMehrere(befehle, `„${String(p.raum.werte.name ?? '')}“ wie „${String(q.r.werte.name ?? '')}“`);
    p.onZu();
  };
  const ort = (r: Zeile) => [lebendeMit('geschoss', 'version', r.werte.version).find((g) => g.id === r.werte.geschoss)?.werte.name, r.werte.flaeche != null && r.werte.flaeche !== '' ? `${mengeText(r.werte.flaeche)} m²` : ''].filter(Boolean).join(' · ');
  return (
    <Dialog titel={`„${String(p.raum.werte.name ?? '')}“ wie ein anderer Raum`} onAbbrechen={p.onZu} geaendert={() => !!von()}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!gewaehlt()} onClick={ok}>OK</button></>}>
      <Show when={quellen().length} fallback={<p class="still-text">Noch kein anderer Raum dieser Version hat Boden, Wand, Decke oder Stückteile.</p>}>
        <label class="rh-feld"><span>Ausstattung übernehmen von</span>
          <Auswahlliste titel="Ausstattung übernehmen von" wert={von()} platzhalter="Raum wählen …" onWert={setVon}
            optionen={quellen().map((x) => ({ wert: x.r.id, titel: `${[x.r.werte.nummer, x.r.werte.name].filter(Boolean).join(' ')} – ${ort(x.r)}` }))} /></label>
        <Show when={gewaehlt()} keyed>{(q) => <p class="still-text">Übernommen wird: {[...q.a.flaechen.map((f) => RAUMFLAECHEN.find((t) => t.teil === f.teil)!.titel), q.a.teile.length ? `${q.a.teile.length} ${q.a.teile.length === 1 ? 'Stückteil' : 'Stückteile'}` : ''].filter(Boolean).join(', ')}
          – als Aussage für „{z === 'bestand' ? 'Bestand heute' : 'Geplant'}“. Was dieser Raum schon hat, bleibt.</p>}</Show>
        <h4 class="rh-gruppe">Woher weißt du das?</h4>
        <beleg.Ansicht />
      </Show>
    </Dialog>
  );
}
