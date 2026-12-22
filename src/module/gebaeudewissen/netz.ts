// Gebäudewissen, Ebene 5 – das Regelwerk als Abhängigkeitsnetz. Eine Regel leitet einen Wert aus anderen ab; jedes Ergebnis merkt
// sich, worauf es beruht. Ändert sich eine Aussage, rechnet nur neu, was daran hängt (Grenze im Bauportal: 50 ms je Klick), und
// bei jeder Zahl lässt sich fragen, woher sie kommt. Reine Rechnung, keine Datenbank, keine KI.

export interface Regel<W = unknown> {
  ziel: string;                              // Name des Ergebnisses, z. B. „wand.u_ziel“
  aus: string[];                             // Namen der Eingänge: Aussagen („wand.laenge“) oder andere Ergebnisse
  rechne: (werte: Record<string, W>) => W;   // null/undefined, wenn ein Eingang fehlt
  text?: string;                             // die Regel in einem Satz, für „Woher kommt das?“
}

export class Netz<W = unknown> {
  private regeln = new Map<string, Regel<W>>();
  private wert = new Map<string, W>();
  private gueltig = new Set<string>();
  private nutzer = new Map<string, Set<string>>();   // Eingang → Ziele, die ihn lesen
  gerechnet = 0;                                     // wie oft eine Regel lief (für die Tests zum Tempo)

  constructor(regeln: Regel<W>[]) {
    for (const r of regeln) {
      this.regeln.set(r.ziel, r);
      for (const e of r.aus) { if (!this.nutzer.has(e)) this.nutzer.set(e, new Set()); this.nutzer.get(e)!.add(r.ziel); }
    }
  }

  /** Eine Aussage setzen: alles, was daran hängt, wird ungültig – und sonst nichts. */
  setze(name: string, w: W): void {
    if (this.wert.get(name) === w && this.gueltig.has(name)) return;
    this.wert.set(name, w); this.gueltig.add(name);
    const erste = this.nutzer.get(name);
    if (!erste) return;
    const offen = [...erste];
    while (offen.length) { const z = offen.pop()!; if (!this.gueltig.delete(z)) continue; const weiter = this.nutzer.get(z); if (weiter) for (const n of weiter) offen.push(n); }
  }

  lies(name: string): W | undefined {
    if (this.gueltig.has(name)) return this.wert.get(name);
    const r = this.regeln.get(name);
    if (!r) return this.wert.get(name);
    const werte: Record<string, W> = {};
    for (const e of r.aus) { const w = this.lies(e); if (w === undefined || w === null) { this.gueltig.add(name); this.wert.delete(name); return undefined; } werte[e] = w; }
    const w = r.rechne(werte); this.gerechnet++;
    this.wert.set(name, w); this.gueltig.add(name);
    return w;
  }

  /** Worauf ein Ergebnis beruht: die Aussagen (Blätter) und der Weg dorthin, jede Regel mit ihrem Satz. */
  herkunft(name: string): { aussagen: string[]; weg: { ziel: string; text: string; aus: string[] }[] } {
    const aussagen = new Set<string>(), weg: { ziel: string; text: string; aus: string[] }[] = [], gesehen = new Set<string>();
    const geh = (n: string) => {
      if (gesehen.has(n)) return; gesehen.add(n);
      const r = this.regeln.get(n);
      if (!r) { aussagen.add(n); return; }
      weg.push({ ziel: n, text: r.text ?? '', aus: r.aus });
      r.aus.forEach(geh);
    };
    geh(name);
    return { aussagen: [...aussagen], weg };
  }

  /** Was von einer Aussage abhängt (die „Auswirkungen“ – berechnet, nicht gespeichert). */
  folgen(name: string): string[] {
    const aus = new Set<string>(), offen = [...(this.nutzer.get(name) ?? [])];
    while (offen.length) { const z = offen.pop()!; if (aus.has(z)) continue; aus.add(z); offen.push(...(this.nutzer.get(z) ?? [])); }
    return [...aus];
  }
}
