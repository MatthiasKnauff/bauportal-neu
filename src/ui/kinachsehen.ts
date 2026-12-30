// KI-Gespräch: was die KI nachsehen darf (29.12.2026, wie in der Fitness-App). Sie sagt, was sie wissen will, und bekommt es als Text – aus dem
// Bestand im Gerät, also genau das, was die Person selbst sehen darf. Kein direkter Zugriff, keine langen Kennungen.
// Datenschutz: Projekte mit „Keine externe KI“ kommen für eine KI außerhalb nicht vor, Personalsachen und Arbeitszeiten auch nicht
// (Stellschraube kiNurBuero im Beipackzettel); Namen ersetzt danach der KI-Ausgang.
import { unwrap } from 'solid-js/store';
import type { Zeile } from '../kern/befehl';
import type { Feld, ObjektModell } from '../kern/modell';
import { feldZeile, wertFuerKi, type Kennungen, type Nachsehen } from '../kern/kigespraech';
import { anzahlText, geld } from '../kern/werttext';
import { datumText, heuteIso } from '../kern/datum';
import { kiFrage, kiFuersNetz } from './baukasten/ki';
import { externAus, kiGrundlage } from './baukasten/kistand';
import type { Netzfund } from '../kern/preisrecherche';
import { anzeige } from './baukasten/feld';
import { lebende, lebendeMit, objektname, projektDa, projektOeffnen, sicht, verweisname } from './unterbau/abgleich';
import { darf, ruf, zustand } from './unterbau/api';
import { geltendeVersion } from './unterbau/versionswahl';
import { bundeslandVon, projektId } from './projekt';
import { optionText, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { BUNDESLAENDER } from '../module/bauzeitenplan/kalender';
import { ZUSTAENDE, belegeAusZeilen, type Zustand } from '../module/gebaeudewissen/aussagen';
import { eigeneZeilen } from '../module/gebaeudewissen/haus';
import { NAME, wertText } from '../module/gebaeudewissen/namen';
import { istNeubau } from '../module/gebaeudewissen/neubau';
import { fehlendeAngaben } from '../module/gebaeudewissen/unterlagen';
import { widersprueche } from '../module/gebaeudewissen/widerspruch';
import { aktuelleVersion, planDerVersion } from './plandaten';
import { vorlagenSuchen } from './raumhinzu';
import { katalogPreis } from './umrechnung';
import { steuerung } from './kisteuerung';

/** Was ein Nachsehen braucht und unterwegs merkt: die Projekte, aus denen etwas hinausgeht, die Netzquellen und die Kosten. */
export interface Umfang { k: Kennungen; extern: boolean; projekte: Set<string>; netz: (f: Netzfund) => void; euro: (n: number) => void }

const SEITE = 100, VORLAGEN = 8, TREFFER = 30, BILDSCHIRM = 12000, FELDTEXT = 600;
export const alleModelle = (): ObjektModell[] => zustand()!.module.flatMap((m) => m.objekte);
/** Aussagen, Beziehungen und Belege führt das Gebäudemodell selbst aus den Eingaben – die KI liest sie, trägt sie aber nie von Hand ein. */
export const NUR_LESEN = new Set(['angabe', 'beziehung', 'beleg']);
export const modellNamens = (name: unknown): ObjektModell | undefined => alleModelle().find((m) => m.name === String(name ?? '') && darf(m.name, 'lesen'));
const projektVon = (m: ObjektModell, z: Zeile): string => (m.projektFeld === 'id' ? z.id : m.projektFeld ? String(z.werte[m.projektFeld] ?? '') : '');
/** Alle Projekte, die ein Eintrag nennt – auch über einen gewöhnlichen Verweis (z. B. eine Zeit, ein Vorgang der Post). */
const projekteIn = (m: ObjektModell, z: Zeile): string[] => [projektVon(m, z), ...m.felder.filter((f) => f.ziel === 'projekt').flatMap((f) => String(z.werte[f.name] ?? '').split(','))].filter(Boolean);
/** Geht dieser Eintrag an die gewählte KI? */
export const zeigbar = (m: ObjektModell, z: Zeile, u: Umfang): boolean => !u.extern || (!m.kiNurBuero && !projekteIn(m, z).some((p) => externAus(p)));
const merke = (m: ObjektModell, z: Zeile, u: Umfang) => { for (const p of projekteIn(m, z)) u.projekte.add(p); };
const lesbar = (f: Feld) => !f.verborgen;

function zeileText(m: ObjektModell, z: Zeile, felder: Feld[], u: Umfang): string {
  merke(m, z, u);
  const w = felder.map((f) => { const t = wertFuerKi(f, z.werte[f.name], u.k, verweisname).replace(/\s+/g, ' '); return t ? `${f.name}: ${t.length > FELDTEXT ? `${t.slice(0, FELDTEXT)} … (gekürzt)` : t}` : ''; }).filter(Boolean);
  return `${u.k.zu(m.name, z.id)} ${m.titel} „${objektname(m, z.werte)}“${w.length ? ` | ${w.join(' | ')}` : ''}`;
}
const listenfelder = (m: ObjektModell): Feld[] => m.felder.filter((f) => f.inListe && lesbar(f) && f.name !== m.anzeigeFeld && f.name !== m.projektFeld);
/** Das Gebäudemodell eines Projekts kommt erst aufs Gerät, wenn man es braucht. */
async function holen(m: ObjektModell, projekt: string | null): Promise<void> { if (m.jeProjekt && projekt && !projektDa(projekt)) await projektOeffnen(projekt); }

async function liste(n: Extract<Nachsehen, { art: 'liste' }>, u: Umfang): Promise<string> {
  const m = modellNamens(n.objekt); if (!m) return `Das Objekt „${n.objekt}“ gibt es nicht oder die Person darf es nicht sehen.`;
  if (u.extern && m.kiNurBuero) return `${m.titelMehrzahl} sieht nur die KI im Büro. Sag der Person das.`;
  const ort = n.projekt ? u.k.ort(n.projekt) : undefined;
  if (n.projekt && ort?.objekt !== 'projekt') return `„${n.projekt}“ ist kein Projekt.`;
  const projekt = ort?.id ?? (m.jeProjekt ? projektId() : null);
  if (m.jeProjekt && !projekt) return 'Dafür brauche ich ein Projekt („projekt“).';
  await holen(m, projekt);
  const feld = (x: string) => m.felder.find((f) => f.name === x), fremd = [...Object.keys(n.wo ?? {}), ...(n.felder ?? [])].filter((x) => !feld(x));
  if (fremd.length) return `${m.name} hat ${fremd.map((x) => `kein Feld „${x}“`).join(', ')}. Felder: ${m.felder.filter(lesbar).map((f) => f.name).join(', ')}`;
  const version = projekt && m.versionsBereich ? geltendeVersion(projekt, m.versionsBereich) : undefined;
  const passt = (z: Zeile) => Object.entries(n.wo ?? {}).every(([k, w]) => {
    const f = feld(k)!, soll = String(w ?? '').trim(), o = f.ziel ? u.k.ort(soll) : undefined;
    if (o) return String(z.werte[k] ?? '').split(',').some((x) => x.replace(/^-?(t:|s:)?/, '') === o.id);
    if (soll === '') return z.werte[k] == null || z.werte[k] === '' || z.werte[k] === false;
    if (f.art === 'ja_nein') return (z.werte[k] === true) === /^(ja|true|1)$/i.test(soll);
    return String(z.werte[k] ?? '') === soll || anzeige(f, z.werte[k]).toLowerCase().includes(soll.toLowerCase());
  });
  const alle = (n.papierkorb ? Object.values(sicht[m.name] ?? {}).filter((z) => z.geloescht) : lebende(m.name)).map((z) => unwrap(z))
    .filter((z) => (!projekt || projektVon(m, z) === projekt) && (!version || z.werte.version === version.id) && zeigbar(m, z, u) && passt(z));
  const sf = m.sortierFeld ?? m.anzeigeFeld, sortiert = [...alle].sort((a, b) => String(a.werte[sf] ?? '').localeCompare(String(b.werte[sf] ?? ''), 'de', { numeric: true }));
  const ab = Math.max(0, Number(n.ab) || 0), felder = n.felder?.length ? n.felder.map((x) => feld(x)!).filter(lesbar) : [...(!projekt && m.projektFeld && m.projektFeld !== 'id' ? [feld(m.projektFeld)!] : []), ...listenfelder(m)];
  return [`${anzahlText(alle.length, m.titel, m.titelMehrzahl)}${version ? `, Version „${objektname(alleModelle().find((x) => x.name === 'version')!, version.werte)}“` : ''}${n.papierkorb ? ' im Papierkorb' : ''}${alle.length > SEITE ? `, hier ${ab + 1} bis ${Math.min(ab + SEITE, alle.length)} (weiter mit ab: ${ab + SEITE})` : ''}`,
    ...sortiert.slice(ab, ab + SEITE).map((z) => zeileText(m, z, felder, u))].join('\n');
}

function suche(text: string, u: Umfang): string {
  const worte = text.toLowerCase().split(/\s+/).filter(Boolean), aus: string[] = [];
  if (!worte.length) return 'Wonach soll ich suchen?';
  let zahl = 0;
  for (const m of alleModelle()) {
    if (!darf(m.name, 'lesen') || NUR_LESEN.has(m.name) || (u.extern && m.kiNurBuero)) continue;
    const felder = m.felder.filter((f) => lesbar(f) && ['text', 'langtext', 'email', 'telefon', 'auswahl', 'datum', 'schlagworte', 'verweis'].includes(f.art));
    for (const z of lebende(m.name)) {
      const r = unwrap(z); if (!zeigbar(m, r, u)) continue;
      const hay = felder.map((f) => anzeige(f, r.werte[f.name])).join(' ').toLowerCase();
      if (!worte.every((w) => hay.includes(w))) continue;
      if (++zahl <= TREFFER) aus.push(zeileText(m, r, listenfelder(m).slice(0, 5), u));
    }
  }
  return zahl ? [`${anzahlText(zahl, 'Treffer', 'Treffer')}${zahl > TREFFER ? `, hier die ersten ${TREFFER} – genauer suchen oder „liste“ nehmen` : ''}`, ...aus].join('\n') : 'Nichts gefunden. (Das Gebäudemodell eines Projekts wird erst durchsucht, wenn es mit „liste“ geholt ist.)';
}

/** Ein Eintrag mit allen Angaben und dem, was auf ihn zeigt. */
function eintrag(kennung: string, u: Umfang): string {
  const o = u.k.ort(kennung), m = o && modellNamens(o.objekt), z = o && sicht[o.objekt]?.[o.id];
  if (!o || !m || !z || !zeigbar(m, z, u)) return `Den Eintrag „${kennung}“ gibt es nicht.`;
  merke(m, z, u);
  const daran = alleModelle().filter((x) => darf(x.name, 'lesen') && !NUR_LESEN.has(x.name)).flatMap((x) => x.felder.filter((f) => f.art === 'verweis' && f.ziel === m.name).map((f) => {
    const l = lebendeMit(x.name, f.name, z.id).filter((y) => zeigbar(x, y, u));
    return l.length ? `${anzahlText(l.length, x.titel, x.titelMehrzahl)} (${x.name}, Feld ${f.name}): ${l.slice(0, 5).map((y) => { merke(x, y, u); return `${u.k.zu(x.name, y.id)} „${objektname(x, y.werte)}“`; }).join(', ')}${l.length > 5 ? ' …' : ''}` : ''; })).filter(Boolean);
  return [`${kennung} ${m.titel} (${m.name}) „${objektname(m, z.werte)}“${z.geloescht ? ' – im Papierkorb' : ''}`,
    ...m.felder.filter(lesbar).map((f) => { const t = wertFuerKi(f, z.werte[f.name], u.k, verweisname); return t ? `${f.name} (${f.titel}): ${t}` : ''; }).filter(Boolean),
    ...m.felder.filter((f) => f.art === 'langtext' && lesbar(f)).map((f) => kiGrundlage(m.name, f.name, z.werte)).filter(Boolean),
    ...(daran.length ? ['Dazu gehören:', ...daran] : [])].join('\n');
}

function felder(name: string): string {
  const m = modellNamens(name); if (!m) return `Das Objekt „${name}“ gibt es nicht oder die Person darf es nicht sehen.`;
  const titel = (x: string) => alleModelle().find((y) => y.name === x)?.titelMehrzahl ?? x;
  return [`${m.name}: ${m.titelMehrzahl}. ${rechteText(m)}${m.projektFeld && m.projektFeld !== 'id' ? ' Gehört zu einem Projekt; ohne Angabe gilt das gewählte.' : ''}${m.versionsBereich ? ' Gehört zu einer Version; die setzt das Bauportal.' : ''}`,
    ...m.felder.filter((f) => lesbar(f) && !(m.versionsBereich && f.name === 'version')).map((f) => feldZeile(f, titel))].join('\n');
}
export const rechteText = (m: ObjektModell): string => (NUR_LESEN.has(m.name) ? 'nur lesen (entsteht aus den Eingaben am Baustein)' : darf(m.name, 'schreiben') ? `anlegen, ändern${darf(m.name, 'loeschen') ? ', löschen' : ''}` : 'nur lesen');

/** Was auf der Seite steht – auch Gerechnetes, das kein Eintrag ist. Für eine KI außerhalb nicht, wo Daten stehen könnten, die sie nicht sehen darf. */
function bildschirm(u: Umfang): string {
  const app = document.querySelector('.platz-mitte') ?? document.querySelector('main'), rechts = document.querySelector('.platz-rechts');
  if (u.extern) {
    if (zustand()!.module.find((m) => m.id === steuerung().ort().app)?.objekte.some((m) => m.kiNurBuero)) return 'Zeiten und Personal sieht nur die KI im Büro. Sag der Person das.';
    // eine Seite über mehrere Projekte kann eines enthalten, das nicht hinaus darf – das lässt sich dem Text nicht ansehen
    if (lebende('projekt').some((p) => externAus(p.id)) && !steuerung().ort().jeProjekt) return 'Diese Seite zeigt mehrere Projekte, darunter vielleicht eines, für das externe KI abgeschaltet ist. Nimm „liste“ oder „eintrag“.';
  }
  if (projektId()) u.projekte.add(projektId()!);
  const t = [app, rechts].map((x) => (x as HTMLElement | null)?.innerText ?? '').join('\n').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return t.length > BILDSCHIRM ? `${t.slice(0, BILDSCHIRM)}\n[Der Rest der Seite ist ausgelassen]` : t || 'Die Seite ist leer.';
}
/** Positionen der Kataloge mit dem Preis von heute – umgerechnet wie überall. */
async function katalog(text: string): Promise<string> {
  const r = await ruf<{ gesamt: number; zeilen: Zeile[] }>(`/api/nachschlagen/katalogposition?suche=${encodeURIComponent(text)}&anzahl=15`), p = projektId() ?? undefined;
  const preis = (z: Zeile, f: string) => geld(katalogPreis(z.werte, f, p), '–');
  return [`${anzahlText(r.gesamt, 'Position', 'Positionen')}${r.gesamt > r.zeilen.length ? `, hier die ersten ${r.zeilen.length}` : ''} (Preise netto, heute: tief · mittel · hoch)`,
    ...r.zeilen.map((z) => `${String(z.werte.code ?? '')} ${String(z.werte.kurz ?? '')} | ${String(z.werte.einheit ?? '')} | ${preis(z, 'ep_von')} · ${preis(z, 'ep_mittel')} · ${preis(z, 'ep_bis')} €`)].join('\n');
}

/** Vorlagen des Bauteil-Baukastens mit ihren Schichten und dem, was je Schicht zu wählen ist – die übliche Wahl steht vorn. */
async function baukasten(text: string): Promise<string> {
  const l = await vorlagenSuchen(text);
  if (!l.length) return 'Im Baukasten nichts gefunden – versuch ein anderes Wort oder die Kostengruppe (353 Boden, 345 Wand, 354 Decke).';
  return [`${anzahlText(l.length, 'Vorlage', 'Vorlagen')}${l.length > VORLAGEN ? `, hier die ersten ${VORLAGEN}` : ''} (je Schicht die Möglichkeiten mit ihrer Nummer, * ist üblich)`,
    ...l.slice(0, VORLAGEN).flatMap(({ werte: w }) => { const d = vorlageLesen(w.aufbau); return [`${String(w.code)} ${String(w.name)} | je ${String(w.einheit)}`,
      ...d.schichten.map((s) => { const ueblich = Math.max(0, s.optionen.findIndex((o) => o.std)); return `  ${s.name}: ${s.optionen.map((o, i) => `${i}${i === ueblich ? '*' : ''} ${optionText(o)}`).join(' | ')}`; })]; })].join('\n');
}
/** Was über die Gebäude eines Projekts gesagt ist, mit Belegstufe – dazu Widersprüche und Lücken. Alles gerechnet, die KI sagt es nur weiter. */
async function haus(kennung: string | undefined, u: Umfang): Promise<string> {
  const ort = kennung ? u.k.ort(kennung) : undefined, projekt = kennung ? (ort?.objekt === 'projekt' ? ort.id : '') : projektId(), m = modellNamens('gebaeude');
  if (!projekt) return kennung ? `„${kennung}“ ist kein Projekt.` : 'Dafür brauche ich ein Projekt („projekt“).';
  if (!m || !modellNamens('angabe') || !modellNamens('beleg')) return 'Das Gebäudemodell darf die Person nicht sehen.';
  await holen(m, projekt);
  const v = geltendeVersion(projekt, 'gebaeudemodell'), haeuser = v ? lebendeMit('gebaeude', 'version', v.id).filter((g) => zeigbar(m, g, u)) : [];
  if (!haeuser.length) return 'Zu diesem Projekt ist noch kein Gebäude angelegt.';
  u.projekte.add(projekt);
  const belege = belegeAusZeilen(lebendeMit('beleg', 'projekt', projekt)), name = (e: string) => (NAME[e] ?? e).replace(/\?$/, '');
  return haeuser.flatMap((g) => {
    const zeilen = eigeneZeilen(lebendeMit('angabe', 'gebaeude', g.id).filter((z) => !z.werte.traeger), belege), gesagt = new Map<string, unknown>();
    // was am Gebäude selbst eingetragen ist, ist auch gesagt
    for (const [feld, eig] of [['geschosszahl', 'geschosszahl'], ['grundflaeche', 'haus_grundflaeche_m2'], ['nachbarn', 'nachbarn'], ['dach_oben', 'dach_oben'], ['dachform', 'dachform']] as const) if (g.werte[feld]) gesagt.set(eig, g.werte[feld]);
    for (const z of zeilen) if (z.werte.zustand !== 'ziel') gesagt.set(String(z.werte.eigenschaft), z.werte.zahl ?? z.werte.wort);
    const wider = widersprueche(zeilen, belege), fehlt = istNeubau(g.werte) ? [] : fehlendeAngaben(gesagt);
    return [`${u.k.zu('gebaeude', g.id)} Gebäude „${objektname(m, g.werte)}“ (was in seinen Feldern steht, zeigt „eintrag“)`, 'Gesagt (Belegstufe A gemessen, B aus Plänen oder Auskunft, C aus Typologien, D geschätzt):',
      ...zeilen.map((z) => { const b = belege.get(String(z.werte.beleg ?? '')), e = String(z.werte.eigenschaft); return `  ${name(e)}: ${wertText(e, z.werte.zahl != null ? Number(z.werte.zahl) : String(z.werte.wort ?? ''))} | ${ZUSTAENDE[String(z.werte.zustand) as Zustand] ?? ''} | ${b ? `${b.stufe}, ${b.quelle}` : 'ohne Beleg'}`; }),
      `Widersprüche: ${wider.length ? wider.map((x) => `${name(x.eigenschaft)} (${ZUSTAENDE[x.zustand]}): ${x.aussagen.map((a, i) => `${wertText(a.eigenschaft, a.wert)} laut ${a.quelle}${i ? '' : ' (damit wird gerechnet)'}`).join(' gegen ')}`).join('; ') : 'keine'}`,
      ...(fehlt.length ? [`Dazu hat noch niemand etwas gesagt: ${fehlt.map(name).join(', ')}. Welche Angabe am meisten bringt, rechnet der Assistent im Gebäudemodell unter „Rückfragen“.`] : [])];
  }).join('\n');
}
/** Der Bauzeitenplan mit gerechneten Terminen – an den Leistungen selbst stehen nur Dauer und Vorgaben. */
function termine(kennung: string | undefined, u: Umfang): string {
  const ort = kennung ? u.k.ort(kennung) : undefined, projekt = kennung ? (ort?.objekt === 'projekt' ? ort.id : '') : projektId();
  if (!projekt) return kennung ? `„${kennung}“ ist kein Projekt.` : 'Dafür brauche ich ein Projekt („projekt“).';
  const m = modellNamens('vorgang'), v = aktuelleVersion(projekt);
  if (!m) return 'Den Bauzeitenplan darf die Person nicht sehen.';
  if (!v || !zeigbar(m, v, u)) return 'Dieses Projekt hat keinen Bauzeitenplan.';
  u.projekte.add(projekt);
  const p = planDerVersion(v.id), k = (id: string) => u.k.zu('vorgang', id), land = BUNDESLAENDER.find((x) => x.wert === bundeslandVon(projekt))?.titel;
  if (!p.zeilen.length) return 'Der Bauzeitenplan ist noch leer.';
  const frei = lebendeMit('freier_tag', 'version', v.id).map((f) => `${u.k.zu('freier_tag', f.id)} ${String(f.werte.name)} ${String(f.werte.von)} bis ${String(f.werte.bis || f.werte.von)}`);
  return [`Bauzeitenplan „${String(v.werte.name)}“: ${anzahlText(p.zeilen.length, 'Leistung', 'Leistungen')}, fertig am ${p.erg.endeDatum}${land ? `, Baustelle in ${land}` : ''}`, `Freie Tage im Plan: ${frei.join(', ') || 'nur Wochenenden und Feiertage'}`,
    ...p.zeilen.map((z) => { const t = z.termin, nach = p.links.filter((l) => l.nach === z.id).map((l) => k(l.von)); return `${k(z.id)} ${'  '.repeat(z.ebene)}${z.name} | ${t.anfang} bis ${t.ende}${t.gruppe ? ' | Gruppe' : ` | ${anzahlText(z.dauer, 'Arbeitstag', 'Arbeitstage')}${z.gewerk ? ` | ${z.gewerk}` : ''}${z.fortschritt ? ` | ${z.fortschritt} % fertig` : ''}${t.kritisch ? ' | kritisch' : ` | ${t.puffer} Tage Luft`}`}${nach.length ? ` | nach ${nach.join(', ')}` : ''}`; })].join('\n');
}

/** Im Internet suchen: Hinaus geht nur die Frage; steht ein Name darin, lehnt der KI-Ausgang ab, und die KI fragt ohne ihn. */
async function netz(frage: string, u: Umfang): Promise<string> {
  // die KI im Büro kann nicht ins Internet: dann sucht eine von außerhalb – sie bekommt nur diese eine Frage, nichts aus dem Gespräch
  const gesperrt = [...u.projekte].find(externAus), a = kiFuersNetz(gesperrt);
  if (!a) return gesperrt ? 'Für ein Projekt aus diesem Gespräch ist externe KI abgeschaltet, deshalb gibt es hier keine Netzrecherche. Sag der Person das.' : 'Ins Internet kann nur eine KI außerhalb des Büros, und die ist nicht eingerichtet. Sag der Person das.';
  const r = await kiFrage('netz', frage, { projekte: [...u.projekte], anbindung: a.id });
  u.euro(r.euro);
  if (r.quellen?.length) u.netz({ quellen: r.quellen, vorschlaege: r.vorschlaege, am: heuteIso() });
  return [`Netzrecherche vom ${datumText(heuteIso())}: ${r.vorschlag}`, ...(r.quellen ?? []).map((q) => `Quelle: ${q.titel} (${q.url})`), ...(r.quellen?.length ? [] : ['Dazu gibt es keine Quelle – sag das der Person.'])].join('\n');
}

/** Ein Wunsch der KI → Text. Geht etwas nicht, steht das als Satz da: Die KI versucht es dann anders. */
export async function nachsehen(n: Nachsehen, u: Umfang): Promise<string> {
  try {
    switch (n.art) {
      case 'suche': return suche(String(n.text ?? ''), u);
      case 'liste': return await liste(n, u);
      case 'eintrag': return eintrag(String(n.eintrag ?? ''), u);
      case 'felder': return felder(String(n.objekt ?? ''));
      case 'bildschirm': return bildschirm(u);
      case 'katalog': return await katalog(String(n.text ?? ''));
      case 'baukasten': return await baukasten(String(n.text ?? ''));
      case 'termine': return termine(n.projekt ? String(n.projekt) : undefined, u);
      case 'haus': return await haus(n.projekt ? String(n.projekt) : undefined, u);
      case 'netz': return await netz(String(n.frage ?? ''), u);
    }
  } catch (e) { return `Das ging nicht: ${(e as Error).message}`; }
}
/** Was gerade nachgesehen wird, für die Person. */
export function nachsehenText(n: Nachsehen): string {
  const titel = (x: string) => modellNamens(x)?.titelMehrzahl ?? x;
  switch (n.art) { case 'suche': return `sucht „${n.text}“`; case 'liste': return `sieht nach: ${titel(n.objekt)}`; case 'eintrag': return 'sieht sich einen Eintrag an'; case 'felder': return `sieht nach, was zu „${titel(n.objekt)}“ gehört`;
    case 'bildschirm': return 'liest die Seite'; case 'katalog': return `sucht im Katalog „${n.text}“`; case 'baukasten': return `sucht im Baukasten „${n.text}“`; case 'termine': return 'sieht sich den Bauzeitenplan an'; case 'haus': return 'sieht sich das Gebäude an'; case 'netz': return `sucht im Internet: „${n.frage}“`; }
}
