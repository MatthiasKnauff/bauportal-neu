// Modul Post & Vorgänge (wie im bisherigen Bauportal, App „Aufgaben“): was auf der Baustelle mit wem besprochen, angeordnet oder
// festgestellt wurde – je Vorgang ein Eintrag mit Art, Firma, Text und Dokumenten (Fotos, Scans über die Dokumentablage), auf Wunsch
// als PDF an die Firma (per Mail über den Postausgang). Verlauf und „Alles offen“ bringt die Oberfläche mit.
import type { Beipackzettel } from '../../kern/modul';
import { ZUTUN_REGELN } from './zutun';
import type { ObjektModell } from '../../kern/modell';
import { MAILARTEN, RHYTHMEN } from './eingang';
import { OHNE_GAST, PROJEKTARBEIT_BUERO } from '../../kern/rechte';
import { ERINNERUNG_VORLAUF } from './aufgabe';
import { abnahme, abnahme_mangel, abnahmeAusdruck } from './abnahme';
import { baubesprechung, besprechungspunkt, besprechungAusdruck } from './baubesprechung';

/** Arten wie bisher – mit dem Satz, der im Schreiben an die Firma vor dem Text steht ({projekt} wird eingesetzt). */
export const VORGANGSARTEN: { wert: string; titel: string; satz: string }[] = [
  { wert: 'telefon', titel: 'Telefonnotiz', satz: '' },
  { wert: 'gespraech', titel: 'Gesprächsnotiz', satz: '' },
  { wert: 'akten', titel: 'Aktennotiz', satz: '' },
  { wert: 'anordnung', titel: 'Anordnung', satz: 'zum Bauvorhaben {projekt} ordnen wir Folgendes an (§ 4 Abs. 1 Nr. 3 VOB/B):' },
  { wert: 'behinderung', titel: 'Behinderung (§ 6 VOB/B)', satz: 'zum Bauvorhaben {projekt} halten wir folgende Behinderung des Bauablaufs fest:' },
  { wert: 'bedenken', titel: 'Bedenken (§ 4 Abs. 3 VOB/B)', satz: 'zum Bauvorhaben {projekt} halten wir folgende Bedenken gegen die vorgesehene Art der Ausführung fest:' },
  { wert: 'begehung', titel: 'Begehung', satz: 'anbei das Protokoll der Begehung zum Bauvorhaben {projekt}:' },
  { wert: 'sonst', titel: 'Sonstiges', satz: '' },
  // Schreiben an Firmen nach VOB/B (wie bisher, Mustertexte aus dem bisherigen Bauportal); {frist} wird eingesetzt
  { wert: 'ruege4', titel: 'Mängelrüge vor Abnahme (§ 4 Abs. 7 VOB/B)', satz: 'bei der Ausführung Ihrer Leistungen zum Bauvorhaben {projekt} wurden die nachfolgend aufgeführten Mängel festgestellt. Gemäß § 4 Abs. 7 Satz 1 VOB/B sind Sie verpflichtet, mangelhafte Leistungen auf eigene Kosten durch mangelfreie zu ersetzen. Wir fordern Sie auf, die Mängel bis zum {frist} vollständig zu beseitigen und uns die Beseitigung schriftlich anzuzeigen.' },
  { wert: 'ruege13', titel: 'Mängelrüge nach Abnahme (§ 13 Abs. 5 VOB/B)', satz: 'an den von Ihnen ausgeführten und abgenommenen Leistungen zum Bauvorhaben {projekt} sind die nachfolgend aufgeführten Mängel aufgetreten. Gemäß § 13 Abs. 5 Nr. 1 VOB/B verlangen wir hiermit schriftlich die Beseitigung dieser Mängel auf Ihre Kosten. Wir setzen Ihnen hierzu eine Frist bis zum {frist}. Bitte teilen Sie uns umgehend mit, wann Sie mit den Arbeiten beginnen, und zeigen Sie uns die Beseitigung schriftlich an, damit wir sie gemeinsam abnehmen können.\n\nKommen Sie dieser Aufforderung nicht innerhalb der Frist nach, werden wir die Mängel gemäß § 13 Abs. 5 Nr. 2 VOB/B auf Ihre Kosten durch ein anderes Unternehmen beseitigen lassen. Wir weisen darauf hin, dass der Anspruch auf Beseitigung der gerügten Mängel mit Zugang dieses Schreibens neu zu verjähren beginnt (§ 13 Abs. 5 Nr. 1 Satz 2 VOB/B). Weitere Ansprüche, insbesondere nach § 13 Abs. 6 und 7 VOB/B, bleiben vorbehalten.' },
  { wert: 'terminruege', titel: 'Terminrüge (§ 5 Abs. 3/4 VOB/B)', satz: 'zum Bauvorhaben {projekt} stellen wir fest, dass die Ausführung Ihrer Leistungen hinter dem vereinbarten Bauablauf zurückbleibt bzw. die Baustelle nicht ausreichend besetzt ist (siehe unten). Gemäß § 5 Abs. 3 VOB/B fordern wir Sie auf, unverzüglich Abhilfe zu schaffen und die Arbeiten bis zum {frist} so zu fördern, dass die vereinbarten Termine eingehalten werden. Nach fruchtlosem Ablauf der Frist behalten wir uns die Rechte aus § 5 Abs. 4 VOB/B vor, insbesondere Schadensersatz nach § 6 Abs. 6 VOB/B und die Entziehung des Auftrags nach § 8 Abs. 3 VOB/B.' },
  // Folgeschritte einer Mängelrüge (08.12.2026): als nächster Vorgang, der sich auf die Rüge bezieht – der Satz hängt davon ab, ob die
  // Rüge vor oder nach der Abnahme war (FOLGESATZ). Mustertexte: vor dem Versand prüfen; die Kündigung selbst erklärt die Auftraggeber:in.
  { wert: 'nachfrist', titel: 'Nachfrist zur Mängelbeseitigung', satz: '{folgesatz}' },
  { wert: 'ersatz', titel: 'Ersatzvornahme ankündigen', satz: '{folgesatz}' },
];
/** Rügen: mit Frist (ab Werk zwei Wochen) und den Mängeln bzw. Ausfällen der Firma aus dem Bautagebuch. */
export const RUEGEN = ['ruege4', 'ruege13', 'terminruege', 'nachfrist'];
/** Was nach einer Rüge als nächster Schritt kommt: Rüge → Nachfrist → Ersatzvornahme; nach der Abnahme darf die Ersatzvornahme gleich folgen
 *  (§ 13 Abs. 5 Nr. 2 VOB/B verlangt nur eine Frist). */
