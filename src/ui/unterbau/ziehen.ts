// Ziehen mit der Maus über das ganze Fenster (Dialog verschieben, Spaltenbreite, Leiste, Rahmen aufziehen): losgelassen wird oft
// außerhalb des Elements – darum am Fenster lauschen. Ein Baustein statt derselben drei Zeilen an jeder Stelle.

/** bewegt bei jeder Bewegung, fertig beim Loslassen (auch beim Abbruch durch das Gerät) – danach ist alles abgemeldet. */
export function ziehenAmFenster(bewegt: (e: PointerEvent) => void, fertig?: (e: PointerEvent) => void): () => void {
  const los = (e: PointerEvent) => {
    removeEventListener('pointermove', bewegt); removeEventListener('pointerup', los); removeEventListener('pointercancel', los);
    fertig?.(e);
  };
  addEventListener('pointermove', bewegt); addEventListener('pointerup', los); addEventListener('pointercancel', los);
  /** das Ziehen von außen beenden (ohne fertig) – z. B. wenn das Fenster beim Erreichen des Rands hinausgeht */
  return () => { removeEventListener('pointermove', bewegt); removeEventListener('pointerup', los); removeEventListener('pointercancel', los); };
}
