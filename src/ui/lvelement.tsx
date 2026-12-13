// Fenster und Türen aus dem LV heraus (Wunsch 08.12.2026): eine Position, die aus der Fenster- oder Türliste kommt, zeigt unter
// „Fotos & Dokumente“ ihre Ansicht und führt mit einem Klick zum Element – voll bearbeitbar im Fensterbau bzw. Türbauer. Stehen
// mehrere Elemente in der Position (gleiche Ausführung), gibt es je Element einen Knopf. Die Ansicht lässt sich aus dem LV nehmen
// (sie kommt dann auch beim Abgleichen nicht wieder) und wieder zeigen.
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { abgleichen, quelleVon, skizzeFuer, standVon, type LvZeilePlan } from '../module/ava/lvplan';
import { PLATZ_FELDER, bemNach, freitextRueckfluss, gattungVon, quelleLesen, textRueckfluss, type Gattung } from '../module/ava/tueren';
import { istText } from '../kern/lvarten';
import { skizzeImg } from '../kern/druck';
import { ausfuehren, ausfuehrenMehrere, lebende, nachEigenemSchritt, sicht } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';
import { karteImFenster, karteOeffnen } from './unterbau/kartendialog';
import { direktPlan, direktSchluessel, direktZeilen, kgWerte, lvAbgleichBefehle, lvOffen, tuerPlan, tuerQuelle } from './lvquelle';
import { ersteListe, gewaehlteListe, neueZeileVorgabe, tuerenVon } from './tuerliste';

/** Woher die Position kommt: Fenster oder Tür – oder nichts davon. Billig (nur der Schlüssel), für das Kennzeichen in jeder Zeile des LV. */
export function elementArt(pos: Zeile | undefined): Gattung | null {
  if (!pos?.werte.quelle) return null;
  const q = quelleLesen(quelleVon(pos));
  if (!q.gattung) return null;
  if (direktElement(pos)) return q.gattung;
  return sicht.tuerliste?.[q.liste] && !sicht.tuerliste[q.liste]!.geloescht ? q.gattung : null;
}
/** Das Element, das direkt an der Position hängt (Knopf „Fenster“/„Tür“ an der Position) – nicht über eine Liste ins LV gekommen. */
export function direktElement(pos: Zeile | undefined): Zeile | undefined {
  const k = String(pos?.werte.quelle ?? ''); if (!k.endsWith('|element')) return undefined;
  const el = sicht.tuer?.[k.split('#')[0]!]; return el && !el.geloescht ? el : undefined;
}
/** Die Elemente der Liste, aus denen die Position entsteht (über den Plan der Quelle – derselbe wie beim Abgleichen). */
export function elementeVon(pos: Zeile): { g: Gattung; ids: string[]; plan?: LvZeilePlan } | null {
  const g = elementArt(pos); if (!g) return null;
  const el = direktElement(pos);
  if (el) { const z = direktPlan(el, g); return { g, ids: [el.id], ...(z ? { plan: z } : {}) }; }
  const liste = sicht.tuerliste![quelleLesen(quelleVon(pos)).liste]!;
  const z = tuerQuelle(liste, g).plan().find((x) => x.schluessel === pos.werte.quelle);
  return { g, ids: (z?.herkunft ?? []).filter((id) => sicht.tuer?.[id] && !sicht.tuer[id]!.geloescht), ...(z ? { plan: z } : {}) };
}
const nr = (id: string) => String(sicht.tuer?.[id]?.werte.nr || '?');
/** Das Element im Fenster öffnen: die Karte der Liste mit Fensterbau bzw. Türbauer – ‹ › blättert durch die Elemente der Position. */
export function elementOeffnen(id: string, g: Gattung, reihe: string[]): void {
  const titel = (x: string) => `${g === 'fenster' ? 'Fenster' : 'Tür'} ${nr(x)} bearbeiten`;
  karteOeffnen({ objekt: 'tuer', id, titel: titel(id), titelVon: titel, reihe: () => reihe, schwebend: true, verborgen: ['projekt', 'liste'] });
}

