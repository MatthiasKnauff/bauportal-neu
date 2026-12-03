// Honorar (wie bisher): der Auftrag rechts – oben die Stufen (Anfrage → … → Abgeschlossen) mit „Weiter ›“, unten die Berechnung:
// Grundhonorar aus der Honorartafel, je Leistungsphase beauftragt, Anteil, Honorar, erbracht und was die Zeiterfassung dafür zeigt,
// dazu Umbauzuschlag, Nebenkosten, netto, MwSt., brutto und die Hinweise. Gerechnet wird mit module/honorar/rechnen.ts.
import { For, Show, createMemo, createResource } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { LPH, STATUS, auftragAus, phasenLesen, rechne, satzText, zahl, type Phasen, type Zeitsumme } from '../module/honorar/rechnen';
import { heuteIso } from '../kern/datum';
import type { Anpassung } from './baukasten/anpassung';
import { Abfolgeleiste } from './baukasten/abfolgeleiste';
import { ausfuehren, lebende } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';

const eur = (x: number) => `${x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const eur0 = (x: number) => `${Math.round(x).toLocaleString('de-DE')} €`;
const h = (min: number) => (min ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h` : '–');
const STUFEN = STATUS.filter(([k]) => k !== 'abgelehnt');
/** „Weiter ›“ je Stufe (wie bisher) – setzt die nächste Stufe und trägt das Datum dazu ein, wenn es noch fehlt. */
const WEITER: Record<string, { titel: string; nach: string; datum?: string }> = {
  anfrage: { titel: 'Angebot erstellen ›', nach: 'angebot' }, angebot: { titel: 'Auftrag erhalten ›', nach: 'beauftragt', datum: 'auftrag_datum' },
  beauftragt: { titel: 'Vertrag ›', nach: 'vertrag', datum: 'vertrag_datum' }, vertrag: { titel: 'Abrechnung ›', nach: 'abrechnung' }, abrechnung: { titel: 'Abgeschlossen ›', nach: 'abgeschlossen' },
};
const setzen = (z: Zeile, werte: Record<string, string | number | boolean | null>, titel: string) => ausfuehren({ objekt: 'honorar_auftrag', art: 'aendern', objektId: z.id, werte }, titel);

/** Oben in der Karte: die Stufen des Auftrags; ein Klick setzt die Stufe (Rückgängig wie überall), „Weiter ›“ die nächste. */
function Stufen(p: { z: Zeile }) {
  const st = () => String(p.z.werte.status || 'anfrage'), w = () => WEITER[st()];
  const schreiben = () => darf('honorar_auftrag', 'schreiben');
  return (
    <div class="ho-stufen">
      <Abfolgeleiste eingebettet schritte={STUFEN.map(([id, titel]) => ({ id, titel }))} aktiv={st() === 'abgelehnt' ? 'angebot' : st()} onWahl={schreiben() ? (id) => setzen(p.z, { status: id }, `Stufe: ${STATUS.find(([k]) => k === id)?.[1]}`) : undefined} />
      <Show when={schreiben()}><div class="reihe">
        <Show when={st() === 'angebot'}><button type="button" class="knopf klein" onClick={() => setzen(p.z, { status: 'abgelehnt', abgelehnt_datum: p.z.werte.abgelehnt_datum || heuteIso() }, 'Angebot abgelehnt')}>abgelehnt</button></Show>
        <Show when={st() === 'abgelehnt'}><span class="still-text">abgelehnt</span><button type="button" class="knopf klein" onClick={() => setzen(p.z, { status: 'angebot' }, 'Wieder Angebot')}>Wieder Angebot</button></Show>
        <Show when={w()}>{(x) => <button type="button" class="knopf klein haupt" onClick={() => setzen(p.z, { status: x().nach, ...(x().datum && !p.z.werte[x().datum!] ? { [x().datum!]: heuteIso() } : {}) }, x().titel.replace(' ›', ''))}>{x().titel}</button>}</Show>
      </div></Show>
    </div>
  );
}

