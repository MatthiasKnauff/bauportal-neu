// Modul Verwaltung: Benutzer, Rechte, Bürodaten, Ablage, Druckeinstellungen, KI-Anbindungen, Updates, Aufbau.
import type { Beipackzettel } from '../../kern/modul';
import type { Feld, ObjektModell } from '../../kern/modell';
import type { Ausdruck } from '../../kern/druck';
import { ALLE, OHNE_GAST } from '../../kern/rechte';
import { STIL } from '../../kern/design';

// Benutzer, Rollen und Rechte darf nur die Rolle „admin“ ändern – das setzt die Datenbank fest durch,
// unabhängig von den einstellbaren Rechten.
export const rolle: ObjektModell = {
  name: 'rolle',
  titel: 'Rolle',
  titelMehrzahl: 'Rollen',
  anzeigeFeld: 'titel',
  rechte: { lesen: ALLE, schreiben: [], loeschen: [] },
  felder: [
    { name: 'titel', titel: 'Name der Rolle', art: 'text', pflicht: true, eindeutig: true, inListe: true },
    { name: 'erklaerung', titel: 'Erklärung', art: 'text', inListe: true },
    { name: 'alle_projekte', titel: 'Sieht alle Projekte (auch ohne Mitgliedschaft)', art: 'ja_nein' },
    { name: 'handy_anmeldung', titel: 'Außerhalb des Büronetzes mit dem Handy bestätigen (Passkey)', art: 'ja_nein' },
    { name: 'kennung', titel: 'Kennung ab Werk', art: 'text', verborgen: true },   // „admin“, „bueroleitung“ … – leer bei selbst angelegten
  ],
};

export const benutzer: ObjektModell = {
  name: 'benutzer',
  titel: 'Benutzer',
  titelMehrzahl: 'Benutzer',
  anzeigeFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: [], loeschen: [] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Benutzer' },
    { name: 'anmeldename', titel: 'Anmeldename', art: 'text', pflicht: true, eindeutig: true, klein: true, inListe: true, breite: 220, gruppe: 'Benutzer' },
    { name: 'rolle', titel: 'Rolle', art: 'verweis', ziel: 'rolle', pflicht: true, inListe: true, breite: 170, gruppe: 'Benutzer' },
    { name: 'gesperrt', titel: 'Gesperrt (kann sich nicht anmelden)', art: 'ja_nein', inListe: true, breite: 110, gruppe: 'Benutzer' },
    { name: 'handy_anmeldung', titel: 'Handy-Anmeldung außerhalb des Büronetzes', art: 'auswahl', gruppe: 'Anmeldung', optionen: [{ wert: 'rolle', titel: 'wie bei der Rolle eingestellt' }, { wert: 'an', titel: 'immer (auch wenn die Rolle sie nicht verlangt)' }, { wert: 'aus', titel: 'nie (nur Kennwort)' }] },
    { name: 'email', titel: 'E-Mail (z. B. für „Kopie an mich“)', art: 'email', spalte: true, breite: 220, gruppe: 'Benutzer' },
    // wie bisher am Benutzerkonto (Entscheidung 05.12.2026: ein Mensch = ein Konto): gehört zum Personal, wer nicht ausgenommen ist.
    // Vorgesetzt und Standardvertretung stehen seit 07.12.2026 in der Personalakte (personal_person)
    { name: 'kein_personal', titel: 'Nicht im Personal (z. B. Externe)', art: 'ja_nein', gruppe: 'Personal' },
    // wie bisher je Benutzer:in (Mein Konto): wer an Fristen erinnert wird, die man selbst setzt
    // Erinnerungen und Mails stellt jede:r unter Mein Konto → Meldungen ein – an der Karte in der Verwaltung nicht (Entscheidung 07.12.2026)
    { name: 'erinnerung', titel: 'Erinnerungen zur Frist', art: 'auswahl', alsListe: true, gruppe: 'Benutzer', verborgen: true,
      optionen: [{ wert: '', titel: 'nur an mich' }, { wert: 'bauleitung', titel: 'an mich und die Bauleitung des Projekts' }] },
    // Mails an mich (wie bisher „Keine Mails an mich“): Benachrichtigungen (Erinnerungen, automatische Mitteilungen) – was jemand selbst abschickt, kommt immer
    { name: 'mails', titel: 'Benachrichtigungen per Mail', art: 'auswahl', alsKnoepfe: true, gruppe: 'Benutzer', verborgen: true, optionen: [{ wert: '', titel: 'an' }, { wert: 'aus', titel: 'aus' }] },
    // Regeln für „Alles offen“ (17.12.2026): an dem Tag den Assistenten durchlaufen – vorher zeigt „Alles offen“ nur eigene Aufgaben und Erinnerungen
    { name: 'regeln_eingerichtet', titel: 'Regeln für „Alles offen“ eingerichtet am', art: 'datum', gruppe: 'Benutzer', verborgen: true },
    { name: 'mails_bis', titel: 'aus bis einschließlich (leer: bis ich sie wieder anschalte)', art: 'datum', gruppe: 'Benutzer', verborgen: true, wenn: { mails: ['aus'] } },
    { name: 'schritte_aus', titel: 'Bei „Schritt für Schritt“ ausgelassen', art: 'text', verborgen: true },
    // Ablage (Regel 10.12.2026): vor dem Speichern immer den gewählten Ordner zeigen, änderbar – für eindeutig zuzuordnende Dateien abschaltbar,
    // ganz (ja) oder je Art („nicht mehr fragen“ im Dialog: Schlüssel wie „druck:ava.besprechung“, „dok:protokoll“)
    { name: 'ablage_ohne_frage', titel: 'Eindeutig zuzuordnende Dateien ohne Rückfrage ablegen', art: 'ja_nein', verborgen: true },
    { name: 'ablage_nicht_fragen', titel: 'Ohne Rückfrage abgelegte Arten', art: 'text', verborgen: true, grenze: 4000 },   // je Benutzer:in (wie bisher), „Wetter,Bilder“
    { name: 'neu_gesehen', titel: '„Was ist neu“ gesehen bis', art: 'text', verborgen: true },   // Zeit des neuesten gesehenen Eintrags (kern/neuigkeiten)
    // E-Mail-Signatur (wie bisher, kern/signatur.ts) – stellt jede:r unter Mein Konto selbst ein
    { name: 'funktion', titel: 'Funktion (z. B. Bauleitung)', art: 'text', gruppe: 'Signatur', verborgen: true },
    { name: 'telefon', titel: 'Telefon (leer: das des Büros)', art: 'telefon', gruppe: 'Signatur', verborgen: true },
    { name: 'mailsignatur', titel: 'Eigene Signatur (leer: ab Werk)', art: 'langtext', grenze: 2000, gruppe: 'Signatur', verborgen: true },
    { name: 'mailsignatur_html', titel: 'Signatur als HTML (aus Outlook oder Word eingefügt)', art: 'langtext', grenze: 400000, verborgen: true },
  ],
};
/** Was jede:r am eigenen Konto selbst einstellt (server: /api/konto/einstellung) – sonst ändert Benutzer nur die Verwaltung. */
export const KONTO_FELDER = ['ablage_ohne_frage', 'ablage_nicht_fragen', 'funktion', 'telefon', 'mailsignatur', 'mailsignatur_html', 'erinnerung', 'mails', 'mails_bis', 'regeln_eingerichtet', 'schritte_aus', 'neu_gesehen', 'bauvorlage', 'beruf', 'kammer', 'kammernr', 'eingang_rhythmus', 'eingang_uhrzeit', 'eingang_tage', 'mail_gelesen'];   // Bauvorlage: App Bauantrag · Posteingang: Post & Vorgänge   // Bauvorlage: Felder der App Bauantrag

export const recht: ObjektModell = {
  name: 'recht',
  titel: 'Recht',
  titelMehrzahl: 'Rechte',
  anzeigeFeld: 'objekt',
  rechte: { lesen: ALLE, schreiben: [], loeschen: [] },
  felder: [
    { name: 'rolle', titel: 'Rolle', art: 'verweis', ziel: 'rolle' },
    { name: 'benutzer', titel: 'Ausnahme für', art: 'verweis', ziel: 'benutzer' },   // gesetzt: gilt für diese Person statt ihrer Rolle (wie bisher ＋/−)
    // Art von Einträgen (Objektname), „app:<Modul>“ (Kachel: lesen = App zu sehen) oder „bereich:<Bereich der Verwaltung>“
    { name: 'objekt', titel: 'Objekt', art: 'text', pflicht: true },
    { name: 'lesen', titel: 'Sehen', art: 'ja_nein' },
    { name: 'schreiben', titel: 'Anlegen und ändern', art: 'ja_nein' },
    { name: 'loeschen', titel: 'Löschen', art: 'ja_nein' },
  ],
};

export const BUERO_ID = '00000000-0000-4000-8000-0000000b0e01';
export const BUNDESLAENDER = ['Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern',
  'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen'];