/** Aus einer freien Position ein Fenster bzw. eine Tür machen (Wunsch 08.12.2026): das Element entsteht in der Fenster- bzw. Türliste des
 *  Projekts (Ausführung wie die letzte Zeile), hängt direkt an dieser Position und der Bauer geht auf. Text und Ansicht der Position
 *  folgen dem Element. */
export function elementAnlegen(pos: Zeile, g: Gattung, oeffnen = true): void {
  const projekt = String(pos.werte.projekt ?? ''); if (!projekt) return;
  ersteListe(projekt);
  const liste = gewaehlteListe(projekt); if (!liste) return;
  const id = neueKennung(), werte = { ...neueZeileVorgabe(tuerenVon(liste), g), projekt, liste, anzahl: 1 };
  const z = direktPlan({ id, werte }, g), lv = sicht.lv?.[String(pos.werte.lv ?? '')];
  ausfuehrenMehrere([{ objekt: 'tuer', art: 'anlegen', objektId: id, werte },
    { objekt: 'lv_position', art: 'aendern', objektId: pos.id, werte: { quelle: direktSchluessel(id, g), ...(z ? { quelle_stand: standVon(z), kurztext: pos.werte.kurztext || z.kurztext, langtext: z.langtext, skizze: skizzeFuer(z, pos.werte) || null } : {}), einheit: pos.werte.einheit || 'St',
      // Kostengruppe, wenn die Position noch keine hat (eine eigene Wahl bleibt)
      ...(z && !pos.werte.kostengruppe && !pos.werte.kg_2008 && lv ? kgWerte(z, lv) : {}) } }],
  `${g === 'fenster' ? 'Fenster' : 'Tür'} zur Position ${String(pos.werte.oz ?? '')}`.trim());
  if (oeffnen) elementOeffnen(id, g, [id]);
}
/** Schalter aus: die Position wird wieder eine normale Position – ihr Text bleibt, die Ansicht geht, das Element kommt in den Papierkorb
 *  (ein Schritt, „Zurück“ bringt beides wieder). */
export function elementLoesen(pos: Zeile): void {
  // direkt angehängt: das Element kommt in den Papierkorb. Aus der Liste (Entscheidung 09.12.2026): die Elemente bleiben in der Liste,
  // sind aber „nicht ins LV“ – sonst legte der nächste Abgleich die Position wieder an.
  const el = direktElement(pos), ausListe = el ? [] : elementeVon(pos)?.ids ?? [];
  ausfuehrenMehrere([{ objekt: 'lv_position', art: 'aendern', objektId: pos.id, werte: { quelle: null, quelle_stand: null, skizze: null, ohne_skizze: null, skizze_mass: null } },
    ...(el ? [{ objekt: 'tuer', art: 'loeschen' as const, objektId: el.id }] : []),
    ...ausListe.map((id) => ({ objekt: 'tuer', art: 'aendern' as const, objektId: id, werte: { nicht_ins_lv: true } }))], `Position ${String(pos.werte.oz ?? '')}: wieder eine normale Position`.trim());
}
/** Gleiche Elemente einer Position gemeinsam bearbeiten (Wunsch 09.12.2026): der Bauer zeigt das erste, jede Änderung an seiner Ausführung
 *  gilt für alle – was nur den Platz betrifft (Nr., Raum, Geschoss, Bemerkung …), bleibt je Element. */
