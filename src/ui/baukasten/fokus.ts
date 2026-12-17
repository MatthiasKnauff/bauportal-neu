// Baustein „Fokus“: ein gerade entstehendes Feld oder einen Knopf anwählen (Bearbeiten in der Zeile, Umbenennen, Rückfrage …).
// Als ref nutzbar: ref={fokus} – oder mit etwas danach (alles markieren, nur den Namen ohne Endung): ref={(el) => fokus(el, () => el.select())}.
// Das Element hängt beim Aufruf von ref noch nicht im Dokument; erst danach (Microtask) nimmt es den Fokus an.

export function fokus(el: HTMLElement, danach?: () => void): void {
  queueMicrotask(() => { el.focus(); danach?.(); });
}
