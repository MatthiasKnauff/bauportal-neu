// GAEB DA XML (3.x) lesen und schreiben – Austausch von Leistungsverzeichnissen mit Firmen und anderen AVA-Programmen,
// wie im bisherigen Bauportal: X83 Angebotsaufforderung (LV ohne Preise), X84 Angebot (mit Preisen der Bieter:in), X86 Auftrag.
// Unterstützt der übliche Umfang: Titel in beliebiger Tiefe, Positionen mit Kurz- und Langtext, Menge, Einheit, Einheitspreis,
// Bedarfs- (mit und ohne Gesamtpreis), Wahl-, Pauschal- und Stundenlohnpositionen, „entfällt“, Schwerpunkt, Hinweistexte. Dazu GAEB DA 2000 (P81–P86, Schlüsselwort-Format mit RTF-Texten) – gelesen
// in dieselbe Form; GAEB 90 (D83 …) bitte im anderen Programm als DA XML ausgeben.
import { alleText, kind, xmlLesen, xmlText, type XmlKnoten } from '../../kern/xml';
import { frageAus, gaebFeld, gaebText, gaebZusammen } from '../../kern/textergaenzung';
import { antwortenAus } from './bieterangaben';
import { bezuege, istHinweis, istText, istZuschlag, lvMenge, zuschlagAuf } from '../../kern/lvarten';
import type { Werte } from '../../kern/modell';
import { nachOz } from '../../kern/oz';
import { maskeLesen } from './lvbaum';
import { heuteIso } from '../../kern/datum';
import { nummerUndName, rund2, rundAuf } from '../../kern/werttext';
import { einheitGleich } from '../../kern/einheiten';

export interface GaebPosten {
  kennung: string;                 // ID aus der Datei oder die OZ – bleibt beim nächsten Einlesen derselbe Eintrag
  oz: string; art: 'titel' | 'normal' | 'bedarf' | 'alternativ' | 'pauschal' | 'stundenlohn' | 'hinweis' | 'vorbemerkung' | 'zuschlag';
  kurztext: string; langtext: string; menge: number | null; einheit: string; ep: number | null;
  angaben?: string;                // Antworten der Bieter:in auf die Textergänzungen (X84), „Frage: Antwort; …“
  antworten?: string[];            // beim Schreiben (X86): je Bietertextergänzung die Antwort der beauftragten Firma
  zuschlagAuf?: string[];          // Zuschlagsposition (MarkupItem): Kennungen der Positionen, auf die der Satz (ep, %) gerechnet wird
  bezug?: string;                  // Wiederholungsbeschreibung (RefDescr „Rep“): Kennung (beim Schreiben: OZ) der Bezugsposition; bezugsZiel: RefDescr „Ref“
  bezugsZiel?: boolean;
  mitGp?: boolean;                 // Bedarfsposition mit Gesamtpreis (Provis „WithTotal“): zählt zur Summe
  entfaellt?: boolean; schwerpunkt?: boolean;   // NotAppl, KeyIt
}
export interface GaebLv { dp: string; projekt: string; name: string; bieter: string; posten: GaebPosten[]; format?: '2000';
  /** aus der Datei, für ein neues LV (13.12.2026 – gingen beim Einlesen verloren): LV-Nummer, OZ-Maske („2.2:4:10“), Eröffnungstermin, Abgabeort */
  nummer?: string; maske?: string; eroeffnung?: string; abgabeort?: string }   // format: GAEB DA 2000 (sonst DA XML)

const zahl = (s: string) => { const t = s.trim().replace(',', '.'); return t && !Number.isNaN(Number(t)) ? Number(t) : null; };
/** Text eines GAEB-Textelements: je Absatz (<p>) eine Zeile. */
function text(k: XmlKnoten | undefined): string {
  if (!k) return '';
  const absaetze: string[] = [];
  // Textergänzungen (TextComplement) werden Felder im Langtext – [[Bieter: …]] bzw. [[Büro: … = …]]
  // (Leerzeichen am Rand eines <span> gehören zum Text – daher hier roh, nicht alleText)
  const roh = (x: XmlKnoten): string => x.text + x.kinder.map(roh).join('');
  const absatz = (x: XmlKnoten): string => (x.text + x.kinder.map((c) => (c.name === 'TextComplement'
    ? gaebFeld(c.attr.Kind ?? '', alleText(kind(c, 'ComplCaption')), alleText(kind(c, 'ComplBody'))).marke : roh(c))).join('')).replace(/[ \t\r\n]+/g, ' ').trim();
  const geh = (x: XmlKnoten) => { if (x.name === 'p') absaetze.push(absatz(x).replace(/\u00a0/g, ' ')); else x.kinder.forEach(geh); };
  geh(k);
  return gaebZusammen(absaetze.length ? absaetze.join('\n').replace(/\n+$/, '').trim() : alleText(k));
}

