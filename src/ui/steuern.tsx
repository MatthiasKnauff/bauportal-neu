// Bauportal per Text steuern (Wunsch 28.11.2026, KI-Schicht): in der Suche über alles (Strg+K) einen Satz eingeben –
// „schalte alle meine Benachrichtigungen ab“, „erinnere mich morgen an die Statik Lindenweg“, „öffne Projekt A480“ –
// die KI wählt aus den Aktionen hier die passende und füllt die Angaben; ausgeführt wird erst nach Bestätigung.
// Die Aktionen sind die Stellschrauben, die es im Bauportal sowieso gibt (Regeln für „Alles offen“, Mails, To-dos, Seiten, KI-Modus) –
// die KI schlägt nur vor, was man auch von Hand einstellt. Ohne KI gibt es den Weg nicht; die Suche bleibt, wie sie ist.
import { Show, createSignal, type JSX } from 'solid-js';
import { heuteIso } from '../kern/datum';
import { ZUTUN_REGELN } from '../module/post/zutun';
import { eigeneRegelSetzen } from './allesoffen';
import { kiAn, kiFragenJson, kiModusSetzen } from './baukasten/ki';
import { neueVersionOeffnen } from './baukasten/versionen';
import { mailSchreiben } from './versand';
import { regelnSichtbar } from './regeln';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf, ich, kontoSetzen, neueKennung } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import type { Seite } from './suche';

export interface Steuerung { seiten: Seite[]; onSeite: (s: Seite) => void; oeffneProjekt: (id: string) => void }
interface Vorschlag { aktion: string; angaben: Record<string, unknown>; erklaerung: string; p: number }
interface Aktion { id: string; was: string; angaben: string; tun: (a: Record<string, unknown>, s: Steuerung) => Promise<string> | string }

const text = (w: unknown) => String(w ?? '').trim();
const projektName = (id: string) => String(sicht.projekt?.[id]?.werte.name ?? id);

