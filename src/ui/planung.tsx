// Planungsassistent wie im bisherigen Bauportal (nachgebaut 29.11.2026): Reiter „Planung“ rechts neben „Details“, zwei Ansichten –
// Schritt für Schritt (Punkte oben, Zurück/Weiter, „Diese Angaben fließen in …“) oder alles auf einer Seite. Die Schritte:
// Aus dem Gebäudemodell · Was wird gebaut? · Größe · Bauweise · Was liegt über dem obersten Geschoss? · Leistungen · Baubeginn · Was daraus entsteht.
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
import { spaltenZiehbar } from './baukasten/spalten';

/** Welcher Reiter rechts im Balkenplan gilt (null: Details, sonst sein Titel) – „Assistent“ in der Menüleiste springt auf „Planung“. */
export const [planungsReiter, setPlanungsReiter] = createSignal<string | null>(null);

const merk = (k: string, v?: string): string | null => { try { if (v === undefined) return localStorage.getItem(`bp.pa.${k}`); localStorage.setItem(`bp.pa.${k}`, v); } catch { /* ohne Speicher */ } return null; };

// wohin die Angaben eines Schritts fließen (wie bisher unter dem Schritt)
const SCHRITTE: { k: string; titel: string; fliesst: string }[] = [
  { k: 'plaene', titel: 'Aus dem Gebäudemodell', fliesst: 'alle Apps' },
  { k: 'type', titel: 'Was wird gebaut?', fliesst: 'Termine · Kosten · Ausschreibung · Honorar' },
  { k: 'eck', titel: 'Größe des Gebäudes', fliesst: 'Kosten · Termine · Bauantrag · Wärmeschutz · Honorar' },
  { k: 'bau', titel: 'Bauweise', fliesst: 'Termine · Kosten · Ausschreibung · Wärmeschutz' },
  { k: 'dg', titel: 'Was liegt über dem obersten Geschoss?', fliesst: 'Termine · Kosten · Bauantrag' },
  { k: 'lst', titel: 'Leistungen', fliesst: 'Termine · Ausschreibung' },
  { k: 'start', titel: 'Wann ist Baubeginn?', fliesst: 'Termine · Bautagebuch' },
  { k: 'fertig', titel: 'Was daraus entsteht', fliesst: '' },
];
type Planteil = Pick<Angaben, 'takt' | 'auswahl' | 'dauern' | 'faktor' | 'eigene' | 'reihenfolge' | 'geschossweise'> & { notizen?: Record<string, string[]> };

/** version: die Version des Bauzeitenplans (ohne: nur die Angaben zum Gebäude, z. B. im Gebäudemodell ohne Bauzeitenplan);
 *  gebaeudeVersion: im Gebäudemodell die Version, die man gerade sieht (sonst die gültige). */
