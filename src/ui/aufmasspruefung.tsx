// Aufmaßprüfung je Rechnung (wie im bisherigen Bauportal, Rechnung aus module/ava/aufmass.ts): oben die Rechnungen des Auftrags in
// ihrer Reihenfolge, darunter der LV-Baum (Baustein in lvbearbeiten.tsx) mit Menge LV · EP Auftrag · „bis …“ (Stand der vorigen
// geprüften Rechnung) · lt. Firma · aufgemessen (Stand) · Zuwachs · ✓/✗/○ · GP. „aufgemessen“ und „Zuwachs“ sind direkt eintippbar,
// solange die Position höchstens eine Zeile in dieser Rechnung hat; mehr Zeilen (Datum, Ort, Rechenweg) rechts in der Karte.
// Prüfung abschließen hält das Aufmaß fest (die laufenden Zeilen bekommen die Rechnung) und trägt den geprüften Leistungsstand ein.
import { Datumsfeld } from './baukasten/datum';
import { datumAusText } from '../kern/datum';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, createEffect, createMemo, createSignal, onCleanup, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { beitrag, unterNull, geprueft as istGeprueft, ketteVon, mehrmenge, nachAufmass, pruefung, rechnungTitel, mitVorzeichen, rechnungKurz, vorige, zeileAus } from '../module/ava/aufmass';
import { abschliessen, aufmassVon, neueRechnung, setRechnungWahl, zuruecknehmbar, zuruecknehmen } from './rechnungpruefen';
import { gp, istZuschlag, lvMenge, zaehlt, zahl } from '../module/ava/rechnung';
import { gpMit } from './avadaten';
import { AufmassEinlesen } from './aufmasseinlesen';
import { lvVon } from './avakopf';
import type { Mitte } from './baukasten/anpassung';
import { LV_SPALTEN, LvBaum, lvBlaettern, lvSpalteLesen, setLvZeiger, zahlAus, zahlText, type BaumSpalte, type FussZeile } from './lvbearbeiten';
import { rechenweg } from '../kern/rechenweg';
import { geld as eur } from '../kern/werttext';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { nachtragAnlegen } from './avadaten';
import { darf, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { istText } from '../kern/lvarten';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { spaltenZiehbar } from './baukasten/spalten';
import { holenText, merkenText } from './unterbau/speicher';
import { RuhtHinweis, ruhenderAuftrag } from './vergabeaufheben';
import { avaLoeschenKnopf } from './avaloeschen';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { RaumWahl, raeumeVon, type Raum } from './raumwahl';
import { DokumentListe, dokumenteAblegen, setAblageZiel } from './dokumentablage';
import { AbzugsEditor } from './abzuege';
import { fokus } from './baukasten/fokus';
import { RechnungImDokument, dokumentDer } from './rechnungdokument';

const buero = () => sicht.buero?.[BUERO_ID]?.werte;

export function Aufmasspruefung(m: Mitte): JSX.Element {
  const lv = () => lvVon(m);
  const a = aufmassVon(() => lv()?.id);
  // Aufmaß nur zu einer Rechnung (Entscheidung 09.12.2026) – ohne Rechnung lässt sich nichts erfassen
  const schreiben = () => darf('aufmass', 'schreiben') && !!a.r() && !a.fest();
  const kum = () => !a.r() || ketteVon(a.r()!) !== null;
  const lvId = () => lv()!.id, projekt = () => lv()!.werte.projekt ?? null;
  /** Stand oder Zuwachs direkt in der Zelle: keine oder genau eine Zeile dieser Rechnung – sie wird angelegt bzw. ersetzt. */
  const direkt = (q: Zeile, eingabe: string): string | void => {
    if (!schreiben()) return !a.r() ? 'Aufmaß gibt es nur zu einer Rechnung – erst unter „Rechnungen“ eine anlegen.' : a.fest() ? 'Diese Rechnung ist geprüft – das Aufmaß steht fest.' : 'Keine Berechtigung.';
    const Z = a.eigene(q.id);
    if (Z.length > 1) return 'Diese Position hat mehrere Aufmaßzeilen – rechts in der Karte ändern.';
    const ohne = (a.stand().get(q.id) ?? 0) - (Z[0] ? beitrag(Z[0]) ?? 0 : 0);
    if (!eingabe.trim()) { if (Z[0]) ausfuehren({ objekt: 'aufmass', art: 'loeschen', objektId: Z[0].id }, 'Aufmaß entfernen'); return; }
    const neu = zeileAus(eingabe, ohne); if (!neu) return 'Den Rechenweg verstehe ich nicht – z. B. „300“ oder „4,5*5 + 2*16,25“ (Stand), „+ 10“ oder „− 10“ (Zuwachs).';
    const unter = unterNull(neu, ohne); if (unter) return unter;
    const werte = { rechenweg: neu.rechenweg, basis: neu.basis };
    if (Z[0]) ausfuehren({ objekt: 'aufmass', art: 'aendern', objektId: Z[0].id, werte }, 'Aufmaß');
    else ausfuehren({ objekt: 'aufmass', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), lv: lvId(), position: q.id, rechnung: a.r() && ketteVon(a.r()!) === null ? a.r()!.id : null, quelle: 'eigen', ...werte } }, 'Aufmaß');
  };
  const firmaVon = (q: Zeile) => { const f = a.firma().get(q.id)?.werte.menge; return f == null || f === '' ? null : zahl(f); };
  const weicht = (q: Zeile) => { const f = firmaVon(q); return f != null && Math.abs(f - (a.stand().get(q.id) ?? 0)) > 0.0005; };
  /** → wie bisher: die Menge der Firma als geprüften Stand. Eigene Rechenwege bleiben unangetastet – der Unterschied kommt als Zeile
   *  „lt. Firma“ dazu (gibt es sie schon, wird sie angepasst); ohne Aufmaß wird die Menge der Firma der Stand. */
  const vonFirma = (q: Zeile, ziel: number | null = firmaVon(q)): Vorlage | null => {
    const f = ziel; if (f == null || !schreiben()) return null;
    const Z = a.eigene(q.id), st = a.stand().get(q.id) ?? 0, rechnung = a.r() && ketteVon(a.r()!) === null ? a.r()!.id : null;
    if (!Z.length) { const neu = zeileAus(zahlText(f), st); return neu ? { objekt: 'aufmass', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), lv: lvId(), position: q.id, rechnung, ort: 'lt. Firma', quelle: 'firma', rechenweg: neu.rechenweg, basis: neu.basis } } : null; }
    const d = Math.round((f - st) * 10000) / 10000; if (!d) return null;
    // zurück auf „nichts“: die eine Zeile „lt. Firma“, die der Pfeil angelegt hat, geht wieder weg
    if (!f && Z.length === 1 && Z[0]!.werte.quelle === 'firma') return { objekt: 'aufmass', art: 'loeschen', objektId: Z[0]!.id };
    const alt = Z.find((z) => z.werte.quelle === 'firma' && z.werte.basis == null), plus = (x: number) => `${x > 0 ? '+' : '−'} ${zahlText(Math.abs(x))}`;
    if (alt) { const n = Math.round(((beitrag(alt) ?? 0) + d) * 10000) / 10000; return n ? { objekt: 'aufmass', art: 'aendern', objektId: alt.id, werte: { rechenweg: plus(n) } } : { objekt: 'aufmass', art: 'loeschen', objektId: alt.id }; }
    return { objekt: 'aufmass', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), lv: lvId(), position: q.id, rechnung, ort: 'lt. Firma', rechenweg: plus(d), quelle: 'firma' } };
  };
  // Hin und her (Wunsch 11.12.2026): nach → oder ← steht an derselben Stelle ↩ – ein Tipp nimmt genau diesen Schritt zurück (der Wert von
  // vorher), solange an der Position sonst nichts geändert wurde. Gemerkt je Position, bis die Ansicht verlassen wird.
  const [vorher, setVorher] = createSignal<Record<string, { seite: 'stand'; wert: number | null; nach: number }>>({});
  const merk = (q: Zeile, seite: 'stand', wert: number | null, nach: number) => setVorher({ ...vorher(), [q.id]: { seite, wert, nach } });
  const gemerkt = (q: Zeile, seite: 'stand') => { const v = vorher()[q.id]; const gleich = (x: number | null | undefined) => x != null && Math.abs(x - (v?.nach ?? NaN)) < 0.0005;
    return v && v.seite === seite && gleich(firmaVon(q)) && gleich(a.stand().get(q.id) ?? 0) ? v : undefined; };
  const vergiss = (q: Zeile) => { const { [q.id]: _weg, ...rest } = vorher(); setVorher(rest); };
  const standZurueck = (q: Zeile) => { const v = gemerkt(q, 'stand'); if (!v) return; const b = vonFirma(q, v.wert ?? 0); vergiss(q); if (b) ausfuehren(b, 'Geprüfte Menge wie vorher'); };
  const vorTitel = () => { const v = vorige(a.rechnungen(), a.r()); return v ? `bis ${rechnungKurz(v, a.rechnungen())}` : 'bisher'; };
  const geprueft = (y: Zeile) => a.stand().get(y.id) ?? 0;
  const spalten = (): BaumSpalte[] => [
    { ...LV_SPALTEN.find((s) => s.id === 'menge')!, titel: 'Auftragsmenge', setzen: undefined }, { ...LV_SPALTEN.find((s) => s.id === 'einheit')!, setzen: undefined },
    { id: 'ep', titel: 'EP Auftrag', aus: true, breite: 80, rechts: true, wert: (q) => { const e = a.ep(q); return e == null ? '' : eur(e); } },
    ...(kum() ? [{ id: 'vor', titel: vorTitel(), breite: 84, rechts: true, hilfe: 'Stand der vorigen geprüften Rechnung', wert: (q: Zeile) => zahlText(a.vor().get(q.id) || null) }] : []),
    { id: 'firma', titel: 'lt. Firma', breite: 78, rechts: true, hilfe: 'Menge (Stand) laut Rechnung der Firma – mit „+“ davor ein Zuwachs dieser Rechnung',
      klasse: (q) => { const f = a.firma().get(q.id)?.werte.menge; if (f == null || f === '') return undefined; return pruefung(zahl(f), a.stand().get(q.id)) === 'stimmt' ? 'gut' : 'warn'; },
      wert: (q) => zahlText(a.firma().get(q.id)?.werte.menge),
      knopf: (q) => (weicht(q) && schreiben() ? { text: '→', titel: `Menge der Firma übernehmen (${zahlText(firmaVon(q))} → geprüft)`, tun: () => { if (!hatEigene(q)) merk(q, 'stand', a.stand().get(q.id) ?? 0, firmaVon(q)!); uebernehmen([q]); } }
        : gemerkt(q, 'stand') && schreiben() ? { text: '↩', titel: `Zurück: geprüft wieder ${zahlText(gemerkt(q, 'stand')!.wert ?? 0) || '0'}`, tun: () => standZurueck(q) } : undefined),
      ...(a.r() && darf('rechnungsmenge', 'schreiben') && !a.fest() ? { setzen: (q: Zeile, t: string) => {
        // „+ 30“ / „− 30“ (16.12.2026): Zuwachs dieser Rechnung – der Stand laut Firma ist dann der vorige Stand plus der Zuwachs
        const zw = /^\s*([+−-])\s*(.+)$/.exec(t), r = zw ? rechenweg(zw[2]!) : null;
        if (zw && r?.summe == null) return 'Den Zuwachs verstehe ich nicht – z. B. „+ 30“ oder „+ 4,5*5“.';
        const n = zw ? Math.round(((kum() ? a.vor().get(q.id) ?? 0 : firmaVon(q) ?? 0) + (zw[1] === '+' ? 1 : -1) * r!.summe!) * 10000) / 10000 : zahlAus(t);
        if (typeof n === 'string') return n; const alt = a.firma().get(q.id);
        if (alt) ausfuehren(n == null ? { objekt: 'rechnungsmenge', art: 'loeschen', objektId: alt.id } : { objekt: 'rechnungsmenge', art: 'aendern', objektId: alt.id, werte: { menge: n } }, 'Menge laut Firma');
        else if (n != null) ausfuehren({ objekt: 'rechnungsmenge', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), rechnung: a.r()!.id, position: q.id, menge: n } }, 'Menge laut Firma');
      } } : {}) },
    { id: 'stand', titel: a.r() ? `${rechnungKurz(a.r()!, a.rechnungen())} (Stand)` : kum() ? 'aufgemessen' : 'Aufmaß', breite: 92, rechts: true, hilfe: 'Stand bis einschließlich dieser Rechnung – eintippen: Rechenweg (z. B. 4,5*5 + 2*16,25), mit „+“ davor ein Zuwachs',
      wert: (q) => { const s = a.stand().get(q.id); const pct = zahl(q.werte.menge) ? Math.round((s ?? 0) / zahl(q.werte.menge) * 100) : null; return s == null ? '' : `${zahlText(s)}${pct != null && pct > 100 ? ` (${pct} %)` : ''}`; },
      klasse: (q) => { const m = mehrmenge(a.stand().get(q.id) ?? 0, zahl(q.werte.menge), buero()); return m ? `ueber-${m}` : undefined; },
      roh: (q) => zahlText(a.stand().get(q.id)), setzen: direkt, rechenweg: true },
    // Rechenweg (09.12.2026, eine Regel wie in der Karte): zeigt immer den Zuwachs dieser Rechnung mit Vorzeichen – die Summe ihrer Zeilen;
    // getippt mit „+“/„−“ ein Zuwachs, ohne Vorzeichen ein Stand (300 bei bisher 244,3 → +55,7)
    ...(kum() ? [{ id: 'zuwachs', titel: 'Rechenweg', breite: 120, rechts: true, hilfe: 'Zuwachs in dieser Rechnung – „+ 10“ oder „− 10“ ändert den Stand um 10, eine Zahl ohne Vorzeichen ist der Stand',
      // 16.12.2026: die Rechnung selbst zeigen (z. B. „4,5*5 + 2*16,25 → +55,25“), nicht nur das Ergebnis
      wert: (q: Zeile) => { const d = (a.stand().get(q.id) ?? 0) - (a.vor().get(q.id) ?? 0), erg = Math.abs(d) < 1e-9 ? '' : `${d > 0 ? '+' : ''}${zahlText(d)}`;
        const wege = a.eigene(q.id).map((z) => String(z.werte.rechenweg ?? '').trim()).filter(Boolean);
        const nurZahl = wege.length === 1 && /^[+−-]?\s*[\d.,]+$/.test(wege[0]!);
        return !wege.length || nurZahl ? erg : `${wege.join(' ; ')} → ${erg || '0'}`; },
      roh: (q: Zeile) => { const Z = a.eigene(q.id); return Z.length === 1 && mitVorzeichen(String(Z[0]!.werte.rechenweg ?? '')) ? String(Z[0]!.werte.rechenweg) : '+ '; }, setzen: direkt, rechenweg: true }] : []),
    // anerkannter Anteil (Wunsch 09.12.2026, wie rechts in der Karte): leer = 100 %; eintippbar, solange die Position eine Zeile in dieser Rechnung hat
    { id: 'anteil', titel: 'anerk. %', aus: true, breite: 64, rechts: true, hilfe: 'Anerkannter Anteil in Prozent (z. B. 70 für die Grobinstallation) – leer = 100 %',
      wert: (q) => { const A = [...new Set(a.eigene(q.id).map((z) => (z.werte.anteil == null || z.werte.anteil === '' ? '' : String(z.werte.anteil).replace('.', ','))))]; return A.length > 1 ? 'mehrere' : A[0] ? `${A[0]} %` : ''; },
      roh: (q) => { const Z = a.eigene(q.id); return Z.length === 1 && Z[0]!.werte.anteil != null ? String(Z[0]!.werte.anteil).replace('.', ',') : ''; },
      setzen: (q, t) => {
        if (!schreiben()) return a.fest() ? 'Diese Rechnung ist geprüft – das Aufmaß steht fest.' : 'Keine Berechtigung.';
        const Z = a.eigene(q.id); if (Z.length !== 1) return Z.length ? 'Diese Position hat mehrere Aufmaßzeilen – den Anteil rechts in der Karte je Zeile ändern.' : 'Erst eine Menge aufmessen, dann den Anteil.';
        const x = t.trim().replace('%', '').trim(), v = x ? Number(x.replace(',', '.')) : null;
        if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) return 'Der anerkannte Anteil ist eine Zahl von 0 bis 100.';
        ausfuehren({ objekt: 'aufmass', art: 'aendern', objektId: Z[0]!.id, werte: { anteil: v == null || v === 100 ? null : v } }, 'Anerkannter Anteil');
      } },
    // Abgleich mit der Firma – ab Werk aus wie bisher (dort nur im Dokument der Firma), sinnvoll zusammen mit „lt. Firma“
    { id: 'pruef', titel: 'Abgleich Firma', aus: true, breite: 60, hilfe: '✓ stimmt mit der Menge laut Firma · ✗ weicht ab · ○ noch nichts aufgemessen', wert: (q) => {
      const f = a.firma().get(q.id)?.werte.menge; if ((f == null || f === '') && a.stand().get(q.id) == null) return '';
      return { stimmt: '✓', abweichend: '✗', offen: '○' }[pruefung(f == null || f === '' ? null : zahl(f), a.stand().get(q.id))]; },
      klasse: (q) => { const f = a.firma().get(q.id)?.werte.menge; const p = pruefung(f == null || f === '' ? null : zahl(f), a.stand().get(q.id)); return `am-${p}`; } },
    { id: 'gp_gepr', titel: 'GP geprüft', breite: 96, rechts: true, wert: (q) => { const s = a.stand().get(q.id), e = a.ep(q); return (s == null && !istZuschlag(q.werte.art)) || e == null || !zaehlt(q) ? '' : eur(gpMit(q, geprueft, a.ep)); },
      summe: (pos) => pos.filter(zaehlt).reduce((x, q) => x + gpMit(q, geprueft, a.ep), 0) },
    // wie bisher in der Spaltenwahl einschaltbar: GP Auftrag, EP/GP Schätzung, Mehr-/Mindermenge, %, Prognose, KG, Art
    { id: 'gp_auftrag', titel: 'GP Auftrag', aus: true, breite: 96, rechts: true, wert: (q) => (a.ep(q) == null || !zaehlt(q) ? '' : eur(gpMit(q, lvMenge, a.ep))),
      summe: (pos) => pos.filter(zaehlt).reduce((x, q) => x + gpMit(q, lvMenge, a.ep), 0) },
    { id: 'ep_schaetz', titel: 'EP Schätzung', aus: true, breite: 90, rechts: true, wert: (q) => (q.werte.ep == null || q.werte.ep === '' ? '' : eur(zahl(q.werte.ep))) },
    { id: 'gp_schaetz', titel: 'GP Schätzung', aus: true, breite: 96, rechts: true, wert: (q) => (q.werte.ep == null || q.werte.ep === '' || !zaehlt(q) ? '' : eur(gpMit(q))),
      summe: (pos) => pos.filter(zaehlt).reduce((x, q) => x + gpMit(q), 0) },
    { id: 'mehr', titel: 'Mehr/Minder', aus: true, breite: 86, rechts: true, hilfe: 'aufgemessen minus LV-Menge', klasse: (q) => (geprueft(q) - zahl(q.werte.menge) > 1e-9 ? 'warn' : undefined),
      wert: (q) => { if (istZuschlag(q.werte.art) || a.stand().get(q.id) == null) return ''; const d = geprueft(q) - zahl(q.werte.menge); return Math.abs(d) < 1e-9 ? '0' : `${d > 0 ? '+' : ''}${zahlText(d)}`; } },
    { id: 'prozent', titel: '%', aus: true, breite: 54, rechts: true, hilfe: 'aufgemessen in % der LV-Menge',
      wert: (q) => (istZuschlag(q.werte.art) || !zahl(q.werte.menge) || a.stand().get(q.id) == null ? '' : `${Math.round(geprueft(q) / zahl(q.werte.menge) * 100)} %`) },
    { id: 'prognose', titel: 'Prognose', aus: true, breite: 96, rechts: true, hilfe: 'größere von LV-Menge und Aufmaß × EP Auftrag',
      wert: (q) => (a.ep(q) == null || !zaehlt(q) ? '' : eur(gpMit(q, (y) => Math.max(zahl(y.werte.menge), geprueft(y)), a.ep))),
      summe: (pos) => pos.filter(zaehlt).reduce((x, q) => x + gpMit(q, (y) => Math.max(zahl(y.werte.menge), geprueft(y)), a.ep), 0) },
    lvSpalteLesen('kg', true), lvSpalteLesen('art', true),
  ];
  const laut = (y: Zeile) => { const f = a.firma().get(y.id)?.werte.menge; return f == null || f === '' ? 0 : zahl(f); };
  const summeFirma = (pos: Zeile[]) => pos.filter(zaehlt).reduce((x, q) => x + gpMit(q, laut, a.ep), 0);
  const fuss = (): FussZeile[] => [
    { titel: 'Leistungsstand netto geprüft', wert: (s, pos) => (s.id === 'gp_gepr' ? eur(s.summe!(pos) ?? 0) : '') },
    { titel: 'Leistungsstand netto laut Firma (Menge Firma × EP Auftrag)', wert: (s, pos) => (s.id === 'gp_gepr' ? eur(summeFirma(pos)) : '') },
  ];
  // ---------- Befehle ----------
  // alle gezeigten Positionen auf einmal (ein Rückgängig): → Mengen der Firma als geprüft (16.12.2026: ← geprüfte zur Firma entfällt, einzeln und gesamt)
  const allePos = () => lebende('lv_position').filter((q) => q.werte.lv === lvId() && !istText(q.werte.art) && (!mitAufmass() || mitAufmass()!(q)));
  const nachRechts = () => allePos().filter(weicht);
  /** Entscheidung 10.12.2026 (3A, Rückfrage 3B): die Menge der Firma gilt, wo das Büro selbst noch nichts aufgemessen hat; eigene Mengen
   *  überschreibt sie erst nach Rückfrage – „Nein“ vorgewählt. Ein Schritt, ein Rückgängig. */
  const hatEigene = (q: Zeile) => a.eigene(q.id).some((z) => z.werte.quelle !== 'firma');
  const [ueberschreiben, setUeberschreiben] = createSignal<{ ohne: Zeile[]; mit: Zeile[] } | null>(null);
  const ausFirma = (pos: Zeile[]) => {
    const b = pos.map((q) => vonFirma(q)).filter((v): v is Vorlage => !!v);
    if (!b.length) return;
    ausfuehrenMehrere(b, b.length === 1 ? 'Menge der Firma übernommen' : 'Mengen der Firma übernommen');
    if (b.length > 1) hinweis(`${b.length} Positionen: Menge der Firma als geprüft übernommen – rückgängig mit Strg+Z.`);
  };
  const uebernehmen = (pos: Zeile[]) => {
    const mit = pos.filter(hatEigene), ohne = pos.filter((q) => !hatEigene(q));
    if (mit.length) setUeberschreiben({ ohne, mit }); else ausFirma(ohne);
  };
  const knoepfe = () => [
    ...(a.r() && darf('rechnung', 'schreiben') ? [a.fest() ? { titel: 'Prüfung zurücknehmen', zeichen: 'zurueck', gruppe: 'Prüfen', gesperrt: !zuruecknehmbar(a.r()!), tun: () => zuruecknehmen(a.r()!) }
      : { titel: 'Prüfung abschließen', zeichen: 'haken', gruppe: 'Prüfen', tun: () => abschliessen(a.r()!) }] : []),
    ...(a.r() && schreiben() ? [{ titel: `→ alle Mengen der Firma (${nachRechts().length})`, zeichen: 'datei_runter', gruppe: 'Übernehmen', gesperrt: !nachRechts().length, tun: () => uebernehmen(nachRechts()) }] : []),
    // die letzte Rechnung löschen (16.12.2026, wie unter „Rechnungen“) – nicht geprüft bzw. nach „Prüfung zurücknehmen“
    ...avaLoeschenKnopf(() => (a.r() ? { objekt: 'rechnung', id: a.r()!.id } : null), lv),
    // wie bisher: nur die Positionen mit Aufmaß in der gewählten Rechnung zeigen
    ...(a.r() && nachAufmass(a.r()!) ? [{ titel: 'Alle Positionen', zeichen: 'liste', gruppe: 'Zeigen', an: !nurRechnung(), tun: () => setNurRechnung(false) },
      { titel: `nur in ${rechnungKurz(a.r()!, a.rechnungen())}`, zeichen: 'aufmass', gruppe: 'Zeigen', an: nurRechnung(), tun: () => setNurRechnung(true) }] : []),
  ];
  const [nurRechnung, setNurRechnung] = createSignal(false);
  const verwaist = () => (lv() ? lebendeMit('aufmass', 'lv', lvId()) : []);
  const mitAufmass = () => { const r = a.r(); if (!nurRechnung() || !r) return null;
    const ids = new Set(lebende('aufmass').filter((z) => z.werte.lv === lvId() && (z.werte.rechnung === r.id || (!z.werte.rechnung && !istGeprueft(r)))).map((z) => String(z.werte.position)));
    return (q: Zeile) => ids.has(q.id); };
  // Neu (wie bisher in der Leiste): Rechnung, und Leistungen außerhalb des LV gleich als Nachtrag – das Aufmaß dann darunter
  const neuKnoepfe = () => (lv() && a.auftrag() && darf('rechnung', 'schreiben') ? [
    { titel: 'Rechnung', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: (e: MouseEvent) => neueRechnung(e, lv()!, setRechnungWahl) },
    ...(darf('nachtrag', 'schreiben') ? [{ titel: 'Position (Nachtrag)', zeichen: 'nachtrag', gruppe: 'Neu', tun: () => { const n = nachtragAnlegen(lv()!, 'Nachtrag', [{ kurztext: 'Neue Nachtragsposition', einheit: 'Stk', menge: null, ep: null }]);
      setLvZeiger(n.position!); hinweis(`Nachtrag ${n.nr} mit einer Position angelegt – Bezeichnung und EP unter „Aufträge“, das Aufmaß hier rechts.`); } },
      { titel: 'Gliederungspunkt (Nachtrag)', zeichen: 'gruppe_neu', gruppe: 'Neu', tun: () => { const n = nachtragAnlegen(lv()!, 'Neuer Nachtrag'); setLvZeiger(n.titel); hinweis(`Nachtrag ${n.nr} angelegt – Positionen darunter unter „Aufträge“.`); } }] : [])] : []);
  const positionen = () => lebendeMit('lv_position', 'lv', lv()?.id);
  return (<>
    <LvBaum m={m} spalten={spalten} speicher={`bp_spalten_aufmass_${kum() ? 'k' : 'e'}`} ansicht="aufmass" mitNachtraegen doppelklick={(q) => { setErfassen(q.id); m.detailsZeigen?.(); }} ohneHinweise knoepfe={() => [...neuKnoepfe(), ...knoepfe()]} nur={mitAufmass} fuss={fuss()}
      oben={() => (<>
        <RechnungsLeiste rechnungen={a.rechnungen()} gewaehlt={a.r()} onWahl={setRechnungWahl} leer="Noch keine Rechnung – Aufmaß gibt es nur zu einer Rechnung; unter „Rechnungen“ eine anlegen.">
          <Show when={a.r() && lv()}><span class="am-einlesen"><AufmassEinlesen lv={lv()!} rechnung={a.r()!} positionen={positionen()} mengen={a.firma()} /></span></Show>
        </RechnungsLeiste>
        {/* Aufmaß ohne jede Rechnung (16.12.2026: blieb nach dem Löschen der Rechnung stehen) – zählt nirgends, lässt sich hier entfernen */}
        <Show when={!a.rechnungen().length && verwaist().length && darf('aufmass', 'loeschen')}><div class="hinweis-kasten lvt-hinweis-oben reihe">
          <span>{verwaist().length} {verwaist().length === 1 ? 'Aufmaßzeile gehört' : 'Aufmaßzeilen gehören'} zu keiner Rechnung mehr (die Rechnung wurde gelöscht).</span>
          <button type="button" class="knopf klein" onClick={() => { ausfuehrenMehrere(verwaist().map((z) => ({ objekt: 'aufmass', art: 'loeschen' as const, objektId: z.id })), 'Aufmaß ohne Rechnung entfernen');
            hinweis('Aufmaß ohne Rechnung im Papierkorb.', { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); }}>Entfernen</button></div></Show>
        <Show when={a.fest()}><p class="hinweis-kasten lvt-hinweis-oben">🔒 {String(a.r()!.werte.nummer ?? 'Diese Rechnung')} ist geprüft – das Aufmaß steht fest. Ändern erst nach „Prüfung zurücknehmen“ (nur bei der letzten).</p></Show>
        <Show when={a.r() && !nachAufmass(a.r()!)}><p class="hinweis-kasten lvt-hinweis-oben">{rechnungTitel(a.r()!, a.rechnungen())} wird ohne Aufmaß geprüft ({a.r()!.werte.art === 'stundenlohn' ? 'Stundenzettel' : 'Betrag oder Positionen von Hand'}) – unter „Rechnungen“.</p></Show>
        <RuhtHinweis lv={lv()} />
        <Show when={!a.auftrag() && !ruhenderAuftrag(lv())}><p class="hinweis-kasten lvt-hinweis-oben">Dieses LV ist noch nicht vergeben – ohne Auftrag gibt es keine EP für den Leistungsstand.</p></Show>
      </>)} />
    <Show when={ueberschreiben()}>{(u) => {
      const zu = (auch: boolean) => { const { ohne, mit } = u(); setUeberschreiben(null); ausFirma(auch ? [...ohne, ...mit] : ohne); };
      const n = u().mit.length, eine = n === 1;
      return <Dialog titel="Eigene Mengen überschreiben?" breite={560} onAbbrechen={() => setUeberschreiben(null)} knoepfe={<>
        <button type="button" class="knopf klein" onClick={() => setUeberschreiben(null)}>Abbrechen</button>
        <span class="knopf-paar"><button type="button" class="knopf klein" onClick={() => zu(true)}>Ja, überschreiben</button>
          <button type="button" class="knopf klein haupt" ref={fokus} onClick={() => zu(false)}>Nein, eigene behalten</button></span></>}>
        <p>{eine ? `Bei ${String(u().mit[0]!.werte.oz ?? 'der Position')} hast du schon selbst aufgemessen.` : `Bei ${n} Positionen hast du schon selbst aufgemessen.`} Soll die Menge der Firma {eine ? 'sie' : 'diese'} überschreiben?
          {u().ohne.length ? ` Die ${u().ohne.length === 1 ? 'Position' : `${u().ohne.length} Positionen`} ohne eigenes Aufmaß ${u().ohne.length === 1 ? 'bekommt' : 'bekommen'} die Menge der Firma in jedem Fall.` : ''}</p>
      </Dialog>; }}</Show>
  </>
  );
}

