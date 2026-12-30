// KI-Gespräch: Aktionen, die kein einzelner Eintrag sind (28.11.2026 als „Bauportal per Text steuern“, seit 29.12.2026 Teil des Gesprächs) –
// die Stellschrauben, die es im Bauportal sowieso gibt: Benachrichtigungen, Mails an mich, Mail-Entwurf, neue Version, Rückgängig, KI aus.
// Was ein Eintrag ist, legt die KI über das Modell an (ui/kivorschlag.ts) – dafür steht hier nichts.
import { ZUTUN_REGELN } from '../module/post/zutun';
import { datumText } from '../kern/datum';
import type { Kennungen } from '../kern/kigespraech';
import { eigeneRegelSetzen } from './allesoffen';
import { kiModusSetzen } from './baukasten/kistand';
import { neueVersionOeffnen } from './baukasten/versionen';
import { mailSchreiben } from './versand';
import { regelnSichtbar } from './regeln';
import { ausfuehren, lebende, letzteSchritte, rueckgaengigBis, verweisname } from './unterbau/abgleich';
import { darf, kontoSetzen, neueKennung } from './unterbau/api';
import type { Seite } from './suche';
import type { Steuerung } from './kisteuerung';

type Angaben = Record<string, unknown>;
export interface Aktion { id: string; /** für die Person, in der Vorschau */ titel: string; /** für die KI */ was: string; angaben: string;
  /** prüft die Angaben und sagt, was geschehen wird – oder wirft mit einem Satz für die KI */
  bereit: (a: Angaben, s: Steuerung, k: Kennungen) => { bild: { feld: string; neu: string }[]; tun: () => Promise<string> | string } }

const text = (w: unknown) => String(w ?? '').trim();
const an = (a: Angaben) => a.an !== false && a.an !== 'false';
export const kennungSeite = (s: Seite) => `${s.modul}.${s.ansicht}${s.stelle ? `#${s.stelle}` : ''}`;
export const seiteVon = (kennung: unknown, s: Steuerung): Seite => { const x = s.seiten().find((y) => kennungSeite(y) === text(kennung)); if (!x) throw new Error(`Die Seite „${text(kennung)}“ gibt es nicht`); return x; };
/** Kennung aus den Angaben → Eintrag dieses Objekts (leer: keiner). */
const eintrag = (w: unknown, objekt: string, k: Kennungen): string => { if (!text(w)) return ''; const o = k.ort(w); if (o?.objekt !== objekt) throw new Error(`„${text(w)}“ ist kein Eintrag von ${objekt}`); return o.id; };

export const AKTIONEN: Aktion[] = [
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
