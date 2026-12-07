// Baustein „Kreuz“: das ✕ oben rechts zum Schließen – nur dort, wo es keine Knöpfe unten gibt (frei schwebende Fenster, das Feld
// „Spalten“, Hinweise, eingeblendete Karten). Fenster mit OK/Abbrechen (Dialog) haben bewusst keins: sie schließen nur über ihre Knöpfe.
// Überall gleich groß und gut zu treffen (Wunsch 07.12.2026: die Kreuze waren zu klein und uneinheitlich × / ✕).
export function Kreuz(p: { titel: string; onZu: () => void; hinweis?: string; aufDunkel?: boolean }) {
  return <button type="button" class="kreuz" classList={{ 'auf-dunkel': !!p.aufDunkel }} aria-label={p.titel} title={p.hinweis ?? p.titel} onClick={() => p.onZu()}>✕</button>;
}