/** Leiste der Rechnungen eines Auftrags (Aufmaßprüfung und Rechnungen). */
export function RechnungsLeiste(p: { rechnungen: Zeile[]; gewaehlt: Zeile | null; onWahl: (id: string) => void; leer: string; children?: JSX.Element }): JSX.Element {
  return (
    <div class="am-leiste" role="tablist" aria-label="Rechnungen">
      <For each={p.rechnungen} fallback={<span class="still-text">{p.leer}</span>}>{(r) => (
        <button type="button" role="tab" class="am-rechnung" classList={{ an: p.gewaehlt?.id === r.id, fest: istGeprueft(r), einzeln: r.werte.art === 'stundenlohn' }} aria-selected={p.gewaehlt?.id === r.id} onClick={() => p.onWahl(r.id)}>
          <b>{rechnungTitel(r, p.rechnungen)}</b><small>{r.werte.nummer ? `Nr. ${String(r.werte.nummer)} · ` : ''}{istGeprueft(r) ? '🔒 geprüft' : 'offen'}</small></button>)}</For>
      {p.children}
    </div>
  );
}

/** Rechts in der Aufmaßprüfung: die Rechenzeilen der markierten Position – Datum, Ort, Rechenweg – mit Stand und Anteil an der LV-Menge. */
/** Doppelklick auf eine Position (wie bisher „Aufmaß erfassen“): rechts die Karte, der Cursor steht in der neuen Aufmaßzeile.
 *  Die rechte Seite baut die Karte beim Aufklappen neu – den Cursor nimmt die Karte, die dann im Bild ist. */
