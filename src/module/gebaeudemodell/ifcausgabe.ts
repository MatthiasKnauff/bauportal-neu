// Das Gebäudemodell als IFC ausgeben (Konzept: „Eine IFC-Schnittstelle für Import und Export“, „IFC wäre das Austauschformat, nicht das interne Arbeitsformat“;
// Plan-Dokument, Phase 6: „IFC-Ausgabe“, „Der Export gibt Schichten als eigene Teile aus“) – hier die reine Rechnung: was in einem Zustand
// dasteht, jedes Bauteil einmal, mit Schichten, Mengen, Zustand und der Herkunft jedes Werts. Die Datei schreibt der IFC-Dienst (ausgabe.py).
// Eine gedämmte Wand ist eine Wand: Steht der geplante Aufbau als zweites Bauteil neben dem Bestand („wird ersetzt durch“), trägt der Körper
// des Bestands den geplanten Aufbau, und je Schicht steht da, was bleibt und was neu ist. Was wirklich ersetzt wird (Fenster), steht zweimal da: Abbruch und neu.
import type { Feld, Werte } from '../../kern/modell';
import { massenmodell, type Koerperform } from '../../kern/massenmodell';
import { STUFE, type Stufe, type Zustand } from '../gebaeudewissen/aussagen';
import { koerperTeile, ohneAltesDach } from '../gebaeudewissen/anbau';
import { istGefuehrt, ohneQuelle } from '../gebaeudewissen/gefuehrt';
import type { Flaeche } from '../gebaeudewissen/raumansicht';
import { BAUTEILARTEN, bauteil as BAUTEIL, raum as RAUM } from './beipackzettel';
import { teileLesen } from './baukasten';
import { LEISTUNGSARTEN } from './wissenmodell';
import { RAUMBUCH, raumFlaeche } from './raumbuch';
import { rundAuf } from '../../kern/werttext';

/** Die Zustände der IFC-Eigenschaft „Status“ (PEnum_ElementStatus) – so kennzeichnen auch die Zeichenprogramme Neubau, Bestand und Abbruch. */
export type IfcStatus = 'NEW' | 'EXISTING' | 'DEMOLISH';
export interface IfcSchicht { material: string; dicke: number | null; lambda: number | null; gefach?: string; status: IfcStatus }
/** Woher ein Wert kommt: Titel der Eigenschaft → „B – aus Plänen oder Unterlagen übernommen · Grundriss EG“. */
type Herkunft = Record<string, string>;
export interface IfcFlaeche { teil: string; titel: string; aufbau: string; status: IfcStatus; flaeche: number | null; schichten: IfcSchicht[]; herkunft: Herkunft }
export interface IfcRaum { id: string; kennung: string; nummer: string; name: string; nameSetzen: boolean; nutzung: string; geschoss: string; status: IfcStatus; flaeche: number | null; hoehe: number | null; umfang: number | null; volumen: number | null; herkunft: Herkunft; flaechen: IfcFlaeche[] }
export interface IfcBauteil { id: string; kennung: string; name: string; /** der Name ist nicht der aus dem Plan */ nameSetzen: boolean; art: string; artTitel: string; lage: string; tragend: string; geschoss: string; status: IfcStatus; /** „bleibt“, „neu“, „entfällt“, „bleibt, neuer Aufbau“ */ zustand: string;
  menge: number | null; einheit: string; laenge: number | null; hoehe: number | null; dicke: number | null; flaeche: number | null; volumen: number | null; uwert: number | null;
  aufbau: string; vorlage: string; kostengruppe: string; schichten: IfcSchicht[]; /** die Schichten stehen so schon in der Datei, die Grundlage ist */ schichtenAusDatei: boolean; /** Mengen und Maße ebenso */ mengeAusDatei: boolean;
  herkunft: Herkunft; /** angenommener Körper, wenn es keinen Plan gibt */ form?: Koerperform; /** steht an der Stelle dieses Bauteils (Kennung) */ statt?: string }
export interface IfcModell { projekt: { name: string }; zustand: Zustand; gebaeude: { id: string; kennung: string; name: string }[]; geschosse: { id: string; kennung: string; name: string; gebaeude: string; unten: number; hoehe: number | null }[];
  wohnungen: { id: string; name: string; raeume: string[] }[]; raeume: IfcRaum[]; bauteile: IfcBauteil[]; leistungen: IfcLeistung[] }
