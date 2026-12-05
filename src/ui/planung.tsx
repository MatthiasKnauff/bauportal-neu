// Planungsassistent (Reiter „Planung“ rechts neben „Details“), zusammengestrichen am 05.12.2026 (Wunsch: der Nachbau der acht Schritte
// war zu kompliziert und brachte wenig): eine Seite mit drei Teilen – Gebäude (die wenigen Angaben, die den Ablauf bestimmen; alles
// Weitere steht im Gebäudemodell) · Ablauf (Baubeginn, Bauzeit-Faktor, Planung und Ingenieurleistungen ein/aus, Rohbau je Geschoss –
// ab Werk aus, damit der Plan nicht zu kleinteilig wird) · „Leistungen anpassen“ zugeklappt (Auswahl, Dauern, Reihenfolge, Vorlagen).
// Die Angaben zum Gebäude stehen am Gebäude im Gebäudemodell (alle Apps lesen dort; jede Eingabe ein Befehl mit Rückgängig);
// was nur den Plan betrifft (Takt, Auswahl der Leistungen, eigene Dauern, Bauzeit-Faktor), steht am Kalender der Version.
// Gerechnet wird mit denselben Bausteinen wie beim Übernehmen (module/bauzeitenplan/assistent.ts).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { angabenAusGebaeude, assistent, katalogAus, type Angaben, type KLeistung } from '../module/bauzeitenplan/assistent';
import { teileAus } from '../module/bauzeitenplan/teile';
import { gilt, type Feld } from '../kern/modell';
import type { Zeile } from '../kern/befehl';
import { ausfuehren, ausfuehrenMehrere, lebende } from './unterbau/abgleich';
import { darf, istAdmin, modell, neueKennung, ruf } from './unterbau/api';
import { FeldEingabe } from './baukasten/feld';
import { Dialog } from './baukasten/dialog';
import { feldAendern } from './baukasten/detailkarte';
import { GebaeudeTeile } from './gebaeudeschritte';
import { vorschauZeigen, type Vorschau } from './uebernahme';
import { appOeffnen } from './sprung';

/** Welcher Reiter rechts im Balkenplan gilt (null: Details, sonst sein Titel) – „Assistent“ in der Menüleiste springt auf „Planung“. */
export const [planungsReiter, setPlanungsReiter] = createSignal<string | null>(null);

/** planung: false = ohne die Leistungen der Planung und Ingenieur:innen (Abschnitt „planung“); notizen: aus dem früheren Assistenten (bleiben gespeichert) */
type Planteil = Pick<Angaben, 'takt' | 'auswahl' | 'dauern' | 'faktor' | 'eigene' | 'reihenfolge' | 'geschossweise' | 'planung' | 'zusammenfassen'> & { notizen?: Record<string, string[]> };
/** Was den Ablauf bestimmt – der Rest der Angaben zum Gebäude steht im Gebäudemodell */
const GEBAEUDE = ['nutzung', 'massnahme', 'geschosszahl', 'wohnflaeche', 'einheiten', 'keller', 'tragwerk', 'dach_oben'];

/** version: die Version des Bauzeitenplans (ohne: nur die Angaben zum Gebäude, z. B. im Gebäudemodell ohne Bauzeitenplan);
 *  gebaeudeVersion: im Gebäudemodell die Version, die man gerade sieht (sonst die gültige). */