/** Bieterangaben (wie bisher im Preisspiegel): die Antworten in den Bieter-Ergänzungen eines Textes – „Angeboten“ gehört zur Frage davor. */
function bieterangaben(k: XmlKnoten | undefined): string {
  const aus: string[] = []; let frage = '';
  const geh = (x: XmlKnoten) => {
    if (x.name !== 'TextComplement') { x.kinder.forEach(geh); return; }
    const f = frageAus(alleText(kind(x, 'ComplCaption'))).frage, a = alleText(kind(x, 'ComplBody')).trim();
    if ((x.attr.Kind ?? '').toLowerCase() !== 'bidder') { frage = f; return; }
    if (a) aus.push(`${f.toLowerCase() === 'angeboten' ? frage || 'Angeboten' : f}: ${a}`);
  };
  if (k) geh(k);
  return aus.join('; ');
}

/** Text einer GAEB-Datei aus den Bytes: DA XML in der Kodierung der Kopfzeile, DA 2000 nach [Zeichensatz] (ANSI meist Windows-1252),
 *  UTF-16 am BOM erkannt. Für Server und Oberfläche gleich. */
export function gaebDekodieren(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const kopf = new TextDecoder('latin1').decode(b.subarray(0, 600));
  const xml = /encoding=["']([^"']+)["']/i.exec(kopf)?.[1]?.toLowerCase();
  const ansi = xml ? /8859|latin|1252/.test(xml) : /\[Zeichensatz\]\s*(ANSI|ASCII|ISO)/i.test(kopf) || (/#begin\[GAEB\]/i.test(kopf) && !/\[Zeichensatz\]\s*UTF-?8/i.test(kopf));
  if (ansi) return new TextDecoder('windows-1252').decode(b);
  try { return new TextDecoder(xml && !/utf-?8/.test(xml) ? xml : 'utf-8', { fatal: !xml }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

export function gaebLesen(quelle: string): GaebLv {
  if (/^\uFEFF?\s*#begin\[GAEB\]/i.test(quelle)) return gaeb2000Lesen(quelle);
  let w: XmlKnoten;
  try { w = xmlLesen(quelle); } catch (e) { throw new Error(`Keine gültige GAEB-XML-Datei (${(e as Error).message}). Bitte im anderen Programm als GAEB DA XML (X83/X84/X86) oder GAEB 2000 (P83/P84/P86) ausgeben.`); }
  if (w.name !== 'GAEB') throw new Error('Keine GAEB-DA-XML-Datei (das Element „GAEB“ fehlt).');
  if (kind(w, 'QtyDeterm')) throw new Error('Das ist eine Mengenermittlung (GAEB X31) – bitte im Aufmaß mit „Aufmaß einlesen“ übernehmen.');
  const award = kind(w, 'Award');
  const dp = alleText(kind(award, 'DP')) || (/DA(8\d)/.exec(JSON.stringify(w.attr))?.[1] ?? '');
  const prj = kind(w, 'PrjInfo');
  const projekt = [alleText(kind(prj, 'LblPrj')), alleText(kind(prj, 'NamePrj'))].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(' ');
  const boq = kind(award, 'BoQ');
  if (!boq) throw new Error('In der Datei steht kein Leistungsverzeichnis (BoQ).');
  const info = kind(boq, 'BoQInfo'), lbl = alleText(kind(info, 'LblBoQ')), nr = alleText(kind(info, 'Name'));
  const name = lbl || nr, nummer = lbl ? nr : '';
  // OZ-Maske aus der Gliederung (BoQBkdn): Stellen je Titelebene und der Position – der Index (Type Index) zählt nicht
  const bk = (info?.kinder ?? []).filter((k) => k.name === 'BoQBkdn').map((k) => ({ typ: alleText(kind(k, 'Type')), n: Number(alleText(kind(k, 'Length'))) }));
  const tl = bk.filter((k) => k.typ === 'BoQLevel').map((k) => k.n), pl = bk.find((k) => k.typ === 'Item')?.n;
  const maske = pl && tl.length && tl.length <= 4 && tl.every((n) => n >= 1 && n <= 4) && pl <= 6 ? `${tl.join('.')}:${pl}:10` : undefined;
  const ai = kind(award, 'AwardInfo'), eroeffnung = /^\d{4}-\d{2}-\d{2}/.exec(alleText(kind(ai, 'OpenDate')))?.[0], abgabeort = alleText(kind(ai, 'SubmLoc')) || undefined;
  const adr = kind(award, 'CTR', 'Address') ?? kind(award, 'Contractor', 'Address');
  const bieter = [alleText(kind(adr, 'Name1')), alleText(kind(adr, 'Name2'))].filter(Boolean).join(' ');
  const posten: GaebPosten[] = [];
  let hinweise = 0;
  // Zuschläge (MarkupItem): aufgezählte Positionen (ListInSubQty), alle im Gliederungspunkt (AllInCat) oder die gekennzeichneten (IdentAsMark)
  const markiert: string[] = [], imTitel = new Map<string, string[]>(), offen: { p: GaebPosten; typ: string; titel: string }[] = [];
  const hOz = new Set<string>();
  const geh = (body: XmlKnoten | undefined, vorne: string, titel = '') => {
    let davor = '';   // RNoPart der letzten Position hier – ein Hinweistext steht dahinter
    for (const k of body?.kinder ?? []) {
      if (k.name === 'BoQCtgy') {
        const oz = vorne + (k.attr.RNoPart ?? '').trim();
        posten.push({ kennung: k.attr.ID || `oz:${oz}`, oz, art: 'titel', kurztext: alleText(kind(k, 'LblTx')) || 'Titel', langtext: '', menge: null, einheit: '', ep: null });
        geh(kind(k, 'BoQBody'), `${oz}.`, k.attr.ID || `oz:${oz}`);
      } else if (k.name === 'Itemlist') {
        for (const it of k.kinder) {
          if (it.name === 'Item') {
            const nr = (it.attr.RNoPart ?? '').trim() + (it.attr.RNoIndex ?? '').trim(), oz = vorne + nr; davor = nr;   // RNoIndex: Indexstelle („0030a“)
            const d = kind(it, 'Description'), ct = kind(d, 'CompleteText');
            const lang = text(kind(ct, 'DetailTxt')) || text(kind(d, 'DetailTxt'));
            const kurz = text(kind(ct, 'OutlineText')) || text(kind(d, 'OutlineText')) || lang.split('\n')[0]!.slice(0, 200);
            let art: GaebPosten['art'] = 'normal';
            const gesetzt = (name: string) => /^(yes|true|1)$/i.test(alleText(kind(it, name))), provis = alleText(kind(it, 'Provis'));
            if (gesetzt('HourIt')) art = 'stundenlohn';
            if (provis) art = 'bedarf';
            if (kind(it, 'ALNGroupNo') || kind(it, 'ALNSerNo')) art = 'alternativ';
            if (gesetzt('LumpSumItem')) art = 'pauschal';
            const menge = zahl(alleText(kind(it, 'Qty')) || alleText(kind(it, 'QtySplit', 'Qty')));
            const kennung = it.attr.ID || `oz:${oz}`;
            const ref = /^rep$/i.test(alleText(kind(it, 'RefDescr'))) ? kind(it, 'RefRNo')?.attr.IDRef : undefined;
            posten.push({ kennung, oz, art, kurztext: kurz || 'Position', langtext: lang !== kurz ? lang : '', menge, einheit: alleText(kind(it, 'QU')), ep: zahl(alleText(kind(it, 'UP'))), angaben: bieterangaben(d), ...(ref ? { bezug: ref } : {}),
              mitGp: art === 'bedarf' && /^withtotal$/i.test(provis), entfaellt: gesetzt('NotAppl'), schwerpunkt: gesetzt('KeyIt') });
            imTitel.set(titel, [...(imTitel.get(titel) ?? []), kennung]);
            if (gesetzt('MarkupIt')) markiert.push(kennung);
          } else if (it.name === 'MarkupItem') {
            const nr = (it.attr.RNoPart ?? '').trim() + (it.attr.RNoIndex ?? '').trim(), oz = vorne + nr, d = kind(it, 'Description'); davor = nr;
            const lang = text(kind(d, 'CompleteText', 'DetailTxt')) || text(kind(d, 'DetailTxt'));
            const kurz = text(kind(d, 'CompleteText', 'OutlineText')) || text(kind(d, 'OutlineText')) || 'Zuschlag';
            const p: GaebPosten = { kennung: it.attr.ID || `oz:${oz}`, oz, art: 'zuschlag', kurztext: kurz, langtext: lang !== kurz ? lang : '', menge: null, einheit: '%', ep: zahl(alleText(kind(it, 'Markup'))),
              zuschlagAuf: it.kinder.filter((x) => x.name === 'MarkupSubQty').flatMap((q) => q.kinder.filter((r) => r.name === 'RefItem').map((r) => r.attr.IDRef ?? '')).filter(Boolean) };
            posten.push(p); offen.push({ p, typ: alleText(kind(it, 'MarkupType')) || 'IdentAsMark', titel });
          } else if (it.name === 'Remark') {
            const lang = text(kind(it, 'Description', 'CompleteText', 'DetailTxt')) || text(kind(it, 'Description'));
            const kurz = text(kind(it, 'Description', 'CompleteText', 'OutlineText')) || lang.split('\n')[0]!.slice(0, 120) || 'Hinweis';
            hinweise++;
            posten.push({ kennung: it.attr.ID || `hinweis:${vorne}${hinweise}`, oz: hinweisOz(vorne, davor, hOz), art: 'hinweis', kurztext: kurz, langtext: lang !== kurz ? lang : '', menge: null, einheit: '', ep: null });
          }
        }
      }
    }
  };
  geh(kind(boq, 'BoQBody'), '');
  for (const o of offen) if (/^AllInC/i.test(o.typ)) o.p.zuschlagAuf = imTitel.get(o.titel) ?? []; else if (o.typ !== 'ListInSubQty') o.p.zuschlagAuf = markiert;
  if (!posten.length) throw new Error('Das Leistungsverzeichnis in der Datei ist leer.');
  return { dp, projekt, name, bieter, posten, ...(nummer ? { nummer } : {}), ...(maske ? { maske } : {}), ...(eroeffnung ? { eroeffnung } : {}), ...(abgabeort ? { abgabeort } : {}) };
}

/** Hinweistexte haben in GAEB keine OZ – sie stehen an ihrer Stelle im Titel. Damit sie im LV (das nach OZ ordnet) dort bleiben,
 *  bekommen sie die OZ hinter der Zeile davor mit Buchstaben („10.2a“), vor der ersten Position „10.0“. Vorher (oz leer) rutschten
 *  sie an den Anfang des LV und kamen beim Ausgeben außerhalb ihres Titels heraus (13.12.2026). */
function hinweisOz(vorne: string, davor: string, schon: Set<string>): string {
  // wie im LV-Baum (16.12.2026): Nummer der Zeile davor (vorn im Titel „0“), „~“ und Buchstaben – „0030a“ bleibt frei für eine Indexstelle
  const basis = `${vorne}${davor || '0'}~`;
  for (let i = 0; ; i++) { const oz = basis + 'z'.repeat(Math.floor(i / 25)) + String.fromCharCode(97 + (i % 25)); if (!schon.has(oz)) { schon.add(oz); return oz; } }
}

// ---------- GAEB DA 2000 (P81–P86) ----------
// Aufbau: Objekte #begin[Name] … #end[Name], Werte [Name]Wert[end]; nach #begin[…] darf eine Objektnummer stehen („#begin[Position]28“).
// LVInfo/LVGlied legt die Stellen je Ebene fest (Typ LVStufe/Position/Index, Laenge); die OZ steht ohne Punkte und wird danach geteilt.
// LVBereich = Titel (verschachtelt), Position mit OZ, Menge, ME, EP, GB, Beschreibung (Kurztext, Langtext als RTF), Hinweis = Text.
interface G2K { name: string; werte: [string, string][]; kinder: G2K[] }
function g2kBaum(q: string): G2K {
  const wurzel: G2K = { name: '', werte: [], kinder: [] }, stapel = [wurzel];
  const re = /#begin\[([^\]]+)\][^\r\n#\[]*|#end\[([^\]]+)\][^\r\n#\[]*|\[([^\]]+)\]([\s\S]*?)\[end\]/gi;
  for (let m = re.exec(q); m; m = re.exec(q)) {
    const oben = stapel[stapel.length - 1]!;
    if (m[1]) { const k: G2K = { name: m[1].trim(), werte: [], kinder: [] }; oben.kinder.push(k); stapel.push(k); }
    else if (m[2]) { const n = m[2].trim().toLowerCase(); const i = stapel.map((x) => x.name.toLowerCase()).lastIndexOf(n); if (i > 0) stapel.length = i; }
    // mehrzeilige Werte: die Einrückung der Datei vor den Folgezeilen gehört nicht zum Text (P84 Kuphal, 17.12.2026: „\n      Höhe …“)
    else oben.werte.push([m[3]!.trim(), m[4]!.replace(/(\r?\n) +/g, '$1')]);
  }
  return wurzel;
}
const g2k = (k: G2K | undefined, name: string) => k?.kinder.find((x) => x.name.toLowerCase() === name.toLowerCase());
const g2kWert = (k: G2K | undefined, name: string) => (k?.werte.find(([n]) => n.toLowerCase() === name.toLowerCase())?.[1] ?? '').trim();

/** RTF (wie es in GAEB 2000 steht) als Text: Absätze \par als Zeilen, \'xx als Windows-1252, Steuerwörter und Kopfgruppen weg. */
export function rtfText(rtf: string): string {
  if (!/^\s*\{\\rtf/.test(rtf)) return rtf.replace(/\r\n?/g, '\n').trim();
  const ansi = new TextDecoder('windows-1252');
  let aus = '', tiefe = 0, ueberspringen = -1, uc = 1, weg = 0;
  for (let i = 0; i < rtf.length;) {
    const c = rtf[i]!;
    if (c === '{') { tiefe++; i++; if (ueberspringen < 0 && /^\{\\(\*|fonttbl|colortbl|stylesheet|info|pict|header|footer)/.test(rtf.slice(i - 1, i + 12))) ueberspringen = tiefe; continue; }
    if (c === '}') { if (tiefe === ueberspringen) ueberspringen = -1; tiefe--; i++; continue; }
    if (c === '\\') {
      const n = rtf[i + 1] ?? '';
      if (n === '\\' || n === '{' || n === '}') { if (ueberspringen < 0) aus += n; i += 2; continue; }
      if (n === "'") { const h = parseInt(rtf.slice(i + 2, i + 4), 16); if (ueberspringen < 0 && !weg && !Number.isNaN(h)) aus += ansi.decode(new Uint8Array([h])); else if (weg) weg--; i += 4; continue; }
      const w = /^\\([a-z]+)(-?\d+)? ?/i.exec(rtf.slice(i));
      if (!w) { i += 2; continue; }
      i += w[0].length;
      if (ueberspringen >= 0) continue;
      const wort = w[1]!.toLowerCase();
      if (wort === 'par' || wort === 'line') aus += '\n'; else if (wort === 'tab') aus += '\t';
      else if (wort === 'uc') uc = Number(w[2] ?? 1);
      else if (wort === 'u') { const z = Number(w[2] ?? 0); aus += String.fromCharCode(z < 0 ? z + 65536 : z); weg = uc; }
      continue;
    }
    if (c === '\r' || c === '\n') { i++; continue; }
    if (ueberspringen < 0) { if (weg) weg--; else aus += c; }
    i++;
  }
  return aus.split('\n').map((z) => z.replace(/[ \t]+$/g, '')).join('\n').replace(/^\n+|\n+$/g, '');
}

function gaeb2000Lesen(quelle: string): GaebLv {
  const w = g2k(g2kBaum(quelle), 'GAEB');
  if (!w) throw new Error('Keine GAEB-2000-Datei (#begin[GAEB] fehlt).');
  const vergabe = g2k(w, 'Vergabe');
  const dp = g2kWert(vergabe, 'DP');
  const prj = g2k(w, 'PrjInfo');
  const projekt = [g2kWert(prj, 'NamePrj') || g2kWert(prj, 'Name'), g2kWert(prj, 'BezPrj') || g2kWert(prj, 'Bez')].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(' ');
  const lv = g2k(vergabe, 'LV');
  if (!lv) throw new Error('In der Datei steht kein Leistungsverzeichnis (LV).');
  const info = g2k(lv, 'LVInfo');
  const name = g2kWert(info, 'Bez') || g2kWert(info, 'Name');
  const an = g2k(vergabe, 'AN');
  const bieter = [g2kWert(an, 'Name1'), g2kWert(an, 'Name2')].filter(Boolean).join(' ') || g2kWert(an, 'Name');
  // Stellen je Ebene (ohne Index – eine angehängte Kennung, die nicht zur OZ gehört)
  const glieder = (info?.kinder ?? []).filter((k) => k.name.toLowerCase() === 'lvglied').map((k) => ({ typ: g2kWert(k, 'Typ').toLowerCase(), laenge: Number(g2kWert(k, 'Laenge')) || 0 }));
  const laengen = glieder.filter((g) => g.typ !== 'index').map((g) => g.laenge).filter((n) => n > 0);
  const teile = (oz: string, ebenen: number) => { const t: string[] = []; let i = 0;
    for (const l of laengen.slice(0, ebenen)) { t.push(oz.slice(i, i + l).trim()); i += l; }
    if (i < oz.length && ebenen >= laengen.length) t[t.length - 1] += oz.slice(i).trim();   // Index o. Ä. am Ende
    return t.filter(Boolean).join('.'); };
  const ozVon = (roh: string, ebene: number, position: boolean) => { const r = roh.replace(/\s+$/, '');
    if (!laengen.length || r.includes('.')) return r.replace(/\s+/g, '');
    return teile(r.padEnd(laengen.slice(0, position ? laengen.length : ebene + 1).reduce((a, b) => a + b, 0), ' '), position ? laengen.length : ebene + 1); };
  const texte = (k: G2K) => { const b = g2k(k, 'Beschreibung') ?? k; return { kurz: rtfText(g2kWert(b, 'Kurztext')), lang: rtfText(g2kWert(b, 'Langtext')) }; };
  const ja = (v: string) => !!v && !/^(nein|n|0|false)$/i.test(v);
  const posten: GaebPosten[] = [];
  let hinweise = 0;
  const hOz = new Set<string>();
  const geh = (k: G2K, ebene: number, vorne = '') => {
    let davor = '';
    for (const x of k.kinder) {
      const n = x.name.toLowerCase();
      if (n === 'lvbereich') {
        const oz = ozVon(g2kWert(x, 'OZ'), ebene, false);
        posten.push({ kennung: `oz:${oz}`, oz, art: 'titel', kurztext: g2kWert(x, 'Bez') || rtfText(g2kWert(x, 'Kurztext')) || 'Titel', langtext: '', menge: null, einheit: '', ep: null });
        geh(x, ebene + 1, `${oz}.`);
      } else if (n === 'position') {
        const oz = ozVon(g2kWert(x, 'OZ'), ebene, true), t = texte(x);
        davor = oz.startsWith(vorne) ? oz.slice(vorne.length) : oz;
        let art: GaebPosten['art'] = 'normal';
        for (const [schl, wert] of x.werte) {
          if (/^bedarf/i.test(schl) && ja(wert)) art = 'bedarf';
          else if (/^(wahl|alternativ|altern)/i.test(schl) && ja(wert)) art = 'alternativ';
          else if (/^pausch/i.test(schl) && ja(wert)) art = 'pauschal';
        }
        const kurz = t.kurz.split('\n')[0]!.trim() || t.lang.split('\n')[0]!.slice(0, 200);
        posten.push({ kennung: `oz:${oz}`, oz, art, kurztext: kurz || 'Position', langtext: t.lang && t.lang !== kurz ? t.lang : '', menge: zahl(g2kWert(x, 'Menge')), einheit: g2kWert(x, 'ME') || g2kWert(x, 'Einheit'), ep: zahl(g2kWert(x, 'EP')) });
      } else if (n === 'hinweis') {
        const t = texte(x); hinweise++;
        const kurz = t.kurz || t.lang.split('\n')[0]!.slice(0, 120) || 'Hinweis';
        posten.push({ kennung: `hinweis:${hinweise}`, oz: hinweisOz(vorne, davor, hOz), art: 'hinweis', kurztext: kurz, langtext: t.lang !== kurz ? t.lang : '', menge: null, einheit: '', ep: null });
      }
    }
  };
  geh(lv, 0);
  if (!posten.length) throw new Error('Das Leistungsverzeichnis in der Datei ist leer.');
  return { dp, projekt, name, bieter, posten, format: '2000' };
}

// ---------- schreiben ----------
/** GAEB-Mengeneinheiten (höchstens 4 Zeichen). */
const GAEB_SCHREIBWEISE: Record<string, string> = { 'm²': 'm2', 'm³': 'm3', Tag: 'd' };   // so in GAEB-Dateien
const gaebEinheit = (e: string) => { const g = einheitGleich(e); return (GAEB_SCHREIBWEISE[g] ?? g).slice(0, 4); };
/** Mengen je OZ aus einer GAEB-Datei der Firma: X31 Mengenermittlung (QtyDeterm, Menge je Position mit den Ansätzen nach REB 23.003),
 *  X89 Rechnung, X84/X86 oder GAEB 2000 – für „Menge laut Firma“ an der Rechnung. ansaetze: Zahl der Aufmaßzeilen (nur X31). */
export function gaebMengen(quelle: string): { dp: string; paare: { oz: string; menge: number | null }[]; ansaetze: number } {
  if (/^\uFEFF?\s*#begin\[GAEB\]/i.test(quelle)) { const g = gaeb2000Lesen(quelle); return { dp: g.dp, paare: g.posten.filter((x) => x.oz && !istText(x.art)).map((x) => ({ oz: x.oz, menge: x.menge })), ansaetze: 0 }; }
  let w: XmlKnoten;
  try { w = xmlLesen(quelle); } catch (e) { throw new Error(`Keine gültige GAEB-XML-Datei (${(e as Error).message}).`); }
  if (w.name !== 'GAEB') throw new Error('Keine GAEB-DA-XML-Datei (das Element „GAEB“ fehlt).');
  const oben = kind(w, 'QtyDeterm') ?? kind(w, 'Award');
  const dp = alleText(kind(oben, 'DP')) || (/DA(\d\d)/.exec(JSON.stringify(w.attr))?.[1] ?? '');
  const boq = kind(oben, 'BoQ');
  if (!boq) throw new Error('In der Datei steht kein Leistungsverzeichnis (BoQ).');
  const paare: { oz: string; menge: number | null }[] = [];
  let ansaetze = 0;
  const geh = (body: XmlKnoten | undefined, vorne: string) => {
    for (const k of body?.kinder ?? []) {
      if (k.name === 'BoQCtgy') geh(kind(k, 'BoQBody'), `${vorne}${(k.attr.RNoPart ?? '').trim()}.`);
      else if (k.name === 'Itemlist') for (const it of k.kinder.filter((x) => x.name === 'Item')) {
        const qd = kind(it, 'QtyDeterm');
        ansaetze += qd?.kinder.filter((x) => x.name === 'QDetermItem').length ?? 0;
        paare.push({ oz: vorne + (it.attr.RNoPart ?? '').trim() + (it.attr.RNoIndex ?? '').trim(), menge: zahl(alleText(kind(qd, 'Qty')) || alleText(kind(it, 'Qty')) || alleText(kind(it, 'QtySplit', 'Qty'))) });
      }
    }
  };
  geh(kind(boq, 'BoQBody'), '');
  return { dp, paare, ansaetze };
}

const p = (t: string) => t.split('\n').map((z) => `<p><span>${xmlText(z)}</span></p>`).join('');

/** Ein LV als GAEB DA XML: dp „81“ (Leistungsbeschreibung) und „83“ (Angebotsaufforderung) ohne Preise,
 *  „82“ (Kostenansatz mit den geschätzten EP) und „84“/„86“ mit Einheitspreisen (preis je Position). */
export type GaebDp = '81' | '82' | '83' | '84' | '86';
export function gaebSchreiben(lv: { projekt: string; name: string; nummer: string; maske?: unknown; eroeffnung?: unknown; abgabeort?: unknown }, posten: Omit<GaebPosten, 'kennung'>[], dp: GaebDp, preis?: (oz: string) => number | null): string {
  const ohnePreise = dp === '81' || dp === '83';
  // Gliederung aus den OZ: jede Zeile gehört zum längsten Titel, mit dessen OZ + „.“ sie beginnt – ohne passenden Titel zur obersten Ebene
  const titel = posten.filter((x) => x.art === 'titel');
  const oben = (x: Omit<GaebPosten, 'kennung'>) => titel.filter((t) => t !== x && t.oz && x.oz.startsWith(`${t.oz}.`)).reduce((a, t) => (t.oz.length > a.length ? t.oz : a), '');
  const unter = (oz: string) => posten.filter((x) => oben(x) === oz);
  const teil = (oz: string, vorne: string) => (vorne ? oz.slice(vorne.length + 1) : oz);
  // Positionsnummer und Indexstelle (16.12.2026): „0030a“ → RNoPart="0030" RNoIndex="a"
  const nr = (oz: string, vorne: string) => { const t = teil(oz, vorne), m = /^(\d+)([A-Za-z0-9])?$/.exec(t);
    return m && m[2] && m[1]!.length === maskeLesen(lv.maske).position ? `RNoPart="${xmlText(m[1]!)}" RNoIndex="${xmlText(m[2])}"` : `RNoPart="${xmlText(t)}"`; };
  let n = 0;
  const id = () => `ID_${++n}`;
  // Preise mit Zehntelcent („0,125 € je kg“, 28.12.2026): drei Stellen, angesagt im Kopf (UPFracDig; belegt über die freie Bibliothek pygaeb, nicht über das Regelwerk selbst) – mit zweien stimmte die Summe nicht mehr
  const epStellen = !ohnePreise && posten.some((x) => { const e = istText(x.art) || istZuschlag(x.art) ? null : preis?.(x.oz) ?? null; return e != null && rundAuf(e, 3) !== rund2(e); }) ? 3 : 2;
  // Positionen bekommen feste IDs nach ihrer OZ – darauf verweisen Zuschläge (zuschlagAuf: OZ der Positionen)
  const pid = new Map(posten.filter((x) => x.art !== 'titel' && x.oz).map((x, i) => [x.oz, `P_${i + 1}`]));
  const ja = (name: string, gilt: boolean | undefined) => (gilt ? `<${name}>Yes</${name}>` : '');
  const item = (x: Omit<GaebPosten, 'kennung'>, vorne: string) => {
    if (x.art === 'zuschlag') {
      const satz = ohnePreise ? null : preis?.(x.oz) ?? null;
      return `<MarkupItem ID="${pid.get(x.oz) ?? id()}" ${nr(x.oz, vorne)}><MarkupType>ListInSubQty</MarkupType>`
        + (x.zuschlagAuf ?? []).filter((oz) => pid.has(oz)).map((oz) => `<MarkupSubQty><RefItem IDRef="${pid.get(oz)}"/></MarkupSubQty>`).join('')
        + `${satz != null ? `<Markup>${rundAuf(satz, 3).toFixed(3)}</Markup>` : ''}<Description><CompleteText>${x.langtext ? `<DetailTxt><Text>${gaebText(x.langtext)}</Text></DetailTxt>` : ''}<OutlineText><OutlTxt><TextOutlTxt>${p(x.kurztext)}</TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></MarkupItem>`;
    }
    if (istHinweis(x.art)) return `<Remark ID="${id()}"><Description><CompleteText><DetailTxt><Text>${p(x.langtext || x.kurztext)}</Text></DetailTxt><OutlineText><OutlTxt><TextOutlTxt>${p(x.kurztext)}</TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Remark>`;
    const ep = ohnePreise ? null : preis?.(x.oz) ?? null;
    return `<Item ID="${pid.get(x.oz) ?? id()}" ${nr(x.oz, vorne)}>${x.art === 'bedarf' ? `<Provis>${x.mitGp ? 'WithTotal' : 'WithoutTotal'}</Provis>` : ''}${ja('LumpSumItem', x.art === 'pauschal')}${ja('NotAppl', x.entfaellt)}${ja('HourIt', x.art === 'stundenlohn')}${ja('KeyIt', x.schwerpunkt)}${x.art === 'alternativ' ? '<ALNGroupNo>1</ALNGroupNo><ALNSerNo>1</ALNSerNo>' : ''}${x.bezugsZiel ? '<RefDescr>Ref</RefDescr>' : ''}${x.bezug && pid.has(x.bezug) ? `<RefDescr>Rep</RefDescr><RefRNo IDRef="${pid.get(x.bezug)}"/>` : ''}`
      + `<Qty>${rundAuf(x.menge ?? 0, 3)}</Qty><QU>${xmlText(gaebEinheit(x.einheit))}</QU>${ep != null ? `<UP>${rundAuf(ep, epStellen).toFixed(epStellen)}</UP>` : ''}`
      + `<Description><CompleteText><DetailTxt><Text>${x.langtext ? gaebText(x.langtext, ohnePreise ? [] : x.antworten) : p(x.kurztext)}</Text></DetailTxt><OutlineText><OutlTxt><TextOutlTxt>${p(x.kurztext)}</TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Item>`;
  };
  const body = (vorne: string): string => {
    const hier = unter(vorne);
    const ctg = hier.filter((x) => x.art === 'titel').map((t) => `<BoQCtgy ID="${id()}" RNoPart="${xmlText(teil(t.oz, vorne))}"><LblTx>${p(t.kurztext)}</LblTx><BoQBody>${body(t.oz)}</BoQBody></BoQCtgy>`).join('');
    const items = hier.filter((x) => x.art !== 'titel');
    return ctg + (items.length ? `<Itemlist>${items.map((x) => item(x, vorne)).join('')}</Itemlist>` : '');
  };
  // Gliederung (BoQBkdn) nach der OZ-Maske des LV – so viele Titelebenen, wie das LV wirklich hat; dazu Währung, Eröffnungstermin, Abgabeort
  // (13.12.2026: gingen beim Ausgeben verloren – andere Programme lesen die OZ ohne Gliederung anders)
  const m = maskeLesen(lv.maske), tiefe = Math.max(0, ...titel.map((t) => t.oz.split('.').length));
  const bkdn = [...Array.from({ length: Math.min(tiefe, 4) }, (_, i) => `<BoQBkdn><Type>BoQLevel</Type><Length>${m.titel[Math.min(i, m.titel.length - 1)]}</Length><Num>Yes</Num></BoQBkdn>`),
    `<BoQBkdn><Type>Item</Type><Length>${m.position}</Length><Num>Yes</Num></BoQBkdn>`,
    // Indexstelle, wenn eine Position eine hat (16.12.2026)
    ...(posten.some((x) => x.art !== 'titel' && !istHinweis(x.art) && new RegExp(`(^|\\.)\\d{${m.position}}[A-Za-z0-9]$`).test(x.oz)) ? ['<BoQBkdn><Type>Index</Type><Length>1</Length><Num>No</Num></BoQBkdn>'] : [])].join('');
  const eroeffnung = /^\d{4}-\d{2}-\d{2}/.exec(String(lv.eroeffnung ?? ''))?.[0], abgabeort = String(lv.abgabeort ?? '').trim();
  return `<?xml version="1.0" encoding="UTF-8"?>\n<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA${dp}/3.2"><GAEBInfo><Version>3.2</Version><ProgSystem>Bauportal</ProgSystem><Date>${heuteIso()}</Date></GAEBInfo>`
    + `<PrjInfo><NamePrj>${xmlText(lv.projekt)}</NamePrj><Cur>EUR</Cur><CurLbl>Euro</CurLbl>${epStellen === 3 ? '<UPFracDig>3</UPFracDig>' : ''}</PrjInfo><Award><DP>${dp}</DP>`
    + `<AwardInfo><Cur>EUR</Cur><CurLbl>Euro</CurLbl>${eroeffnung ? `<OpenDate>${eroeffnung}</OpenDate>` : ''}${abgabeort ? `<SubmLoc>${xmlText(abgabeort)}</SubmLoc>` : ''}</AwardInfo>`
    + `<BoQ ID="${id()}"><BoQInfo><Name>${xmlText(lv.nummer)}</Name><LblBoQ>${xmlText(lv.name)}</LblBoQ><OutlCompl>AllTxt</OutlCompl>${bkdn}</BoQInfo><BoQBody>${body('')}</BoQBody></BoQ></Award></GAEB>\n`;
}

/** Das LV als GAEB X83 für die Bieter:innen (ohne Preise, ohne Nachträge) – derselbe Weg für „Herunterladen“ und den Anhang beim Versand. */
export function lvAlsX83(lv: Werte, positionen: { id: string; werte: Werte }[], projekt: string): { xml: string; name: string } {
  return lvAlsGaeb(lv, positionen.filter((x) => !x.werte.nachtrag), projekt, '83');
}
/** Auftrags-LV (X86, wie bisher nach der Vergabe): die Positionen mit den Preisen des Auftrags, Nachträge dabei – welche, gibt der Aufrufer. */
export function lvAlsX86(lv: Werte, positionen: { id: string; werte: Werte }[], projekt: string, ep: (q: { id: string; werte: Werte }) => number | null,
  angaben?: (q: { id: string; werte: Werte }) => string | undefined): { xml: string; name: string } {
  return lvAlsGaeb(lv, positionen, projekt, '86', ep, angaben);
}
/** Das LV ohne Nachträge als X81 (Leistungsbeschreibung, ohne Preise) oder X82 (Kostenansatz mit den geschätzten EP des LV). */
export function lvAlsPlanung(lv: Werte, positionen: { id: string; werte: Werte }[], projekt: string, dp: '81' | '82', ep: (q: { id: string; werte: Werte }) => number | null): { xml: string; name: string } {
  return lvAlsGaeb(lv, positionen.filter((x) => !x.werte.nachtrag), projekt, dp, dp === '82' ? ep : undefined);
}
function lvAlsGaeb(lv: Werte, positionen: { id: string; werte: Werte }[], projekt: string, dp: '81' | '82' | '83' | '86', ep?: (q: { id: string; werte: Werte }) => number | null,
  angaben?: (q: { id: string; werte: Werte }) => string | undefined): { xml: string; name: string } {
  const pos = nachOz(positionen), bez = bezuege(pos);
  const oz = new Map(pos.map((x) => [x.id, String(x.werte.oz ?? '')])), preis = new Map(pos.map((x) => [String(x.werte.oz ?? ''), ep?.(x) ?? null]));
  const posten = pos.map((x): Omit<GaebPosten, 'kennung'> => ({ oz: String(x.werte.oz ?? ''), art: (x.werte.art || 'normal') as GaebPosten['art'], kurztext: String(x.werte.kurztext ?? ''),
    langtext: String(x.werte.langtext ?? ''), menge: lvMenge(x), mitGp: x.werte.mit_gp === true, entfaellt: x.werte.entfaellt === true, schwerpunkt: x.werte.schwerpunkt === true, einheit: String(x.werte.einheit ?? ''), ep: null,
    ...(angaben ? { antworten: antwortenAus(String(x.werte.langtext ?? ''), angaben(x)) } : {}),
    ...(bez.zu(x.id) ? { bezug: String(bez.zu(x.id)!.werte.oz ?? '') } : {}), ...(bez.istBezug(x.id) ? { bezugsZiel: true } : {}),
    ...(istZuschlag(x.werte.art) ? { zuschlagAuf: zuschlagAuf(x.werte).map((id) => oz.get(id) ?? '').filter(Boolean) } : {}) }));
  return { xml: gaebSchreiben({ projekt, name: String(lv.name ?? ''), nummer: String(lv.nummer ?? ''), maske: lv.oz_maske, eroeffnung: lv.eroeffnung, abgabeort: lv.abgabeort }, posten, dp, ep ? (o) => preis.get(o) ?? null : undefined),
    name: `${nummerUndName(lv) || 'LV'}.X${dp}` };
}