export const FOLGESCHRITTE: Record<string, string[]> = { ruege4: ['nachfrist'], ruege13: ['nachfrist', 'ersatz'], nachfrist: ['ersatz'] };
/** Die Sätze der Folgeschritte – vor: Rüge vor der Abnahme (§ 4 Abs. 7, § 8 Abs. 3 VOB/B), nach: nach der Abnahme (§ 13 Abs. 5 VOB/B). */
export const FOLGESATZ: Record<string, { vor: string; nach: string }> = {
  nachfrist: {
    vor: 'zum Bauvorhaben {projekt} haben Sie die gerügten Mängel innerhalb der gesetzten Frist nicht beseitigt. Wir setzen Ihnen hiermit eine Nachfrist bis zum {frist}. Nach fruchtlosem Ablauf dieser Nachfrist wird Ihnen die Auftraggeber:in den Auftrag für die betroffenen Leistungen gemäß § 4 Abs. 7 Satz 3 i. V. m. § 8 Abs. 3 VOB/B entziehen und die Mängel auf Ihre Kosten durch ein anderes Unternehmen beseitigen lassen.',
    nach: 'zum Bauvorhaben {projekt} haben Sie die gerügten Mängel innerhalb der gesetzten Frist nicht beseitigt. Ohne Anerkennung einer Rechtspflicht setzen wir Ihnen eine letzte Nachfrist bis zum {frist}. Nach fruchtlosem Ablauf dieser Nachfrist lässt die Auftraggeber:in die Mängel gemäß § 13 Abs. 5 Nr. 2 VOB/B auf Ihre Kosten durch ein anderes Unternehmen beseitigen.' },
  ersatz: {
    vor: 'zum Bauvorhaben {projekt} ist die gesetzte Nachfrist abgelaufen, ohne dass Sie die gerügten Mängel beseitigt haben. Wie angekündigt wird Ihnen die Auftraggeber:in den Auftrag für die betroffenen Leistungen gemäß § 8 Abs. 3 VOB/B entziehen; die Kündigung geht Ihnen gesondert schriftlich zu. Die Mängel werden danach auf Ihre Kosten durch ein anderes Unternehmen beseitigt. Der Stand Ihrer Leistungen wird vorher gemeinsam festgestellt – einen Termin dafür teilen wir Ihnen mit.',
    nach: 'zum Bauvorhaben {projekt} ist die gesetzte Frist abgelaufen, ohne dass Sie die gerügten Mängel beseitigt haben. Die Auftraggeber:in lässt die Mängel deshalb gemäß § 13 Abs. 5 Nr. 2 VOB/B auf Ihre Kosten durch ein anderes Unternehmen beseitigen. Die Kosten werden Ihnen in Rechnung gestellt und mit Ihren Forderungen sowie der Sicherheit verrechnet.' },
};
/** Mängelrüge vor Abnahme: Kündigungsandrohung (wie bisher an/aus) – der Satz danach. */
export const KUENDIGUNG = { ja: ' Wir erklären bereits jetzt, dass wir Ihnen nach fruchtlosem Ablauf dieser Frist den Auftrag für die betroffenen Leistungen gemäß § 4 Abs. 7 Satz 3 i. V. m. § 8 Abs. 3 VOB/B entziehen und die Mängel auf Ihre Kosten durch ein anderes Unternehmen beseitigen lassen werden. Ansprüche auf Ersatz eines entstehenden Schadens (§ 4 Abs. 7 Satz 2 VOB/B) und weitere Rechte bleiben vorbehalten.',
  nein: ' Nach fruchtlosem Ablauf der Frist behalten wir uns die Rechte aus § 4 Abs. 7 VOB/B vor. Ansprüche auf Ersatz eines entstehenden Schadens (§ 4 Abs. 7 Satz 2 VOB/B) und weitere Rechte bleiben vorbehalten.' };

