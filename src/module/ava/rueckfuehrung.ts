// LV → Gebäudemodell zurück (Wunsch 05.12.2026): Änderungen im LV bleiben im LV. Der Pfeil ↩ am Ende einer Zeile gibt sie gezielt
// ins Modell zurück – nur an die eine Schicht, aus der die Zeile kommt (ein Schichtbauteil geht oft auf mehrere Gewerke):
// · Schicht ohne Baudaten-Position: Kurztext „Material, d = 17,5 cm“ → Material und Dicke der Schicht (damit rechnen Wärmeschutz und Kosten neu)
// · Aufbau ohne Schichten: Kurztext → Bezeichnung des Aufbaus
// · Position aus den Baudaten durch eine andere ersetzt: die Nummer in der Schicht (bzw. im Aufbau) tauschen
// Mengen gehen nicht zurück – sie sind die Summe der Bauteile (dort ändern). Reine Rechnung, ohne Oberfläche.
import type { Werte } from '../../kern/modell';
import { teileLesen } from '../gebaeudemodell/baukasten';
import { MODELL } from './modellplan';

type E = { id: string; werte: Werte };
export interface Rueckgabe { befehle: { objekt: string; art: 'aendern'; objektId: string; werte: Werte }[]; was: string }

const zahl = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
/** „Kalksandstein, d = 17,5 cm“ → Material und Dicke (ohne Dicke: nur das Material). */
export function schichtAusText(t: string): { material: string; dicke?: number } {
  const m = /^(.*?),?\s*d\s*=\s*([\d.,]+)\s*cm\s*$/i.exec(t.trim());
  return m && m[1]!.trim() ? { material: m[1]!.trim(), dicke: zahl(m[2]!) } : { material: t.trim() };
}
const tausche = (json: unknown, alt: string, neu: string) => JSON.stringify(teileLesen(json).map(([c, f]) => [c === alt ? neu : c, f]));

/** Was ↩ für diese Zeile ins Modell gibt (herkunft: die Bauteile der Zeile laut Modell) – oder null, wenn die Änderung nicht zurück kann (z. B. nur die Menge). */
export function rueckgabe(p: E, herkunft: string[], geaendert: string[], bauteile: Record<string, E | undefined>, aufbauten: Record<string, E | undefined>, schichten: E[]): Rueckgabe | null {
  const k = String(p.werte.quelle ?? '').split('|');
  if (k[0] !== MODELL) return null;
  const befehle: Rueckgabe['befehle'] = [], was: string[] = [];
  const kurz = String(p.werte.kurztext ?? '').trim(), neuCode = String(p.werte.katalog ?? '');
  if (k[1] !== 'L' && k.length >= 5) {
    const aid = k[2]!, sid = k[3]!, code = k.length >= 6 ? k[4]! : '';
    if (code) {
      if (!neuCode || neuCode === code) return null;   // Text einer Baudaten-Position: bleibt im LV
      const ziel = sid === 'fest' ? aufbauten[aid] : schichten.find((s) => s.id === sid);
      if (!ziel) return null;
      befehle.push({ objekt: sid === 'fest' ? 'aufbau' : 'aufbau_schicht', art: 'aendern', objektId: ziel.id, werte: { teile: tausche(ziel.werte.teile, code, neuCode) } });
      befehle.push({ objekt: 'lv_position', art: 'aendern', objektId: p.id, werte: { quelle: [...k.slice(0, 4), neuCode, ...k.slice(5)].join('|') } });
      was.push(`Position ${code} → ${neuCode}`);
    } else if (geaendert.includes('kurztext') && kurz) {
      if (sid === '-') { const a = aufbauten[aid]; if (!a) return null; befehle.push({ objekt: 'aufbau', art: 'aendern', objektId: aid, werte: { name: kurz } }); was.push(`Aufbau heißt „${kurz}“`); }
      else {
        const s = schichten.find((x) => x.id === sid); if (!s) return null;
        const neu = schichtAusText(kurz), w: Werte = {};
        if (neu.material !== String(s.werte.material ?? '')) w.material = neu.material;
        if (neu.dicke != null && neu.dicke !== Number(s.werte.dicke ?? NaN)) w.dicke = neu.dicke;
        if (!Object.keys(w).length) return null;
        befehle.push({ objekt: 'aufbau_schicht', art: 'aendern', objektId: sid, werte: w });
        was.push(`Schicht: ${[w.material != null ? `Material „${String(w.material)}“` : '', w.dicke != null ? `d = ${String(w.dicke).replace('.', ',')} cm` : ''].filter(Boolean).join(', ')}`);
      }
    }
  } else if (k[1] === 'L' && neuCode) {
    // je Leistung: die Nummer steht vorletzt; in allen Aufbauten der Bauteile dieser Zeile tauschen
    const code = k[k.length - 2]!;
    if (neuCode === code) return null;
    const aids = new Set(herkunft.map((b) => String(bauteile[b]?.werte.aufbau ?? '')).filter(Boolean));
    for (const aid of aids) {
      const a = aufbauten[aid]; if (a && teileLesen(a.werte.teile).some(([c]) => c === code)) befehle.push({ objekt: 'aufbau', art: 'aendern', objektId: aid, werte: { teile: tausche(a.werte.teile, code, neuCode) } });
      for (const s of schichten.filter((x) => x.werte.aufbau === aid && teileLesen(x.werte.teile).some(([c]) => c === code)))
        befehle.push({ objekt: 'aufbau_schicht', art: 'aendern', objektId: s.id, werte: { teile: tausche(s.werte.teile, code, neuCode) } });
    }
    if (!befehle.length) return null;
    befehle.push({ objekt: 'lv_position', art: 'aendern', objektId: p.id, werte: { quelle: [...k.slice(0, -2), neuCode, k[k.length - 1]!].join('|') } });
    was.push(`Position ${code} → ${neuCode}`);
  }
  return befehle.length ? { befehle, was: was.join(' · ') } : null;
}