export const buero: ObjektModell = {
  name: 'buero',
  titel: 'Büro',
  titelMehrzahl: 'Büro',
  anzeigeFeld: 'name',
  einzeln: BUERO_ID,
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: [] },
  felder: [
    { name: 'name', titel: 'Name des Büros', art: 'text', gruppe: 'Büro' },
    { name: 'kurzname', titel: 'Kurzname (z. B. „Zu erledigen von GK3“ im Tagesbericht)', art: 'text', gruppe: 'Büro' },
    { name: 'buero_netze', titel: 'Büronetz – hier reicht das Kennwort (IP-Bereiche, z. B. 192.168.131.0/24, mehrere mit Komma)', art: 'langtext', gruppe: 'Anmeldung' },
    { name: 'bundesland', titel: 'Bundesland (Vorgabe, je Bauantrag änderbar)', art: 'auswahl', gruppe: 'Büro',
      optionen: [{ wert: '', titel: 'noch nicht gewählt' }, ...BUNDESLAENDER.map((b) => ({ wert: b, titel: b }))] },
    // Schalter (08.12.2026, Vorgabe: aus): Ohne ihn heißen Projekte überall nur nach ihrem Namen – kern/werttext.ts projektTitel
    { name: 'projektnummer', titel: 'Projektnummer verwenden (Projekte heißen dann „A528 Neubau Müller“ – aus: überall nur der Name)', art: 'ja_nein', gruppe: 'Büro' },
    // Zugang für Claude über MCP (02.01.2027, Vorgabe: aus): erst damit kann eine Person Claude mit ihrem Konto verbinden – server/mcp.ts
    { name: 'mcp_zugang', titel: 'Claude darf über MCP im Bauportal lesen (nur lesen; Namen und Anschriften gehen als Nummern hinaus; jede Person stimmt selbst zu)', art: 'ja_nein', gruppe: 'Büro' },
    { name: 'strasse', titel: 'Straße und Hausnummer', art: 'text', gruppe: 'Anschrift' },
    { name: 'plz', titel: 'PLZ', art: 'text', gruppe: 'Anschrift' },
    { name: 'ort', titel: 'Ort', art: 'text', gruppe: 'Anschrift' },
    { name: 'telefon', titel: 'Telefon', art: 'telefon', gruppe: 'Anschrift' },
    { name: 'email', titel: 'E-Mail', art: 'email', gruppe: 'Anschrift' },
    { name: 'web', titel: 'Internet', art: 'text', gruppe: 'Anschrift' },
    { name: 'steuernummer', titel: 'Steuernummer oder USt-IdNr. (Pflicht auf Rechnungen, § 14 Abs. 4 UStG)', art: 'text', gruppe: 'Anschrift' },
    // Bankverbindung als Angaben (16.12.2026): die E-Rechnung (XRechnung) verlangt die IBAN als eigenes Feld – im Ausdruck bleibt {eigen.bank}
    { name: 'iban', titel: 'IBAN (für die E-Rechnung)', art: 'text', gruppe: 'Anschrift' },
    { name: 'bic', titel: 'BIC', art: 'text', kartenBreite: 2, gruppe: 'Anschrift' },
    { name: 'kontoinhaber', titel: 'Kontoinhaber:in (leer: das Büro)', art: 'text', gruppe: 'Anschrift' },
    { name: 'logo', titel: 'Logo', art: 'text', verborgen: true },   // Stand des Logos (Zeit) – das Bild selbst: Verwaltung → Büro, Bürodatei „logo“
    { name: 'briefbogen', titel: 'Briefbogen', art: 'text', verborgen: true },   // Stand des Briefbogens (Zeit) – PDF und Word-Vorlage: Bürodatei „briefbogen“
    // Debugging-Modus (Entscheidung 25.11.2026): nur diese Rollen sehen in Verwaltung → Aufbau den Quelltext eines Bausteins
    // Ausschreibung (bisher AVA → Einstellungen → Vergabe- und Auftragsnummern): Vorschlag an der LV-Karte
    { name: 'vergabenummer_schema', titel: 'Schema der Vergabenummer ({projekt} {lv} {jahr} {gewerk}; leer: {projekt}-{lv}-{jahr})', art: 'text', gruppe: 'Ausschreibung' },
    // Kataloge (bisher Kataloge → Einstellungen „Faktor“): Katalogpreise × Baupreisindex heute ÷ Index zum Preisstand × Regionalfaktor
    // Papierkorb (Entscheidung 04.12.2026): nach so vielen Tagen endgültig löschen – Vorgabe 30 wie bisher, 0 = nie
    // Elektronisch unterschreiben (wie bisher Büro-Einstellung „sign-me“): Schreiben und Bauantrag qualifiziert bei sign-me (D-Trust) unterschreiben
    { name: 'signme', titel: 'Mit sign-me elektronisch unterschreiben (Rügen und andere Schreiben, Bauantrag)', art: 'ja_nein', gruppe: 'Unterschreiben' },
    { name: 'papierkorb_tage', titel: 'Papierkorb: endgültig löschen nach … Tagen (leer: 30, 0: nie)', art: 'zahl', kartenBreite: 3, gruppe: 'Papierkorb' },
    // Karte (Entscheidung 04.12.2026): Bebauungspläne gibt es nur je Stadt – hier die Kartendienste, je Zeile „Stadt | https://…WMS-Adresse | Layer“
    { name: 'bplan_dienste', titel: 'Kartendienste der Städte (je Zeile: Stadt | https://…WMS-Adresse | Layer, für Denkmäler dahinter „| Denkmal“; ohne eigene Bebauungspläne: Übersicht Metropole Ruhr des RVR)', art: 'langtext', gruppe: 'Kartendienste' },
    { name: 'regionalfaktor', titel: 'Regionalfaktor für Katalogpreise (1 = Bundesdurchschnitt)', art: 'zahl', kartenBreite: 3, gruppe: 'Kataloge' },
    { name: 'regionalfaktor_name', titel: 'Region (z. B. Ruhrgebiet)', art: 'text', kartenBreite: 3, gruppe: 'Kataloge' },
    { name: 'verrechnungsloehne', titel: 'Verrechnungslöhne je Gewerk (€/h)', art: 'langtext', verborgen: true, gruppe: 'Kataloge' },   // JSON { gewerk: €/h } – eingetragen in den Katalogen unter „Verrechnungslöhne …“ (Entscheidung 05.12.2026)
    // Abrechnung (bisher AVA → Einstellungen → Abrechnung): gilt für alle Rechnungsprüfungen und das Aufmaß
    { name: 'nachtraege_leistung', titel: 'Nachträge in der Rechnungsprüfung', art: 'auswahl', gruppe: 'Abrechnung', optionen: [
      { wert: 'alle', titel: 'Angemeldete und beauftragte zählen als Leistung' }, { wert: 'beauftragt', titel: 'Nur beauftragte zählen als Leistung' }] },
    { name: 'aufmass_gelb_ab', titel: 'Aufmaß: Hinweis (gelb) ab % über der LV-Menge', art: 'zahl', kartenBreite: 3, gruppe: 'Abrechnung' },
    { name: 'aufmass_rot_ab', titel: 'rot ab % (VOB/B § 2 Abs. 3: 10)', art: 'zahl', kartenBreite: 3, gruppe: 'Abrechnung' },
    { name: 'nicht_aehnlich', titel: 'Adressen aufräumen: als nicht ähnlich gemerkte Werte', art: 'langtext', verborgen: true },   // {feld: ["a|b", …]}
    { name: 'debugging', titel: 'Debugging-Modus: Quelltext im Aufbau sehen dürfen', art: 'mehrfach', ziel: 'rolle', gruppe: 'Entwicklung' },
  ],
};

// Verbindung zur Ablage auf dem Dateiserver. Das Kennwort steht nicht hier (und nie im Protokoll),
// sondern verschlüsselt in der Datenbank; der Schlüssel dazu liegt im Daten-Volume.
export const ABLAGE_ID = '00000000-0000-4000-8000-0000000ab1a6';
/** Datensicherung außer Haus (Stufe 2, 06.12.2026): wohin die nächtliche Sicherung zusätzlich kopiert wird – eine Freigabe auf einem anderen
 *  Dateiserver (z. B. NAS); leer: die Freigabe der Ablage. Das Kennwort steht für sich (Zugänge), nie in den Feldern. */
export const SICHERUNGSZIEL_ID = '00000000-0000-4000-8000-00000005c4e1';
export const sicherungsziel: ObjektModell = {
  name: 'sicherungsziel', titel: 'Datensicherung außer Haus', titelMehrzahl: 'Datensicherung außer Haus', anzeigeFeld: 'freigabe', einzeln: SICHERUNGSZIEL_ID,
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'an', titel: 'Jede Sicherung auch außer Haus ablegen', art: 'ja_nein', gruppe: 'Außer Haus' },
    { name: 'freigabe', titel: 'Freigabe, z. B. \\\\nas\\sicherung (leer: die Freigabe der Ablage)', art: 'text', gruppe: 'Außer Haus' },
    { name: 'ordner', titel: 'Ordner darin (leer: „_Bauportal Datensicherung“)', art: 'text', gruppe: 'Außer Haus' },
    { name: 'benutzer', titel: 'Benutzer (nur mit eigener Freigabe)', art: 'text', gruppe: 'Außer Haus' },
    { name: 'domaene', titel: 'Domäne (meist leer)', art: 'text', gruppe: 'Außer Haus' },
    { name: 'behalten', titel: 'Wie viele dort bleiben (ab Werk 14)', art: 'zahl', gruppe: 'Außer Haus' },
  ],
};
/** Datensicherung zusätzlich auf OneDrive (Entscheidung 06.12.2026): jede neue Sicherung verschlüsselt (AES-256, Kennwort des Büros) in den
 *  OneDrive eines Kontos des Büros – über die App des Büros in Microsoft 365 (Anwendungsberechtigung „Files.ReadWrite.All“). */
export const SICHERUNG_ONEDRIVE_ID = '00000000-0000-4000-8000-00000005c4e2';
export const PARTNERPORTAL_ID = '00000000-0000-4000-8000-00000005c4e3';
/** Eigener Server des Partnerportals (06.12.2026): Adresse hier; „Verbinden“ tauscht den Schlüssel für den Abgleich aus (server/partnerschluessel.ts). */
export const partnerportal: ObjektModell = {
  name: 'partnerportal', titel: 'Partnerportal', titelMehrzahl: 'Partnerportal', anzeigeFeld: 'adresse', einzeln: PARTNERPORTAL_ID,
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'adresse', titel: 'Adresse des eigenen Servers (z. B. https://partnerportal.ihr-buero.de) – leer: läuft im Bauportal mit', art: 'text', gruppe: 'Partnerportal' },
  ],
};
export const sicherungOnedrive: ObjektModell = {
  name: 'sicherung_onedrive', titel: 'Datensicherung auf OneDrive', titelMehrzahl: 'Datensicherung auf OneDrive', anzeigeFeld: 'konto', einzeln: SICHERUNG_ONEDRIVE_ID,
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'an', titel: 'Jede Sicherung verschlüsselt auch auf OneDrive ablegen', art: 'ja_nein', gruppe: 'OneDrive' },
    { name: 'konto', titel: 'In den OneDrive dieses Kontos (E-Mail-Adresse in Microsoft 365)', art: 'text', gruppe: 'OneDrive' },
    { name: 'ordner', titel: 'Ordner darin (leer: „Bauportal Datensicherung“)', art: 'text', gruppe: 'OneDrive' },
    { name: 'behalten', titel: 'Wie viele dort bleiben (ab Werk 14)', art: 'zahl', gruppe: 'OneDrive' },
  ],
};
export const ablage: ObjektModell = {
  name: 'ablage',
  titel: 'Ablage',
  titelMehrzahl: 'Ablage',
  anzeigeFeld: 'freigabe',
  einzeln: ABLAGE_ID,
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'freigabe', titel: 'Freigabe, z. B. \\\\server\\projekte', art: 'text', gruppe: 'Dateiserver' },
    { name: 'benutzer', titel: 'Benutzer auf dem Dateiserver', art: 'text', gruppe: 'Dateiserver' },
    { name: 'domaene', titel: 'Domäne (meist leer)', art: 'text', gruppe: 'Dateiserver' },
    { name: 'archiv', titel: 'Archiv der Projekte (Ordner in der Freigabe; leer: „Archiv“) – ein archiviertes Projekt wandert mit seinem Ordner dorthin', art: 'text', gruppe: 'Dateiserver' },
    { name: 'projektvorlage', titel: 'Projektvorlage (Ordner in der Freigabe; leer: der Ordner „… Projektvorlage …“ der ersten Ebene)', art: 'text', gruppe: 'Dateiserver' },
    { name: 'vorlagen', titel: 'Büro-Vorlagen für Bauportal Office (Ordner in der Freigabe; leer: „Büro/Vorlagen“)', art: 'text', gruppe: 'Dateiserver' },
    { name: 'benutzerordner', titel: 'Benutzerordner für „Mein Ordner“ (\\\\server\\freigabe[\\pfad] oder Pfad in der Freigabe; leer: Freigabe „Benutzer“ auf diesem Server)', art: 'text', gruppe: 'Dateiserver' },
    { name: 'eingang', titel: 'Eingangsordner für Scans (Pfad in der Freigabe, z. B. _Eingang/Kopierer)', art: 'text', gruppe: 'Eingangsordner' },
    { name: 'eingang_fertig', titel: 'Unterordner für verarbeitete Scans (leer: „verarbeitet“)', art: 'text', gruppe: 'Eingangsordner' },
  ],
};

