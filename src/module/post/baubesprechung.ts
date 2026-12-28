// Baubesprechung mit Protokoll (Post & Vorgänge, 08.12.2026 – neu, gab es im bisherigen Bauportal nicht): je Besprechung Datum, Ort,
// Teilnehmer:innen und die Punkte. Jeder Punkt hat eine Art (Information, Aufgabe, Beschluss), wer zuständig ist (Firma und/oder
// jemand aus dem Büro) und eine Frist. Punkte für jemanden aus dem Büro werden zu To-dos (server/baubesprechung.ts) – erledigt gilt hier wie
// dort. Offene Punkte gehen in die nächste Besprechung mit (Nachverfolgung). Das Protokoll geht als PDF über das Mail-Fenster hinaus.
import type { ObjektModell, Werte } from '../../kern/modell';
import type { Ausdruck } from '../../kern/druck';
import { PROJEKTARBEIT_BUERO } from '../../kern/rechte';

const rechte = PROJEKTARBEIT_BUERO;
export const PUNKTARTEN = [{ wert: 'aufgabe', titel: 'Aufgabe' }, { wert: 'info', titel: 'Information' }, { wert: 'beschluss', titel: 'Beschluss' }];

export const baubesprechung: ObjektModell = {
  name: 'baubesprechung', titel: 'Besprechung', titelMehrzahl: 'Besprechungen', anzeigeFeld: 'thema', ersatzName: ['nummer', 'datum'], sortierFeld: 'datum',
  projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'nummer', titel: 'Nr.', art: 'zahl', inListe: true, breite: 60, kartenBreite: 1, gruppe: 'Besprechung' },
    { name: 'thema', titel: 'Thema', art: 'text', inListe: true, breite: 260, kartenBreite: 5, vorschlagen: true, gruppe: 'Besprechung' },
    { name: 'datum', titel: 'Datum', art: 'datum', pflicht: true, inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Besprechung' },
    { name: 'uhrzeit', titel: 'Uhrzeit', art: 'text', kartenBreite: 1, gruppe: 'Besprechung' },
    { name: 'ort', titel: 'Ort', art: 'text', vorschlagen: true, kartenBreite: 3, gruppe: 'Besprechung' },
    { name: 'teilnehmer', titel: 'Teilnehmer:innen (Firmen, Beteiligte)', art: 'mehrfach', ziel: 'kontakt', inListe: true, breite: 240, gruppe: 'Teilnehmer:innen' },
    { name: 'teilnehmer_buero', titel: 'aus dem Büro', art: 'mehrfach', ziel: 'benutzer', gruppe: 'Teilnehmer:innen' },
    { name: 'teilnehmer_text', titel: 'weitere (Name, Firma)', art: 'text', gruppe: 'Teilnehmer:innen' },
    { name: 'naechste', titel: 'Nächste Besprechung am', art: 'datum', kartenBreite: 2, gruppe: 'Nächste Besprechung', datumVorschlaege: [{ titel: '+1 Woche', wochen: 1, ab: 'datum' }, { titel: '+2 Wochen', wochen: 2, ab: 'datum' }] },
    { name: 'naechste_uhrzeit', titel: 'um', art: 'text', kartenBreite: 1, gruppe: 'Nächste Besprechung' },
    { name: 'von', titel: 'Protokoll von', art: 'verweis', ziel: 'benutzer', nurLesen: true, spalte: true, breite: 160, gruppe: 'Herkunft' },
    { name: 'pdf', titel: 'Als PDF', art: 'text', nichtKopieren: true, spalte: true, breite: 200, gruppe: 'Herkunft' },
  ],
};

export const besprechungspunkt: ObjektModell = {
  name: 'besprechungspunkt', titel: 'Punkt', titelMehrzahl: 'Punkte', anzeigeFeld: 'text', sortierFeld: 'reihe', projektFeld: 'projekt', rechte,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true, verborgen: true },
    { name: 'besprechung', titel: 'Besprechung', art: 'verweis', ziel: 'baubesprechung', pflicht: true, verborgen: true },
    { name: 'reihe', titel: 'Nr.', art: 'zahl' },
    { name: 'text', titel: 'Punkt', art: 'langtext', pflicht: true },
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: PUNKTARTEN },
    { name: 'firma', titel: 'zuständig (Firma, Beteiligte:r)', art: 'verweis', ziel: 'kontakt' },
    { name: 'personen', titel: 'zuständig im Büro (wird To-do)', art: 'mehrfach', ziel: 'benutzer' },
    { name: 'frist', titel: 'bis', art: 'datum', datumVorschlaege: [{ titel: '+1 Woche', wochen: 1 }, { titel: '+2 Wochen', wochen: 2 }] },
    { name: 'erledigt', titel: 'Erledigt', art: 'ja_nein' },
    { name: 'aufgabe', titel: 'To-do dazu', art: 'verweis', ziel: 'aufgabe', verborgen: true },       // setzt der Server
    { name: 'weiter', titel: 'Läuft weiter in', art: 'verweis', ziel: 'besprechungspunkt', verborgen: true },   // in die nächste Besprechung übernommen – das To-do hängt dann dort
    { name: 'aus', titel: 'Übernommen aus', art: 'verweis', ziel: 'besprechungspunkt', verborgen: true },   // der Punkt der vorigen Besprechung
  ],
};

/** Offene Punkte der vorigen Besprechung, die in dieser noch nicht stehen – für „Offene Punkte übernehmen“ (Informationen laufen nicht mit). */
export function offeneVon<T extends { id: string; werte: Werte }>(vorige: T[], hier: T[]): T[] {
  const da = new Set(hier.map((p) => String(p.werte.aus ?? '')));
  return vorige.filter((p) => p.werte.erledigt !== true && p.werte.art !== 'info' && !p.werte.weiter && !da.has(p.id));
}

export const besprechungAusdruck: Ausdruck = {
  id: 'post.besprechung', skizzieren: true, titel: 'Besprechungsprotokoll', objekt: 'baubesprechung', dateiname: 'Protokoll {nummer} {thema} {datum}', rolle: 'protokolle', vermerk: 'pdf',
  fuss: '{buero} · {projekt} · Besprechung {nummer}[ vom {datum}]',
  bloecke: [
    { id: 'kopf', art: 'briefkopf' },
    { id: 'titel', art: 'titel', text: 'Besprechungsprotokoll[ Nr. {nummer}]', unter: '{projekt}[ · {thema}]' },
    { id: 'angaben', art: 'felder', felder: ['datum', 'uhrzeit', 'ort'] },
    { id: 'teilnehmer', art: 'felder', titel: 'Teilnehmer:innen', einspaltig: true, felder: ['teilnehmer', 'teilnehmer_buero', 'teilnehmer_text'] },
    { id: 'punkte', art: 'liste', objekt: 'besprechungspunkt', ueber: 'besprechung', titel: 'Punkte', spalten: ['reihe', 'text', 'art', 'firma', 'personen', 'frist', 'erledigt'] },
    { id: 'naechste', art: 'felder', titel: 'Nächste Besprechung', felder: ['naechste', 'naechste_uhrzeit'] },
    { id: 'hinweis', art: 'absatz', text: 'Einwände gegen dieses Protokoll bitte innerhalb von einer Woche nach Zugang schriftlich – sonst gilt es als anerkannt.' },
  ],
};
