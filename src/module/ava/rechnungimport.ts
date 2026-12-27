// Rechnung einlesen als Kette (wie das Angebot, Entscheidung 01.12.2026): LV → Angebot → Auftrag → Rechnung, jedes Glied mit Schieber.
// Quelle: E-Rechnung (XRechnung, ZUGFeRD) oder eine Datei der Firma – PDF, Scan, Foto, Word, Excel. Aus PDF und Scan kommen Kopf
// (Nummer, Datum, Summen) aus dem Text und die Positionen über lvlesen; je Position merkt sich die Rechnung, wo ihre Zahlen im Dokument
// stehen („Prüfen im Dokument“: geprüfte Werte rot über den Zahlen der Firma – wie bisher).
// Reine Rechnung – die Oberfläche führt die Befehle als einen Schritt aus (ein Rückgängig).
import type { Vorlage } from '../../kern/befehl';
import type { Werte } from '../../kern/modell';
import { angebotEinlesen, type Kette } from './angebotimport';
import { mengenZuordnen } from './aufmasslesen';
import { gaebLesen } from './gaeb';
import { istText } from '../../kern/lvarten';
import type { ERechnung, ERechnungZeile } from './erechnung';
import { RX_EH, alsTabelle, zahlAus, type Vorschlag } from './lvlesen';
import { naechsteOz, nachOz } from './rechnung';

type E = { id: string; werte: Werte };
/** Rahmen auf einer Seite: x0, y0, x1, y1 als Anteil der Seite (oben links). */
export type Rahmen = [number, number, number, number];
/** Eine Zahl im Dokument mit ihrer Stelle (Seite ab 1, wie die PDF-Ansicht zählt). */
export interface Zahlstelle { seite: number; rahmen: Rahmen; wert: number }
/** Wo die Firma eine Position abgerechnet hat (je Position der Rechnung, nach OZ). */
export interface Stelle { seite: number; zeile: Rahmen; menge?: Rahmen; ep?: Rahmen; gp?: Rahmen; werte: { menge: number | null; ep: number | null; gp: number | null } }
/** Gelesen aus der Datei: OZ → Stelle, dazu die Summenzeilen (netto, ust, brutto). */
/** Zeile der Rechnung ohne Ordnungszahl (Regie, Material, Zulagen …) – wie bisher „In der PDF ohne LV-Position“. */
export interface OhneOz { text: string; menge: number; einheit: string; ep: number; gp: number; seite: number; zeile: Rahmen; pos?: string /* einer LV-Position zugeordnet (Menge laut Firma) */ }
/** Wie die Zeilen ohne Ordnungszahl übernommen sind (ein Weg je Rechnung, wie bisher). */
export type OhneOzWeg = 'positionen' | 'nachtrag' | 'stundenlohn' | 'frei' | 'lv';
export interface Auslese { stellen: Record<string, Stelle>; summen: Partial<Record<'netto' | 'ust' | 'brutto', Zahlstelle>>; ocr?: boolean; ocrGuete?: number /* 0–100, Texterkennung */; zeilen?: OhneOz[]; uebernommen?: OhneOzWeg;
  /** alle Zahlen je Seite (ab 1) mit Stelle – Antippen übernimmt sie in den Rechenweg (wie bisher, 18.12.2026) */
  zahlen?: Record<string, [number, number, number, number, number][]> }

/** Zeile aus /api/datei/lv mit den Zahlen darin (Stelle und Wert). */
export interface LeseZeile { seite: number; x0: number; y0: number; x1: number; y1: number; text: string; zahlen?: [number, number, number, number, number][] }

const RX_NR = /(?:rechnungs?\s*-?\s*(?:nr|nummer|no)|rg\.?\s*-?\s*nr|beleg\s*-?\s*nr)\.?\s*:?\s*([A-Z0-9][A-Z0-9\-/._]{1,30})/i;
const RX_DATUM = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/;
const iso = (m: RegExpExecArray) => { const j = m[3]!.length === 2 ? `20${m[3]}` : m[3]!; return `${j}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`; };

