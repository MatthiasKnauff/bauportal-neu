// Posteingang (wie im bisherigen Bauportal, bpcore/posteingang.py) – reine Rechnung: Art einer Mail erkennen, sie einem der eigenen
// Projekte zuordnen (Projektnummer, Absender und Beteiligte als Firmen des Projekts, Stichworte, Firmennamen im Text, gelernte Absender),
// eigene Kopien und reine CC-Mails ausblenden (außer man wird persönlich angesprochen), Prüfpflichten mit Frist als Aufgabe vorschlagen
// und wann der nächste Abruf fällig ist. Gespeichert wird nur die Übersicht (Absender, Betreff, Zeit, kurze Vorschau, Anhangnamen).
import { datumPlus, datumText as de, heuteIso, plusTage } from '../../kern/datum';
import { ohneUmlaute } from '../../kern/werttext';

export interface RohMail {
  id: string; postfach: string; von: string; vonName: string; an: string[]; cc: string[];
  betreff: string; zeit: string; vorschau: string; suchtext: string; anhaenge: string[]; link: string;
  /** die volle Kennung beim Anbieter (Microsoft 365) – damit lädt der Mailclient Text und Anhänge beim Öffnen; leer bei IMAP */
  quelle?: string;
  /** vom Bauportal selbst verschickt (Kennzeichnung X-Bauportal) – kein Eingang */
  vomBauportal?: boolean;
  /** Kennung des Mailverlaufs (Microsoft 365: conversationId) – Antworten gehören zum Projekt der ersten Mail */
  verlauf?: string;
}
export interface Projektmerkmale { id: string; name: string; nummer: string; worte: string[]; mails: Record<string, string>; domains: Record<string, string>; firmen: Record<string, string>;
  /** Straße mit Hausnummer der Baustelle als Muster (gefaltet) und wie sie heißt */
  anschrift?: { rx: string; text: string };
  /** ruhendes oder abgeschlossenes Projekt – zählt mit, aktive gehen bei Gleichstand vor */
  ruht?: boolean }

export const falt = (s: unknown): string => ohneUmlaute(s)
  .normalize('NFKD').replace(/[̀-ͯ]/g, '');

export const ARTEN: [string, RegExp][] = [
  ['Schlussrechnung', /schlussrechnung|schlussabrechnung/], ['Rechnung', /rechnung|invoice|faktura|\bre[-\s]?nr|abschlag|teilrechnung/],
  ['Nachtrag', /nachtrag|mehrkosten|zusatzleistung|§\s*2\s*abs/], ['Angebot', /angebot|kostenvoranschlag|offerte/],
  ['Behinderung', /behinderung|bedenken|§\s*4\s*abs\.?\s*3|§\s*6\s*abs/], ['Mangel', /mangel|maengel|schaden|reklamation/],
  ['Termin', /termin|frist|abnahme|besprechung|baubesprechung|ortstermin|einladung/], ['Plan', /\bplan\b|plaene|zeichnung|\.dwg|\.pdf.*index/],
];
export const MAILARTEN = [...ARTEN.map(([a]) => a), 'Nachricht'];

/** Art aus Betreff, Anhangnamen und Anfang des Texts – die erste passende gewinnt. */
export function artVon(m: Pick<RohMail, 'betreff' | 'anhaenge' | 'vorschau'>): string {
  const t = falt([m.betreff, m.anhaenge.join(' '), m.vorschau.slice(0, 200)].join(' '));
  return ARTEN.find(([, rx]) => rx.test(t))?.[0] ?? 'Nachricht';
}

