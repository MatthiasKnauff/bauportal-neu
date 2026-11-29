// Was ist neu (wie im bisherigen Bauportal, Wunsch 28.11.2026: „bei jedem Push sofort“): je Push ein paar Einträge – was dazukam,
// wo man es findet (App und Ansicht, „Zeigen ›“) und worauf man schauen soll. Jede:r sieht Neues einmal (gemerkt am eigenen Konto,
// also auf allen Geräten); wer zum ersten Mal kommt, bekommt nur, was höchstens 14 Tage alt ist.
// Wird mit jedem Push nachgeführt – neueste zuerst. stand: Kurzkennung des Commits (leer, solange er noch nicht gepusht ist).

export interface Neuigkeit {
  id: string;          // eindeutig, bleibt (z. B. „2026-11-28-bt-fotos“)
  zeit: string;        // JJJJ-MM-TTTHH:MM – wann es auf den Testserver kam
  stand?: string;      // Commit, mit dem es kam
  app?: string;        // Modul (leer: gilt überall)
  ansicht?: string;    // Ansicht im Modul, zu der „Zeigen ›“ springt
  ziel?: string;       // Stelle, auf die der Rundgang den Scheinwerfer richtet (CSS-Auswahl) – ohne: Karte in der Mitte
  titel: string;
  text: string;        // was es ist und worauf man schauen soll
}

