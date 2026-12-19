// Grundstückskarte (Anforderung 43, vorgezogen 03.12.2026): öffentliche Geodaten von Geobasis NRW als schaltbare Ebenen um die Baustelle,
// daneben die Werte (Flurstück, Fläche, Höhe, Bodenrichtwert). Die Karte holt der Server (nur Koordinaten gehen hinaus); hier die reinen
// Rechenteile: welche Ebenen es gibt, der Ausschnitt in UTM 32 (EPSG:25832) und die Antwort des Bodenrichtwerts.
// Datenlizenz Deutschland – Zero 2.0 (Geobasis NRW, BORIS-NRW, Hochwassergefahrenkarte NRW); BK50 des Geologischen Dienstes: Namensnennung 2.0.

export interface Ebene {
  id: string; titel: string; /** Pfad beim Kartendienst (Vorgabe: von NRW, www.wms.nrw.de) */ dienst: string; layer: string; format: 'image/png' | 'image/jpeg';
  /** über dem Luftbild durchsichtig */ durchsichtig: boolean; vorgabe: boolean; quelle: string;
  /** anderer Kartendienst (Entscheidung 04.12.2026): bkg – Bundesamt für Kartographie und Geodäsie; stadt – die Dienste der Städte zum Thema, im Büro hinterlegt */
  basis?: 'bkg' | 'stadt' | 'zeichnung';   // zeichnung: zeichnet das Bauportal selbst (Gebäudehöhen) – kein Kartendienst, nicht im PDF
  /** fertige Kacheln von NRW (WMTS, 18.12.2026: schneller als ein WMS-Bild je Kachel) – Pfad bis vor das Raster und Endung; dienst/layer bleiben für den PDF-Druck */
  wmts?: { pfad: string; endung: string };
  /** bei basis „stadt“: welche Dienste aus der Liste im Büro (Bebauungspläne oder Denkmäler) */
  thema?: StadtThema;
  /** nur bis zu diesem Maßstab sichtbar (Meter je Bildpunkt; der Dienst liefert darüber nichts, z. B. Kataster bis 1:5 500) */
  bis?: number;
  /** Deckkraft ab Werk in % (ohne Angabe 100) – einstellbar je Ebene (Wunsch 04.12.2026); die blasse Karte 45 als ruhiger Hintergrund */
  deckkraft?: number;
  /** eigene Legende statt der Bilder des Dienstes – wo dieser je Layer nur leere Kästchen liefert (BORIS: 14 Layer, je ein rotes Quadrat) */
  zeichen?: { linie?: string; zahl?: boolean; text: string }[];
  /** ausführliche Erklärung zum Aufklappen unter der Legende (Wunsch 04.12.2026) – je Eintrag Kürzel und Bedeutung */
  erklaerung?: { titel: string; zeilen: [string, string][] }[];
}
/** Reihenfolge = von unten nach oben. Zuerst Kataster (Entscheidung 30.11.2026). */
export const EBENEN: Ebene[] = [
  // blasse Grundkarte (DTK schwarz-weiß, hell gezeigt): Hintergrund für farbige Ebenen – eine Ebene wie jede andere, ab Werk an
  { id: 'blass', titel: 'Blasse Karte (Hintergrund)', dienst: '/geobasis/wms_nw_dtk', layer: 'nw_dtk_sw', wmts: { pfad: '/geobasis/wmts_nw_dtk/tiles/nw_dtk_sw', endung: '.png' }, format: 'image/png', durchsichtig: false, vorgabe: true, deckkraft: 45, quelle: 'Geobasis NRW, DTK' },
  // Grundkarte für die Übersicht (App „Karte“): Topographische Karte, in allen Maßstäben
  { id: 'karte', titel: 'Topographische Karte', dienst: '/geobasis/wms_nw_dtk', layer: 'nw_dtk_col', wmts: { pfad: '/geobasis/wmts_nw_dtk/tiles/nw_dtk_col', endung: '.png' }, format: 'image/png', durchsichtig: false, vorgabe: false, quelle: 'Geobasis NRW, DTK' },
  { id: 'luftbild', titel: 'Luftbild', dienst: '/geobasis/wms_nw_dop', layer: 'nw_dop_rgb', wmts: { pfad: '/geobasis/wmts_nw_dop/tiles/nw_dop', endung: '' }, format: 'image/jpeg', durchsichtig: false, vorgabe: false, quelle: 'Geobasis NRW, DOP' },
  { id: 'gelaende', titel: 'Gelände (Schummerung)', dienst: '/geobasis/wms_nw_dgm-schummerung', layer: 'nw_dgm-schummerung_pan', format: 'image/png', durchsichtig: false, vorgabe: false, quelle: 'Geobasis NRW, DGM' },
  // Weitere Karten wie in TIM-online (Wunsch 19.12.2026): Amtliche Basiskarte, historische Karten, Höhenlinien – alle von Geobasis NRW
  { id: 'abk', titel: 'Amtliche Basiskarte (ABK)', dienst: '/geobasis/wms_nw_abk', layer: 'nw_abk_col', format: 'image/png', durchsichtig: false, vorgabe: false, quelle: 'Geobasis NRW, ABK' },
  { id: 'uraufnahme', titel: 'Historisch: Uraufnahme 1836–1850', dienst: '/geobasis/wms_nw_uraufnahme', layer: 'nw_uraufnahme_rw', format: 'image/png', durchsichtig: false, vorgabe: false, quelle: 'Geobasis NRW, Preußische Uraufnahme' },
  { id: 'neuaufnahme', titel: 'Historisch: Neuaufnahme 1891–1912', dienst: '/geobasis/wms_nw_neuaufnahme', layer: 'nw_neuaufnahme', format: 'image/png', durchsichtig: false, vorgabe: false, quelle: 'Geobasis NRW, Preußische Neuaufnahme' },
  { id: 'hoehenlinien', titel: 'Höhenlinien und Höhenpunkte', dienst: '/geobasis/wms_nw_hl_hp', layer: 'nw_hl_hp_hoehenlinien,nw_hl_hp_hoehenpunkte', format: 'image/png', durchsichtig: true, vorgabe: false, quelle: 'Geobasis NRW, Höhenlinien aus dem DGM1' },
  { id: 'versickerung', titel: 'Boden: Versickerungseignung', dienst: '/gd/bk050', layer: 'Versickerungseignung', format: 'image/png', durchsichtig: true, vorgabe: false, quelle: 'Geologischer Dienst NRW, BK50' },
  { id: 'erdwaerme', titel: 'Erdwärme: Wärmeleitfähigkeit bis 2 m', dienst: '/gd/bk050', layer: '2_Meter_Waermeleitfaehigkeit_in_W_m_K', format: 'image/png', durchsichtig: true, vorgabe: false, quelle: 'Geologischer Dienst NRW, BK50 (Erdwärmekollektoren)' },
  // Gefährdungspotenziale des Untergrundes (GDU, Bürgerversion): Bergbau, Methan, Karst, Erdbeben – anonymisiert in 500-m-Quadraten
  { id: 'untergrund', titel: 'Untergrund: Karst, Gas, Erdbeben (500-m-Raster)', dienst: '/gd/wms_nw_inspire-gdu', layer: 'Planquadrate500m,NZ.HazardArea', format: 'image/png', durchsichtig: true, vorgabe: false, quelle: 'Geologischer Dienst NRW und Bezirksregierung Arnsberg, GDU' },
  // Bergbau (Wunsch 04.12.2026): die Bergbauberechtigungen der Bezirksregierung Arnsberg – Bergwerksfelder, gültige und erloschene;
  // die Gefährdungspotenziale oben sind öffentlich nur je 500-m-Quadrat und ohne Bergbau zu haben (Layer 0–16 des Dienstes, je Art)
  { id: 'bergbau', titel: 'Bergbau: Bergwerksfelder (Berechtigungen)', dienst: '/wms/bebu', layer: '0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16', format: 'image/png', durchsichtig: true, vorgabe: false, deckkraft: 70, quelle: 'Bezirksregierung Arnsberg, Bergbauberechtigungen in NRW' },
  { id: 'starkregen', titel: 'Starkregen (außergewöhnliches Ereignis)', basis: 'bkg', dienst: '/wms_starkregen', layer: 'nw_tiefe_agw', format: 'image/png', durchsichtig: true, vorgabe: false, quelle: '© GeoBasis-DE / BKG, Hinweiskarte Starkregengefahren (dl-de/by-2-0)' },
  { id: 'hochwasser', titel: 'Hochwasser HQ100', dienst: '/umwelt/HW_Gefahrenkarte', layer: 'Tiefen_Ueberflutungsgebiet_mw,Grenze_der_ueberfluteten_Gebiete_mw', format: 'image/png', durchsichtig: true, vorgabe: false, quelle: 'Land NRW, Hochwassergefahrenkarte' },
  { id: 'bodenrichtwert', titel: 'Bodenrichtwerte', dienst: '/boris/wms_nw_brw', layer: '2,3,5,6,8,9,11,12,14,15,17,18,20,21', format: 'image/png', durchsichtig: true, vorgabe: false, quelle: 'BORIS-NRW',
    zeichen: [{ linie: '#d7191c', text: 'Grenze einer Bodenrichtwertzone' }, { zahl: true, text: 'Bodenrichtwert in €/m² (steht in der Zone)' }],
    // Kürzel hinter dem Wert in der Zone (ImmoWertV, BORIS-NRW) – Wert und Stichtag am Punkt stehen rechts bei den Werten
    erklaerung: [
      { titel: 'Entwicklungszustand', zeilen: [['B', 'baureifes Land'], ['R', 'Rohbauland'], ['E', 'Bauerwartungsland'], ['LF', 'Fläche der Land- oder Forstwirtschaft'], ['SF', 'sonstige Fläche']] },
      { titel: 'Art der Nutzung', zeilen: [['W', 'Wohnbaufläche'], ['M', 'gemischte Baufläche'], ['MI', 'Mischgebiet'], ['MK', 'Kerngebiet'], ['G', 'gewerbliche Baufläche'], ['GE', 'Gewerbegebiet'], ['GI', 'Industriegebiet'], ['S', 'Sonderbaufläche'], ['A', 'Acker'], ['GR', 'Grünland'], ['F', 'forstwirtschaftliche Fläche']] },
      { titel: 'Beitragszustand', zeilen: [['ebf', 'erschließungsbeitrags- und kostenerstattungsbeitragsfrei'], ['ebpf', 'erschließungsbeitrags- und kostenerstattungsbeitragspflichtig']] },
      { titel: 'Weitere Angaben', zeilen: [['WGFZ', 'wertrelevante Geschossflächenzahl'], ['GRZ', 'Grundflächenzahl'], ['I, II …', 'Zahl der Vollgeschosse']] },
    ] },
  // Bebauungspläne und Denkmäler gibt es nur je Stadt: die Dienste stehen im Büro (Verwaltung → Büro → Kartendienste), Adresse und Layer kommen von dort
  { id: 'denkmal', titel: 'Denkmäler (Dienste der Städte)', basis: 'stadt', thema: 'denkmal', dienst: '', layer: '', format: 'image/png', durchsichtig: true, vorgabe: false, deckkraft: 70, quelle: 'Denkmallisten der Städte – keine Rechtsauskunft' },
  { id: 'bplan', titel: 'Bebauungspläne (Dienste der Städte)', basis: 'stadt', thema: 'bplan', dienst: '', layer: '', format: 'image/png', durchsichtig: true, vorgabe: false, deckkraft: 60, quelle: 'Bebauungspläne der Städte – keine Rechtsauskunft' },
  { id: 'kataster', titel: 'Kataster (Flurstücke, Gebäude)', dienst: '/geobasis/wms_nw_alkis', layer: 'adv_alkis_flurstuecke,adv_alkis_gebaeude', format: 'image/png', durchsichtig: true, vorgabe: true, bis: 1.5, quelle: 'Geobasis NRW, ALKIS' },
  // Gebäudehöhen (Wunsch 05.12.2026, als Ebene seit 09.12.2026): die Gebäude aus dem 3D-Gebäudemodell LoD2 nach Höhe getönt – zeichnet das Bauportal
  // selbst (ui/gebaeudehoehen.tsx), schichtet sich aber wie jede Ebene; weiter weg wären es zu viele Gebäude
  { id: 'hoehen', titel: 'Gebäudehöhen (3D-Gebäudemodell)', basis: 'zeichnung', dienst: '', layer: '', format: 'image/png', durchsichtig: true, vorgabe: false, bis: 1.6, deckkraft: 75,
    quelle: 'Geobasis NRW, 3D-Gebäudemodell LoD2', zeichen: [{ text: 'hell: niedrig – dunkel: 30 m und höher' }, { zahl: true, text: 'Höhe in m (ganz nah dran)' }] },
];
export const ebene = (id: string) => EBENEN.find((x) => x.id === id);