const STOPP = new Set(['neubau', 'umbau', 'anbau', 'sanierung', 'erweiterung', 'modernisierung', 'strasse', 'weg', 'platz', 'allee', 'haus', 'gebaeude',
  'projekt', 'bauvorhaben', 'wohnhaus', 'wohnungen', 'halle', 'essen', 'bochum', 'dortmund', 'bottrop', 'gelsenkirchen', 'duisburg', 'oberhausen',
  'muelheim', 'herne', 'gladbeck', 'recklinghausen', 'musterprojekt', 'neue', 'neuer', 'neues', 'alte', 'alter', 'altes', 'nord', 'sued', 'west', 'dach',
  'wohnung', 'buero', 'garage', 'ausbau', 'einbau', 'aufstockung', 'umnutzung', 'abbruch', 'rueckbau', 'familie', 'herr', 'frau', 'gmbh', 'stadt', 'innen',
  'aussen', 'fenster', 'fassade', 'keller', 'dachgeschoss', 'einfamilienhaus', 'mehrfamilienhaus', 'doppelhaus', 'reihenhaus', 'objekt', 'teil', 'ring']);
export const FREEMAIL = new Set(['gmail.com', 'googlemail.com', 'web.de', 'gmx.de', 'gmx.net', 't-online.de', 'outlook.com', 'hotmail.com', 'hotmail.de',
  'live.de', 'yahoo.de', 'yahoo.com', 'icloud.com', 'me.com', 'aol.com', 'freenet.de', 'arcor.de', 'posteo.de', 'mailbox.org']);

/** Merkmale eines Projekts: Nummer, markante Wörter aus Name und Straße, Adressen und Domains seiner Firmen, Firmennamen. */
export function merkmale(p: { id: string; name: string; nummer: string; strasse: string; ort: string; ruht?: boolean }, firmen: { name: string; email: string }[]): Projektmerkmale {
  const worte = new Set<string>();
  for (const w of `${p.name} ${p.strasse}`.match(/[A-Za-zÄÖÜäöüß]{4,}/g) ?? []) {
    const f = falt(w).replace(/(strasse|str)$/, '');
    if (f.length >= 4 && !STOPP.has(f) && falt(p.ort) !== f) worte.add(f);
  }
  const mails: Record<string, string> = {}, namen: Record<string, string> = {};
  for (const k of firmen) {
    for (const e of k.email.toLowerCase().split(/[;,\s]+/)) if (e.includes('@')) mails[e] = k.name;
    const kern = falt(k.name.replace(/\b(gmbh|co|kg|ag|ug|mbh|gbr|ohg|e\.?k|inh|und)\b\.?|&/gi, ' ')).split(/\s+/).filter(Boolean).join(' ');
    if (kern.length >= 6) namen[kern] = k.name;
  }
  const domains = Object.fromEntries(Object.entries(mails).map(([e, n]) => [e.split('@')[1]!, n]).filter(([d]) => !FREEMAIL.has(d!)));
  // „Grillostraße 24“ steht im Text auch als „Grillostr. 24“ oder „Grillo-Straße 24“
  const sn = /^(.*?[a-z])[\s.-]*(\d+)\s*([a-z])?\b/.exec(falt(p.strasse).trim());
  const stamm = sn ? sn[1]!.replace(/[\s-]*(strasse|str\.?)$/, '') : '';
  const anschrift = sn && stamm.length >= 3 ? { rx: `(?<![a-z])${stamm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]*')}[\\s-]*(?:strasse|str\\.?)?\\s*${sn[2]}${sn[3] ? `\\s*${sn[3]}` : ''}(?![0-9])`, text: p.strasse.trim() } : undefined;
  return { id: p.id, name: p.name, nummer: falt(p.nummer).replace(/\s+/g, ''), worte: [...worte], mails, domains, firmen: namen, ...(anschrift ? { anschrift } : {}), ...(p.ruht ? { ruht: true } : {}) };
}

/** Die Projektnummer im Text (Betreff, Text, Anhänge), egal wie geschrieben: „A481“, „A 481“, „A-481“, „2026-014“, „2026/014“ – Buchstaben und
 *  Ziffern der Nummer in ihrer Folge, dazwischen beliebige Trenner. Nur Nummern mit Ziffern; rein aus Ziffern erst ab vier Stellen. */
export function nummerRx(nummer: string): RegExp | null {
  const teile = nummer.match(/[a-z]+|\d+/g) ?? [], ziffern = teile.filter((x) => /\d/.test(x)).join('');
  if (!ziffern || (teile.every((x) => /\d/.test(x)) ? ziffern.length < 4 : teile.join('').length < 3)) return null;
  return new RegExp(`(?<![a-z0-9])${teile.join('[\\s._/-]*')}(?![0-9])`);
}

