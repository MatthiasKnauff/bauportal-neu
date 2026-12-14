// Projekt archivieren (Wunsch 14.12.2026, wie die Akquise): der Status „Archiviert“ verschiebt auch den Projektordner ins Archiv der Ablage,
// zurück an die alte Stelle, wenn der Status wieder wechselt – beides in einem Schritt am Server; Rückgängig ruft es umgekehrt.
import type { Zeile } from '../kern/befehl';
import type { Wert } from '../kern/modell';
import { feldWege } from './baukasten/detailkarte';
import { schrittExtern } from './unterbau/abgleich';
import { ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';

feldWege['projekt.status'] = (z: Zeile, w: Wert) => {
  const vorher = String(z.werte.status ?? ''), nachher = String(w ?? '');
  if (vorher !== 'archiviert' && nachher !== 'archiviert') return false;   // nur das Archiv bewegt den Ordner
  const los = (an: boolean, status: string) => ruf<{ ordner: string | null }>('/api/projekt/archiv', { id: z.id, an, status });
  const name = String(z.werte.name ?? 'Projekt'), an = nachher === 'archiviert';
  void (async () => {
    try {
      const r = await los(an, nachher);
      hinweis(an ? `„${name}“ archiviert${r.ordner ? ` – der Ordner liegt jetzt unter „${r.ordner}“` : ''}.` : `„${name}“ aus dem Archiv geholt${r.ordner ? ` – der Ordner liegt wieder unter „${r.ordner}“` : ''}.`);
      schrittExtern(an ? 'Projekt archiviert' : 'Projekt aus dem Archiv', { zurueck: async () => { await los(!an, vorher); }, wieder: async () => { await los(an, nachher); } });
    } catch (e) { fehlerMelden(e); }
  })();
  return true;
};
