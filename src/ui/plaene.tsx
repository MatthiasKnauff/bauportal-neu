// Pläne und Planversand (wie bisher in „Pläne & Dateien“): die Pläne des Projektordners nach der Plannummerierung des Büros
// (module/dateien/planname.ts) – je Plan der neueste Index, ältere Stände auf Wunsch, CAD-Dateien dazu, Gewerk erkannt oder von Hand.
// Pläne anhaken → Versenden an die Firmen des Projekts (passendes Gewerk vorgewählt) oder Plotauftrag an einen Plotdienst – über den
// Mail-Baustein und die zentrale Versandstelle; jeder Versand steht in der Planversandliste (Objekt „planversand“).
import { alleDateienLaden } from './alledateien';
import { ordnernamenKnopf, projektordnerKnopf } from './projektordner';
import { projektPlaene } from './planliste';
import { ProjektFehlt } from './projektwahl';
import { anzahlMelden } from './ansichtanzahl';
import { For, Show, createEffect, createMemo, createSignal, on, untrack, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Feld, ObjektModell, Wert } from '../kern/modell';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { sprungAbholen } from './sprung';
import { LEER, artWeg, enthaeltDazu, erfuellt, umschalten, werteIn, type Bedingung } from '../kern/filterbedingung';
import { PLAN_EINSTELLUNG_ID, PLAN_FREIGABEN } from '../module/dateien/beipackzettel';
import { PLANVERSAND_VORLAGE, PLOT_AB_WERK, firmaPasst, ohnePlaene, planOrdner, type PlotOptionen, planStaende, planStandText, planzeile, plotText, versandplan, type Datei, type Plan, type Stand } from '../module/dateien/planname';
import { FilterLinks, Filtersuche, type FilterArt } from './baukasten/filterkaesten';
import { Rahmen, type RahmenSteuer } from './baukasten/rahmen';
import { Tabelle } from './baukasten/tabelle';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Auswahlleiste, auswahlAnlegen } from './baukasten/auswahl';
import { Kacheln } from './baukasten/kacheln';
import { handy } from './unterbau/geraet';
import { dateiBefehle } from './dateiaktionen';
import { DateiKachel, DateiKarte, vorschauAdresse } from './dateien';
import { dateiZeigen } from './baukasten/ansehen';
import { dateiZiel } from '../kern/skizze';
import { zeichnerVon } from './baukasten/skizze';
import { groesse } from './ordnerfenster';
import { gewaehltesProjekt } from './projekt';
import { mailSchreiben } from './versand';
import { ausfuehren, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { darf, ich, neueKennung } from './unterbau/api';
import { dokumenteAblegen } from './dokumentablage';
import { hinweis } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';
import { heuteIso, datumText } from '../kern/datum';
import { Mittetext } from './baukasten/leereseite';
import { projektTitel } from '../kern/werttext';
import { meineSignatur } from './versand';
import { istPlotdienst } from '../module/adressen/plotdienst';

/** Ordner, die nie Pläne enthalten (wie bisher): Fotos, Bautagebuch, Papierkorb. */
const name = (pfad: string) => pfad.split('/').pop()!;
const datum = (iso: string) => (iso ? new Date(iso).toLocaleDateString('de-DE') : '');
const zeit = (iso: string) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

const PLAENE: ObjektModell = {
  name: 'plan_liste', titel: 'Plan', titelMehrzahl: 'Pläne', anzeigeFeld: 'titel', rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'nr', titel: 'Plan-Nr.', art: 'text', inListe: true, breite: 130 }, { name: 'index', titel: 'Index', art: 'text', inListe: true, breite: 64 },
    { name: 'titel', titel: 'Titel', art: 'text', inListe: true, breite: 420 }, { name: 'geaendert', titel: 'Datum', art: 'text', inListe: true, breite: 100 },
    { name: 'gewerk', titel: 'Gewerk', art: 'text', inListe: true, breite: 190 }, { name: 'freigabe', titel: 'Geprüft', art: 'text', breite: 130 } /* als Spalte wählbar; ab Werk steht der Prüfvermerk unter dem Titel */, { name: 'versendet', titel: 'Versendet', art: 'text', inListe: true, breite: 170 },
    // Phase und Planart ab Werk als Spalten, dazu Geschoss / lfd. Nr. und Variante aus den Stellen der Plannummer (Wunsch 18.12.2026)
    { name: 'phase', titel: 'Phase', art: 'text', inListe: true, breite: 140 }, { name: 'planart', titel: 'Planart', art: 'text', inListe: true, breite: 120 },
    { name: 'geschoss', titel: 'Geschoss / lfd. Nr.', kurz: 'Geschoss', art: 'text', breite: 90 }, { name: 'variante', titel: 'Gebäudetyp / Variante', kurz: 'Variante', art: 'text', breite: 80 },
    { name: 'cad', titel: 'CAD', art: 'text', breite: 60 },
    { name: 'markiert', titel: 'Markiert', art: 'text', inListe: true, breite: 230 },   // wie bisher „📌 markiert“: wer auf dem Plan skizziert hat
    { name: 'staende', titel: 'Stände', art: 'text', inListe: true, breite: 64 },        // wie bisher ▸ n: ältere Stände dieses Plans aufklappen
  ],
};

/** Die Firmen des Projekts (wie bisher): Beteiligte, Bauzeitenplan, Anwesende im Bautagebuch, Aufträge – je mit ihren Gewerken. */
function firmenDes(projekt: string): Map<string, string[]> {
  const m = new Map<string, Set<string>>();
  const dazu = (k: unknown, g?: unknown) => {
    const id = String(k ?? ''), w = sicht.kontakt?.[id];
    if (!id || !w || w.geloescht || w.werte.art === 'person') return;
    const s = m.get(id) ?? m.set(id, new Set(String(w.werte.gewerk ?? '').split(/\s*[,;/]\s*/).filter(Boolean))).get(id)!;
    if (g) s.add(String(g));
  };
  for (const z of lebende('projekt_kontakt')) if (z.werte.projekt === projekt) dazu(z.werte.kontakt);
  for (const v of lebende('vorgang')) if (v.werte.projekt === projekt && v.werte.firma) dazu(v.werte.firma, v.werte.gewerk);
  for (const e of lebende('bericht_eintrag')) if (e.werte.projekt === projekt && e.werte.firma) dazu(e.werte.firma);
  for (const a of lebende('angebot')) if (a.werte.projekt === projekt && a.werte.beauftragt === true) dazu(a.werte.bieter, sicht.gewerk?.[String(sicht.lv?.[String(a.werte.lv)]?.werte.gewerk ?? '')]?.werte.name);
  return new Map([...m].map(([k, s]) => [k, [...s]]));
}

