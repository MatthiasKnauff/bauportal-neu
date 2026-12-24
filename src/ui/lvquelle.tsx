// LV aus einer Quelle speisen – ein Baustein für die Fenster- & Türliste und das Gebäudemodell: neue Zeilen an ihre Stelle,
// geänderte Mengen und Texte anpassen, weggefallene auf Menge 0, dann nummerieren. Die Rechnung steht in module/ava/lvplan.ts.
// Über dem LV zeigt die Leiste, welche Quellen es speisen und ob es auf ihrem Stand ist.
import type { Meldung } from './baukasten/meldesymbol';
import { einVorgang, type Vorlage, type Zeile } from '../kern/befehl';
import { naechsteLaufnummer, type Werte } from '../kern/modell';
import { abgleichen, quelleVon, teilplan, type Abgleich, type LvZeilePlan } from '../module/ava/lvplan';
import { zeilenBefehle } from '../module/ava/lvzeilen';
import { MODELL, bauteileInsLv, modellCodes, gliederungLesen } from '../module/ava/modellplan';
import { oeffnungenVon, type Oeffnungen } from '../module/ava/uebermessung';
import { postenAus } from '../module/baukosten/rechnen';
import { mengenstufe, modellsicht } from './gebaeudeeingabe';
import { positionenGeholt, positionenZu } from './positionen';
import { katalogPreis } from './umrechnung';
import { gattungVon, insLvArt, quellenId, tuerenInsLv, type Gattung } from '../module/ava/tueren';
import type { Gebaeudedaten } from '../module/ava/fensterzubehoer';
import { nachherDa } from '../module/gebaeudewissen/aussagen';
import { traufhoehe } from '../module/gebaeudemodell/schaetzung';
import { geltendeVersion, gueltigeVersion } from './projekt';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { lvVersandt } from './avadaten';
import { darf, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
/** Warum ein LV nicht mehr geändert wird – nach seinem Stand (Wunsch 07.12.2026: nicht immer „vergeben“) */
const GESPERRT_WEIL: Record<string, string> = { vergeben: 'Das LV ist vergeben', abgerechnet: 'Das LV ist abgerechnet', aufgehoben: 'Die Ausschreibung ist aufgehoben' };
/** Darf eine Quelle (Liste, Gebäudemodell, Element) das LV noch ändern? Wie beim Bearbeiten im LV: bis zur Vergabe – auch versandt, dann als
 *  Nachfrage an die Bieter:innen (Wunsch 11.12.2026: Fenster und ihr Zubehör in ein schon versandtes, noch nicht vergebenes LV). */
export const lvOffen = (lv: Zeile): boolean => !GESPERRT_WEIL[String(lv.werte.status ?? 'bearbeitung')];

/** Eine Quelle: `teil` – das LV gleicht nur ab, was es von ihr übernommen hat (das Modell geht auf mehrere LVs). */
/** `bereit`: alles Nötige ist geholt (z. B. die Positionen der Aufbauten aus dem Baukasten) – vorher wird nicht abgeglichen. */
export interface LvQuelle { id: string; titel: string; plan: (lv?: Zeile) => LvZeilePlan[];   // lv: für dessen Gliederung (Gebäudemodell, Kostenermittlung)
  teil?: boolean; bereit?: () => boolean }

export const positionenVon = (lv: string) => lebendeMit('lv_position', 'lv', lv).filter((z) => !z.werte.nachtrag);

/** Die gewählte (sonst gültige, sonst erste) Version des Gebäudemodells. */
export function modellVersion(projekt: string): Zeile | undefined {
  return geltendeVersion(projekt, 'gebaeudemodell');
}
/** Die Version, der LVs und Fensterlisten folgen: die gültige – auch wenn man im Gebäudemodell gerade eine andere ansieht. */
export const lvVersion = (projekt: string): Zeile | undefined => gueltigeVersion(projekt, 'gebaeudemodell');
/** Bauteile der gewählten (sonst gültigen) Version des Gebäudemodells. */
export function modellBauteile(projekt: string, version = modellVersion(projekt)): Zeile[] {
  return lebende('bauteil').filter((b) => b.werte.projekt === projekt && (!version || b.werte.version === version.id));
}
/** … davon, was nach der Maßnahme dasteht, jedes Bauteil einmal (ohne Abbruch; die gedämmte Wand statt der ungedämmten daneben) – für alles,
 *  was Flächen und Aufbauten des fertigen Hauses braucht: Wärmeschutz, Dauern im Terminplan, Fensterliste. */
export function bauteileNachher(version: string | undefined): Zeile[] {
  return version ? nachherDa(lebendeMit('bauteil', 'version', version), lebendeMit('beziehung', 'version', version).filter((z) => z.werte.art === 'ersetzt')) : [];
}
/** Bauteile und Leistungen der gewählten (sonst gültigen) Version – was Kosten und Ausschreibung aus dem Gebäudemodell lesen. */
export function modellPosten(projekt: string, version = modellVersion(projekt)): Zeile[] {
  const leistungen = lebende('leistung').filter((l) => l.werte.projekt === projekt && (!version || l.werte.version === version.id));
  return postenAus(modellBauteile(projekt, version), leistungen);
}
/** Die Öffnungen in den Wänden dieser Posten – für das Übermessen nach VOB/C im LV. */
export function modellOeffnungen(projekt: string, posten: Zeile[], version = modellVersion(projekt)): Map<string, Oeffnungen> {
  const v = version?.id ?? '', m = modellsicht(v);
  return oeffnungenVon(posten, lebendeMit('bauteil', 'version', v), lebendeMit('beziehung', 'version', v).filter((z) => z.werte.art === 'ersetzt'), m.alle('raum').map((r) => ({ ...r, teile: m.raumTeile(r.id) })));
}
export const modellQuelle = (projekt: string): LvQuelle => ({
  id: MODELL, titel: 'dem Gebäudemodell', teil: true,
  plan: (lv) => {
    const v = lvVersion(projekt), b = modellPosten(projekt, v), a = sicht.aufbau ?? {}, s = lebende('aufbau_schicht');
    // Schätzpreis je Position nach ihrer Nummer – derselbe wie in den Baukosten (24.12.2026: vorher nach ähnlichem Text gesucht, obwohl die Nummer feststeht)
    return bauteileInsLv(b, a, s, sicht.kostengruppe ?? {}, positionenZu(modellCodes(b, a, s)), (w) => katalogPreis(w, 'ep_mittel', projekt), gliederungLesen(lv?.werte.kosten_gliederung), modellOeffnungen(projekt, b, v), mengenstufe);
  },
  bereit: () => positionenGeholt(modellCodes(modellPosten(projekt, lvVersion(projekt)), sicht.aufbau ?? {}, lebende('aufbau_schicht'))),
});
/** Was die Fensterliste vom Gebäude braucht: die Traufhöhe aus der Version des Gebäudemodells (höchstes Gebäude). */
export function gebaeudedaten(projekt: string): Gebaeudedaten {
  const v = lvVersion(projekt), inV = (z: Zeile) => z.werte.projekt === projekt && (!v || z.werte.version === v.id);
  const th = lebende('gebaeude').filter(inV).map((g) => traufhoehe(lebende('geschoss').filter((x) => inV(x) && x.werte.gebaeude === g.id)
    .map((x) => ({ ebene: Number(x.werte.ebene ?? 0), hoehe: Number(x.werte.hoehe) || 0 })), Number(g.werte.geschosszahl) || null)).filter((x): x is number => x !== null);
  return { traufhoehe: th.length ? Math.max(...th) : null };
}
/** Fenster bzw. Türen einer Liste als Quelle (getrennt, Entscheidung 07.12.2026). */
export const tuerQuelle = (liste: Zeile, g: Gattung): LvQuelle => ({
  id: quellenId(liste.id, g), titel: `${g === 'fenster' ? 'den Fenstern' : 'den Türen'} der ${String(liste.werte.name ?? 'Liste')}`,
  // ohne die Elemente, die direkt an einer LV-Position hängen (Knopf „Fenster“/„Tür“ an der Position): die haben ihre Position schon
  plan: () => tuerPlan(liste, g),
});
/** Der Plan einer Liste fürs LV. ersatz: Werte einzelner Elemente, als wären sie schon geändert (Rückfluss aus dem LV-Text – der Plan danach). */
export function tuerPlan(liste: Zeile, g: Gattung, ersatz?: Map<string, Zeile['werte']>): LvZeilePlan[] {
  const direkt = direktElemente(), mit = (z: Zeile) => (ersatz?.has(z.id) ? { ...z, werte: ersatz.get(z.id)! } : z);
  return tuerenInsLv(lebende('tuer').map(mit).filter((z) => z.werte.liste === liste.id && gattungVon(z.werte) === g && !direkt.has(z.id) && z.werte.nicht_ins_lv !== true), quellenId(liste.id, g), insLvArt(sicht.tuerliste?.[liste.id]?.werte ?? liste.werte, gebaeudedaten(String(liste.werte.projekt ?? ''))));
}
/** Schlüssel einer Position, die direkt für ein Element steht: „<Element>#<Gattung>|element“ – quelleVon ist dann „<Element>#<Gattung>“. */
/** Kostengruppe und Leistungsbereich einer neuen Zeile, wo die Quelle sie eindeutig kennt (Fenster 334 …, Wunsch 10.12.2026): KG nur, wenn das LV selbst keine hat
 *  (sonst gilt die des LV) und es die Kostengruppe genau einmal gibt; dazu dieselbe Nummer für die HOAI (DIN 276-1 2008). */
export function kgWerte(z: { kg?: string; gewerkWort?: string }, lv: Zeile): Werte {
  const aus: Werte = {};
  if (z.kg && !lv.werte.kostengruppe) {
    const k = lebende('kostengruppe').filter((x) => String(x.werte.nummer ?? '').trim() === z.kg);
    Object.assign(aus, k.length === 1 ? { kostengruppe: k[0]!.id } : {}, { kg_2008: z.kg });
  }
  // Leistungsbereich nur, wenn das LV keinen hat und genau ein Gewerk zum Stichwort passt (z. B. „Fenster“) – sonst lieber leer
  if (z.gewerkWort && !lv.werte.gewerk) {
    const g = lebende('gewerk').filter((x) => String(x.werte.name ?? '').toLowerCase().includes(z.gewerkWort!));
    if (g.length === 1) aus.leistungsbereich = g[0]!.id;
  }
  return aus;
}
export const direktSchluessel = (element: string, g: Gattung) => `${quellenId(element, g)}|element`;
/** Die Elemente, die direkt an einer lebenden LV-Position hängen. */
export const direktElemente = (): Set<string> => new Set(lebende('lv_position').filter((p) => String(p.werte.quelle ?? '').endsWith('|element')).map((p) => String(p.werte.quelle).split('#')[0]!));
/** Die Planzeile eines direkt angehängten Elements: Text und Ansicht wie in der ausführlichen Textform der Liste. */
export function direktPlan(element: { id: string; werte: Zeile['werte'] }, g: Gattung): LvZeilePlan | undefined {
  return direktZeilen(element, g)[0];
}
/** Alle Planzeilen eines direkt angehängten Elements: zuerst die Position selbst, dahinter sein Zubehör (Fensterbank, Rollladen …) als eigene
 *  Positionen – wie aus der Liste (Fehler 11.12.2026: am Element eingeschaltetes Zubehör erschien im LV nirgends). Das Zubehör kommt aus
 *  der Vorbemerkung der Liste, in der das Element steht. */
export function direktZeilen(element: { id: string; werte: Zeile['werte'] }, g: Gattung): LvZeilePlan[] {
  const liste = sicht.tuerliste?.[String(element.werte.liste ?? '')]?.werte ?? {};
  const art = { ...insLvArt(liste, gebaeudedaten(String(element.werte.projekt ?? liste.projekt ?? ''))), lang: true, dinTrennen: true, obertitel: undefined };
  const z = tuerenInsLv([element], quellenId(element.id, g), art).filter((x) => x.art === 'normal');
  return z.map((x, i) => (i === 0 ? { ...x, schluessel: direktSchluessel(element.id, g) } : x));
}
/** Alle Quellen, die ein LV des Projekts speisen können. */
export const quellenVon = (projekt: string): LvQuelle[] => [modellQuelle(projekt), ...lebendeMit('tuerliste', 'projekt', projekt).flatMap((l) => [tuerQuelle(l, 'fenster'), tuerQuelle(l, 'tuer')])];

const planFuer = (lv: Zeile, q: LvQuelle, gewaehlt?: Set<string>) => (q.teil ? teilplan(q.plan(lv), positionenVon(lv.id), q.id, gewaehlt) : q.plan(lv));
export const lvAbgleich = (lv: Zeile, q: LvQuelle, gewaehlt?: Set<string>): Abgleich => abgleichen(planFuer(lv, q, gewaehlt), positionenVon(lv.id), q.id);

/** Ein neues LV (noch nicht angelegt – der Befehl läuft mit dem Abgleich in einem Vorgang). */
export function neuesLv(projekt: string, name: string): Zeile {
  // die nächste freie Nummer (wie bisher, nicht „Anzahl + 1“ – das ergab doppelte; doppelte lehnt der Server ab)
  const nr = naechsteLaufnummer(lebendeMit('lv', 'projekt', projekt).map((l) => l.werte.nummer));
  return { id: neueKennung(), werte: { projekt, nummer: nr, name, status: 'bearbeitung' } } as unknown as Zeile;
}

export const lvName = (lv: Zeile) => [lv.werte.nummer, lv.werte.name].filter(Boolean).join(' · ');

/** Ein LV auf den Stand der Quelle bringen (mit `gewaehlt` kommen diese Zeilen dazu) – nur, solange es nicht versandt ist (danach: Nachtrag).
 *  `davor`: Befehle, die im selben Vorgang vorher laufen (z. B. das neue LV anlegen). */
export function lvAbgleichen(lv: Zeile, q: LvQuelle, gewaehlt?: Set<string>, davor: Vorlage[] = []): boolean {
  if (!lvOffen(lv)) { hinweis(`${GESPERRT_WEIL[String(lv.werte.status)]} – Änderungen gehen jetzt über einen Nachtrag.`, { art: 'fehler' }); return false; }
  if (q.bereit && !q.bereit()) { hinweis('Die Positionen aus der Positionsdatenbank werden noch geholt – bitte gleich noch einmal.'); return false; }
  const { abgleich: a, befehle: b } = lvAbgleichBefehle(lv, q, gewaehlt);
  if (!b.length && !davor.length) { hinweis(`Das LV ist schon auf dem Stand ${q.titel}.`); return false; }
  ausfuehrenMehrere(einVorgang([...davor, ...b], neueKennung), `LV an ${q.titel} angleichen`);
  const pos = a.neu.filter((z) => z.art === 'normal').length;
  hinweis(`LV ${lvName(lv)}: ${pos} ${pos === 1 ? 'Position' : 'Positionen'} neu, ${a.aendern.length} angepasst${a.null.length ? `, ${a.null.length} auf Menge 0 (nicht mehr in ${q.titel})` : ''}.`);
  return true;
}

/** Die Befehle, die ein LV auf den Stand der Quelle bringen (mit `gewaehlt` kommen diese Zeilen dazu) – zum Bündeln mehrerer LVs in einem Schritt.
 *  loeschen: diese Positionen hat die Quelle nicht mehr – gelöscht statt auf Menge 0 gesetzt (Zubehör am Element, Wunsch 11.12.2026). Aus dem Gebäudemodell
 *  kommen hier nur neue Zeilen: Was schon im LV steht, folgt dem Modell (lvfolge.tsx). */
export function lvAbgleichBefehle(lv: Zeile, q: LvQuelle, gewaehlt?: Set<string>, loeschen: string[] = []): { abgleich: Abgleich; befehle: Vorlage[] } {
  const a = lvAbgleich(lv, q, gewaehlt), abgleich = q.id === MODELL ? { ...a, aendern: [], null: [] } : a, weg = new Set(loeschen), versandt = lvVersandt(lv);
  const aendern = new Map(abgleich.aendern.map((x) => [x.id, { ...x.werte }])); for (const id of abgleich.null) if (!weg.has(id)) aendern.set(id, { ...aendern.get(id), menge: 0 });
  return { abgleich, befehle: zeilenBefehle(lv, positionenVon(lv.id), { neu: abgleich.neu, aendern: [...aendern].map(([id, werte]) => ({ id, werte })), loeschen, neueKennung,
    ...(q.id === MODELL && versandt ? { nummernFest: true } : {}), dazu: (z) => ({ ...kgWerte(z, lv), ...(q.id === MODELL && versandt ? { ergaenzung: true } : {}) }) }) };
}

/** Wie viele Änderungen der Quelle noch nicht im LV sind. */
export function offenIm(lv: Zeile, q: LvQuelle): number { const a = lvAbgleich(lv, q); return a.neu.length + a.aendern.length + a.null.length; }

/** Meldungen zu den Fenster- und Türlisten eines LV (fürs Meldesymbol im Tabellenkopf, 09.12.2026): nur, wo Änderungen der Quelle noch nicht im LV
 *  stehen – „auf dem Stand“ ist keine Meldung. Zum Gebäudemodell steht es im Band über dem LV (lvfolge.tsx). */
export function quellenMeldungen(lv: Zeile): Meldung[] {
  const da = new Set(positionenVon(lv.id).map(quelleVon).filter(Boolean));
  const darfAbgleichen = darf('lv_position', 'schreiben') && lvOffen(lv);
  return quellenVon(String(lv.werte.projekt)).filter((q) => q.id !== MODELL && da.has(q.id)).map((q) => ({ q, offen: offenIm(lv, q) })).filter((s) => s.offen)
    .map((s) => ({ titel: `Aus ${s.q.titel}`, text: `${s.offen} ${s.offen === 1 ? 'Änderung' : 'Änderungen'} noch nicht im LV`, ...(darfAbgleichen ? { knopf: { titel: 'Abgleichen', tun: () => { lvAbgleichen(lv, s.q); } } } : {}) }));
}