let gemeinsam: { erstes: string; alle: string[] } | null = null;
export function elementeGemeinsamOeffnen(ids: string[], g: Gattung): void {
  gemeinsam = { erstes: ids[0]!, alle: ids };
  const titel = `${ids.length} gleiche ${g === 'fenster' ? 'Fenster' : 'Türen'} (${nrListe(ids)}) bearbeiten`;
  karteOeffnen({ objekt: 'tuer', id: ids[0]!, titel, titelVon: () => titel, reihe: () => [ids[0]!], schwebend: true, verborgen: ['projekt', 'liste', ...PLATZ_FELDER] });
}
nachEigenemSchritt.add(({ wieder }) => {
  const g = gemeinsam, k = karteImFenster(); if (!g || k?.objekt !== 'tuer' || k.id !== g.erstes) { gemeinsam = null; return; }
  const platz = new Set(PLATZ_FELDER);
  const werte = Object.assign({}, ...wieder.filter((v) => v.objekt === 'tuer' && v.art === 'aendern' && v.objektId === g.erstes).map((v) => Object.fromEntries(Object.entries(v.werte ?? {}).filter(([f]) => !platz.has(f)))));
  if (!Object.keys(werte).length) return;
  const andere = g.alle.filter((id) => id !== g.erstes && sicht.tuer?.[id] && !sicht.tuer[id]!.geloescht);
  if (andere.length) queueMicrotask(() => ausfuehrenMehrere(andere.map((id) => ({ objekt: 'tuer', art: 'aendern' as const, objektId: id, werte })), `dieselbe Änderung an ${andere.map(nr).join(', ')}`));
});
/** Nummern kurz: bis vier alle, sonst die erste … die letzte */
const nrListe = (ids: string[]) => { const n = ids.map(nr).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })); return n.length <= 4 ? n.join(', ') : `${n[0]} … ${n.at(-1)}`; };
// Die Position folgt ihrem Element: nach jedem eigenen Schritt an einem direkt angehängten Element Text und Ansicht angleichen – mit
// derselben Regel wie beim Abgleichen aus der Liste (was im LV von Hand geändert wurde, bleibt).
nachEigenemSchritt.add(({ wieder }) => {
  const ids = new Set(wieder.filter((v) => v.objekt === 'tuer' && v.art === 'aendern').map((v) => v.objektId)); if (!ids.size) return;
  const befehle = Object.values(sicht.lv_position ?? {}).filter((p) => !p.geloescht && String(p.werte.quelle ?? '').endsWith('|element') && ids.has(String(p.werte.quelle).split('#')[0]!)).flatMap((p) => {
    const el = direktElement(p), g = el && gattungVon(el.werte), zeilen = el && g ? direktZeilen(el, g) : [], z = zeilen[0]; if (!z) return [];
    // die Gattung im Schlüssel folgt dem Element (aus dem Fenster kann über die Art eine Tür werden)
    const neu: Zeile['werte'] = z.schluessel !== p.werte.quelle ? { quelle: z.schluessel } : {};
    const plan = [{ ...z, schluessel: String(p.werte.quelle) }, ...zeilen.slice(1)], lv = sicht.lv?.[String(p.werte.lv ?? '')];
    // Zubehör (Fensterbank, Rollladen …) als eigene Positionen dahinter – neu anlegen bis zur Vergabe (danach: Nachtrag)
    const da = lebende('lv_position').filter((x) => x.werte.lv === p.werte.lv), a = abgleichen(plan, da, quelleVon(p));
    const offen = !!lv && !lv.geloescht && lvOffen(lv);
    // kommt Zubehör dazu oder fällt weg, geht es über den Abgleich des LV (einsortieren hinter die Position, nummerieren) – am Element
    // wieder ausgeschaltetes Zubehör wird gelöscht, nicht auf Menge 0 gesetzt (Wunsch 11.12.2026)
    const mit = (v: Vorlage) => (v.objektId === p.id && v.art === 'aendern' ? { ...v, werte: { ...v.werte, ...neu } } : v);
    const geplant = new Set(plan.map((x) => x.schluessel)), fort = da.filter((x) => quelleVon(x) === quelleVon(p) && !geplant.has(String(x.werte.quelle)) && !istText(x.werte.art)).map((x) => x.id);
    if (offen && (a.neu.length || fort.length)) return lvAbgleichBefehle(lv, { id: quelleVon(p), titel: 'dem Element', plan: () => plan }, undefined, fort).befehle.map(mit);
    return a.aendern.map((x) => mit({ objekt: 'lv_position', art: 'aendern', objektId: x.id, werte: x.werte }));
  });
  if (befehle.length) queueMicrotask(() => ausfuehrenMehrere(befehle, 'Position folgt dem Element'));
});

