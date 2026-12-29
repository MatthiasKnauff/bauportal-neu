// Wärmeschutz – der Nachweis gerechnet (wie bisher Prüfung und PDF): je Bauteil Rechenmodell aus dem Aufbau, Ergebnis der Bauphysik,
// Höchstwert nach dem Soll, Bewertung; dazu Fassung und 10-%-Regel. Dieselbe Rechnung in der Oberfläche und im Ausdruck (Druckquellen).
import { NUTZUNGEN as GEBAEUDEARTEN, bauteil as bauteilModell } from '../gebaeudemodell/beipackzettel';
import { heuteAus } from '../gebaeudewissen/darstellung';
import { belegeAusZeilen } from '../gebaeudewissen/aussagen';
import { eigeneZeilen, gespeichertes } from '../gebaeudewissen/haus';
import { datumText, heuteIso } from '../../kern/datum';
import type { DruckTabelle, Druckquelle, Hole } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { berechne, type Bauteil, type Ergebnis, type Glaser } from './physik';
import { VORHABEN, WS_ZUSTAND, ZONEN } from './beipackzettel';
import { huellflaeche, unbeheizt, wsZustand } from './huelle';
import { TYPEN, fassung, fehlt, hoechstwert, massnahmen, ohneSchichten, rechenmodell, sollVon, stufe, type Massnahme } from './regeln';
import { zahlOderNull, rund2 } from '../../kern/werttext';

type Eintrag = { id: string; werte: Werte };
/** Woher der Nachweis seine Daten nimmt – in der Oberfläche aus der Sicht, im Ausdruck aus dem Geholten. */
export interface Daten {
  bauteile: Eintrag[];                              // ws_bauteil des Nachweises
  schichten: (aufbau: string) => Werte[];           // aufbau_schicht eines Aufbaus
  baustoff: (id: unknown) => Werte | undefined;
  modellFlaeche: (aufbau: string, kennung: unknown) => number | null; // Summe der Bauteile der Hülle mit diesem Aufbau (m²)
  aufbauName: (aufbau: string) => string;
  aufbauU: (aufbau: string) => number | null;       // der U-Wert, den der Aufbau im Modell trägt: Fenster, Tür – und wo die Schichten nicht alle bekannt sind (Kellerdecke, Boden im Bestand)
}
export interface Zeile {
  id: string; kurz: string; name: string; typ: string; typTitel: string; massnahme?: Massnahme; flaeche: number | null; flaecheAusModell: boolean;
  modell: Bauteil | null; fehlt: string[]; r: Ergebnis | null; u: number | null; umax: number | null; ok: boolean | null;
  stufe: ReturnType<typeof stufe>; aufbau: string;
}
export const typTitel = (t: string) => TYPEN.find((x) => x.wert === t)?.titel ?? t;

/** Die Werte des Nachweises mit den Vorgaben (wie bisher: Änderung, ≥ 19 °C, Anlage 7). */
export const grundlagen = (n: Werte | undefined) => ({ vorhaben: String(n?.vorhaben || 'aenderung'), zone: String(n?.zone || '19'), soll: String(n?.soll || 'gm7'),
  flaecheAw: zahlOderNull(n?.flaeche_aw), antrag: String(n?.antrag_datum ?? ''), eingereicht: String(n?.eingereicht ?? '') });

type Eintraege = { id: string; werte: Werte }[];
/** Was Projekt und Gebäudemodell zu den Grundlagen schon wissen (26.12.2026): Gebäudeklasse aus dem Projekt, Gebäudeart und Baujahr vom Gebäude – sie gelten, solange am
 *  Nachweis nichts anderes steht. Bei mehreren Gebäuden ist nicht klar, welches gemeint ist: dann nichts. Ein ungefähres Baujahr ist die Baualtersklasse. */
export function vomGebaeude(d: { projekt?: Werte; gebaeude: Eintraege; angaben: Eintraege; belege: Eintraege }): Record<'nutzung' | 'gebaeudeklasse' | 'baujahr', string> {
  const g = d.gebaeude.length === 1 ? d.gebaeude[0]! : null, w = g && gespeichertes(eigeneZeilen(d.angaben.filter((a) => a.werte.gebaeude === g.id && !a.werte.traeger), belegeAusZeilen(d.belege)));
  return { gebaeudeklasse: String(d.projekt?.gebaeudeklasse ?? ''), nutzung: GEBAEUDEARTEN.find((x) => x.wert && x.wert === g?.werte.nutzung)?.titel ?? '',
    baujahr: w ? String(Number(w.eigene('baujahr')?.werte.zahl) || w.wort('baujahr') || '') : '' };
}

