// Fenster und Türen aus dem LV heraus (Wunsch 08.12.2026): eine Position, die aus der Fenster- oder Türliste kommt, zeigt unter
// „Fotos & Dokumente“ ihre Ansicht und führt mit einem Klick zum Element – voll bearbeitbar im Fensterbau bzw. Türbauer. Stehen
// mehrere Elemente in der Position (gleiche Ausführung), gibt es je Element einen Knopf. Die Ansicht lässt sich aus dem LV nehmen
// (sie kommt dann auch beim Abgleichen nicht wieder) und wieder zeigen.
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { abgleichen, quelleVon, skizzeFuer, standVon, type LvZeilePlan } from '../module/ava/lvplan';
import { gattungVon, quelleLesen, type Gattung } from '../module/ava/tueren';
import { istText } from '../kern/lvarten';
import { skizzeImg } from '../kern/druck';
import { ausfuehren, ausfuehrenMehrere, nachEigenemSchritt, sicht } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';
import { karteOeffnen } from './unterbau/kartendialog';
import { direktPlan, direktSchluessel, tuerQuelle } from './lvquelle';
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
export function elementAnlegen(pos: Zeile, g: Gattung): void {
  const projekt = String(pos.werte.projekt ?? ''); if (!projekt) return;
  ersteListe(projekt);
  const liste = gewaehlteListe(projekt); if (!liste) return;
  const id = neueKennung(), werte = { ...neueZeileVorgabe(tuerenVon(liste), g), projekt, liste, anzahl: 1 };
  const z = direktPlan({ id, werte }, g);
  ausfuehrenMehrere([{ objekt: 'tuer', art: 'anlegen', objektId: id, werte },
    { objekt: 'lv_position', art: 'aendern', objektId: pos.id, werte: { quelle: direktSchluessel(id, g), ...(z ? { quelle_stand: standVon(z), kurztext: pos.werte.kurztext || z.kurztext, langtext: z.langtext, skizze: skizzeFuer(z, pos.werte) || null } : {}), einheit: pos.werte.einheit || 'St' } }],
  `${g === 'fenster' ? 'Fenster' : 'Tür'} zur Position ${String(pos.werte.oz ?? '')}`.trim());
  elementOeffnen(id, g, [id]);
}
// Die Position folgt ihrem Element: nach jedem eigenen Schritt an einem direkt angehängten Element Text und Ansicht angleichen – mit
// derselben Regel wie beim Abgleichen aus der Liste (was im LV von Hand geändert wurde, bleibt).
nachEigenemSchritt.add(({ wieder }) => {
  const ids = new Set(wieder.filter((v) => v.objekt === 'tuer' && v.art === 'aendern').map((v) => v.objektId)); if (!ids.size) return;
  const befehle = Object.values(sicht.lv_position ?? {}).filter((p) => !p.geloescht && String(p.werte.quelle ?? '').endsWith('|element') && ids.has(String(p.werte.quelle).split('#')[0]!)).flatMap((p) => {
    const el = direktElement(p), g = el && gattungVon(el.werte), z = el && g && direktPlan(el, g); if (!z) return [];
    // die Gattung im Schlüssel folgt dem Element (aus dem Fenster kann über die Art eine Tür werden)
    const neu: Zeile['werte'] = z.schluessel !== p.werte.quelle ? { quelle: z.schluessel } : {};
    return abgleichen([{ ...z, schluessel: String(p.werte.quelle) }], [p], quelleVon(p)).aendern.map((a) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: a.id, werte: { ...a.werte, ...neu } }));
  });
  if (befehle.length) queueMicrotask(() => ausfuehrenMehrere(befehle, 'Position folgt dem Element'));
});

/** Unter „Fotos & Dokumente“ der Position: Ansicht, Elemente, Bearbeiten. */
export function PositionElement(p: { pos: Zeile }): JSX.Element {
  const e = createMemo(() => elementeVon(p.pos));
  const name = () => (e()?.g === 'fenster' ? 'Fenster' : 'Tür');
  const schreiben = () => darf('lv_position', 'schreiben');
  const ohne = () => p.pos.werte.ohne_skizze === true;
  // „Im LV zeigen“ nimmt die Ansicht nur aus dem Ausdruck – hier bleibt sie blass stehen. Maße: Vorgabe Türen mit, Fenster ohne.
  const ansicht = (aus: boolean) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { ohne_skizze: aus ? true : null } }, aus ? 'Ansicht nicht im LV' : 'Ansicht im LV');
  const mitMass = () => p.pos.werte.skizze_mass === 'ja' || (p.pos.werte.skizze_mass !== 'nein' && !!e()?.plan?.massVorgabe);
  const mass = (an: boolean) => { const w = { skizze_mass: an ? 'ja' : 'nein' }, z = e()?.plan;
    ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { ...w, ...(z ? { skizze: skizzeFuer(z, w) || null } : {}) } }, an ? 'Ansicht mit Maßen' : 'Ansicht ohne Maße'); };
  return (
    <Show when={e() || p.pos.werte.skizze} fallback={<ElementKnoepfe pos={p.pos} />}>
      <div class="pos-element">
        <Show when={p.pos.werte.skizze}><div class="pos-element-bild" classList={{ blass: ohne() }} title={ohne() ? 'Steht nicht im LV (nur hier zu sehen)' : undefined} innerHTML={skizzeImg(p.pos.werte.skizze)} /></Show>
        <div class="pos-element-text">
          <Show when={e()}>{(x) => <>
            <b>{direktElement(p.pos) ? `${name()} dieser Position` : x().g === 'fenster' ? 'Aus der Fensterliste' : 'Aus der Türliste'}</b>
            <Show when={x().ids.length} fallback={<span class="still-text">Das Element steht nicht mehr in der Liste.</span>}>
              <div class="knopf-reihe"><For each={x().ids}>{(id) => <button type="button" class="knopf klein" title={`${name()} ${nr(id)} im ${x().g === 'fenster' ? 'Fensterbau' : 'Türbauer'} öffnen – danach das LV abgleichen`}
                onClick={() => elementOeffnen(id, x().g, x().ids)}>{nr(id)} bearbeiten …</button>}</For></div>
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
  );
}

/** Knöpfe an einer freien Position (nicht aus Liste, Modell oder Katalog-Quelle): „Fenster …“ und „Tür …“ – legen das Element an und öffnen den Bauer. */
export function ElementKnoepfe(p: { pos: Zeile }): JSX.Element {
  const frei = () => !p.pos.werte.quelle && !istText(p.pos.werte.art) && !p.pos.werte.nachtrag && darf('lv_position', 'schreiben') && darf('tuer', 'schreiben');
  return (
    <Show when={frei()}>
      <div class="knopf-reihe pos-element-neu">
        <button type="button" class="knopf klein" title="Die Position wird ein Fenster: Fensterbau öffnen – Text und Ansicht kommen daraus, das Fenster steht auch in der Fensterliste" onClick={() => elementAnlegen(p.pos, 'fenster')}>Fenster …</button>
        <button type="button" class="knopf klein" title="Die Position wird eine Tür oder Haustür: Türbauer öffnen – Text und Ansicht kommen daraus, die Tür steht auch in der Türliste" onClick={() => elementAnlegen(p.pos, 'tuer')}>Tür …</button>
      </div>
    </Show>
  );
}