/** Die Berechnung unter den Angaben: Leistungsphasen (beauftragt, Anteil, erbracht direkt änderbar – ein Schritt, ein Rückgängig). */
function Berechnung(p: { z: Zeile }) {
  const a = createMemo(() => auftragAus(p.z.werte));
  const projekt = () => String(p.z.werte.projekt ?? '');
  const [zeiten] = createResource(() => ({ projekt: projekt(), einheit: Number(p.z.werte.einheit) || 15, satz: Number(p.z.werte.satz_h) || 0 }),
    (q) => ruf<{ je: Record<string, Zeitsumme>; personen: { name: string; min: number }[] }>(`/api/honorar/zeiten?projekt=${q.projekt}&einheit=${q.einheit}&satz=${q.satz}`).catch(() => ({ je: {}, personen: [] })));
  const nkAufwand = () => lebende('honorar_nk').filter((n) => n.werte.auftrag === p.z.id).reduce((s, n) => s + zahl(n.werte.betrag), 0);
  const k = createMemo(() => rechne(a(), zeiten()?.je ?? {}, nkAufwand()));
  const schreiben = () => darf('honorar_auftrag', 'schreiben');
  const phase = (key: string, werte: Partial<Phasen[string]>, titel: string) => {
    const l = phasenLesen(p.z.werte.lph); l[key] = { ...l[key]!, ...werte };
    setzen(p.z, { lph: JSON.stringify(l) }, titel);
  };
  const prozent = (v: string) => Math.max(0, Math.min(100, zahl(v)));
  return (
    <div class="ho-rechnung">
      <Show when={a().art === 'hoai'}>
        <p class="still-text klein-text">{k().spanne ? `Honorartafel § 35, Zone ${['I', 'II', 'III', 'IV', 'V'][a().zone - 1]}: ${eur(k().spanne![0])} bis ${eur(k().spanne![1])} · ${satzText(a().satz)} → Grundhonorar ${eur(k().grund)}` : 'Anrechenbare Kosten eintragen (25.000 € bis 25 Mio. €).'}</p>
        <table class="ho-phasen">
          <colgroup><col /><col class="ho-sp-p" /><col class="ho-sp-eur" /><col class="ho-sp-p" /><col class="ho-sp-eur" /></colgroup>
          <thead><tr><th>Leistungsphase</th><th class="zahl" title="Anteil laut Vertrag (Vorgabe § 34 Abs. 3)">%</th><th class="zahl">Honorar</th><th class="zahl" title="erbracht in % der Phase (für Abschläge)">erbr. %</th><th class="zahl" title="Aufwand laut Zeiterfassung">Aufwand</th></tr></thead>
          <tbody><For each={k().phasen}>{(ph) => (
            <tr classList={{ aus: !ph.an, ueber: !!ph.honorar && ph.istKosten > ph.honorar }}>
              <td><label class="ho-an" title={`${ph.key.replace('lph', 'LPh ')} ${ph.name} – Vorgabe ${ph.vorgabe} %`}><input type="checkbox" checked={ph.an} disabled={!schreiben()} onChange={(e) => phase(ph.key, { an: e.currentTarget.checked }, `${ph.name} ${e.currentTarget.checked ? 'beauftragt' : 'nicht beauftragt'}`)} /><span>{ph.key.replace('lph', 'LPh ')} {ph.name}</span></label></td>
              <td class="zahl"><input class="ho-zahl" value={String(ph.p).replace('.', ',')} disabled={!schreiben() || !ph.an} title={`Vorgabe ${ph.vorgabe} %`} aria-label={`Anteil ${ph.name}`}
                onChange={(e) => phase(ph.key, { p: prozent(e.currentTarget.value) }, `Anteil ${ph.name}`)} /></td>
              <td class="zahl">{ph.an ? eur0(ph.honorar) : '–'}</td>
              <td class="zahl"><input class="ho-zahl" value={String(ph.erbracht).replace('.', ',')} disabled={!schreiben() || !ph.an} aria-label={`erbracht ${ph.name}`} title={phasenLesen(p.z.werte.lph)[ph.key]?.notiz ?? ''}
                onChange={(e) => phase(ph.key, { erbracht: prozent(e.currentTarget.value) }, `Leistungsstand ${ph.name}`)} /></td>
              <td class="zahl" title={ph.istMin ? `${h(ph.istMin)} laut Zeiterfassung` : 'keine Zeiten'}>{ph.istKosten ? eur0(ph.istKosten) : ph.istMin ? h(ph.istMin) : '–'}</td>
            </tr>)}</For></tbody>
        </table>
      </Show>
      <dl class="ho-summen">
        <dt>{a().art === 'hoai' ? `Leistungsphasen (${a().art === 'hoai' ? k().phasen.filter((x) => x.an).reduce((s, x) => s + x.p, 0).toLocaleString('de-DE') : ''} %)` : a().art === 'pauschal' ? 'Pauschalhonorar' : 'nach Aufwand (abgerechnete Zeiten)'}</dt><dd>{eur(k().summeLph)}</dd>
        <Show when={k().umbau}><dt>Umbauzuschlag {a().umbau.toLocaleString('de-DE')} %</dt><dd>{eur(k().umbau)}</dd></Show>
        <dt>Nebenkosten {a().nk_art === 'pauschal' ? `${a().nk_p.toLocaleString('de-DE')} %` : 'nach Aufwand'}</dt><dd>{eur(k().nk)}</dd>
        <dt class="ho-netto">Honorar netto</dt><dd class="ho-netto">{eur(k().netto)}</dd>
        <dt>MwSt. 19 %</dt><dd>{eur(k().mwst)}</dd>
        <dt>brutto</dt><dd>{eur(k().brutto)}</dd>
        <Show when={a().art === 'hoai' && k().erbracht}><dt>erbracht (für Abschläge)</dt><dd>{eur(k().erbracht)}</dd></Show>
        <dt>Zeiterfassung</dt><dd>{h(k().istMin)}{k().istKosten ? ` · ${eur(k().istKosten)}` : ''}</dd>
      </dl>
      <Show when={zeiten()?.personen.length}><p class="still-text klein-text">Zeiten im Projekt: {zeiten()!.personen.map((x) => `${x.name} ${h(x.min)}`).join(' · ')}</p></Show>
      <Show when={k().warnungen.length}><ul class="ho-warnungen"><For each={k().warnungen}>{(w) => <li>{w}</li>}</For></ul></Show>
    </div>
  );
}

/** Was der Auftrag in jeder Karte bringt (auch abgedockt, im eigenen Fenster): die Berechnung. */
export const HONORAR_KARTE: Record<string, Anpassung> = { honorar_auftrag: { kartenZusatz: (z) => <Berechnung z={z} /> } };

export const HONORAR_MITTE: Record<string, Anpassung> = {
  'honorar.auftraege': {
    kartenOben: (z) => <Stufen z={z} />,
    // neu wie bisher: Stufe Anfrage, heute, nach HOAI mit allen Leistungsphasen, Zone III, Nebenkosten 5 %
    neuVorgabe: () => ({ status: 'anfrage', datum: heuteIso(), art: 'hoai', zone: '3', satz: 0, nk_art: 'pauschal', nk_p: 5, einheit: 15, lph: JSON.stringify(Object.fromEntries(LPH.map(([k, , p]) => [k, { an: true, p, erbracht: 0 }]))) }),
  },
};