/** Wird man im Text persönlich angesprochen? („Hallo Matthias“, „Sehr geehrter Herr Knauff“, „@Matthias“, „Matthias, …“ am Anfang) */
export function angesprochen(text: string, namen: string[]): boolean {
  if (!namen.length) return false;
  const t = falt(text).slice(0, 700), n = `(?:${namen.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`;
  return new RegExp(`(?:hallo|hi|hey|moin|servus|lieber|liebe|guten (?:morgen|tag|abend)|sehr geehrte[rs]? (?:herr|frau)|herr|frau|@)\\s*${n}\\b`).test(t)
    || new RegExp(`^\\s*${n}\\b\\s*[,!]`).test(t);
}
/** Vor- und Nachname (Wörter ab drei Buchstaben) für „angesprochen“. */
export const namenVon = (name: string): string[] => [...new Set(falt(name).match(/[a-z]{3,}/g) ?? [])].slice(0, 4);

/** Nur zur Kenntnis: wir stehen nur in CC, nicht unter „An“. */
export const nurKenntnis = (m: Pick<RohMail, 'an' | 'cc'>, wir: Set<string>): boolean =>
  !!(m.an.length || m.cc.length) && !m.an.some((a) => wir.has(a.toLowerCase())) && m.cc.some((a) => wir.has(a.toLowerCase()));

export interface Zugeordnet { projekt: string | null; grund: string; art: string; persoenlich: boolean }
/** Einem der eigenen Projekte zuordnen (wie bisher, Punkte je Grund – der beste gewinnt). Ohne Projekt bleibt eine Mail nur, wenn sie
 *  einen persönlich anspricht; sonst null (gehört nicht in die Übersicht). gelernt: Absender → Projekt aus früheren Zuordnungen. */
export function zuordnen(m: RohMail, P: Projektmerkmale[], namen: string[], gelernt: Record<string, string> = {}, verlaeufe: Record<string, string> = {}): Zugeordnet | null {
  const t = falt([m.betreff, m.suchtext || m.vorschau, m.anhaenge.join(' ')].join(' '));
  const beteiligt = [...m.an, ...m.cc].map((a) => a.toLowerCase()).filter(Boolean), von = m.von.toLowerCase(), domain = von.split('@')[1] ?? '';
  let best: { punkte: number; p: Projektmerkmale; grund: string } | null = null;
  // wie viele Projekte ein Wort im Namen tragen: ein einzelnes Wort zählt nur, wenn es zu genau einem Projekt gehört
  const haeufig = new Map<string, number>();
  for (const p of P) for (const w of p.worte) haeufig.set(w, (haeufig.get(w) ?? 0) + 1);
  for (const p of P) {
    let grund = '', punkte = 0;
    if (nummerRx(p.nummer)?.test(t)) { grund = `Projektnummer ${p.nummer.toUpperCase()}`; punkte = 4; }
    else if (m.verlauf && verlaeufe[m.verlauf] === p.id) { grund = 'Antwort im selben Mailverlauf'; punkte = 3.6; }
    else if (p.anschrift && new RegExp(p.anschrift.rx).test(t)) { grund = `Baustelle: ${p.anschrift.text}`; punkte = 3.3; }
    else if (p.mails[von]) { grund = `Absender: ${p.mails[von]}`; punkte = 3; }
    else if (p.domains[domain]) { grund = `Firma: ${p.domains[domain]}`; punkte = 2.5; }
    else if (gelernt[von] === p.id) { grund = 'Absender schrieb schon zu diesem Projekt'; punkte = 2.4; }
    else {
      const mit = beteiligt.find((a) => p.mails[a]) ?? beteiligt.find((a) => p.domains[a.split('@')[1] ?? '']);
      const worte = p.worte.filter((w) => new RegExp(`\\b${w}`).test(t)).sort();
      const firma = Object.entries(p.firmen).find(([k]) => t.includes(k))?.[1];
      if (mit) { grund = `Beteiligt: ${p.mails[mit] ?? p.domains[mit.split('@')[1] ?? '']}`; punkte = 2; }
      else if (worte.length >= 2) { grund = `Stichworte: ${worte.slice(0, 2).join(', ')}`; punkte = 1.5 + Math.min(worte.length, 6) / 100; }   // mehr Treffer gewinnen
      else if (firma) { grund = `Firma im Text: ${firma}`; punkte = 1.2; }
      else if (worte.length && haeufig.get(worte[0]!) === 1) { grund = `Stichwort: ${worte[0]}`; punkte = 1; }
    }
    if (p.ruht) punkte -= 0.3;   // aktive Projekte gehen vor
    if (punkte > 0 && (!best || punkte > best.punkte)) best = { punkte, p, grund };
  }
  if (best) return { projekt: best.p.id, grund: best.grund, art: artVon(m), persoenlich: false };
  if (angesprochen(m.suchtext || m.vorschau, namen)) return { projekt: null, grund: 'persönlich angesprochen', art: artVon(m), persoenlich: true };
  return null;
}

