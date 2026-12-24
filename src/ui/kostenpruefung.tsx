// Baukosten → „KI prüft die Kostenberechnung“ (21.12.2026, KI-Schicht): die Berechnung aus dem Gebäudemodell mit Vergleichswerten
// (NHK 2010, eigene Projekte) an den KI-Ausgang – zurück kommen Befunde (fehlende Bauteile, Mengen, Preise, Summen, Angaben)
// als Hinweise; ein Preis- oder Mengenvorschlag lässt sich je Bauteil als Ansatz übernehmen. Ohne KI rechnet alles genauso.
import { Show, createSignal, type JSX } from 'solid-js';
import type { Ergebnis, Kostenzeile } from '../module/baukosten/rechnen';
import type { Wert } from '../kern/modell';
import { modell } from './unterbau/api';
import { KiBefunde, kiAn, kiFragenJson, type KiBefund } from './baukasten/ki';
import { groessenHolen, kennwerteVon } from './baukosten';

const z = (v: number | null | undefined) => (v == null ? '–' : v.toLocaleString('de-DE', { maximumFractionDigits: 2 }));
const z0 = (v: number) => Math.round(v).toLocaleString('de-DE');
interface Befund { schluessel: string; art: string; text: string; p: number; ep: number | null; menge: number | null }
const ART: Record<string, string> = { fehlt: 'fehlt', menge: 'Menge', preis: 'Preis', summe: 'Summe', angabe: 'Angabe', ok: 'nichts auffällig' };

/** Beschreibung für die KI – ohne Namen und Adressen: Gebäude, Berechnung, Summen, Vergleichswerte. */
export function pruefText(projekt: string, ergebnis: Ergebnis, stufe: string): string {
  const k = kennwerteVon(() => projekt), m = modell('gebaeude');
  const titel = (name: string, w: Wert) => { const f = m.felder.find((x) => x.name === name); const o = f?.optionen; return o ? String(w ?? '').split(',').map((x) => o.find((y) => y.wert === x)?.titel ?? x).join(', ') : String(w ?? ''); };
  const geb = k.gebaeude().map((g) => ['Gebäude:', ...['nutzung', 'massnahme', 'tragwerk', 'dach_oben', 'keller', 'heizung', 'fassade', 'standard'].map((n) => (g.werte[n] == null || g.werte[n] === '' ? '' : `${m.felder.find((x) => x.name === n)?.titel ?? n}: ${titel(n, g.werte[n])}`)).filter(Boolean),
    `BGF ${z(Number(g.werte.bgf) || null)} m², BRI ${z(Number(g.werte.bri) || null)} m³, Wohn-/Nutzfläche ${z(Number(g.werte.wohnflaeche) || null)} m², Geschosse ${z(Number(g.werte.geschosszahl) || null)}, Einheiten ${z(Number(g.werte.einheiten) || null)}`].join(' | '));
  const zeilen = ergebnis.zeilen.map((x: Kostenzeile) => `${x.schluessel} | KG ${x.kg} | ${x.name} | ${z(x.menge)} ${x.einheit} | EP ${x.ep == null ? 'kein Preis' : z(x.ep)} € | ${z0(x.betrag)} €`);
  const kg = Object.entries(ergebnis.kg2).sort().map(([g, b]) => `KG ${g}: ${z0(b)} €`);
  const bgf = k.bgf(), nhk = k.nhkSumme(), eig = k.eigene();
  const vergleich = [bgf ? `BGF gesamt ${z(bgf)} m² → Bauwerkskosten ${z0(ergebnis.bauwerk / bgf)} €/m² BGF` : 'BGF fehlt',
    nhk ? `NHK 2010 (auf heute, mit Baunebenkosten): ${z0(nhk.von)} – ${z0(nhk.bis)} €` : 'NHK: keine Angabe möglich',
    eig && eig.n ? `Eigene Projekte (${eig.n}${eig.gleicheArt ? ', gleiche Gebäudeart' : ''}): Mittel ${z0(eig.mittel)} €/m² BGF${eig.von != null && eig.bis != null ? `, 90 % zwischen ${z0(eig.von)} und ${z0(eig.bis)}` : ''}` : 'Eigene Projekte: keine'];
  return [`Stufe: ${stufe}`, ...geb, '', 'Kostenberechnung (je Bauteil):', ...zeilen, '', 'Summen (netto):', ...kg, `KG 300 ${z0(ergebnis.kg300)} € · KG 400 ${z0(ergebnis.kg400)} € · Bauwerk ${z0(ergebnis.bauwerk)} €`, '', 'Vergleichswerte:', ...vergleich].join('\n').slice(0, 24000);
}

