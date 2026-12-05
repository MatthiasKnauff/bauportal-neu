# Pläne & Dateien – Vergleich mit dem bisherigen Bauportal

Stand 26.11.2026. Grundlage: `plaene-alle.js`, `plaene-dateiops.js`, `plaene-office.js`, `plaene-mein.js` des bisherigen Bauportals.

## Haben wir
- Ordner des Projekts als Baum, Inhalt als Tabelle, Pfadleiste, Datei rechts mit Bildvorschau, Öffnen, Herunterladen
- **Alle Dateien** (neu 26.11.): der ganze Projektordner mit Unterordnern, Filter nach Art (PDF, Fotos, CAD, Office, Mails, Sonstige), Zeitraum und Ordner, Suche über Name und Ordner, neueste zuerst

## Nachgebaut (Inventur 05.12.2026, alt `plaene*.py`, `static/plaene-*.js` gegen neu)
1. ✓ Vorschaubilder S/M/L oder Liste (je Gerät gemerkt), erzeugt im Hintergrund
2. ✓ Dateien ändern: Kontextmenü, Strg+C/X/V, F2, Entf → Papierkorb mit Wiederherstellen, auf Ordner ziehen, „Kopieren/Verschieben nach …“ auch in ein anderes Projekt, Rückgängig – auf dem Testserver nur lesen
3. ✓ Mehrere markieren (Strg/Umschalt)
4. ✓ Mein Ordner
5. ✓ Bauportal Office mit früheren Fassungen
6. ✓ Details: Angaben aus der Datei, Aufnahmeort und nächste Baustelle
7. ✓ Pläne: Planname-Schema, Planarten, Leistungsphasen, Kennungen → Gewerk, ältere Stände, Versand mit Versandliste, Plotauftrag

Nichts offen.

## Regelfragen
- Dateien ändern: nur auf dem Produktivserver möglich – auf dem Testserver ausgegraut mit Hinweis (wie „Im Projektordner ablegen“)?