/** Einstellungen von Post & Vorgänge (wie bisher ⚙ → Erinnerungen) – gelten für das ganze Büro. Die Uhrzeit und wie gebündelt wird,
 *  steht an der zentralen Versandstelle (Verwaltung → Mail & Versand). */
export const POST_EINSTELLUNG_ID = '00000000-0000-4000-8000-0000000e1e57';
export const postEinstellung: ObjektModell = {
  name: 'post_einstellung', titel: 'Einstellungen Post & Vorgänge', titelMehrzahl: 'Einstellungen Post & Vorgänge', anzeigeFeld: 'plan_erinnern', einzeln: POST_EINSTELLUNG_ID,
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung'], loeschen: [] },
  felder: [
    { name: 'plan_erinnern', titel: 'Erinnerungen aus den Bauzeitenplänen verschicken', art: 'ja_nein', gruppe: 'Erinnerungen aus dem Bauzeitenplan' },
    // Bürovorlage der Regeln (17.12.2026): erst nach der Freigabe richtet jede Person ihren Assistenten ein
    { name: 'regeln_freigabe', titel: 'Bürovorlage der Regeln freigegeben am', art: 'datum', gruppe: 'Alles offen', verborgen: true },
    { name: 'erledigt_tage', titel: 'Erledigtes in Alles offen verschwindet nach … Tagen', art: 'zahl', gruppe: 'Alles offen' },
    { name: 'vorlauf', titel: 'Vorlauf: so viele Tage vor dem ersten Einsatz einer Firma erinnern', art: 'zahl', kartenBreite: 3, gruppe: 'Erinnerungen aus dem Bauzeitenplan' },
    { name: 'luecke', titel: '„Wieder“ ab so vielen Tagen Pause – kürzere Pausen zählen als ein Einsatz', art: 'zahl', kartenBreite: 3, gruppe: 'Erinnerungen aus dem Bauzeitenplan' },
  ],
};
/** Ab Werk wie bisher: an, 7 Tage Vorlauf, 10 Tage Lücke. Was „Alles offen“ zeigt, steht in den Zu-tun-Regeln. */
export const POST_EINSTELLUNG_AB_WERK = { plan_erinnern: true, vorlauf: 7, luecke: 10, erledigt_tage: 7 };

