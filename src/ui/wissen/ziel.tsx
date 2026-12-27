// Gebäudewissen: was am Ende anders sein soll – der geplante Zustand. Was zu tun ist, folgt aus dem Unterschied zum Bestand.
import { For, Show } from 'solid-js';
import { DAEMMSTOFF, passendeDicke } from '../../module/gebaeudewissen/fassadenstoff';
import { fensterWahlen } from '../../module/gebaeudewissen/fenster';
import { kellerWahlen } from '../../module/gebaeudewissen/unten';
import { anlagenWahlen } from '../../module/gebaeudewissen/technik';
import { OGD_STAERKEN } from '../../module/gebaeudewissen/wand';
import { Wahl } from '../fensterbau';
import { GIEBEL } from '../../module/gebaeudewissen/haus';
import { SOCKEL } from '../../module/gebaeudewissen/sockel';
import { WERT } from '../../module/gebaeudewissen/namen';
import { Anbauten } from './anbau';
import { Innen } from './innen';
import { kernWahl } from './kern';
import type { WissenRechnung } from './rechnung';

const zahl = (n: number, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
export function Ziel({ w }: { w: WissenRechnung }) {
  const { eigene, ziel, setze, preise, staerken, katalog, elemente, mitFenster, dachOben, dachform, daecher, ausbau, schraegen, dachWahl, keller, anlagen, neueAnlage } = w;
  const { kern, nicht: kernNicht, geht: kernGeht } = kernWahl(w);
  // die Dicke der Fassade: am ganzen Haus und, wo etwas Eigenes gesagt ist, je Geschoss
  const jeGeschoss = () => w.innen().bereiche.flatMap((b) => { const cm = b.id ? Number(b.huelle?.daemmung_cm?.wert ?? 0) : 0; return cm > 0 ? [{ name: b.name, cm }] : []; });
  const staerkeGewaehlt = () => Number(ziel()) > 0 || jeGeschoss().length > 0, geschosseOhne = () => jeGeschoss().filter((b) => !staerken().includes(b.cm)).map((b) => b.name);
  const stoffWaehlen = (stoff: string) => { const cm = Number(ziel()), neu = passendeDicke(cm, w.fassadenstoffe().find((s) => s.wert === stoff)?.staerken ?? []);
    w.setzeAlle([[DAEMMSTOFF, stoff], ...(neu !== cm ? [['daemmung_cm', neu] as [string, number]] : [])], { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dämmstoff der Fassade wählen' }); };
  return <>
        <Innen w={w} />
        <section class="gw-kasten"><h4>Am Haus: Hülle und Anlagen</h4>
          <Wahl titel={`Neue Dämmung (${w.fassadenstoffText()})`} werte={staerken().map((cm): [string, string] => [String(cm), cm ? `${cm} cm` : 'keine'])} wert={ziel()} onWert={(w) => setze('daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Neue Dämmung wählen' })} />
          {/* derselbe Aufbau mit einem anderen Dämmstoff: Gibt es die gewählte Dicke dort nicht, gilt die nächste, die es gibt */}
          <Show when={w.fassadenstoffe().length > 1 && staerkeGewaehlt()}>
            <Wahl titel="Dämmstoff der Fassade" werte={w.fassadenstoffe().map((s): [string, string] => [s.wert, s.text])} wert={w.fassadenstoff()} onWert={stoffWaehlen} />
            <Show when={geschosseOhne().length}><p class="still-text klein-text">{geschosseOhne().join(', ')}: Die dort gewählte Dicke gibt es in {w.fassadenstoffText()} nicht – bitte neu wählen.</p></Show>
          </Show>
          {/* zweiter Weg neben dem WDVS (Entscheidung von Matthias, 25.12.2026): nur an einer zweischaligen Wand mit Luftschicht */}
          <Show when={kern() || kernGeht()}>
            <Wahl titel="Luftschicht ausblasen (Kerndämmung)" werte={[['', 'nein'], ['ja', 'ja']]} wert={kern() ? 'ja' : ''} onWert={(x) => setze('kerndaemmung', x, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Kerndämmung wählen' })} />
            <Show when={kern() && (kernNicht() || w.bauart() !== 'zweischalig')}><p class="still-text klein-text">{kernNicht() || (w.bauart() ? 'Die Wand ist nicht zweischalig – hier gibt es nichts auszublasen.' : 'Das geht nur, wenn die Wand zweischalig ist. Solange die Bauart offen ist, rechnet das Ergebnis beide Möglichkeiten.')}</p></Show>
          </Show>
          {/* zählt von selbst mit und lässt sich abschalten (Entscheidung von Matthias, 26.12.2026); beim Dachüberstand weiß niemand, ob er reicht – nur ein Hinweis */}
          <Show when={w.mitSockel()}>
            <Wahl titel="Sockel mitdämmen (60 cm hoch angenommen)" werte={[['', 'noch offen – mitgerechnet'], ['ja', 'ja'], ['nein', 'nein']]} wert={String(eigene(SOCKEL, 'ziel')?.werte.wort ?? '')}
              onWert={(x) => setze(SOCKEL, x, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Sockel wählen' })} />
          </Show>
          {/* gefragt je Haus (Entscheidung von Matthias, 25.12.2026): Der Giebel über einem kalten Dachraum gehört nicht zur warmen Hülle */}
          <Show when={!w.aufstockung() && (Number(ziel()) > 0 || (kern() && !kernNicht())) && elemente().some((e) => e.ungeheizt)}>
            <Wahl titel="Giebel am kalten Dachraum mitdämmen" werte={[['', 'noch offen – mitgerechnet'], ['ja', 'ja'], ['nein', 'nein']]} wert={String(eigene(GIEBEL, 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze(GIEBEL, w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Giebel wählen' })} />
          </Show>
          <Show when={mitFenster()}>
            <Wahl titel="Fenster tauschen" werte={[['', 'nein'], ...fensterWahlen(preise()?.vorlagen?.fenstertausch).map((o): [string, string] => [o.wert, o.text])]} wert={String(eigene('fenster', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('fenster', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Neue Fenster wählen' })} />
          </Show>
          <Show when={w.aufstockung()}>{(t) => <p class="still-text klein-text gw-zeile">Dach, oberste Decke und Giebel: Mit „{t().name}“ wird das alte Dach abgebrochen – was hier dafür gewählt war, zählt nicht. Das neue Dach steht bei „{t().name}“.</p>}</Show>
          <Show when={!w.aufstockung() && dachOben() === 'kalt' && ['sattel', 'walm', 'pult'].includes(dachform()) && schraegen().length}>
            <Wahl titel="Dachgeschoss ausbauen" werte={[['', 'nein'], ['ausgebaut', 'ja']]} wert={String(eigene('dach_oben', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('dach_oben', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dachausbau wählen' })} />
          </Show>
          <Show when={!w.aufstockung() && daecher().length && katalog()?.dach}>
            <Wahl titel={ausbau() ? 'Dämmung der Dachschräge (Mineralwolle 035)' : 'Dach dämmen'} werte={[['', ausbau() ? 'noch offen' : 'nein'], ...schraegen().map((w): [string, string] => [w.wert, `${ausbau() ? '' : 'von innen, '}${zahl(w.cm)} cm zwischen den Sparren`]),
              ...(!ausbau() || dachWahl() === 'aussen' ? [['aussen', 'von außen, auf den Sparren (14 cm), neue Deckung'] as [string, string]] : [])]} wert={dachWahl() === 'innen' ? schraegen()[0]?.wert ?? '' : dachWahl()}
              onWert={(w) => setze('dach_verfahren', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Verfahren für das Dach wählen' })} />
          </Show>
          <Show when={!w.aufstockung() && elemente().some((e) => e.art === 'decke_oben') && (!ausbau() || Number(eigene('ogd_daemmung_cm', 'ziel')?.werte.zahl ?? 0) > 0)}>
            <Wahl titel="Oberste Geschossdecke dämmen (Dämmstärke insgesamt)" werte={[['0', 'keine'], ...OGD_STAERKEN.map((cm): [string, string] => [String(cm), `${cm} cm`])]} wert={String(Number(eigene('ogd_daemmung_cm', 'ziel')?.werte.zahl ?? 0))}
              onWert={(w) => setze('ogd_daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dämmung der obersten Decke wählen' })} />
          </Show>
          <Show when={keller() && kellerWahlen(preise()?.vorlagen?.kellerdecke).length}>
            <Wahl titel="Kellerdecke dämmen" werte={[['', 'nein'], ...kellerWahlen(preise()?.vorlagen?.kellerdecke).map((w): [string, string] => [w.wert, `von unten, ${w.text}`])]} wert={String(eigene('kellerdecke_daemmung', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('kellerdecke_daemmung', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dämmung der Kellerdecke wählen' })} />
          </Show>
          <For each={anlagen()}>{({ art, a, vorlagen }) => <>
            <Wahl titel={a.neu} werte={[['', 'nein'], ...Object.keys(a.vorlagen).filter((w) => vorlagen[w]).map((w): [string, string] => [w, WERT[w]!])]} wert={neueAnlage(art)}
              onWert={(w) => setze(art, w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: `${a.neu} wählen`, hinfaellig: `${art}_leistung` })} />
            <Show when={vorlagen[neueAnlage(art)]}>{(vorlage) =>
              <Wahl titel={a.frage} werte={[['', 'noch offen'], ...anlagenWahlen(vorlage(), art, neueAnlage(art)).map((w): [string, string] => [w.wert, w.text])]} wert={String(eigene(`${art}_leistung`, 'ziel')?.werte.wort ?? '')}
                onWert={(w) => setze(`${art}_leistung`, w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: `${a.frage} wählen` })} />}</Show>
          </>}</For>
        </section>
        <Show when={w.gebaeude()?.werte.nutzung !== 'wohnung'}><Anbauten w={w} /></Show>
  </>;
}