// Kachelraster von NRW (WMTS „EPSG_25832_16“, Capabilities von wmts.nrw.de, 18.12.2026): Ursprung oben links, Ebenen 00–16, je 256 Bildpunkte;
// Meter je Bildpunkt = Maßstabszahl × 0,28 mm. Alle Ebenen der Karte nutzen dieses Raster – die fertigen Kacheln von NRW direkt, die übrigen
// Dienste werden auf genau dieselben Kacheln angefragt.
export const RASTER = { e: -46133.17, n: 6301219.54, name: 'EPSG_25832_16', massstab16: 266.5911979812214 };
/** Meter je Bildpunkt einer Ebene des Rasters */
const ebeneMpp = (z: number) => RASTER.massstab16 * 2 ** (16 - z) * 0.00028;
/** Maßstäbe der Karte: Meter je Bildpunkt (fein → grob) – Ebene 16 bis 6 des Rasters (rund 7,5 cm bis 76 m je Bildpunkt). */
export const STUFEN = Array.from({ length: 11 }, (_, i) => ebeneMpp(16 - i));   // die groben für die Übersicht aller Baustellen
export const STUFE_AB_WERK = 1;
/** Ebene des Rasters zu einer Stufe der Karte („00“–„16“) */
export const rasterEbene = (stufe: number) => String(16 - stufe).padStart(2, '0');
/** Adresse einer fertigen Kachel von NRW */
export const wmtsAdresse = (basis: string, e: Ebene, stufe: number, i: number, j: number) => `${basis}${e.wmts!.pfad}/${RASTER.name}/${rasterEbene(stufe)}/${i}/${j}${e.wmts!.endung}`;