export function Planung(p: { projekt: string; version?: string; gebaeudeVersion?: string }) {
  // im Gebäudemodell entfällt „Aus dem Gebäudemodell“; ohne Bauzeitenplan auch Leistungen und Baubeginn
  const schritte = SCHRITTE.filter((x) => !(p.gebaeudeVersion && x.k === 'plaene') && (p.version || !['lst', 'start'].includes(x.k)));
  const stelle = (k: string) => schritte.findIndex((x) => x.k === k);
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

  // Gibt es noch kein Gebäude, legt die erste Wahl es an (mit Version des Gebäudemodells, falls keine da ist)
  const gebaeudeAnlegen = (werte: Record<string, unknown>) => {
    const vs = []; let v = gmVersion()?.id;
    if (!v) { v = neueKennung(); vs.push({ objekt: 'version', art: 'anlegen' as const, objektId: v, werte: { projekt: p.projekt, bereich: 'gebaeudemodell', name: 'Startversion', gueltig: true, notiz: '' } }); }
    vs.push({ objekt: 'gebaeude', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: p.projekt, version: v, name: 'Gebäude', ...werte } });
    ausfuehrenMehrere(vs, 'Gebäude anlegen');
  };
  const feldVon = (name: string) => gm.felder.find((f) => f.name === name)!;
  // ein Feld des Gebäudes, wie in seiner Karte (Herkunft, Bedingungen) – auf Wunsch als Kacheln wie bisher
  const feld = (name: string, kacheln = false): JSX.Element => {
    const f0 = feldVon(name), f: Feld = kacheln && f0.art === 'auswahl' ? { ...f0, kacheln: true } : f0;
    return <Show when={geb()} fallback={<FeldEingabe feld={f} wert={null} objekt="gebaeude" gesperrt={!darfGeb()} onWert={(w) => gebaeudeAnlegen({ [name]: w })} />}>{(g) => (
      <Show when={gilt(f, g().werte, gm)}>
        <FeldEingabe feld={f} wert={g().werte[name] ?? null} objekt="gebaeude" zusammenhang={g().werte} herkunft={g().herkunft?.[name]}
          gesperrt={!darfGeb()} onWert={(w, h) => feldAendern(gm, g(), f, w, h)} />
      </Show>)}
    </Show>;
  };
  const gruppe = (g: string, kacheln = true) => gm.felder.filter((f) => f.gruppe === g && !f.verborgen).map((f) => feld(f.name, kacheln));
  const erstWaehlen = () => <><p class="pa-h">Bitte zuerst wählen, was gebaut wird.</p><div class="pa-nav"><button type="button" class="knopf" onClick={() => setNr(stelle('type'))}>Zu „Was wird gebaut?“</button></div></>;
  const beschreibung = () => {
    const w = geb()?.werte; if (!w) return '';
    const t = (n: string) => { const f = feldVon(n), x = w[n]; return f.optionen?.find((o) => o.wert === x)?.titel ?? ''; };
    const g = Number(w.geschosszahl) || 0;
    return [t('nutzung'), (w.massnahme ? String(w.massnahme).split(',').map((m) => feldVon('massnahme').optionen?.find((o) => o.wert === m)?.titel).filter(Boolean).join(', ') : ''),
      g ? `${g} ${g === 1 ? 'Geschoss' : 'Geschosse'}` : '', t('dach_oben'), t('dachform'), w.wohnflaeche ? `${w.wohnflaeche} m²` : ''].filter(Boolean).join(' · ');
  };

  // Notizen zu einem Abschnitt (wie bisher unter Größe, Bauweise und Dach)
  const Notizen = (q: { k: string }) => {
    if (!zp()) return null;   // Notizen stehen am Kalender des Bauzeitenplans
    const [text, setText] = createSignal('');
    const liste = () => plan().notizen?.[q.k] ?? [];
    const setzen = (l: string[]) => planSetzen({ notizen: { ...(plan().notizen ?? {}), [q.k]: l } }, 'Notiz ändern');
    const dazu = () => { const t = text().trim(); if (!t) return; setzen([...liste(), t]); setText(''); };
    return (
      <div class="pa-eg">
        <b>Notizen zu diesem Abschnitt{liste().length ? ` (${liste().length})` : ''}</b>
        <For each={liste()}>{(t, i) => <div class="pa-ez"><span>{t}</span><button type="button" class="knopf klein still" onClick={() => setzen(liste().filter((_, j) => j !== i()))}>entfernen</button></div>}</For>
        <div class="pa-ei"><input value={text()} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); dazu(); } }} placeholder="Notiz zu diesem Abschnitt" aria-label="Notiz" />
          <button type="button" class="knopf klein" disabled={!zp() || !text().trim()} onClick={dazu}>＋ Notiz</button></div>
      </div>);
  };
  // Flächen und Höhen je Geschoss (wie bisher die Tabelle unter „Größe“) – die Geschosse des Gebäudes im Gebäudemodell
  const geschossListe = () => { const g = geb(); return g ? lebende('geschoss').filter((x) => x.werte.gebaeude === g.id).sort((x, y) => Number(x.werte.ebene ?? 0) - Number(y.werte.ebene ?? 0)) : []; };
  const geschossTabelle = () => (
    <Show when={geschossListe().length} fallback={<p class="pa-h ganz">Geschosse mit Flächen und Höhen entstehen im Gebäudemodell (aus dem Plan oder geschätzt) – dann stehen sie hier zum Ändern.</p>}>
      <table ref={spaltenZiehbar('planung.geschosse')} class="pa-t ganz"><thead><tr><th>Geschoss</th><th>Fläche m²</th><th>Geschosshöhe m</th></tr></thead><tbody>
        <For each={geschossListe()}>{(x) => <tr><td>{String(x.werte.name ?? '')}</td>
          <For each={['flaeche', 'hoehe']}>{(n) => <td><input type="number" min={0} step={n === 'hoehe' ? 0.01 : 1} aria-label={`${String(x.werte.name ?? '')} ${n === 'hoehe' ? 'Geschosshöhe' : 'Fläche'}`} value={x.werte[n] == null ? '' : String(x.werte[n])}
            disabled={!darf('geschoss', 'schreiben')} onChange={(e) => { const v = e.currentTarget.value.trim(); ausfuehren({ objekt: 'geschoss', art: 'aendern', objektId: x.id, werte: { [n]: v === '' ? null : Math.max(0, Number(v)) } }, `Geschoss ${String(x.werte.name ?? '')} ändern`); }} /></td>}</For>
        </tr>}</For>
      </tbody></table>
    </Show>);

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
        <Show when={(a()?.teile?.length ?? 0) > 1}><p class="pa-h">Mit {a()!.teile!.length} Gebäudeteilen ({a()!.teile!.map((t) => t.n).join(', ')}) bekommt jeder Teil seinen eigenen Ablauf nach seinen Angaben, mit „Beginn“ und „fertig“; Planung, Vorbereitung, Abschluss und die Haustechnik, die es nur einmal gibt, stehen im Block „Gemeinsames“. Was du hier abwählst, fehlt in allen Teilen.</p></Show>
        <div class="pa-lk">
          <label>Bauzeit-Faktor <input inputmode="decimal" aria-label="Bauzeit-Faktor" value={String(plan().faktor ?? 1).replace('.', ',')} title="für alle Leistungen – z. B. 1,2 = 20 % länger (Winter, enge Baustelle); von Hand gesetzte Dauern bleiben"
            onChange={(e) => { const f = Number(e.currentTarget.value.replace(',', '.')); planSetzen({ faktor: f > 0 && Math.abs(f - 1) > 1e-9 ? Math.min(5, Math.max(0.2, f)) : undefined }, 'Bauzeit-Faktor ändern'); }} /></label>
          <Show when={darf('planvorlage', 'schreiben')}><button type="button" class="knopf klein" onClick={() => { setVorlageName(beschreibung()); setVorlageFenster('speichern'); }}>Vorlage speichern …</button></Show>
          <button type="button" class="knopf klein" onClick={() => setVorlageFenster('laden')}>Vorlage laden ▾</button>
          <button type="button" class="knopf klein" onClick={() => setAuf(auf().size ? new Set<string>() : new Set([...abschnitte().je.map((ab) => ab.k), '_mehr']))}>{auf().size ? '⊟ alle zu' : '⊞ alle auf'}</button>
        </div>
        <FeldEingabe feld={{ name: 'geschossweise', titel: 'Rohbau und Treppen geschossweise aufteilen (Wände → Decke je Geschoss, Treppe je Geschossübergang)', art: 'ja_nein' }}
          wert={plan().geschossweise !== false} gesperrt={!zp() || !darf('zeitplan', 'schreiben')} onWert={(w) => planSetzen({ geschossweise: w ? undefined : false }, 'Rohbau geschossweise ändern')} />
        <Show when={x().einheiten > 1}>
          <div class="auswahl" role="radiogroup" aria-label="Ablauf der Einheiten">
            <button type="button" role="radio" aria-checked={plan().takt === 'versetzt'} classList={{ aktiv: plan().takt === 'versetzt' }} onClick={() => planSetzen({ takt: 'versetzt' }, 'Ablauf ändern')}>im Takt (jedes Gewerk zieht von Einheit zu Einheit)</button>
            <button type="button" role="radio" aria-checked={plan().takt === 'parallel'} classList={{ aktiv: plan().takt === 'parallel' }} onClick={() => planSetzen({ takt: 'parallel' }, 'Ablauf ändern')}>alle Einheiten parallel</button>
          </div>
        </Show>
        <input type="search" class="pa-q" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} placeholder="Leistung suchen – in allen Abschnitten und unter „Weitere Leistungen“" aria-label="Leistung suchen" />
        <For each={abschnitte().je.map((ab) => ab.k)}>{(k) => abschnitt(k, katalog().abschnitte.find((ab) => ab.k === k)?.n ?? k, () => abschnitte().je.find((ab) => ab.k === k)?.leistungen ?? [])}</For>
        {abschnitt('_mehr', 'Weitere Leistungen', () => abschnitte().mehr, false)}
        <Show when={plan().auswahl || plan().dauern || plan().reihenfolge}><div class="pa-nav"><button type="button" class="knopf" title="Auswahl, eigene Dauern und Reihenfolge verwerfen und wieder der Empfehlung des Katalogs folgen" onClick={() => planSetzen({ auswahl: undefined, dauern: undefined, reihenfolge: undefined }, 'Empfehlung wiederherstellen')}>Empfehlung wiederherstellen</button></div></Show>
      </>}</Show>
    </Show>);

  const erzeugen = () => {
    const x = a(); if (!x) return;
    void vorschauZeigen({ titel: 'Planungsassistent', wartetext: 'Leistungen, Dauern und Abfolge werden gerechnet und mit dem Plan verglichen …', fertig: 'Der Plan ist erstellt.' },
      () => ruf<Vorschau>('/api/bauzeitenplan/assistent', { version: p.version, angaben: { ...x, auswahl: [...gewaehlt()] } }));
  };

  const inhalt = (k: string): JSX.Element => {
    if (k === 'plaene') {
      const n = bauteile().length;
      return <>
        <Show when={n} fallback={<p class="pa-h">Noch kein Plan im Gebäudemodell. Liest du dort einen Plan ein (IFC, DXF oder PDF), füllt der Assistent Fläche, Geschosse und Bauteile vor. Ohne Plan: die Angaben in den nächsten Schritten von Hand.</p>}>
          <p class="pa-h">Aus dem <b>Gebäudemodell</b>: {n} Bauteile in {geschosse()} Geschossen{geb()?.werte.wohnflaeche ? ` · ${String(geb()!.werte.wohnflaeche).replace('.', ',')} m²` : ''}. Die Werte stehen in den nächsten Schritten schon drin – du kannst sie dort ändern.</p>
        </Show>
        <div class="pa-nav"><button type="button" class="knopf" onClick={() => appOeffnen('gebaeudemodell')}>↗ Gebäudemodell</button></div>
      </>;
    }
    if (k === 'type') return <>{feld('nutzung', true)}<Show when={geb()}>{(g) => <>{feld('massnahme')}{feld('bereiche')}{feld('denkmal')}<GebaeudeTeile gebaeude={g()} /></>}</Show></>;
    const mitGeb = (x: () => JSX.Element) => <Show when={geb()} fallback={erstWaehlen()}>{x()}</Show>;
    if (k === 'eck') return mitGeb(() => <><div class="raster">{['wohnflaeche', 'einheiten', 'geschosszahl', 'bgf', 'raumhoehe'].map((n) => feld(n))}{geschossTabelle()}<p class="pa-h ganz">Flächen und Höhen je Geschoss sind freiwillig – je mehr hier steht, desto genauer werden Kosten, Mengen und Dauern.</p></div><Notizen k="eck" /></>);
    if (k === 'bau') return mitGeb(() => <>{gruppe('Bestand')}{gruppe('Bauweise')}{gruppe('Technik und Ausbau')}<Notizen k="bau" /></>);
    if (k === 'dg') return mitGeb(() => <>{feld('dach_oben', true)}<p class="pa-h">Gebäude: <b>{beschreibung()}</b></p><Notizen k="dg" /></>);
    if (k === 'lst') return leistungen();
    if (k === 'start') return <Show when={zp()} fallback={<p class="pa-h">Diese Version hat noch keinen Kalender.</p>}>{(z) => <>
      <FeldEingabe feld={{ ...modell('zeitplan').felder.find((f) => f.name === 'anfang')!, titel: 'Baubeginn' }} wert={z().werte.anfang ?? null} objekt="zeitplan" gesperrt={!darf('zeitplan', 'schreiben')}
        onWert={(w) => ausfuehren({ objekt: 'zeitplan', art: 'aendern', objektId: z().id, werte: { anfang: w } }, 'Baubeginn ändern')} />
      <p class="pa-h">Ab diesem Tag rechnet der Bauzeitenplan (Arbeitswoche und Feiertage unter „Arbeitszeit & Feiertage“).</p></>}</Show>;
    return <>
      <p class="pa-h"><b>{beschreibung() || 'Noch keine Angaben'}</b>{zp()?.werte.anfang ? ` · Baubeginn ${String(zp()!.werte.anfang).slice(0, 10).split('-').reverse().join('.')}` : ''}</p>
      <p class="pa-h">Die Angaben stehen am Gebäude im Gebäudemodell – Kosten, Ausschreibung, Bauantrag und die anderen Apps lesen dort; Auswahl und Dauern der Leistungen stehen an dieser Version des Bauzeitenplans.</p>
      <Show when={p.version} fallback={<p class="pa-h">Leistungen und Baubeginn kommen dazu, sobald es zu diesem Projekt einen Bauzeitenplan gibt.</p>}>
        <div class="pa-nav"><button type="button" class="knopf haupt" disabled={!as() || !gewaehlt().size || !darf('vorgang', 'schreiben')} onClick={erzeugen}>Bauzeitenplan aus den Angaben erzeugen ({gewaehlt().size})</button></div>
      </Show>
      <div class="pa-nav">{p.gebaeudeVersion
        ? <button type="button" class="knopf" onClick={() => appOeffnen('bauzeitenplan')}>↗ Bauzeitenplan</button>
        : <button type="button" class="knopf" onClick={() => appOeffnen('gebaeudemodell')}>↗ Gebäudemodell</button>}</div>
    </>;
  };

  // ------------------------------------------------------------------ Schritt für Schritt · Alles auf einer Seite
  const [art, setArt] = createSignal(merk('sicht') === 'alles' ? 'alles' : 'schritt');
  const merkSchritt = `schritt.${p.version ?? p.gebaeudeVersion ?? ''}`;
  const [nr, setNrRoh] = createSignal(Math.min(schritte.length - 1, Number(merk(merkSchritt)) || (geb() ? Math.max(0, stelle('type')) : 0)));
  const setNr = (i: number) => { const n = Math.max(0, Math.min(schritte.length - 1, i)); setNrRoh(n); merk(merkSchritt, String(n)); };
  const s = () => schritte[nr()]!;
  const fertigBis = (i: number) => i < nr() && (schritte[i]!.k === 'plaene' || !!geb());
  return (
    <div class="pa" data-pa-schritt={art() === 'alles' ? 'alles' : s().k}>
      <div class="auswahl pa-um" role="radiogroup" aria-label="Ansicht des Assistenten">
        <button type="button" role="radio" aria-checked={art() === 'schritt'} classList={{ aktiv: art() === 'schritt' }} onClick={() => { setArt('schritt'); merk('sicht', 'schritt'); }}>Schritt für Schritt</button>
        <button type="button" role="radio" aria-checked={art() === 'alles'} classList={{ aktiv: art() === 'alles' }} onClick={() => { setArt('alles'); merk('sicht', 'alles'); }}>Alles auf einer Seite</button>
      </div>
      <Show when={art() === 'schritt'} fallback={
        <For each={schritte.filter((x) => x.k !== 'plaene')}>{(x) => <section class="pa-sec" data-pa-sec={x.k}><h4>{x.titel}</h4>{inhalt(x.k)}</section>}</For>}>
        <div class="pa-dots">
          <For each={schritte}>{(x, i) => <button type="button" classList={{ cur: i() === nr(), ok: fertigBis(i()) }} title={x.titel} aria-label={x.titel} aria-current={i() === nr() ? 'step' : undefined} onClick={() => setNr(i())} />}</For>
        </div>
        <div><div class="pa-n">Schritt {nr() + 1} von {schritte.length} · {geb() ? 'gespeichert' : 'noch leer'}</div><h3>{s().titel}</h3></div>
        <div class="pa-inhalt"><Show when={s().k} keyed>{(k) => inhalt(k)}</Show></div>
        <div class="pa-nav pa-weiter">
          <button type="button" class="knopf" disabled={nr() === 0} onClick={() => setNr(nr() - 1)}>Zurück</button><span />
          <Show when={nr() < schritte.length - 1} fallback={<button type="button" class="knopf haupt" onClick={() => setPlanungsReiter(null)}>Fertig</button>}>
            <button type="button" class="knopf haupt" onClick={() => setNr(nr() + 1)}>{s().k === 'plaene' ? 'Überspringen' : 'Weiter'}</button>
          </Show>
        </div>
        <Show when={s().fliesst}><div class="pa-fl">Diese Angaben fließen in: <b>{s().fliesst}</b></div></Show>
      </Show>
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
              <Show when={darf('planvorlage', 'loeschen')}><button type="button" class="knopf klein still" aria-label={`Vorlage „${String(v.werte.name ?? '')}“ löschen`} onClick={() => ausfuehren({ objekt: 'planvorlage', art: 'loeschen', objektId: v.id }, 'Vorlage löschen')}>Löschen</button></Show>
            </div>}</For>
          </Show>
        </Dialog>
      </Show>
    </div>
  );
}
