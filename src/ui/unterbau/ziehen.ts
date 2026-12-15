// Ziehen mit der Maus über das ganze Fenster (Dialog verschieben, Spaltenbreite, Leiste, Rahmen aufziehen, Kärtchen, Pfosten, Zeilen …):
// losgelassen wird oft außerhalb des Elements – darum am Fenster lauschen. Ein Baustein statt derselben Zeilen an jeder Stelle.

/** bewegt bei jeder Bewegung, fertig beim Loslassen (auch beim Abbruch durch das Gerät) – danach ist alles abgemeldet.
 *  start: das Ereignis, mit dem das Ziehen begann – gelauscht wird an dessen Fenster (auch in einem losgelösten Fenster, 15.12.2026).
 *  escape: Escape bricht ab, wenn es true zurückgibt (dann ohne fertig). */
export function ziehenAmFenster(bewegt: (e: PointerEvent) => void, fertig?: (e: PointerEvent) => void, start?: UIEvent, escape?: () => boolean): void {
  const w = (start?.view as Window | null | undefined) ?? window;
  const ab = () => { w.removeEventListener('pointermove', bewegt); w.removeEventListener('pointerup', los); w.removeEventListener('pointercancel', los); w.removeEventListener('keydown', taste, true); };
  const los = (e: PointerEvent) => { ab(); fertig?.(e); };
  const taste = (e: KeyboardEvent) => { if (e.key === 'Escape' && escape?.()) { e.preventDefault(); e.stopPropagation(); ab(); } };
  w.addEventListener('pointermove', bewegt); w.addEventListener('pointerup', los); w.addEventListener('pointercancel', los);
  if (escape) w.addEventListener('keydown', taste, true);
}