// Rückfluss der Menge (13.12.2026): die Menge einer Position mit direkt angehängtem Element ist die Anzahl des Elements – sonst blieb
// sie am Element 1, und Zubehör (Fensterbank je Stück, Länge × Anzahl) rechnete mit einem Fenster. Die Anzahl am Element stößt
// danach „Position folgt dem Element“ an (Zubehör, Liste).
nachEigenemSchritt.add(({ wieder }) => {
  const befehle = wieder.flatMap((v) => {
    if (v.objekt !== 'lv_position' || v.art !== 'aendern' || !v.werte || !('menge' in v.werte)) return [];
    const p = sicht.lv_position?.[v.objektId], el = direktElement(p), n = Math.round(Number(v.werte.menge));
    if (!el || !(n >= 1) || Number(el.werte.anzahl ?? 1) === n || !darf('tuer', 'schreiben')) return [];
    return [{ objekt: 'tuer', art: 'aendern' as const, objektId: el.id, werte: { anzahl: n } }];
  });
  if (befehle.length) queueMicrotask(() => ausfuehrenMehrere(befehle, 'Anzahl folgt der Position'));
});

// Rückfluss (Wunsch 09.12.2026): Wer im LV im Text einer Fenster- oder Türposition eine Merkmalszeile ändert („Einbruchhemmung: RC3“,
// „Seitenteil: rechts, verglast, Breite 900 mm“), ändert das Element – in Liste, Bauer und Ansicht. Steht die Position für mehrere
// Elemente, gilt es für alle. Der Text der Position bleibt, wie er getippt wurde (auch freie Zeilen); ihr Stand zeigt danach auf den
// neuen Plan, damit das Abgleichen ihn nicht wieder überschreibt.
nachEigenemSchritt.add(({ wieder }) => {
  for (const v of wieder) {
    if (v.objekt !== 'lv_position' || v.art !== 'aendern' || typeof v.werte?.langtext !== 'string') continue;
    const p = sicht.lv_position?.[v.objektId]; if (!p || p.geloescht || !darf('tuer', 'schreiben')) continue;
    const e = elementeVon(p), erstes = e?.ids[0] ? sicht.tuer?.[e.ids[0]] : undefined; if (!e?.plan || !erstes) continue;
    const w = textRueckfluss(e.plan.langtext, String(p.werte.langtext ?? ''), erstes.werte) ?? {}, frei = freitextRueckfluss(e.plan.langtext, String(p.werte.langtext ?? ''));
    // je Element: die Merkmale für alle gleich, die Bemerkung je Element (jedes behält seine eigenen Zeilen)
    const je = new Map(e.ids.map((id) => { const b = frei ? bemNach(sicht.tuer![id]!.werte.bem, frei) : undefined; return [id, { ...w, ...(b === undefined ? {} : { bem: b }) }]; }));
    if (![...je.values()].some((x) => Object.keys(x).length)) continue;
    queueMicrotask(() => {
      const ersatz = new Map(e.ids.map((id) => [id, { ...sicht.tuer![id]!.werte, ...je.get(id)! }]));
      const direkt = direktElement(p), liste = sicht.tuerliste?.[String(erstes.werte.liste ?? '')];
      const z = direkt ? direktPlan({ id: direkt.id, werte: ersatz.get(direkt.id)! }, gattungVon(ersatz.get(direkt.id)!))
        : liste ? tuerPlan(liste, e.g, ersatz).find((x) => x.art === 'normal' && x.herkunft.includes(e.ids[0]!) && !x.schluessel.includes('|zub|')) : undefined;
      // derselbe Schlüssel schon an einer anderen Position dieses LV (die Ausführung gibt es dort schon): den Schlüssel lassen, das Abgleichen führt zusammen
      const schluesselFrei = z && !Object.values(sicht.lv_position ?? {}).some((q) => q.id !== p.id && !q.geloescht && q.werte.lv === p.werte.lv && q.werte.quelle === z.schluessel);
      ausfuehrenMehrere([...e.ids.filter((id) => Object.keys(je.get(id)!).length).map((id) => ({ objekt: 'tuer', art: 'aendern' as const, objektId: id, werte: je.get(id)! })),
        ...(z ? [{ objekt: 'lv_position', art: 'aendern' as const, objektId: p.id, werte: { ...(schluesselFrei ? { quelle: z.schluessel } : {}), quelle_stand: standVon(z), skizze: skizzeFuer(z, p.werte) || null } }] : [])],
      `${e.g === 'fenster' ? 'Fenster' : 'Tür'} ${e.ids.map(nr).join(', ')}: aus dem LV-Text geändert`);
    });
  }
});