const werktage = (iso: string, n: number) => { let d = iso; while (n > 0) { d = plusTage(d, 1); const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w !== 0 && w !== 6) n--; } return d; };

/** Prüfpflicht (wie bisher): erkannte Rechnungen, Nachträge, Angebote und Pläne bekommen eine Frist ab Eingang – als Vorschlag unter
 *  „Alles offen“ (Wunsch 10.12.2026: nicht von selbst unter den eigenen To-dos; wer will, zieht ihn herüber). */
export function pruefpflicht(m: Pick<RohMail, 'vonName' | 'von' | 'betreff' | 'link'>, art: string, eingang: string): { titel: string; faellig: string; notiz: string } | null {
  const wer = m.vonName || m.von || 'Absender';
  const F: Record<string, [string, string, string]> = {
    Schlussrechnung: [plusTage(eingang, 30), `Schlussrechnung von ${wer} prüfen`, 'Prüfpflicht: Die Schlussrechnung ist binnen 30 Tagen nach Zugang zu prüfen und zu bezahlen; Einwände gegen die Prüfbarkeit nur bis dahin (§ 16 Abs. 3 Nr. 1 VOB/B, § 650g Abs. 4 BGB).'],
    Rechnung: [plusTage(eingang, 21), `Rechnung von ${wer} prüfen und freigeben`, 'Prüfpflicht: Abschlagszahlungen sind binnen 21 Tagen nach Zugang der Aufstellung fällig (§ 16 Abs. 1 Nr. 3 VOB/B).'],
    Nachtrag: [plusTage(eingang, 14), `Nachtrag von ${wer} prüfen`, 'Prüfpflicht: Nachtragsangebot dem Grunde und der Höhe nach prüfen (§ 2 Abs. 5/6 VOB/B); Einigung binnen 30 Tagen anstreben, danach kann angeordnet werden (§ 650b BGB).'],
    Angebot: [plusTage(eingang, 7), `Angebot von ${wer} prüfen und werten`, 'Prüfpflicht: Angebot prüfen und werten – Bindefrist des Angebots beachten.'],
    Plan: [werktage(eingang, 10), `Pläne von ${wer} prüfen und freigeben`, 'Prüfpflicht: Pläne prüfen, freigeben oder Bedenken mitteilen – übliche Frist 10 Werktage, sofern der Vertrag nichts anderes regelt.'],
  };
  const f = F[art]; if (!f) return null;
  const [faellig, titel, grund] = f;
  return { titel: `${titel}: ${m.betreff}`.slice(0, 280), faellig,
    notiz: [grund, `Frist bis ${de(faellig)} (Eingang ${de(eingang)})`, `Mail: ${m.betreff}`, `von ${wer} (${m.von})`, m.link].filter(Boolean).join('\n').slice(0, 4000) };
}

