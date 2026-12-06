// Übertrag auf Folgeseiten (Layouteditor L3, entschieden 29.11.2026): Bricht ein Leistungsverzeichnis auf die nächste Seite um, steht unten
// „Übertrag“ mit der laufenden Summe des Titels und oben auf der nächsten Seite noch einmal; die Kopfzeile der Tabelle wiederholt sich
// (thead). „Neue Seite davor/dahinter“ an einer Position bricht dort um – auch mit Übertrag.
// Läuft im fertigen Blatt (Vorschau und – als eingebettetes Skript – im Druckdienst): misst die Zeilen und setzt die Umbrüche selbst.
// Die Funktion braucht nichts von außen (sie wird für das PDF als Text eingebettet).

export interface UebertragMasse {
  hoeheMm: number;     // nutzbare Höhe einer Seite (Papier minus Rand oben/unten)
  breiteMm: number;    // Breite des Satzspiegels (zum Umrechnen, wenn die Vorschau gezoomt ist)
  streifenMm: number;  // auf den Folgeseiten oben frei (Felder „auf allen Seiten“ eines Layouts), sonst 0
  ersteHoeheMm?: number;   // nutzbare Höhe der ersten Seite, wenn sie anders ist (Briefbogen nur auf der ersten Seite)
}

export function uebertragSetzen(wurzel: ParentNode, o: UebertragMasse): void {
  const px = 96 / 25.4, H = (o.hoeheMm - 4) * px, H1 = ((o.ersteHoeheMm ?? o.hoeheMm) - 4) * px, S = o.streifenMm * px;   // 4 mm Luft: lieber etwas früher umbrechen als zu spät
  // eigene Zeile: die Funktion wird als Text ins PDF eingebettet und darf nichts einbinden
  const geld = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  for (const tabelle of Array.from(wurzel.querySelectorAll<HTMLTableElement>('table.lv-tabelle'))) {
    const seite = tabelle.closest('.seite') as HTMLElement | null;
    if (!seite || tabelle.dataset.uebertrag === 'fertig') continue;
    tabelle.dataset.uebertrag = 'fertig';
    const r0 = seite.getBoundingClientRect(), mass = r0.width / (o.breiteMm * px) || 1;   // gezoomte Vorschau: zurück auf Papier-px
    const hoch = (el: Element) => el.getBoundingClientRect().height / mass;
    const preise = tabelle.dataset.preise === 'ja';
    const kopf = tabelle.tHead ? hoch(tabelle.tHead) : 0, zeileH = 7 * px;
    // wo die Tabelle auf ihrer Seite beginnt: die erste Seite ganz, danach je Seite ohne den Streifen oben. Steht davor eine erzwungene
    // neue Seite (Block „umbruch“, z. B. nach dem Deckblatt), zählt erst ab dort – am Bildschirm läuft der Inhalt ohne Seiten durch.
    const brueche = Array.from(seite.querySelectorAll('.umbruch')).filter((u) => u.compareDocumentPosition(tabelle) & 4);   // 4: steht vor der Tabelle
    const bruch = brueche[brueche.length - 1];
    const start = (tabelle.getBoundingClientRect().top - (bruch ? bruch.getBoundingClientRect().bottom : r0.top)) / mass;
    let erste = !bruch && start < H1;   // die Tabelle beginnt auf der ersten Seite (mit eigener Höhe)
    let y = bruch ? S + (start % (H - S)) : erste ? start : S + ((start - H1) % (H - S));
    y += kopf;
    let summe = 0, zwingen = false;
    const zeile = (klasse: string, text: string) => {
      const tr = document.createElement('tr'); tr.className = klasse;
      tr.innerHTML = `<td class="oz"></td><td colspan="4">${text}</td><td class="betrag">${preise ? geld(summe) : ''}</td>`;
      return tr;
    };
    for (const tr of Array.from(tabelle.tBodies[0]?.rows ?? [])) {
      if (tr.dataset.titel === '1') summe = 0;   // neuer Titel der obersten Ebene: neue laufende Summe
      const h = hoch(tr), vor = tr.classList.contains('seite-vor');
      const oben = S + kopf + zeileH;
      if ((zwingen || vor || y + h + zeileH > (erste ? H1 : H)) && y > oben + 1) {
        tr.parentNode!.insertBefore(zeile('lv-uebertrag', 'Übertrag'), tr);
        tr.parentNode!.insertBefore(zeile('lv-uebertrag oben', 'Übertrag'), tr);   // bricht um (break-before) – steht oben auf der neuen Seite
        tr.classList.remove('seite-vor');
        y = oben; erste = false;
      }
      zwingen = tr.classList.contains('seite-nach'); tr.classList.remove('seite-nach');
      y += h;
      summe += Number(tr.dataset.gp ?? 0) || 0;
    }
  }
}
