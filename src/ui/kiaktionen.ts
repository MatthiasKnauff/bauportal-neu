// KI-Gespräch: Aktionen, die kein einzelner Eintrag sind (28.11.2026 als „Bauportal per Text steuern“, seit 29.12.2026 Teil des Gesprächs) –
// die Stellschrauben, die es im Bauportal sowieso gibt: Benachrichtigungen, Mails an mich, Mail-Entwurf, neue Version, Rückgängig, KI aus.
// Was ein Eintrag ist, legt die KI über das Modell an (ui/kivorschlag.ts) – dafür steht hier nichts.
import { ZUTUN_REGELN } from '../module/post/zutun';
import { datumText } from '../kern/datum';
import { kennungenLesen, namenText, type Kennungen } from '../kern/kigespraech';
import type { Vorlage } from '../kern/befehl';
import { optionText, standardWahl, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { RAUMFLAECHEN, raumFlaeche } from '../module/gebaeudemodell/raumbuch';
import type { Zustand } from '../module/gebaeudewissen/aussagen';
import { mengeText } from '../kern/werttext';
import { aufbauAusVorlage } from './baukastenwahl';
import { vorlagenSuchen } from './raumhinzu';
import { eigeneRegelSetzen } from './allesoffen';
import { kiModusSetzen } from './baukasten/kistand';
import { neueVersionOeffnen } from './baukasten/versionen';
import { mailSchreiben } from './versand';
import { regelnSichtbar } from './regeln';
import { ausfuehren, lebende, lebendeMit, letzteSchritte, rueckgaengigBis, sicht, verweisname } from './unterbau/abgleich';
import { darf, kontoSetzen, neueKennung } from './unterbau/api';
import type { Seite } from './suche';
import type { Steuerung } from './kisteuerung';

type Angaben = Record<string, unknown>;
export interface Aktion { id: string; /** für die Person, in der Vorschau */ titel: string; /** für die KI */ was: string; angaben: string;
  /** prüft die Angaben und sagt, was geschehen wird – oder wirft mit einem Satz für die KI */
  bereit: (a: Angaben, s: Steuerung, k: Kennungen) => Bereit | Promise<Bereit> }
/** Was geschehen wird: etwas tun – oder Einträge, die für einen Zustand des Gebäudes gelten (sie gehen als ein Schritt ins Protokoll). */
interface Bereit { bild: { feld: string; neu: string }[]; tun?: () => Promise<string> | string; eintraege?: Paket }
export interface Paket { befehle: Vorlage[]; zustand: Zustand; projekt: string }

const text = (w: unknown) => String(w ?? '').trim();
const an = (a: Angaben) => a.an !== false && a.an !== 'false';
export const kennungSeite = (s: Seite) => `${s.modul}.${s.ansicht}${s.stelle ? `#${s.stelle}` : ''}`;
export const seiteVon = (kennung: unknown, s: Steuerung): Seite => { const x = s.seiten().find((y) => kennungSeite(y) === text(kennung)); if (!x) throw new Error(`Die Seite „${text(kennung)}“ gibt es nicht`); return x; };
/** Kennung aus den Angaben → Eintrag dieses Objekts (leer: keiner). */
const eintrag = (w: unknown, objekt: string, k: Kennungen): string => { if (!text(w)) return ''; const o = k.ort(w); if (o?.objekt !== objekt) throw new Error(`„${text(w)}“ ist kein Eintrag von ${objekt}`); return o.id; };

/** Welche Vorlagen des Baukastens zu welcher Raumfläche passen (Kostengruppe; ein Anstrich ist an Wand und Decke derselbe). */
const PASST: Record<string, RegExp> = { boden: /^353/, wand: /^(345|336)/, wand_rest: /^(345|336)/, decke: /^(354|345)/ };
const raumname = (r: { werte: Record<string, unknown> }) => { const g = verweisname('geschoss', String(r.werte.geschoss ?? '')); return `${String(r.werte.name ?? 'Raum')}${g ? ` (${g})` : ''}`; };
/** Boden, Wand oder Decke vieler Räume aus einer Vorlage des Baukastens – dieselben Einträge wie „Hinzufügen“ in „Nach Raum“. */
async function raumflaeche(a: Angaben, k: Kennungen): Promise<Bereit> {
  const flaeche = RAUMFLAECHEN.find((x) => x.teil === text(a.flaeche)); if (!flaeche) throw new Error(`„flaeche“ ist eins aus ${RAUMFLAECHEN.map((x) => x.teil).join(', ')}`);
  if (!darf('raum', 'schreiben') || !darf('aufbau', 'schreiben')) throw new Error('Das Gebäudemodell darf die Person nicht ändern');
  const raeume = kennungenLesen(a.raeume).map((x) => { const r = sicht.raum?.[eintrag(x, 'raum', k)]; if (!r || r.geloescht) throw new Error(`Den Raum „${x}“ gibt es nicht`); return r; });
  if (!raeume.length) throw new Error('Nenn unter „raeume“ die Kennungen der Räume');
  const version = raeume[0]!.werte.version, projekt = String(raeume[0]!.werte.projekt ?? ''); if (raeume.some((r) => r.werte.version !== version)) throw new Error('Alle Räume müssen zu einer Version des Gebäudemodells gehören');
  if (flaeche.teil === 'wand_rest') { const ohne = raeume.filter((r) => raumFlaeche(r.werte, 'wand_rest') === 0); if (ohne.length) throw new Error(`Eine übrige Wand gibt es nur über Fliesen, nicht in: ${namenText(ohne.map(raumname))}`); }
  const code = text(a.vorlage), v = (code ? await vorlagenSuchen(code) : []).find((x) => x.werte.code === code)?.werte;
  if (!v) throw new Error(`Die Vorlage „${code}“ gibt es im Baukasten nicht – sieh mit „baukasten“ nach`);
  if (!PASST[flaeche.teil]!.test(code) || !/^m(²|2)$/.test(String(v.einheit))) throw new Error(`Die Vorlage ${code} „${String(v.name)}“ passt nicht zur Fläche „${flaeche.teil}“`);
  const d = vorlageLesen(v.aufbau), wahl = standardWahl(d);
  for (const [name, nr] of Object.entries((a.schichten ?? {}) as Record<string, unknown>)) {
    const i = d.schichten.findIndex((s) => s.name.toLowerCase() === name.toLowerCase()); if (i < 0) throw new Error(`Die Vorlage ${code} hat keine Schicht „${name}“, nur ${d.schichten.map((s) => s.name).join(', ')}`);
    if (!d.schichten[i]!.optionen[Number(nr)] || text(nr) === '') throw new Error(`Für „${name}“ gibt es die Möglichkeit ${text(nr) || '(leer)'} nicht – nenn ihre Nummer`);
    wahl[i] = Number(nr);
  }
  const zustand: Zustand = text(a.zustand) === 'bestand' ? 'bestand' : 'ziel', bau = aufbauAusVorlage({ projekt, version: version ?? null }, v, d, wahl, flaeche.art);
  const dabei = new Set(raeume.map((r) => r.id)), uebrig = lebendeMit('raum', 'version', version).filter((r) => !dabei.has(r.id)), groessen = raeume.map((r) => raumFlaeche(r.werte, flaeche.teil)), summe = groessen.reduce<number>((s, x) => s + (x ?? 0), 0), ohneMass = groessen.filter((x) => x === null).length;
  return { bild: [{ feld: 'Aufbau', neu: `${code} ${String(v.name)}` }, ...d.schichten.map((s, i) => ({ feld: s.name, neu: optionText(s.optionen[wahl[i]!]!) })), { feld: 'Gilt für', neu: zustand === 'bestand' ? 'Bestand heute' : 'Geplant' },
    { feld: raeume.length === 1 ? 'Raum' : `${raeume.length} Räume`, neu: namenText(raeume.map(raumname), 40) }, ...(uebrig.length ? [{ feld: 'Bleibt, wie es ist', neu: namenText(uebrig.map(raumname), 40) }] : []),
    ...(summe ? [{ feld: 'Fläche zusammen', neu: `${mengeText(summe)} m²${ohneMass ? `, ${ohneMass === 1 ? 'ein Raum' : `${ohneMass} Räume`} ohne Maße` : ''}` }] : [])],
    eintraege: { zustand, projekt, befehle: [...bau.befehle, ...raeume.map((r): Vorlage => ({ objekt: 'raum', art: 'aendern', objektId: r.id, werte: { [flaeche.teil]: bau.id } }))] } };
}

export const AKTIONEN: Aktion[] = [
  { id: 'raumflaeche', titel: 'Räume neu ausstatten', was: 'Boden, Wand oder Decke vieler Räume auf einmal aus einer Vorlage des Baukastens planen (Parkett, Fliesen, Anstrich …); Räume, die du nicht nennst, bleiben, wie sie sind', angaben: 'flaeche: boden, wand, wand_rest (über den Fliesen) oder decke; vorlage: Nummer der Vorlage aus „baukasten“, z. B. "353.02"; schichten: {"Name der Schicht": Nummer der Möglichkeit}, nur was vom Üblichen abweicht; raeume: Kennungen der Räume; zustand: geplant (ohne Angabe) oder bestand',
    bereit: (a, _s, k) => raumflaeche(a, k) },
  { id: 'meldungen', titel: 'Benachrichtigungen umstellen', was: 'meine Benachrichtigungen aus „Alles offen“ an- oder abschalten – alle, eine Regel oder nur für ein Projekt', angaben: 'an: true oder false; regel: Kennung aus der Liste der Regeln (leer: alle); projekt: Kennung eines Projekts (leer: überall)',
    bereit: (a, _s, k) => {
      const projekt = eintrag(a.projekt, 'projekt', k), regel = text(a.regel), ja = an(a);
      if (projekt) {
        if (!darf('zutun_projekt', 'schreiben')) throw new Error('Benachrichtigungen je Projekt stellt die Büro- oder Teamleitung ein');
        return { bild: [{ feld: `Benachrichtigungen in ${verweisname('projekt', projekt)}`, neu: ja ? 'wie eingestellt' : 'aus' }], tun: () => {
          const z = lebende('zutun_projekt').find((x) => x.werte.projekt === projekt), stufe = ja ? '' : 'aus';
          if (z) ausfuehren({ objekt: 'zutun_projekt', art: 'aendern', objektId: z.id, werte: { stufe } }, 'Benachrichtigungen im Projekt');
          else ausfuehren({ objekt: 'zutun_projekt', art: 'anlegen', objektId: neueKennung(), werte: { projekt, stufe } }, 'Benachrichtigungen im Projekt');
          return 'Benachrichtigungen im Projekt umgestellt.'; } };
      }
      const regeln = regel ? ZUTUN_REGELN.filter((r) => r.key === regel) : regelnSichtbar('ich');
      if (!regeln.length) throw new Error('Diese Regel gibt es nicht');
      return { bild: [{ feld: regel ? regeln[0]!.titel : `Alle ${regeln.length} Regeln für dich`, neu: ja ? 'wie im Büro' : 'aus' }], tun: () => {
        for (const r of regeln) eigeneRegelSetzen(r.key, { wie: ja ? '' : 'aus' }, ja ? 'Benachrichtigung an' : 'Benachrichtigung aus');
        return regel ? `„${regeln[0]!.titel}“ für dich ${ja ? 'wieder wie im Büro' : 'aus'}.` : `Alle ${regeln.length} Regeln für dich ${ja ? 'wieder wie im Büro' : 'aus'}.`; } };
    } },
  { id: 'mails', titel: 'Mails an dich umstellen', was: 'Benachrichtigungen per Mail an mich an- oder abschalten, abschalten auch bis zu einem Datum', angaben: 'an: true oder false; bis: Datum JJJJ-MM-TT (nur beim Abschalten, leer: bis auf Weiteres)',
    bereit: (a) => { const ja = an(a), bis = text(a.bis); if (bis && !/^\d{4}-\d{2}-\d{2}$/.test(bis)) throw new Error('„bis“ ist kein Datum JJJJ-MM-TT');
      return { bild: [{ feld: 'Mails an dich', neu: ja ? 'an' : `aus${bis ? ` bis ${datumText(bis)}` : ''}` }], tun: async () => {
        await kontoSetzen('mails', ja ? '' : 'aus'); await kontoSetzen('mails_bis', ja ? '' : bis);
        return ja ? 'Mails an dich wieder an.' : `Mails an dich aus${bis ? ` bis ${datumText(bis)}` : ''}.`; } }; } },
  // öffnet das Mail-Fenster mit Empfänger:innen, Betreff und Text – verschickt wird dort, nach dem Blick aus dem Büro (06.12.2026)
  { id: 'mail', titel: 'Mail-Entwurf öffnen', was: 'eine Mail an Kontakte entwerfen (das Mail-Fenster öffnet sich, verschickt wird dort von Hand)', angaben: 'an: Kennungen der Kontakte mit Komma; betreff: kurz; text: die Mail in ganzen Sätzen, freundlich und sachlich, ohne Grußformel mit Namen; projekt: Kennung eines Projekts (leer: ohne)',
    bereit: (a, _s, k) => { const ids = (Array.isArray(a.an) ? a.an : text(a.an).split(/\s*[,;]\s*/)).filter((x) => text(x)).map((x) => eintrag(x, 'kontakt', k)), projekt = eintrag(a.projekt, 'projekt', k) || undefined;
      return { bild: [{ feld: 'An', neu: ids.map((i) => verweisname('kontakt', i)).join(', ') || 'im Fenster wählen' }, { feld: 'Betreff', neu: text(a.betreff) }, { feld: 'Text', neu: text(a.text) }],
        tun: () => { mailSchreiben({ titel: 'Mail aus dem Gespräch', projekt, ids, betreff: text(a.betreff), text: text(a.text) }); return 'Der Entwurf ist offen. Verschickt wird er dort von dir.'; } }; } },
  { id: 'version', titel: 'Neue Version anlegen', was: 'eine neue Version anlegen (Gebäudemodell, Bauzeitenplan, Baukosten) – öffnet die Seite und das Fenster „Neue Version“', angaben: 'seite: Kennung einer Seite der App',
    bereit: (a, s) => { const x = seiteVon(a.seite, s); return { bild: [{ feld: x.titel, neu: 'Fenster „Neue Version“ öffnen' }], tun: () => { neueVersionOeffnen(x.modul); s.onSeite(x); return `${x.titel}: Das Fenster „Neue Version“ ist offen.`; } }; } },
  { id: 'rueckgaengig', titel: 'Schritte zurücknehmen', was: 'meine letzten Schritte zurücknehmen', angaben: 'schritte: wie viele (die letzten stehen im Text, neuester zuerst)',
    bereit: (a) => { const n = Math.max(1, Math.round(Number(a.schritte) || 1)), l = letzteSchritte(n); if (l.length < n) throw new Error(l.length ? `Es gibt nur ${l.length} zum Zurücknehmen` : 'Es gibt nichts zum Zurücknehmen');
      return { bild: l.map((t) => ({ feld: 'zurück', neu: t })), tun: () => { rueckgaengigBis(n); return n === 1 ? 'Zurückgenommen.' : `${n} Schritte zurückgenommen.`; } }; } },
  { id: 'ki', titel: 'KI ausschalten', was: 'den KI-Modus für mich ausschalten (beendet auch dieses Gespräch)', angaben: 'keine',
    bereit: () => ({ bild: [{ feld: 'KI-Modus', neu: 'aus' }], tun: () => { kiModusSetzen(false); return 'KI-Modus aus.'; } }) },
];