/** Erinnerung zu einer Mail vorschlagen (wie bisher, für Mails ohne Prüfpflicht): Fragen und Bitten um Rückmeldung → „antworten“ in
 *  zwei Tagen; Behinderung/Bedenken in 2, Mängelmeldung in 5 Tagen; Termin mit Datum im Betreff oder Text → einen Tag vorher. Sonst null. */
export function vorschlag(m: { betreff: string; vorschau: string; von: string; vonName: string; zeit: string }, art: string): { titel: string; faellig: string; notiz: string } | null {
  const t0 = /^\d{4}-\d{2}-\d{2}/.test(m.zeit) ? m.zeit.slice(0, 10) : heuteIso();
  const wer = m.vonName || m.von || 'Absender', notiz = [`Mail: ${m.betreff}`, `von ${wer} (${m.von}), eingegangen ${de(t0)}`].join('\n');
  const mit = (titel: string, faellig: string) => ({ titel: titel.slice(0, 200), faellig, notiz });
  if (art === 'Behinderung') return mit(`Behinderungsanzeige/Bedenken von ${wer} beantworten`, plusTage(t0, 2));
  if (art === 'Mangel') return mit(`Mängelmeldung von ${wer} nachgehen`, plusTage(t0, 5));
  if (art === 'Termin') {
    const d = /\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})?/.exec(`${m.betreff} ${m.vorschau}`);
    if (!d) return null;
    let j = d[3] ? Number(d[3]) : Number(t0.slice(0, 4)); if (j < 100) j += 2000;
    const tag = `${j}-${d[2]!.padStart(2, '0')}-${d[1]!.padStart(2, '0')}`;
    if (Number.isNaN(Date.parse(`${tag}T12:00:00Z`)) || tag < t0) return null;
    const vorher = plusTage(tag, -1);
    return mit(`Termin: ${m.betreff}`, vorher < t0 ? t0 : vorher);
  }
  if (art !== 'Nachricht') return null;   // Rechnung, Nachtrag, Angebot, Plan: Prüfpflicht (Aufgabe mit Frist)
  const t = falt(`${m.betreff} ${m.vorschau}`);
  if (!/\?|bitte um (ruckmeldung|rueckmeldung|antwort|info|stellungnahme|bestatigung|bestaetigung|freigabe)|um (ruckmeldung|rueckmeldung)|konnten sie|koennten sie|konnen sie|koennen sie|wurden sie|wuerden sie|waren? sie|waeren? sie|bearbeitungsstand|wie ist der stand|teilen sie (uns|mir) mit|bitte (pruf|pruef|bestatig|bestaetig|melden|teilen|senden|schick)/.test(t)) return null;
  return mit(`${wer} antworten: ${m.betreff || 'Mail'}`, plusTage(t0, 2));
}

// ---------- Wann abgerufen wird (je Person, wie bisher): einmal am Tag zur Uhrzeit, zweimal (Uhrzeit und 5 h später), stündlich 7–19 Uhr, nur von Hand
export const RHYTHMEN = [{ wert: 'tag', titel: 'einmal am Tag' }, { wert: 'zweimal', titel: 'zweimal am Tag (5 Stunden später noch einmal)' },
  { wert: 'stuendlich', titel: 'stündlich (7–19 Uhr)' }, { wert: 'viertel', titel: 'alle 15 Minuten (Mailclient, 10.12.2026)' }, { wert: 'fuenf', titel: 'alle 5 Minuten' },
  // sofort (10.12.2026): Microsoft 365 meldet jede neue Mail (Push); andere Postfächer und als Rückfall werden alle 5 Minuten gelesen
  { wert: 'sofort', titel: 'sofort (Microsoft 365 meldet neue Mails, sonst alle 5 Minuten)' }, { wert: 'hand', titel: 'nur von Hand' }];