/** Knopf und Befunde – gehört in die Übersicht der Baukosten; „Übernehmen“ setzt den Preis der Zeile bzw. die Menge am Bauteil (mit Beleg, nur wo sie nicht errechnet ist). */
export function KostenPruefung(p: { projekt: string; ergebnis: Ergebnis; stufe: string; schreiben: boolean; preis: (zeile: Kostenzeile, w: Wert) => void; menge: (zeile: Kostenzeile, w: Wert) => void; mengeAenderbar: (zeile: Kostenzeile) => boolean }): JSX.Element {
  const [ki, setKi] = createSignal<{ befunde: Befund[]; gesamt: string } | 'laeuft' | null>(null);
  const pruefen = async () => {
    setKi('laeuft'); await groessenHolen();
    const j = await kiFragenJson<{ befunde?: Partial<Befund>[]; gesamt?: string }>('kosten_pruefen', pruefText(p.projekt, p.ergebnis, p.stufe), { projekt: p.projekt });
    setKi(j ? { befunde: (j.befunde ?? []).slice(0, 12).map((b) => ({ schluessel: String(b.schluessel ?? ''), art: String(b.art ?? ''), text: String(b.text ?? ''), p: Number(b.p) || 0,
      ep: typeof b.ep === 'number' && Number.isFinite(b.ep) ? b.ep : null, menge: typeof b.menge === 'number' && Number.isFinite(b.menge) ? b.menge : null })), gesamt: String(j.gesamt ?? '').trim() } : null);
  };
  const befunde = (k: { befunde: Befund[] }): KiBefund[] => k.befunde.map((b) => {
    const zeile = b.schluessel ? p.ergebnis.zeilen.find((x) => x.schluessel === b.schluessel) : undefined;
    const tun = zeile && p.schreiben && b.art === 'preis' && b.ep != null ? { titel: `Preis ${z(b.ep)} € übernehmen`, tun: () => p.preis(zeile, b.ep) }
      : zeile && p.schreiben && b.art === 'menge' && b.menge != null && p.mengeAenderbar(zeile) ? { titel: `Menge ${z(b.menge)} ${zeile.einheit} übernehmen`, tun: () => p.menge(zeile, b.menge) } : undefined;
    return { kopf: zeile?.name, art: b.art, text: b.text, p: b.p, ...(tun ? { tun } : {}) };
  });
  return (
    <Show when={kiAn(p.projekt)}>
      <div class="kos-ki">
        <button type="button" class="knopf klein" disabled={ki() === 'laeuft' || !p.ergebnis.zeilen.length} title="Die KI prüft die Kostenberechnung: fehlende Bauteile, Mengen und Preise gegen das Übliche, Summen gegen NHK und eigene Projekte – nur Hinweise" onClick={() => void pruefen()}>
          {ki() === 'laeuft' ? 'KI prüft …' : '✨ KI prüft die Kostenberechnung'}</button>
        <Show when={(() => { const k = ki(); return k && k !== 'laeuft' ? k : null; })()}>{(k) =>
          <KiBefunde titel="Kostenprüfung der KI" arten={ART} befunde={befunde(k())} nachsatz={k().gesamt ? <p class="still-text klein-text">{k().gesamt}</p> : undefined} />}</Show>
      </div>
    </Show>
  );
}
