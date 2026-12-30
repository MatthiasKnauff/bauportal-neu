// KI-Gespräch: aus einem Vorschlag der KI wird etwas, das man ansehen und bejahen kann (29.12.2026). Geprüft wird hier alles, bevor die Person es
// sieht: Rechte, Sperren, Pflichtfelder, erlaubte Werte – was nicht geht, bekommt die KI als Satz zurück und berichtigt es. Ausgeführt wird
// mit denselben Bausteinen wie von Hand: ein Vorgang, ein Rückgängig, beim Löschen der Löschassistent, am Gebäudemodell die Frage nach dem Beleg.
import { createEffect, createRoot } from 'solid-js';
import { einVorgang, type Vorlage } from '../kern/befehl';
import { Eingabefehler, pruefeWerte, type Feld, type ObjektModell, type Werte, type Wert } from '../kern/modell';
import { feldtext } from '../kern/druck';
import { EINTRAEGE, betroffene, namenText, werteAusKi, type Antwort, type Kennungen, type Ort, type RohSchritt } from '../kern/kigespraech';
import { eigenesLoeschen, loesche } from './baukasten/detailkarte';
import { hatKette } from './baukasten/loeschassistent';
import { sichtbareKnoepfe } from './baukasten/menueleiste';
import { ausfuehrenMehrere, beimServer, fest, lebende, lebendeMit, objektname, projektOeffnen, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, neueKennung } from './unterbau/api';
import { geltendeVersion } from './unterbau/versionswahl';
import { projektId } from './projekt';
import { AKTIONEN, type Paket } from './kiaktionen';
import { belegVorgabe, belegWaehlen, eingabeFuerZustand } from './gebaeudeeingabe';
import { PLANOBJEKTE, planDerVersion, planMit, tagKurz } from './plandaten';
import { NUR_LESEN, modellNamens } from './kinachsehen';
import type { Steuerung } from './kisteuerung';

export interface Schrittbild { titel: string; art: 'neu' | 'aendern' | 'weg' | 'tun'; zeilen: { feld: string; alt?: string; neu: string }[] }
export interface Fertig { titel: string; bilder: Schrittbild[]; /** führt aus und sagt, was geschehen ist; was erst später feststeht (die Frage nach dem Beleg), sagt `spaeter` */ tun: (spaeter: (t: string) => void) => Promise<string> }

const gleich = (a: Wert | undefined, b: Wert) => (a ?? '') === (b ?? '') || (a == null && b === false);

