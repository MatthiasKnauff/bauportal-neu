// Aufmaßprüfung, Arbeitsweise „Prüfung je Rechnung“ (wie im bisherigen Bauportal, Baum wie in ORCA): alle Rechnungen des Auftrags
// untereinander, je Rechnung die Gliederung des LV mit ihren Positionen – Menge (Stand bis zu dieser Rechnung, bei geprüften der
// festgehaltene), Zuwachs seit der vorigen geprüften, EP des Auftrags, GP, Prognose (größere aus LV- und Aufmaßmenge × EP).
// Rechnungen ohne Aufmaß (Stundenlohn, Betrag von Hand) stehen mit ihrem Hinweis für sich. Nur zum Ansehen – erfasst wird in der
// anderen Arbeitsweise; Doppelklick auf eine Position springt dorthin (Rechnung gewählt, Position markiert).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { geprueft, ketteVon, nachAufmass, rechnungTitel, standAus, vorige, zeilenBis } from '../module/ava/aufmass';
import { istZuschlag, lvMenge, zaehlt, zahl } from '../module/ava/rechnung';
import { istHinweis } from '../kern/lvarten';
import { allePositionenVon, gpMit } from './avadaten';
import { Klappe, Ordner } from './baukasten/baum';
import { zahlText } from './lvbearbeiten';
import { geld as eur } from '../kern/werttext';
import { holen, merken } from './unterbau/speicher';
import type { aufmassVon } from './rechnungpruefen';

type Aufmass = ReturnType<typeof aufmassVon>;
type Stand = { id: string; titel: string; unter: string; stand?: Map<string, number>; vorher?: Map<string, number>; letzte: boolean };
const ZU = 'bp.aufmassbaum.zu';