const gpAus = (menge: number | null, ep: number | null) => (menge != null && ep != null ? Math.round(menge * ep * 100) / 100 : null);
/** Rechnung aus gelesenen Zeilen (GAEB, Excel): Positionen und Titel, netto ist ihre Summe; Nummer und Datum trägt das Büro ein. */
export function rechnungAusZeilen(posten: { art: string; oz: string; kurztext: string; menge: number | null; einheit: string; ep: number | null }[], firma = ''): { r: ERechnung; titel: Vorschlag[] } {
  const zeilen = posten.filter((x) => x.art !== 'titel').map((x): ERechnungZeile => ({ oz: x.oz, kurztext: x.kurztext, menge: x.menge, einheit: x.einheit, ep: x.ep, gp: gpAus(x.menge, x.ep) }));
  const titel = posten.filter((x) => x.art === 'titel').map((x): Vorschlag => ({ art: 'titel', oz: x.oz, kurztext: x.kurztext, langtext: '', menge: null, einheit: '', ep: null, gp: null, zeilen: [] }));
  return { r: { nummer: '', datum: '', firma, netto: Math.round(zeilen.reduce((s, x) => s + (x.gp ?? 0), 0) * 100) / 100, ust: null, brutto: null, zahlbetrag: null, zeilen, abzuege: [] }, titel };
}
/** Rechnung als GAEB X89 (oder P89): Positionen mit Menge, Einheit und EP der Firma in der Form der E-Rechnung, dazu die Titel.
 *  Nummer und Datum stehen in X89 nicht verlässlich – die trägt das Büro im Fenster ein. */
export function rechnungAusGaeb(quelle: string): { r: ERechnung; titel: Vorschlag[] } {
  const g = gaebLesen(quelle);
  if (g.dp !== '89') throw new Error(`Das ist keine Rechnung (GAEB X89), sondern Datenart ${g.dp || 'unbekannt'}.`);
  return rechnungAusZeilen(g.posten.filter((x) => x.art === 'titel' || (!istText(x.art) && x.art !== 'zuschlag')), g.bieter);
}