/** Die Aktionen – Kennung, was sie tut (für die KI) und wie sie ausgeführt wird (für das Bauportal). */
const AKTIONEN: Aktion[] = [
  { id: 'seite', was: 'eine Seite oder Einstellung des Bauportals öffnen', angaben: 'seite: Kennung aus der Liste der Seiten',
    tun: (a, s) => { const x = s.seiten.find((x) => kennungSeite(x) === text(a.seite)); if (!x) throw new Error('Diese Seite gibt es nicht.'); s.onSeite(x); return `${x.titel} geöffnet.`; } },
  { id: 'projekt', was: 'ein Projekt öffnen', angaben: 'projekt: Kennung aus der Liste der Projekte',
    tun: (a, s) => { const id = text(a.projekt); if (!sicht.projekt?.[id]) throw new Error('Dieses Projekt gibt es nicht.'); s.oeffneProjekt(id); return `${projektName(id)} geöffnet.`; } },
  { id: 'meldungen', was: 'meine Benachrichtigungen aus „Alles offen“ an- oder abschalten – alle, eine Regel oder nur für ein Projekt',
    angaben: 'an: true oder false; regel: Kennung aus der Liste der Regeln (leer: alle); projekt: Kennung aus der Liste der Projekte (leer: überall)',
    tun: (a) => {
      const an = a.an !== false && a.an !== 'false', projekt = text(a.projekt), regel = text(a.regel);
      if (projekt) {
        if (!darf('zutun_projekt', 'schreiben')) throw new Error('Benachrichtigungen je Projekt stellt die Büro- oder Teamleitung ein.');
        const z = lebende('zutun_projekt').find((x) => x.werte.projekt === projekt), stufe = an ? '' : 'aus';
        if (z) ausfuehren({ objekt: 'zutun_projekt', art: 'aendern', objektId: z.id, werte: { stufe } }, 'Benachrichtigungen im Projekt');
        else ausfuehren({ objekt: 'zutun_projekt', art: 'anlegen', objektId: neueKennung(), werte: { projekt, stufe } }, 'Benachrichtigungen im Projekt');
        return `Benachrichtigungen in ${projektName(projekt)} ${an ? 'wieder wie eingestellt' : 'aus'}.`;
      }
      const regeln = regel ? ZUTUN_REGELN.filter((r) => r.key === regel) : regelnSichtbar('ich');
      if (!regeln.length) throw new Error('Diese Regel gibt es nicht.');
      for (const r of regeln) eigeneRegelSetzen(r.key, { wie: an ? '' : 'aus' }, an ? 'Benachrichtigung an' : 'Benachrichtigung aus');
      return regel ? `„${regeln[0]!.titel}“ für dich ${an ? 'wieder wie im Büro' : 'aus'}.` : `Alle ${regeln.length} Regeln für dich ${an ? 'wieder wie im Büro' : 'aus'}.`;
    } },
  { id: 'mails', was: 'Benachrichtigungen per Mail an mich an- oder abschalten, abschalten auch bis zu einem Datum', angaben: 'an: true oder false; bis: Datum JJJJ-MM-TT (nur beim Abschalten, leer: bis auf Weiteres)',
    tun: async (a) => {
      const an = a.an !== false && a.an !== 'false', bis = text(a.bis);
      await kontoSetzen('mails', an ? '' : 'aus'); await kontoSetzen('mails_bis', an ? '' : bis);
      return an ? 'Mails an dich wieder an.' : `Mails an dich aus${bis ? ` bis ${bis}` : ''}.`;
    } },
  { id: 'erinnern', was: 'eine To-do (Erinnerung) für mich anlegen', angaben: 'titel: worum es geht; faellig: Datum JJJJ-MM-TT (leer: ohne Termin); projekt: Kennung aus der Liste der Projekte (leer: ohne Projekt)',
    tun: (a) => {
      const titel = text(a.titel); if (!titel) throw new Error('Wozu soll die Erinnerung sein?');
      const projekt = text(a.projekt);
      ausfuehren({ objekt: 'aufgabe', art: 'anlegen', objektId: neueKennung(), werte: { titel: titel.slice(0, 300), faellig: text(a.faellig) || null, projekt: projekt && sicht.projekt?.[projekt] ? projekt : null,
        personen: ich().id, von: ich().id } }, 'To-do');
      return `To-do „${titel}“ angelegt${text(a.faellig) ? `, fällig ${text(a.faellig)}` : ''}.`;
    } },
  // Mail-Entwurf (21.12.2026): öffnet das Mail-Fenster mit Empfänger:innen, Betreff und Text – verschickt wird dort, nach dem Blick aus dem Büro
  { id: 'mail', was: 'eine Mail an Kontakte entwerfen (das Mail-Fenster öffnet sich, verschickt wird dort von Hand)', angaben: 'an: Namen der Empfänger:innen, mit Komma; betreff: kurz; text: die Mail in ganzen Sätzen, freundlich und sachlich, ohne Grußformel mit Namen; projekt: Kennung aus der Liste der Projekte (leer: ohne Projekt)',
    tun: (a) => {
      const namen = text(a.an).split(/\s*[,;]\s*/).filter(Boolean), kontakte = lebende('kontakt');
      const ids = namen.flatMap((n) => { const l = n.toLowerCase(), t = kontakte.filter((k) => String(k.werte.name ?? '').toLowerCase().includes(l)); return t.length === 1 ? [t[0]!.id] : []; });
      const projekt = text(a.projekt);
      mailSchreiben({ titel: 'Mail aus dem Satz', projekt: projekt && sicht.projekt?.[projekt] ? projekt : undefined, ids, betreff: text(a.betreff), text: text(a.text) });
      const offen = namen.length - ids.length;
      return `Mail-Entwurf offen${offen ? ` – ${offen} ${offen === 1 ? 'Empfänger:in' : 'Empfänger:innen'} bitte im Fenster wählen` : ''}.`;
    } },
  // neue Version (Gebäudemodell, Bauzeitenplan, Baukosten): die Seite öffnen und dort „Neue Version …“ – wie immer mit leer / aus der aktuellen / aus einem anderen Projekt
  { id: 'version', was: 'eine neue Version anlegen (Gebäudemodell, Bauzeitenplan, Baukosten) – öffnet die Seite und das Fenster „Neue Version“', angaben: 'seite: Kennung einer Seite der App aus der Liste der Seiten',
    tun: (a, s) => { const x = s.seiten.find((y) => kennungSeite(y) === text(a.seite)); if (!x) throw new Error('Diese Seite gibt es nicht.'); s.onSeite(x); setTimeout(() => neueVersionOeffnen(), 400); return `${x.titel}: neue Version …`; } },
  { id: 'ki', was: 'den KI-Modus für mich aus- oder einschalten', angaben: 'an: true oder false',
    tun: (a) => { const an = a.an !== false && a.an !== 'false'; kiModusSetzen(an); return `KI-Modus ${an ? 'an' : 'aus'}.`; } },
];
const kennungSeite = (s: Seite) => `${s.modul}.${s.ansicht}${s.stelle ? `#${s.stelle}` : ''}`;