// Zentrale Versandstelle (Regel „Nie zu viele Meldungen“): jede Mail des Bauportals geht als Nachricht in den Postausgang
// und von dort über den Mailserver – Erinnerungen gebündelt (ab Werk einmal am Tag), Mitteilungen gleich. Das Kennwort steht
// wie bei der Ablage nicht hier, sondern verschlüsselt in der Datenbank. Der Testserver verschickt nie etwas.
export const MAILSERVER_ID = '00000000-0000-4000-8000-0000000e0a11';
export const MAIL_AUS = [{ wert: '', titel: 'normal' }, { wert: 'benachrichtigungen', titel: 'Benachrichtigungen aus' }, { wert: 'alles', titel: 'gar nichts verschicken' }];
export const BUENDELN = [{ wert: 'tag', titel: 'einmal am Tag (empfohlen)' }, { wert: 'stunde', titel: 'einmal in der Stunde' }, { wert: 'sofort', titel: 'sofort' }];
// Wie ein Postfach verschickt (28.11.2026, je Adresse wählbar – Büro und jede:r Benutzer:in): ein gängiger Mailserver über SMTP
// (gesendete Mails per IMAP in „Gesendet“) oder Microsoft 365 mit Microsoft-Anmeldung – dann ist kein Kennwort gespeichert.
// Kennwort bzw. Anmeldung stehen verschlüsselt in der Datenbank (server/postfach.ts), nie in diesen Feldern.
export const POSTFACH_ARTEN = [{ wert: '', titel: 'Mailserver (SMTP / IMAP)' }, { wert: 'm365', titel: 'Microsoft 365 (Anmeldung mit Microsoft)' }];
/** Nur das Büro-Postfach (Wunsch 09.12.2026, wie im bisherigen Bauportal): die App meldet sich mit ihrem Geheimnis an und verschickt direkt als
 *  Absender des Büros (z. B. das gemeinsame Postfach mail@) – ohne Anmeldung einer Person, ohne Weiterleitungsadresse; Anwendungsberechtigungen. */
export const POSTFACH_ARTEN_BUERO = [...POSTFACH_ARTEN, { wert: 'm365app', titel: 'Microsoft 365 (App, ohne Anmeldung)' }];
const VERBINDUNG: Feld[] = [
  { name: 'art', titel: 'Art des Postfachs', art: 'auswahl', optionen: POSTFACH_ARTEN, gruppe: 'Postfach' },
  { name: 'host', titel: 'Server für ausgehende Mails (SMTP), z. B. smtp.ionos.de', art: 'text', gruppe: 'Mailserver', wenn: { art: [''] } },
  { name: 'port', titel: 'Port (meist 587)', art: 'zahl', kartenBreite: 2, gruppe: 'Mailserver', wenn: { art: [''] } },
  { name: 'sicherheit', titel: 'Verschlüsselung', art: 'auswahl', kartenBreite: 4, gruppe: 'Mailserver', wenn: { art: [''] },
    optionen: [{ wert: 'starttls', titel: 'STARTTLS (Port 587)' }, { wert: 'ssl', titel: 'SSL/TLS (Port 465)' }] },
  { name: 'benutzer', titel: 'Benutzer am Mailserver', art: 'text', gruppe: 'Mailserver', wenn: { art: [''] } },
  { name: 'imap_host', titel: 'IMAP-Server (für „Gesendet“, leer: ohne Kopie)', art: 'text', gruppe: 'Mailserver', wenn: { art: [''] } },
  { name: 'imap_port', titel: 'IMAP-Port (meist 993)', art: 'zahl', kartenBreite: 2, gruppe: 'Mailserver', wenn: { art: [''] } },
  { name: 'm365_konto', titel: 'Angemeldet als (Microsoft 365)', art: 'text', gruppe: 'Postfach', wenn: { art: ['m365'] } },   // trägt die Anmeldung ein
];
export const mailserver: ObjektModell = {
  name: 'mailserver',
  titel: 'Mailserver',
  titelMehrzahl: 'Mailserver',
  anzeigeFeld: 'host',
  einzeln: MAILSERVER_ID,
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { ...VERBINDUNG[0]!, optionen: POSTFACH_ARTEN_BUERO }, ...VERBINDUNG.slice(1),
    { name: 'absender_name', titel: 'Absender (Name), z. B. GK3 Bauportal', art: 'text', gruppe: 'Absender' },
    { name: 'absender', titel: 'Absender (E-Mail-Adresse des Büros)', art: 'email', gruppe: 'Absender' },
    // Microsoft 365: die App des Büros in Entra ID (einmal eingetragen, gilt für das Büro und alle Benutzer:innen); das Geheimnis verschlüsselt
    { name: 'm365_mandant', titel: 'Microsoft 365: Mandant (Tenant-ID oder Domäne)', art: 'text', gruppe: 'Microsoft 365' },
    { name: 'm365_app', titel: 'Microsoft 365: Anwendungs-ID (Client-ID) der App', art: 'text', gruppe: 'Microsoft 365' },
    // Notbremse (wie bisher „Mailversand aus“): Benachrichtigungen für alle aus – oder gar nichts mehr hinaus; was zurückgehalten wird, steht im Postausgang
    { name: 'mail_aus', titel: 'Mails des Bauportals', art: 'auswahl', alsKnoepfe: true, gruppe: 'Notbremse', optionen: MAIL_AUS },
    { name: 'buendeln', titel: 'Erinnerungen bündeln', art: 'auswahl', optionen: BUENDELN, kartenBreite: 4, gruppe: 'Zurückhaltend' },
    { name: 'uhrzeit', titel: 'täglich um (z. B. 07:00)', art: 'text', kartenBreite: 2, gruppe: 'Zurückhaltend' },
    // Mailclient (Entscheidung MC-3 C, 10.12.2026): was jemand selbst schreibt, geht erst nach dieser Zeit hinaus – so lange lässt es sich zurückholen
    { name: 'verzoegerung', titel: 'Selbst geschriebene Mails zurückholbar (Minuten, leer: 2)', art: 'zahl', kartenBreite: 2, gruppe: 'Zurückhaltend' },
    // Anhänge im Mailclient als Link (12.12.2026): so lange liegt die Datei im Partnerportal, danach ist sie weg
    { name: 'link_tage', titel: 'Links zu Dateien gelten (Tage, leer: 30)', art: 'zahl', kartenBreite: 2, gruppe: 'Zurückhaltend' },
    // Web-Push (Entscheidung 05.12.2026: einstellbar, ab Werk aus): Erinnerungen auch als Windows-Meldung bei geschlossenem Browser – über den Push-Dienst des Browsers (Microsoft/Google), Inhalt verschlüsselt
    { name: 'web_push', titel: 'Windows-Meldungen auch bei geschlossenem Browser (Web-Push über den Dienst des Browsers, Inhalt verschlüsselt)', art: 'ja_nein', gruppe: 'Windows-Meldungen' },
    { name: 'letzter_lauf', titel: 'Zuletzt gebündelt', art: 'text', verborgen: true },   // „2026-11-27“ bzw. „2026-11-27T07“ – führt die Versandstelle selbst
  ],
};

// Eigenes Postfach einer Benutzer:in (28.11.2026): Projektmails gehen ab Werk über das Büro; wer ein eigenes Postfach einrichtet,
// kann im Mail-Dialog „von mir“ wählen. Einrichten unter Mein Konto (nur das eigene) oder durch die Verwaltung.
export const postfach: ObjektModell = {
  name: 'postfach',
  titel: 'Postfach',
  titelMehrzahl: 'Postfächer',
  anzeigeFeld: 'absender',
  rechte: { lesen: OHNE_GAST, schreiben: [], loeschen: [] },   // ohne Geheimnisse – die stehen verschlüsselt woanders
  felder: [
    { name: 'inhaber', titel: 'Benutzer:in', art: 'verweis', ziel: 'benutzer', pflicht: true, eindeutig: true, inListe: true, breite: 200, gruppe: 'Postfach' },
    { name: 'absender', titel: 'E-Mail-Adresse', art: 'email', inListe: true, breite: 240, gruppe: 'Postfach' },
    ...VERBINDUNG,
  ],
};
// Gemeinsame Postfächer (wie bisher „Postfächer zuweisen“, 09.12.2026): mail@, rechnungen@ … – wer sie im Posteingang sieht. Gelesen
// über die App des Büros (Microsoft 365, Anwendungsberechtigung Mail.Read) – niemand muss sich dafür anmelden; nur lesen.
export const gemeinsamesPostfach: ObjektModell = {
  name: 'gemeinsames_postfach',
  titel: 'Gemeinsames Postfach',
  titelMehrzahl: 'Gemeinsame Postfächer',
  anzeigeFeld: 'adresse',
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'adresse', titel: 'E-Mail-Adresse', art: 'email', pflicht: true, eindeutig: true, inListe: true, breite: 240, gruppe: 'Postfach' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', inListe: true, breite: 200, gruppe: 'Postfach' },
    { name: 'fuer', titel: 'Im Posteingang von', art: 'mehrfach', ziel: 'benutzer', inListe: true, breite: 320, gruppe: 'Postfach' },
  ],
};
export const NACHRICHT_STAENDE = [{ wert: 'wartet', titel: 'wartet' }, { wert: 'verschickt', titel: 'verschickt' }, { wert: 'zurueckgehalten', titel: 'zurückgehalten' },
  { wert: 'fehler', titel: 'Fehler' }, { wert: 'verworfen', titel: 'verworfen' }];
