// Testprojekt „A777 Bauprojekt Bauportal Test“ (Wunsch 11.12.2026): ein satt gefülltes Projekt mit erfundenen Daten über alle Phasen –
// sechs LVs verschiedener Gewerke (in Bearbeitung · versendet · Angebote liegen vor · vergeben), je bis zu 16 Bieter:innen mit Preisen
// für den Preisspiegel, Rechnungen, Bautagebuch, Bauzeitenplan und To-dos. Die Firmen kommen aus den Adressen des Büros; reichen sie
// nicht, legt das Projekt eigene „Testfirma …“ an. Nur auf dem Testserver, nur für Administrator:innen; alles entsteht als Befehle
// (Protokoll, Regeln und Rechte gelten wie von Hand). Es geht keine Mail hinaus.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import type { Db } from './db';
import { ALLES_GESEHEN, Ablehnung, vorgangAusfuehren, type Absender } from './protokoll';

export const TESTPROJEKT_NUMMER = 'A777';

type Pos = [kurz: string, menge: number, einheit: string, ep: number];
/** Je Gewerk zwei Titel mit Positionen (Kurztext, Menge, Einheit, geschätzter EP) */
const GEWERKE: { nummer: string; name: string; sucht: string; status: string; bieter: number; titel: [string, Pos[]][] }[] = [
  { nummer: '01', name: 'Rohbauarbeiten', sucht: 'rohbau', status: 'vergeben', bieter: 16, titel: [
    ['Erdarbeiten', [['Oberboden abtragen und lagern', 420, 'm²', 4.8], ['Baugrube ausheben', 680, 'm³', 14.5], ['Arbeitsraum verfüllen und verdichten', 210, 'm³', 22], ['Sauberkeitsschicht C12/15', 190, 'm²', 13.5]]],
    ['Beton- und Mauerarbeiten', [['Bodenplatte C25/30, d = 25 cm', 190, 'm²', 96], ['Betonstahl BSt 500', 14.5, 't', 1480], ['Mauerwerk KS 17,5 cm', 520, 'm²', 78], ['Mauerwerk Poroton 36,5 cm', 610, 'm²', 142], ['Stahlbetondecke d = 20 cm', 380, 'm²', 118], ['Ringanker', 96, 'm', 46]]]] },
  { nummer: '02', name: 'Zimmer- und Dachdeckerarbeiten', sucht: 'dach', status: 'vergeben', bieter: 9, titel: [
    ['Zimmerarbeiten', [['Dachstuhl Konstruktionsvollholz', 21, 'm³', 890], ['Unterspannbahn diffusionsoffen', 260, 'm²', 7.2], ['Konterlattung und Lattung', 260, 'm²', 11.5]]],
    ['Dachdeckung', [['Dachziegel Flachdachpfanne', 260, 'm²', 48], ['First und Grat', 38, 'm', 36], ['Dachrinne Zink, halbrund', 44, 'm', 42], ['Fallrohr Zink DN 100', 24, 'm', 38]]]] },
  { nummer: '03', name: 'Fenster und Außentüren', sucht: 'fenster', status: 'angebote', bieter: 16, titel: [
    ['Fenster', [['Kunststofffenster einflügelig Dreh-Kipp 1,01 × 1,26', 14, 'Stk', 620], ['Kunststofffenster zweiflügelig 2,01 × 1,26', 8, 'Stk', 980], ['Hebeschiebetür 3,00 × 2,26', 2, 'Stk', 4200], ['Fensterbank außen Aluminium', 38, 'm', 34]]],
    ['Türen und Sonnenschutz', [['Haustüranlage Aluminium mit Seitenteil', 1, 'Stk', 5400], ['Aufsatzrollladen mit Motor', 22, 'Stk', 410], ['Raffstore für Hebeschiebetür', 2, 'Stk', 1650]]]] },
  { nummer: '04', name: 'Elektroinstallation', sucht: 'elektro', status: 'angebote', bieter: 16, titel: [
    ['Verteilung und Leitungen', [['Zählerschrank mit Unterverteilung', 1, 'Stk', 3200], ['Mantelleitung NYM-J 3 × 1,5', 1800, 'm', 2.9], ['Mantelleitung NYM-J 5 × 2,5', 420, 'm', 4.6], ['Leerrohr flexibel M25', 600, 'm', 2.2]]],
    ['Schalter, Dosen, Leuchten', [['Steckdose Unterputz', 142, 'Stk', 21], ['Aus- und Wechselschalter', 64, 'Stk', 24], ['Netzwerkdose Cat 6A', 18, 'Stk', 58], ['Rauchwarnmelder vernetzt', 12, 'Stk', 74]]]] },
  { nummer: '05', name: 'Heizung und Sanitär', sucht: 'sanit', status: 'versendet', bieter: 12, titel: [
    ['Heizung', [['Luft-Wasser-Wärmepumpe 9 kW', 1, 'Stk', 14800], ['Fußbodenheizung mit Verteiler', 310, 'm²', 46], ['Pufferspeicher 300 l', 1, 'Stk', 1650]]],
    ['Sanitär', [['Trinkwasserleitung Mehrschichtverbund', 240, 'm', 19], ['Abwasserleitung HT DN 100', 86, 'm', 28], ['Wand-WC mit Vorwandelement', 4, 'Stk', 690], ['Waschtischanlage', 5, 'Stk', 540]]]] },
  { nummer: '06', name: 'Maler- und Bodenbelagsarbeiten', sucht: 'maler', status: 'bearbeitung', bieter: 0, titel: [
    ['Malerarbeiten', [['Wandflächen spachteln Q3', 1240, 'm²', 9.5], ['Dispersionsanstrich Wand und Decke', 1620, 'm²', 6.8]]],
    ['Bodenbeläge', [['Parkett Eiche geölt', 210, 'm²', 78], ['Sockelleisten Eiche', 190, 'm', 14], ['Bodenfliesen 60 × 60', 64, 'm²', 68]]]] },
];