/** Kopf und Positionen einer Rechnung aus Text und Vorschlag (PDF, Scan, Word) – in der Form der E-Rechnung, dazu die Stellen. */
export function rechnungAusDatei(zeilen: LeseZeile[], vorschlag: Vorschlag[]): { r: ERechnung; auslese: Auslese; titel: Vorschlag[] } {
  const vorn = zeilen.filter((z) => z.seite <= 1);   // Seite ab 0 (lvlesen) – die ersten beiden
  const nr = vorn.map((z) => RX_NR.exec(z.text)).find(Boolean)?.[1] ?? '';
  const dz = vorn.find((z) => /rechnungsdatum|datum/i.test(z.text) && RX_DATUM.test(z.text)) ?? vorn.find((z) => RX_DATUM.test(z.text));
  const dm = dz ? RX_DATUM.exec(dz.text.slice(Math.max(0, dz.text.search(/datum/i)))) ?? RX_DATUM.exec(dz.text) : null;
  // Summenzeilen: der letzte Betrag der Zeile (wie bisher: netto, Umsatzsteuer, Endsumme; „Summe“ ohne mehr gilt als netto) mit seiner Stelle
  const summen: Auslese['summen'] = {};
  for (const z of zeilen) {
    const t = z.text.toLowerCase(); if (t.length > 90) continue;
    const letzte = (z.zahlen ?? []).at(-1); if (!letzte || !/\d,\d{2}/.test(z.text)) continue;
    const art = /mwst|mehrwertsteuer|umsatzsteuer|\bust\b/.test(t) ? 'ust' : /netto/.test(t) ? 'netto' : /endsumme|brutto|gesamtbetrag|zahlbetrag|rechnungsbetrag|zu zahlen|gesamtsumme/.test(t) ? 'brutto' : /\bsumme\b|zwischensumme/.test(t) && !/titel|übertrag|\blos\b/.test(t) ? 'netto' : null;
    if (art && !summen[art]) summen[art] = { seite: z.seite + 1, rahmen: [letzte[0], letzte[1], letzte[2], letzte[3]], wert: letzte[4] };
  }
  const pos = vorschlag.filter((v) => v.art !== 'titel' && v.oz);
  const zeilenR: ERechnungZeile[] = pos.map((v) => ({ oz: v.oz, kurztext: v.kurztext, menge: v.menge, einheit: v.einheit, ep: v.ep, gp: v.gp ?? gpAus(v.menge, v.ep) }));
  const stellen: Record<string, Stelle> = {};
  for (const v of pos) {
    const zz = v.zeilen.map((i) => zeilen[i]).filter((z): z is LeseZeile => !!z);
    if (!zz.length) continue;
    const seite = zz[0]!.seite, auf = zz.filter((z) => z.seite === seite);
    const s: Stelle = { seite: seite + 1, werte: { menge: v.menge, ep: v.ep, gp: v.gp }, zeile: [Math.min(...auf.map((z) => z.x0)), Math.min(...auf.map((z) => z.y0)), Math.max(...auf.map((z) => z.x1)), Math.max(...auf.map((z) => z.y1))] };
    // die Zahl mit dem Wert – bei mehreren die rechte (Betragsspalten stehen rechts)
    const finde = (w: number | null) => { if (w == null) return undefined; const k = auf.flatMap((z) => z.zahlen ?? []).filter((x) => Math.abs(x[4] - w) < 0.005).sort((a, b) => b[0] - a[0])[0];
      return k ? [k[0], k[1], k[2], k[3]] as Rahmen : undefined; };
    const m = finde(v.menge), e = finde(v.ep), g = finde(v.gp);
    if (m) s.menge = m; if (e) s.ep = e; if (g) s.gp = g;
    stellen[v.oz] = s;
  }
  const zeilenOhne = ohneOzAus(zeilen, vorschlag);
  const zahlen: Record<string, [number, number, number, number, number][]> = {};
  for (const z of zeilen) for (const x of z.zahlen ?? []) (zahlen[String(z.seite + 1)] ??= []).push(x);
  const summePos = zeilenR.reduce((x, z) => x + (z.gp ?? 0), 0);
  const gedruckt = summen.netto?.wert ?? null;
  // steht eine passende Nettosumme in der Rechnung, gilt die (Rundung); sonst die Summe der Positionen
  const netto = gedruckt != null && (!summePos || Math.abs(gedruckt - summePos) <= Math.max(1, Math.abs(summePos) * 0.02)) ? gedruckt : Math.round(summePos * 100) / 100;
  return {
    r: { nummer: nr, datum: dm ? iso(dm) : '', firma: '', netto, ust: summen.ust?.wert ?? null, brutto: summen.brutto?.wert ?? null, zahlbetrag: summen.brutto?.wert ?? null, zeilen: zeilenR, abzuege: [] },
    auslese: { stellen, summen, ...(zeilenOhne.length ? { zeilen: zeilenOhne } : {}), ...(Object.keys(zahlen).length ? { zahlen } : {}) }, titel: vorschlag.filter((v) => v.art === 'titel'),
  };
}

// keine Leistung: Summen, Abzüge, Zahlungsangaben, Seitenkopf
const RX_KEINE_LEISTUNG = /rechnung|netto|brutto|summe|mwst|mehrwertsteuer|umsatzsteuer|\bust\b|übertrag|abschlag|einbehalt|skonto|nachlass|zahlbar|iban|bic|seite|gezahlt|zahlung/i;
/** Zeilen ohne Ordnungszahl, die keine Position des Vorschlags sind: Text, Menge, Einheit, EP und Betrag – nur wo Menge × EP den Betrag
 *  ergibt (so bleiben Adressen, Daten und Summen draußen). */