export const nachricht: ObjektModell = {
  name: 'nachricht',
  titel: 'Nachricht',
  titelMehrzahl: 'Nachrichten',
  anzeigeFeld: 'betreff',
  sortierFeld: 'faellig',
  // löschen wie schreiben: wer eine Sache löscht, löscht ihre wartende Erinnerung mit (server/erinnerung.ts)
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung', 'mitarbeiter'] },
  felder: [
    { name: 'an', titel: 'An (E-Mail)', art: 'email', pflicht: true, inListe: true, breite: 220, gruppe: 'Nachricht' },
    { name: 'cc', titel: 'Kopie an (E-Mail, mit Komma getrennt)', art: 'text', spalte: true, breite: 220, gruppe: 'Nachricht' },   // Mailclient: „Allen antworten“
    { name: 'kontakt', titel: 'Kontakt', art: 'verweis', ziel: 'kontakt', spalte: true, breite: 200, gruppe: 'Nachricht' },
    { name: 'betreff', titel: 'Betreff', art: 'text', pflicht: true, inListe: true, breite: 320, gruppe: 'Nachricht' },
    { name: 'text', titel: 'Text', art: 'langtext', ki: { aufgaben: ['mail_formulieren', 'mail_antwort', 'glaetten', 'kuerzen', 'rechtschreibung'], aus: ['betreff'] }, gruppe: 'Nachricht' },
    // im Mailclient formatiert geschrieben (11.12.2026): dieselbe Mail als HTML – geht mit hinaus, entschärft (kern/mailhtml); der Text bleibt die Fassung ohne Format
    { name: 'html', titel: 'Text formatiert (HTML)', art: 'langtext', verborgen: true },
    { name: 'anhaenge', titel: 'Anhänge (entstehen beim Versand)', art: 'langtext', verborgen: true },   // je Zeile „druck|Ausdruck|Kennung“ oder „x83|LV“ (versand.ts)
    { name: 'art', titel: 'Art', art: 'auswahl', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Versand',
      optionen: [{ wert: 'mitteilung', titel: 'Mitteilung (gleich)' }, { wert: 'erinnerung', titel: 'Erinnerung (gebündelt)' }] },
    { name: 'automatisch', titel: 'Benachrichtigung (vom Bauportal von sich aus)', art: 'ja_nein', verborgen: true },
    { name: 'faellig', titel: 'Fällig ab (leer: gleich)', art: 'datum', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Versand' },
    { name: 'senden_ab', titel: 'Geht hinaus ab', art: 'zeitpunkt', spalte: true, breite: 140, kartenBreite: 2, gruppe: 'Versand' },   // Mailclient (MC-3 C): bis dahin zurückholbar
    { name: 'uhrzeit', titel: 'um (leer: mit der Sammelmail)', art: 'text', kartenBreite: 1, gruppe: 'Versand' },   // Erinnerung mit Uhrzeit: geht genau dann hinaus, einzeln
    { name: 'stand', titel: 'Stand', art: 'auswahl', optionen: NACHRICHT_STAENDE, inListe: true, breite: 130, kartenBreite: 2, gruppe: 'Versand' },
    { name: 'verschickt_am', titel: 'Verschickt am', art: 'text', spalte: true, breite: 150, gruppe: 'Versand' },
    { name: 'fehler', titel: 'Fehler beim Versand', art: 'text', spalte: true, breite: 220, gruppe: 'Versand' },
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', spalte: true, breite: 180, gruppe: 'Herkunft' },
    { name: 'quelle', titel: 'Aus (Objekt|Kennung)', art: 'text', verborgen: true },
    { name: 'postfach', titel: 'Verschickt über', art: 'verweis', ziel: 'postfach', spalte: true, breite: 180, gruppe: 'Versand' },   // leer: über das Büro
  ],
};

// Neuigkeiten-Mail (wie im bisherigen Bauportal, 30.11.2026): Meldungen als gestaltete Mail an eine Adresse – je Person ein Entwurf,
// verschickt wird über den Postausgang (Nachricht mit quelle „rundmail|<Kennung>“, das HTML entsteht beim Versand aus diesem Stand:
// kern/rundmail.ts, server/rundmail.ts). Nur Administrator:innen (Entscheidung N-1).
export const RUNDMAIL_STAENDE = [{ wert: 'entwurf', titel: 'Entwurf' }, { wert: 'verschickt', titel: 'verschickt' }];
export const rundmail: ObjektModell = {
  name: 'rundmail',
  titel: 'Neuigkeiten-Mail',
  titelMehrzahl: 'Neuigkeiten-Mails',
  anzeigeFeld: 'betreff',
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'betreff', titel: 'Betreff', art: 'text', inListe: true, breite: 300, gruppe: 'Mail' },
    { name: 'an', titel: 'An (E-Mail)', art: 'email', inListe: true, breite: 220, gruppe: 'Mail' },
    { name: 'einleitung', titel: 'Einleitung', art: 'langtext', gruppe: 'Mail' },
    { name: 'meldungen', titel: 'Meldungen', art: 'langtext', verborgen: true },   // JSON, kern/rundmail.ts meldungenLesen
    { name: 'von', titel: 'Von', art: 'verweis', ziel: 'benutzer', inListe: true, breite: 160, gruppe: 'Versand' },
    { name: 'stand', titel: 'Stand', art: 'auswahl', optionen: RUNDMAIL_STAENDE, inListe: true, breite: 110, gruppe: 'Versand' },
    { name: 'verschickt_am', titel: 'Verschickt am', art: 'text', inListe: true, breite: 150, gruppe: 'Versand' },
    { name: 'adresse', titel: 'Adresse des Bauportals (für den Knopf in der Mail)', art: 'text', verborgen: true },
  ],
};

// Fehler melden und Frage stellen (wie bisher am „?“): jede:r darf melden – angelegt vom Server (/api/meldung), lesen und
// antworten nur, wer den Bereich „System“ sieht. Das Bildschirmfoto liegt verkleinert in kern_meldung_bild, nicht hier.
export const MELDUNG_STAENDE = [{ wert: 'neu', titel: 'neu' }, { wert: 'in_arbeit', titel: 'in Arbeit' }, { wert: 'beantwortet', titel: 'beantwortet' }, { wert: 'erledigt', titel: 'erledigt' }, { wert: 'beendet', titel: 'beendet (Live-Hilfe)' }];
export const meldung: ObjektModell = {
  name: 'meldung',
  titel: 'Meldung',
  titelMehrzahl: 'Fehler & Fragen',
  anzeigeFeld: 'kurz',
  sortierFeld: 'zeit',
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'art', titel: 'Art', art: 'auswahl', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Meldung', optionen: [{ wert: 'fehler', titel: 'Fehler' }, { wert: 'frage', titel: 'Frage' }, { wert: 'live', titel: 'Live-Hilfe' }] },
    { name: 'kurz', titel: 'Kurz', art: 'text', inListe: true, breite: 320, gruppe: 'Meldung' },
    { name: 'text', titel: 'Beschreibung', art: 'langtext', gruppe: 'Meldung' },
    { name: 'stand', titel: 'Stand', art: 'auswahl', optionen: MELDUNG_STAENDE, inListe: true, breite: 120, kartenBreite: 2, gruppe: 'Meldung' },
    { name: 'antwort', titel: 'Antwort (sieht, wer gefragt hat)', art: 'langtext', gruppe: 'Antwort' },
    { name: 'helfer', titel: 'Geholfen hat', art: 'verweis', ziel: 'benutzer', gruppe: 'Antwort', wenn: { art: ['live'] } },
    { name: 'verlauf', titel: 'Chat der Live-Hilfe', art: 'langtext', gruppe: 'Antwort', wenn: { art: ['live'] } },
    { name: 'von', titel: 'Von', art: 'verweis', ziel: 'benutzer', inListe: true, breite: 160, gruppe: 'Herkunft' },
    { name: 'zeit', titel: 'Gemeldet am', art: 'text', minute: true, inListe: true, breite: 150, gruppe: 'Herkunft' },
    { name: 'app', titel: 'App', art: 'text', inListe: true, breite: 140, gruppe: 'Herkunft' },
    { name: 'projekt', titel: 'Projekt', art: 'text', spalte: true, breite: 180, gruppe: 'Herkunft' },
    { name: 'kontext', titel: 'Automatisch mitgeschickt', art: 'langtext', gruppe: 'Herkunft' },
    { name: 'bild', titel: 'Bildschirmfoto', art: 'ja_nein', verborgen: true },
    { name: 'gelesen', titel: 'Antwort gelesen', art: 'ja_nein', verborgen: true },
  ],
};

// Was das Büro an einem Ausdruck eingestellt hat – je Stelle ein Eintrag (Druckwerk, kern/druck.ts).
export const druckeinstellung: ObjektModell = {
  name: 'druckeinstellung',
  titel: 'Druckeinstellung',
  titelMehrzahl: 'Druckeinstellungen',
  anzeigeFeld: 'stelle',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'ausdruck', titel: 'Ausdruck', art: 'text', pflicht: true },
    { name: 'stelle', titel: 'Stelle', art: 'text', pflicht: true },
    { name: 'wert', titel: 'Wert', art: 'text' },
  ],
};

// Stempel des Büros (wie bisher Verwaltung → Stempel): Bürostempel, Prüfstempel, „Zahlbetrag siehe Anlage“ … als Bild (kern_bild,
// in der Datenbank, nie im Repo). Gesetzt werden sie in der Druckvorschau und auf PDFs wie eine Unterschrift (Skizze, Form „bild“).
export const stempel: ObjektModell = {
  name: 'stempel', titel: 'Stempel', titelMehrzahl: 'Stempel', anzeigeFeld: 'name', sortierFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 240 },
    { name: 'bild', titel: 'Bild', art: 'text', verborgen: true },          // Kennung in kern_bild (server/bild.ts)
    { name: 'verhaeltnis', titel: 'Breite zu Höhe', art: 'zahl', verborgen: true },
  ],
};

// Layouts des Büros (Layouteditor, entschieden 29.11.2026): je Ausdruck benannte Layouts – Felder der Seite (JSON, kern/druck.ts
// Layoutfeld), ab wo der Inhalt fließt, Reihenfolge seiner Blöcke. Bearbeitet in der Druckvorschau (Art „Layout“) und unter Verwaltung → Vorlagen.
export const drucklayout: ObjektModell = {
  name: 'drucklayout',
  titel: 'Layout',
  titelMehrzahl: 'Layouts',
  anzeigeFeld: 'name',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Layout' },
    { name: 'ausdruck', titel: 'Ausdruck', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Layout' },
    { name: 'grundlage', titel: 'Auf Grundlage der Vorlage', art: 'text', spalte: true, gruppe: 'Layout' },
    { name: 'inhalt_oben', titel: 'Inhalt beginnt auf Seite 1 bei (mm von oben)', art: 'zahl', gruppe: 'Layout' },
    { name: 'folge_oben', titel: 'Inhalt beginnt auf den Folgeseiten bei (mm von oben)', art: 'zahl', gruppe: 'Layout' },
    { name: 'felder', titel: 'Felder', art: 'langtext', verborgen: true },
    { name: 'reihenfolge', titel: 'Reihenfolge der Blöcke', art: 'text', verborgen: true },
    { name: 'ohne', titel: 'Blöcke, die das Layout als Felder zeigt', art: 'text', verborgen: true },
  ],
};