/** Ausführung eines Plotauftrags als Felder (Baustein Feld: wenige Optionen erscheinen als Knöpfe) – wie bisher. */
const PLOT_FELDER: Feld[] = [
  { name: 'saetze', titel: 'Sätze', art: 'zahl', kartenBreite: 2 },
  { name: 'farbe', titel: 'Druck', art: 'auswahl', optionen: [{ wert: 'farbe', titel: 'Farbe' }, { wert: 'sw', titel: 'Schwarz-weiß' }] },
  { name: 'foto', titel: 'Fotodruck', art: 'ja_nein' }, { name: 'gefaltet', titel: 'Gefaltet', art: 'ja_nein' }, { name: 'gelocht', titel: 'Gelocht', art: 'ja_nein' },
  { name: 'lieferung', titel: 'Lieferung', art: 'auswahl', optionen: [{ wert: 'abholen', titel: 'Wir holen ab' }, { wert: 'baustelle', titel: 'An die Baustelle' }, { wert: 'buero', titel: 'Ins Büro' }] },
  { name: 'adresse', titel: 'Adresse der Baustelle', art: 'text' },
  { name: 'hinweis', titel: 'Hinweis an den Plotdienst', art: 'langtext' },
];

/** Planübergabe aus der Planversandliste (Wunsch 14.12.2026, vorher „+ Planversand“ mit leerem Formular): der Mail-Baustein mit den
 *  Firmen des Projekts (keine vorab angehakt), freien Adressen und Dateien aus dem Projektordner oder vom Rechner – der Eintrag in
 *  der Planversandliste entsteht im selben Schritt, mit den gewählten Dateien. */
export function planuebergabe(projekt: string): void {
  const pr = sicht.projekt?.[projekt]; if (!pr) return;
  const v = sicht.plan_einstellung?.[PLAN_EINSTELLUNG_ID]?.werte, bv = String(pr.werte.name ?? pr.werte.nummer ?? '');
  const fuellen = (t: string, liste: string) => t.replaceAll('{planliste}', liste).replaceAll('{bauvorhaben}', bv).replaceAll('{projekt}', projektTitel(pr.werte)).replaceAll('{signatur}', meineSignatur());
  const betreff = String(v?.betreff || PLANVERSAND_VORLAGE.betreff), text = String(v?.text || PLANVERSAND_VORLAGE.text);
  mailSchreiben({ titel: 'Planübergabe', projekt, ids: [...firmenDes(projekt).keys()], vorab: [], dateien: true,
    betreff: fuellen(betreff, ''), text: fuellen(text, '(siehe Anhang)'), quelle: (k) => `planversand|${k}`,
    dazu: (an, dateien) => [{ objekt: 'planversand', art: 'anlegen', objektId: neueKennung(), werte: { projekt, datum: heuteIso(), art: 'plaene', von: ich().id,
      empfaenger: an.map((k) => String(sicht.kontakt?.[k]?.werte.name ?? '')).filter(Boolean).join(', ') || 'eigene Adressen',
      betreff: fuellen(betreff, '').slice(0, 300), plaene: dateien.join('\n'), dateien: dateien.join('\n') } }] });
}

