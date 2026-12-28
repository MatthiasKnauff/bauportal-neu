// Ausdruck der Kostenermittlung (wie bisher „Drucken …“ der App Kosten): Zusammenfassung mit Stufe und Summen, Kosten nach DIN 276,
// Genauigkeit und die Bauteile mit Menge × Preis. Gerechnet wird aus dem festgehaltenen Stand und den Ansätzen von Hand – im Browser
// und auf dem Server gleich (rechnen.ts); welche Teile gedruckt werden, stellt man am Ausdruck ein (Blöcke an/aus).
import type { DruckTabelle, Druckquelle, Hole } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { STUFEN } from './beipackzettel';
import { ansaetzeAus, ZIEL_QUELLE, einstellungen, kostenzeilen, rechnen, standLesen, type Ergebnis } from './rechnen';
import { euro0, prozentText as pz, zahlBis } from '../../kern/werttext';
import { GRADE, gradVon, istBelegt, stufeImSatz } from './grad';


/** Die Rechnung einer Kostenermittlung aus dem, was die Druckquelle geholt hat. */
function ergebnis(hole: Hole, e: { id: string; werte: Werte }): Ergebnis {
  return rechnen(kostenzeilen(standLesen(e.werte.stand) ?? [], ansaetzeAus(hole('kostenansatz', 'version', String(e.werte.version ?? '')))), einstellungen(e.werte));
}
const kgNamen = (hole: Hole) => new Map([...hole('kostengruppe', 'ebene', '1'), ...hole('kostengruppe', 'ebene', '2')].map((k) => [String(k.werte.nummer), String(k.werte.name ?? '')]));
const braucht = [{ objekt: 'kostenansatz', feld: 'version', wert: 'version' }, { objekt: 'kostengruppe', feld: 'ebene', fest: '1' }, { objekt: 'kostengruppe', feld: 'ebene', fest: '2' }] as Druckquelle['braucht'];

export const DRUCKQUELLEN: Record<string, Druckquelle> = {
  'baukosten.zusammenfassung': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => {
      const c = ergebnis(hole, e), s = einstellungen(e.werte), st = STUFEN.find((x) => x.wert === s.stufe)?.titel ?? '';
      const z = (t: string, v: number) => ({ zellen: [t, euro0(v)] });
      return [{ titel: st, spalten: [{ titel: 'Kostengruppe' }, { titel: 'Betrag', rechts: true }], zeilen: [
        z('300 Bauwerk – Baukonstruktionen', c.kg300), ...(c.be ? [z(`darin Baustelleneinrichtung (${zahlBis(s.be, 2)} %)`, c.be)] : []), z('400 Bauwerk – Technische Anlagen', c.kg400), ...(c.extra ? [z('weitere Kostengruppen', c.extra)] : []),
        z(`Unvorhergesehenes (${zahlBis(s.risiko, 2)} %)`, c.risiko), z(s.nk_fest != null ? '700 Baunebenkosten (fest)' : `700 Baunebenkosten (${zahlBis(s.nk, 2)} %)`, c.nk),
        z('Summe netto', c.total), z(`Umsatzsteuer (${zahlBis(s.mwst, 2)} %)`, c.mwst), z('Summe brutto', c.brutto)] }];
    },
  },
  'baukosten.din': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => {
      const c = ergebnis(hole, e), n = kgNamen(hole), s = einstellungen(e.werte);
      const z = (k: string, v: number) => ({ zellen: [k, n.get(k) ?? '', euro0(v)] });
      const unter = (h: string) => Object.entries(c.kg2).filter(([k]) => k[0] === h).sort().map(([k, v]) => z(k, v));
      const weitere = (vor: boolean) => Object.entries(c.kg1).filter(([k]) => k !== '300' && k !== '400' && k !== '700' && (vor ? k < '300' : k > '400')).sort().map(([k, v]) => z(k, v));
      return [{ spalten: [{ titel: 'KG' }, { titel: 'Bezeichnung' }, { titel: 'Betrag', rechts: true }], zeilen: [
        ...weitere(true), z('300', c.kg300), ...unter('3'), z('400', c.kg400), ...unter('4'), ...weitere(false), ...(c.ohneKg ? [{ zellen: ['', 'ohne Kostengruppe', euro0(c.ohneKg)] }] : []),
        { zellen: ['', `Unvorhergesehenes (${zahlBis(s.risiko, 2)} %)`, euro0(c.risiko)] }, z('700', c.nk), { zellen: ['', 'Summe netto', euro0(c.total)] }] }];
    },
  },
  'baukosten.genauigkeit': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => {
      const c = ergebnis(hole, e), g = c.genau; if (!g) return [];
      // was die Mengen hergeben, steht auch auf dem Papier – aus dem festgehaltenen Stand; ohne Angabe, woher sie kommen (Excel-Liste, Stände von früher), steht nichts da
      const m = c.zeilen.some((z) => z.stufe) ? gradVon(String(einstellungen(e.werte).stufe), { nutzflaeche: 0, bgf: 0 }, c.zeilen, (z) => istBelegt(z.stufe)) : null;
      return [{ spalten: [{ titel: '' }, { titel: '', rechts: true }], zeilen: [
        { zellen: ['Band (90 % Wahrscheinlichkeit)', `${euro0(g.unten)} – ${euro0(g.oben)}`] }, { zellen: ['Abweichung', `−${pz(g.minus)} / +${pz(g.plus)}`] },
        { zellen: ['Ziel der Stufe', `±${g.ziel[0]}–${g.ziel[1]} %`] }, { zellen: ['Preise (Spannen der Positionen)', `±${pz(g.teile.preise)}`] },
        { zellen: ['Markt, Index, Region', `±${pz(g.teile.markt)}`] }, { zellen: ['Mengen (nach Herkunft)', `±${pz(g.teile.mengen)}`] },
        ...(g.offen ? [{ zellen: ['ohne Preis (offen)', String(g.offen)] }] : []), ...(m ? [{ zellen: ['Mengen des Modells', `FGK ${m.grad} – ${GRADE[m.grad]}`] }, ...(m.reicht ? [] : [{ zellen: [`Für ${stufeImSatz(String(einstellungen(e.werte).stufe)).fuer} reichen die Mengen noch nicht: ${m.fehlt.join(', ')}`, ''] }])] : []), { zellen: [`Ziel: ${ZIEL_QUELLE}`, ''] }] }];
    },
  },
  'baukosten.bauteile': {
    braucht,
    tabellen: (hole, e): DruckTabelle[] => {
      const c = ergebnis(hole, e);
      return [{ spalten: [{ titel: 'Bauteil' }, { titel: 'KG' }, { titel: 'Menge', rechts: true }, { titel: 'EP', rechts: true }, { titel: 'Betrag', rechts: true }],
        zeilen: [...c.zeilen.map((z) => ({ zellen: [[z.name, z.aufbau].filter(Boolean).join(' – '), z.kg, `${zahlBis(z.menge, 2)} ${z.einheit}`, z.ep == null ? 'offen' : `${zahlBis(z.ep, 2)} €`, euro0(z.betrag)] })),
          { zellen: ['Summe Bauteile', '', '', '', euro0(c.bauwerk + c.extra)] }] }];
    },
  },
};