/** Unter „Fotos & Dokumente“ der Position: Ansicht, Elemente, Bearbeiten. */
export function PositionElement(p: { pos: Zeile; /** mit den Schaltern „Fenster“ / „Tür“ (Reiter „Fenster & Türen“ der Eigenschaften) */ schalter?: boolean }): JSX.Element {
  const e = createMemo(() => elementeVon(p.pos));
  const name = () => (e()?.g === 'fenster' ? 'Fenster' : 'Tür');
  const schreiben = () => darf('lv_position', 'schreiben');
  const ohne = () => p.pos.werte.ohne_skizze === true;
  // „Im LV zeigen“ nimmt die Ansicht nur aus dem Ausdruck – hier bleibt sie blass stehen. Maße: Vorgabe Türen mit, Fenster ohne.
  const ansicht = (aus: boolean) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { ohne_skizze: aus ? true : null } }, aus ? 'Ansicht nicht im LV' : 'Ansicht im LV');
  const mitMass = () => p.pos.werte.skizze_mass === 'ja' || (p.pos.werte.skizze_mass !== 'nein' && !!e()?.plan?.massVorgabe);
  const mass = (an: boolean) => { const w = { skizze_mass: an ? 'ja' : 'nein' }, z = e()?.plan;
    ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { ...w, ...(z ? { skizze: skizzeFuer(z, w) || null } : {}) } }, an ? 'Ansicht mit Maßen' : 'Ansicht ohne Maße'); };
  // Schalter: an einer Position ohne Quelle, an einem direkt angehängten Element und an Positionen aus der Fenster- & Türliste (aus: aus dem LV lösen) –
  // nicht an Positionen aus Gebäudemodell oder Kosten
  const direkt = () => !!direktElement(p.pos);
  const darfSchalten = () => (!!e() || !p.pos.werte.quelle) && !istText(p.pos.werte.art) && !p.pos.werte.nachtrag && schreiben() && darf('tuer', 'schreiben');
  const schalte = (g: Gattung, an: boolean) => { if (e()) elementLoesen(p.pos); if (an) queueMicrotask(() => elementAnlegen(sicht.lv_position![p.pos.id]!, g, false)); };
  const Schalter = (q: { g: Gattung; titel: string }) => (
    <label class="pos-element-schalter"><input type="checkbox" role="switch" checked={e()?.g === q.g} disabled={!darfSchalten()} onChange={(ev) => schalte(q.g, ev.currentTarget.checked)} /> {q.titel}</label>);
  return (<>
    <Show when={p.schalter}>
      <div class="pos-element-art">
        <Schalter g="fenster" titel="Fenster" /><Schalter g="tuer" titel="Tür" />
        <span class="still-text klein-text">{e() && !direkt() ? `Die Position kommt aus der ${e()!.g === 'fenster' ? 'Fensterliste' : 'Türliste'}. Ausschalten löst sie aus dem LV: der Text bleibt, ${e()!.ids.length > 1 ? 'die Elemente bleiben' : 'das Element bleibt'} in der Liste – mit „nicht ins LV“.` : p.pos.werte.quelle && !direkt() ? 'Die Position kommt aus einer anderen Quelle (Gebäudemodell, Kosten) – hier nicht umschaltbar.' : e() ? 'Ausschalten macht wieder eine normale Position: der Text bleibt, das Element geht in den Papierkorb.' : 'Einschalten legt das Element in der Fenster- bzw. Türliste an – Text und Ansicht der Position kommen daraus.'}</span>
      </div>
    </Show>
    <Show when={e() || p.pos.werte.skizze}>
      <div class="pos-element">
        <Show when={p.pos.werte.skizze}><div class="pos-element-bild" classList={{ blass: ohne() }} title={ohne() ? 'Steht nicht im LV (nur hier zu sehen)' : undefined} innerHTML={skizzeImg(p.pos.werte.skizze)} /></Show>
        <div class="pos-element-text">
          <Show when={e()}>{(x) => <>
            <b>{direktElement(p.pos) ? `${name()} dieser Position` : x().g === 'fenster' ? 'Aus der Fensterliste' : 'Aus der Türliste'}</b>
            <Show when={x().ids.length} fallback={<span class="still-text">Das Element steht nicht mehr in der Liste.</span>}>
              {/* mehrere gleiche Elemente (Wunsch 09.12.2026): eine Zeile, ein „bearbeiten“ für alle; einzelne zum Aufklappen */}
              <Show when={x().ids.length > 1} fallback={<div class="knopf-reihe"><button type="button" class="knopf klein" title={`${name()} im ${x().g === 'fenster' ? 'Fensterbau' : 'Türbauer'} öffnen`}
                onClick={() => elementOeffnen(x().ids[0]!, x().g, x().ids)}>{nr(x().ids[0]!)} bearbeiten …</button></div>}>
                <div class="knopf-reihe"><span>{x().ids.length} gleiche {x().g === 'fenster' ? 'Fenster' : 'Türen'}: {nrListe(x().ids)}</span>
                  <button type="button" class="knopf klein" title="Die Änderung gilt für alle – Nr., Raum und Bemerkung bleiben je Element" onClick={() => elementeGemeinsamOeffnen(x().ids, x().g)}>alle bearbeiten …</button></div>
                <details class="pos-element-einzeln"><summary>einzeln bearbeiten</summary>
                  <div class="knopf-reihe"><For each={x().ids}>{(id) => <button type="button" class="knopf klein still" title={`Nur ${nr(id)} ändern – danach ist es nicht mehr gleich und wird beim Abgleichen eine eigene Position`}
                    onClick={() => elementOeffnen(id, x().g, x().ids)}>{nr(id)}</button>}</For></div></details>
              </Show>
              <span class="still-text klein-text">{direktElement(p.pos) ? `Text und Ansicht der Position folgen ${e()?.g === 'fenster' ? 'dem Fenster' : 'der Tür'}.` : `Änderungen ${e()?.g === 'fenster' ? 'am Fenster' : 'an der Tür'} kommen mit „abgleichen“ (Leiste über dem LV) in Text und Ansicht der Position.`}</span>
            </Show></>}
          </Show>
          <Show when={p.pos.werte.skizze}>
            <label class="pos-element-schalter"><input type="checkbox" checked={!ohne()} disabled={!schreiben()} onChange={(ev) => ansicht(!ev.currentTarget.checked)} /> Ansicht im LV zeigen</label>
            <label class="pos-element-schalter"><input type="checkbox" checked={mitMass()} disabled={!schreiben() || !e()?.plan?.skizzeMass} onChange={(ev) => mass(ev.currentTarget.checked)} /> mit Maßen</label>
          </Show>
        </div>
      </div>
    </Show>
  </>);
}