/** Was die KI bekommt: die Anweisung, die Aktionen und die Werte dazu – nur Kennungen und Titel, keine Inhalte. */
function auftrag(satz: string, s: Steuerung): string {
  const projekte = Object.values(sicht.projekt ?? {}).filter((z) => !z.geloescht && z.werte.status !== 'archiviert')
    .map((z) => `${z.id}: ${[z.werte.nummer, z.werte.name].filter(Boolean).join(' ')}`);
  return [`Anweisung: ${satz}`, `Heute: ${heuteIso()}`, '',
    'Aktionen (Kennung – was sie tut – Angaben):', ...AKTIONEN.map((a) => `${a.id} – ${a.was} – ${a.angaben}`), '',
    // nur die Seiten, nicht jede einzelne Einstellung (die findet die Suche selbst) – sonst wird die Anfrage zu lang
    'Seiten (Kennung: Titel – App → Abschnitt):', ...s.seiten.filter((x) => !x.stelle).map((x) => `${kennungSeite(x)}: ${x.titel} – ${x.unter.replace(/^Seite · /, '')}`), '',
    'Projekte (Kennung: Nummer Name):', ...projekte.slice(0, 300), '',
    'Regeln (Kennung: Titel):', ...regelnSichtbar('ich').map((r) => `${r.key}: ${r.titel}`)].join('\n');
}

/** Zeile und Vorschlag in der Suche: „✨ Die KI fragen“ → Vorschlag mit Erklärung → Ausführen. */
export function Steuern(p: { satz: string; s: Steuerung; onZu: () => void; gewaehlt: boolean; onWaehlen: () => void; onEnter: (f: () => void) => void }): JSX.Element {
  const [lage, setLage] = createSignal<'bereit' | 'laeuft' | 'vorschlag'>('bereit');
  p.onEnter(() => { if (lage() === 'bereit') void fragen(); else if (lage() === 'vorschlag') void tun(); });
  const [v, setV] = createSignal<Vorschlag | null>(null);
  const fragen = async () => {
    setLage('laeuft');
    const r = await kiFragenJson<Vorschlag>('steuern', auftrag(p.satz, p.s));
    setV(r); setLage(r ? 'vorschlag' : 'bereit');
  };
  const tun = async () => {
    const x = v(), a = AKTIONEN.find((k) => k.id === x?.aktion); if (!x || !a) return;
    try { hinweis(await a.tun(x.angaben ?? {}, p.s)); p.onZu(); } catch (e) { fehlerMelden(e); }
  };
  return (
    <Show when={kiAn()}>
      <li role="option" aria-selected={p.gewaehlt} classList={{ an: p.gewaehlt, befehl: true }} onMouseEnter={p.onWaehlen} onClick={() => { if (lage() === 'bereit') void fragen(); }}>
        <strong><span class="suche-erledigen">KI</span>{lage() === 'laeuft' ? 'Die KI überlegt …' : `Die KI fragen: „${p.satz}“`}</strong>
        <Show when={lage() === 'bereit'}><span class="still-text klein-text">Benachrichtigungen schalten, erinnern, Mail entwerfen, neue Version, Seite oder Projekt öffnen – ausgeführt wird erst nach deinem Ja.</span></Show>
        <Show when={lage() === 'vorschlag' && v()}>{(x) => (
          <div class="steuern-vorschlag" onClick={(e) => e.stopPropagation()}>
            <span>{x().erklaerung || 'Kein Vorschlag.'}</span>
            <Show when={x().aktion && AKTIONEN.some((k) => k.id === x().aktion)} fallback={<button type="button" class="knopf" onClick={() => setLage('bereit')}>Anders formulieren</button>}>
              <button type="button" class="knopf" onClick={() => setLage('bereit')}>Verwerfen</button>
              <button type="button" class="knopf haupt" onClick={() => void tun()}>Ausführen</button>
            </Show>
          </div>)}</Show>
      </li>
    </Show>
  );
}
