// Schichtarten – das gemeinsame Vokabular für die Lagen eines Bauteils (22.12.2026). Der Bestand (aus dem Wissen über das Gebäude),
// das Ziel (aus den Bauteilvorlagen) und der Rückbau (Rückbau-Vorlagen des Katalogs, Feld „deckt“) sprechen damit über dieselben
// Dinge: Eine Rückbau-Variante sagt, welche Schichtarten ihr Abbruch mit abdeckt – der Estrich seine Dämmschicht, die Deckung ihre
// Lattung, das Fenster seine Fensterbänke. So zählt der Zustandsvergleich nichts doppelt und nichts gar nicht.
// Der Katalog (Zweig „kataloge“, Bauteil-Baukasten ab Fassung 2) verwendet genau diese Schlüssel.
export const SCHICHTARTEN = {
  aussenputz: 'Außenputz', wdvs_putz: 'Putz des WDVS', wdvs_daemmung: 'Dämmung des WDVS', fassadenbekleidung: 'Fassadenbekleidung', unterkonstruktion: 'Unterkonstruktion',
  verblender: 'Vormauerschale', kerndaemmung: 'Kerndämmung', luftschicht: 'Luftschicht', mauerwerk: 'Mauerwerk', stahlbeton: 'Stahlbeton',
  innenputz: 'Innenputz', deckenputz: 'Deckenputz', wandfliesen: 'Wandfliesen', wandbekleidung: 'Wandbekleidung', vorsatzschale: 'Vorsatzschale', tapete: 'Tapete', trockenbauwand: 'Trockenbauwand',
  bodenbelag: 'Bodenbelag', estrich: 'Estrich', trennlage: 'Trennlage', trittschalldaemmung: 'Trittschalldämmung', unterdecke: 'Unterdecke',
  holzbalkendecke: 'Holzbalkendecke', dielung: 'Dielung', einschub: 'Einschub',
  deckung: 'Dachdeckung', lattung: 'Lattung', konterlattung: 'Konterlattung', kies: 'Kies', flachdach_abdichtung: 'Abdichtung', flachdach_daemmung: 'Dämmung des Flachdachs', dampfsperre: 'Dampfsperre',
  zwischensparrendaemmung: 'Dämmung zwischen den Sparren', daemmung: 'Dämmung', dachstuhl: 'Dachstuhl', sparren: 'Sparren',
  fenster: 'Fenster', blendrahmen: 'Blendrahmen', fensterbank_innen: 'Fensterbank innen', fensterbank_aussen: 'Fensterbank außen', rollladen: 'Rollladen', tuer: 'Tür', zarge: 'Zarge',
  schornstein: 'Schornstein',
  // ab Fassung 3 des Bauteil-Baukastens
  sockelleiste: 'Sockelleiste', dachflaechenfenster: 'Dachflächenfenster', sonnenschutz: 'Sonnenschutz (Raffstore, Markise)', gelaender: 'Geländer', handlauf: 'Handlauf',
  // Wände, deren Schichten der Katalog der Bestandsaufbauten nicht einzeln führt (gerechnet wird mit dem amtlichen Pauschalwert)
  fachwerk: 'Fachwerkwand', holzwand: 'Holzständer- oder Holztafelwand', betonfertigteil: 'Beton-Fertigteilwand', massivwand: 'Massive Wand (sonstige Bauart)', massivdecke: 'Massivdecke (Ziegel, Hohlstein)',
} as const;
export type Schichtart = keyof typeof SCHICHTARTEN;
/** Schadstoffe, zu denen der Katalog eigene Entsorgungs- und Analysevarianten führt. */
export const SCHADSTOFFE = { hbcd: 'HBCD im Dämmstoff', asbest: 'Asbest', kmf: 'alte Mineralwolle', pak: 'PAK (Teer, Ruß, Kleber)', holzschutz: 'Holzschutzmittel' } as const;
export type Schadstoff = keyof typeof SCHADSTOFFE;