const [erfassen, setErfassen] = createSignal<string | null>(null);
export function AufmassKarte(p: { position: Zeile; heftzwecke: JSX.Element }): JSX.Element {
  const a = aufmassVon(() => String(p.position.werte.lv));
  const q = () => p.position;
  // in der Reihenfolge der Eingabe – so rechnen auch Stand und Zuwachs (das Datum ist nicht mehr vorbelegt und ordnet nicht mehr, 09.12.2026)
  // nur die Zeilen dieser Rechnung (09.12.2026) – mehrere Zeilen (Abschnitte, Tage bei Stundenlohn) sind zusammen ihr Zuwachs
  const alle = createMemo(() => a.eigene(q().id));
  // Aufmaß nur zu einer Rechnung (Entscheidung 09.12.2026) – ohne Rechnung lässt sich nichts erfassen
  const schreiben = () => darf('aufmass', 'schreiben') && !!a.r() && !a.fest();
  const stand = () => a.stand().get(q().id) ?? 0, menge = () => zahl(q().werte.menge), pct = () => (menge() ? Math.round(stand() / menge() * 100) : null);
  const mehr = () => mehrmenge(stand(), menge(), buero());
  const R = (id: unknown) => a.rechnungen().find((r) => r.id === id);
  const aendern = (z: Zeile, werte: Record<string, unknown>, titel: string) => ausfuehren({ objekt: 'aufmass', art: 'aendern', objektId: z.id, werte: werte as never }, titel);
  // Anerkannter Anteil: leer oder 100 = ganz; sonst 0–100. Die Zeile zählt mit Menge × Anteil, der Stand davor (basis) bleibt.
  const anteilAls = (z: Zeile) => (z.werte.anteil == null ? '' : String(z.werte.anteil).replace('.', ','));
  const anteilAendern = (z: Zeile, feld: HTMLInputElement) => {
    const t = feld.value.trim(), v = t ? Number(t.replace('%', '').replace(',', '.')) : null;
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) { hinweis('Der anerkannte Anteil ist eine Zahl von 0 bis 100.', { art: 'fehler' }); feld.value = anteilAls(z); return; }
    aendern(z, { anteil: v == null || v === 100 ? null : v }, 'Anerkannter Anteil');
  };
  const rechenwegAendern = (z: Zeile, t: string) => {
    const ohne = stand() - (beitrag(z) ?? 0), neu = zeileAus(t, ohne);
    if (!neu) { hinweis('Den Rechenweg verstehe ich nicht – z. B. „300“ oder „4,5*5 + 2*16,25“ (Stand), „+ 10“ oder „− 10“ (Zuwachs).', { art: 'fehler' }); return; }
    { const unter = unterNull(neu, ohne); if (unter) { hinweis(unter, { art: 'fehler' }); return; } }
    aendern(z, { rechenweg: neu.rechenweg, basis: neu.basis }, 'Rechenweg');
  };
  // wie bisher: vorige/nächste Position (auch Alt+↑/↓) und der Stand – was davor war, was diese Rechnung hat, was dazukommt
  const bl = () => lvBlaettern();   // Baustein des LV-Baums: in der Reihenfolge, die der Baum gerade zeigt
  const schritt = (d: -1 | 1) => bl()?.onSchritt(d);
  const taste = (e: KeyboardEvent) => { if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; e.preventDefault(); schritt(e.key === 'ArrowUp' ? -1 : 1); };
  document.addEventListener('keydown', taste); onCleanup(() => document.removeEventListener('keydown', taste));
  const kum = () => !a.r() || ketteVon(a.r()!) !== null;
  const kurz = (r: Zeile) => rechnungKurz(r, a.rechnungen());
  const vor = () => a.vor().get(q().id) ?? 0;
  const eh = () => String(q().werte.einheit ?? '');
  const [neu, setNeu] = createSignal('');
  const [neuNr, setNeuNr] = createSignal(''), [neuOrt, setNeuOrt] = createSignal('');
  const [raumbuch, setRaumbuch] = createSignal(false);
  // wie bisher: die neue Zeile steht in der Tabelle – Nr. / Text ab Werk die laufende Nummer, „ergibt“ und Balken zeigen schon beim Tippen, was kommt
  const lfd = () => String(alle().length + 1);
  const vorschau = createMemo(() => (neu().trim() ? zeileAus(neu(), stand()) : null));
  const dazu = (): boolean => {
    const t = neu().trim(); if (!t) return false;
    const z = zeileAus(t, stand()); if (!z) { hinweis('Den Rechenweg verstehe ich nicht.', { art: 'fehler' }); return false; }
    { const unter = unterNull(z, stand()); if (unter) { hinweis(unter, { art: 'fehler' }); return false; } }
    ausfuehren({ objekt: 'aufmass', art: 'anlegen', objektId: neueKennung(), werte: { projekt: q().werte.projekt ?? null, lv: q().werte.lv ?? null, position: q().id, rechnung: a.r() && ketteVon(a.r()!) === null ? a.r()!.id : null, quelle: 'eigen', rechenweg: z.rechenweg, basis: z.basis,
      datum: (neuNr().trim() && (datumAusText(neuNr().trim()) ?? neuNr().trim())) || lfd(), ort: neuOrt().trim() } }, 'Aufmaßzeile');
    setNeu(''); setNeuNr(''); setNeuOrt('');
    return true;
  };
  // Enter speichert und geht zur nächsten Position (Cursor wieder in der neuen Zeile), Umschalt+Enter: weitere Zeile dieser Position
  const neuTaste = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return; e.preventDefault();
    if (!dazu() || e.shiftKey) return;
    const b = bl(); if (b && b.nr < b.anzahl) { schritt(1); setErfassen('naechste'); }
  };
  const [regelZu, setRegelZu] = createSignal(holenText('bp.aufmass.regelzu', '') === '1');
  const balken = (x: number) => (menge() > 0 ? Math.max(0, Math.min(100, x / menge() * 100)) : 0);
  // wie bisher rechts die Reiter Aufmaß, Dokument (die Rechnung der Firma – beim Aufmessen daneben prüfen und Zahlen in den Rechenweg
  // übernehmen, 20.12.2026: vorher verschwand sie, sobald eine Position gewählt war) und die Abzüge des Auftrags (dieselbe Vorgabe wie an der Rechnung)
  const auftrag = () => { const l = sicht.lv?.[String(q().werte.lv)]; return l && !l.geloescht ? l : undefined; };
  const dok = () => (a.r() && dokumentDer(a.r()!) ? a.r()! : null);
  const reiterListe = createMemo(() => [{ titel: 'Aufmaß', inhalt: () => inhalt() }, ...(dok() ? [{ titel: 'Dokument', inhalt: () => <RechnungImDokument r={dok()!} /> }] : []),
    ...(auftrag() ? [{ titel: 'Abzüge', inhalt: () => <AbzugsEditor lv={auftrag()!} /> }] : [])]);
  // gemerkt, welcher Reiter gewählt ist – ab Werk das Dokument, wenn die Rechnung der Firma da ist
  const [reiterName, setReiterName] = createSignal(holenText('bp.aufmass.reiter', ''));
  const reiterWahl = () => { const L = reiterListe(), i = L.findIndex((x) => x.titel === (reiterName() || (dok() ? 'Dokument' : 'Aufmaß'))); return i < 0 ? 0 : i; };
  const setReiterWahl = (i: number) => { const t = reiterListe()[i]?.titel ?? 'Aufmaß'; setReiterName(t); merkenText('bp.aufmass.reiter', t); };
  const inhalt = () => <>
      {/* welche Position: die Karte rechts hat mit Reitern keinen Kopf (12.12.2026) – OZ und Kurztext stehen deshalb hier oben */}
      <Show when={auftrag() && p.heftzwecke}><p class="am-position"><b>{String(q().werte.oz ?? '')}</b> {String(q().werte.kurztext ?? '')}</p></Show>
      <Show when={bl()}>{(b) => <div class="am-nav"><button type="button" class="knopf klein" disabled={b().nr <= 1} title="vorige Position (Alt+↑)" onClick={() => schritt(-1)}>◀ vorige</button>
        <span class="still-text">{b().nr} von {b().anzahl}</span>
        <button type="button" class="knopf klein haupt" disabled={b().nr >= b().anzahl} title="nächste Position (Alt+↓)" onClick={() => schritt(1)}>nächste ▶</button></div>}</Show>
      <p class="still-text">LV-Menge {zahlText(menge())} {String(q().werte.einheit ?? '')} · aufgemessen <b>{zahlText(stand())} {String(q().werte.einheit ?? '')}</b>{pct() != null ? ` (${pct()} %)` : ''}
        {a.ep(q()) != null ? ` · ${eur(gp(stand(), a.ep(q())))} € zum EP ${eur(a.ep(q())!)}` : ''}</p>
      <Show when={mehr()}><div class="am-balken" classList={{ rot: mehr() === 'rot' }} title={mehr() === 'rot' ? 'deutlich mehr als im LV: neuer Preis kann verlangt werden (VOB/B § 2 Abs. 3)' : 'mehr als im LV'}><i style={{ width: `${Math.min(100, pct()! - 100) }%` }} /></div></Show>
      <Show when={!q().werte.nachtrag && stand() > menge() && menge() > 0 && darf('nachtrag', 'schreiben') && sicht.lv?.[String(q().werte.lv)]}>
        <p class="still-text klein-text">Mehrmenge {zahlText(stand() - menge())} {String(q().werte.einheit ?? '')} über der LV-Menge.{' '}
          <button type="button" class="knopf klein" onClick={() => { const n = nachtragAnlegen(sicht.lv![String(q().werte.lv)]!, `Mehrmenge ${String(q().werte.oz ?? '')} ${String(q().werte.kurztext ?? '')}`.trim(), [{
            kurztext: String(q().werte.kurztext ?? ''), langtext: q().werte.langtext ?? null, einheit: q().werte.einheit ?? null, menge: Math.round((stand() - menge()) * 1000) / 1000, ep: a.ep(q()), kostengruppe: q().werte.kostengruppe ?? null }]);
            hinweis(`Nachtrag ${n.nr} für die Mehrmenge angelegt (Stand „angemeldet“) – unter „Aufträge“ weiter bearbeiten.`); }}>Nachtrag für die Mehrmenge</button></p>
      </Show>
      <Show when={kum()} fallback={<div class="am-std"><div class="an"><span>in {a.r() ? kurz(a.r()!) : 'dieser Rechnung'}</span><b>{zahlText(a.eigene(q().id).reduce((x, z) => x + (beitrag(z) ?? 0), 0))} {eh()}</b></div><div><span>Abschlagsstand</span><b class="still-text">unberührt</b></div></div>}>
        <div class="am-std"><div><span>{a.r() && vorige(a.rechnungen(), a.r()) ? 'bis zur vorigen' : 'bisher'}</span><b>{zahlText(vor()) || '0'} {eh()}</b></div>
          <div class="an"><span>{a.r() ? `${kurz(a.r()!)} (Stand)` : 'Stand'}</span><b>{zahlText(stand()) || '0'} {eh()}</b></div>
          <div><span>Zuwachs</span><b>{stand() - vor() > 0 ? '+' : ''}{zahlText(stand() - vor()) || '0'} {eh()}</b></div></div>
      </Show>
      <Show when={schreiben()}>
        {/* wie bisher: die Regel in vier Kästen, aufklappbar (zugeklappt bleibt sie zu) */}
        <details class="am-regel" open={!regelZu()} onToggle={(e) => { const zu = !e.currentTarget.open; setRegelZu(zu); merkenText('bp.aufmass.regelzu', zu ? '1' : ''); }}>
          <summary>So reagiert der Rechenweg</summary>
          <div class="am-rk4">
            <div><b>Stand tippen</b><code>4,5 * 5 + 2 * 16,25</code><span>→ Stand <b>55</b>, der Zuwachs rechnet sich</span></div>
            <div><b>Zuwachs tippen</b><code>+ 2 * 2,5</code><span>→ Zuwachs <b>+5</b>, der Stand wächst mit</span></div>
            <div><b>Direkt in die Spalte</b><code>Stand: 52 · Zuwachs: 5</code><span>→ der Rechenweg zeigt die Zahl (mit „+“, wenn als Zuwachs)</span></div>
            <div><b>Kleiner als bisher</b><code>− 3,49</code><span>→ Zuwachs <b>−3,49</b>; ein Stand unter 0 geht nicht</span></div>
          </div>
        </details>
        <div class="am-jetzt">jetzt <b>{zahlText(stand()) || '0'} {eh()}</b>
          <Show when={vorschau()} fallback={<> – neuen Stand oder „+ Zuwachs“ unten eintippen</>}>{(v) => <> → <b>{zahlText(stand() + v().beitrag) || '0'} {eh()}</b> ({v().beitrag >= 0 ? '+' : ''}{zahlText(v().beitrag)})</>}</Show>
          <Show when={pct() != null}><span class="still-text"> · {pct()} % der LV-Menge</span></Show></div>
        <div class="am-bar" aria-hidden="true"><i class="a" style={{ width: `${balken(stand())}%` }} />
          <i class="n" classList={{ minus: (vorschau()?.beitrag ?? 0) < 0 }} style={{ left: `${balken(Math.min(stand(), stand() + (vorschau()?.beitrag ?? 0)))}%`, width: `${Math.abs(balken(stand() + (vorschau()?.beitrag ?? 0)) - balken(stand()))}%` }} /></div>
      </Show>
      <table ref={spaltenZiehbar('aufmass.zeilen')} class="am-zeilen">
        <thead><tr><th title="Laufende Nummer der Auflistung – oder freier Text (Blatt 3, KW 45, Stunden …) bzw. ein Datum">Nr. / Text</th><th title="Ort oder Bauteil, z. B. EG Bad, Achse A–C">Ort / Bauteil</th><th>Rechenweg</th><th class="zahl" title="Anerkannter Anteil in Prozent, z. B. 70 für die Grobinstallation oder 90 für das Gerüst vor dem Abbau – leer = 100 %. Menge und Wert zählen zu diesem Anteil.">anerk. %</th><th class="zahl" title="Stand-Zeile: der getippte Stand · Zuwachs-Zeile: was dazukommt">ergibt</th><th /></tr></thead>
        <tbody>
          <For each={alle()} fallback={<Show when={!schreiben()}><tr><td colSpan={6} class="still-text">Noch kein Aufmaß für diese Position.</td></tr></Show>}>{(z) => {
            const rz = () => R(z.werte.rechnung);
            const frei = () => schreiben() && (!z.werte.rechnung || (!!rz() && ketteVon(rz()!) === null && !istGeprueft(rz()!)));
            return (
              <tr classList={{ fest: !!rz() && istGeprueft(rz()!) }}>
                <td><Datumsfeld wert={String(z.werte.datum ?? '')} titel="Datum" gesperrt={!frei()} platzhalter="" beschriftung="Nr. / Text" onWert={(w) => aendern(z, { datum: w }, 'Nr. / Text')} /></td>
                <td><input value={String(z.werte.ort ?? '')} disabled={!frei()} aria-label="Ort" onChange={(e) => aendern(z, { ort: e.currentTarget.value }, 'Ort')} /></td>
                <td><input value={String(z.werte.rechenweg ?? '')} disabled={!frei()} aria-label="Rechenweg" onChange={(e) => rechenwegAendern(z, e.currentTarget.value)} /></td>
                <td class="zahl"><input class="am-anteil" inputmode="decimal" value={anteilAls(z)} placeholder="100" disabled={!frei()} aria-label="anerkannt in Prozent" onChange={(e) => anteilAendern(z, e.currentTarget)} /></td>
                <td class="zahl">{beitrag(z) == null ? '?' : z.werte.basis != null && z.werte.basis !== '' ? <><span class="still-text">Stand</span> {zahlText(zahl(z.werte.basis) + (beitrag(z) ?? 0))}</> : `${(beitrag(z) ?? 0) >= 0 ? '+' : ''}${zahlText(beitrag(z))}`}</td>
                <td><Show when={frei()}><button type="button" class="knopf klein still" aria-label="Zeile löschen" onClick={() => ausfuehren({ objekt: 'aufmass', art: 'loeschen', objektId: z.id }, 'Aufmaßzeile löschen')}>✕</button></Show></td>
              </tr>);
          }}</For>
          <Show when={schreiben()}>
            <tr class="am-neuzeile">
              <td title="Laufende Nummer – oder freier Text (Blatt 3, KW 45 …) bzw. ein Datum (Kalender)"><Datumsfeld wert={neuNr()} titel="Datum" platzhalter={lfd()} beschriftung="Nr. / Text der neuen Zeile" onText={setNeuNr} onTaste={neuTaste} onWert={setNeuNr} /></td>
              <td><input value={neuOrt()} aria-label="Ort der neuen Zeile" title="Ort oder Bauteil, z. B. EG Bad, Achse A–C" onInput={(e) => setNeuOrt(e.currentTarget.value)} onKeyDown={neuTaste} /></td>
              <td colSpan={2}><input ref={(el) => createEffect(() => { const f = erfassen(); if (f === q().id || f === 'naechste') queueMicrotask(() => { if (el.isConnected) { el.focus(); setErfassen(null); } }); })} value={neu()}
                placeholder={`Stand, z. B. ${zahlText(Math.round(stand() * 1.2) || 10)} – oder + Zuwachs`} aria-label="Neue Aufmaßzeile"
                title="ohne Zeichen = Stand bis einschließlich dieser Rechnung · mit „+“ davor = Zuwachs · Enter: speichern und nächste Position · Umschalt+Enter: weitere Zeile"
                onInput={(e) => setNeu(e.currentTarget.value)} onKeyDown={neuTaste} /></td>
              <td class="zahl">{vorschau() ? `${vorschau()!.beitrag >= 0 ? '+' : ''}${zahlText(vorschau()!.beitrag)}` : ''}</td>
              <td><button type="button" class="knopf klein still" title="Zeile speichern und eine weitere Zeile dieser Position (wie Umschalt+Enter)" aria-label="Zeile speichern, weitere Zeile" onClick={() => dazu()}>＋</button></td>
            </tr>
          </Show>
        </tbody>
      </table>
      <Show when={schreiben()}>
        <p class="am-hilfe still-text klein-text">Rechenweg: <b>mal</b> mit * oder ×, Komma als Dezimalzeichen, Klammern, Abzüge mit − (z. B. 4*2,50 − 1,01*2,13); Text vor einem Doppelpunkt ist die Beschriftung.
          <b>Enter</b> speichert und geht zur nächsten Position, <b>Umschalt+Enter</b> für eine weitere Zeile dieser Position. <b>anerk. %</b>: nur ein Teil wird anerkannt (z. B. Grobinstallation 70).</p>
        <button type="button" class="knopf klein" title="Flächen aus den Räumen des Gebäudemodells übernehmen – je Raum eine Aufmaßzeile" onClick={() => setRaumbuch(true)}>Aus dem Raumbuch …</button>
      </Show>
      <Show when={raumbuch()}><AusDemRaumbuch position={q()} rechnung={a.r() && ketteVon(a.r()!) === null ? a.r()!.id : null} zu={() => setRaumbuch(false)} /></Show>
      <Show when={a.r() && !a.fest()}><UnterlagenDerFirma rechnung={a.r()!} titel={kurz(a.r()!)} /></Show>
  </>;
  return (
    <Kartenrahmen klasse="am-karte" label="Aufmaß der Position" titel={<>{String(q().werte.oz ?? '')} {String(q().werte.kurztext ?? '')}</>} heftzwecke={p.heftzwecke}
      reiter={reiterListe().length > 1 ? reiterListe() : undefined} reiterWahl={reiterWahl()} onReiterWahl={setReiterWahl}>
      {inhalt()}
    </Kartenrahmen>
  );
}