/** Der letzte planmäßige Abruf vor „jetzt“ (Ortszeit, „JJJJ-MM-TTThh:mm“) – oder '' (nur von Hand). */
export function letzterTermin(rhythmus: string, uhrzeit: string, jetzt: string): string {
  if (rhythmus === 'hand') return '';
  const [h, m] = /^([01]\d|2[0-3]):([0-5]\d)$/.test(uhrzeit) ? uhrzeit.split(':').map(Number) as [number, number] : [8, 0];
  const alle = (n: number): [number, number][] => Array.from({ length: (24 * 60) / n }, (_, i) => [Math.floor((i * n) / 60), (i * n) % 60]);
  const zeiten: [number, number][] = rhythmus === 'viertel' ? alle(15) : rhythmus === 'fuenf' || rhythmus === 'sofort' ? alle(5) : rhythmus === 'stuendlich' ? Array.from({ length: 13 }, (_, i) => [7 + i, 0]) : rhythmus === 'zweimal' ? [[h, m], [(h + 5) % 24, m]] : [[h, m]];
  const tage = [jetzt.slice(0, 10), plusTage(jetzt.slice(0, 10), -1)];
  const z = (n: number) => String(n).padStart(2, '0');
  return tage.flatMap((t) => zeiten.map(([hh, mm]) => `${t}T${z(hh)}:${z(mm)}`)).filter((x) => x <= jetzt.slice(0, 16)).sort().pop() ?? '';
}

/** Wie lange eine Mail in „Alles offen“ steht: so viele Tage ab Eingang, Samstag und Sonntag zählen nicht mit. */
export function sichtbarBis(eingang: string, tage: number): string {
  let d = eingang.slice(0, 10), n = Math.max(1, Math.min(14, tage || 1));
  while (n > 0) { d = plusTage(d, 1); const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w !== 0 && w !== 6) n--; }
  return d;
}

/** Betreff ohne „Re:“, „AW:“, „WG:“, „Fwd:“ … – zum Vergleich mit dem Betreff eines Vorgangs. */
export const betreffKern = (b: string): string => falt(b.replace(/^(\s*(re|aw|wg|fw|fwd|antw|antwort|wtr)\s*(\[\d+\])?\s*:\s*)+/i, '')).replace(/[^a-z0-9]+/g, ' ').trim();

export interface VorgangFuerMail { id: string; projekt: string; betreff: string; datum: string; erledigt: boolean; firmaMails: string[] }
/** Zu welchem Vorgang eine Mail vermutlich gehört (Entscheidung 06.12.2026: das Bauportal schlägt vor, der Mensch bestätigt) – im selben
 *  Projekt, höchstens ein Jahr zurück: gleicher Betreff (Antwort auf unser Schreiben) zählt am meisten, dazu die Firma als Absender und
 *  ob der Vorgang noch offen ist. Ohne passenden Betreff nur, wenn die Firma genau einen offenen Vorgang hat. */
export function vorgangVorschlag(m: { betreff: string; von: string; zeit: string; projekt: string | null }, V: VorgangFuerMail[]): { id: string; grund: string } | null {
  if (!m.projekt) return null;
  const tag = m.zeit.slice(0, 10), ab = datumPlus(tag, { tage: -365 }), kern = betreffKern(m.betreff), von = m.von.toLowerCase();
  const L = V.filter((v) => v.projekt === m.projekt && v.datum.slice(0, 10) <= tag && v.datum.slice(0, 10) >= ab);
  const vonFirma = (v: VorgangFuerMail) => !!von && v.firmaMails.some((x) => x.toLowerCase() === von);
  let best: { v: VorgangFuerMail; punkte: number; grund: string } | null = null;
  for (const v of L) {
    const vk = betreffKern(v.betreff), gleich = vk.length >= 6 && kern.includes(vk);
    const punkte = (gleich ? 3 : 0) + (vonFirma(v) ? 2 : 0) + (v.erledigt ? 0 : 1);
    if (!gleich) continue;
    if (!best || punkte > best.punkte || (punkte === best.punkte && v.datum > best.v.datum))
      best = { v, punkte, grund: vonFirma(v) ? 'gleicher Betreff, Absender ist die Firma' : 'gleicher Betreff' };
  }
  if (best) return { id: best.v.id, grund: best.grund };
  const offen = L.filter((v) => !v.erledigt && vonFirma(v));
  return offen.length === 1 ? { id: offen[0]!.id, grund: 'einziger offener Vorgang mit dieser Firma' } : null;
}
