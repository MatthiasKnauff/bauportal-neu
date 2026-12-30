// Umstellung 24.12.2026: Die Antwortfelder des früheren Assistenten am Gebäude entfallen, an ihre Stelle treten Angaben mit Beleg (Plan-Dokument). Was jemand dort
// eingetragen hatte, bleibt als Satz in der Notiz des Gebäudes stehen – als Aussage bräuchte es einen Beleg, und den vergibt niemand still. Läuft einmal je Datenbank.
import { kommaText } from '../kern/werttext';
import type { Verbindung } from './db';

const BEREICHE = { rohbau: 'Tragwerk, Wände, Decken (Rohbau)', dach: 'Dach', fassade: 'Fassade, Dämmung', fenster: 'Fenster, Außentüren', tueren: 'Innentüren', boeden: 'Böden (Estrich, Belag)', waende: 'Oberflächen Wände, Decken', baeder: 'Bäder, Sanitär', kuechen: 'Küchen', heizung: 'Heizung', elektro: 'Elektro, Daten, Rauchmelder', lueftung: 'Lüftung', keller: 'Keller', barrierefrei: 'Treppenhaus, Aufzug', brandschutz: 'Brandschutz', schadstoffe: 'Schadstoffe', aussenanlagen: 'Außenanlagen', tiefgarage: 'Tiefgarage', haustechnik: 'Haustechnik (alt)' };
/** Die Felder mit ihrem Titel und ihren Antworten, wie sie dort standen. */
const FELDER: Record<string, [titel: string, antworten?: Record<string, string>]> = {
  bereiche: ['Was wird im Bestand erneuert', BEREICHE],
  bereiche_neu: ['Was kommt im Bestand neu dazu', BEREICHE],
  bereiche_rueckbau: ['Was fällt ersatzlos weg', BEREICHE],
  nutzung_vorher: ['Gebäudeart bisher', { efh: 'Ein-/Zweifamilienhaus', mfh: 'Mehrfamilienhaus', wohnung: 'Wohnung', wohn_geschaeft: 'Wohn- und Geschäftshaus', buero: 'Büro / Verwaltung', bildung: 'Schule / Kita', gesundheit: 'Pflege / Gesundheit', gewerbe: 'Halle / Gewerbe', handel: 'Handel / Gastro / Hotel', tier: 'Tierheim / Tierhaltung', sonder: 'Sonderbau / Sonstiges', garage: 'Garage / Tiefgarage', landwirtschaft: 'Landwirtschaft' }],
  aufzug: ['Aufzug'],
  saniert_flaechen: ['Flächen der sanierten Wohnungen bzw. des Ausbaus in m²'],
  je_wohnung: ['Kosten je Wohnung getrennt ausweisen'],
  anbau_flaeche: ['Anbau: Wohn-/Nutzfläche in m²'],
  anbau_geschosse: ['Anbau: Geschosse'],
  anbau_keller: ['Anbau: Keller / Gründung', { ohne: 'kein Keller – Bodenplatte', wu: 'Keller aus WU-Beton', gemauert: 'Keller gemauert' }],
  anbau_dachform: ['Anbau: Dach', { flach: 'Flachdach', pult: 'Pultdach', sattel: 'Satteldach' }],
  aufstockung_flaeche: ['Aufstockung: Wohn-/Nutzfläche in m²'],
  aufstockung_geschosse: ['Aufstockung: Geschosse'],
  aufstockung_bauweise: ['Aufstockung: Bauweise', { holzrahmen: 'Holzrahmenbau', brettsperrholz: 'Brettsperrholz', massiv: 'Massivbau' }],
  aufstockung_dachform: ['Aufstockung: Dach', { flach: 'Flachdach', pult: 'Pultdach', sattel: 'Satteldach' }],
  denkmal: ['Denkmal'],
  dachdeckung: ['Dachdeckung', { ziegel: 'Dachziegel / Betondachstein', schiefer: 'Schiefer', bitumen: 'Bitumenbahnen', kunststoff: 'Kunststoffbahnen', gruen: 'Gründach', metall: 'Metall (Stehfalz)' }],
  fassade: ['Fassade', { putz: 'Putzfassade', wdvs: 'WDVS mit Putz', klinker: 'Klinker', vhf: 'vorgehängt hinterlüftet', holz: 'Holzfassade', keine: 'keine Arbeiten' }],
  fenster: ['Fenster', { kunststoff: 'Kunststoff', holz: 'Holz', holzalu: 'Holz-Alu', alu: 'Aluminium' }],
  dachfenster: ['Dachflächenfenster'],
  balkon: ['Balkon / Terrasse', { keine: 'keine', terrasse: 'Terrasse am Haus', balkon: 'Balkon je Wohnung', beides: 'Terrasse und Balkone' }],
  garage: ['Garage / Carport', { keine: 'keine', carport: 'Carport', garage: 'Fertiggarage', doppel: 'Doppelgarage' }],
  heizung: ['Wärmeerzeuger', { bleibt: 'unverändert', wp_luft: 'Luft-Wasser-Wärmepumpe', wp_sole: 'Sole-Wärmepumpe mit Erdsonden', gas: 'Gas-Brennwert', fernwaerme: 'Fernwärme', pellet: 'Pelletkessel' }],
  kamin: ['Kaminofen mit Schornstein', { nein: 'nein', ja: 'ja' }],
  lueftung: ['Lüftung', { fenster: 'Fensterlüftung', dezentral: 'dezentrale Geräte', zentral: 'zentral mit Wärmerückgewinnung' }],
  waermeverteilung: ['Wärmeverteilung', { fbh: 'Fußbodenheizung', heizkoerper: 'Heizkörper' }],
  pv: ['Photovoltaik', { keine: 'keine', pv: 'PV-Anlage', pv_speicher: 'PV mit Speicher' }],
  estrich: ['Estrich', { zement: 'Zementestrich', calciumsulfat: 'Calciumsulfat-Fließestrich', trocken: 'Trockenestrich' }],
  innenausbau: ['Wände und Decken innen', { putz: 'Innenputz', trockenbau: 'Trockenbau', beides: 'Putz und Trockenbau' }],
  bodenbelag: ['Bodenbelag', { parkett: 'Parkett', massivparkett: 'Massivparkett', vinyl: 'Vinyl / Designbelag', teppich: 'Teppich', fliesen: 'Fliesen' }],
  baeder: ['Bäder'],
  badausstattung: ['Ausstattung der Bäder', { standard: 'Standard', barrierefrei: 'barrierefrei / gehoben' }],
  wc: ['Gäste-WC'],
  treppe: ['Treppen', { beton: 'Stahlbeton mit Belag', holz: 'Holz', stahl: 'Stahl' }],
  sonnenschutz: ['Sonnenschutz', { keiner: 'keiner', rollladen: 'Rollläden', raffstore: 'Raffstores' }],
  elektro: ['Elektro-Ausstattung', { einfach: 'einfach', mittel: 'mittel', gehoben: 'gehoben', smarthome: 'Smart Home' }],
  bodenklasse: ['Baugrund', { leicht: 'leicht lösbar', mittel: 'mittelschwer lösbar', schwer: 'schwer lösbar / Fels' }],
  grundwasser: ['Grundwasser im Bereich des Kellers', { nein: 'nein', ja: 'ja' }],
  entsorgung: ['Boden entsorgen als', { z0: 'Z0', z11: 'Z1.1', z12: 'Z1.2', z2: 'Z2' }],
  baustelle: ['Lage der Baustelle', { frei: 'frei', luecke: 'Baulücke', hang: 'Hang' }],
  aussenanlagen: ['Außenanlagen mitrechnen', { nein: 'nein', ja: 'ja' }],
  erschliessung: ['Öffentliche Erschließung mitrechnen', { nein: 'nein', ja: 'ja' }],
  tg_stellplaetze: ['Tiefgarage: Stellplätze'],
  bestandskeller: ['Was passiert mit dem Keller', { bleibt: 'keiner / unverändert', aussen: 'von außen abdichten', innen: 'von innen abdichten', beides: 'außen und innen', ausbau: 'abdichten und ausbauen' }],
  tragwerk: ['Tragwerk', { massiv: 'Massivbau (Mauerwerk)', stahlbeton: 'Stahlbeton', holzrahmen: 'Holzrahmenbau', brettsperrholz: 'Brettsperrholz', gemischt: 'gemischt' }],
};
/** Am Gebäudeteil gab es davon diese; am Gebäude alle außer dem Tragwerk – das gilt weiter für das ganze Haus. */
const AM_TEIL = ['tragwerk', 'dachdeckung', 'fassade', 'fenster', 'lueftung', 'waermeverteilung', 'estrich', 'innenausbau', 'bodenbelag'], AM_GEBAEUDE = Object.keys(FELDER).filter((f) => f !== 'tragwerk');