/** Wie bisher unter dem Aufmaß: Aufmaß oder Rechnung der Firma zur Rechnung – Dateien vom Rechner (oder ins Fenster gezogen) gehören
 *  dann zur Rechnung (Reiter „Dokumente“ an ihrer Karte, abgelegt in der Rechnungsprüfung). Nach der Prüfung nicht mehr. */
function UnterlagenDerFirma(p: { rechnung: Zeile; titel: string }): JSX.Element {
  let wahl!: HTMLInputElement;
  const docs = () => lebende('dokument').filter((d) => d.werte.bezug_objekt === 'rechnung' && d.werte.bezug === p.rechnung.id);
  const ablegen = (f: File[]) => dokumenteAblegen(f, { zu: { objekt: 'rechnung', id: p.rechnung.id, titel: p.titel, art: 'aufmass' } });
  createEffect(() => setAblageZiel(darf('dokument', 'schreiben') ? { titel: `Aufmaß / Rechnung der Firma · ${p.titel}`, dateien: ablegen } : undefined)); onCleanup(() => setAblageZiel(undefined));
  return (
    <section class="am-unterlagen" aria-label="Aufmaß und Rechnung der Firma">
      <h4>Aufmaß / Rechnung der Firma · {p.titel}</h4>
      <Show when={docs().length}><DokumentListe dokumente={docs()} /></Show>
      <Show when={darf('dokument', 'schreiben')}>
        <button type="button" class="knopf klein" title="PDF, Scan oder Foto – oder per Drag & Drop ins Fenster ziehen" onClick={() => wahl.click()}>{docs().length ? 'Weiteres Dokument …' : 'Aufmaß / Rechnung der Firma …'}</button>
        <span class="still-text klein-text"> oder per Drag & Drop hierher ziehen · PDF, Scan oder Foto</span>
        <input ref={wahl} type="file" accept=".pdf,image/*" multiple hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length) ablegen(f); }} />
      </Show>
    </section>
  );
}

