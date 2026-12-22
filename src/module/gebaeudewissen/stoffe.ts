// Gebäudewissen – Rechenwerte für Schichten, die die Rechnung selbst vergibt: die vorhandene und die neue Dämmung, der Putz des neuen
// WDVS, die Schichten von Dach und oberster Decke (Bemessungswerte der Wärmeleitfähigkeit in der Art der DIN 4108-4). Die Schichten
// der Wand, wie sie gebaut wurde, stehen nicht mehr hier: Sie kommen aus dem Katalog „Bestandsaufbauten nach Baualter“ und rechnen mit
// den Baustoffen des Katalogs „Baustoffe (Wärmeschutz)“. Was hier noch steht, zieht mit Dach und Decken dorthin um.
import type { Stoff } from '../waermeschutz/physik';

const stoff = (name: string, lambda: number | null, rho: number, mehr: Partial<Stoff> = {}): Stoff => ({ name, lambda, rho, mu: 10, c: 1000, ...mehr });
export const STOFFE: Record<string, Stoff> = {
  innenputz: stoff('Kalkgipsputz', 0.7, 1400), luft: stoff('Luftschicht, ruhend', null, 1, { luft: true }),
  daemmung_alt: stoff('Dämmung im Bestand', 0.04, 30), daemmung_neu: stoff('EPS 032', 0.032, 20), aussenputz: stoff('Kalkzementputz', 1.0, 1800),
  gipskarton: stoff('Gipskartonplatte', 0.25, 800), holz: stoff('Nadelholz (Sparren)', 0.13, 500), daemmung_zwischen: stoff('Mineralwolle 035', 0.035, 30), daemmung_auf: stoff('PIR 023, kaschiert', 0.023, 30),
  beton: stoff('Stahlbeton', 2.3, 2400), daemmung_decke: stoff('Mineralwolle 035', 0.035, 30),
};