export type Ausschnitt = [number, number, number, number];   // Rechtswert/Hochwert links unten, rechts oben (EPSG:25832)
/** Ausschnitt um die Mitte (e, n) für ein Bild von b × h Bildpunkten. */
export const ausschnitt = (e: number, n: number, mpp: number, b: number, h: number): Ausschnitt =>
  [e - (b / 2) * mpp, n - (h / 2) * mpp, e + (b / 2) * mpp, n + (h / 2) * mpp].map((x) => Math.round(x * 100) / 100) as Ausschnitt;

/** Grob in NRW (UTM 32, mit Rand) – mehr fragt der Server bei den Kartendiensten nicht an. */
export const inNrwUtm = (a: Ausschnitt) => a[0] >= 250000 && a[2] <= 560000 && a[1] >= 5560000 && a[3] <= 5850000 && a[2] > a[0] && a[3] > a[1] && a[2] - a[0] <= 110000 && a[3] - a[1] <= 110000;   // bis etwa 100 km (Übersicht in der App „Karte“)

/** Ausschnitt aus der Adresse lesen („e1,n1,e2,n2“) – null, wenn er nicht taugt. */
export function ausschnittLesen(t: string): Ausschnitt | null {
  const z = t.split(',').map(Number);
  if (z.length !== 4 || z.some((x) => !Number.isFinite(x))) return null;
  const a = z as Ausschnitt;
  return inNrwUtm(a) ? a : null;
}