export function zeilen(n: Werte | undefined, d: Daten): Zeile[] {
  const g = grundlagen(n);
  return [...d.bauteile].sort((a, b) => String(a.werte.kurz ?? '').localeCompare(String(b.werte.kurz ?? ''), 'de', { numeric: true })).map((b) => {
    const w = b.werte, typ = String(w.typ || 'wand'), aufbau = String(w.aufbau ?? ''), ohne = ohneSchichten(typ);
    const modell = !ohne && aufbau ? rechenmodell(typ, d.schichten(aufbau), d.baustoff) : null;
    const offen = modell ? fehlt(modell) : [], rechnet = !!modell && modell.schichten.length > 0 && !offen.length;
    const r = rechnet ? berechne(modell!) : null;
    const u = (ohne ? zahlOderNull(w.uw) : null) ?? (aufbau ? d.aufbauU(aufbau) : null) ?? (r ? r.u.u : null);
    const umax = hoechstwert({ typ, massnahme: String(w.massnahme ?? ''), zone: String(w.zone ?? '') }, g.soll, g.zone);
    const eigen = zahlOderNull(w.flaeche), ausModell = eigen == null && !!aufbau ? d.modellFlaeche(aufbau, w.kennung) : null;
    return { id: b.id, kurz: String(w.kurz ?? ''), name: String(w.name || typTitel(typ)), typ, typTitel: typTitel(typ), massnahme: massnahmen(typ).find((m) => m.nr === w.massnahme),
      flaeche: eigen ?? ausModell, flaecheAusModell: eigen == null && ausModell != null, modell, fehlt: offen, r, u, umax,
      ok: u == null || umax == null ? null : rund2(u) <= umax + 1e-9, stufe: stufe(u, umax), aufbau };
  });
}

/** 10-%-Regel (§ 36 Satz 2 GModG): Anteil der geänderten Außenwand an der ganzen – unter 10 % gelten die Anforderungen nicht. */
export function zehnProzent(z: Zeile[], n: Werte | undefined): { geaendert: number; gesamt: number; anteil: number; gilt: boolean } | null {
  const ges = grundlagen(n).flaecheAw, aw = z.filter((x) => x.typ === 'wand').reduce((s, x) => s + (x.flaeche ?? 0), 0);
  return ges && aw ? { geaendert: aw, gesamt: ges, anteil: aw / ges, gilt: aw / ges > 0.1 } : null;
}

/** Die Knoten des Glaser-Verfahrens an den Schichtgrenzen (innen, nach jeder Schicht) – die feine Teilung dazwischen braucht nur die Rechnung. */
export const grenzen = (g: Glaser) => g.knoten.filter((k, i, a) => i === 0 || i === a.length - 1 || a[i + 1]!.schicht !== k.schicht);

// ---------- Ausdruck ----------
/** Zahl im Nachweis: deutsch mit n Nachkommastellen, fehlt sie: „–“ */
export const de = (v: number | null | undefined, n = 2) => (v == null || !Number.isFinite(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n }));
/** Ergebnis der Tauwasser-Rechnung in Worten – Karte, Liste und Ausdruck sagen dasselbe. */
export const tauwasserText = (g: Glaser): string => (!g.gilt ? 'an Erdreich nicht zu rechnen' : g.oberflaeche ? 'schon an der Oberfläche innen' : !g.tauwasser ? 'keins'
  : `${de(g.mc, 3)} kg/m², Verdunstung ${de(g.mev, 3)} kg/m² – ${g.trocknet ? 'trocknet aus' : 'trocknet nicht aus'}`);