export function ohneOzAus(zeilen: LeseZeile[], vorschlag: Vorschlag[]): OhneOz[] {
  const belegt = new Set(vorschlag.flatMap((v) => v.zeilen)), aus: OhneOz[] = [];
  zeilen.forEach((z, i) => {
    if (belegt.has(i) || z.text.length > 160 || RX_KEINE_LEISTUNG.test(z.text)) return;
    const n = (z.zahlen ?? []).slice(-3).map((x) => x[4]); if (n.length < 3) return;
    const [menge, ep, gp] = n as [number, number, number];
    if (!gp || Math.abs(menge * ep - gp) > Math.max(0.02, Math.abs(gp) * 0.005)) return;
    const woerter = z.text.split(/\s+/).filter((w) => w && zahlAus(w.replace(/€$/, '')) === null && w !== '€');
    const einheit = woerter.filter((w) => RX_EH.test(w)).at(-1) ?? '';
    const text = woerter.filter((w) => w !== einheit).join(' ').trim();
    if ((text.match(/\p{L}/gu) ?? []).length < 3) return;
    aus.push({ text, menge, einheit: einheit.replace(/\.$/, ''), ep, gp, seite: z.seite + 1, zeile: [z.x0, z.y0, z.x1, z.y1] });
  });
  return aus;
}

/** Die Zeilen ohne Ordnungszahl in die Rechnung übernehmen (wie bisher, ein Schritt):
 *  positionen – je Zeile eine neue Position am Ende des LV · nachtrag – unter einen Nachtrag (beauftragt) ·
 *  stundenlohn – die Rechnung wird Stundenlohnrechnung mit diesen Zeilen · frei – ohne Aufmaß, die Summe als geprüfter Betrag.
 *  Bei positionen/nachtrag kommen Menge laut Firma und der EP der Firma in den Auftrag mit. */
export function ohneOzBefehle(weg: OhneOzWeg, r: E, auslese: Auslese, k: { positionen: E[]; auftrag: string | null; nachtrag?: { id: string; nr: string } }, id: () => string): Vorlage[] {
  const Z = offeneZeilen(auslese), projekt = r.werte.projekt ?? null;
  const fertig: Vorlage = { objekt: 'rechnung', art: 'aendern', objektId: r.id, werte: { auslese: JSON.stringify({ ...auslese, uebernommen: weg }) } };
  if (weg === 'frei') { fertig.werte!.pruefweg = 'ohne'; fertig.werte!.geprueft = Math.round(Z.reduce((s, z) => s + z.gp, 0) * 100) / 100; return [fertig]; }
  if (weg === 'stundenlohn') {
    Object.assign(fertig.werte!, { art: 'stundenlohn', pruefweg: 'ohne' });
    return [fertig, ...Z.map((z): Vorlage => ({ objekt: 'rechnungszeile', art: 'anlegen', objektId: id(), werte: { projekt, rechnung: r.id, text: z.text, menge: z.menge, einheit: z.einheit || null, ep: z.ep } }))];
  }
  if (weg === 'nachtrag' && !k.nachtrag) return [];
  const neu = insLv(Z, { lv: String(r.werte.lv ?? ''), projekt, positionen: k.positionen, auftrag: k.auftrag, ...(weg === 'nachtrag' ? { nachtrag: k.nachtrag! } : {}), titel: `Aus Rechnung ${String(r.werte.nummer ?? '')}`.trim() }, id);
  const mengen = neu.positionen.map((pos, i): Vorlage => ({ objekt: 'rechnungsmenge', art: 'anlegen', objektId: id(), werte: { projekt, rechnung: r.id, position: pos, menge: Z[i]!.menge } }));
  return [...neu.befehle, ...mengen, fertig];
}

/** Zeilen ohne OZ, die noch keiner Position zugeordnet sind – nur sie zählen zur Summe und zu den vier Wegen. */
export const offeneZeilen = (a: Auslese | null | undefined): OhneOz[] => (a?.zeilen ?? []).filter((z) => !z.pos);