/** Adresse der Kartenabfrage (WMS 1.3.0, EPSG:25832: Achsen Rechtswert, Hochwert). */
export function getMap(basis: string, e: Ebene, a: Ausschnitt, b: number, h: number): string {
  return `${basis}${e.dienst}?${new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: e.layer, STYLES: '', CRS: 'EPSG:25832',
    BBOX: a.join(','), WIDTH: String(b), HEIGHT: String(h), FORMAT: e.format, TRANSPARENT: e.durchsichtig ? 'TRUE' : 'FALSE' })}`;
}
/** Sachabfrage am Punkt (Mitte eines kleinen Ausschnitts). */
export function getFeatureInfo(basis: string, e: Ebene, x: number, y: number, format: string): string {
  const a = ausschnitt(x, y, 1, 101, 101);
  return `${basis}${e.dienst}?${new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo', LAYERS: e.layer, QUERY_LAYERS: e.layer, STYLES: '', CRS: 'EPSG:25832',
    BBOX: a.join(','), WIDTH: '101', HEIGHT: '101', I: '50', J: '50', INFO_FORMAT: format, FEATURE_COUNT: '10' })}`;
}

/** Sachabfrage am Punkt bei einem beliebigen Dienst (z. B. dem einer Stadt für Bebauungspläne). */
export function infoBei(adresse: string, layer: string, x: number, y: number, format: string): string {
  const u = new URL(adresse), a = ausschnitt(x, y, 1, 101, 101);
  for (const [k, v] of Object.entries({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo', LAYERS: layer, QUERY_LAYERS: layer, STYLES: '', CRS: 'EPSG:25832',
    BBOX: a.join(','), WIDTH: '101', HEIGHT: '101', I: '50', J: '50', INFO_FORMAT: format, FEATURE_COUNT: '10' })) u.searchParams.set(k, v);
  return u.toString();
}
/** Links aus einer Sachabfrage (HTML oder Text): Adressen mit http(s), je einmal, mit dem Text des Links bzw. dem Dateinamen – z. B. das PDF
 *  eines Bebauungsplans. Bilder (Symbole des Dienstes) und Adressen des Dienstes selbst zählen nicht. */