export async function vorbereiten(v: NonNullable<Antwort['vorschlag']>, k: Kennungen, s: Steuerung): Promise<{ fertig?: Fertig; fehler: string[] }> {
  const fehler: string[] = [], bilder: Schrittbild[] = [], befehle: Vorlage[] = [], pakete: Paket[] = [], danach: (() => Promise<string> | string)[] = [];
  const neue = new Map<string, Ort>(), neuNamen = new Map<string, string>(), allein = v.schritte.length === 1;
  const zeig = (f: Feld, w: Wert | undefined) => feldtext(f, w, (ziel, id) => neuNamen.get(id) ?? verweisname(ziel, id));
  for (const x of v.schritte) {
    try {
      if (x.tun === 'aktion') {
        const a = AKTIONEN.find((y) => y.id === x.aktion); if (!a) throw new Error(`Die Aktion „${x.aktion}“ gibt es nicht`);
        const b = await a.bereit(x.angaben ?? {}, s, k); bilder.push({ titel: a.titel, art: 'tun', zeilen: b.bild }); if (b.tun) danach.push(b.tun); if (b.eintraege) pakete.push(b.eintraege); continue;
      }
      if (x.tun === 'knopf') {
        const treffer = sichtbareKnoepfe().filter((y) => y.titel === x.titel); if (treffer.length !== 1) throw new Error(treffer.length ? `„${x.titel}“ gibt es mehrmals` : `Den Knopf „${x.titel}“ gibt es auf dieser Seite nicht`);
        if (!allein) throw new Error(`Der Knopf „${x.titel}“ steht allein in einem Vorschlag`);
        bilder.push({ titel: `Knopf „${x.titel}“ drücken`, art: 'tun', zeilen: treffer[0]!.hilfe ? [{ feld: 'Was er tut', neu: treffer[0]!.hilfe! }] : [] });
        danach.push(() => { treffer[0]!.tun(new MouseEvent('click', { clientX: Math.round(innerWidth / 2), clientY: 140 })); return `„${x.titel}“ gedrückt.`; }); continue;
      }
      if (x.tun === 'anlegen') await anlegen(x); else vieleOderEiner(x);
    } catch (e) { fehler.push((e as Error).message); }
  }
  if (fehler.length || !bilder.length) return { fehler };
  bilder.push(...planwirkung(befehle));
  const titel = v.titel || bilder[0]!.titel;
  return { fehler, fertig: { titel, bilder, tun: (spaeter) => tun(titel, befehle, pakete, danach, spaeter) } };

  /** Dieselbe Änderung an vielen Einträgen: ein Bild mit allen Namen – und mit denen, die nicht dabei sind. Was schon so dasteht, bleibt einfach stehen. */
  function vieleOderEiner(x: Extract<RohSchritt, { tun: 'aendern' | 'loeschen' | 'wiederherstellen' }>): void {
    const l = betroffene(x), werte = 'werte' in x ? x.werte : undefined;
    if (!l.length) throw new Error('Nenn unter „eintrag“ oder „eintraege“, was gemeint ist');
    if (l.length > EINTRAEGE) throw new Error(`Höchstens ${EINTRAEGE} Einträge in einem Schritt`);
    if (l.length === 1) { bestehend({ tun: x.tun, eintrag: l[0]!, werte }); return; }
    const objekte = new Set(l.map((e) => k.ort(e)?.objekt)), m = modellNamens([...objekte][0]);
    if (objekte.size > 1 || !m) throw new Error('In einem Schritt stehen nur Einträge desselben Objekts, die es gibt');
    const ab = bilder.length, schon: string[] = [], name = (e: string) => objektname(m, sicht[m.name]![k.ort(e)!.id]!.werte), dabei: string[] = [];
    for (const e of l) { if (bestehend({ tun: x.tun, eintrag: e, werte }, true)) dabei.push(e); else schon.push(e); }
    const einzeln = bilder.splice(ab); if (!dabei.length) throw new Error('Damit ändert sich nichts, die Werte stehen überall schon so da');
    const felder = [...new Set(einzeln.flatMap((b) => b.zeilen.map((z) => z.feld)))], ids = new Set(l.map((e) => k.ort(e)!.id)), erste = sicht[m.name]![k.ort(l[0]!)!.id]!, pf = m.projektFeld && m.projektFeld !== 'id' ? m.projektFeld : null;
    // die übrigen am selben Ort: Daran sieht man, ob eine Ausnahme richtig verstanden ist
    const uebrig = pf && [...ids].every((i) => sicht[m.name]![i]!.werte[pf] === erste.werte[pf]) ? lebendeMit(m.name, pf, String(erste.werte[pf] ?? '')).filter((z) => !ids.has(z.id) && (!m.versionsBereich || z.werte.version === erste.werte.version)) : [];
    bilder.push({ titel: `${dabei.length} ${m.titelMehrzahl} ${x.tun === 'aendern' ? 'ändern' : x.tun === 'loeschen' ? 'löschen' : 'zurückholen'}`, art: x.tun === 'aendern' ? 'aendern' : x.tun === 'loeschen' ? 'weg' : 'neu', zeilen: [
      ...felder.map((f) => { const z = einzeln.flatMap((b) => b.zeilen.filter((y) => y.feld === f)), alt = new Set(z.map((y) => y.alt)); return { feld: f, alt: alt.size === 1 ? z[0]!.alt : 'verschieden', neu: z[0]!.neu }; }),
      { feld: 'Betrifft', neu: namenText(dabei.map(name), 40) }, ...(schon.length ? [{ feld: 'Schon so', neu: namenText(schon.map(name)) }] : []),
      ...(x.tun !== 'wiederherstellen' && uebrig.length ? [{ feld: 'Nicht dabei', neu: namenText(uebrig.map((z) => objektname(m, z.werte))) }] : [])] });
  }

  function schreibbar(m: ObjektModell): void {
    if (NUR_LESEN.has(m.name)) throw new Error(`${m.titelMehrzahl} entstehen aus den Eingaben am Bauteil, Raum oder Gebäude – trag es dort ein`);
    if (!darf(m.name, 'schreiben')) throw new Error(`${m.titelMehrzahl} darf die Person nicht ändern`);
  }
  async function anlegen(x: { objekt: string; neu?: string; werte: Record<string, unknown> }): Promise<void> {
    const m = modellNamens(x.objekt); if (!m) throw new Error(`Das Objekt „${x.objekt}“ gibt es nicht`);
    schreibbar(m);
    if (m.einzeln && sicht[m.name]?.[m.einzeln]) throw new Error(`${m.titel} gibt es schon – ändere den vorhandenen Eintrag`);
    const r = werteAusKi(m, x.werte, k, neue, ich().id); if (r.fehler.length) throw new Error(r.fehler.join('; '));
    const schon: Werte = {}, pf = m.projektFeld && m.projektFeld !== 'id' ? m.projektFeld : null;
    if (m.eigenFeld) schon[m.eigenFeld] = ich().id;
    if (pf && !(pf in r.werte) && projektId()) schon[pf] = projektId();
    const projekt = pf ? String(r.werte[pf] ?? schon[pf] ?? '') : '';
    if (m.jeProjekt && projekt) await projektOeffnen(projekt);
    if (m.versionsBereich) {
      const ver = projekt ? geltendeVersion(projekt, m.versionsBereich) : undefined;
      if (!ver) throw new Error(`${m.titelMehrzahl} gehören zu einer Version, und die gibt es ${projekt ? 'in diesem Projekt noch nicht (Aktion „version“)' : 'nur in einem Projekt'}`);
      schon.version = ver.id;
    }
    const da = projekt ? lebendeMit(m.name, pf!, projekt).filter((z) => !schon.version || z.werte.version === schon.version) : lebende(m.name);
    const werte = { ...s.vorgabe(m.name, da, { ...schon, ...r.werte }), ...schon, ...r.werte };
    pflicht(m, werte);
    const id = m.einzeln ?? neueKennung(), name = objektname(m, werte);
    if (x.neu) { neue.set(String(x.neu).toLowerCase(), { objekt: m.name, id }); neuNamen.set(id, name || m.titel); }
    // Herkunft „von der KI“ nur an dem, was sie genannt hat; am Gebäudemodell sagt es der Beleg, nach dem die Eingabe fragt
    befehle.push({ objekt: m.name, art: 'anlegen', objektId: id, werte, ...(istGesagt(m) ? {} : { herkunft: 'ki', herkunftFelder: Object.keys(r.werte) }) });
    bilder.push({ titel: `${m.titel} anlegen${name ? `: „${name}“` : ''}`, art: 'neu',
      zeilen: m.felder.filter((f) => f.name in r.werte || f.name === pf).map((f) => ({ feld: f.titel, neu: zeig(f, werte[f.name]) })).filter((z) => z.neu) });
  }
  /** Ein Schritt an einem Eintrag. `viele`: einer von mehreren – ändert sich an ihm nichts, wird er ausgelassen (false). */
  function bestehend(x: { tun: 'aendern' | 'loeschen' | 'wiederherstellen'; eintrag: string; werte?: Record<string, unknown> }, viele = false): boolean {
    const o = k.ort(x.eintrag), z = o && sicht[o.objekt]?.[o.id], m = o && modellNamens(o.objekt);
    if (!o || !z || !m) throw new Error(`Den Eintrag „${x.eintrag}“ gibt es nicht`);
    const wer = `${m.titel} „${objektname(m, z.werte)}“`;
    schreibbar(m);
    if (x.tun === 'wiederherstellen') {
      if (!z.geloescht) throw new Error(`${wer} ist nicht im Papierkorb`);
      befehle.push({ objekt: m.name, art: 'wiederherstellen', objektId: z.id }); bilder.push({ titel: `${wer} zurückholen`, art: 'neu', zeilen: [] }); return true;
    }
    if (z.geloescht) throw new Error(`${wer} liegt im Papierkorb`);
    if (s.nurAnsehen(m.name, z)) throw new Error(`${wer} darf die Person nur ansehen`);
    if (x.tun === 'loeschen') {
      if (!darf(m.name, 'loeschen')) throw new Error(`${m.titelMehrzahl} darf die Person nicht löschen`);
      if (fest(m.name, z.werte)) throw new Error(`${wer} ist gesperrt`);
      if (eigenesLoeschen[m.name] || hatKette({ objekt: m.name, id: z.id })) {
        if (!allein || viele) throw new Error(`An ${wer} hängt noch mehr – so ein Löschen steht allein in einem Vorschlag`);
        bilder.push({ titel: `${wer} löschen`, art: 'weg', zeilen: [{ feld: 'Daran hängt noch mehr', neu: 'Ein Fenster zeigt, was mitgeht. Gelöscht wird erst dort.' }] });
        danach.push(() => { loesche(m, z); return 'Das Fenster zum Löschen ist offen, dort bestätigst du.'; }); return true;
      }
      befehle.push({ objekt: m.name, art: 'loeschen', objektId: z.id }); bilder.push({ titel: `${wer} löschen`, art: 'weg', zeilen: [] }); return true;
    }
    const r = werteAusKi(m, x.werte, k, neue, ich().id); if (r.fehler.length) throw new Error(r.fehler.join('; '));
    const anders = Object.fromEntries(Object.entries(r.werte).filter(([n, w]) => !gleich(z.werte[n], w)));
    if (!Object.keys(anders).length && viele) return false;
    if (!Object.keys(anders).length) throw new Error(`An ${wer} ändert sich damit nichts, die Werte stehen schon so da`);
    for (const n of Object.keys(anders)) { const f = m.felder.find((y) => y.name === n)!;
      if (fest(m.name, z.werte, n)) throw new Error(`„${f.titel}“ an ${wer} ist gesperrt oder wird vom Programm geführt`);
      if (f.pflicht && !f.errechnet && (anders[n] === '' || anders[n] === null)) throw new Error(`„${f.titel}“ darf nicht leer sein`); }
    befehle.push({ objekt: m.name, art: 'aendern', objektId: z.id, werte: anders, ...(Object.keys(anders).some((n) => m.felder.find((f) => f.name === n)?.errechnet) ? {} : { herkunft: 'ki' }) });
    bilder.push({ titel: wer, art: 'aendern', zeilen: m.felder.filter((f) => f.name in anders).map((f) => ({ feld: f.titel, alt: zeig(f, z.werte[f.name]) || 'leer', neu: zeig(f, anders[f.name]) || (f.art === 'ja_nein' ? 'Nein' : 'leer') })) });
    return true;
  }
}
/** Trägt das Objekt Werte, die als Aussage mit Beleg gesagt werden (Gebäudemodell)? */
const istGesagt = (m: ObjektModell) => m.felder.some((f) => f.errechnet);
function pflicht(m: ObjektModell, werte: Werte): void {
  try { pruefeWerte(m, werte, true); } catch (e) {
    if (!(e instanceof Eingabefehler)) throw e;
    // eine Nummer, die der Server fortlaufend vergibt, darf fehlen; ein errechnetes Pflichtfeld nicht: Ohne Verbindung lehnt der Server ab
    const l = Object.entries(e.felder).filter(([n]) => { const f = m.felder.find((x) => x.name === n); return !(typeof f?.eindeutig === 'object' && f.eindeutig.fortlaufend && !werte[n]); });
    if (l.length) throw new Error(l.map(([n, t]) => `${m.name}.${n}: ${t}`).join('; '));
  }
  for (const f of m.felder) if (f.pflicht && f.errechnet && !werte[f.name]) throw new Error(`${m.name}.${f.name}: „${f.titel}“ fehlt`);
}