/** Eine Zeile ohne OZ einer Position zuordnen (KI-Vorschlag bestätigt): ihre Menge kommt zur Menge laut Firma dieser Position dazu. */
export function zuordnenBefehle(r: E, auslese: Auslese, i: number, position: string, da: E | undefined, id: () => string): Vorlage[] {
  const z = auslese.zeilen?.[i]; if (!z || z.pos) return [];
  const zeilen = auslese.zeilen!.map((x, k) => (k === i ? { ...x, pos: position } : x));
  return [{ objekt: 'rechnung', art: 'aendern', objektId: r.id, werte: { auslese: JSON.stringify({ ...auslese, zeilen }) } },
    da ? { objekt: 'rechnungsmenge', art: 'aendern', objektId: da.id, werte: { menge: Math.round(((Number(da.werte.menge) || 0) + z.menge) * 1000) / 1000 } }
      : { objekt: 'rechnungsmenge', art: 'anlegen', objektId: id(), werte: { projekt: r.werte.projekt ?? null, rechnung: r.id, position, menge: z.menge } }];
}

/** Frage an die KI (Aufgabe „zeilen_zuordnen“): die offenen Zeilen mit ihrer Nummer und die Positionen des LV. */
export function zuordnenFrage(a: Auslese, positionen: E[]): string {
  const zeilen = (a.zeilen ?? []).map((z, i) => (z.pos ? '' : `${i + 1}: ${z.text} | ${z.menge} ${z.einheit}`)).filter(Boolean);
  const pos = positionen.filter((p) => p.werte.art !== 'titel' && p.werte.oz).map((p) => `${String(p.werte.oz)}: ${String(p.werte.kurztext ?? '')} (${String(p.werte.einheit ?? '')})`);
  return `Zeilen der Rechnung:\n${zeilen.join('\n')}\n\nPositionen des LV:\n${pos.join('\n')}`;
}
/** Antwort der KI lesen: Zeile (ab 0) → Position, nur bekannte OZ. */
export function zuordnenLesen(antwort: string, positionen: E[]): Map<number, { position: string; p: number; grund: string }> {
  const j = JSON.parse(antwort.replace(/^```(json)?|```$/g, '').trim()) as { zuordnung?: { zeile?: number; oz?: string; p?: number; grund?: string }[] };
  const nachOzMap = new Map(positionen.filter((p) => p.werte.art !== 'titel').map((p) => [String(p.werte.oz ?? ''), p.id]));
  const aus = new Map<number, { position: string; p: number; grund: string }>();
  for (const x of j.zuordnung ?? []) { const pos = nachOzMap.get(String(x.oz ?? '').trim()); if (pos && Number.isInteger(x.zeile) && x.zeile! >= 1) aus.set(x.zeile! - 1, { position: pos, p: typeof x.p === 'number' ? Math.max(0, Math.min(1, x.p)) : 0.5, grund: String(x.grund ?? '') }); }
  return aus;
}

/** Zeilen einer Rechnung als Positionen ins LV (Zeilen ohne OZ, Positionen einer Rechnung ohne Aufmaß – wie bisher „→ LV“): je Zeile eine
 *  Position mit Menge, Einheit und dem EP der Firma (auch als Schätzpreis); mit Nachtrag darunter (Gliederungspunkt „N…“), sonst am Ende
 *  des LV. Mit Auftrag bekommt jede Position den EP der Firma als Auftragspreis – ohne (Auftrag frei mit Summe) nur zur Dokumentation. */