/** Zufall mit festem Anfang: derselbe Aufruf ergibt dieselben Zahlen (Preise vergleichbar von Lauf zu Lauf) */
function zufall(saat: number): () => number { let s = saat; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
const tag = (heute: Date, plus: number) => new Date(heute.getTime() + plus * 86400000).toISOString().slice(0, 10);

export async function testprojektAnlegen(db: Db, register: Modulregister, wer: Absender, heute = new Date()): Promise<{ projekt: string; lvs: number; angebote: number }> {
  if ((await db.query('select 1 from o_projekt where nummer = $1 and not geloescht', [TESTPROJEKT_NUMMER])).rows.length) throw new Ablehnung(`Das Projekt ${TESTPROJEKT_NUMMER} gibt es schon – zum Neuanlegen erst in den Papierkorb legen.`);
  const z = zufall(777), b: Befehl[] = [];
  const an = (objekt: string, werte: Record<string, unknown>, id = randomUUID()): string => { b.push({ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt, art: 'anlegen', objektId: id, werte } as Befehl); return id; };
  const p = an('projekt', { name: 'Bauprojekt Bauportal Test', nummer: TESTPROJEKT_NUMMER, strasse: 'Teststraße 7', plz: '45127', ort: 'Essen', status: 'aktiv' });
  an('projekt_mitglied', { projekt: p, benutzer: wer.id });

  // Firmen aus den Adressen des Büros – fehlen welche bis 16, kommen erfundene dazu
  const firmen = (await db.query("select id, name from o_kontakt where not geloescht and art = 'firma' and coalesce(name, '') <> '' order by name limit 400")).rows.map((r) => ({ id: String(r.id), name: String(r.name) }));
  for (let i = firmen.length; i < 16; i++) { const name = `Testfirma ${String(i + 1).padStart(2, '0')} GmbH`; firmen.push({ id: an('kontakt', { name, art: 'firma', ort: 'Essen' }), name }); }
  const gewerke = (await db.query('select id, name from o_gewerk where not geloescht')).rows.map((r) => ({ id: String(r.id), name: String(r.name ?? '').toLowerCase() }));

  let angebote = 0;
  GEWERKE.forEach((g, gi) => {
    const gw = gewerke.filter((x) => x.name.includes(g.sucht)), offen = g.status === 'versendet';
    const lv = an('lv', { projekt: p, nummer: g.nummer, name: g.name, status: g.status, ...(gw.length === 1 ? { gewerk: gw[0]!.id } : {}),
      ...(g.status !== 'bearbeitung' ? { versand: tag(heute, -40 + gi * 4), abgabe: tag(heute, offen ? 9 : -20 + gi * 3) } : {}) });
    const pos: { id: string; menge: number; ep: number }[] = [];
    let reihe = 0;
    g.titel.forEach(([titel, zeilen], ti) => {
      const oz = String(ti + 1).padStart(2, '0');
      an('lv_position', { projekt: p, lv, oz, art: 'titel', kurztext: titel, reihe: ++reihe });
      zeilen.forEach(([kurz, menge, einheit, ep], i) => pos.push({ id: an('lv_position', { projekt: p, lv, oz: `${oz}.${String((i + 1) * 10).padStart(4, '0')}`, art: 'normal', kurztext: kurz,
        langtext: `${kurz} liefern und fachgerecht einbauen, einschließlich aller Nebenleistungen.`, menge, einheit, ep, reihe: ++reihe }), menge, ep }));
    });
    // Bieter:innen: ab dem Gewerk versetzt aus den Adressen, damit jedes LV andere Firmen hat
    const start = (gi * 7) % firmen.length, bieter = Array.from({ length: Math.min(g.bieter, firmen.length) }, (_, i) => firmen[(start + i) % firmen.length]!);
    const summen: { angebot: string; summe: number }[] = [];
    bieter.forEach((f, i) => {
      // versendet: ein Teil hat abgegeben, andere wollen noch oder sagen ab (Nachverfolgen); sonst haben alle abgegeben
      const abgegeben = offen ? i % 3 === 0 : true, faktor = 0.86 + z() * 0.34;
      const a = an('angebot', { projekt: p, lv, bieter: f.id, angeschrieben: tag(heute, -40 + gi * 4),
        ...(abgegeben ? { eingang: tag(heute, -24 + gi * 3 + (i % 5)), rueckmeldung: 'will_abgeben', nummer: `AN-${g.nummer}${String(i + 1).padStart(2, '0')}`, ...(i % 4 === 1 ? { nachlass: 2 } : {}), ...(i % 5 === 2 ? { skonto: 2, skonto_tage: 10 } : {}) }
          : { rueckmeldung: i % 3 === 1 ? 'will_abgeben' : i % 6 === 2 ? 'gibt_nicht_ab' : 'offen', ...(i % 3 === 1 ? { zusage_bis: tag(heute, 5) } : {}), ...(i % 6 === 5 ? { nachfassen: tag(heute, -1) } : {}) }) });
      angebote++;
      if (!abgegeben) return;
      let summe = 0;
      pos.forEach((q, k) => {
        if (i % 7 === 6 && k === pos.length - 1) return;   // eine Bieter:in lässt die letzte Position aus (fehlende Preise im Preisspiegel)
        const ep = Math.round(q.ep * faktor * (0.9 + z() * 0.2) * 100) / 100;
        an('angebot_preis', { projekt: p, angebot: a, position: q.id, ep }); summe += ep * q.menge;
      });
      summen.push({ angebot: a, summe });
    });
    if (g.status === 'vergeben' && summen.length) {
      const bestes = summen.reduce((x, y) => (y.summe < x.summe ? y : x)), firma = bieter[summen.indexOf(bestes)]!.id;
      b.push({ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'angebot', art: 'aendern', objektId: bestes.angebot, werte: { beauftragt: true, auftragsdatum: tag(heute, -14 + gi * 2) } } as Befehl);
      // Abrechnung: beim ersten Gewerk zwei Abschläge (einer geprüft und bezahlt), beim zweiten einer im Eingang
      const netto = Math.round(bestes.summe);
      if (gi === 0) {
        an('rechnung', { projekt: p, lv, firma, art: 'abschlag', nummer: 'AR-1', lfd: 1, datum: tag(heute, -9), eingang: tag(heute, -8), betrag: Math.round(netto * 0.3 * 1.19 * 100) / 100, status: 'bezahlt', bezahlt_am: tag(heute, -2) });
        an('rechnung', { projekt: p, lv, firma, art: 'abschlag', nummer: 'AR-2', lfd: 2, datum: tag(heute, -2), eingang: tag(heute, -1), betrag: Math.round(netto * 0.25 * 1.19 * 100) / 100 });
      } else an('rechnung', { projekt: p, lv, firma, art: 'abschlag', nummer: 'AR-1', lfd: 1, datum: tag(heute, -1), eingang: tag(heute, 0), betrag: Math.round(netto * 0.2 * 1.19 * 100) / 100 });
    }
  });

  // Bautagebuch: fünf Berichte mit Anwesenden, Notizen, Mängeln (einer mit Frist, einer erledigt) und Weisungen
  [-12, -9, -6, -3, -1].forEach((d, i) => {
    const bericht = an('tagesbericht', { projekt: p, nummer: i + 1, datum: tag(heute, d), uhrzeit: '09:30', bauleitung: wer.id, wetter: ['bewoelkt', 'regen', 'sonnig', 'bewoelkt', 'sonnig'][i], temperatur: [6, 4, 9, 7, 8][i], aufgeraeumt: i % 2 === 0 });
    const fa = firmen[(i * 3) % firmen.length]!, fb = firmen[(i * 3 + 1) % firmen.length]!;
    an('bericht_eintrag', { projekt: p, bericht, art: 'anwesend', firma: fa.id, personen: 3 + i, text: 'Mauerwerk Obergeschoss', reihe: 1 });
    an('bericht_eintrag', { projekt: p, bericht, art: 'anwesend', firma: fb.id, personen: 2, text: 'Bewehrung Decke', reihe: 2 });
    an('bericht_eintrag', { projekt: p, bericht, art: 'notiz', text: ['Lieferung Mauersteine für Freitag zugesagt', 'Bewehrungsabnahme mit dem Prüfingenieur durchgeführt', 'Gerüst an der Südseite erweitert', 'Decke über EG betoniert', 'Schalung Treppenlauf begonnen'][i], reihe: 3 });
    if (i % 2 === 1) an('bericht_eintrag', { projekt: p, bericht, art: 'mangel', firma: fa.id, text: ['', 'Aussparung im Sturz Achse B/3 fehlt', '', 'Kiesnest in der Wand Treppenhaus, 2 m über der Decke'][i], frist: tag(heute, i === 1 ? -2 : 6), erledigt: i === 1, reihe: 4 });
    if (i === 2) an('bericht_eintrag', { projekt: p, bericht, art: 'weisung', firma: fb.id, text: 'Abdeckung der Deckenöffnungen bis morgen herstellen', frist: tag(heute, -5), reihe: 4 });
  });

  // Bauzeitenplan: eine Version mit den Gewerken hintereinander
  const version = an('version', { projekt: p, bereich: 'bauzeitenplan', name: 'Terminplan Test' });
  let vor: string | null = null, anfang = -30;
  for (const [name, dauer, fortschritt] of [['Baustelle einrichten', 3, 100], ['Erdarbeiten', 8, 100], ['Bodenplatte', 6, 100], ['Mauerwerk EG', 10, 100], ['Decke über EG', 6, 60], ['Mauerwerk OG', 10, 0],
    ['Dachstuhl und Dachdeckung', 12, 0], ['Fenster und Außentüren', 6, 0], ['Elektro Rohinstallation', 10, 0], ['Heizung und Sanitär Rohinstallation', 12, 0], ['Innenputz und Estrich', 14, 0], ['Maler und Bodenbeläge', 12, 0]] as [string, number, number][]) {
    const v: string = an('vorgang', { projekt: p, version, name, dauer, fortschritt, ...(vor ? {} : { anfang_nicht_vor: tag(heute, anfang) }) });
    if (vor) an('verknuepfung', { projekt: p, version, von: vor, nach: v });
    vor = v;
  }

  // To-dos
  an('aufgabe', { projekt: p, titel: 'Preisspiegel Fenster mit der Bauherrschaft besprechen', faellig: tag(heute, 2), personen: wer.id, von: wer.id });
  an('aufgabe', { projekt: p, titel: 'Fehlende Angebote Heizung und Sanitär nachfassen', faellig: tag(heute, -1), personen: wer.id, von: wer.id });
  an('aufgabe', { projekt: p, titel: 'Abschlagsrechnung Rohbau AR-2 prüfen', faellig: tag(heute, 5), personen: wer.id, von: wer.id });

  // in Portionen – ein Vorgang je Portion (Rückgängig je Portion, das Protokoll bleibt lesbar); die Reihenfolge der Befehle bleibt
  for (let i = 0; i < b.length; i += 400) await vorgangAusfuehren(db, register, wer, b.slice(i, i + 400));
  return { projekt: p, lvs: GEWERKE.length, angebote };
}

export function testprojektRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  app.post('/api/testprojekt/anlegen', { preHandler: e.nurAngemeldet }, async (req) => {
    if (e.umgebung !== 'test') throw new Ablehnung('Das Testprojekt gibt es nur auf dem Testserver');
    if (!req.benutzer!.admin) throw new Ablehnung('Das Testprojekt legt nur eine Administrator:in an');
    const r = await testprojektAnlegen(e.db, e.register, req.benutzer!);
    e.nachBefehlen();
    return r;
  });
}
