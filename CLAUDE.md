# Bauportal (Neuaufbau) – Regeln für die Arbeit an diesem Repo

Diese Datei gilt für jede Sitzung und jedes Werkzeug, das an diesem Code arbeitet (Claude-Chats, Claude Code aus der App, externe Entwickler:innen). Antworten und Commit-Texte auf Deutsch.

## Grundsätze
- **Kein alter Code.** Nichts aus dem bisherigen Bauportal (`MatthiasKnauff/bauplattform`) übernehmen. Fachliches Verhalten des alten Bauportals gilt als entschieden und wird übernommen – der Code wird neu geschrieben.
- **Alten Code lesen ist erlaubt** (Entscheidung 26.11.2026): Den Quelltext des alten Bauportals lesen, um seine Funktionen genau zu verstehen (Felder, Regeln, Rechenwege, Sonderfälle). Daraus wird nach unseren Regeln komplett neu gebaut – nichts kopieren, nicht abschreiben, keine alte Struktur nachbauen, wo unsere Bausteine es anders lösen.
- **Ursache statt „Sahne“.** Fehler immer an der Ursache beheben. Keine zusätzlichen Absicherungen, Umwege oder Doppelprüfungen, die einen Fehler nur verdecken – auch nicht vorschlagen. Vor dem Beheben kurz sagen, wo die Ursache liegt und was geändert wird.
- **Bausteine wiederverwenden.** Gleiche Funktion = gleicher Baustein (Rückgängig, Detailkarte, Tabelle, Baum, Dialoge …). Vorhandene Bausteine nutzen und dabei möglichst andere überflüssig machen. Anpassungen nur über die vorgesehenen Stellschrauben eines Bausteins, nie „drüber programmieren“. Fehlt eine Stellschraube (z. B. einen Teil ausblenden), wird sie im Baustein eingebaut und dann genutzt – nie den Baustein kopieren und nie von außen (CSS, Umwege) überdecken (27.11.2026, gilt in der Regel immer). Was codetechnisch sehr aufwendig wird, bauen, wenn die Tests grün sind, und danach melden (27.11.2026); fragen nur bei Bedienung oder Recht.
- **Look & Feel** des bisherigen Bauportals bleibt (Werte und Bedienregeln übernehmen, nicht den Code). Aufbau jeder App: Kopfleiste, Abfolge-Leiste (nur mit Abfolge), Menüleiste (Vorwärts/Rückwärts am Anfang), darunter Baum links · Inhalt Mitte · Details rechts; links/rechts ausblendbar, keine gemeinsame Fußzeile.
- **Bedienregeln:** OK speichert und schließt, Abbrechen verwirft mit Rückfrage, links Abbrechen/rechts Hauptknopf · Dialoge nur über Knöpfe schließen · keine Systemdialoge (eigene Auswahl statt nativer Listen) · Kontextmenü höchstens 9 Punkte (27.11.2026, vorher 6) · kein horizontaler Scrollbalken in der Standardbreite (Ausnahme 27.11.2026: Tabellen mit einer Spalte je Bieter:in, z. B. Preisspiegel – die LV-Spalten bleiben dabei links stehen) · Spaltenauswahl und -reihenfolge in allen Tabellen · Dinge direkt verschiebbar ohne Bearbeiten-Modus · Warte-Hinweis ab 1,5 s · Elemente springen beim Eintragen nicht.
- **Geschwindigkeit:** höchstens 50 ms je Klick – als Grenze in den Tests.
- **Nie zu viele Meldungen:** Erinnerungen und Systemmails laufen über die eine zentrale Stelle, gebündelt und zurückhaltend voreingestellt.
- **Keine Mail ohne Blick aus dem Büro** (06.12.2026): Das Bauportal verschickt nie selbst eine Mail, die nicht vorher eine Büromitarbeiter:in gesehen hat. Gilt für alles.
- **Datenschutz zuerst:** Alles, was an eine KI geht, läuft über den KI-Ausgang (Anonymisierung, Protokoll, Kostendeckel). KI schlägt vor, der Mensch bestätigt.
- **KI als eigene Schicht** (20.12.2026): Die KI sitzt als separate Schicht auf der Bauportal-App – das Bauportal rechnet, speichert und läuft vollständig ohne KI; kein Fachwert und kein Ablauf hängt davon ab, dass eine KI da ist. Die Schicht liest und schlägt vor (Baustein `ui/baukasten/ki.tsx`: `kiAn`, `kiFragen`), alles über den einen KI-Ausgang; jede Person schaltet sie in der Kopfleiste an/aus, die Verwaltung kann sie ganz abschalten. KI-Aufrufe nie in Fachmodule (`src/module/*`) oder in den Rechenweg einbauen.
- **Dateiablage:** Originale bleiben im Dateisystem, in der Datenbank höchstens Vorschaubilder. Der Testserver darf die Ablage nur lesen.
- **Mocks/Entwürfe hell**; offene Entscheidungen rot, entschiedene grün.