/** Aus dem Raumbuch (wie bisher): je gewähltem Raum des Gebäudemodells eine Aufmaßzeile als Zuwachs – Fläche, Fläche × Höhe oder die
 *  Wandfläche (Umfang × Höhe, der Umfang aus der Fläche als Quadrat geschätzt). Ein Schritt für Rückgängig. */
const RAUM_MENGE = [{ wert: 'f', titel: 'Fläche (m²) – Boden, Decke, Estrich' }, { wert: 'v', titel: 'Fläche × Höhe (m³)' }, { wert: 'u', titel: 'Wandfläche: Umfang × Höhe (m², Umfang geschätzt)' }];
function AusDemRaumbuch(p: { position: Zeile; rechnung: string | null; zu: () => void }): JSX.Element {
  const raeume = createMemo(() => raeumeVon(String(p.position.werte.projekt ?? '')));
  const [gewaehlt, setGewaehlt] = createSignal(new Set(raeume().map((r) => r.id)));
  const [art, setArt] = createSignal('f');
  const k = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');   // ohne Tausenderpunkt – so liest der Rechenweg die Zahl
  const formel = (r: Raum) => (art() === 'f' ? k(r.flaeche) : art() === 'v' ? `${k(r.flaeche)}*${k(r.hoehe)}` : `4*${k(Math.sqrt(r.flaeche))}*${k(r.hoehe)}`);
  const ohneHoehe = () => art() !== 'f' && raeume().some((r) => gewaehlt().has(r.id) && !r.hoehe);
  const uebernehmen = () => {
    const l = raeume().filter((r) => gewaehlt().has(r.id) && r.flaeche > 0);
    ausfuehrenMehrere(l.map((r) => ({ objekt: 'aufmass', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: p.position.werte.projekt ?? null, lv: p.position.werte.lv ?? null,
      position: p.position.id, rechnung: p.rechnung, quelle: 'eigen', ort: [r.geschoss, r.nr, r.name].filter(Boolean).join(' '), rechenweg: `+ ${formel(r)}`, basis: null } })),
      `${l.length} Aufmaßzeilen aus dem Raumbuch`);
    hinweis(`${l.length} ${l.length === 1 ? 'Aufmaßzeile' : 'Aufmaßzeilen'} aus dem Raumbuch – rückgängig mit Strg+Z.`); p.zu();
  };
  return (
    <Dialog titel="Aus dem Raumbuch" onAbbrechen={p.zu} knoepfe={<><button class="knopf" onClick={p.zu}>Abbrechen</button><button class="knopf haupt" disabled={!gewaehlt().size} onClick={uebernehmen}>Übernehmen</button></>}>
      <Show when={raeume().length}><p class="still-text">Räume aus dem Gebäudemodell. Je Raum entsteht eine Aufmaßzeile (als Zuwachs).</p>
        <FeldEingabe feld={{ name: 'menge', titel: 'Menge je Raum', art: 'auswahl', alsKnoepfe: true, optionen: RAUM_MENGE }} wert={art()} onWert={(w) => setArt(String(w || 'f'))} />
        <Show when={ohneHoehe()}><p class="feld-fehler">Bei manchen gewählten Räumen fehlt die lichte Höhe – sie zählen dann mit 0.</p></Show></Show>
      <RaumWahl raeume={raeume()} gewaehlt={gewaehlt()} onWahl={setGewaehlt} zusatz={(r) => <span class="still-text"> · {k(r.flaeche)} m²{r.hoehe ? ` · h ${k(r.hoehe)} m` : ''}</span>} />
    </Dialog>
  );
}