export function insLv(zeilen: { text: string; menge: number | null; einheit: string | null; ep: number | null }[], k: { lv: string; projekt: Werte[string]; positionen: E[]; auftrag: string | null; nachtrag?: { id: string; nr: string }; titel: string; langtext?: string }, id: () => string):
  { befehle: Vorlage[]; positionen: string[] } {
  const b: Vorlage[] = [], ids: string[] = [], nt = k.nachtrag, { projekt, lv } = k;
  if (nt) b.push({ objekt: 'lv_position', art: 'anlegen', objektId: id(), werte: { projekt, lv, nachtrag: nt.id, oz: nt.nr, art: 'titel', kurztext: k.titel } });
  const da = nachOz(k.positionen.filter((p) => !p.werte.nachtrag));
  zeilen.forEach((z, i) => {
    const pos = id(), oz = nt ? `${nt.nr}.${String((i + 1) * 10).padStart(4, '0')}` : naechsteOz(da);
    if (!nt) da.push({ id: pos, werte: { oz, art: 'normal' } });
    ids.push(pos);
    b.push({ objekt: 'lv_position', art: 'anlegen', objektId: pos, werte: { projekt, lv, oz, art: 'normal', kurztext: z.text.trim(), menge: z.menge ?? 1, einheit: z.einheit || null, ep: z.ep,
      ...(k.langtext ? { langtext: k.langtext } : {}), ...(nt ? { nachtrag: nt.id } : {}) } });
    if (k.auftrag && z.ep != null) b.push({ objekt: 'angebot_preis', art: 'anlegen', objektId: id(), werte: { projekt, angebot: k.auftrag, position: pos, ep: z.ep } });
  });
  return { befehle: b, positionen: ids };
}

/** Rechnung ohne Auftrag mit Positionen → eigenes LV (Entscheidung 16.12.2026: „Wenn die Rechnung Positionen enthält, dann ja“): je Zeile eine
 *  Position, an die Firma vergeben mit ihren Preisen (Auftrag), die Rechnung zieht als Schlussrechnung dorthin, Menge laut Firma je Position –
 *  geprüft nach Aufmaß, in der Kostenkontrolle je Position. Bleibt im Sammel-LV „ohne Auftrag“ keine Rechnung übrig, geht es mit seinem Auftrag weg. */
export function lvAusRechnung(r: E, auslese: Auslese, k: { firma: string; firmaName: string; kostengruppe: Werte[string]; sammel?: { lv: string; auftrag: string | null } }, id: () => string): Vorlage[] {
  const Z = offeneZeilen(auslese), projekt = r.werte.projekt ?? null, lv = id(), auftrag = id(), nr = String(r.werte.nummer ?? '').trim();
  if (!Z.length) return [];
  const b: Vorlage[] = [
    { objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt, name: `${k.firmaName}${nr ? ` – Rechnung ${nr}` : ''}`.trim(), kostengruppe: k.kostengruppe ?? null, status: 'vergeben', ve_prozent: 0, ma_prozent: 0 } },
    { objekt: 'angebot', art: 'anlegen', objektId: auftrag, werte: { projekt, lv, bieter: k.firma, beauftragt: true, auftragsdatum: r.werte.datum ?? r.werte.eingang ?? null } },
  ];
  const neu = insLv(Z, { lv, projekt, positionen: [], auftrag, titel: '' }, id);
  b.push(...neu.befehle, ...neu.positionen.map((pos, i): Vorlage => ({ objekt: 'rechnungsmenge', art: 'anlegen', objektId: id(), werte: { projekt, rechnung: r.id, position: pos, menge: Z[i]!.menge } })));
  b.push({ objekt: 'rechnung', art: 'aendern', objektId: r.id, werte: { lv, art: 'schluss', pruefweg: 'aufmass', auslese: JSON.stringify({ ...auslese, uebernommen: 'lv' }) } });
  if (k.sammel) b.push(...(k.sammel.auftrag ? [{ objekt: 'angebot', art: 'loeschen' as const, objektId: k.sammel.auftrag }] : []), { objekt: 'lv', art: 'loeschen', objektId: k.sammel.lv });
  return b;
}

/** Die Zahlen einer Zeile (deutsch geschrieben) mit ihrer Stelle – für /api/datei/lv. */
export function zahlenDerZeile(woerter: [number, number, number, number, string][]): [number, number, number, number, number][] {
  return woerter.flatMap((w) => { const v = zahlAus(w[4].replace(/€$/, '')); return v == null ? [] : [[w[0], w[1], w[2], w[3], v] as [number, number, number, number, number]]; });
}