const satz = (z: Record<string, unknown>, felder: string[]): string => felder.flatMap((f) => {
  const w = z[f], [titel, antworten] = FELDER[f]!; if (w == null || w === '' || w === false) return [];
  return [`${titel}: ${w === true ? 'ja' : antworten ? String(w).split(',').map((x) => antworten[x] ?? x).join(', ') : kommaText(w)}`]; }).join(' · ');

export async function antwortfelderEntfallen(c: Pick<Verbindung, 'query'>): Promise<void> {
  const da = async (tabelle: string, felder: string[]) => (await c.query('select column_name from information_schema.columns where table_schema = current_schema() and table_name = $1 and column_name = any($2)', [tabelle, felder])).rows.map((r) => String(r.column_name));
  const g = await da('o_gebaeude', AM_GEBAEUDE), t = await da('o_gebaeudeteil', AM_TEIL);
  if (!g.length && !t.length) return;
  await c.query("select set_config('bp.system', 'an', true)");   // Umstellung durch das Programm selbst
  const notizen = new Map<string, string[]>(), dazu = (id: string, text: string) => notizen.set(id, [...(notizen.get(id) ?? []), text]);
  for (const z of (await c.query('select * from o_gebaeude order by id')).rows) { const s = satz(z, AM_GEBAEUDE.filter((f) => g.includes(f))); if (s) dazu(String(z.id), `Angaben aus dem früheren Assistenten: ${s}`); }
  if (t.length) for (const z of (await c.query('select * from o_gebaeudeteil where not geloescht order by id')).rows) { const s = satz(z, AM_TEIL.filter((f) => t.includes(f))); if (s && z.gebaeude) dazu(String(z.gebaeude), `${String(z.name ?? 'Gebäudeteil')}: ${s}`); }
  for (const [id, saetze] of notizen) await c.query("update o_gebaeude set notiz = concat_ws(E'\\n', nullif(notiz, ''), $2::text) where id = $1", [id, saetze.join('\n')]);
  for (const [tabelle, felder] of [['o_gebaeude', g], ['o_gebaeudeteil', t]] as const) if (felder.length) {
    await c.query(`alter table ${tabelle} ${felder.map((f) => `drop column "${f}"`).join(', ')}`);
    await c.query(`update ${tabelle} set _stand = _stand - $1::text[] where _stand ?| $1::text[]`, [felder]);
  }
}