export function AufmassBaum(p: { lv: Zeile; a: Aufmass; onPosition: (rechnung: string | null, position: string) => void }): JSX.Element {
  const positionen = createMemo(() => allePositionenVon(p.lv.id).filter((q) => !istHinweis(q.werte.art)));
  // Gliederung: Ebene eines Gliederungspunkts = Zahl der Gliederungspunkte, deren OZ seine voranstellt
  const titel = createMemo(() => positionen().filter((q) => q.werte.art === 'titel'));
  const ebene = (q: Zeile) => { const oz = String(q.werte.oz ?? ''); return titel().filter((t) => t.id !== q.id && oz.startsWith(`${String(t.werte.oz ?? '')}.`)).length; };
  const unter = (t: Zeile) => { const oz = `${String(t.werte.oz ?? '')}.`; return positionen().filter((q) => String(q.werte.oz ?? '').startsWith(oz)); };
  const nachlass = () => zahl(p.a.auftrag()?.werte.nachlass) / 100;

  const staende = createMemo((): Stand[] => {
    const R = p.a.rechnungen(), Z = p.a.zeilen(), L: Stand[] = [];
    const mitAm = R.filter(nachAufmass), letzteAm = mitAm.at(-1);
    for (const r of R) {
      const sub = [r.werte.nummer ? `Nr. ${String(r.werte.nummer)}` : '', geprueft(r) ? 'geprüft' : 'in Prüfung'].filter(Boolean).join(' · ');
      if (!nachAufmass(r)) { L.push({ id: r.id, titel: rechnungTitel(r, R), unter: `${sub} · ohne Aufmaß (${r.werte.art === 'stundenlohn' ? 'Stundenzettel' : 'Betrag von Hand'})`, letzte: false }); continue; }
      const v = vorige(R, r);
      L.push({ id: r.id, titel: rechnungTitel(r, R), unter: sub, stand: standAus(zeilenBis(Z, R, r)), vorher: v ? standAus(zeilenBis(Z, R, v)) : new Map(), letzte: r === letzteAm && !geprueft(r) });
    }
    // laufendes Aufmaß, solange keine offene Rechnung es aufnimmt
    if (!letzteAm || geprueft(letzteAm)) {
      const v = vorige(R, null);
      L.push({ id: 'laufend', titel: R.length ? 'Aufmaß seit der letzten Rechnung' : 'Aufmaß (noch keine Rechnung)', unter: 'noch nicht abgerechnet',
        stand: standAus(zeilenBis(Z, R, null)), vorher: v ? standAus(zeilenBis(Z, R, v)) : new Map(), letzte: true });
    }
    return L;
  });

  // zu: gemerkte Knoten; ohne Eintrag ist die letzte Rechnung offen, die übrigen zu (wie bisher), Gliederungspunkte offen
  const [zu, setZuRoh] = createSignal<Record<string, boolean>>(holen(ZU, {}));
  const istZu = (k: string, vorgabe: boolean) => zu()[k] ?? vorgabe;
  const schalten = (k: string, vorgabe: boolean) => { const n = { ...zu(), [k]: !istZu(k, vorgabe) }; setZuRoh(n); merken(ZU, n); };

  const menge = (s: Map<string, number>) => (y: Zeile) => s.get(y.id) ?? 0;
  const summe = (s: Map<string, number>, L: Zeile[]) => {
    let g = 0, pr = 0;
    for (const q of L) { if (!zaehlt(q) || p.a.ep(q) == null) continue; g += gpMit(q, menge(s), p.a.ep); pr += gpMit(q, (y) => Math.max(lvMenge(y), menge(s)(y)), p.a.ep); }
    return [g, pr] as const;
  };
  const geld = (n: number) => (n ? eur(n) : '');
  const ganz = createMemo(() => { const s = staende().filter((x) => x.stand).at(-1); return s ? summe(s.stand!, positionen()) : [0, 0] as const; });

  const zeilen = (S: Stand) => {
    const aus: JSX.Element[] = [], gesperrt: [string, string][] = [];   // zugeklappte Gliederungspunkte: OZ-Präfix
    for (const q of positionen()) {
      const oz = String(q.werte.oz ?? '');
      if (gesperrt.some(([, z]) => oz.startsWith(z))) continue;
      const tiefe = ebene(q);
      if (q.werte.art === 'titel') {
        const k = `${S.id}:${q.id}`, z = istZu(k, false), [g, pr] = summe(S.stand!, unter(q));
        if (z) gesperrt.push([q.id, `${oz}.`]);
        aus.push(<tr class="amb-titel"><td style={{ 'padding-left': `calc(${2.2 + tiefe * 1.1}rem)` }}><span class="amb-knoten"><Klappe zu={z} onKlick={() => schalten(k, false)} /><Ordner offen={!z} /><b>{oz}</b> {String(q.werte.kurztext ?? '')}</span></td>
          <td /><td /><td /><td class="zahl">{geld(g)}</td><td class="zahl">{geld(pr)}</td></tr>);
        continue;
      }
      const m = S.stand!.get(q.id) ?? 0, d = m - (S.vorher!.get(q.id) ?? 0), ep = p.a.ep(q), lvM = zahl(q.werte.menge), ueber = lvM > 0 && m > lvM * 1.1;
      aus.push(<tr classList={{ still: !zaehlt(q) }} onDblClick={() => p.onPosition(S.id === 'laufend' ? null : S.id, q.id)} title="Doppelklick: in „Aufmaß erfassen“ zeigen">
        <td style={{ 'padding-left': `calc(${3.3 + tiefe * 1.1}rem)` }}>{oz} {String(q.werte.kurztext ?? '')}</td>
        <td class="zahl" classList={{ 'amb-ueber': ueber }} title={`LV-Menge ${zahlText(lvM)} ${String(q.werte.einheit ?? '')}`}>{istZuschlag(q.werte.art) ? '' : zahlText(m)}</td>
        <td class="zahl">{istZuschlag(q.werte.art) || Math.abs(d) < 1e-9 ? '' : `${d > 0 ? '+' : ''}${zahlText(d)}`}</td>
        <td class="zahl">{ep == null ? '' : `${eur(ep)}${istZuschlag(q.werte.art) ? ' %' : ''}`}</td>
        <td class="zahl">{ep == null || !zaehlt(q) ? '' : geld(gpMit(q, menge(S.stand!), p.a.ep))}</td>
        <td class="zahl">{ep == null || !zaehlt(q) ? '' : geld(gpMit(q, (y) => Math.max(lvMenge(y), menge(S.stand!)(y)), p.a.ep))}</td></tr>);
    }
    return aus;
  };

  return (
    <div class="amb">
      <table class="amb-tabelle" aria-label="Prüfung je Rechnung">
        <thead><tr><th>Bezeichnung</th><th class="zahl" title="aufgemessen bis zu dieser Rechnung (bei geprüften der festgehaltene Stand)">Menge</th><th class="zahl" title="neu seit der vorigen geprüften Rechnung">Zuwachs</th>
          <th class="zahl">EP</th><th class="zahl">GP</th><th class="zahl" title="größere aus LV- und Aufmaßmenge × EP des Auftrags">Prognose</th></tr></thead>
        <tbody>
          <tr class="amb-lv"><td><span class="amb-knoten"><Ordner offen /><b>{[p.lv.werte.nummer, p.lv.werte.name].filter(Boolean).join(' ')}</b></span></td><td /><td /><td />
            <td class="zahl">{geld(ganz()[0] * (1 - nachlass()))}</td><td class="zahl">{geld(ganz()[1] * (1 - nachlass()))}</td></tr>
          <For each={staende()}>{(S) => {
            const z = () => (S.stand ? istZu(S.id, !S.letzte) : true), s = () => (S.stand ? summe(S.stand, positionen()) : null);
            return (<>
              <tr class="amb-rechnung" classList={{ an: S.letzte }}><td style={{ 'padding-left': '1.1rem' }}><span class="amb-knoten">
                <Show when={S.stand} fallback={<span class="klappe-platz" />}><Klappe zu={z()} onKlick={() => schalten(S.id, !S.letzte)} /></Show>
                <b>{S.titel}</b> <small class="still-text">{S.unter}</small></span></td><td /><td /><td />
                <td class="zahl">{s() ? geld(s()![0] * (1 - nachlass())) : ''}</td><td class="zahl">{s() ? geld(s()![1] * (1 - nachlass())) : ''}</td></tr>
              <Show when={S.stand && !z()}>{zeilen(S)}</Show>
            </>);
          }}</For>
        </tbody>
      </table>
      <p class="still-text klein-text">Menge = aufgemessen bis zu dieser Rechnung (bei geprüften der festgehaltene Stand), Zuwachs = neu seit der vorigen geprüften Rechnung. Prognose = größere aus LV- und Aufmaßmenge × Auftragspreis. Orange: mehr als 110 % der LV-Menge. Summen der Rechnungen nach Nachlass.{p.a.rechnungen().some((r) => ketteVon(r) === null) ? ' Stundenlohnrechnungen zählen nicht für die Abschlagsrechnungen.' : ''}</p>
    </div>
  );
}