/** Was eine Änderung am Bauzeitenplan mit den Terminen macht: gerechnet wie im Plan, bevor sie gilt. */
function planwirkung(befehle: Vorlage[]): Schrittbild[] {
  const am = befehle.filter((b) => PLANOBJEKTE.includes(b.objekt)), versionen = new Set(am.map((b) => String(b.werte?.version ?? sicht[b.objekt]?.[b.objektId]?.werte.version ?? '')).filter(Boolean));
  return [...versionen].map((v): Schrittbild => {
    const vor = planDerVersion(v).erg, nach = planMit(v, am).erg;
    const verschoben = [...nach.termine].filter(([id, t]) => { const a = vor.termine.get(id); return a && !t.gruppe && (a.anfang !== t.anfang || a.ende !== t.ende); });
    return { titel: 'Wirkung auf den Bauzeitenplan', art: 'tun', zeilen: [{ feld: 'Fertig', ...(vor.endeDatum !== nach.endeDatum && vor.termine.size ? { alt: tagKurz(vor.endeDatum) } : {}), neu: `${tagKurz(nach.endeDatum)}${vor.endeDatum === nach.endeDatum ? ' (wie bisher)' : ''}` },
      { feld: 'Andere Termine', neu: verschoben.length ? namenText(verschoben.map(([id, t]) => `${verweisname('vorgang', id)} ${tagKurz(t.anfang)} bis ${tagKurz(t.ende)}`), 8) : 'keine' }] };
  });
}
async function tun(titel: string, befehle: Vorlage[], pakete: Paket[], danach: (() => Promise<string> | string)[], spaeter: (t: string) => void): Promise<string> {
  const weg = befehle.find((b) => b.art !== 'anlegen' && b.art !== 'wiederherstellen' && (!sicht[b.objekt]?.[b.objektId] || sicht[b.objekt]![b.objektId]!.geloescht));
  if (weg) throw new Error('Einer der Einträge ist inzwischen gelöscht. Frag bitte noch einmal.');
  const aus: string[] = [];
  if (befehle.length) {
    ausfuehrenMehrere(einVorgang(befehle, neueKennung), titel);
    if (!befehle.every(steht)) {
      aus.push('Das Bauportal fragt noch, woher die Angabe stammt. Erst danach steht sie da.');
      createRoot((weg) => createEffect(() => { if (befehle.every(steht)) { queueMicrotask(weg); spaeter(`Eingetragen: ${titel}.`); } }));
    }
    else {
      // abgelehnt wird am Server: kurz abwarten, was er sagt – ohne Verbindung bleibt es im Gerät vorgemerkt
      const gruende = await Promise.race([Promise.all(befehle.map((b) => beimServer(b.objektId))), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
      const nein = gruende?.find(Boolean); if (nein) throw new Error(`Der Server hat es abgelehnt: ${nein}. Es ist nichts geändert.`);
      aus.push(gruende ? 'Erledigt. Zurück geht es wie immer mit Rückgängig.' : 'Im Gerät eingetragen, der Server hat noch nicht geantwortet.');
    }
  }
  // Einträge, die ausdrücklich für einen Zustand gelten: Der Beleg muss vorher gewählt sein, sonst gälten sie nach der Frage für den gerade gewählten
  const eintragen = () => { for (const p of pakete) eingabeFuerZustand(p.zustand, () => ausfuehrenMehrere(einVorgang(p.befehle, neueKennung), titel)); }, fragen = pakete.find((p) => !belegVorgabe(p.projekt));
  if (fragen) { belegWaehlen(fragen.projekt, () => { eintragen(); spaeter(`Eingetragen: ${titel}.`); }); aus.push('Das Bauportal fragt noch, woher die Angabe stammt. Erst danach steht sie da.'); }
  else if (pakete.length) { eintragen(); aus.push('Eingetragen. Zurück geht es wie immer mit Rückgängig.'); }
  for (const f of danach) aus.push(await f());
  return aus.join(' ');
}
/** Steht der Befehl so in der Ansicht? (Wartet eine Eingabe auf ihren Beleg oder lehnt der Server ab, steht er nicht da.) */
function steht(b: Vorlage): boolean {
  const z = sicht[b.objekt]?.[b.objektId]; if (!z) return false;
  if (b.art === 'loeschen') return z.geloescht;
  if (b.art === 'anlegen' || b.art === 'wiederherstellen') return !z.geloescht;
  return Object.entries(b.werte ?? {}).every(([n, w]) => gleich(z.werte[n], w));
}