## Architektur (Kurzfassung)
TypeScript (Server und Oberfläche, SolidJS), PostgreSQL; Python nur für Hilfsdienste (`dienste/`: Datei, IFC, Druck, KI). Jede Änderung ist ein Befehl im Protokoll (Rückgängig, Abgleich, Herkunft je Wert). Datenmodell einmal im Beipackzettel des Moduls beschreiben (`src/module/*/beipackzettel.ts`), alles andere daraus erzeugen. Rechte sitzen in der Datenbank. Den aktuellen Aufbau zeigt `tools/aufbau.mjs` bzw. Verwaltung → Aufbau – vor größeren Änderungen dort lesen.

## Arbeitsablauf
- Vor dem Push: `npm run typen` und `npm test` lokal grün; bei Oberflächen-Änderungen auch `npm run test:klick`.
- Vor dem Push `git pull --rebase` (mehrere Sitzungen können parallel pushen).
- Push auf `main` → Testserver (bauportal-test.gk3-architektur.de, GK31). Produktion (bauportal.gk3-architektur.de, GK3 2) nur über ein Release, das Matthias selbst freigibt.
- Nach jedem Push melden: Liste der Änderungen, welcher Build grün ist und was damit auf dem Testserver ist, dazu der Freigabe-Link mit der nächsten Versionsnummer: `https://github.com/MatthiasKnauff/bauportal-neu/releases/new?tag=v<nächste Version>&target=main`. Wenn der Build fertig ist, eine Push-Nachricht schicken.
- Fragen an Matthias zum Anklicken stellen, gesammelt am Anfang eines Blocks; nach seinem GO ohne Rückfrage bis zur ersten fertigen Version durcharbeiten.
- **Nicht anhalten** (26.11.2026): ohne Pause weiterarbeiten, Rückfragen sammeln – Matthias fragt regelmäßig selbst, ob Fragen offen sind.
- **Reihenfolge halten** (26.11.2026): Was Matthias zwischendurch in den Chat wirft, kommt auf die Liste – nicht sofort einschieben. Bei der eigenen Reihenfolge bleiben, außer er sagt ausdrücklich etwas anderes.
- **Zwischenstände etwa halbstündlich** auf den Testserver pushen (wenn grün).
- **App fertig melden** (27.11.2026): Wenn eine App aus Sicht von Claude durch ist, ausdrücklich melden („App X durch – bitte ansehen“) mit kurzer Liste: was da ist, was bewusst anders/weggelassen ist, wo Matthias draufschauen soll.
- **Alle Apps nachbauen** (26.11.2026): Alle Apps des alten Bauportals dürfen nachgebaut werden, außer es widerspricht diesen Regeln oder dem neuen Konzept (dann als Frage sammeln).
- **Gebäudemodell: erst in ChatGPTs Text sehen** (22.12.2026): Bevor am neuen Gebäudemodell (Gebäudewissen, Assistent) etwas entworfen oder gebaut wird, den kompletten Konzepttext von ChatGPT wieder lesen (Projekt „Bauportal“, Dokumente `claude/chatgpt-gebaeude-wissenssystem-teil1…4.txt`) und das Vorhaben daran prüfen. Abweichungen davon nicht still einbauen, sondern als Frage sammeln.
- Zeitangaben nicht in Entwickler-Tagen/Wochen.
- Handbuch und Dokumentation nicht nach jedem Build neu erstellen – nur auf Zuruf.
- Umstieg Modul für Modul: das alte Bauportal läuft weiter, bis das jeweilige Modul hier fertig ist.