// Eigene Variablen des Büros: {eigen.<name>} in jedem Layout und jedem Text des Druckwerks – fester Text oder aus Platzhaltern.
// Textvorlagen für Mails (wie bisher „📋 Vorlage“ im Versand): fürs ganze Büro, in jedem Mail-Fenster gleich.
// Platzhalter beim Einsetzen: {firma} {projekt} {frist} {ich}; {anrede} wie in jeder Mail je Empfänger:in.
export const textvorlage: ObjektModell = {
  name: 'textvorlage',
  titel: 'Textvorlage',
  titelMehrzahl: 'Textvorlagen',
  anzeigeFeld: 'name',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung', 'mitarbeiter'] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 240, grenze: 80, gruppe: 'Vorlage' },
    { name: 'betreff', titel: 'Betreff', art: 'text', inListe: true, breite: 280, grenze: 200, gruppe: 'Vorlage' },
    { name: 'text', titel: 'Text (Platzhalter: {anrede} {firma} {projekt} {frist} {ich})', art: 'langtext', inListe: true, breite: 420, grenze: 5000, gruppe: 'Vorlage' },
  ],
};

export const druckvariable: ObjektModell = {
  name: 'druckvariable',
  titel: 'Eigene Variable',
  titelMehrzahl: 'Eigene Variablen',
  anzeigeFeld: 'name',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'name', titel: 'Name (als {eigen.name})', art: 'text', pflicht: true, inListe: true, breite: 200, gruppe: 'Variable' },
    { name: 'text', titel: 'Text (auch mit Platzhaltern, z. B. {buero.ort}, {heute})', art: 'langtext', inListe: true, breite: 420, gruppe: 'Variable' },
  ],
};

// KI-Anbindungen: die KI im Büro (Ollama) und KIs außerhalb. Der Zugangsschlüssel steht nicht hier (und nie im
// Protokoll), sondern verschlüsselt in der Datenbank. Einrichten dürfen nur Administrator:innen; Gäste nutzen keine KI.
export const KI_ARTEN = [
  { wert: 'ollama', titel: 'KI im Büro (Ollama)' }, { wert: 'claude', titel: 'Claude (Anthropic)' },
  { wert: 'openai', titel: 'ChatGPT (OpenAI)' }, { wert: 'gemini', titel: 'Gemini (Google)' }, { wert: 'mistral', titel: 'Mistral (EU)' },
];
const EXTERN = KI_ARTEN.map((a) => a.wert).filter((w) => w !== 'ollama');
export const ki_anbindung: ObjektModell = {
  name: 'ki_anbindung',
  titel: 'KI-Anbindung',
  titelMehrzahl: 'KI-Anbindungen',
  anzeigeFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: [], loeschen: [] },
  felder: [
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 220, gruppe: 'Anbindung' },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: KI_ARTEN, inListe: true, breite: 190, gruppe: 'Anbindung' },
    { name: 'adresse', titel: 'Adresse von Ollama, z. B. http://192.168.1.20:11434', art: 'text', gruppe: 'Anbindung', wenn: { art: ['ollama'] } },
    { name: 'modell', titel: 'Modell', art: 'text', inListe: true, breite: 220, gruppe: 'Anbindung' },
    { name: 'aktiv', titel: 'Eingeschaltet', art: 'ja_nein', inListe: true, breite: 120, gruppe: 'Anbindung' },
    // Kosten (Anbieter außerhalb): Preise laut Anbieter, Kostendeckel je Monat (danach lehnt der KI-Ausgang ab), aufgeladenes Guthaben
    { name: 'preis_ein', titel: 'Preis Eingabe in € je 1 Mio. Tokens', art: 'zahl', gruppe: 'Kosten', wenn: { art: EXTERN } },
    { name: 'preis_aus', titel: 'Preis Ausgabe in € je 1 Mio. Tokens', art: 'zahl', gruppe: 'Kosten', wenn: { art: EXTERN } },
    { name: 'preis_suche', titel: 'Preis Netzsuche in € je 1.000 Suchen', art: 'zahl', gruppe: 'Kosten', wenn: { art: EXTERN } },
    { name: 'deckel', titel: 'Kostendeckel je Monat in € (leer: keiner)', art: 'zahl', gruppe: 'Kosten', wenn: { art: EXTERN } },
    { name: 'aufgeladen', titel: 'Guthaben zuletzt aufgeladen in €', art: 'zahl', gruppe: 'Kosten', wenn: { art: EXTERN } },
    { name: 'aufgeladen_am', titel: 'aufgeladen am', art: 'datum', gruppe: 'Kosten', wenn: { art: EXTERN } },
  ],
};

// Prüf-KI: eine andere KI kontrolliert und berät – sie liest Aufbau, Prüfung, Quelltext und Betrieb (nie Projektdaten)
// und schickt Ratschläge zurück. Zugang nur mit eigenem Schlüssel, den die Verwaltung erzeugt und widerrufen kann.
export const pruefzugang: ObjektModell = {
  name: 'pruefzugang',
  titel: 'Prüf-Zugang',
  titelMehrzahl: 'Prüf-Zugänge',
  anzeigeFeld: 'name',
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'name', titel: 'Bezeichnung, z. B. „Prüf-KI Gemini“', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Zugang' },
    { name: 'aktiv', titel: 'Eingeschaltet', art: 'ja_nein', inListe: true, breite: 120, gruppe: 'Zugang' },
    { name: 'gueltig_tage', titel: 'Schlüssel gilt so viele Tage (leer: 7)', art: 'zahl', gruppe: 'Zugang' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Zugang' },
    { name: 'schluessel_bis', titel: 'Schlüssel gilt bis', art: 'text', verborgen: true },   // vermerkt beim Erzeugen (gilt im Geheimnis)
    { name: 'link_bis', titel: 'Lese-Link gilt bis', art: 'text', verborgen: true },
  ],
};
// Telefonanlage (18.12.2026): die Anlage (z. B. FreePBX) und die Telefone holen sich aus den Adressen den Namen zu einer
// anrufenden Nummer und das Telefonbuch (server/telefon.ts). Zugang nur aus dem Büronetz und mit dem Schlüssel in der Adresse.
export const telefonanlage: ObjektModell = {
  name: 'telefonanlage',
  titel: 'Telefonanlage',
  titelMehrzahl: 'Telefonanlagen',
  anzeigeFeld: 'name',
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'name', titel: 'Bezeichnung, z. B. „FreePBX Büro“', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Anlage' },
    { name: 'aktiv', titel: 'Eingeschaltet', art: 'ja_nein', inListe: true, breite: 120, gruppe: 'Anlage' },
    // Ortsnummern ohne Vorwahl (in den Adressen oder vom Anruf) bekommen diese Vorwahl
    { name: 'vorwahl', titel: 'Ortsvorwahl (leer: aus dem Telefon des Büros)', art: 'text', gruppe: 'Anlage' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Anlage' },
    { name: 'schluessel_am', titel: 'Schlüssel erzeugt am', art: 'text', verborgen: true },
  ],
};
export const RAT_STAENDE = [
  { wert: 'offen', titel: 'Offen' }, { wert: 'angenommen', titel: 'Angenommen' }, { wert: 'umgesetzt', titel: 'Umgesetzt' }, { wert: 'abgelehnt', titel: 'Abgelehnt' },
];
export const pruefrat: ObjektModell = {
  name: 'pruefrat',
  titel: 'Ratschlag',
  titelMehrzahl: 'Ratschläge',
  anzeigeFeld: 'titel',
  rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'titel', titel: 'Ratschlag', art: 'text', pflicht: true, inListe: true, breite: 360, gruppe: 'Ratschlag' },
    { name: 'stand', titel: 'Stand', art: 'auswahl', optionen: RAT_STAENDE, inListe: true, breite: 130, gruppe: 'Ratschlag' },
    { name: 'baustein', titel: 'Betrifft (Datei oder Objekt)', art: 'text', inListe: true, breite: 240, gruppe: 'Ratschlag' },
    { name: 'regel', titel: 'Regel', art: 'text', gruppe: 'Ratschlag' },
    { name: 'text', titel: 'Begründung der Prüf-KI', art: 'langtext', gruppe: 'Ratschlag' },
    { name: 'antwort', titel: 'Unsere Antwort (liest die Prüf-KI mit)', art: 'langtext', gruppe: 'Antwort' },
    { name: 'eingang', titel: 'Eingegangen', art: 'datum', inListe: true, breite: 120, gruppe: 'Herkunft' },
    { name: 'zugang', titel: 'Von', art: 'verweis', ziel: 'pruefzugang', inListe: true, breite: 180, gruppe: 'Herkunft' },
  ],
};

// Designs des Büros (eingefügt im shadcn-Format, übersetzt in kern/design) und die Wahl je Benutzer
export const design: ObjektModell = {
  name: 'design', titel: 'Design', titelMehrzahl: 'Designs', anzeigeFeld: 'name',
  rechte: { lesen: ALLE, schreiben: ALLE, loeschen: ['bueroleitung'] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'hell', titel: 'Variablen hell (JSON)', art: 'langtext' },
    { name: 'dunkel', titel: 'Variablen dunkel (JSON)', art: 'langtext' },
    { name: 'quelle', titel: 'Herkunft', art: 'text', inListe: true, breite: 220 },
    { name: 'gruppe', titel: 'Gruppe in der Auswahl', art: 'text' },
    { name: 'beschreibung', titel: 'Beschreibung', art: 'text' },
  ],
};