export function linksAus(text: string, dienst: string): { text: string; url: string }[] {
  const aus = new Map<string, string>(), host = new URL(dienst).host;
  const sauber = (u: string) => u.replace(/&amp;/g, '&').replace(/[)\].,;'"]+$/, '');
  const dazu = (u: string, t?: string) => {
    let x: URL; try { x = new URL(sauber(u), dienst); } catch { return; }
    if (!/^https?:$/.test(x.protocol) || /(^|\.)(w3\.org|opengis\.net|inspire\.ec\.europa\.eu)$/i.test(x.hostname) || /\.(png|gif|jpe?g|svg|ico|css|js)$/i.test(x.pathname) || (x.host === host && /request=/i.test(x.search))) return;
    const name = (t ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (!aus.has(x.toString())) aus.set(x.toString(), name && !/^https?:/i.test(name) ? name : (() => { const l = x.pathname.split('/').filter(Boolean).pop() ?? x.host; try { return decodeURIComponent(l); } catch { return l; } })());
  };
  // Antworten mit mehreren Objekten (z. B. mehrere Bebauungspläne an einem Punkt): der Name des Objekts kommt vor den Linktext
  const namen = [...text.matchAll(/<(?:b|th|td)[^>]*>\s*(?:offizieller\s+)?name\s*:?\s*<\/(?:b|th|td)>(?:\s*<\/td>\s*<td[^>]*>)?\s*([^<]+)</gi)].map((n) => ({ bei: n.index, name: n[1]!.trim() }));
  for (const m of text.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const n = namen.filter((x) => x.bei < m.index).pop()?.name;
    dazu(m[1]!, n ? `${n}: ${m[2]}` : m[2]);
  }
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) dazu(m[0]);
  return [...aus].map(([url, t]) => ({ text: t, url })).slice(0, 20);
}