export interface RechnungKette {
  lv: Kette['lv']; positionen: boolean;
  angebot: { bieter: string; vorhanden: string | null; eingang: string } | null;   // Preise der Rechnung als Angebot der Firma
  auftrag: boolean;                                                                  // … und beauftragt
  rechnung: { art: string; nummer: string; datum: string; betrag: number | null; firma: string | null; eingang: string };
  ohne: Set<string>;   // OZ, deren Menge nicht ins Aufmaß soll
}

/** Alle Befehle der Kette. vorhanden: Positionen des gewählten LV; mengenDa: „Menge laut Firma“ schon an dieser Rechnung (neu: leer). */
export function rechnungKette(r: ERechnung, titel: Vorschlag[], k: RechnungKette, projekt: string, vorhanden: E[], preiseDa: { id: string; position: string }[], id: () => string, auslese?: Auslese):
  { befehle: Vorlage[]; rechnung: string; mengen: number; neuePositionen: number; preise: number } {
  const tabelle = alsTabelle([...titel, ...r.zeilen.map((z): Vorschlag => ({ art: 'normal', oz: z.oz, kurztext: z.kurztext, langtext: '', menge: z.menge, einheit: z.einheit, ep: z.ep, gp: z.gp, zeilen: [] }))]
    .sort((a, b) => a.oz.localeCompare(b.oz, 'de', { numeric: true })), { mengen: true, preise: true });
  const kette: Kette = { projekt, lv: k.lv, positionen: k.positionen, angebot: k.angebot };
  const a = k.angebot || k.lv.neu || k.positionen ? angebotEinlesen(tabelle, kette, vorhanden, preiseDa, id) : { befehle: [], neuePositionen: 0, preise: 0, titel: 0, ohneOz: [] };
  const befehle: Vorlage[] = [...a.befehle];
  // beauftragt: das Angebot dieser Firma wird zum Auftrag (wie „Vergeben“), das LV gilt als vergeben
  if (k.angebot && k.auftrag) {
    const neu = befehle.find((b) => b.objekt === 'angebot' && b.art === 'anlegen');
    const angebot = k.angebot.vorhanden ?? neu?.objektId;
    if (neu) Object.assign(neu.werte!, { beauftragt: true, auftragsdatum: k.rechnung.datum || k.rechnung.eingang });
    else if (angebot) befehle.push({ objekt: 'angebot', art: 'aendern', objektId: angebot, werte: { beauftragt: true, auftragsdatum: k.rechnung.datum || k.rechnung.eingang } });
    const lvNeu = befehle.find((b) => b.objekt === 'lv' && b.art === 'anlegen');
    if (lvNeu) lvNeu.werte!.status = 'vergeben'; else befehle.push({ objekt: 'lv', art: 'aendern', objektId: k.lv.id, werte: { status: 'vergeben' } });
  }
  const rechnung = id();
  befehle.push({ objekt: 'rechnung', art: 'anlegen', objektId: rechnung, werte: { projekt, lv: k.lv.id, firma: k.rechnung.firma, art: k.rechnung.art, nummer: k.rechnung.nummer || null,
    datum: k.rechnung.datum || null, eingang: k.rechnung.eingang, betrag: k.rechnung.betrag, status: 'offen', ...(auslese && Object.keys(auslese.stellen).length + Object.keys(auslese.summen).length ? { auslese: JSON.stringify(auslese) } : {}) } });
  // Mengen laut Firma: an die Positionen des LV (auch die eben angelegten), nach OZ
  const alle = [...vorhanden, ...befehle.filter((b) => b.objekt === 'lv_position' && b.art === 'anlegen').map((b) => ({ id: b.objektId!, werte: b.werte! }))];
  const t = mengenZuordnen(r.zeilen.filter((z) => z.oz && !k.ohne.has(z.oz)).map((z) => ({ oz: z.oz, menge: z.menge })), alle).treffer;
  for (const x of t) befehle.push({ objekt: 'rechnungsmenge', art: 'anlegen', objektId: id(), werte: { projekt, rechnung, position: x.position, menge: x.menge } });
  return { befehle, rechnung, mengen: t.length, neuePositionen: a.neuePositionen, preise: a.preise };
}