/** Umstellung 27.12.2026 (Entscheidung von Matthias): Ein Gebäudeteil gehört immer zu seinem Gebäude – die Art „eigenes neues Gebäude“ gibt es nicht mehr. Ein Teil, der sie trug, bleibt
 *  mit allem, was an ihm hängt, stehen; seine Art ist wieder offen, und die Notiz des Gebäudes sagt es. Ein Gebäude macht daraus niemand still. */
export async function eigenesGebaeudeEntfallen(c: Pick<Verbindung, 'query'>): Promise<void> {
  const teile = (await c.query("select id, name, gebaeude, geloescht from o_gebaeudeteil where lage = 'neu' order by id")).rows;
  if (!teile.length) return;
  await c.query("select set_config('bp.system', 'an', true)");   // Umstellung durch das Programm selbst
  for (const t of teile) if (!t.geloescht) await c.query("update o_gebaeude set notiz = concat_ws(E'\\n', nullif(notiz, ''), $2::text) where id = $1", [t.gebaeude, `${String(t.name ?? 'Gebäudeteil')}: war bis 27.12.2026 als „eigenes neues Gebäude“ eingetragen. Diese Art gibt es nicht mehr – ein eigenes Gebäude steht in der Liste „Gebäude“.`]);
  await c.query("update o_gebaeudeteil set lage = '' where lage = 'neu'");
}

/** Umstellung 28.12.2026 (Entscheidung von Matthias): „Außenanlagen“ ist keine Maßnahme am Gebäude mehr – der Assistent rechnet dazu nichts, Zufahrt und Zaun stehen als Leistungen
 *  unter „Maßnahmen“. Die übrigen Maßnahmen des Gebäudes bleiben; dass die eine dabei war, sagt seine Notiz. */
export async function aussenanlagenEntfallen(c: Pick<Verbindung, 'query'>): Promise<void> {
  const hat = "'aussenanlagen' = any(string_to_array(massnahme, ','))";
  if (!(await c.query(`select 1 from o_gebaeude where ${hat} limit 1`)).rows.length) return;
  await c.query("select set_config('bp.system', 'an', true)");   // Umstellung durch das Programm selbst
  await c.query(`update o_gebaeude set massnahme = array_to_string(array_remove(string_to_array(massnahme, ','), 'aussenanlagen'), ','), notiz = concat_ws(E'\n', nullif(notiz, ''), $1::text) where ${hat}`,
    ['War bis 28.12.2026 auch mit der Maßnahme „Außenanlagen“ eingetragen. Diese Wahl gibt es am Gebäude nicht mehr – Zufahrt, Zaun und Ähnliches stehen als Leistungen unter „Maßnahmen“.']);
}