export const designWahl: ObjektModell = {
  name: 'design_wahl', titel: 'Design-Wahl', titelMehrzahl: 'Design-Wahlen', anzeigeFeld: 'benutzer', eigenFeld: 'benutzer',
  rechte: { lesen: ALLE, schreiben: ALLE, loeschen: ALLE },
  felder: [
    { name: 'benutzer', titel: 'Benutzer', art: 'verweis', ziel: 'benutzer', pflicht: true },
    { name: 'design', titel: 'Design', art: 'verweis', ziel: 'design' },   // leer = Standard
    { name: 'modus', titel: 'Hell oder dunkel', art: 'auswahl', optionen: [{ wert: 'system', titel: 'Wie das Gerät' }, { wert: 'hell', titel: 'Hell' }, { wert: 'dunkel', titel: 'Dunkel' }] },
    { name: 'rund', titel: 'Rundung der Ecken', art: 'zahl' },   // leer = wie das Design
    { name: 'akzent', titel: 'Akzentfarbe', art: 'text' },   // leer = wie das Design, sonst #rrggbb
    { name: 'kopf', titel: 'Farbe der Kopfleiste', art: 'text' },   // leer = wie das Design, sonst #rrggbb (Wunsch 11.12.2026)
    // Schrift und Stil wie im bisherigen Bauportal (Werte: kern/design SCHRIFTWAHL, GROESSEN, STIL) – leer = Vorgabe
    { name: 'schrift', titel: 'Schrift', art: 'auswahl', optionen: [{ wert: '', titel: 'wie das Design' }, { wert: 'system', titel: 'Systemschrift' }, { wert: 'arial', titel: 'Arial' }, { wert: 'verdana', titel: 'Verdana' }, { wert: 'calibri', titel: 'Calibri' }, { wert: 'georgia', titel: 'Georgia' }] },
    { name: 'schriftmass', titel: 'Schriftgröße in Prozent', art: 'zahl' },   // leer = 100 %
    ...STIL.map((x): ObjektModell['felder'][number] => ({ name: x.feld, titel: x.titel, art: 'auswahl', optionen: x.werte.map(([wert, titel]) => ({ wert, titel })) })),
    { name: 'handyleiste', titel: 'Leiste unten am Handy', art: 'text' },   // bis zu fünf Plätze, z. B. „start,bautagebuch,adressen,dateien,suche“ – leer = Vorgabe
    // Startseite je Gerät (wie bisher): Raster als JSON (module/verwaltung/startraster) – leer = Standard-Anordnung
    { name: 'start_pc', titel: 'Startseite am Rechner', art: 'langtext' },
    { name: 'start_handy', titel: 'Startseite am Handy', art: 'langtext' },
  ],
};

/** Verfahrensbeschreibung der Anonymisierung (wie bisher, Verwaltung → KI): zum Vorzeigen gegenüber Bauherrschaft, Datenschutzbeauftragten oder
 *  bei einer Prüfung – beschreibt, was der KI-Ausgang tut (server/ki.ts, kern/anonym.ts), darunter die Anbindungen, wie sie gerade eingestellt sind. */
const kiVerfahren: Ausdruck = {
  id: 'ki.verfahren', titel: 'Verfahrensbeschreibung Anonymisierung', objekt: 'ki_anbindung', verzeichnis: true,
  dateiname: 'Verfahrensbeschreibung Anonymisierung {datum}', fuss: '{buero} · Verfahrensbeschreibung Anonymisierung bei KI-Anfragen · {datum}',
  bloecke: [
    { id: 'kopf', art: 'briefkopf' },
    { id: 'titel', art: 'titel', text: 'Verfahrensbeschreibung: Anonymisierung bei KI-Anfragen', unter: '{buero} · Stand {datum}' },
    { id: 'k1', art: 'kapitel', text: 'Zweck' },
    { id: 'a1', art: 'absatz', text: 'Das Bauportal kann Texte mit künstlicher Intelligenz (KI) bearbeiten lassen, z. B. Stichworte ausformulieren, ein Diktat ordnen oder ein Leistungsverzeichnis aus einem Dokument lesen. Die KI macht nur Vorschläge – übernommen wird erst, wenn ein Mensch bestätigt. Dieses Blatt beschreibt, wie dabei personenbezogene Daten geschützt werden.' },
    { id: 'k2', art: 'kapitel', text: 'Eine Stelle für alle Anfragen' },
    { id: 'a2', art: 'absatz', text: 'Jede Anfrage an eine KI läuft im Bauportal durch dieselbe Stelle, den KI-Ausgang – keine App kann daran vorbei. Welche KI-Dienste es gibt, steht unten; nur eingeschaltete werden genutzt. Für Dienste außerhalb des Büros gilt je Monat ein Kostendeckel, wenn einer eingetragen ist.' },
    { id: 'k3', art: 'kapitel', text: 'KI im Büro' },
    { id: 'a3', art: 'absatz', text: 'Die KI im Büro (Ollama) läuft auf eigenen Servern. Anfragen dorthin verlassen das Büro nicht und werden nicht anonymisiert, aber ebenso protokolliert.' },
    { id: 'k4', art: 'kapitel', text: 'KI außerhalb des Büros' },
    { id: 'a4', art: 'absatz', text: 'Vor dem Senden an einen Dienst außerhalb des Büros werden ersetzt: Namen und Anschriften aus den Kontakten, Ansprechpartner:innen, Projektnamen, Benutzer:innen und das Büro selbst; dazu nach Mustern E-Mail-Adressen, Telefonnummern und Bankverbindungen (IBAN). Bei Personen zählen auch die einzelnen Namensteile. Jeder Begriff wird durch eine zufällige zwölfstellige Nummer ersetzt, je Anfrage neu ausgewürfelt. Fachbegriffe (Maler, Erdgeschoss, Abnahme) bleiben stehen, damit die Antwort brauchbar ist. Die Antwort wird im Büro zurückübersetzt; die Zuordnung von Nummer und Klartext verlässt das Büro nie.' },
    { id: 'k4a', art: 'kapitel', text: 'KI-Gespräch' },
    { id: 'a4a', art: 'absatz', text: 'Im KI-Gespräch bedient eine Person das Bauportal mit Sätzen. Die KI kann dazu im Bauportal nachsehen, aber nur, was die Person selbst sehen darf; auch diese Auszüge gehen nur anonymisiert an einen Dienst außerhalb des Büros. Ändern kann die KI nichts: Sie schlägt vor, ausgeführt wird erst nach dem Ja der Person und mit deren Rechten. Beim Sprechen wandelt der Browser den Ton in Text um. Je nach Browser geht der Ton dafür an dessen Hersteller, nicht an den KI-Dienst; darauf weist das Fenster hin. Wer das nicht möchte, schreibt.' },
    { id: 'k4b', art: 'kapitel', text: 'Suche im Internet' },
    { id: 'a4b', art: 'absatz', text: 'Eine Frage ans Internet enthält nur die Frage selbst, nicht das Gespräch. Steht darin ein Name oder eine Anschrift aus dem Bauportal, wird nicht gesucht.' },
    { id: 'k5', art: 'kapitel', text: 'Vorgabe der Bauherrschaft' },
    { id: 'a5', art: 'absatz', text: 'Je Projekt lässt sich externe KI abschalten („Keine externe KI“). Dann lehnt der KI-Ausgang jede Anfrage an einen Dienst außerhalb des Büros für dieses Projekt ab, bevor etwas hinausgeht.' },
    { id: 'k6', art: 'kapitel', text: 'Grenzen' },
    { id: 'a6', art: 'absatz', text: 'Was in keiner Liste steht und keinem Muster folgt (z. B. ein Spitzname im Diktat), kann durchrutschen. Deshalb gilt: Die KI schlägt vor, der Mensch prüft.' },
    { id: 'k7', art: 'kapitel', text: 'Protokoll' },
    { id: 'a7', art: 'absatz', text: 'Jede Anfrage wird festgehalten: Zeit, wer, welcher Dienst und welches Modell, welche Aufgabe, ob außerhalb des Büros, wie lang der Text war, wie viele Begriffe ersetzt wurden und der Verbrauch. Der Text selbst wird nicht gespeichert. Einsehen in der Verwaltung unter KI.' },
    { id: 'liste', art: 'verzeichnis', titel: 'KI-Dienste', spalten: ['name', 'art', 'modell', 'aktiv', 'deckel'] },
  ],
};


/** Eigene Sätze in Feldern mit Auswahl (Wunsch 12.12.2026, überall im Portal): was ich in ein Feld mit Vorschlägen tippe, steht beim nächsten Mal
 *  in seiner Auswahl; das × daneben löscht es bzw. blendet einen Vorschlag aus den Daten für mich aus (aus = ja). Nur für mich (eigenFeld). */
export const feldEintrag: ObjektModell = {
  name: 'feld_eintrag', titel: 'Eigener Satz', titelMehrzahl: 'Eigene Sätze', anzeigeFeld: 'text', eigenFeld: 'benutzer',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  felder: [
    { name: 'benutzer', titel: 'Für', art: 'verweis', ziel: 'benutzer', pflicht: true, verborgen: true },
    { name: 'feld', titel: 'Feld (Objekt.Feld)', art: 'text', pflicht: true },
    { name: 'text', titel: 'Satz', art: 'text', pflicht: true },
    { name: 'aus', titel: 'ausgeblendet', art: 'ja_nein' },
  ],
};