export const tauwasserKurz = (g: Glaser): string => (!g.gilt ? '–' : g.oberflaeche ? 'Oberfläche' : g.tauwasser ? `${de(g.mc, 3)} kg/m²` : 'kein');
/** Die Bauteile des Gebäudemodells im Zustand des Nachweises: geplant wie ihre Felder, heute, was der Bestand sagt. */
export const bauteileIm = <Z extends { id: string; werte: Werte }>(n: Werte | undefined, bauteile: Z[], d: Parameters<typeof heuteAus>[2]): Z[] => (wsZustand(n) === 'bestand' ? heuteAus(bauteilModell, bauteile, d) as Z[] : bauteile);
/** Die Version des Gebäudemodells, auf deren Aufbauten der Nachweis zeigt. */
const modellVersion = (hole: Hole, e: Eintrag) => String(hole('ws_bauteil', 'version', String(e.werte.version ?? '')).map((b) => hole('aufbau', 'id', String(b.werte.aufbau ?? ''))[0]?.werte.version).find(Boolean) ?? '');
function datenAus(hole: Hole, e: Eintrag): Daten {
  const bt = hole('ws_bauteil', 'version', String(e.werte.version ?? '')), modell = modellVersion(hole, e), teile = bauteileIm(e.werte, modell ? hole('bauteil', 'version', String(modell)) : [], { angaben: (id) => hole('angabe', 'traeger', id), beziehungen: (id) => hole('beziehung', 'von', id), belege: () => belegeAusZeilen(hole('beleg', 'projekt', String(e.werte.projekt ?? ''))) }), kalt = unbeheizt(teile, modell ? hole('geschoss', 'version', String(modell)) : [], wsZustand(e.werte));
  return {
    bauteile: bt,
    schichten: (a) => hole('aufbau_schicht', 'aufbau', a).map((s) => s.werte),
    baustoff: (id) => (id ? hole('baustoff', 'id', String(id))[0]?.werte : undefined),
    // Arbeitsstand (Kopie im Wärmeschutz): die Fläche der Bauteile des Modell-Aufbaus, von dem kopiert wurde – wie in der Karte (19.12.2026, vorher „–“ im Ausdruck)
    modellFlaeche: (a0, kennung) => huellflaeche(teile.filter((b) => b.werte.aufbau === String(hole('aufbau', 'id', a0)[0]?.werte.ursprung || a0)), kennung, wsZustand(e.werte), kalt),
    aufbauName: (a) => String(hole('aufbau', 'id', a)[0]?.werte.name ?? ''),
    aufbauU: (a) => zahlOderNull(hole('aufbau', 'id', a)[0]?.werte.u_wert),
  };
}
const braucht: Druckquelle['braucht'] = [
  { objekt: 'ws_bauteil', feld: 'version', wert: 'version' },
  { objekt: 'einreichung', feld: 'projekt', wert: 'projekt' },
  { objekt: 'aufbau', feld: 'id', aus: { objekt: 'ws_bauteil', feld: 'aufbau' } },
  { objekt: 'aufbau_schicht', feld: 'aufbau', aus: { objekt: 'ws_bauteil', feld: 'aufbau' } },
  { objekt: 'bauteil', feld: 'aufbau', aus: { objekt: 'ws_bauteil', feld: 'aufbau' } },
  { objekt: 'bauteil', feld: 'aufbau', aus: { objekt: 'aufbau', feld: 'ursprung' } },
  // was unbeheizt ist, sagen die Decken und Geschosse derselben Version des Gebäudemodells
  { objekt: 'bauteil', feld: 'version', aus: { objekt: 'aufbau', feld: 'version' } },
  { objekt: 'geschoss', feld: 'version', aus: { objekt: 'aufbau', feld: 'version' } },
  // … und was an diesen Bauteilen für heute und für später gesagt ist
  { objekt: 'angabe', feld: 'traeger', aus: { objekt: 'bauteil', feld: 'id' } },
  { objekt: 'beziehung', feld: 'von', aus: { objekt: 'bauteil', feld: 'id' } },
  // Gebäudeart, Baujahr, Gebäudeklasse, wenn am Nachweis nichts steht
  { objekt: 'projekt', feld: 'id', wert: 'projekt' },
  { objekt: 'gebaeude', feld: 'version', aus: { objekt: 'aufbau', feld: 'version' } },
  { objekt: 'angabe', feld: 'gebaeude', aus: { objekt: 'gebaeude', feld: 'id' } },
  { objekt: 'beleg', feld: 'projekt', wert: 'projekt' },
  { objekt: 'baustoff', feld: 'id', aus: { objekt: 'aufbau_schicht', feld: 'baustoff' } },
  { objekt: 'baustoff', feld: 'id', aus: { objekt: 'aufbau_schicht', feld: 'gefach_baustoff' } },
];
/** Frühestes Einreichen eines Bauantrags im Projekt – für die Fassung, wenn am Nachweis kein Antragsdatum steht. */
export const bauantragEingereicht = (einreichungen: Werte[]) => einreichungen.map((x) => String(x.datum ?? '')).filter(Boolean).sort()[0] ?? '';
const fassungVon = (hole: Hole, e: Eintrag) => { const g = grundlagen(e.werte);
  return fassung(g.antrag, bauantragEingereicht(hole('einreichung', 'projekt', String(e.werte.projekt ?? '')).map((x) => x.werte)), heuteIso()); };