export interface Richtwert { wert: number | null; einheit: string; zone: string; nutzung: string; stichtag: string; weitere: [string, string][] }
const leer = (v: unknown) => v == null || String(v).trim() === '' || /^(null|0000-00-00)$/i.test(String(v).trim());
const zahl = (v: unknown) => { const n = Number(String(v).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
/** Bodenrichtwerte aus der Sachabfrage (GeoJSON): je Zone der Wert in €/m², Nutzung, Stichtag, dazu weitere Angaben der Zone.
 *  Die Feldnamen folgen VBORIS (brw, nutzung/entw, stag, brzname …); Unbekanntes kommt unter „weitere“. */
export function richtwerteLesen(json: string): Richtwert[] {
  let d: { features?: { properties?: Record<string, unknown> }[] };
  try { d = JSON.parse(json) as typeof d; } catch { return []; }
  const aus: Richtwert[] = [];
  for (const f of d.features ?? []) {
    const p = Object.fromEntries(Object.entries(f.properties ?? {}).filter(([, v]) => !leer(v)).map(([k, v]) => [k.toLowerCase(), v])) as Record<string, unknown>;
    const k = (...namen: string[]) => namen.map((n) => p[n]).find((v) => v != null);
    const brwKey = Object.keys(p).find((x) => x === 'brw' || x === 'bodenrichtwert' || /^brw(_|$)/.test(x) && !/label|kz|art|txt/.test(x));
    const wert = brwKey ? zahl(p[brwKey]) : null;
    if (wert == null && !k('brzname', 'zonenname', 'wnum')) continue;
    const genutzt = new Set([brwKey, 'brzname', 'zonenname', 'wnum', 'nutzung', 'nuta', 'entw', 'art', 'stag', 'stichtag', 'objectid', 'shape', 'gml_id', 'fid']);
    aus.push({ wert, einheit: '€/m²', zone: String(k('brzname', 'zonenname', 'wnum') ?? ''), nutzung: String(k('nutzung', 'nuta', 'art', 'entw') ?? ''),
      stichtag: String(k('stag', 'stichtag') ?? '').slice(0, 10),
      weitere: Object.entries(p).filter(([x, v]) => !genutzt.has(x) && typeof v !== 'object').slice(0, 8).map(([x, v]) => [x, String(v)]) });
  }
  // gleiche Zone nur einmal (Fläche und Beschriftung liefern dieselbe)
  return aus.filter((r, i) => aus.findIndex((s) => s.wert === r.wert && s.zone === r.zone && s.nutzung === r.nutzung) === i);
}

/** Kartendienste der Städte (im Büro, je Zeile „Stadt | https://…WMS-Adresse | Layer [| Thema]“; Thema „Denkmal“, sonst Bebauungspläne –
 *  Denkmallisten führt in NRW jede Stadt selbst, Wunsch 27.11.2026). Nur https, kein Name einer Maschine im eigenen Netz – die Adresse trägt
 *  die Büroleitung ein, der Server fragt dort nur Kartenbilder ab. */
export type StadtThema = 'bplan' | 'denkmal';
export interface StadtDienst { stadt: string; adresse: string; layer: string }
/** Vorgabe, solange im Büro nichts steht: die Bebauungsplanübersicht des Regionalverbands Ruhr (Umringe der rechtskräftigen Pläne aller
 *  Städte der Metropole Ruhr, auch Essen) – weitere Städte oder genauere Dienste trägt die Büroleitung ein. */
export const BPLAN_VORGABE = 'Metropole Ruhr (RVR) | https://geodaten.metropoleruhr.de/inspire/bodennutzung/metropoleruhr | bplan';
const themaVon = (t: string | undefined): StadtThema => (/denkmal/i.test(t ?? '') ? 'denkmal' : 'bplan');
/** Die Dienste eines Themas; ohne eigene Bebauungsplan-Dienste gilt für Bebauungspläne die Vorgabe (RVR). */
export function stadtDienste(text: unknown, thema: StadtThema): StadtDienst[] {
  const zeilen = String(text ?? '').split('\n').map((z) => z.split('|').map((x) => x.trim())).filter((t) => t.length >= 3 && t[1]);
  const eigene = zeilen.filter((t) => themaVon(t[3]) === thema);
  const liste = eigene.length || thema !== 'bplan' ? eigene : [BPLAN_VORGABE.split('|').map((x) => x.trim())];
  return liste.flatMap(([stadt, adresse, layer]) => {
    let u: URL; try { u = new URL(adresse!); } catch { return []; }
    if (u.protocol !== 'https:' || /^(localhost|\d+\.\d+\.\d+\.\d+|\[.*\])$/i.test(u.hostname) || !u.hostname.includes('.') || !layer) return [];
    for (const k of [...u.searchParams.keys()]) if (/^(service|request|version|layers|styles|crs|srs|bbox|width|height|format|transparent)$/i.test(k)) u.searchParams.delete(k);
    return [{ stadt: stadt!, adresse: u.toString().replace(/\?$/, ''), layer: layer! }];
  });
}
/** Kartenabfrage bei einem Dienst einer Stadt (wie getMap, die Adresse kann schon Angaben wie map=… tragen). */
export function getMapBei(adresse: string, layer: string, a: Ausschnitt, b: number, h: number): string {
  const u = new URL(adresse);
  for (const [k, v] of Object.entries({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '', CRS: 'EPSG:25832', BBOX: a.join(','), WIDTH: String(b), HEIGHT: String(h), FORMAT: 'image/png', TRANSPARENT: 'TRUE' })) u.searchParams.set(k, v);
  return u.toString();
}

/** Ist die Ebene bei diesem Maßstab zu sehen? */
export const sichtbar = (e: Ebene, mpp: number) => !e.bis || mpp <= e.bis;
/** Kommt aus einem Kartendienst (Kacheln, PDF, Legende vom Dienst) – nicht die Zeichnungen des Bauportals. */
export const ausDienst = (e: Ebene) => e.basis !== 'zeichnung';
/** Die Bilder von unten nach oben: in der gewählten Reihenfolge die eingeschalteten und bei diesem Maßstab sichtbaren Ebenen – genau die,
 *  die eingeschaltet sind (die blasse Karte ist eine Ebene wie jede andere und lässt sich ausschalten, 04.12.2026). */
export const schichten = (reihe: string[], an: Set<string>, mpp: number): Ebene[] =>
  reihe.map(ebene).filter((e): e is Ebene => !!e && an.has(e.id) && sichtbar(e, mpp));
/** Reihenfolge aus dem Gespeicherten: bekannte Ebenen in dieser Folge, neue (später dazugekommene) an ihrer Stelle ab Werk. */
export function reiheLesen(gemerkt: unknown): string[] {
  const g = Array.isArray(gemerkt) ? gemerkt.filter((x): x is string => typeof x === 'string' && !!ebene(x)) : [];
  const rest = EBENEN.map((e) => e.id).filter((id) => !g.includes(id));
  const aus = [...g];
  for (const id of rest) { const i = EBENEN.findIndex((e) => e.id === id), vor = EBENEN.slice(0, i).map((e) => e.id).filter((x) => aus.includes(x)).pop(); aus.splice(vor ? aus.indexOf(vor) + 1 : 0, 0, id); }
  return aus;
}
/** Legende eines Layers aus den Fähigkeiten (GetCapabilities) des Dienstes: die erste LegendURL des Layers, sonst null. */
export function legendeAus(xml: string, layer: string): string | null {
  const i = xml.search(new RegExp(`<Name>\\s*${layer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*</Name>`));
  if (i < 0) return null;
  const rest = xml.slice(i), ende = rest.search(/<Layer[\s>]|<\/Layer>/);
  const teil = ende < 0 ? rest : rest.slice(0, ende);
  const m = /<LegendURL[\s\S]*?xlink:href="([^"]+)"/.exec(teil);
  return m ? m[1]!.replace(/&amp;/g, '&') : null;
}
/** GetLegendGraphic (wenn der Dienst keine LegendURL nennt). */
export const getLegend = (basis: string, e: Ebene, layer: string) => `${basis}${e.dienst}?${new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetLegendGraphic', LAYER: layer, FORMAT: 'image/png', SLD_VERSION: '1.1.0' })}`;