// Zu-tun-Regeln (wie bisher „automatische Aufgaben“, zutun.ts): je Regel eine Einstellung des Büros – an, für wen, welche Projekte,
// Schwelle. Ab Werk angelegt (Grundausstattung); die Liste der Regeln steht im Programm.
const REGEL_WAHL = ZUTUN_REGELN.map((r) => ({ wert: r.key, titel: r.titel }));
export const WIE_WAHL = [{ wert: 'aus', titel: 'aus' }, { wert: 'liste', titel: 'nur Liste' }, { wert: 'meldung', titel: 'Meldung' }, { wert: 'mail', titel: 'Mail' }];
// Wortlaut 12.12.2026: „alle“ / „nur übernommene“ (die To-dos, die ich übernommen habe)
export const UMFANG_WAHL = [{ wert: 'alle', titel: 'alle' }, { wert: 'todos', titel: 'nur übernommene' }];
/** Benachrichtigungen je Projekt (05.12.2026, ein Regler): lauter = was in der Liste steht, kommt mindestens als Meldung; leiser = höchstens Liste; aus = nichts aus diesem Projekt */
export const PROJEKT_STUFEN = [{ wert: '', titel: 'wie eingestellt' }, { wert: 'lauter', titel: 'lauter' }, { wert: 'leiser', titel: 'leiser' }, { wert: 'aus', titel: 'aus' }];
export const zutunProjekt: ObjektModell = {
  name: 'zutun_projekt', titel: 'Benachrichtigungen im Projekt', titelMehrzahl: 'Benachrichtigungen je Projekt', anzeigeFeld: 'stufe', projektFeld: 'projekt',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'teamleitung'], loeschen: ['bueroleitung', 'teamleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'stufe', titel: 'Benachrichtigungen in diesem Projekt', art: 'auswahl', optionen: PROJEKT_STUFEN },
  ],
};
export const zutunRegel: ObjektModell = {
  name: 'zutun_regel', titel: 'Zu-tun-Regel', titelMehrzahl: 'Zu-tun-Regeln', anzeigeFeld: 'regel',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'teamleitung'], loeschen: [] },
  felder: [
    { name: 'regel', titel: 'Regel', art: 'auswahl', optionen: REGEL_WAHL, pflicht: true, inListe: true, breite: 280 },
    // wie (05.12.2026): aus · nur Liste („Alles offen“) · Meldung (dazu Windows-Meldung über Edge) · Mail (dazu eine Mail) – ersetzt „an“
    { name: 'wie', titel: 'Wie', art: 'auswahl', optionen: WIE_WAHL, inListe: true, breite: 220 },
    { name: 'an', titel: 'an (bis 05.12.2026)', art: 'ja_nein', verborgen: true },
    { name: 'umfang', titel: 'Meldung/Mail zu', art: 'auswahl', optionen: UMFANG_WAHL, inListe: true, breite: 200 },
    { name: 'wert', titel: 'Schwelle', art: 'zahl', inListe: true, breite: 90 },
    { name: 'fuer', titel: 'für (leer: alle Beteiligten)', art: 'mehrfach', ziel: 'benutzer', teams: true, inListe: true, breite: 220 },
    { name: 'fuer_rollen', titel: 'für Rollen', art: 'mehrfach', ziel: 'rolle' },
    // Pflicht (17.12.2026): niemand kann die Regel für sich abschalten
    { name: 'pflicht', titel: 'Pflicht (niemand kann sie abschalten)', art: 'ja_nein', inListe: true, breite: 90 },
    { name: 'projekte', titel: 'Projekte', art: 'auswahl', inListe: true, breite: 150, optionen: [{ wert: 'meine', titel: 'meine (Mitglied)' }, { wert: 'alle', titel: 'alle, die ich sehe' }] },
  ],
};
/** Eigene Abweichung von einer Regel des Büros (Mein Konto, „nur für mich“) – leer heißt „wie im Büro“. */
export const zutunEigen: ObjektModell = {
  name: 'zutun_eigen', titel: 'Eigene Zu-tun-Regel', titelMehrzahl: 'Eigene Zu-tun-Regeln', anzeigeFeld: 'regel', eigenFeld: 'benutzer',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  felder: [
    { name: 'benutzer', titel: 'Für', art: 'verweis', ziel: 'benutzer', pflicht: true, verborgen: true },
    { name: 'regel', titel: 'Regel', art: 'auswahl', optionen: REGEL_WAHL, pflicht: true },
    { name: 'an', titel: 'an (bis 05.12.2026)', art: 'ja_nein', verborgen: true },
    { name: 'wie', titel: 'Wie (leer: wie im Büro)', art: 'auswahl', optionen: [{ wert: '', titel: 'wie im Büro' }, ...WIE_WAHL] },
    { name: 'umfang', titel: 'Meldung/Mail zu (leer: wie im Büro)', art: 'auswahl', optionen: [{ wert: '', titel: 'wie im Büro' }, ...UMFANG_WAHL] },
    { name: 'wert', titel: 'Schwelle (leer: wie im Büro)', art: 'zahl' },
    { name: 'projekte', titel: 'Projekte', art: 'auswahl', optionen: [{ wert: '', titel: 'wie im Büro' }, { wert: 'meine', titel: 'meine' }, { wert: 'alle', titel: 'alle' }] },
  ],
};
/** Selbst zusammengesteckte Regel (17.12.2026, Bausteine): noch einmal dieselbe Art mit eigener Schwelle, eigenen Projekten und eigener Meldung –
 *  zusätzlich zur Regel des Büros (z. B. Rechnungsprüfung schon 14 Tage vorher, aber nur als Liste). Je Person. */
export const zutunZusatz: ObjektModell = {
  name: 'zutun_zusatz', titel: 'Eigene Regel', titelMehrzahl: 'Eigene Regeln', anzeigeFeld: 'regel', eigenFeld: 'benutzer',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  felder: [
    { name: 'benutzer', titel: 'Für', art: 'verweis', ziel: 'benutzer', pflicht: true, verborgen: true },
    { name: 'regel', titel: 'Wenn', art: 'auswahl', optionen: REGEL_WAHL, pflicht: true },
    { name: 'wie', titel: 'melden', art: 'auswahl', optionen: WIE_WAHL },
    { name: 'wert', titel: 'Schwelle', art: 'zahl' },
    { name: 'projekte', titel: 'Projekte', art: 'auswahl', optionen: [{ wert: 'meine', titel: 'meine Projekte' }, { wert: 'alle', titel: 'alle, die ich sehe' }] },
  ],
};
/** Punkt aus „Alles offen“ für mich zurückgestellt (bis) oder ausgeblendet – je Person. */
export const zutunZustand: ObjektModell = {
  name: 'zutun_zustand', titel: 'Zurückgestellt', titelMehrzahl: 'Zurückgestellt', anzeigeFeld: 'key', eigenFeld: 'benutzer',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  felder: [
    { name: 'benutzer', titel: 'Für', art: 'verweis', ziel: 'benutzer', pflicht: true, verborgen: true },
    { name: 'key', titel: 'Punkt', art: 'text', pflicht: true },
    { name: 'titel', titel: 'Titel', art: 'text' },
    { name: 'bis', titel: 'später zeigen ab', art: 'datum' },
    { name: 'aus', titel: 'ausgeblendet', art: 'ja_nein' },
  ],
};

const rechte = PROJEKTARBEIT_BUERO;

