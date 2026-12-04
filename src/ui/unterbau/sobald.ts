// Etwas tun, sobald ein Element da ist (z. B. nach dem Öffnen einer Ansicht das Feld, zu dem ein Treffer springt) – statt einer geratenen
// Wartezeit: sofort, wenn es schon da ist, sonst bei der ersten Änderung im Dokument, die es bringt; nach der Grenze gibt es auf.

export function sobaldDa<T>(finden: () => T | null | undefined, tun: (x: T) => void, o: { grenzeMs?: number; sonst?: () => void } = {}): void {
  const jetzt = finden();
  if (jetzt) { tun(jetzt); return; }
  const mo = new MutationObserver(() => { const x = finden(); if (x) { ende(); tun(x); } });
  const uhr = setTimeout(() => { ende(); o.sonst?.(); }, o.grenzeMs ?? 5000);
  const ende = () => { mo.disconnect(); clearTimeout(uhr); };
  mo.observe(document.body, { childList: true, subtree: true });
}