// ---------- Kacheln (Wunsch 04.12.2026: schneller, mit Zwischenspeicher) ----------
// Statt eines Bilds je Ausschnitt ein festes Raster je Maßstab: 256 × 256 Bildpunkte im Kachelraster von NRW (Spalte i nach rechts, Zeile j
// nach unten ab dem Ursprung oben links). Beim Verschieben kommen nur die neuen Ränder dazu; jede Kachel hat eine feste Adresse – Browser und
// Server merken sie sich.
export const KACHEL = 256;
export const kachelAusschnitt = (stufe: number, i: number, j: number): Ausschnitt => {
  const k = KACHEL * STUFEN[stufe]!;
  return [RASTER.e + i * k, RASTER.n - (j + 1) * k, RASTER.e + (i + 1) * k, RASTER.n - j * k].map((x) => Math.round(x * 100) / 100) as Ausschnitt;
};
/** Die Kacheln, die einen Ausschnitt (Mitte, Maßstab, b × h Bildpunkte) bedecken – mit einem Rand von einer Kachel (schon geladen,
 *  wenn man verschiebt); links/oben: Lage im Bild in Bildpunkten. */
export function kachelnFuer(mitte: { e: number; n: number }, stufe: number, b: number, h: number, rand = 1): { i: number; j: number; links: number; oben: number }[] {
  const mpp = STUFEN[stufe]!, k = KACHEL * mpp;
  const x0 = mitte.e - (b / 2) * mpp, y1 = mitte.n + (h / 2) * mpp, x1 = mitte.e + (b / 2) * mpp, y0 = mitte.n - (h / 2) * mpp;
  const aus: { i: number; j: number; links: number; oben: number }[] = [];
  for (let j = Math.floor((RASTER.n - y1) / k) - rand; j <= Math.floor((RASTER.n - y0) / k) + rand; j++)
    for (let i = Math.floor((x0 - RASTER.e) / k) - rand; i <= Math.floor((x1 - RASTER.e) / k) + rand; i++)
      aus.push({ i, j, links: Math.round((RASTER.e + i * k - x0) / mpp), oben: Math.round((y1 - (RASTER.n - j * k)) / mpp) });
  return aus;
}