/** Eine Leistung (herstellen, zurückbauen, Gerüst …) an dem, woran sie hängt: Bauteil, Raum – sonst das Gebäude. Preise stehen nicht dabei: Die Datei geht aus dem Haus. */
export interface IfcLeistung { an: 'bauteil' | 'raum' | 'gebaeude'; id: string; name: string; text: string }

interface Zeile { id: string; werte: Werte; beleg?: Record<string, string>; herkunft?: Record<string, string> }
/** Was die Rechnung vom Gebäudemodell einer Version braucht. */
export interface IfcQuelle {
  projekt: string;
  alle: (objekt: string) => Zeile[];
  /** Boden, Wand, Decke eines Raums im gewählten Zustand (raumansicht.ts) */
  flaechen: (raum: string) => Flaeche[];
  beleg: (id: string) => { stufe: Stufe; quelle: string; kennung?: string } | undefined;
  baustoff: (id: string) => string;
  kostengruppe: (id: string) => string;
  /** der gerechnete U-Wert des Aufbaus eines Bauteils – null, wenn er sich nicht rechnen lässt */
  uwert: (b: Zeile) => number | null;
  /** Belege der Datei, die Grundlage der Ausgabe ist (mit ihren älteren Ständen) – leer: eine neue Datei */
  grundlage: Set<string>;
}

const zahl = (w: unknown): number | null => (w === null || w === undefined || w === '' || !Number.isFinite(Number(w)) ? null : Number(w));
const text = (w: unknown): string => String(w ?? '');
const status = (zustand: unknown): IfcStatus => (zustand === 'abbruch' ? 'DEMOLISH' : zustand === 'bestand' ? 'EXISTING' : 'NEW');
const WORT: Record<IfcStatus, string> = { NEW: 'neu', EXISTING: 'bleibt', DEMOLISH: 'entfällt' };
const LEER = new Set<string>();
const EINHEITEN: Record<string, string> = { m2: 'm²', m3: 'm³', stk: 'Stück', psch: 'pauschal' };