// Name „postvorgang“: „vorgang“ ist der Vorgang im Bauzeitenplan
export const postvorgang: ObjektModell = {
  name: 'postvorgang', titel: 'Vorgang', titelMehrzahl: 'Vorgänge', anzeigeFeld: 'betreff', ersatzName: ['art', 'datum'], sortierFeld: 'datum',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'art', titel: 'Art', art: 'auswahl', pflicht: true, inListe: true, breite: 190, kartenBreite: 3, gruppe: 'Vorgang', optionen: VORGANGSARTEN.map(({ wert, titel }) => ({ wert, titel })) },
    { name: 'datum', titel: 'Datum', art: 'datum', nichtKopieren: true, inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Vorgang' },
    { name: 'uhrzeit', titel: 'Uhrzeit', art: 'text', nichtKopieren: true, spalte: true, kartenBreite: 1, gruppe: 'Vorgang' },
    { name: 'firma', titel: 'Firma / Beteiligte:r', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 220, gruppe: 'Vorgang' },
    { name: 'person', titel: 'Gesprochen mit', art: 'text', spalte: true, breite: 160, gruppe: 'Vorgang' },
    { name: 'betreff', titel: 'Betreff', art: 'text', inListe: true, breite: 320, gruppe: 'Vorgang' },
    { name: 'text', titel: 'Sachverhalt', art: 'langtext', gruppe: 'Vorgang' },
    { name: 'kuendigung', titel: 'Mit Kündigungsandrohung (§ 8 Abs. 3 VOB/B)', art: 'ja_nein', gruppe: 'Schreiben an die Firma', wenn: { art: ['ruege4'] } },
    // Satz im Schreiben an die Firma – ab Werk der Satz der Art (VORGANGSARTEN), änderbar
    { name: 'einleitung', titel: 'Einleitung im Schreiben an die Firma', art: 'langtext', gruppe: 'Schreiben an die Firma' },
    { name: 'frist', titel: 'Frist (bis wann)', art: 'datum', spalte: true, breite: 110, gruppe: 'Folgen' },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', nichtKopieren: true, spalte: true, breite: 80, gruppe: 'Folgen' },
    { name: 'von', titel: 'Festgehalten von', art: 'verweis', ziel: 'benutzer', nurLesen: true, nichtKopieren: true, spalte: true, breite: 160, gruppe: 'Herkunft' },
    // Mängel aus dem Bautagebuch, die in der Rüge stehen (wie bisher): ihre Fotos kommen als Anlage in den Ausdruck
    { name: 'maengel', titel: 'Mängel aus dem Bautagebuch', art: 'mehrfach', ziel: 'bericht_eintrag', verborgen: true },
    // Schriftverkehr, auf den sich eine Rüge bezieht (wie bisher, Rüge aus der Suche): der Satz dazu steht in der Einleitung, seine PDFs als Anlage
    { name: 'bezug_auf', titel: 'Bezieht sich auf', art: 'verweis', ziel: 'postvorgang', verborgen: true },
    { name: 'pdf', titel: 'Als PDF', art: 'text', nichtKopieren: true, spalte: true, breite: 200, gruppe: 'Herkunft' },
  ],
};