/** Messen in der Karte (Wunsch 19.12.2026, wie in TIM-online): Punkte in UTM 32 – Meter direkt aus den Koordinaten. */
export type Messpunkt = { e: number; n: number };
/** Länge des Linienzugs in m (bei „ringsum“ zurück zum ersten Punkt – der Umfang einer Fläche) */
export function streckeLaenge(p: Messpunkt[], ringsum = false): number {
  const q = ringsum && p.length > 2 ? [...p, p[0]!] : p;
  let s = 0; for (let i = 1; i < q.length; i++) s += Math.hypot(q[i]!.e - q[i - 1]!.e, q[i]!.n - q[i - 1]!.n);
  return s;
}
/** Fläche des Vielecks in m² (Gaußsche Trapezformel); unter drei Punkten 0 */
export function flaecheInhalt(p: Messpunkt[]): number {
  if (p.length < 3) return 0;
  let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!; s += a.e * b.n - b.e * a.n; }
  return Math.abs(s) / 2;
}
/** Derselbe Ort in TIM-online (Parameter center und scale laut Hilfe von TIM-online, Koordinaten in UTM 32) */
export const timOnlineAdresse = (e: number, n: number, massstab: number) =>
  `https://www.tim-online.nrw.de/tim-online2/?center=${Math.round(e)},${Math.round(n)}&scale=${Math.round(massstab)}`;