export function ifcModell(q: IfcQuelle, z: Zustand): IfcModell {
  const heute = z === 'ursprung' || z === 'bestand', daIn = (w: Werte) => !heute || w.zustand === 'bestand' || w.zustand === 'abbruch', st = (w: Werte): IfcStatus => (heute ? 'EXISTING' : status(w.zustand));
  const schichtenJe = new Map<string, Zeile[]>();
  for (const s of q.alle('aufbau_schicht')) { const a = text(s.werte.aufbau); (schichtenJe.get(a) ?? schichtenJe.set(a, []).get(a)!).push(s); }
  const aufbauten = new Map(q.alle('aufbau').map((a) => [a.id, a]));
  /** Die Schichten eines Aufbaus; `davor`: was von einem früheren Aufbau übernommen ist, bleibt – der Rest ist neu. An den Aufbauten, die das Programm
   *  führt, trägt nur das Neue Positionen: Dort bleibt auch eine Schicht, die im Plan anders heißt. */
  const schichten = (aufbau: string, wie: IfcStatus, davor?: string): IfcSchicht[] => {
    const lies = (id: string) => (schichtenJe.get(id) ?? []).slice().sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0));
    const schluessel = (s: Zeile) => `${text(s.werte.material).trim().toLowerCase()}|${zahl(s.werte.dicke) ?? ''}`, alt = davor === undefined ? null : lies(davor).map(schluessel), gefuehrt = istGefuehrt(aufbauten.get(aufbau)?.werte.kennung);
    return lies(aufbau).map((s) => {
      const w = s.werte, i = alt?.indexOf(schluessel(s)) ?? -1; if (alt && i >= 0) alt.splice(i, 1);
      const holz = w.gefach_baustoff ? q.baustoff(text(w.gefach_baustoff)) : '';
      return { material: text(w.material) || (w.baustoff ? q.baustoff(text(w.baustoff)) : '') || 'ohne Angabe', dicke: zahl(w.dicke), lambda: zahl(w.lambda), ...(holz ? { gefach: `${holz}, ${text(w.gefach_breite)} cm alle ${text(w.gefach_abstand)} cm`.replace(/\./g, ',') } : {}),
        status: !alt ? wie : i >= 0 || (gefuehrt && !teileLesen(w.teile).length) ? 'EXISTING' : 'NEW' };
    });
  };
  const woher = (x: Zeile, felder: Feld[], nur: Set<string>): Herkunft => Object.fromEntries(felder.flatMap((f): [string, string][] => {
    if (!nur.has(f.name) || x.werte[f.name] == null || x.werte[f.name] === '') return [];
    const b = x.beleg?.[f.name] ? q.beleg(x.beleg[f.name]!) : undefined;
    return b ? [[f.titel, `${b.stufe} – ${STUFE[b.stufe]} · ${b.quelle}`]] : ohneQuelle(x, f.name) ? [[f.titel, `D – ${STUFE.D} · eigener Richtwert des Programms`]] : [];
  }));

  // Geschosse mit ihrer Höhenlage: die Unterkante, wenn sie bekannt ist – sonst gestapelt, das Erdgeschoss auf ±0
  const geschosse = q.alle('geschoss').filter((g) => daIn(g.werte)).sort((a, b) => Number(a.werte.ebene ?? 0) - Number(b.werte.ebene ?? 0));
  const unten = new Map<string, number>();
  for (const haus of new Set(geschosse.map((g) => text(g.werte.gebaeude)))) {
    const hier = geschosse.filter((g) => text(g.werte.gebaeude) === haus), hoehe = (g: Zeile) => zahl(g.werte.hoehe) ?? 0;
    let h = -hier.filter((g) => Number(g.werte.ebene ?? 0) < 0).reduce((s, g) => s + hoehe(g), 0);
    // steht auf einer Ebene heute etwas anderes als geplant (das alte Dachgeschoss, ein neues Geschoss), liegen beide auf derselben Höhe
    for (const ebene of new Set(hier.map((g) => Number(g.werte.ebene ?? 0)))) { const dort = hier.filter((g) => Number(g.werte.ebene ?? 0) === ebene); for (const g of dort) unten.set(g.id, rundAuf(zahl(g.werte.unten) ?? h, 3)); h += hoehe(dort.find((g) => g.werte.zustand !== 'abbruch') ?? dort[0]!); }
  }

  // jedes Bauteil einmal: der Bestand, an dem etwas geändert wird, mit dem Aufbau seines geplanten Nachfolgers
  const alle = q.alle('bauteil').filter((b) => !text(b.werte.kennung).startsWith(RAUMBUCH) && daIn(b.werte)), je = new Map(alle.map((b) => [b.id, b]));
  const davor = new Map<string, Zeile[]>(), danach = new Set<string>();
  if (!heute) for (const e of q.alle('beziehung').filter((x) => x.werte.art === 'ersetzt')) {
    const alt = je.get(text(e.werte.von)), neu = je.get(text(e.werte.nach)); if (!alt || !neu) continue;
    (davor.get(neu.id) ?? davor.set(neu.id, []).get(neu.id)!).push(alt); if (alt.werte.zustand !== 'abbruch') danach.add(alt.id);
  }
  const mitBeleg = new Set(['menge', 'aufbau', 'laenge', 'hoehe', 'dicke', 'flaeche', 'flaeche_brutto', 'volumen', 'lage', 'tragend', 'art', 'grenzt_an']);
  const bauteile = alle.filter((b) => !danach.has(b.id)).map((b): IfcBauteil => {
    const alt = davor.get(b.id)?.[0], bleibt = alt && alt.werte.zustand !== 'abbruch' ? alt : undefined, wer = bleibt ?? b, w = b.werte;
    const s = bleibt ? st(bleibt.werte) : st(w), a = aufbauten.get(text(w.aufbau)), ausDatei = (x: Zeile, feld: string) => q.grundlage.has(x.beleg?.[feld] ?? '');
    return {
      id: wer.id, kennung: text(wer.werte.kennung), name: text(wer.werte.name), nameSetzen: wer.herkunft?.name !== 'ifc', art: text(w.art), artTitel: BAUTEILARTEN.find((x) => x.wert === w.art)?.titel ?? 'Bauteil', lage: text(w.lage), tragend: text(w.tragend), geschoss: text(wer.werte.geschoss ?? w.geschoss),
      status: s, zustand: bleibt ? 'bleibt, neuer Aufbau' : heute ? 'Bestand' : WORT[s], menge: zahl(w.menge), einheit: text(w.einheit), laenge: zahl(w.laenge), hoehe: zahl(w.hoehe), dicke: zahl(w.dicke), flaeche: zahl(w.flaeche), volumen: zahl(w.volumen),
      uwert: q.uwert(b), aufbau: text(a?.werte.name), vorlage: text(a?.werte.vorlage), kostengruppe: w.kostengruppe ? q.kostengruppe(text(w.kostengruppe)) : '',
      schichten: a ? schichten(a.id, s, bleibt ? text(bleibt.werte.aufbau) : undefined) : [], schichtenAusDatei: !bleibt && ausDatei(b, 'aufbau'), mengeAusDatei: ausDatei(wer, 'menge') && wer.werte.menge === w.menge,
      herkunft: woher(b, BAUTEIL.felder, mitBeleg), ...(alt && !bleibt ? { statt: alt.id } : {}),
    };
  });

  // Ohne Plan: der angenommene Körper des Hauses (dasselbe Massenmodell wie in 3D), je Bauteil mit der Dicke seines Aufbaus
  const nachId = new Map(bauteile.map((b) => [b.id, b])), ohnePlan = bauteile.filter((b) => (!b.kennung || istGefuehrt(b.kennung)) && !b.statt);
  // ein Anbau steht nur neben einem Haus, das selbst angenommen ist – wo er an einem gezeichneten steht, weiß niemand
  const gezeichnet = bauteile.some((b) => b.kennung && !istGefuehrt(b.kennung) && ['aussenwand', 'dach'].includes(b.art));
  const bild = ohneAltesDach(geschosse, ohnePlan.map((b) => ({ b, werte: { kennung: b.kennung, zustand: b.status === 'DEMOLISH' ? 'abbruch' : '' } })), heute);
  const { haus, anbauten } = koerperTeile(bild.bauteile.map(({ b }) => ({ kennung: b.id, art: b.art, geschoss: b.geschoss || null, menge: b.menge ?? 0, ohneUeberstand: istGefuehrt(b.kennung), ...(je.get(b.id)?.werte.gebaeude ? { haus: text(je.get(b.id)!.werte.gebaeude) } : {}) })), (b) => nachId.get(b.kennung)!.kennung);
  const massen = massenmodell(bild.geschosse.map((g) => ({ kennung: g.id, name: text(g.werte.name), ebene: Number(g.werte.ebene ?? 0), hoehe: zahl(g.werte.hoehe) ?? 0, flaeche: zahl(g.werte.flaeche) ?? 0, haus: text(g.werte.gebaeude) })), haus, gezeichnet ? [] : anbauten);
  const dicke = (b: IfcBauteil | undefined, sonst: number) => { const d = b ? b.dicke ?? b.schichten.reduce((s, x) => s + (x.dicke ?? 0), 0) : 0; return (d > 0 ? d : sonst) / 100; };
  for (const e of massen?.elemente ?? []) {
    const b = nachId.get(e.k); if (!b) continue;
    const f = { ...e.form, d: dicke(b, ANGENOMMENE_DICKE[b.art] ?? 20), x: e.form.x, y: e.form.y };
    if (f.art === 'ring') { const decke = massen!.elemente.find((x) => x.g === e.g && x.form.art === 'decke' && x.form.dy === e.form.dy && x.form.dx === e.form.dx); f.h -= decke ? dicke(nachId.get(decke.k), ANGENOMMENE_DICKE.decke!) : 0; }   // die Wand endet unter der Decke
    b.form = f;
  }

  const zugehoerig = new Set(geschosse.map((g) => text(g.werte.gebaeude)));
  const raeume = q.alle('raum').filter((r) => daIn(r.werte)).map((r): IfcRaum => ({
    id: r.id, kennung: text(r.werte.kennung), nummer: text(r.werte.nummer), name: text(r.werte.name), nameSetzen: r.herkunft?.name !== 'ifc', nutzung: text(r.werte.nutzung), geschoss: text(r.werte.geschoss), status: st(r.werte), flaeche: zahl(r.werte.flaeche), hoehe: zahl(r.werte.hoehe), umfang: zahl(r.werte.umfang), volumen: zahl(r.werte.volumen),
    herkunft: woher(r, RAUM.felder, new Set(['flaeche', 'hoehe', 'umfang', 'volumen', 'nutzung', 'zone'])),
    flaechen: q.flaechen(r.id).map((f): IfcFlaeche => { const wie: IfcStatus = heute || f.im === 'bleibt' ? 'EXISTING' : f.im === 'neu' ? 'NEW' : 'DEMOLISH', b = f.beleg ? q.beleg(f.beleg) : undefined;
      return { teil: f.teil, titel: f.titel, aufbau: text(aufbauten.get(f.aufbau)?.werte.name), status: wie, flaeche: raumFlaeche(r.werte, f.teil), schichten: schichten(f.aufbau, wie), herkunft: b ? { Aufbau: `${b.stufe} – ${STUFE[b.stufe]} · ${b.quelle}` } : {} }; }),
  }));
  const da = new Set(raeume.map((r) => r.id));
  const gebaeude = q.alle('gebaeude').filter((g) => zugehoerig.has(g.id) || !zugehoerig.size);
  // was zu tun ist, gehört zum geplanten Zustand – an dem Körper, der dasteht: Die gedämmte Wand trägt den Rückbau und das Neue
  const steht = new Map(bauteile.map((b) => [b.id, b.id])); for (const [neu, alt] of davor) { const x = alt.find((a) => danach.has(a.id)); if (x) steht.set(neu, x.id); }
  const raumText = (id: string) => { const r = raeume.find((x) => x.id === id); return r ? [r.nummer, r.name].filter(Boolean).join(' ') : ''; };
  const leistungen = heute ? [] : q.alle('leistung').map((l): IfcLeistung => {
    const w = l.werte, orte = [...new Set([text(w.raum), ...text(w.raeume).split(',')])].filter((id) => da.has(id)), am = steht.get(text(w.bauteil)), m = zahl(w.menge), b = l.beleg?.menge ? q.beleg(l.beleg.menge) : undefined;
    const stufe = b ? b.stufe : ohneQuelle(l, 'menge') ? 'D' : '';
    return { ...(am ? { an: 'bauteil', id: am } : orte.length === 1 ? { an: 'raum', id: orte[0]! } : { an: 'gebaeude', id: gebaeude.find((g) => g.id === w.gebaeude)?.id ?? gebaeude[0]?.id ?? '' }), name: text(w.name),
      text: [m == null ? '' : `${m.toLocaleString('de-DE', { maximumFractionDigits: 2 })} ${EINHEITEN[text(w.einheit)] ?? text(w.einheit)}`.trim(), LEISTUNGSARTEN.find((o) => o.wert && o.wert === w.art)?.titel ?? '', w.kostengruppe ? `KG ${q.kostengruppe(text(w.kostengruppe))}` : '',
        orte.length > 1 ? `Räume: ${orte.map(raumText).join(', ')}` : '', stufe ? `Menge: Belegstufe ${stufe}` : ''].filter(Boolean).join(' · ') };
  });
  return {
    projekt: { name: q.projekt }, zustand: z,
    gebaeude: gebaeude.map((g) => ({ id: g.id, kennung: text(g.werte.kennung), name: text(g.werte.name) })),
    geschosse: geschosse.map((g) => ({ id: g.id, kennung: text(g.werte.kennung), name: text(g.werte.name), gebaeude: text(g.werte.gebaeude), unten: unten.get(g.id) ?? 0, hoehe: zahl(g.werte.hoehe) })),
    wohnungen: q.alle('zone').map((o) => ({ id: o.id, name: text(o.werte.name), raeume: q.alle('raum').filter((r) => r.werte.zone === o.id && da.has(r.id)).map((r) => r.id) })),
    raeume, bauteile, leistungen,
  };
}
/** Dicke des angenommenen Körpers in cm, wenn kein Aufbau sie nennt – nur für das Bild, keine Aussage über das Bauteil. */
const ANGENOMMENE_DICKE: Record<string, number> = { aussenwand: 36.5, decke: 20, bodenplatte: 25, dach: 25 };
/** Die eingelesenen Pläne einer Version: je Datei ihr neuester Stand, von dem es in dieser Version etwas gibt – mit dem Zustand, für den sie gelesen wurde.
 *  Der Beleg gehört dem Projekt: Ein Stand, der nur in einer anderen Version eingelesen ist, zählt hier nicht. `gesagt`: die Beziehungen und Aussagen der Version. */
export function plaeneVon(belege: { id: string; werte: Werte }[], gesagt: { werte: Werte }[]): { id: string; quelle: string; datum: string; zustand: string }[] {
  const zustandVon = new Map<string, string>(); for (const z of gesagt) { const b = text(z.werte.beleg); if (b && !zustandVon.has(b)) zustandVon.set(b, text(z.werte.zustand)); }
  const da = belege.filter((b) => zustandVon.has(b.id)), alt = new Set(da.flatMap((b) => [...staendeVon(b.id, belege)].filter((x) => x !== b.id)));
  return da.filter((b) => !alt.has(b.id)).map((b) => ({ id: b.id, quelle: text(b.werte.quelle), datum: text(b.werte.datum), zustand: zustandVon.get(b.id) ?? '' }));
}
/** Die Belege einer Datei und ihrer älteren Stände („löst ab“). */
export function staendeVon(beleg: string | null, belege: { id: string; werte: Werte }[]): Set<string> {
  if (!beleg) return LEER;
  const aus = new Set<string>();
  for (let b: string | null = beleg; b && !aus.has(b); b = text(belege.find((x) => x.id === b)?.werte.loest_ab) || null) aus.add(b);
  return aus;
}