export function Planung(p: { projekt: string; version?: string; gebaeudeVersion?: string }) {
  const katalog = createMemo(() => katalogAus(lebende('leistungsvorlage'), lebende('planregel')));
  const zp = () => lebende('zeitplan').find((z) => z.werte.version === p.version);
  // das Gebäude aus der gültigen Version des Gebäudemodells
  const gmVersion = () => lebende('version').find((x) => (p.gebaeudeVersion ? x.id === p.gebaeudeVersion : x.werte.projekt === p.projekt && x.werte.bereich === 'gebaeudemodell' && x.werte.gueltig));
  const geb = (): Zeile | undefined => { const v = gmVersion(); return v ? lebende('gebaeude').find((x) => x.werte.version === v.id) : undefined; };
  const bauteile = () => { const v = gmVersion(); return v ? lebende('bauteil').filter((x) => x.werte.version === v.id) : []; };
  const geschosse = () => { const v = gmVersion(); return v ? lebende('geschoss').filter((x) => x.werte.version === v.id && Number(x.werte.ebene) >= 0).length : 0; };
  const gm = modell('gebaeude');
  const darfGeb = () => darf('gebaeude', 'schreiben');

  // was nur den Plan betrifft: am Kalender der Version
  const plan = createMemo((): Planteil => { try { return { takt: 'versetzt', ...(JSON.parse(String(zp()?.werte.assistent || '{}')) as Partial<Planteil>) } as Planteil; } catch { return { takt: 'versetzt' }; } });
  const planSetzen = (n: Partial<Planteil>, titel: string) => {
    const z = zp(); if (!z) return;
    let alt: Record<string, unknown> = {}; try { alt = JSON.parse(String(z.werte.assistent || '{}')); } catch { /* neu */ }
    const neu: Record<string, unknown> = { ...alt, ...n };
    for (const [k, w] of Object.entries(n)) if (w === undefined) delete neu[k];
    ausfuehren({ objekt: 'zeitplan', art: 'aendern', objektId: z.id, werte: { assistent: JSON.stringify(neu) } }, titel);
  };
  const a = createMemo((): Angaben | null => {
    const g = geb(); if (!g) return null;
    const v = gmVersion(), teile = v ? teileAus(g.werte, lebende('gebaeudeteil').filter((t) => t.werte.version === v.id && t.werte.gebaeude === g.id), bauteile(), geschosse()) : [];
    return { ...angabenAusGebaeude(g.werte, bauteile(), geschosse()), ...plan(), ...(teile.length ? { teile } : {}) } as Angaben;
  });
  const as = createMemo(() => (a() && katalog().leistungen.size ? assistent(katalog(), a()!) : null));
  const gewaehlt = createMemo(() => as()?.auswahl() ?? new Set<string>());
  // was in den Plan geht: ohne Planung und Ingenieurleistungen, wenn ausgeschaltet
  const fuerPlan = createMemo(() => [...gewaehlt()].filter((id) => plan().planung !== false || katalog().leistungen.get(id)?.ph !== 'planung'));

  // Gibt es noch kein Gebäude, legt die erste Wahl es an (mit Version des Gebäudemodells, falls keine da ist)
  const gebaeudeAnlegen = (werte: Record<string, unknown>) => {
    const vs = []; let v = gmVersion()?.id;
    if (!v) { v = neueKennung(); vs.push({ objekt: 'version', art: 'anlegen' as const, objektId: v, werte: { projekt: p.projekt, bereich: 'gebaeudemodell', name: 'Startversion', gueltig: true, notiz: '' } }); }
    vs.push({ objekt: 'gebaeude', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: p.projekt, version: v, name: 'Gebäude', ...werte } });
    ausfuehrenMehrere(vs, 'Gebäude anlegen');
  };
  const feldVon = (name: string) => gm.felder.find((f) => f.name === name)!;
  // ein Feld des Gebäudes, wie in seiner Karte (Herkunft, Bedingungen) – auf Wunsch als Kacheln (die Gebäudeart, solange sie fehlt)
  const feld = (name: string, kacheln = false): JSX.Element => {
    const f0 = feldVon(name), f: Feld = kacheln && f0.art === 'auswahl' ? { ...f0, kacheln: true } : f0;
    return <Show when={geb()} fallback={<FeldEingabe feld={f} wert={null} objekt="gebaeude" gesperrt={!darfGeb()} onWert={(w) => gebaeudeAnlegen({ [name]: w })} />}>{(g) => (
      <Show when={gilt(f, g().werte, gm)}>
        <FeldEingabe feld={f} wert={g().werte[name] ?? null} objekt="gebaeude" zusammenhang={g().werte} herkunft={g().herkunft?.[name]}
          gesperrt={!darfGeb()} onWert={(w, h) => feldAendern(gm, g(), f, w, h)} />
      </Show>)}
    </Show>;
  };
  const erstWaehlen = () => <p class="pa-h">Bitte zuerst oben wählen, was gebaut wird.</p>;
  const beschreibung = () => {
    const w = geb()?.werte; if (!w) return '';
    const t = (n: string) => { const f = feldVon(n), x = w[n]; return f.optionen?.find((o) => o.wert === x)?.titel ?? ''; };
    const g = Number(w.geschosszahl) || 0;
    return [t('nutzung'), (w.massnahme ? String(w.massnahme).split(',').map((m) => feldVon('massnahme').optionen?.find((o) => o.wert === m)?.titel).filter(Boolean).join(', ') : ''),
      g ? `${g} ${g === 1 ? 'Geschoss' : 'Geschosse'}` : '', t('dach_oben'), t('dachform'), w.wohnflaeche ? `${w.wohnflaeche} m²` : ''].filter(Boolean).join(' · ');
  };

  // Eigene Vorlagen des Büros (wie bisher „Vorlage speichern … / Vorlage laden ▾“): Bauweise des Gebäudes und was den Plan betrifft;
  // Größe und Baubeginn bleiben beim Laden die dieses Projekts
  const BAUWEISE = () => gm.felder.filter((f) => ['Bauweise', 'Technik und Ausbau', 'Bestand'].includes(f.gruppe ?? '') || f.name === 'dach_oben').map((f) => f.name);
  const [vorlageFenster, setVorlageFenster] = createSignal<'speichern' | 'laden' | null>(null);
  const [vorlageName, setVorlageName] = createSignal('');
  const vorlageSpeichern = () => {
    const g = geb(), name = vorlageName().trim(); if (!g || !name) return;
    const { notizen: _n, ...teil } = plan();
    ausfuehren({ objekt: 'planvorlage', art: 'anlegen', objektId: neueKennung(), werte: { name, daten: JSON.stringify({ gebaeude: Object.fromEntries(BAUWEISE().map((n) => [n, g.werte[n] ?? null])), plan: { ...teil, auswahl: [...gewaehlt()] } }) } }, `Vorlage „${name}“ speichern`);
    setVorlageFenster(null);
  };
  const vorlageLaden = (v: Zeile) => {
    const g = geb(), z = zp(); if (!g) return;
    let d: { gebaeude?: Record<string, unknown>; plan?: Partial<Planteil> } = {}; try { d = JSON.parse(String(v.werte.daten || '{}')); } catch { /* leer */ }
    const vs = [{ objekt: 'gebaeude', art: 'aendern' as const, objektId: g.id, werte: Object.fromEntries(Object.entries(d.gebaeude ?? {}).filter(([n]) => BAUWEISE().includes(n))) }];
    if (z) { let alt: Record<string, unknown> = {}; try { alt = JSON.parse(String(z.werte.assistent || '{}')); } catch { /* neu */ }
      vs.push({ objekt: 'zeitplan', art: 'aendern' as const, objektId: z.id, werte: { assistent: JSON.stringify({ ...alt, ...(d.plan ?? {}) }) } }); }
    ausfuehrenMehrere(vs as Parameters<typeof ausfuehrenMehrere>[0], `Vorlage „${String(v.werte.name ?? '')}“ laden`);
    setVorlageFenster(null);
  };
  const vorlagen = () => lebende('planvorlage').sort((x, y) => String(x.werte.name).localeCompare(String(y.werte.name), 'de'));

  // ------------------------------------------------------------------ Leistungen
  const [suche, setSuche] = createSignal('');
  const [auf, setAuf] = createSignal<Set<string>>(new Set());
  const umschaltenAuf = (k: string, an: boolean) => setAuf((s) => { const n = new Set(s); if (an) n.add(k); else n.delete(k); return n; });
  const umschalten = (id: string, an: boolean) => {
    const s = new Set(gewaehlt());
    if (an) for (let x: string | undefined = id; x && !s.has(x); x = katalog().leistungen.get(x)?.req || undefined) s.add(x);
    else { const weg = (x: string) => { s.delete(x); for (const l of katalog().leistungen.values()) if (l.req === x && s.has(l.id)) weg(l.id); }; weg(id); }
    planSetzen({ auswahl: [...s] }, an ? 'Leistung wählen' : 'Leistung abwählen');
  };
  // je Abschnitt die gewählten und empfohlenen; der Rest unter „Weitere Leistungen“ (wie bisher)
  const abschnitte = createMemo(() => {
    const x = as(); if (!x) return { je: [] as { k: string; n: string; leistungen: KLeistung[] }[], mehr: [] as KLeistung[] };
    const empf = new Set(x.empfehlung()), sicht_ = new Set([...empf, ...gewaehlt()]);
    const alle = [...new Set([...x.angebot(), ...gewaehlt()])].map((id) => x.leistung(id)!).filter(Boolean).sort((l1, l2) => x.reihe(l1.id) - x.reihe(l2.id));
    return { je: katalog().abschnitte.map((ab) => ({ ...ab, leistungen: alle.filter((l) => l.ph === ab.k && sicht_.has(l.id)) })).filter((ab) => ab.leistungen.length),
      mehr: alle.filter((l) => !sicht_.has(l.id)) };
  });
  const passt = (l: KLeistung) => { const w = suche().toLowerCase().split(/\s+/).filter(Boolean); const t = `${l.n} ${l.gw ?? ''}`.toLowerCase(); return w.every((x) => t.includes(x)); };
  // Reihenfolge ziehen (wie bisher): am ⠿ greifen, auf eine andere Zeile fallen lassen – sie steht dann davor
  const [zug, setZug] = createSignal<string | null>(null), [ziel, setZiel] = createSignal<string | null>(null);
  const fallen = (vor: string) => {
    const von = zug(); setZug(null); setZiel(null); if (!von || von === vor) return;
    const l = [...abschnitte().je.flatMap((ab) => ab.leistungen), ...abschnitte().mehr].map((x) => x.id).filter((id) => id !== von);
    const i = l.indexOf(vor); l.splice(i < 0 ? l.length : i, 0, von);
    planSetzen({ reihenfolge: l }, 'Reihenfolge ändern');
  };
  const zeile = (l: KLeistung) => (
    <label class="pa-l" classList={{ aus: !gewaehlt().has(l.id), ziel: ziel() === l.id }}
      onDragOver={(e) => { if (zug()) { e.preventDefault(); setZiel(l.id); } }} onDrop={(e) => { e.preventDefault(); fallen(l.id); }}>
      <span class="pa-grip" draggable="true" title="Ziehen: Reihenfolge ändern" onClick={(e) => e.preventDefault()}
        onDragStart={(e) => { setZug(l.id); e.dataTransfer?.setData('text/plain', l.id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setZug(null); setZiel(null); }}>⠿</span>
      <input type="checkbox" checked={gewaehlt().has(l.id)} onChange={(e) => umschalten(l.id, e.currentTarget.checked)} />
      <span title={l.info}>{l.n}<Show when={l.id.startsWith('eigen:')}><span class="pa-eig">eigene</span> <button type="button" class="knopf klein still" onClick={(e) => { e.preventDefault(); eigeneWeg(l.id); }}>entfernen</button></Show><Show when={l.gw}><small class="still-text"> · {l.gw}{l.sc === 'we' && as()!.einheiten > 1 ? ' · je Einheit' : ''}</small></Show></span>
      <Show when={!l.ms} fallback={<i>Meilenstein</i>}>
        <span class="pa-dz"><input type="number" min={1} max={999} class="pa-d" classList={{ mod: plan().dauern?.[l.id] != null }} aria-label={`Dauer ${l.n} in Arbeitstagen`}
          title={plan().dauern?.[l.id] != null ? 'von Hand gesetzt – leer = wieder der Überschlag' : `Überschlag: ${as()!.rechenweg(l).weg} – änderbar`}
          value={as()!.dauer(l.id)} onChange={(e) => { const d = { ...(plan().dauern ?? {}) }; const v = e.currentTarget.value.trim(); if (v === '') delete d[l.id]; else d[l.id] = Math.max(1, Math.min(999, Math.round(Number(v)) || 1)); planSetzen({ dauern: d }, 'Dauer ändern'); }} /> AT</span>
      </Show>
    </label>);
  // eigene Leistung in einem Abschnitt (wie bisher: Name, Dauer, Gewerk, „＋ Leistung“) – gleich gewählt
  const EigeneLeistung = (q: { ph: string }) => {
    const [n, setN] = createSignal(''), [d, setD] = createSignal('5'), [gw, setGw] = createSignal('');
    const dazu = () => { const name = n().trim(); if (!name) return; const id = `eigen:${neueKennung()}`;
      planSetzen({ eigene: [...(plan().eigene ?? []), { id, n: name, ph: q.ph, d: Math.max(1, Math.round(Number(d())) || 5), gw: gw().trim() }], auswahl: [...gewaehlt(), id] }, 'Eigene Leistung anlegen'); setN(''); };
    return <div class="pa-ei"><input value={n()} onInput={(e) => setN(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); dazu(); } }} placeholder="eigene Leistung in diesem Abschnitt" aria-label="Name der eigenen Leistung" />
      <input class="k" type="number" min={1} max={999} value={d()} onInput={(e) => setD(e.currentTarget.value)} aria-label="Dauer in Arbeitstagen" title="Dauer (Arbeitstage)" />
      <input class="k" value={gw()} onInput={(e) => setGw(e.currentTarget.value)} placeholder="Gewerk" aria-label="Gewerk" />
      <button type="button" class="knopf klein" disabled={!n().trim() || !zp()} onClick={dazu}>＋ Leistung</button></div>;
  };
  const eigeneWeg = (id: string) => planSetzen({ eigene: (plan().eigene ?? []).filter((e) => e.id !== id), auswahl: [...gewaehlt()].filter((x) => x !== id) }, 'Eigene Leistung entfernen');
  // je Abschnitt eine feste Stelle (Kennung): Abwählen oder eine Dauer ändern baut nichts neu, offene Abschnitte bleiben offen
  const abschnitt = (k: string, n: string, liste_: () => KLeistung[], zaehlen = true) => { const liste = () => liste_(); return (
    <Show when={liste().some(passt)}>
      <details class="pa-ph" open={!!suche() || auf().has(k)} onToggle={(e) => { if (!suche()) umschaltenAuf(k, e.currentTarget.open); }}>
        <summary><b>{n}</b><span class="pa-z">{zaehlen ? `${liste().filter((l) => gewaehlt().has(l.id)).length} / ${liste().length}` : liste().length}</span></summary>
        <For each={liste().filter(passt)}>{zeile}</For>
        <Show when={k !== '_mehr'}><EigeneLeistung ph={k} /></Show>
      </details>
    </Show>); };
  const leistungen = () => (
    <Show when={katalog().leistungen.size} fallback={<p class="pa-h">Der Assistent braucht die Kataloge „Leistungen für den Bauzeitenplan“ und „Regeln des Planungsassistenten“. {istAdmin() ? 'Bitte unter Verwaltung → Updates einspielen.' : 'Bitte die Verwaltung bitten, sie unter Verwaltung → Updates einzuspielen.'}</p>}>
      <Show when={as()} fallback={geb() ? <p class="pa-h">Diese Gebäudeart kennt der Katalog nicht.</p> : erstWaehlen()}>{(x) => <>
        <p class="pa-h"><b>{gewaehlt().size} Leistungen</b> gewählt{plan().auswahl ? '' : ' – Empfehlung des Katalogs für diese Angaben'}. Die Dauer ist ein Überschlag aus der Größe des Gebäudes.</p>
        <div class="pa-lk">
          <Show when={darf('planvorlage', 'schreiben')}><button type="button" class="knopf klein" onClick={() => { setVorlageName(beschreibung()); setVorlageFenster('speichern'); }}>Vorlage speichern …</button></Show>
          <button type="button" class="knopf klein" onClick={() => setVorlageFenster('laden')}>Vorlage laden ▾</button>
          <button type="button" class="knopf klein" onClick={() => setAuf(auf().size ? new Set<string>() : new Set([...abschnitte().je.map((ab) => ab.k), '_mehr']))}>{auf().size ? '⊟ alle zu' : '⊞ alle auf'}</button>
        </div>
        <input type="search" class="pa-q" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} placeholder="Leistung suchen – in allen Abschnitten und unter „Weitere Leistungen“" aria-label="Leistung suchen" />
        <For each={abschnitte().je.map((ab) => ab.k)}>{(k) => abschnitt(k, katalog().abschnitte.find((ab) => ab.k === k)?.n ?? k, () => abschnitte().je.find((ab) => ab.k === k)?.leistungen ?? [])}</For>
        {abschnitt('_mehr', 'Weitere Leistungen', () => abschnitte().mehr, false)}
        <Show when={plan().auswahl || plan().dauern || plan().reihenfolge}><div class="pa-nav"><button type="button" class="knopf" title="Auswahl, eigene Dauern und Reihenfolge verwerfen und wieder der Empfehlung des Katalogs folgen" onClick={() => planSetzen({ auswahl: undefined, dauern: undefined, reihenfolge: undefined }, 'Empfehlung wiederherstellen')}>Empfehlung wiederherstellen</button></div></Show>
      </>}</Show>
    </Show>);

  const erzeugen = () => {
    const x = a(); if (!x) return;
    void vorschauZeigen({ titel: 'Planungsassistent', wartetext: 'Leistungen, Dauern und Abfolge werden gerechnet und mit dem Plan verglichen …', fertig: 'Der Plan ist erstellt.' },
      () => ruf<Vorschau>('/api/bauzeitenplan/assistent', { version: p.version, angaben: { ...x, auswahl: [...gewaehlt()] } }));   // ohne Planung: das rechnet der Assistent (planung: false)
  };

  const n = () => bauteile().length;
  return (
    <div class="pa">
      <section class="pa-sec" data-pa-sec="gebaeude">
        <h4>Gebäude</h4>
        <p class="pa-h">{n() ? `Aus dem Gebäudemodell: ${n()} Bauteile in ${geschosse()} Geschossen.` : 'Noch kein Plan im Gebäudemodell – die Angaben hier reichen für den Überschlag.'}
          {' '}Alles Weitere zum Gebäude (Bauweise, Technik, Flächen je Geschoss) steht im Gebäudemodell.</p>
        <Show when={geb()?.werte.nutzung} fallback={feld('nutzung', true)}>{feld('nutzung')}</Show><div class="raster">{GEBAEUDE.filter((x) => x !== 'nutzung').map((x) => feld(x))}</div>
        <Show when={geb()}>{(g) => <GebaeudeTeile gebaeude={g()} />}</Show>
        <div class="pa-nav">{p.gebaeudeVersion
          ? <button type="button" class="knopf" onClick={() => appOeffnen('bauzeitenplan')}>↗ Bauzeitenplan</button>
          : <button type="button" class="knopf" onClick={() => appOeffnen('gebaeudemodell')}>↗ Gebäudemodell</button>}</div>
      </section>
      <Show when={p.version ? zp() : undefined} fallback={<Show when={!p.version}><p class="pa-h">Ablauf und Leistungen kommen dazu, sobald es zu diesem Projekt einen Bauzeitenplan gibt.</p></Show>}>{(z) => <>
        <section class="pa-sec" data-pa-sec="ablauf">
          <h4>Ablauf</h4>
          <div class="raster">
            <FeldEingabe feld={{ ...modell('zeitplan').felder.find((f) => f.name === 'anfang')!, titel: 'Baubeginn' }} wert={z().werte.anfang ?? null} objekt="zeitplan" gesperrt={!darf('zeitplan', 'schreiben')}
              onWert={(w) => ausfuehren({ objekt: 'zeitplan', art: 'aendern', objektId: z().id, werte: { anfang: w } }, 'Baubeginn ändern')} />
            <div class="pa-lk">
              <label>Bauzeit-Faktor <input inputmode="decimal" aria-label="Bauzeit-Faktor" value={String(plan().faktor ?? 1).replace('.', ',')} title="für alle Leistungen – z. B. 1,2 = 20 % länger (Winter, enge Baustelle); von Hand gesetzte Dauern bleiben"
            onChange={(e) => { const f = Number(e.currentTarget.value.replace(',', '.')); planSetzen({ faktor: f > 0 && Math.abs(f - 1) > 1e-9 ? Math.min(5, Math.max(0.2, f)) : undefined }, 'Bauzeit-Faktor ändern'); }} /></label>
            </div>
          </div>
          <Show when={(a()?.teile?.length ?? 0) > 1}><p class="pa-h">Mit {a()!.teile!.length} Gebäudeteilen ({a()!.teile!.map((t) => t.n).join(', ')}) bekommt jeder Teil seinen eigenen Ablauf nach seinen Angaben, mit „Beginn“ und „fertig“; Planung, Vorbereitung, Abschluss und die Haustechnik, die es nur einmal gibt, stehen im Block „Gemeinsames“. Was du hier abwählst, fehlt in allen Teilen.</p></Show>
          <FeldEingabe feld={{ name: 'zusammenfassen', titel: 'Gleiche Gewerke hintereinander als ein Balken', art: 'ja_nein' }}
            wert={plan().zusammenfassen !== false} gesperrt={!darf('zeitplan', 'schreiben')} onWert={(w) => planSetzen({ zusammenfassen: w ? undefined : false }, w ? 'Gewerke zusammenfassen' : 'Jede Leistung einzeln')} />
          <FeldEingabe feld={{ name: 'planung', titel: 'Planung und Ingenieurleistungen im Plan', art: 'ja_nein' }}
            wert={plan().planung !== false} gesperrt={!darf('zeitplan', 'schreiben')} onWert={(w) => planSetzen({ planung: w ? undefined : false }, w ? 'Planung im Plan' : 'Planung ausgeblendet')} />
        <FeldEingabe feld={{ name: 'geschossweise', titel: 'Rohbau und Treppen geschossweise aufteilen (Wände → Decke je Geschoss, Treppe je Geschossübergang)', art: 'ja_nein' }}
          wert={plan().geschossweise === true} gesperrt={!zp() || !darf('zeitplan', 'schreiben')} onWert={(w) => planSetzen({ geschossweise: w ? true : undefined }, 'Rohbau geschossweise ändern')} />
        <Show when={(as()?.einheiten ?? 1) > 1}>
          <div class="auswahl" role="radiogroup" aria-label="Ablauf der Einheiten">
            <button type="button" role="radio" aria-checked={plan().takt === 'versetzt'} classList={{ aktiv: plan().takt === 'versetzt' }} onClick={() => planSetzen({ takt: 'versetzt' }, 'Ablauf ändern')}>im Takt (jedes Gewerk zieht von Einheit zu Einheit)</button>
            <button type="button" role="radio" aria-checked={plan().takt === 'parallel'} classList={{ aktiv: plan().takt === 'parallel' }} onClick={() => planSetzen({ takt: 'parallel' }, 'Ablauf ändern')}>alle Einheiten parallel</button>
          </div>
        </Show>
        </section>
        <section class="pa-sec" data-pa-sec="lst">
          <details class="pa-anpassen"><summary><b>Leistungen anpassen</b> <span class="pa-z">{fuerPlan().length} im Plan</span></summary>{leistungen()}</details>
        </section>
        <div class="pa-nav"><button type="button" class="knopf haupt" disabled={!as() || !fuerPlan().length || !darf('vorgang', 'schreiben')} onClick={erzeugen}>Bauzeitenplan erzeugen ({fuerPlan().length} Leistungen)</button></div>
      </>}</Show>
      <Show when={vorlageFenster() === 'speichern'}>
        <Dialog titel="Vorlage speichern" onAbbrechen={() => setVorlageFenster(null)} knoepfe={<>
          <button type="button" class="knopf" onClick={() => setVorlageFenster(null)}>Abbrechen</button>
          <button type="button" class="knopf haupt" disabled={!vorlageName().trim()} onClick={vorlageSpeichern}>Speichern</button></>}>
          <FeldEingabe feld={{ name: 'name', titel: 'Name der Vorlage (z. B. „EFH massiv mit Keller“)', art: 'text' }} wert={vorlageName()} sofort onWert={(w) => setVorlageName(String(w ?? ''))} />
          <p class="still-text klein-text">Gespeichert werden Bauweise, gewählte Leistungen, eigene Dauern und Bauzeit-Faktor – für alle Projekte des Büros.</p>
        </Dialog>
      </Show>
      <Show when={vorlageFenster() === 'laden'}>
        <Dialog titel="Vorlage laden" onAbbrechen={() => setVorlageFenster(null)} knoepfe={<button type="button" class="knopf" onClick={() => setVorlageFenster(null)}>Schließen</button>}>
          <p class="still-text klein-text">Übernimmt Bauweise, Leistungen, Dauern und Faktor – Größe und Baubeginn dieses Projekts bleiben.</p>
          <Show when={vorlagen().length} fallback={<p>Noch keine Vorlagen.</p>}>
            <For each={vorlagen()}>{(v) => <div class="pa-vs"><span><b>{String(v.werte.name ?? '')}</b></span>
              <button type="button" class="knopf klein" disabled={!geb()} onClick={() => vorlageLaden(v)}>Laden</button>
              <Show when={darf('planvorlage', 'loeschen')}><button type="button" class="knopf klein gefahr" aria-label={`Vorlage „${String(v.werte.name ?? '')}“ löschen`} onClick={() => ausfuehren({ objekt: 'planvorlage', art: 'loeschen', objektId: v.id }, 'Vorlage löschen')}>Löschen</button></Show>
            </div>}</For>
          </Show>
        </Dialog>
      </Show>
    </div>
  );
}