export const verwaltung: Beipackzettel = {
  id: 'verwaltung',
  handy: 'keine',
  zeichen: 'einstellungen',
  farbe: '#868e96',
  name: 'Verwaltung',
  version: '0.1.0',
  beschreibung: 'Benutzer, Rollen und Rechte, Bürodaten, Ablage, KI, Updates, Aufbau und Prüf-KI.',
  braucht: [],
  ausdrucke: [kiVerfahren],
  objekte: [rolle, benutzer, recht, buero, ablage, sicherungsziel, sicherungOnedrive, partnerportal, mailserver, postfach, gemeinsamesPostfach, nachricht, rundmail, meldung, druckeinstellung, drucklayout, druckvariable, textvorlage, stempel, ki_anbindung, pruefzugang, pruefrat, telefonanlage, design, designWahl, feldEintrag],
  abgesetzt: ['Für mich'],   // wie im bisherigen Bauportal: „Für mich – <Name>“ farbig abgesetzt
  // Bereiche der Verwaltung (wie bisher je Rolle „– · sehen · ändern“, Entscheidung 28.11.2026); ab Werk nur Administrator:innen
  bereiche: [
    { id: 'mitarbeiter', titel: 'Benutzer & Rechte', erklaerung: 'Benutzer:innen, Rollen und Rechte – ändern nur Administrator:innen', stufen: 2 },
    { id: 'buero', titel: 'Büro & Standort', erklaerung: 'Name, Anschrift, Logo, Bundesland, Einstellungen fürs ganze Büro', stufen: 3, objekte: ['buero', 'drucklayout', 'druckvariable'] },
    { id: 'ablage', titel: 'Ablage & Server', erklaerung: 'Verbindung zum Dateiserver, Ordner der Projektordner', stufen: 3, objekte: ['ablage'] },
    { id: 'mail', titel: 'Mail & Versand', erklaerung: 'Mailserver, Absender, Bündeln der Erinnerungen, Postfächer zuweisen', stufen: 3, objekte: ['mailserver', 'gemeinsames_postfach'] },
    { id: 'postausgang', titel: 'Postausgang', erklaerung: 'alle Mails des Bauportals ansehen', stufen: 2 },
    { id: 'ki', titel: 'KI', erklaerung: 'KI-Anbindungen an/aus, Modell, Kostendeckel – die Schlüssel setzt, wer „Zugänge“ hat', stufen: 3, objekte: ['ki_anbindung'] },
    { id: 'pruefung', titel: 'Prüfung', erklaerung: 'Ratschläge und Zugänge der Prüf-KI', stufen: 3, objekte: ['pruefrat', 'pruefzugang'] },
    { id: 'telefon', titel: 'Telefonanlage', erklaerung: 'Telefonbuch und Namen zur Rufnummer für Telefonanlage und Telefone', stufen: 3, objekte: ['telefonanlage'] },
    { id: 'system', titel: 'System', erklaerung: 'Datensicherung, Updates, Aufbau, Übernahme aus dem alten Bauportal, Fehler & Fragen – ändern nur Administrator:innen', stufen: 2, objekte: ['meldung', 'sicherungsziel'] },
    { id: 'zugaenge', titel: 'Zugänge: Schlüssel & Kennwörter', erklaerung: 'Kennwörter von Dateiserver und Mailserver, KI-Schlüssel neu setzen – den Wert sieht niemand', stufen: 1 },
  ],
  kacheln: [{ ansicht: 'papierkorb', titel: 'Papierkorb', beschreibung: 'Gelöschtes aus allen Apps wiederherstellen', zeichen: 'loeschen' }],   // wie bisher eigene Kachel im Apps-Menü
  ansichten: [
    // „Für mich“: für jede:n – eigenes Konto und Darstellung (wie im bisherigen Bauportal)
    { id: 'konto', titel: 'Mein Konto', abschnitt: 'Für mich', zeichen: 'schluessel', handy: 'voll', hilfe: 'Dein Name, deine Anmeldung und dein Kennwort. Kennwort ändern: altes und neues Kennwort eintragen.' },
    { id: 'darstellung', titel: 'Darstellung', handy: 'voll', abschnitt: 'Für mich', zeichen: 'kacheln', hilfe: 'Wie das Bauportal für dich aussieht: hell oder dunkel, Akzentfarbe (auch eine eigene Farbe), Design, Schrift und Schriftgröße, Ecken, Handyleiste. Gilt sofort und nur für dich.' },
    { id: 'papierkorb', titel: 'Papierkorb', handy: 'lesen', abschnitt: 'Für mich', zeichen: 'loeschen', hilfe: 'Was gelöscht ist – aus allen Apps, je Schritt mit allem, was dabei mitging (z. B. ein Bericht mit seinen Fotos). „Wiederherstellen“ bringt es an seine alte Stelle. Du siehst, was du selbst gelöscht hast; die Administration sieht alles.' },
    { id: 'buero', titel: 'Büro & Standort', abschnitt: 'Büro', zeichen: 'einstellungen', einstellungen: 'buero', bereich: 'buero', hilfe: 'Name, Anschrift, Telefon und E-Mail des Büros, Bundesland für die Feiertage und das Logo für den Briefkopf der Ausdrucke.' },
    { id: 'projekte', titel: 'Projekte', abschnitt: 'Büro', zeichen: 'projekte', objekt: 'projekt', baum: ['status'] },
    { id: 'projektteams', titel: 'Projektteams', abschnitt: 'Büro', zeichen: 'personen', objekt: 'projektteam',
      hilfe: 'Teams mit Leitung und Mitgliedern. Wer in einem Team ist, ist an allen Projekten des Teams beteiligt: sieht sie und bekommt ihre Benachrichtigungen. Projekte ordnest du hier zu oder in der Projektkarte unter „Wer arbeitet mit“.' },
    { id: 'benutzer', titel: 'Benutzer', abschnitt: 'Einstellungen', zeichen: 'personen', objekt: 'benutzer', baum: ['rolle'], bereich: 'mitarbeiter' },
    { id: 'rechte', titel: 'Rollen & Rechte', abschnitt: 'Einstellungen', zeichen: 'schluessel', bereich: 'mitarbeiter', hilfe: 'Wer darf was: je Rolle und App „an · nur lesen · aus“, aufklappbar je Art von Eintrag sehen, ändern, löschen. Unter „Wer darf was?“ Ausnahmen für einzelne Personen (＋ zusätzlich, − entzogen). Unter „Verwaltung“ je Rolle, welche Bereiche der Verwaltung sie sehen oder ändern darf. Rollen lassen sich anlegen (als Kopie einer vorhandenen), umbenennen und löschen, solange niemand sie hat.' },
    { id: 'partnerportal', titel: 'Partnerportal', abschnitt: 'Einstellungen', zeichen: 'personen', einstellungen: 'partnerportal',
      hilfe: 'Das Partnerportal läuft im Bauportal mit – oder auf einem eigenen Server mit eigener Adresse (z. B. partnerportal.ihr-buero.de). Dann schickt das Bauportal alle 30 Sekunden, was freigegeben ist, und holt Nachrichten, Dateien und Striche ab; der Server des Partnerportals kann das Bauportal selbst nie erreichen. Adresse eintragen, dann einmal „Verbinden“: das Bauportal erzeugt den Schlüssel für den Abgleich und übergibt ihn – das Partnerportal nimmt nur die erste Verbindung an, eine neue erst nach „Trennen“.' },
    { id: 'telefonanlage', titel: 'Telefonanlage', abschnitt: 'Einstellungen', zeichen: 'telefon', objekt: 'telefonanlage', bereich: 'telefon',
      hilfe: 'Die Adressen als Telefonbuch: Die Telefonanlage (z. B. FreePBX) fragt bei jedem Anruf nach dem Namen zur Nummer, die Telefone (z. B. Yealink) holen sich das Verzeichnis zum Suchen und Wählen. Anlage anlegen, einschalten, „Schlüssel erzeugen“ – die Adressen zum Eintragen stehen dann da. Abgefragt werden kann nur aus dem Büronetz (Büro & Standort).' },
    { id: 'ablage', titel: 'Ablage & Server', abschnitt: 'Einstellungen', zeichen: 'dateien', bereich: 'ablage', einstellungen: 'ablage', hilfe: 'Verbindung zum Dateiserver (Freigabe, Benutzer, Kennwort) für Pläne & Dateien und die Projektordner.' },
    { id: 'mail', titel: 'Mail & Versand', abschnitt: 'Einstellungen', zeichen: 'senden', bereich: 'mail', einstellungen: 'mailserver', hilfe: 'Die zentrale Versandstelle: Mailserver (SMTP, Kennwort) und Absender. Notbremse und Bündeln der Erinnerungen stehen unter Meldungen.' },
    { id: 'postfaecher', titel: 'Postfächer zuweisen', abschnitt: 'Einstellungen', zeichen: 'post', objekt: 'gemeinsames_postfach', bereich: 'mail',
      hilfe: 'Wie bisher: Jede:r sieht im Posteingang das eigene Postfach. Hier kommen gemeinsame Postfächer dazu (mail@, rechnungen@ …) – je Postfach, in wessen Posteingang es steht. Gelesen wird über die App des Büros (Microsoft 365, Anwendungsberechtigung Mail.Read, Verwaltung → Mail & Versand) – nur lesen, niemand muss sich anmelden.' },
    { id: 'vorlagen', titel: 'Vorlagen', abschnitt: 'Büro', zeichen: 'drucken', objekt: 'drucklayout', baum: ['ausdruck'], bereich: 'buero',
      hilfe: 'Die Layouts der Ausdrucke: je Ausdruck benannte Layouts mit frei verschiebbaren Feldern (Logo, Absender, Empfänger, Datum, Betreff …) und dem Bereich, in dem der Inhalt fließt. „Neues Layout für …“ und „Layout bearbeiten“ öffnen den Ausdruck mit dem jüngsten Eintrag als Muster. Gewählt wird ein Layout wie eine Vorlage unter „Einstellungen der Seite“.' },
    { id: 'variablen', titel: 'Eigene Variablen', abschnitt: 'Büro', zeichen: 'liste', objekt: 'druckvariable', bereich: 'buero',
      hilfe: 'Texte, die in jedem Ausdruck als {eigen.name} stehen können – z. B. {eigen.bank} für die Bankverbindung oder {eigen.gruss} für die Grußformel. Auch mit Platzhaltern wie {buero.ort} oder {datum}.' },
    { id: 'textvorlagen', titel: 'Textvorlagen', abschnitt: 'Büro', zeichen: 'senden', objekt: 'textvorlage',
      hilfe: 'Texte für Mails, fürs ganze Büro (wie bisher „Vorlage“ im Versand): in jedem Mail-Fenster unter „Vorlage …“ einsetzen, dort auch „Als Vorlage speichern“. Beim Einsetzen werden {firma}, {projekt}, {frist} (heute in einer Woche) und {ich} ersetzt, {anrede} je Empfänger:in.' },
    { id: 'neumail', titel: 'Neuigkeiten-Mail', abschnitt: 'Büro', zeichen: 'senden', bereich: 'system', hilfe: 'Neue Funktionen – oder solche, die es schon gibt („Schon gewusst?“) – als gestaltete Mail an eine Adresse schicken: links Meldungen aus „Was ist neu“ aufnehmen oder frei schreiben, in der Mitte Betreff, Einleitung und die gewählte Meldung (Schild, Überschrift, Erklärung, Bild, Schritte, Ziel des Knopfs), rechts die Vorschau. „Test an mich“ schickt sie erst an dich; verschickt wird über den Postausgang.' },
    { id: 'postausgang', titel: 'Postausgang', abschnitt: 'Büro', zeichen: 'senden', objekt: 'nachricht', baum: ['stand'], bereich: 'postausgang', hilfe: 'Alle Mails des Bauportals – was wartet, was verschickt ist, was nicht ging. Nichts verlässt das Bauportal an dieser Stelle vorbei.' },
    { id: 'posteingang', titel: 'Posteingang prüfen', abschnitt: 'Büro', zeichen: 'suche', hilfe: 'Die Mails deiner Postfächer der letzten Tage (einstellbar) – und warum eine nicht im Mail-Widget steht: selbst geschickt, nur in Kopie oder keinem deiner Projekte zuzuordnen. „Zeitraum neu einlesen“ holt verpasste Mails nach.' },
    // Einstellungen der Apps (wie bisher Verwaltung → Apps): fürs ganze Büro – ⚙ in einer App führt direkt zu ihrer Seite
    // Entscheidung 05.12.2026 („alle umziehen“): was nur eine App betrifft, steht hier – auch Gruppen am Büro und die Einstellungen von Honorar und Zeiten
    { id: 'app_bautagebuch', titel: 'Bautagebuch', abschnitt: 'Apps', zeichen: 'bericht', appEinstellungen: 'bautagebuch',
      hilfe: 'Wie bisher: der Bericht-Assistent „Schritt für Schritt“ – welche Schritte er dir zeigt (für dich, auf allen Geräten) – und wo die Ordner für Berichte und Fotos eingestellt werden.' },
    { id: 'app_bauzeitenplan', titel: 'Bauzeitenplan', abschnitt: 'Apps', zeichen: 'plan', appEinstellungen: 'bauzeitenplan',
      hilfe: 'Wie bisher: beim Löschen von Leistungen fragen und neue Leistungen automatisch mit der vorherigen verknüpfen – gilt auf diesem Gerät.' },
    { id: 'app_ava', titel: 'Ausschreibung & Abrechnung', abschnitt: 'Apps', zeichen: 'ausschreibung', einstellungen: 'buero', appEinstellungen: 'ava',
      gruppen: ['Ausschreibung', 'Vorgaben für Ausschreibungen', 'Vorgaben für Angebotsbesprechungen', 'Abrechnung'],
      hilfe: 'Fürs ganze Büro: das Schema der Vergabenummer, die Vorgaben, die jedes neue LV erbt (Vertragsbedingungen, Fristen, Nachträge mit Prüfablauf), die Grundlagen der Angebotsbesprechung und die Regeln der Abrechnung (Nachträge in der Rechnungsprüfung, Hinweis bei Mengenüberschreitung).' },
    { id: 'app_kataloge', titel: 'Kataloge', abschnitt: 'Apps', zeichen: 'baudaten', einstellungen: 'buero', appEinstellungen: 'kataloge', gruppen: ['Kataloge'],
      hilfe: 'Womit die Katalogpreise umgerechnet werden: Regionalfaktor und Region, dazu die Verrechnungslöhne des Büros je Gewerk.' },
    { id: 'app_honorar', titel: 'Honorar', abschnitt: 'Apps', zeichen: 'euro', objekt: 'honorar_einstellung', einstellungen: 'honorar_einstellung', appEinstellungen: 'honorar',
      hilfe: 'Stundensatz des Büros (für die Kosten der Zeiten, wenn bei der Person keiner steht), Muster der Rechnungsnummer und Zahlungsziel, Angaben zum Vertrag und das Kennwort der PDFs im Projektordner (Verträge und Rechnungen).' },
    { id: 'app_zeiten', titel: 'Zeiten', abschnitt: 'Apps', zeichen: 'uhr', objekt: 'zeit_einstellung', einstellungen: 'zeit_einstellung', appEinstellungen: 'zeiten',
      hilfe: 'Takt (auf so viele Minuten werden alle Zeiten gerundet) und die Arbeitszeit des Büros je Wochentag mit Pause – sie gilt, wenn bei einer Person nichts eigenes steht, und ist die Vorgabe für Kommen und Gehen.' },
    { id: 'app_akquise', titel: 'Akquise', abschnitt: 'Apps', zeichen: 'telefon', objekt: 'akquise_einstellung', einstellungen: 'akquise_einstellung', appEinstellungen: 'akquise',
      hilfe: 'Wie bisher: in welchem Ordner der Ablage die Akquisen liegen (ab Werk „Akquise“) und wie ihr Archiv darin heißt (ab Werk „_Archiv“). Schon angelegte Ordner bleiben, wo sie sind.' },
    { id: 'app_personal', titel: 'Personal', abschnitt: 'Apps', zeichen: 'personen', objekt: 'personal_einstellung', einstellungen: 'personal_einstellung', appEinstellungen: 'personal',
      hilfe: 'Wie bisher: ob das Gehalt als Feld in den Daten steht (ab Werk nicht – dann nur als Dokument in der Akte) und woraus der Kostensatz je Stunde aus dem Gehalt rechnet – Monatsbrutto × 12 mit Arbeitgeberanteil, geteilt durch die Stunden im Jahr ohne Urlaub, Feiertage und Ausfall. Er steht dann im Arbeitszeitmodell der Person als Stundensatz (Kosten der Zeiten im Honorar). Dazu, wie lange die Personalakte nach dem Austritt aufbewahrt wird. Leere Felder gelten wie ab Werk.' },
    { id: 'app_karte', titel: 'Karte', abschnitt: 'Apps', zeichen: 'zielen', einstellungen: 'buero', appEinstellungen: 'karte', gruppen: ['Kartendienste'],
      hilfe: 'Eigene Kartendienste der Städte (WMS mit Layer, z. B. Denkmäler oder Bebauungspläne) für die Karte und die Grundstückskarte.' },
    { id: 'app_bauantrag', titel: 'Bauantrag', abschnitt: 'Apps', zeichen: 'bauantrag', einstellungen: 'bauantrag_einstellung', appEinstellungen: 'bauantrag', dazu: [{ objekt: 'buero', gruppen: ['Bauantrag'] }],
      hilfe: 'Einstellungen der App Bauantrag fürs ganze Büro – z. B. von welcher Seite die Vordrucke für NRW geholt werden (täglich und mit „Aus dem Netz holen“).' },
    { id: 'app_dateien', titel: 'Pläne & Dateien', abschnitt: 'Apps', zeichen: 'plan', einstellungen: 'plan_einstellung', appEinstellungen: 'dateien',
      hilfe: 'Planversand wie bisher: wie die Plannummer des Büros aufgebaut ist (Bedeutung der Stellen, Phasen, Planarten), woran das Gewerk eines Plans erkannt wird (Kennungen wie ELT, Stichworte im Titel), wie groß die Anhänge höchstens sein dürfen und Betreff und Text der Mail. Leere Felder gelten wie ab Werk.' },
    { id: 'app_office', titel: 'Office', abschnitt: 'Apps', zeichen: 'pdf',
      hilfe: 'Bauportal Office: wo die Vorlagen des Büros liegen und welche Platzhalter ({projekt.name}, {heute}, {eigen.gruss} …) beim „Neu ▸ aus Vorlage“ eingesetzt werden – in Word, Excel und PowerPoint im Text, in PDF-Formularen in die Felder, deren Name ein Platzhalter ist (z. B. „projekt.name“).' },
    // Meldungen (02.12.2026, „maximal einfach“): alles, was das Bauportal von sich aus meldet, auf EINER Seite – Notbremse, Bündeln,
    // Benachrichtigungen in „Alles offen“ (Zu-tun-Regeln) mit Zähler, Erinnerungen aus dem Bauzeitenplan. ⚙ in Post & Vorgänge führt hierher.
    { id: 'meldungen', titel: 'Meldungen', abschnitt: 'Einstellungen', zeichen: 'glocke', appEinstellungen: 'post',
      hilfe: 'Alles, was das Bauportal von sich aus meldet, an einer Stelle – zurückhaltend voreingestellt.\n\nNotbremse: Benachrichtigungen für alle aus oder gar keine Mails mehr; was dabei fällig wird, steht als „zurückgehalten“ im Postausgang. Erinnerungen gehen gebündelt hinaus (ab Werk einmal am Tag um 07:00) und nie mehr als drei Tage nach ihrem Termin.\n\nBenachrichtigungen in „Alles offen“: je Art an oder aus, für wen, für welche Projekte und ab welcher Schwelle – die Zahl daneben zeigt, wie viele Benachrichtigungen die Art gerade erzeugt. Jede:r kann unter Mein Konto → Meldungen für sich abweichen oder an der Benachrichtigung selbst „Diese Art nicht mehr zeigen“ wählen.' },
    { id: 'ki', titel: 'KI', abschnitt: 'Einstellungen', zeichen: 'assistent', objekt: 'ki_anbindung', bereich: 'ki' },
    { id: 'ratschlaege', titel: 'Ratschläge', abschnitt: 'Prüfung', zeichen: 'liste_aufgaben', objekt: 'pruefrat', bereich: 'pruefung', baum: ['stand'] },
    { id: 'pruefki', titel: 'Prüf-KI', abschnitt: 'Prüfung', zeichen: 'pruefung', objekt: 'pruefzugang', bereich: 'pruefung' },
    { id: 'fehler', titel: 'Fehler & Fragen', abschnitt: 'System', zeichen: 'liste_aufgaben', objekt: 'meldung', baum: ['stand'], bereich: 'system', hilfe: 'Was über „?“ → „Fehler melden“ und „Frage stellen“ hereinkommt – mit Bildschirmfoto und den automatisch mitgeschickten Angaben. Eine Antwort sieht, wer gefragt hat.' },
    { id: 'angemeldet', titel: 'Angemeldet', abschnitt: 'System', zeichen: 'personen', bereich: 'mitarbeiter', hilfe: 'Wie bisher: wer auf welchem Gerät angemeldet ist und wann zuletzt aktiv – „Beenden“ meldet ein Gerät sofort ab. Je Person auch in ihrer Karte unter Benutzer, mit „Überall abmelden“ und „Startkennwort erzeugen“.' },
    { id: 'sicherung', titel: 'Datensicherung', abschnitt: 'System', zeichen: 'archiv', bereich: 'system', hilfe: 'Wie bisher: jede Nacht um 2:30 Uhr eine Momentaufnahme der Datenbank, auf Knopfdruck zusätzlich; je Art bleiben die letzten 30. Jede neue auf Wunsch von selbst außer Haus; zurückspielen mit Rückfrage, auch von außer Haus (vorher entsteht eine Sicherung „vor dem Zurückspielen“). Fotos, Pläne und Dokumente liegen auf dem Dateiserver und sind nicht Teil der Datenbank.' },
    { id: 'ablagepruefung', titel: 'Ablage aufräumen', abschnitt: 'System', zeichen: 'dateien', bereich: 'system', hilfe: 'Den Dateiserver durchsuchen: Zeitraum rückwärts, alle Projekte oder eine Auswahl, auf Wunsch nur Ordner mit Änderungen und mit tiefer Suche (Text in PDF, Word, Excel, Mails). Gefunden werden doppelte Dateien und Ordner, Dateien am falschen Ort, verwaiste Ordner, Ordner ohne Projektnummer, alte Stände und leere Ordner. Je Fund steht eine Empfehlung, die sich ausführen lässt (Löschen = Papierkorb, „Zurück“ holt es wieder). „Kein Problem“ blendet einen Fund aus, bis sich die Datei ändert. Bericht als Excel.' },
    { id: 'updates', titel: 'Updates', abschnitt: 'System', zeichen: 'aktualisieren', bereich: 'system', hilfe: 'Kataloge einspielen und aktualisieren (Leistungen, Positionen, Gewerke, Baupreisindex) und der Stand des Programms.' },
    { id: 'aufbau', titel: 'Aufbau', abschnitt: 'System', zeichen: 'bausteine', bereich: 'system' },
    { id: 'uebernahme', titel: 'Übernahme', abschnitt: 'System', zeichen: 'import', bereich: 'system' },
  ],
};
