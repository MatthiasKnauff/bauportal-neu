// Fachregel des Wärmeschutzes auf dem Server: Die Maßnahme nach Anlage 7 gehört zur Art des Bauteils. Wechselt die Art und passt die
// gewählte Maßnahme nicht mehr, gilt die erste der neuen Art – „keine Anforderung“ bleibt, wie es ist.
import { massnahmen } from '../module/waermeschutz/regeln';
import { regelAnmelden } from './protokoll';

export function waermeschutzRegelnAnmelden(): void {
  regelAnmelden('ws_bauteil', 'massnahme', {
    async vor(_c, b, vorher, werte) {
      if (!werte || b.art !== 'aendern' || !('typ' in werte) || 'massnahme' in ((b.werte ?? {}) as object)) return;   // Maßnahme vom Absender gesetzt
      const jetzt = String(vorher?.massnahme ?? ''), neu = massnahmen(String(werte.typ ?? ''));
      if (jetzt && !neu.some((m) => m.nr === jetzt)) werte.massnahme = neu[0]?.nr ?? '';
    },
  });
}