// Eigene Aufgaben (wie bisher „To-dos“): für mich oder für Kolleg:innen, mit oder ohne Projekt. Wer sie anderen gibt, sieht sie unter
// „Warte auf“. Sie stehen mit allem anderen Offenen in einer Liste (offen.ts).
export const aufgabe: ObjektModell = {
  name: 'aufgabe', titel: 'To-do', titelMehrzahl: 'To-dos', anzeigeFeld: 'titel', sortierFeld: 'faellig', projektFeld: 'projekt',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  felder: [
    { name: 'titel', titel: 'Was ist zu tun?', art: 'text', pflicht: true, inListe: true, breite: 360, gruppe: 'Aufgabe' },
    { name: 'faellig', titel: 'Fällig am', art: 'datum', inListe: true, breite: 110, kartenBreite: 3, gruppe: 'Aufgabe',
      datumVorschlaege: [{ titel: 'Morgen', tage: 1 }, { titel: '+1 Woche', wochen: 1 }, { titel: '+2 Wochen', wochen: 2 }] },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', inListe: true, breite: 90, kartenBreite: 3, gruppe: 'Aufgabe' },
    // vorbelegt beim Abhaken (Regel in server/erinnerung.ts), von Hand änderbar (Entscheidung 06.12.2026)
    { name: 'erledigt_am', titel: 'Erledigt am', art: 'datum', stempelVon: 'erledigt', kartenBreite: 3, gruppe: 'Aufgabe', wenn: { erledigt: ['true'] } },
    // wie bisher: wann die Erinnerung per Mail kommt (an alle, für die sie ist) – leer: am Fälligkeitstag
    { name: 'erinnerung', titel: 'Erinnerung', art: 'auswahl', kartenBreite: 3, gruppe: 'Aufgabe', optionen: ERINNERUNG_VORLAUF.map((x) => ({ wert: x.wert, titel: x.titel })) },
    { name: 'prio', titel: '❗ wichtig', art: 'ja_nein', inListe: true, breite: 80, kartenBreite: 3, gruppe: 'Aufgabe' },
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', inListe: true, breite: 220, gruppe: 'Aufgabe' },
    // sieht es / zuständig (Entscheidung 18.12.2026): „s:<Person>“ sieht es nur, die Person selbst ist zuständig – mit Projekt sehen es alle Mitglieder
    { name: 'personen', titel: 'Für wen', art: 'mehrfach', ziel: 'benutzer', teams: true, zustaendig: true, inListe: true, breite: 200, gruppe: 'Aufgabe' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Aufgabe' },
    { name: 'von', titel: 'Angelegt von', art: 'verweis', ziel: 'benutzer', nurLesen: true, spalte: true, breite: 160, gruppe: 'Herkunft' },
    // aus einem Vorschlag in „Alles offen“ herübergezogen (module/post/todo.ts): Schlüssel, Ziel und Haken des Vorschlags (JSON)
    { name: 'herkunft', titel: 'Aus dem Vorschlag', art: 'text', verborgen: true, grenze: 2000 },
    // zurück zu den Vorschlägen gezogen (Wunsch 05.12.2026): nicht erledigt, nicht gelöscht – die To-do ruht, der Vorschlag steht wieder links;
    // zieht man ihn erneut herüber, kommt dieselbe To-do mit ihren Notizen zurück
    { name: 'zurueckgelegt', titel: 'Zurück bei den Vorschlägen', art: 'ja_nein', verborgen: true },
    // aus dem Partnerportal (Nachricht oder Datei über einen Link): die Partner:in sieht dort, was sie geschickt hat
    { name: 'partner', titel: 'Aus dem Partnerportal', art: 'verweis', ziel: 'freigabe', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Posteingang (wie bisher): Mails zu den eigenen Projekten als Übersicht – je Person, nur sie sieht ihre. Gespeichert wird nur, was die
 *  Übersicht braucht (Absender, Betreff, Zeit, kurze Vorschau, Anhangnamen, Verweis zur Mail); der Text bleibt im Postfach. */
export const eingang: ObjektModell = {
  name: 'eingang', titel: 'Mail', titelMehrzahl: 'Posteingang', anzeigeFeld: 'betreff', sortierFeld: 'zeit', eigenFeld: 'benutzer',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  // eine eingegangene Mail ist, wie sie kam (Wunsch 15.12.2026): Betreff, Absender, Eingang, Text, Anhänge, Postfach sind fest – zuordnen (Projekt mit Grund,
  // Vorgang, To-do, erledigt) bleibt; der Server selbst (System) schreibt sie weiter
  sperre: { einmal: [['zeit', 'betreff', 'von_name', 'von', 'vorschau', 'anhaenge', 'postfach']] },
  felder: [
    { name: 'benutzer', titel: 'Für', art: 'verweis', ziel: 'benutzer', pflicht: true, verborgen: true },
    { name: 'betreff', titel: 'Betreff', art: 'text', inListe: true, breite: 320, gruppe: 'Mail' },
    { name: 'von_name', titel: 'Von', art: 'text', inListe: true, breite: 180, gruppe: 'Mail' },
    { name: 'von', titel: 'Adresse', art: 'email', spalte: true, breite: 200, gruppe: 'Mail' },
    { name: 'zeit', titel: 'Eingang', art: 'zeitpunkt', inListe: true, breite: 130, kartenBreite: 3, gruppe: 'Mail' },   // ISO – sortiert richtig, gezeigt in Ortszeit
    { name: 'art', titel: 'Art', art: 'auswahl', inListe: true, breite: 120, kartenBreite: 3, gruppe: 'Mail', optionen: MAILARTEN.map((a) => ({ wert: a, titel: a })) },
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', inListe: true, breite: 200, gruppe: 'Mail' },
    { name: 'grund', titel: 'Zugeordnet, weil', art: 'text', spalte: true, breite: 220, gruppe: 'Mail' },
    // Stichwörter (Wunsch 15.12.2026): frei, bekannte werden beim Tippen vorgeschlagen – filterbar in Mails und Verlauf, auch ohne Projekt
    { name: 'stichworte', titel: 'Stichwörter', art: 'schlagworte', spalte: true, breite: 200, gruppe: 'Mail' },
    { name: 'vorschau', titel: 'Vorschau', art: 'langtext', gruppe: 'Mail' },
    { name: 'anhaenge', titel: 'Anhänge', art: 'text', spalte: true, breite: 200, gruppe: 'Mail' },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein', inListe: true, breite: 80, gruppe: 'Mail' },
    { name: 'aufgabe', titel: 'Aufgabe dazu', art: 'verweis', ziel: 'aufgabe', spalte: true, breite: 200, gruppe: 'Mail' },
    // zu welchem Vorgang die Mail gehört (Entscheidung 06.12.2026): das Bauportal schlägt vor (module/post/eingang.ts), der Mensch bestätigt
    { name: 'vorgang', titel: 'Gehört zu Vorgang', art: 'verweis', ziel: 'postvorgang', spalte: true, breite: 220, gruppe: 'Mail' },
    { name: 'link', titel: 'Im Mailprogramm öffnen', art: 'text', verborgen: true },
    { name: 'postfach', titel: 'Postfach', art: 'text', spalte: true, breite: 180, gruppe: 'Herkunft' },
    { name: 'mail_id', titel: 'Kennung der Mail', art: 'text', verborgen: true },
    { name: 'quelle_id', titel: 'Kennung bei Microsoft 365', art: 'text', verborgen: true },
    { name: 'verlauf', titel: 'Kennung des Mailverlaufs', art: 'text', verborgen: true },   // Antworten im selben Verlauf gehören zum selben Projekt (11.12.2026)
    { name: 'gelesen', titel: 'Gelesen', art: 'ja_nein', verborgen: true },   // je Person (Wunsch 10.12.2026) – jede:r hat die Mails des gemeinsamen Postfachs als eigene Einträge   // Mailclient (10.12.2026): Text und Anhänge beim Öffnen
  ],
};

export const post: Beipackzettel = {
  id: 'post',
  zeichen: 'post',
  farbe: '#c2185b',
  name: 'Post & Vorgänge',
  kurzname: 'Post',
  version: '0.1.0',
  beschreibung: 'Vorgänge auf der Baustelle festhalten (Telefonat, Gespräch, Anordnung, Behinderung, Bedenken, Begehung …), als PDF an die Firma und im Verlauf je Projekt und Kontakt.',
  braucht: ['projekte', 'adressen', 'dateien'],
  handy: 'voll',
  objekte: [aufgabe, postvorgang, abnahme, abnahme_mangel, baubesprechung, besprechungspunkt, postEinstellung, eingang, zutunRegel, zutunEigen, zutunZusatz, zutunZustand, zutunProjekt],
  // Posteingang je Person: wann abgerufen wird, wie lange eine Mail in „Alles offen“ steht; der Stand setzt der Abruf.
  // Nur unter Mein Konto beim eigenen Postfach (Entscheidung 07.12.2026) – an der Karte des Benutzerkontos in der Verwaltung nicht
  ergaenzt: [{ objekt: 'benutzer', felder: [
    { name: 'eingang_rhythmus', titel: 'Postfach lesen', art: 'auswahl', alsListe: true, optionen: RHYTHMEN, gruppe: 'Posteingang', verborgen: true },
    { name: 'eingang_uhrzeit', titel: 'Uhrzeit (hh:mm)', art: 'text', gruppe: 'Posteingang', verborgen: true },
    { name: 'eingang_tage', titel: 'Tage in „Alles offen“ (ohne Wochenende)', art: 'zahl', gruppe: 'Posteingang', verborgen: true },
    { name: 'eingang_stand', titel: 'Zuletzt gelesen', art: 'text', verborgen: true },
    // Wunsch 17.12.2026: „gelesen“ beim Öffnen von selbst (ab Werk) oder nur über den Knopf „Gelesen“
    { name: 'mail_gelesen', titel: 'Mails als gelesen markieren', art: 'auswahl', alsListe: true, optionen: [{ wert: 'oeffnen', titel: 'beim Öffnen von selbst' }, { wert: 'knopf', titel: 'nur über den Knopf „Gelesen“' }], gruppe: 'Posteingang', verborgen: true },
  ] }, { objekt: 'mailserver', felder: [
    { name: 'eingang_fuer', titel: 'Posteingang des Büro-Postfachs sehen', art: 'mehrfach', ziel: 'benutzer', gruppe: 'Posteingang' },
    // wie bisher: das eigene Postfach jeder Person über die App des Büros (Adresse aus dem Benutzerkonto) – ohne Anmeldung; wer selbst eins
    // eingerichtet hat (Mein Konto), liest weiter dieses
    { name: 'eingang_app', titel: 'Eigenes Postfach jeder Benutzer:in über die App lesen (Microsoft 365, Adresse aus dem Benutzerkonto)', art: 'ja_nein', gruppe: 'Posteingang' },
  ] }],
  ansichten: [
    { id: 'offen', titel: 'Alles offen', abschnitt: 'Post & Vorgänge', zeichen: 'aufgabe', objekt: 'aufgabe',
      hilfe: 'Zwei Spalten: links die Vorschläge – was das Bauportal von sich aus findet –, rechts deine To-dos. Einen Vorschlag mit Drag & Drop (oder →) nach rechts ziehen macht ihn zur To-do; erledigst du sie, ist auch der Vorschlag erledigt (z. B. der Mangel). Vorschläge, die dich nicht betreffen: rechte Maustaste → später, ausblenden oder diese Art nicht mehr zeigen.\n\nZusammen alles, was zu erledigen ist: eigene Aufgaben, Mängel, Weisungen und „Zu erledigen“ aus dem Bautagebuch, Termine (Firma laut Bauzeitenplan erwartet, aber nicht da), Verzug, Fristen der Vorgänge und Rügen und fällige Erinnerungen – nach Zeit gegliedert. Oben wählen, was gezeigt wird; „Warte auf“ sind Aufgaben, die du anderen gegeben hast.\n\nDer Haken erledigt. Ein Klick zeigt rechts, worum es geht. Die Startseite zeigt die nächsten Punkte aus derselben Liste.' },
    // Mailclient (MC-1 A, 10.12.2026): Posteingang und Gesendet der eigenen Postfächer, lesen, antworten, To-do daraus
    { id: 'mails', titel: 'Mails', abschnitt: 'Post & Vorgänge', zeichen: 'post', objekt: 'eingang' },
    { id: 'verlauf', titel: 'Verlauf', abschnitt: 'Post & Vorgänge', zeichen: 'verlauf', objekt: 'postvorgang', brauchtProjekt: true,
      hilfe: 'Was mit wem hin und her ging: Vorgänge, Rügen, Abnahmen und gesendete Nachrichten des Projekts in einer Liste – nach Art, Suche und „nur meine“, als CSV zum Weitergeben.' },
    // E1 (entschieden 11.12.2026): Vorgänge, Abnahmen und Besprechungen stehen nicht mehr als eigene Seiten im Menü – sie stehen im Verlauf
    // (Chronik), angelegt wird über „Neu …“; die Seiten selbst bleiben (der Verlauf springt hinein)
    { id: 'vorgaenge', titel: 'Vorgänge', imMenue: false, abschnitt: 'Post & Vorgänge', zeichen: 'vorgang', objekt: 'postvorgang', brauchtProjekt: true, baum: ['art'],
      hilfe: 'Was auf der Baustelle mit wem besprochen, angeordnet oder festgestellt wurde – Telefonnotiz, Gesprächs- und Aktennotiz, Anordnung, Behinderung (§ 6 VOB/B), Bedenken (§ 4 Abs. 3 VOB/B), Begehung.\n\nFotos und Scans hängen über „Dokumente“ an der Karte. Drucken macht das Schreiben an die Firma (mit dem passenden Satz der VOB/B); „Per Mail senden …“ schickt es über den Postausgang.' },
    { id: 'abnahmen', titel: 'Abnahmen', imMenue: false, abschnitt: 'Post & Vorgänge', zeichen: 'pruefung', objekt: 'abnahme', brauchtProjekt: true,
      hilfe: 'Abnahme vor Ort wie bisher: Angaben, Mängel mit Fotos, Erklärung, drei Unterschriften am Gerät, Abschließen – das PDF kommt in den Projektordner, das Abnahmedatum in die Ausschreibung. Sobald Auftraggeber:in oder Auftragnehmer:in unterschrieben hat, ist der Inhalt fest; Ergänzungen danach als Nachtrag.' },
    { id: 'besprechungen', titel: 'Besprechungen', imMenue: false, abschnitt: 'Post & Vorgänge', zeichen: 'vertrag', objekt: 'baubesprechung', brauchtProjekt: true,
      hilfe: 'Baubesprechungen mit Protokoll: Datum, Ort, Teilnehmer:innen und die Punkte – je Punkt Art, wer zuständig ist und bis wann. Punkte für jemanden aus dem Büro werden zu To-dos; erledigt gilt hier wie dort. „Offene Punkte übernehmen“ holt, was aus der vorigen Besprechung noch offen ist. Das Protokoll geht über Drucken → Senden an die Teilnehmer:innen.' },
  ],
  ausdrucke: [abnahmeAusdruck, besprechungAusdruck, {
    // To-do-Liste zum Mitnehmen (Wunsch 05.12.2026): die eigenen To-dos, die „Alles offen“ gerade zeigt – mit Projekt, Frist und Notiz
    id: 'post.todoliste', titel: 'To-do-Liste', objekt: 'aufgabe', verzeichnis: true, format: 'quer',
    dateiname: 'To-dos {filter} {datum}', fuss: '{buero} · To-do-Liste vom {datum}',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'To-do-Liste', unter: '{filter} · {anzahl}' },
      { id: 'liste', art: 'verzeichnis', titel: 'To-dos', spalten: ['titel', 'projekt', 'faellig', 'notiz', 'erledigt'] },
    ],
  }, {
    id: 'post.vorgang', skizzieren: true, titel: 'Vorgang', objekt: 'postvorgang', dateiname: '{art} {datum} {firma}', rolle: 'protokolle', rolleJe: { feld: 'art', rollen: { gespraech: 'gespraechsnotizen' } }, vermerk: 'pdf', beimErzeugen: true, signieren: true,   // Rügen und Schreiben an Firmen: gleich in den Projektordner (04.12.2026)
    fuss: '{buero} · {projekt} · {art}[ vom {datum}]',
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: '{art}', unter: '{projekt}' },
      { id: 'angaben', art: 'felder', felder: ['datum', 'uhrzeit', 'firma', 'person', 'betreff', 'frist'] },
      { id: 'einleitung', art: 'absatz', text: '{einleitung}' },
      { id: 'text', art: 'text', feld: 'text', titel: 'Sachverhalt' },
      { id: 'fotos', art: 'bilder', objekt: 'foto', ueber: 'eintrag', aus: 'maengel', titel: 'Anlage – Fotos zu den Mängeln', beschriftung: 'beschriftung', neueSeite: true },
      { id: 'bezug', art: 'anlage', quelle: 'post.bezug', titel: 'Schriftverkehr, auf den wir uns beziehen' },
    ],
    // wie bisher: auf Wunsch mit den Fotos der Mängel und den Schreiben, auf die sich die Rüge bezieht, als Anlage
    teile: [{ titel: 'Fotos zu den Mängeln', bloecke: ['fotos'] }, { titel: 'Schriftverkehr, auf den wir uns beziehen', bloecke: ['bezug'] }],
  }],
};