export const DRUCKQUELLEN: Record<string, Druckquelle> = {
  'waermeschutz.deckblatt': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => {
      const g = grundlagen(e.werte), z = zeilen(e.werte, datenAus(hole, e)), S = sollVon(g.soll), zehn = zehnProzent(z, e.werte);
      const modell = modellVersion(hole, e), geb = modell ? hole('gebaeude', 'version', modell) : [];
      const da = vomGebaeude({ projekt: hole('projekt', 'id', String(e.werte.projekt ?? ''))[0]?.werte, gebaeude: geb, angaben: geb.flatMap((x) => hole('angabe', 'gebaeude', x.id)), belege: hole('beleg', 'projekt', String(e.werte.projekt ?? '')) }), sagt = (f: keyof typeof da) => String(e.werte[f] || da[f]);
      const no = z.filter((x) => x.ok === false).length, of = z.filter((x) => x.ok == null).length;
      return [{ spalten: [{ titel: '' }, { titel: '' }], zeilen: [
        { zellen: ['Vorhaben', (VORHABEN.find((v) => v.wert === g.vorhaben)?.titel ?? '').split(' (')[0]!] },
        ...(sagt('nutzung') ? [{ zellen: ['Nutzung', sagt('nutzung')] }] : []),
        ...(sagt('gebaeudeklasse') ? [{ zellen: ['Gebäudeklasse', sagt('gebaeudeklasse')] }] : []),
        ...(sagt('baujahr') ? [{ zellen: ['Baujahr', sagt('baujahr')] }] : []),
        { zellen: ['Zustand', `${WS_ZUSTAND.find((x) => x.wert === wsZustand(e.werte))!.titel} (Gebäudemodell)`] },
        { zellen: ['Innentemperatur', ZONEN.find((x) => x.wert === g.zone)?.titel ?? ''] },
        { zellen: ['Rechtsgrundlage', fassungVon(hole, e).text] },
        { zellen: ['Anforderung', `${S.titel} – ${S.quelle} (Stand ${S.stand})`] },
        ...(zehn ? [{ zellen: ['10-%-Regel (§ 36 Satz 2)', `geänderte Außenwand ${de(zehn.geaendert, 1)} m² von ${de(zehn.gesamt, 1)} m² = ${de(zehn.anteil * 100, 0)} % – ${zehn.gilt ? 'Anforderungen gelten' : 'unter 10 %, die Anforderungen der Anlage 7 gelten nicht'}`] }] : []),
        { zellen: ['Ergebnis', !z.length ? 'noch keine Bauteile' : no ? `${no} von ${z.length} Bauteilen erfüllen die Anforderung nicht` : of ? `${of} von ${z.length} Bauteilen noch offen` : `alle ${z.length} Bauteile erfüllen die Anforderung`], art: 'summe' as const },
        ...(e.werte.eingereicht ? [{ zellen: ['eingereicht am', datumText(String(e.werte.eingereicht))] }] : [])] }];
    },
  },
  'waermeschutz.uebersicht': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => {
      const z = zeilen(e.werte, datenAus(hole, e)), gm7 = grundlagen(e.werte).soll === 'gm7';
      return [{ spalten: [{ titel: 'Bauteil' }, { titel: gm7 ? 'Anlage 7' : 'Art' }, { titel: 'Fläche m²', rechts: true }, { titel: 'U W/(m²K)', rechts: true }, { titel: 'U max', rechts: true },
        { titel: 'Bewertung' }, { titel: 'Tauwasser', rechts: true }, { titel: 'fRsi', rechts: true }],
      zeilen: z.map((x) => ({ zellen: [[x.kurz, x.name].filter(Boolean).join(' '), gm7 ? (x.massnahme ? `Nr. ${x.massnahme.nr}` : 'keine Anforderung') : x.typTitel, de(x.flaeche, 1), de(x.u, 3),
        x.umax == null ? '–' : de(x.umax), x.stufe ? `${x.stufe.zeichen} ${x.stufe.text}` : '–',
        x.r ? tauwasserKurz(x.r.glaser) : '–', x.r ? `${x.r.frsi >= 0.7 ? '✓' : '✗'} ${de(x.r.frsi)}` : '–'] })) }];
    },
  },
  'waermeschutz.bauteile': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => {
      const d = datenAus(hole, e);
      return zeilen(e.werte, d).flatMap((x): DruckTabelle[] => {
        const titel = `${[x.kurz, x.name].filter(Boolean).join(' ')} · ${x.typTitel}${x.massnahme ? ` · Anlage 7 Nr. ${x.massnahme.nr}` : ''}${x.aufbau ? ` · Aufbau „${d.aufbauName(x.aufbau)}“` : ''}`;
        const fuss = { zellen: ['', 'U-Wert', '', '', `${de(x.u, 3)} W/(m²K)${x.umax != null ? ` · U max ${de(x.umax)}` : ''}${x.stufe ? ` · ${x.stufe.zeichen} ${x.stufe.text}` : ''}`], art: 'summe' as const };
        if (!x.modell) return [{ titel, spalten: [{ titel: '' }, { titel: '' }, { titel: '' }, { titel: '' }, { titel: '' }], zeilen: [{ zellen: ['', 'U-Wert laut Datenblatt', '', '', ''], art: 'hinweis' }, fuss] }];
        const r = x.r;
        return [{ titel, spalten: [{ titel: 'Schicht (innen → außen)' }, { titel: 'Baustoff' }, { titel: 'd cm', rechts: true }, { titel: 'λ W/(mK)', rechts: true }, { titel: 'R m²K/W', rechts: true }],
          zeilen: [
            { zellen: ['Wärmeübergang innen Rsi', '', '', '', de(r?.u.rsi)] },
            ...x.modell.schichten.map((s, i) => ({ zellen: [s.stoff.name + (s.gefach ? ` mit ${s.gefach.stoff.name} (${de(s.gefach.anteil * 100, 0)} %)` : ''), s.stoff.belueftet ? 'belüftet – zählt nicht' : '',
              de(s.d * 100, 1), s.stoff.luft ? 'Luft' : de(s.stoff.lambda, 3), r ? de(r.u.rSchicht[i], 3) : '–'] })),
            { zellen: ['Wärmeübergang außen Rse', '', '', '', de(r?.u.rse)] },
            ...(r?.u.inhomogen ? [{ zellen: ['mit Gefachen: R oben / unten', '', '', '', `${de(r.u.rOben)} / ${de(r.u.rUnten)}`], art: 'hinweis' as const }] : []),
            ...(x.fehlt.length ? [{ zellen: [`ohne λ: ${x.fehlt.join(', ')}`, '', '', '', ''], art: 'hinweis' as const }] : []),
            ...(r ? [{ zellen: [`Mindestwärmeschutz DIN 4108-2: fRsi = ${de(r.frsi)} ${r.frsi >= 0.7 ? '≥' : '<'} 0,70 · Phasenverschiebung ${de(r.sommer.phasenverschiebung, 1)} h`, '', '', '', ''], art: 'hinweis' as const }] : []),
            fuss],
        }];
      });
    },
  },
  'waermeschutz.glaser': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => zeilen(e.werte, datenAus(hole, e)).filter((x) => x.r?.glaser.gilt).map((x) => {
      const r = x.r!, g = r.glaser;
      return { titel: `${[x.kurz, x.name].filter(Boolean).join(' ')} – Temperatur und Tauwasser (−5 / 20 °C)`,
        spalten: [{ titel: 'Grenze' }, { titel: 'Temperatur °C', rechts: true }, { titel: 'sd m', rechts: true }, { titel: 'psat Pa', rechts: true }],
        zeilen: [...grenzen(g).map((k, i, a) => ({ zellen: [i === 0 ? 'Oberfläche innen' : i === a.length - 1 ? 'Oberfläche außen' : `nach ${x.modell!.schichten[k.schicht]!.stoff.name}`, de(k.t, 1), de(k.sd, 2), de(k.ps, 0)] })),
          { zellen: [`Tauwasser: ${tauwasserText(g)}`, '', '', ''], art: 'summe' as const }] };
    }),
  },
};