export const NEUIGKEITEN: Neuigkeit[] = [
  { id: '2026-11-29-post-neu-ruegen', zeit: '2026-11-29T17:00', app: 'post', ansicht: 'vorgaenge', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="Neu …"]', titel: 'Post & Vorgänge: „Neu …“ und Schreiben nach VOB/B',
    text: 'Wie bisher „Neu …“: Nachricht, Vorgang festhalten, Mängelrüge vor Abnahme (§ 4 Abs. 7, mit oder ohne Kündigungsandrohung), Mängelrüge nach Abnahme (§ 13 Abs. 5), Terminrüge (§ 5 Abs. 3/4) – mit den Mustertexten von bisher, Frist ab Werk in zwei Wochen. Bei Rügen holt ein Knopf die offenen Mängel bzw. die Ausfälle der Firma aus dem Bautagebuch in den Sachverhalt. Behoben: im Schreiben stand statt des Projekts „{projekt}“.' },
  { id: '2026-11-29-bzp-pfeile-achse', zeit: '2026-11-29T17:00', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Bauzeitenplan: Pfeile wie bisher, Zeitachse füllt die Fläche',
    text: 'Verknüpfungen wieder dunkelblau; zur gewählten Leistung die Vorgänger blau und die Nachfolger orange und kräftiger, die Linie beim Verknüpfen orange wie bisher. Blendet man die Details aus, reicht die Zeitachse jetzt bis an den rechten Rand (vorher blieb ein weißer Streifen).' },
  { id: '2026-11-29-planungsassistent', zeit: '2026-11-29T16:00', stand: '0c35f15', app: 'bauzeitenplan', ansicht: 'plan', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="Assistent"]', titel: 'Planungsassistent wie bisher: Reiter „Planung“',
    text: 'Der Assistent steht wieder rechts neben „Details“ als Reiter „Planung“ – Schritt für Schritt (acht Punkte, Zurück/Weiter) oder alles auf einer Seite: Aus dem Gebäudemodell · Was wird gebaut? (Kacheln) · Größe mit Geschossen · Bauweise · Über dem obersten Geschoss · Leistungen · Baubeginn · Was daraus entsteht. Bei den Leistungen: Abschnitte mit n / m, Suche, Weitere Leistungen, Dauer von Hand, Bauzeit-Faktor, eigene Leistung je Abschnitt, Reihenfolge ziehen (⠿), Vorlage speichern/laden, Notizen je Abschnitt. Die Angaben stehen am Gebäude im Gebäudemodell – alle Apps lesen dort.' },
  { id: '2026-11-29-layouteditor', zeit: '2026-11-29T12:00', stand: 'a337262', app: 'verwaltung', ansicht: 'vorlagen', titel: 'Layouteditor: eigene Layouts für Ausdrucke',
    text: 'In der Druckvorschau gibt es die Art „Layout“ (für die Büroleitung): „Eigenes Layout anlegen“ baut auf der Vorlage auf, die gerade gilt. Felder (Text mit Platzhaltern wie {buero}, {projekt.ort}, {heute} oder eigenen Variablen, Logo, Linie) frei aufs Blatt legen, im Blatt ziehen (Raster 1 mm, mit Umschalt frei) und an der Ecke größer ziehen; festlegen, wo der Inhalt beginnt und in welcher Reihenfolge seine Teile kommen. Alle Layouts stehen unter Verwaltung → Vorlagen („Layout bearbeiten …“), eigene Variablen unter Verwaltung → Eigene Variablen. Übertrag auf Folgeseiten kommt als Nächstes.' },
  { id: '2026-11-29-post-vorgaenge', zeit: '2026-11-29T11:00', stand: 'a337262', app: 'post', ansicht: 'vorgaenge', titel: 'Post & Vorgänge (Anfang): Vorgänge mit VOB-Einleitung',
    text: 'Neue App „Post & Vorgänge“: Vorgänge je Projekt (Behinderungsanzeige, Bedenken, Mängelrüge, Mahnung, Abnahme …) mit Firma, Frist und erledigt. Je nach Art steht der passende Satz nach VOB/B schon als Einleitung da und lässt sich ändern; über „⎙ Drucken / PDF“ an der Karte wird daraus ein Schreiben. Verlauf, „Alles offen“ und Posteingang folgen.' },
  { id: '2026-11-29-direkt-bearbeiten', zeit: '2026-11-29T11:00', stand: 'a337262', titel: 'Felder direkt im Ausdruck bearbeiten',
    text: 'In der Druckvorschau unter „Bearbeiten“ lassen sich Texte, Zahlen und Daten direkt im Ausdruck ändern – anklicken, tippen, Enter (beim Langtext Strg+Enter), Esc verwirft. Die Änderung geht sofort in die Daten zurück, z. B. Kurztext und Menge einer LV-Position.' },
  { id: '2026-11-29-skizze-auswahl', zeit: '2026-11-29T11:00', stand: 'a337262', titel: 'Skizze: Auswählen und einzeln löschen',
    text: 'Beim Skizzieren gibt es „Auswählen ⬚“: einzelne Markierungen anklicken oder mit einem Rahmen mehrere fassen (Umschalt fügt hinzu), dann „Ausgewählte löschen“ oder Entf. Gelöscht werden nur eigene Markierungen – nie etwas aus dem PDF selbst.' },
  { id: '2026-11-29-vorbemerkungen', zeit: '2026-11-29T11:00', stand: 'a337262', app: 'ava', ansicht: 'lv', titel: 'Vorbemerkung aus den Baudaten',
    text: 'Im LV wie bisher: bei den Vorbemerkungen „+ aus den Baudaten einfügen …“ (auch im Kontextmenü) – rund 70 Muster-Vorbemerkungen nach Gewerk. Stellen in [eckigen Klammern] anpassen. Die Sammlung steht unter Baudaten → Vorbemerkungen.' },
  { id: '2026-11-29-kleinigkeiten', zeit: '2026-11-29T11:00', stand: 'a337262', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Pfeilspitze folgt der Maus · Plus-Zeichen ohne weißen Fleck',
    text: 'Beim Ziehen einer Verknüpfung im Bauzeitenplan bleibt die Spitze jetzt auch bei großen Plänen am Mauszeiger. Das „+“ an den Neu-Knöpfen der Menüleisten hat keinen weißen Hintergrund mehr.' },
  { id: '2026-11-29-unterschreiben', zeit: '2026-11-29T10:00', stand: 'a337262', titel: 'Unterschreiben auf Ausdrucken und PDFs',
    text: 'Wie bisher „✍ Unterschreiben“: in der Druckvorschau (z. B. Angebotsbesprechung) oder beim Ansehen eines PDFs unter Skizzieren. Mit Maus oder Finger zeichnen oder die gespeicherte nehmen – auch für jemand anderen am Gerät (z. B. die Bieter:in), dann mit ihrem Namen. Danach auf die Stelle tippen; Name und Datum stehen darunter, im PDF kommt die Unterschrift mit. Die eigene Unterschrift hinterlegst du unter Mein Konto.' },
  { id: '2026-11-29-plan-uebernehmen', zeit: '2026-11-29T07:00', stand: '3dea86c', app: 'dateien', titel: 'Skizze in den Plan übernehmen',
    text: 'Beim Skizzieren auf einem Plan unter „Pläne und Dateien“: „In den Plan übernehmen“ legt ein PDF mit den Kommentaren neben den Plan – „<Plan> kommentiert am TT.MM.JJJJ.pdf“, ohne neuen Planindex. Der Plan selbst bleibt unverändert. Auf dem Testserver gesperrt (er darf den Dateiserver nur lesen).' },
  { id: '2026-11-29-papier-zeiger', zeit: '2026-11-29T06:00', stand: '66ded13', titel: 'Druck: A4/A3 hoch/quer · Zeiger der anderen beim Skizzieren',
    text: 'In der Druckvorschau unter Bearbeiten → Einstellungen der Seite wie bisher das Papier: A4 oder A3, hoch oder quer. Der Preisspiegel kommt ab 7 Bieter:innen von selbst auf A3 quer (abschaltbar am Preisspiegel). Wer gleichzeitig auf demselben Ausdruck oder PDF skizziert, sieht die Zeiger der anderen mit Namen.' },
  { id: '2026-11-29-pdf-ansicht', zeit: '2026-11-29T05:00', stand: '081053c', app: 'bautagebuch', titel: 'Eine PDF-Ansicht: Ansehen · Bearbeiten · Skizzieren',
    text: 'In jeder Druckvorschau oben rechts: „Bearbeiten“ – ein Klick auf einen Eintrag im Ausdruck (z. B. eine LV-Position oder einen Mangel) öffnet seine Karte, was du änderst, steht sofort im Ausdruck; Überschriften, Kopf und Fuß stellen wie bisher den Ausdruck ein. „Skizzieren“ – wie bisher Stift, Marker, Pfeil, Rechteck, Kreis, Haken, Kreuz und Text in Rot, Blau oder Schwarz; die Skizze liegt als eigene Ebene darauf, bleibt, wenn sich der Ausdruck ändert, und wer die Seite offen hat, sieht sie sofort. Beim PDF fragt das Bauportal „mit Skizze?“. Auch PDFs im Projektordner (Pläne, fremde PDFs) lassen sich beim Ansehen mit ✏️ skizzieren.' },
  { id: '2026-11-29-handy-anmeldung', zeit: '2026-11-29T03:00', stand: 'c70ade6', app: 'verwaltung', ansicht: 'konto', titel: 'Handy-Anmeldung (Passkey)',
    text: 'Außerhalb des Büronetzes bestätigst du die Anmeldung am PC mit dem Handy: QR-Code mit der Kamera scannen, Face ID oder Fingerabdruck – fertig. Der PC wird 30 Tage gemerkt. Einrichten einmal unter Mein Konto → „Handy einrichten“. Die Verwaltung schaltet es je Rolle (bzw. je Person) ein, das Büronetz steht in den Bürodaten; Geräte lassen sich an der Karte der Person sperren.' },
  { id: '2026-11-29-live-hilfe', zeit: '2026-11-29T01:00', titel: 'Live-Hilfe: Bildschirm teilen',
    text: 'Am „?“ gibt es wie bisher „Live-Hilfe“: kurz schreiben, worum es geht, dann diesen Tab teilen. Wer im Büro hilft (Bereich System), sieht am „?“ unter „Live-Hilfe geben“, wer wartet, schaut zu, zeigt mit einem roten Zeiger und schreibt im Chat. Beenden geht jederzeit oben in der roten Leiste; der Chat bleibt an der Meldung unter Verwaltung → Fehler & Fragen.' },
  { id: '2026-11-28-nt-pruefablauf', zeit: '2026-11-28T23:00', stand: '01a1988', app: 'ava', ansicht: 'auftraege', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="mit Prüfablauf"]', titel: 'Nachträge mit Prüfablauf',
    text: 'Unter „Aufträge“ wie bisher umschaltbar: einfach oder mit Prüfablauf (gilt fürs Projekt; im Büro einstellbar: ab welcher Auftragssumme automatisch). Klick auf einen Nachtrag zeigt seine Akte: Stufen, Anlass, Ankündigung, angeboten · geprüft · beauftragt, Prüfvermerk, Bauzeit und drei Fristen mit Erinnerung, „strittig“ mit 80 % Abschlag (§ 650c BGB) und die Nachtragsempfehlung zum Drucken.' },
  { id: '2026-11-28-auftraege-leiste', zeit: '2026-11-28T23:00', stand: '01a1988', app: 'ava', ansicht: 'auftraege', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="Nachtragsangebot"]', titel: 'Aufträge: Nachtragsangebot, Protokoll, Auftragsschreiben',
    text: 'Neu in der Leiste wie bisher: Nachtragsangebot der Firma übernehmen (GAEB, Excel, PDF oder Scan – als ein Nachtrag mit ihren Preisen), Protokoll, Auftragsschreiben, Vergabe aufheben, Export und Drucken.' },
  { id: '2026-11-28-lv-drucken', zeit: '2026-11-28T23:00', stand: '01a1988', app: 'ava', ansicht: 'lv', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="Drucken"]', titel: 'Drucken: Preisspiegel und Massenermittlung, Export X86',
    text: 'Drucken bietet wie bisher LV, Preisspiegel und Massenermittlung des ganzen LV; Export nach der Vergabe auch das Auftrags-LV als GAEB X86 (mit Nachträgen). In der Kostenkontrolle gibt es den Export als Excel.' },
  { id: '2026-11-28-lv-details', zeit: '2026-11-28T23:00', stand: '01a1988', app: 'ava', ansicht: 'lv', titel: 'LV: Details zum Projekt und zum Gliederungspunkt',
    text: 'Klick auf die Projektzeile zeigt rechts den Überblick (Kostenrahmen, beauftragt, abgerechnet, wie viele LVs wo stehen, Rechnungen zu prüfen); ein Gliederungspunkt zeigt Summe, Anteil am LV, die teuersten Positionen und was fehlt. Im Kontextmenü stehen die Tastenkürzel. Aufmaßprüfung: Neu Rechnung und Nachtrag in der Leiste, „nur in dieser Rechnung“ zeigen.' },
  { id: '2026-11-28-bzp-pfeile', zeit: '2026-11-28T23:00', stand: '01a1988', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Verknüpfungen kräftiger',
    text: 'Die Pfeile der Verknüpfungen sind kräftiger gezeichnet. Beim Ziehen einer neuen Verknüpfung hat die Linie schon eine Spitze, die genau am Mauszeiger bleibt; die Zeile darunter ist blau markiert – dort loslassen, und die Verknüpfung steht.' },
  { id: '2026-11-28-mitglied', zeit: '2026-11-28T21:00', stand: '1f86369', app: 'verwaltung', ansicht: 'projekte', titel: 'Fehler behoben: Projekt blieb nach Entfernen der Mitgliedschaft sichtbar',
    text: 'Wurde jemandem die Mitgliedschaft entzogen, stand das Projekt bei ihr/ihm noch in der Liste, bis die Seite neu geladen war. Jetzt verschwindet es sofort.' },
  { id: '2026-11-28-bsp-vorlage', zeit: '2026-11-28T20:00', stand: '5e603a0', app: 'ava', ansicht: 'besprechungen', titel: 'Angebotsbesprechung wie dein Protokoll',
    text: 'Das Protokoll steht wieder wie die Vorlage (Tischlerei Blank): eine Angabe je Zeile mit den Abschnitten „Angaben zur Bieter:in“, „Angaben zum Angebot“, „Termine“, „Grundlagen“, dazu „Angebotssumme nach Prüfung“ (netto zuzüglich MwSt., brutto), der Satz „Dieses Protokoll wird bei einer Auftragserteilung Bestandteil des Vertrages!“ und drei Unterschriften: Bauherr:in, Architekt:in, Bieter:in.' },
  { id: '2026-11-28-kleinigkeiten', zeit: '2026-11-28T20:00', stand: '5e603a0', app: '', titel: 'Kleinigkeiten nach deinen Bildern',
    text: 'Bauzeitenplan: „Drucken“ mit Drucker statt „PDF“, „In einem Satz“ mit eigenem Symbol. Adressen als Kacheln: der Auswahl-Haken liegt nicht mehr als Schalter über dem Namen.' },
  { id: '2026-11-28-terminplan-durch', zeit: '2026-11-28T19:30', stand: 'bf3fe95', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Terminplan durch – bitte ansehen',
    text: 'Inventur aus dem alten Quelltext abgehakt, Bildvergleich gemacht. Bewusst später: 3D-Baukasten (mit dem Gebäudemodell), Teilen-Link (mit dem Bauherrenportal), Terminrüge (mit Post & Vorgänge).' },
  { id: '2026-11-28-kat-ausprojekten', zeit: '2026-11-28T19:30', stand: 'bf3fe95', app: 'bauzeitenplan', ansicht: 'leistungen', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="Aus Projekten …"]', titel: 'Leistungskatalog: Aus Projekten … und Import',
    text: 'Wie bisher: Leistungen aus vorhandenen Bauzeitenplänen als eigene Leistungen in den Katalog übernehmen (mit Abschnitt, Gewerk, Dauer). Dazu Import aus Excel/CSV mit Spaltenzuordnung.' },
  { id: '2026-11-28-bzp-darstellung', zeit: '2026-11-28T19:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'plan', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="Darstellung"]', titel: 'Darstellung wie bisher',
    text: 'Unter „Darstellung“: Beschriftung der Balken links · im Balken · rechts (Leistung, Firma, Gewerk, Dauer, Termine, %), Pfeile, Dauer der Gruppen (Zeitspanne, Summe oder beides), Zeilen (farbig, Bänderung, nur aktive Zeile), alle auf-/zuklappen und „beim Löschen fragen“.' },
  { id: '2026-11-28-bzp-satz', zeit: '2026-11-28T19:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'plan', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="In einem Satz"]', titel: 'Plan in einem Satz ändern',
    text: 'Wie bisher unter „Fragen und Antworten“, jetzt als „In einem Satz“ in der Menüleiste: „Malerarbeiten 5 Tage länger“, „Estrich auf 8 AT“, „Fliesen 1 Woche später“, „Maler nach Fliesen“, „Estrich 50 % fertig“ – mit Vorschau und neuem Projektende, ausgeführt als ein Schritt.' },
  { id: '2026-11-28-bzp-ablauf', zeit: '2026-11-28T19:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'ablauf', ziel: '.ablauf-flaeche', titel: 'Ablauf der Teile',
    text: 'Neue Seite links unter Terminplan: je Gebäudeteil eine Kiste mit Zeitraum, Pfeile zeigen die Reihenfolge. Vom Punkt rechts auf eine andere Kiste ziehen verknüpft, Rechtsklick auf den Pfeil löst.' },
  { id: '2026-11-28-bzp-mehrere', zeit: '2026-11-28T19:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Mehrere Leistungen auf einmal ändern',
    text: 'Mehrere Zeilen markieren (Strg/Umschalt), Rechtsklick → „n ändern …“: Gewerk, Firma, Dauer, Fortschritt usw. für alle zugleich – dieselbe Maske wie überall.' },
  { id: '2026-11-28-katalog-zurueck', zeit: '2026-11-28T19:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'leistungen', titel: 'Leistungskatalog: Zurücksetzen …',
    text: 'Für Administrator:innen: setzt die Leistungen auf den Stand ab Werk zurück – erst die Vorschau, dann übernehmen. Eigene Leistungen des Büros bleiben; Rückgängig nimmt alles zurück.' },
  { id: '2026-11-28-hilfemenue', zeit: '2026-11-28T17:00', stand: '3fdf7b1', app: '', ziel: '.kopf-hilfe', titel: '„?“ wieder als Menü – mit Fehler melden und Frage stellen',
    text: 'Wie bisher: Hilfe zu dieser App · Was ist neu · Frage stellen · Erkenntnis fürs Wiki (kommt mit der Wiki-App) · Fehler melden. Beim Melden kurz beschreiben und gern ein Bildschirmfoto dazu (aufnehmen, wählen oder Strg+V). Alles landet in Verwaltung → Fehler & Fragen; eine Antwort steht dann bei der Frage und kommt per Mail.' },
  { id: '2026-11-28-meldungen', zeit: '2026-11-28T17:00', stand: '3fdf7b1', app: 'verwaltung', ansicht: 'meldungen', titel: 'Verwaltung: Fehler & Fragen',
    text: 'Alle Meldungen mit Bildschirmfoto und den automatisch mitgeschickten Angaben (Adresse, App, Projekt, Browser, letzte Fehler). Antwort eintragen – die Fragende sieht sie am „?“ und bekommt sie über den Postausgang per Mail.' },
  { id: '2026-11-28-bzp-teilung', zeit: '2026-11-28T17:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'plan', ziel: '.bzp-teiler', titel: 'Bauzeitenplan: Tabelle | Diagramm wie bisher',
    text: 'Tabelle und Balken stehen wieder nebeneinander, die Trennung lässt sich ziehen (Doppelklick: ganze Tabelle). Die Tabelle rollt in ihrem Teil mit Umschalt+Mausrad. Vorher liefen die Zeilen beim Rollen unter den Balken weg.' },
  { id: '2026-11-28-bzp-ueberzug', zeit: '2026-11-28T17:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Später fertig um … AT, mit Grund',
    text: 'Wie bisher „Zeit und Stand“: in der Karte der Leistung „Später fertig um … Arbeitstage“ und den Grund (Wetter, Firma, Bauherrschaft … oder eigener Text). Der Überzug steht schraffiert am Balken, die Nachfolger rücken mit.' },
  { id: '2026-11-28-bzp-loeschen', zeit: '2026-11-28T17:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Löschen: Dauer umlegen oder Gesamtzeit verkürzen',
    text: 'Wie bisher fragt das Löschen, ob die Dauer auf eine Hauptleistung (gleiches Gewerk in der Gruppe, sonst Vorgänger) umgelegt wird – abschaltbar. Im Kontextmenü neu: Duplizieren … und Unterbrechungen entfernen.' },
  { id: '2026-11-28-kacheln', zeit: '2026-11-28T17:00', stand: '3fdf7b1', app: 'bauzeitenplan', ansicht: 'plan', titel: 'Gebäudeart als Kacheln',
    text: 'Im Planungsassistenten (und im Gebäudemodell) wählst du die Gebäudeart wieder grafisch – mit Zeichen und kurzer Beschreibung wie bisher; darunter die Gebäudeteile.' },
  { id: '2026-11-28-rueckgaengig', zeit: '2026-11-28T15:26', stand: '8433c22', app: 'adressen', ansicht: 'kontakte', ziel: '[aria-label="Letzte Schritte"]', titel: 'Rückgängig ▾: mehrere Schritte und ältere Stände',
    text: 'Wie bisher steht neben Zurück/Wieder „▾ n“: die letzten Schritte – ein Klick nimmt alles bis dorthin zurück. Darunter „Ältere Stände …“: alle Änderungen an den Einträgen dieser Ansicht, Gelöschtes lässt sich wiederherstellen. Gilt in jeder App.' },
  { id: '2026-11-28-adr-netz', zeit: '2026-11-28T15:26', stand: '8433c22', app: 'adressen', ansicht: 'kontakte', ziel: '.platz-rechts', titel: 'Adressen: Schriftverkehr und „Im Netz“',
    text: 'Rechts am Kontakt der Reiter Schriftverkehr (alle Mails an ihn). „🔎 Im Netz“ sucht den Kontakt bei OpenStreetMap und ergänzt Anschrift, Telefon, E-Mail und Internet – nur, was noch leer ist. „Einlesen“ steht wieder unter Datei. Bitte einen Kontakt wählen und ansehen.' },
  { id: '2026-11-28-rundgang', zeit: '2026-11-28T15:26', stand: '8433c22', app: '', titel: 'Rundgang zu „Was ist neu“',
    text: '„Zeigen ›“ führt jetzt durch die Neuigkeiten einer App, Schritt für Schritt mit Scheinwerfer auf der Stelle (wie bisher).' },
  { id: '2026-11-28-neu', zeit: '2026-11-28T14:19', stand: 'a999dcc', app: '', titel: 'Was ist neu – bei jedem Push',
    text: 'Wie im bisherigen Bauportal: Was dazukam, steht hier – je Stand, mit „Zeigen ›“ zur Stelle. Neues für dich ist markiert und kommt nach dem Anmelden einmal von selbst; jederzeit über „?“ oder das Benutzermenü.' },
  { id: '2026-11-28-rechte', zeit: '2026-11-28T14:19', stand: 'a999dcc', app: 'verwaltung', ansicht: 'rechte', ziel: 'table.rechte', titel: 'Rollen & Rechte wie besprochen',
    text: 'Rollen selbst anlegen (als Kopie), umbenennen, löschen, solange niemand sie hat · je Rolle und App „an · nur lesen · aus“, aufklappbar je Art · „Wer darf was?“ mit Ausnahmen je Person (＋/−) · „Verwaltung“: je Bereich – · sehen · ändern, Zugänge „neu setzen“. Oben auf jeder Seite der Verwaltung: „Wer darf hier hinein?“. Bitte ansehen: die drei Ansichten und eine Probe-Rolle.' },
  { id: '2026-11-28-bt-durch', zeit: '2026-11-28T12:30', stand: '2245440', app: 'bautagebuch', ansicht: 'berichte', ziel: '.bt-kopf', titel: 'Bautagebuch durch – bitte ansehen',
    text: 'Bildvergleich mit dem alten Bautagebuch abgeschlossen. Am Handy wählst du den Bericht wieder oben (Nr. · Datum ▾). Leeres Wetter druckt nichts mehr („keine Angabe“).' },
  { id: '2026-11-28-bt-druck', zeit: '2026-11-28T11:26', stand: '197b757', app: 'bautagebuch', ansicht: 'berichte', ziel: '[role=toolbar][aria-label="Menüleiste"] [aria-label="PDF"]', titel: 'Drucken mit oder ohne Fotos, per Mail senden',
    text: 'In der Druckvorschau: Schalter „mit Fotos“ (nur für diesen Ausdruck) und „Per Mail senden …“ an Beteiligte des Projekts; dazu Teilen → Senden in der Menüleiste. Eingaben in den Listen mit × oder Esc verwerfen – Rückgängig bringt Text und Fotos zurück. Ein Bericht ohne Wetter bekommt es automatisch (Projektadresse, Datum).' },
  { id: '2026-11-28-postfach', zeit: '2026-11-28T10:29', stand: 'ab58f60', app: 'verwaltung', ansicht: 'mail', ziel: '.platz-mitte', titel: 'Postfächer: Büro und eigene Adresse',
    text: 'Projektmails gehen über die Büroadresse, wahlweise „von mir“. Je Adresse SMTP/IMAP oder Microsoft 365 (Anmeldung mit Microsoft, kein gespeichertes Kennwort). Das eigene Postfach richtest du unter Mein Konto ein. „Kopie an mich“ geht an die eigene Adresse, sonst ans Büro.' },
  { id: '2026-11-28-ablage', zeit: '2026-11-28T09:52', stand: '900ffca', app: 'dateien', ansicht: 'dateien', titel: 'Ablegen: Ordnerbaum des Projektordners',
    text: 'Im Ablegen-Dialog steht unten immer der Baum des Projektordners, der vorgeschlagene Ordner ist gewählt und aufgeklappt. In den Adressen wählst du die Projekte eines Kontakts aus der Projektliste.' },
  { id: '2026-11-28-bt-bauleitung', zeit: '2026-11-28T09:45', stand: '9847f5f', app: 'bautagebuch', ansicht: 'berichte', ziel: '.bt-kopf', titel: 'Bauleitung vor Ort, Schritte wählen, Foto zuordnen',
    text: 'Mehrere Personen in „Bauleitung vor Ort“ · bei „Schritt für Schritt“ ⚙ Schritte wählen (je Person gemerkt) · am Handy ＋ Foto aufnehmen und zuordnen · im Kalender mit Umschalt+Klick einen Zeitraum markieren und drucken · Erinnerung zur Frist per Mail.' },
];

/** Was für diese Person neu ist: nach dem, was sie zuletzt gesehen hat; beim ersten Mal nur die letzten 14 Tage. */
export function neuFuer(liste: Neuigkeit[], gesehen: string, jetzt = new Date()): Neuigkeit[] {
  const grenze = gesehen || new Date(jetzt.getTime() - 14 * 86400000).toISOString().slice(0, 16);
  return liste.filter((n) => n.zeit > grenze);
}
export const neuesteZeit = (liste: Neuigkeit[]) => liste.reduce((m, n) => (n.zeit > m ? n.zeit : m), '');
