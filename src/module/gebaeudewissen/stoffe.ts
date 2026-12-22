// Gebäudewissen – Rechenwerte der Baustoffe für den Durchstich der Außenwand (Bemessungswerte der Wärmeleitfähigkeit in der Art
// der DIN 4108-4). Vorläufig hier, bis das Datenmodell des Gebäudewissens steht – dann kommen sie aus dem Katalog „Baustoffe
// (Wärmeschutz)“ wie beim U-Wert-Rechner. Das Mauerwerk des Bestands ist selbst eine Annahme: Hochlochziegel mittlerer Rohdichte.
import type { Stoff } from '../waermeschutz/physik';

const stoff = (name: string, lambda: number | null, rho: number, mehr: Partial<Stoff> = {}): Stoff => ({ name, lambda, rho, mu: 10, c: 1000, ...mehr });
export const STOFFE: Record<string, Stoff> = {
  innenputz: stoff('Kalkgipsputz', 0.7, 1400), mauerwerk: stoff('Hochlochziegel-Mauerwerk (Bestand)', 0.58, 1400),
  luft: stoff('Luftschicht, ruhend', null, 1, { luft: true }), verblender: stoff('Vormauerziegel', 0.96, 2000),
  daemmung_alt: stoff('Dämmung im Bestand', 0.04, 30), daemmung_neu: stoff('EPS 032', 0.032, 20), aussenputz: stoff('Kalkzementputz', 1.0, 1800),
  gipskarton: stoff('Gipskartonplatte', 0.25, 800), holz: stoff('Nadelholz (Sparren)', 0.13, 500), daemmung_zwischen: stoff('Mineralwolle 035', 0.035, 30), daemmung_auf: stoff('PIR 023, kaschiert', 0.023, 30),
  beton: stoff('Stahlbeton', 2.3, 2400), daemmung_decke: stoff('Mineralwolle 035', 0.035, 30),
};