export function PlaeneAnsicht(): JSX.Element {
  const projekt = gewaehltesProjekt;
  const { daten, stoerung, laden, standText } = alleDateienLaden<{ dateien: Datei[]; abgeschnitten: boolean; stand?: string }>(() => projekt()?.id);
  const [bed, setBed] = createSignal<Bedingung>(LEER);
  const [suche, setSuche] = createSignal('');
  const [gewaehlt, setGewaehlt] = createSignal<string | null>(null);
  const [aeltere, setAeltere] = createSignal(holen('plaene.aeltere', false));
  const [offen, setOffen] = createSignal<Set<string>>(new Set());   // je Plan die älteren Stände aufgeklappt (wie bisher ▸ n)
  const [mitCad, setMitCad] = createSignal(false);
  const auswahl = auswahlAnlegen();
  let rahmen!: RahmenSteuer;
  createEffect(on(() => [projekt()?.id, projekt()?.werte.ordner], () => { setGewaehlt(null); setBed(LEER); auswahl.leeren(); void laden(); }));
  const { E, zuordnung, pp, ausEigen, aus, plaene, planordner } = projektPlaene(() => projekt()?.id, () => daten()?.dateien ?? []);
  createEffect(() => { if (daten()) anzahlMelden('dateien.plaene', plaene().length); });   // „Pläne 42“ links wie bisher
  // Stand der Pläne für „Pläne nicht versendet“ (wie bisher bei jeder Einlesung gemerkt) – nur wenn er sich geändert hat, ohne Rückgängig-Schritt
  createEffect(() => {
    const d = daten(), p = projekt(); if (!d || d.abgeschnitten || !p || !darf('plan_projekt', 'schreiben')) return;
    const text = planStandText(planStaende(plaene())), alt = untrack(pp);
    if (alt?.werte.plaene === text) return;
    ausfuehren(alt ? { objekt: 'plan_projekt', art: 'aendern', objektId: alt.id, werte: { plaene: text } } : { objekt: 'plan_projekt', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.id, plaene: text } }, 'Stand der Pläne', true);
  });
  // versendet: je PDF (Dateiname) wann und an wen – aus der Planversandliste
  const versand = createMemo(() => {
    const m = new Map<string, { datum: string; an: string }[]>();
    for (const v of [...lebendeMit('planversand', 'projekt', projekt()?.id)].sort((a, b) => String(b.werte.datum ?? '').localeCompare(String(a.werte.datum ?? ''))))
      for (const n of String(v.werte.dateien ?? '').split('\n').filter(Boolean)) m.set(n, [...(m.get(n) ?? []), { datum: String(v.werte.datum ?? ''), an: String(v.werte.empfaenger ?? '') }]);
    return m;
  });
  const versendet = (s: Stand) => (s.pdf ? versand().get(name(s.pdf.pfad)) ?? [] : []);
  // markiert (Protokoll der Markierungen, wie bisher in der Planliste): je PDF die Striche der Skizze – wer, wie viele, zuletzt wann
  const striche = createMemo(() => {
    const m = new Map<string, { werte: Record<string, unknown> }[]>();
    for (const z of lebende('skizzenstrich')) if (z.werte.projekt === projekt()?.id) { const k = String(z.werte.ziel ?? ''); m.set(k, [...(m.get(k) ?? []), z]); }
    return m;
  });
  const markiert = (s: Stand) => (s.pdf ? zeichnerVon(striche().get(dateiZiel(s.pdf.pfad)) ?? []) : []);
  /** wie bisher „✍ unterschrieben“ statt „📌 markiert“: auf dem Plan liegt eine Unterschrift (Bild mit Name und Datum) */
  const unterschrieben = (s: Stand) => !!s.pdf && (striche().get(dateiZiel(s.pdf.pfad)) ?? []).some((z) => z.werte.form === 'bild' && !!z.werte.text);
  // je Plan der neueste Stand mit PDF; „ältere Stände zeigen“: jede weitere Zeile darunter
  type Z = { id: string; p: Plan; s: Stand; alt: boolean };
  const alleZeilen = createMemo((): Z[] => plaene().flatMap((p) => {
    const mit = p.staende.filter((s) => s.pdf);
    return mit.map((s, i) => ({ id: `${p.key}#${s.index}`, p, s, alt: i > 0 })).filter((z) => !z.alt || aeltere() || offen().has(p.key));
  }));
  const nachId = createMemo(() => new Map(alleZeilen().map((z) => [z.id, z])));
  const werteVon = (z: Z, art: string): string[] => art === 'gewerk' ? [z.p.gewerk || 'ohne Gewerk']
    : art === 'phase' ? [z.p.frei ? 'ohne Plannummer' : [z.p.phase, z.p.phaseName].filter(Boolean).join(' ') || '–']
      : art === 'planart' ? (z.p.planartName ? [z.p.planartName] : [])
        : art === 'versand' ? [versendet(z.s).length ? 'versendet' : 'noch nicht versendet']
        : art === 'markiert' ? [markiert(z.s).length ? 'markiert' : 'nicht markiert']
          : art === 'index' ? (z.p.frei ? [] : [z.s.index ? 'mit Index' : 'ohne Index']) : [];
  const TITEL: Record<string, string> = { gewerk: 'Gewerk', phase: 'Phase', planart: 'Planart', versand: 'Versand', markiert: 'Markiert', index: 'Index' };
  const arten = createMemo((): FilterArt[] => [...Object.entries(TITEL).map(([k, t]) => ({ key: k, titel: t, werte: (id: string) => { const z = nachId().get(id); return z ? werteVon(z, k) : []; } })),
    // feste Filter aus dem Spaltenkopf
    ...PLAENE.felder.map((f) => ({ key: `f:${f.name}`, titel: f.titel, werte: (id: string) => { const z = nachId().get(id); return z ? [spalteWert(z, f.name)] : []; } }))]);
  // Filter im Spaltenkopf (wie in jeder Tabelle): „enthält“ je Spalte, Enter macht ihn fest (links in den Filtern)
  const [spaltenText, setSpaltenText] = createSignal<Record<string, string>>({});
  const spalteWert = (z: Z, f: string) => String(zeileVon(z).werte[f] ?? '');
  const wirksam = () => Object.entries(spaltenText()).reduce((b, [f, t]) => (t.trim() ? enthaeltDazu(b, `f:${f}`, t) : b), bed());
  const passt = (z: Z, b: Bedingung) => {
    if (b.gruppen.length && !erfuellt(b, (k) => (k.startsWith('f:') ? [spalteWert(z, k.slice(2))] : werteVon(z, k)))) return false;
    const t = `${z.p.kennung} ${z.p.nr} ${z.p.titel} ${z.p.gewerk} ${z.p.phaseName} ${z.p.planartName} ${z.s.pdf ? name(z.s.pdf.pfad) : ''}`.toLowerCase();
    return suche().toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w));
  };
  const treffer = createMemo(() => alleZeilen().filter((z) => passt(z, wirksam())));
  const zahl = (art: string, wert: string) => { const b = artWeg(bed(), art); return alleZeilen().filter((z) => passt(z, b) && werteVon(z, art).includes(wert)).length; };
  const abschnitte = createMemo(() => Object.entries(TITEL).map(([k, t]) => ({ titel: t,
    eintraege: [...new Set(alleZeilen().flatMap((z) => werteVon(z, k)))].sort((a, b) => a.localeCompare(b, 'de', { numeric: true })).map((w) => ({ id: `${k}:${w}`, titel: w, anzahl: zahl(k, w) })) })));
  function zeileVon(z: Z): Zeile { const v = versendet(z.s)[0]; return { id: z.id, geloescht: false, werte: {
    nr: z.p.frei ? '' : [z.p.kennung, z.p.nr].filter(Boolean).join(' '), index: z.p.frei ? '' : z.s.index || '–', titel: z.alt ? `älterer Stand · ${z.p.titel}` : z.p.titel,
    geaendert: datum(z.s.pdf!.geaendert), gewerk: z.p.gewerk || 'ohne Gewerk', freigabe: z.p.frei ? '' : freigabeText(z.p, z.s.index), versendet: v ? `✓ ${datumText(v.datum)} ${v.an}` : '', phase: [z.p.phase, z.p.phaseName].filter(Boolean).join(' '),
    planart: z.p.planartName, geschoss: z.p.geschoss || z.p.lfd, variante: z.p.variante, cad: z.s.cad.length ? String(z.s.cad.length) : '',
    markiert: markiert(z.s).map((x) => x.name).join(', '), staende: z.alt ? 'älterer Stand' : String(Math.max(0, z.p.staende.filter((s) => s.pdf).length - 1) || '') } }; }
  const zeilen = createMemo((): Zeile[] => treffer().map(zeileVon));
  /** die PDFs der gewählten Pläne (Stand der Zeile) – für Löschen, Kopieren, Verschieben */
  const pdfPfade = (ids: string[]) => ids.flatMap((id) => { const x = nachId().get(id); return x?.s.pdf ? [x.s.pdf.pfad] : []; });
  // Sprung auf einen Plan (Pfad seines PDFs, z. B. wer als Eingeladene:r den Plan verlässt, 18.12.2026): die Zeile wählen, sobald die Liste da ist
  createEffect(() => { if (!alleZeilen().length) return; const s = sprungAbholen('plan_liste'); if (!s) return;
    const z = untrack(alleZeilen).find((x) => x.s.pdf?.pfad === s.id); if (z) { setGewaehlt(z.id); if (!s.still) queueMicrotask(() => rahmen.detailsZeigen()); } });
  // Dateien auf einen Plan ziehen (wie bisher): abgelegt wird über den Ablegen-Dialog, vorgeschlagen ist der Ordner dieses Plans
  const aufPlan = (z: Zeile, f: File[]) => {
    if (!darf('dokument', 'schreiben')) { hinweis('Zum Ablegen fehlt dir das Recht.', { art: 'fehler' }); return; }
    const x = alleZeilen().find((y) => y.id === z.id), pdf = x?.s.pdf ?? x?.p.staende.find((s) => s.pdf)?.pdf;
    dokumenteAblegen(f, pdf ? { ordner: pdf.pfad.split('/').slice(0, -1).join('/') } : {});
  };
  // Zellen wie bisher (03.12.2026: wie im alten Portal, mit der Filterzeile des neuen): Titel mit Planart, Datei (Größe, Datum, Kopien)
  // und CAD darunter; Gewerk zum Wählen oder Eintippen mit dem Grund darunter; Versand mit Empfänger:in; je Plan die älteren Stände (▸ n)
  const oeffnen = (d: Datei) => dateiZeigen([{ name: name(d.pfad), url: adresse(d.pfad), laden: adresse(d.pfad, true), skizze: { projekt: projekt()!.id, ziel: dateiZiel(d.pfad) } }], name(d.pfad));
  const quelleText = (q: string) => (q === 'zugeordnet' ? 'von Hand zugeordnet' : q ? `erkannt: ${q}` : 'nicht erkannt');
  const zelle = (f: { name: string }, z: Zeile): JSX.Element | undefined => {
    const x = nachId().get(z.id);
    if (!x) return undefined;
    if (f.name === 'index') return x.p.frei ? <span /> : <span class="pl-idx" classList={{ ohne: !x.s.index }} title={x.s.index ? `Index ${x.s.index}` : 'Ursprungsplan (ohne Index)'}>{x.s.index || '–'}</span>;
    if (f.name === 'titel') return <div class="pl-zelle">
      <b>{x.p.titel}</b><Show when={!x.p.frei && freigabeText(x.p, x.s.index)}>{(t) => <span class="pille" classList={{ gut: !t().startsWith('✗'), rot: t().startsWith('✗') }} title="Prüfvermerk des Büros zu diesem Stand"> geprüft {t()}</span>}</Show>
      <small class="still-text">{x.p.frei ? `📁 ${x.s.pdf ? x.s.pdf.pfad.split('/').slice(0, -1).join('/') || 'Projektordner' : 'Projektordner'}`
        : [x.p.kennungName, x.p.phaseName || (x.p.phase ? `Phase ${x.p.phase}` : ''), x.p.variante && x.p.variante !== '1' ? `Variante/Typ ${x.p.variante}` : '', [x.p.planartName, x.p.geschoss].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</small>
      <Show when={x.s.pdf}>{(d) => <small><a href={adresse(d().pfad)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); oeffnen(d()); }}>{name(d().pfad)}</a>
        <span class="still-text"> · {groesse(d().groesse)} · {datum(d().geaendert)}{x.s.kopien ? ` · ${x.s.kopien} weitere ${x.s.kopien === 1 ? 'Kopie' : 'Kopien'}` : ''}</span></small>}</Show>
      <Show when={x.s.cad.length}><small class="still-text">CAD: <For each={x.s.cad}>{(c, i) => <>{i() ? ', ' : ''}<a href={adresse(c.pfad, true)} download={name(c.pfad)} onClick={(e) => e.stopPropagation()} title={name(c.pfad)}>{name(c.pfad).split('.').pop()!.toUpperCase()}</a></>}</For></small></Show>
    </div>;
    if (f.name === 'gewerk') return <div class="pl-zelle" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Auswahlliste titel="Gewerk" voll platzhalter="Gewerk wählen oder eintippen" optionen={[{ wert: '', titel: 'erkennen (Kennung, Stichwort)' }, ...gewerkWahl()]} gesperrt={!darf('plan_gewerk', 'schreiben')}
        wert={zuordnung()[x.p.key] ?? (x.p.gewerk || null)} onWert={(w) => gewerkSetzen(x.p, w)} neu={{ titel: 'als Gewerk nehmen', tun: (t) => gewerkSetzen(x.p, t.trim()) }} />
      <small class="still-text">{quelleText(x.p.gewerkQuelle)}</small>
    </div>;
    if (f.name === 'markiert') {
      const m = markiert(x.s); if (!m.length) return <span class="still-text">–</span>;
      const n = m.reduce((a, y) => a + y.anzahl, 0), z = m.reduce((a, y) => (y.zuletzt > a.zuletzt ? y : a)), us = unterschrieben(x.s);
      return <span class="pl-mark" classList={{ us }} title={`${n} ${n === 1 ? 'Markierung' : 'Markierungen'} · zuletzt ${zeit(z.zuletzt)} · von ${z.name}\n${m.map((y) => `${y.name}: ${y.anzahl}`).join(', ')}`}>{us ? '✍ unterschrieben' : '📌 markiert'} · {datumText(z.zuletzt)} · {z.name}</span>;
    }
    if (f.name === 'nr') return x.p.frei ? <span class="still-text">ohne Nr.</span> : <span>{x.p.kennung ? <span class="pille">{x.p.kennung}</span> : null} <b>{x.p.nr}</b></span>;
    if (f.name === 'versendet') { const v = versendet(x.s); return v.length ? <div class="pl-zelle gut-text" title={v.map((y) => `${datumText(y.datum)} an ${y.an}`).join('\n')}><span>✓ {datumText(v[0]!.datum)}</span><small>{v[0]!.an}{v.length > 1 ? ` (+${v.length - 1})` : ''}</small></div> : <small class="still-text">noch nicht versendet</small>; }
    if (f.name === 'staende') { const n = x.p.staende.filter((st) => st.pdf).length - 1; return x.alt ? <span class="still-text">älterer Stand</span> : n > 0
      ? <button type="button" class="knopf mini still pl-staende-knopf" aria-expanded={offen().has(x.p.key)} title={`${n} ältere ${n === 1 ? 'Stand' : 'Stände'} ${offen().has(x.p.key) ? 'zuklappen' : 'zeigen'}`}
        onClick={(e) => { e.stopPropagation(); const o = new Set(offen()); if (o.has(x.p.key)) o.delete(x.p.key); else o.add(x.p.key); setOffen(o); }}>{offen().has(x.p.key) ? '▾' : '▸'} {n}</button> : <span />; }
    return undefined;
  };
  const gewaehlte = () => alleZeilen().filter((z) => auswahl.hat(z.id));
  const groesseGesamt = () => gewaehlte().reduce((s, z) => s + (z.s.pdf?.groesse ?? 0) + (mitCad() ? z.s.cad.reduce((t, c) => t + c.groesse, 0) : 0), 0);
  const cadZahl = () => gewaehlte().filter((z) => z.s.cad.length).length;

  // Gewerk von Hand (wie bisher „zugeordnet“): leer = wieder erkennen
  // Planfreigabe je Plan und Index (08.12.2026): Prüfvermerk mit Tag und Person; „–“ nimmt ihn zurück
  const freigabeVon = (p: Plan, index: string) => lebende('plan_freigabe').find((f) => f.werte.projekt === projekt()!.id && f.werte.plan === p.key && String(f.werte.index ?? '') === index);
  const freigabeText = (p: Plan, index: string) => { const f = freigabeVon(p, index), a = PLAN_FREIGABEN.find((x) => x.wert === f?.werte.stand);
    return f && a ? `${a.kurz} ${datumText(f.werte.am)}${f.werte.von ? ` ${String(sicht.benutzer?.[String(f.werte.von)]?.werte.name ?? '')}` : ''}` : ''; };
  const freigabeSetzen = (p: Plan, index: string, stand: string) => { const da = freigabeVon(p, index), w = { stand, am: heuteIso(), von: ich().id };
    if (da) ausfuehren(stand ? { objekt: 'plan_freigabe', art: 'aendern', objektId: da.id, werte: w } : { objekt: 'plan_freigabe', art: 'loeschen', objektId: da.id }, `Prüfvermerk: ${p.titel}`);
    else if (stand) ausfuehren({ objekt: 'plan_freigabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt()!.id, plan: p.key, index, ...w } }, `Prüfvermerk: ${p.titel}`); };
  const gewerkSetzen = (p: Plan, g: string) => {
    const da = lebende('plan_gewerk').find((z) => z.werte.projekt === projekt()!.id && z.werte.plan === p.key);
    if (da) ausfuehren(g ? { objekt: 'plan_gewerk', art: 'aendern', objektId: da.id, werte: { gewerk: g } } : { objekt: 'plan_gewerk', art: 'loeschen', objektId: da.id }, `Gewerk: ${p.titel}`);
    else if (g) ausfuehren({ objekt: 'plan_gewerk', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt()!.id, plan: p.key, gewerk: g } }, `Gewerk: ${p.titel}`);
  };
  const gewerkWahl = createMemo(() => [...new Set([...Object.keys(E().stichworte), ...Object.values(E().kennungen), ...[...firmenDes(projekt()?.id ?? '').values()].flat()].filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'de')).map((g) => ({ wert: g, titel: g })));

  // Versand über den Mail-Baustein: Anhänge im Original aus dem Projektordner, Planliste im Text, Eintrag in der Planversandliste im selben Schritt
  const bauvorhaben = () => String(projekt()?.werte.name ?? projekt()?.werte.nummer ?? '');
  const fuellen = (t: string, liste: string) => t.replaceAll('{planliste}', liste).replaceAll('{bauvorhaben}', bauvorhaben())
    .replaceAll('{projekt}', projektTitel(projekt()?.werte)).replaceAll('{signatur}', meineSignatur());
  // Ordnerwahl (wie bisher): angehakt = die Planliste liest dort; ab Werk ohne Fotos und Bautagebuch
  const [ordnerWahl, setOrdnerWahl] = createSignal<string[] | null>(null);
  // ab Werk nur der Planordner angehakt (Wunsch 14.12.2026) – die Ordner darüber bleiben offen, sonst wäre er mit ausgeschlossen
  const ordnerOeffnen = () => setOrdnerWahl(ausEigen() ? aus() : planOrdner(daten()?.dateien ?? []).map((o) => o.pfad)
    .filter((o) => ohnePlaene(o, false, [], planordner()) && !planordner().startsWith(`${o}/`)).filter((o, _i, l) => !l.some((x) => o.startsWith(`${x}/`))));
  const ordnerSpeichern = (liste: string[] | null) => {
    const p = projekt()!, alt = pp(), werte = { aus_eigen: liste !== null, aus: (liste ?? []).join('\n') };
    ausfuehren(alt ? { objekt: 'plan_projekt', art: 'aendern', objektId: alt.id, werte } : { objekt: 'plan_projekt', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.id, ...werte } }, 'Ordner der Planliste');
    setOrdnerWahl(null);
  };
  // Plotauftrag (wie bisher): erst die Ausführung als Knöpfe wählen – das Gerät merkt sie sich –, dann das Anschreiben
  const [plotFenster, setPlotFenster] = createSignal(false);
  const [plot, setPlot] = createSignal<PlotOptionen>({ ...PLOT_AB_WERK, ...holen<Partial<PlotOptionen>>('plaene.plot', {}) });
  const plotFeld = (name: keyof PlotOptionen, w: unknown) => setPlot({ ...plot(), [name]: name === 'saetze' ? Math.max(1, Number(w) || 1) : ['foto', 'gefaltet', 'gelocht'].includes(name) ? w === true : String(w ?? '') });
  const senden = (art: 'plaene' | 'plot', ok = false) => {
    if (art === 'plot' && !ok) { setPlotFenster(true); return; }
    if (art === 'plot') { merken('plaene.plot', plot()); setPlotFenster(false); }
    const g = gewaehlte(), pr = projekt()!;
    if (!g.length) return;
    if (groesseGesamt() > E().maxMb * 1024 * 1024) { hinweis(`Die Anhänge sind größer als ${E().maxMb} MB – bitte weniger Pläne auf einmal${mitCad() ? ' oder ohne CAD-Dateien' : ''} senden.`, { art: 'fehler' }); return; }
    const cad = art === 'plaene' && mitCad(), vp = g.map((z) => versandplan(z.p, z.s, cad)), liste = vp.map(planzeile).join('\n');
    const anhaenge = g.flatMap((z) => [z.s.pdf!, ...(cad ? z.s.cad : [])]).map((d) => ({ titel: name(d.pfad), anhang: { art: 'datei' as const, projekt: pr.id, pfad: d.pfad } }));
    const firmen = firmenDes(pr.id);
    const plotdienste = lebende('kontakt').filter((k) => istPlotdienst(k.werte));
    if (art === 'plot' && !plotdienste.length) { hinweis('Noch kein Plotdienst: in den Adressen einen Kontakt mit der Art oder dem Gewerk „Plotdienst“ anlegen.', { art: 'fehler' }); return; }
    const ids = art === 'plot' ? plotdienste.map((k) => k.id) : [...firmen.keys()];
    const vorab = art === 'plot' ? ids.slice(0, 1) : ids.filter((k) => g.some((z) => firmaPasst(z.p.gewerk, firmen.get(k) ?? [])));
    const v = sicht.plan_einstellung?.[PLAN_EINSTELLUNG_ID]?.werte;
    const t = art === 'plot' ? { betreff: `Plotauftrag ${bauvorhaben()}`, text: plotText(plot(), bauvorhaben()) }
      : { betreff: String(v?.betreff || PLANVERSAND_VORLAGE.betreff), text: String(v?.text || PLANVERSAND_VORLAGE.text) };
    const n = `${g.length} ${g.length === 1 ? 'Plan' : 'Pläne'}`;
    mailSchreiben({ titel: art === 'plot' ? `Plotauftrag – ${n}` : `Pläne versenden – ${n}`, projekt: pr.id, ids, vorab, anhaenge,
      betreff: fuellen(t.betreff, liste), text: fuellen(t.text, liste), quelle: (k) => `planversand|${k}`,
      dazu: (an) => [{ objekt: 'planversand', art: 'anlegen', objektId: neueKennung(), werte: { projekt: pr.id, datum: heuteIso(), art, von: ich().id,
        empfaenger: an.map((k) => String(sicht.kontakt?.[k]?.werte.name ?? '')).filter(Boolean).join(', ') || 'eigene Adressen',
        betreff: fuellen(t.betreff, liste).slice(0, 300), plaene: liste, dateien: vp.flatMap((x) => [x.name, ...x.cad]).join('\n') } }] });
    auswahl.leeren();
  };

  /** ein Feld des Plotauftrags (Baustein Feld) – ohne eigene Überschrift, die steht über der Gruppe */
  const plotEingabe = (name: keyof PlotOptionen, ohneBeschriftung = false) => { const f = PLOT_FELDER.find((x) => x.name === name)!;
    return <div class={`pl-plot-feld pl-plot-${name}`}><FeldEingabe feld={f} wert={plot()[name] as Wert} ohneBeschriftung={ohneBeschriftung} onWert={(w) => plotFeld(name, w)} /></div>; };
  const z = createMemo(() => nachId().get(gewaehlt() ?? ''));
  const adresse = (pfad: string, l = false) => `/api/ablage/datei?projekt=${projekt()!.id}&pfad=${encodeURIComponent(pfad)}${l ? '&laden=1' : ''}`;
  return (
    <Show when={projekt()} fallback={<Rahmen schluessel="dateien.plaene" inhalt={<ProjektFehlt />} />}>
      <Rahmen schluessel="dateien.plaene" steuer={(x) => (rahmen = x)}
        knoepfe={[
          { titel: 'Versenden …', zeichen: 'senden', gruppe: 'Versand', haupt: true, gesperrt: !auswahl.anzahl() || !darf('nachricht', 'schreiben'), tun: () => senden('plaene') },
          { titel: 'Plotauftrag …', zeichen: 'drucken', gruppe: 'Versand', gesperrt: !auswahl.anzahl() || !darf('nachricht', 'schreiben'), tun: () => senden('plot') },
          { titel: 'Ältere Stände', zeichen: 'version', gruppe: 'Ansicht', an: aeltere(), tun: () => { setAeltere(!aeltere()); merken('plaene.aeltere', aeltere()); } },
          { titel: 'Neu einlesen', zeichen: 'aktualisieren', gruppe: 'Ansicht', tun: () => void laden(true) },
          { titel: `Ordner …${ausEigen() && aus().length ? ` (${aus().length} aus)` : ''}`, zeichen: 'dateien', gruppe: 'Ansicht', gesperrt: !daten(), tun: ordnerOeffnen },
          ...projektordnerKnopf(projekt()?.id), ...ordnernamenKnopf(projekt()?.id),
        ]}
        menueMitte={<>
          <Filtersuche text={suche()} onText={setSuche} arten={arten()} ids={() => alleZeilen().map((x) => x.id)} onNehmen={(k, w, nicht) => setBed(umschalten(bed(), k, w, nicht))} onWeiter={() => undefined}
            platzhalter="Pläne durchsuchen und filtern (Nummer, Titel, Gewerk)" name="Pläne durchsuchen" />
          <span class="zaehler">{daten() ? `${treffer().length === alleZeilen().length ? alleZeilen().length : `${treffer().length} von ${alleZeilen().length}`} ${alleZeilen().length === 1 ? 'Plan' : 'Pläne'}${daten()!.abgeschnitten ? ' – sehr viele Dateien, Suche nicht vollständig (unter „Ordner …“ große Ordner abwählen)' : ''}${standText()}` : ''}</span>
        </>}
        baumTitel="Filter"
        baum={<><FilterLinks bedingung={bed()} arten={arten()} onAendern={setBed} abschnitte={abschnitte()} /></>}
        inhalt={
          <Show when={!stoerung()} fallback={<Mittetext text={stoerung()} />}>
            <Show when={daten()} fallback={<Mittetext text="Der Projektordner wird gelesen …" />}>
              <div class="pl-liste">
                {/* Filter-Knöpfe (Wunsch 18.12.2026): Phase und Planart mit Anzahl – dieselbe Filterbedingung wie links */}
                <div class="al-leiste pl-knoepfe"><For each={(['phase', 'planart'] as const).flatMap((k) => abschnitte().find((a) => a.titel === TITEL[k])?.eintraege.map((e) => ({ k, ...e })) ?? [])}>{(e) => {
                  const w = e.id.slice(e.k.length + 1);
                  return <button type="button" class="chip" classList={{ aktiv: werteIn(bed(), e.k).includes(w) }} title={`${TITEL[e.k]}: ${w}`} onClick={() => setBed(umschalten(bed(), e.k, w))}>{w} <small>{e.anzahl}</small></button>; }}</For></div>
<Show when={!handy()} fallback={
                  // am Handy (Entscheidung 18.12.2026): Zeilen mit Vorschaubild der ersten Seite, Index, Nummer · Phase · Gewerk · Datum; lange tippen wählt
                  <Kacheln alsZeilen zeilen={zeilen()} gewaehlt={gewaehlt()} auswahl={auswahl} name={(z) => String(z.werte.titel)} breite={120}
                    leer={alleZeilen().length ? 'Keine Pläne zu diesen Filtern.' : 'Im Projektordner sind keine Pläne.'} onWahl={(id) => setGewaehlt(id)} onOeffnen={() => rahmen.detailsZeigen()}
                    inhalt={(z) => { const x = nachId().get(z.id)!; return <DateiKachel zeile name={x.p.titel} zeichen="PDF"
                      titel={<span><Show when={!x.p.frei && x.s.index}><span class="pl-idx">{x.s.index}</span> </Show>{x.alt ? `älterer Stand · ${x.p.titel}` : x.p.titel}</span>}
                      vorschau={x.s.pdf ? vorschauAdresse(projekt()!.id, x.s.pdf.pfad, x.s.pdf.geaendert, 160) : undefined}
                      unterzeile={[x.p.frei ? 'ohne Plannummer' : [x.p.kennung, x.p.nr].filter(Boolean).join(' '), x.p.phaseName, x.p.gewerk, x.s.pdf ? datum(x.s.pdf.geaendert) : '', markiert(x.s).length ? '📌 markiert' : '', versendet(x.s).length ? '✓ versendet' : ''].filter(Boolean).join(' · ')} />; }} />}>
                                <Tabelle zeileDateien={aufPlan} modell={PLAENE} zeilen={zeilen()} gewaehlt={gewaehlt()} reihenfolgeFest auswahl={auswahl} zelle={zelle} zeilenHoehe={84}
                  filter={spaltenText()} onFilter={(f, t) => setSpaltenText({ ...spaltenText(), [f]: t })}
                  onFilterFest={(f, t) => { if (t.trim()) setBed(enthaeltDazu(bed(), `f:${f}`, t)); setSpaltenText({ ...spaltenText(), [f]: '' }); }}
                  filterWerte={(f) => [...new Set(alleZeilen().map((z) => spalteWert(z, f.name)))]}
                  zeilenKlasse={(r) => ({ 'pl-alt': !!nachId().get(r.id)?.alt })}
                  onWahl={(id) => { setGewaehlt(id); if (id) rahmen.detailsZeigen(); }}
                  leer={alleZeilen().length ? 'Keine Pläne zu diesen Filtern.' : 'Im Projektordner sind keine Pläne nach der Plannummerierung (z. B. „A526 5.1.1.2 INDEX B Grundriss EG.pdf“) und keine PDFs.'} />
                </Show>
                <Show when={handy()}><Auswahlleiste auswahl={auswahl} reihe={() => zeilen().map((z) => z.id)} befehle={[
                  { titel: 'Versenden …', gesperrt: () => (darf('nachricht', 'schreiben') ? undefined : 'Zum Versenden fehlt dir das Recht'), tun: () => senden('plaene') },
                  ...dateiBefehle({ projekt: projekt()!.id, nachher: () => void laden(true) }).map((b) => ({ ...b, tun: (ids: string[]) => b.tun?.(pdfPfade(ids)) }))]} /></Show>
                <Show when={auswahl.anzahl()}>
                  <div class="hinweis-kasten pl-wahl">
                    <span><b>{auswahl.anzahl()} {auswahl.anzahl() === 1 ? 'Plan' : 'Pläne'} gewählt</b> · {groesse(groesseGesamt())}</span>
                    <Show when={cadZahl()}><label><input type="checkbox" checked={mitCad()} onChange={(e) => setMitCad(e.currentTarget.checked)} /> CAD-Dateien mitsenden ({cadZahl()})</label></Show>
                    <span class="reihe">
                      <button type="button" class="knopf" onClick={() => auswahl.leeren()}>Auswahl aufheben</button>
                      <button type="button" class="knopf" disabled={!darf('nachricht', 'schreiben')} onClick={() => senden('plot')}>Plotauftrag …</button>
                      <button type="button" class="knopf haupt" disabled={!darf('nachricht', 'schreiben')} onClick={() => senden('plaene')}>Versenden …</button>
                    </span>
                  </div>
                </Show>
              </div>
            </Show>
          </Show>
        }
        detailsTitel={z()?.p.titel}
        details={z() ? <div class="pl-details">
          <DateiKarte name={name(z()!.s.pdf!.pfad)} groesse={z()!.s.pdf!.groesse} geaendert={z()!.s.pdf!.geaendert} ordner={z()!.s.pdf!.pfad.split('/').slice(0, -1).join('/')}
            adresse={(l) => adresse(z()!.s.pdf!.pfad, l)} vorschau={vorschauAdresse(projekt()!.id, z()!.s.pdf!.pfad, z()!.s.pdf!.geaendert, 640)}
            onZu={() => setGewaehlt(null)} heftzwecke={rahmen.heftzweckeRechts()} skizze={{ projekt: projekt()!.id, ziel: dateiZiel(z()!.s.pdf!.pfad) }}
            info={{ projekt: projekt()!.id, pfad: z()!.s.pdf!.pfad, basis: String(projekt()!.werte.ordner ?? '') }} zusatz={<>
            <h4>Plan</h4>
            <dl class="angaben">
              <Show when={!z()!.p.frei}><dt>Plan</dt><dd>{[z()!.p.proj, z()!.p.kennung, z()!.p.nr].filter(Boolean).join(' ')}{z()!.s.index ? ` · Index ${z()!.s.index}` : ' · Ursprungsplan'}</dd>
                <dt>Phase</dt><dd>{[z()!.p.phase, z()!.p.phaseName].filter(Boolean).join(' ') || '–'}</dd>
                <dt>Planart</dt><dd>{[z()!.p.planartName, z()!.p.geschoss].filter(Boolean).join(' · ') || '–'}</dd></Show>
              <dt>Gewerk</dt><dd><Auswahlliste titel="Gewerk" optionen={[{ wert: '', titel: 'erkennen (Kennung, Stichwort)' }, ...gewerkWahl()]} gesperrt={!darf('plan_gewerk', 'schreiben')}
                wert={zuordnung()[z()!.p.key] ?? ''} onWert={(w) => gewerkSetzen(z()!.p, w)} />
                <small class="still-text">{z()!.p.gewerkQuelle || 'nicht erkannt'}</small></dd>
              <Show when={!z()!.p.frei}><dt>Geprüft</dt><dd><Auswahlliste titel="Prüfvermerk" optionen={[{ wert: '', titel: '– noch nicht geprüft' }, ...PLAN_FREIGABEN.map(({ wert, titel }) => ({ wert, titel }))]} gesperrt={!darf('plan_freigabe', 'schreiben')}
                wert={String(freigabeVon(z()!.p, z()!.s.index)?.werte.stand ?? '')} onWert={(w) => freigabeSetzen(z()!.p, z()!.s.index, w)} />
                <Show when={freigabeVon(z()!.p, z()!.s.index)}>{(f) => <><small class="still-text">{datumText(f().werte.am)}{f().werte.von ? ` · ${String(sicht.benutzer?.[String(f().werte.von)]?.werte.name ?? '')}` : ''} · gilt für {z()!.s.index ? `Index ${z()!.s.index}` : 'den Ursprungsplan'}</small>
                  <FeldEingabe feld={{ name: 'notiz', titel: 'Anmerkung', art: 'text' }} wert={f().werte.notiz ?? null} onWert={(w) => ausfuehren({ objekt: 'plan_freigabe', art: 'aendern', objektId: f().id, werte: { notiz: w } }, 'Anmerkung zum Prüfvermerk')} /></>}</Show></dd></Show>
              <Show when={z()!.s.cad.length}><dt>CAD</dt><dd>{z()!.s.cad.map((c) => name(c.pfad)).join(', ')}</dd></Show>
              <Show when={z()!.s.kopien}><dt>Kopien</dt><dd>{z()!.s.kopien} weitere Datei{z()!.s.kopien === 1 ? '' : 'en'} desselben Stands (die jüngste gilt)</dd></Show>
            </dl>
            <Show when={z()!.p.staende.filter((s) => s.pdf).length > 1}><h4>Stände</h4>
              <ul class="pl-staende"><For each={z()!.p.staende.filter((s) => s.pdf)}>{(s) => <li><b>{s.index || 'ohne Index'}</b> {datum(s.pdf!.geaendert)}{versendet(s).length ? ` · versendet ${datumText(versendet(s)[0]!.datum)}` : ''}</li>}</For></ul></Show>
            <Show when={markiert(z()!.s).length}><h4>Markiert</h4>
              <ul class="pl-staende"><For each={markiert(z()!.s)}>{(m) => <li>{m.name}: {m.anzahl} {m.anzahl === 1 ? 'Markierung' : 'Markierungen'}, zuletzt {zeit(m.zuletzt)}</li>}</For></ul></Show>
            <Show when={versendet(z()!.s).length}><h4>Versendet</h4>
              <ul class="pl-staende"><For each={versendet(z()!.s)}>{(v) => <li>{datumText(v.datum)} an {v.an}</li>}</For></ul></Show>
          </>} />
        </div> : undefined} />
      <Show when={ordnerWahl()}>{(w) =>
        <Dialog titel="Ordner der Planliste" breite={560} unter="angehakt: hier werden Pläne gelesen" onAbbrechen={() => setOrdnerWahl(null)}
          knoepfe={<><button type="button" class="knopf" disabled={!ausEigen() || !darf('plan_projekt', 'schreiben')} onClick={() => ordnerSpeichern(null)}>Ab Werk</button>
            <button type="button" class="knopf" onClick={() => setOrdnerWahl(null)}>Abbrechen</button>
            <button type="button" class="knopf haupt" disabled={!darf('plan_projekt', 'schreiben')} onClick={() => ordnerSpeichern(w())}>OK</button></>}>
          <div class="reihe"><button type="button" class="knopf klein" onClick={() => setOrdnerWahl([])}>Alle</button>
            <button type="button" class="knopf klein" onClick={() => setOrdnerWahl(planOrdner(daten()?.dateien ?? []).filter((o) => o.tiefe === 0).map((o) => o.pfad))}>Keine</button></div>
          <ul class="pl-ordner" aria-label="Ordner">
            <For each={planOrdner(daten()?.dateien ?? [])}>{(o) => { const drunter = () => w().some((x) => o.pfad.startsWith(`${x}/`)); return (
              <li style={{ 'padding-left': `calc(${o.tiefe * 18} * var(--px))` }}><label classList={{ 'still-text': drunter() }}>
                <input type="checkbox" checked={!w().includes(o.pfad) && !drunter()} disabled={drunter()}
                  onChange={(e) => setOrdnerWahl(e.currentTarget.checked ? w().filter((x) => x !== o.pfad) : [...w().filter((x) => !x.startsWith(`${o.pfad}/`)), o.pfad])} />
                {o.pfad.split('/').pop()} <span class="still-text">{o.anzahl} PDF</span></label></li>); }}</For>
          </ul>
        </Dialog>}
      </Show>
      <Show when={plotFenster()}>
        <Dialog titel="Plotauftrag" breite={520} unter={`${gewaehlte().length} ${gewaehlte().length === 1 ? 'Plan' : 'Pläne'}`} onAbbrechen={() => setPlotFenster(false)}
          knoepfe={<><button type="button" class="knopf" onClick={() => setPlotFenster(false)}>Abbrechen</button><button type="button" class="knopf haupt" onClick={() => senden('plot', true)}>Weiter zur Mail</button></>}>
          <div class="pl-plot">
            <section><h4>Ausführung</h4>
              <div class="pl-plot-reihe">{plotEingabe('saetze')}{plotEingabe('farbe')}</div>
              <div class="pl-plot-schalter">{plotEingabe('foto')}{plotEingabe('gefaltet')}{plotEingabe('gelocht')}</div></section>
            <section><h4>Lieferung</h4>{plotEingabe('lieferung', true)}<Show when={plot().lieferung === 'baustelle'}>{plotEingabe('adresse')}</Show></section>
            <section><h4>Hinweis an den Plotdienst</h4>{plotEingabe('hinweis', true)}</section>
            <p class="pl-plot-kurz">{gewaehlte().length} {gewaehlte().length === 1 ? 'Plan' : 'Pläne'} · {plot().saetze || 1} {Number(plot().saetze) === 1 ? 'Satz' : 'Sätze'} · {plot().farbe === 'sw' ? 'schwarz-weiß' : 'Farbe'}{plot().foto ? ' · Fotodruck' : ''}{plot().gefaltet ? ' · gefaltet' : ''}{plot().gelocht ? ' · gelocht' : ''}</p>
          </div>
        </Dialog>
      </Show>
    </Show>
  );
}
