// Gebäudemodell: Was ein Ablauf über das Gebäude vorbereitet, geht wie von einem Gerät als Aussage oder Beziehung mit Beleg – der Server nimmt Werte
// errechneter Felder nicht mehr direkt an (Sperre, 27.12.2026). `alsGesagt` übersetzt dafür die Befehle eines Ablaufs: Der Baustein behält Bezeichnung,
// Kennung, Reihenfolge und Positionen, alles andere wird gesagt; eine Änderung mit demselben Beleg ändert dieselbe Aussage.
const TEIL = ['gehoert_zu', 'gebaeudeteil'], HAUS = { gebaeude: ['gehoert_zu', 'gebaeude'] }, hat = (rolle) => ['hat_aufbau', 'aufbau', rolle];
const SAGT = {
  gebaeudeteil: { felder: [], enden: HAUS },
  zone: { felder: ['umriss', 'unten', 'oben'], enden: { ...HAUS, geschoss: ['gehoert_zu', 'geschoss'] } },
  leistung: { felder: ['menge', 'einheit'], enden: { massnahme: ['gehoert_zu', 'massnahme'], raum: ['gehoert_zu', 'raum'], aufbau: ['hat_aufbau', 'aufbau'] } },
  geschoss: { felder: ['ebene', 'hoehe', 'flaeche', 'umriss', 'unten', 'oben'], enden: { ...HAUS, gebaeudeteil: TEIL } },
  raum: { felder: ['nutzung', 'flaeche', 'hoehe', 'umfang', 'volumen', 'temperaturzone', 'fliesen'], enden: { geschoss: ['gehoert_zu', 'geschoss'], gebaeudeteil: TEIL, zone: ['gehoert_zu', 'zone'], boden: hat('boden'), wand: hat('wand'), wand_rest: hat('wand_rest'), decke: hat('decke') } },
  aufbau: { felder: ['art', 'u_wert'], enden: {} },
  aufbau_schicht: { felder: ['material', 'dicke', 'lambda', 'mu', 'sd', 'gefach_breite', 'gefach_abstand', 'gefach_flucht'], enden: { aufbau: ['gehoert_zu', 'aufbau'], baustoff: ['besteht_aus', 'baustoff'], gefach_baustoff: ['besteht_aus', 'baustoff', 'gefach'] } },
  bauteil: { felder: ['art', 'lage', 'tragend', 'gewerk', 'menge', 'einheit', 'abmessung', 'laenge', 'hoehe', 'dicke', 'flaeche_brutto', 'flaeche', 'volumen', 'bruestung', 'zuschlag', 'material'],
    enden: { geschoss: ['gehoert_zu', 'geschoss'], gebaeudeteil: TEIL, raum: ['gehoert_zu', 'raum'], wand: ['sitzt_in', 'bauteil'], aufbau: ['hat_aufbau', 'aufbau'] } },
};
const GIBT_ES = { bestand: [['bestand', 'ja']], abbruch: [['bestand', 'ja'], ['ziel', 'nein']], neu: [['ziel', 'ja']] };
const gesagt = new Map(), wo = new Map();   // was dieser Ablauf schon gesagt hat: Aussage je Träger, Eigenschaft und Beleg · Projekt und Version je Baustein
/** `sonst`: der Zustand, für den etwas gilt, wenn das Feld „Zustand“ des Bausteins nicht sagt, dass es ihn heute gibt. */
export function alsGesagt(befehle, beleg, sonst = 'ziel') {
  return befehle.flatMap((b) => {
    const m = SAGT[b.objekt], art = b.art ?? 'aendern';
    if (!m || !b.werte || (art !== 'anlegen' && art !== 'aendern')) return [b];
    const { herkunft: _h, beleg: eigener, ...kopf } = b, mit = eigener ?? beleg, vorgang = b.vorgang ?? crypto.randomUUID(), rest = {}, dazu = [];
    if (art === 'anlegen') wo.set(b.objektId, { z: { projekt: b.werte.projekt, version: b.werte.version }, zustand: ['bestand', 'abbruch'].includes(b.werte.zustand) ? 'bestand' : sonst });
    const { z, zustand } = wo.get(b.objektId);
    const sag = (objekt, schluessel, werte, neu) => { const k = [b.objektId, schluessel, mit].join('|'), da = gesagt.get(k), id = da ?? crypto.randomUUID(); gesagt.set(k, id);
      dazu.push({ objekt, art: da ? 'aendern' : 'anlegen', objektId: id, vorgang, werte: da ? werte : { ...z, ...werte, ...neu, zustand: neu.zustand ?? zustand, beleg: mit } }); };
    for (const [k, w] of Object.entries(b.werte)) {
      // geleert: Was dieser Beleg dazu gesagt hat, entfällt
      if (w === null && (m.enden[k] || m.felder.includes(k))) { const weg = `${b.objektId}|${m.enden[k] ? '>' : ''}${k}|${mit}`; if (gesagt.has(weg)) dazu.push({ objekt: m.enden[k] ? 'beziehung' : 'angabe', art: 'loeschen', objektId: gesagt.get(weg), vorgang }); gesagt.delete(weg); continue; }
      if (m.enden[k]) sag('beziehung', `>${k}`, { nach: w }, { von: b.objektId, von_art: b.objekt, art: m.enden[k][0], nach_art: m.enden[k][1], ...(m.enden[k][2] ? { rolle: m.enden[k][2] } : {}) });
      else if (m.felder.includes(k)) sag('angabe', k, typeof w === 'number' ? { zahl: w } : { wort: String(w) }, { traeger: b.objektId, traeger_art: b.objekt, eigenschaft: k });
      else if (k === 'zustand') for (const [fuer, wort] of GIBT_ES[w || 'neu']) sag('angabe', `gibt_es ${fuer}`, { wort }, { traeger: b.objektId, traeger_art: b.objekt, eigenschaft: 'gibt_es', zustand: fuer });
      else rest[k] = w;
    }
    return [...(art === 'anlegen' || Object.keys(rest).length ? [{ ...kopf, werte: rest, vorgang }] : []), ...dazu];
  });
}
/** Ein Beleg für einen Ablauf, der noch keinen hat – ab Werk „Prüfablauf“, gemessen, Stufe A. */
export async function pruefbeleg(seite, basis, projekt, quelle = 'Prüfablauf', stufe = 'A') {
  const id = crypto.randomUUID();
  await seite.request.post(basis + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'beleg', art: 'anlegen', objektId: id, werte: { projekt, quelle, methode: 'gemessen', stufe } }] } });
  return id;
}
