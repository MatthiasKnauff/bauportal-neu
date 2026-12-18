// Kontakt aus einem Text (Wunsch 04.12.2026, Adressen → „Vom Bildschirm …“): aus dem, was die Texterkennung in einem Bildschirmausschnitt
// liest (Impressum, Mail-Signatur, Briefkopf, Visitenkarte), ein Vorschlag für einen neuen Kontakt – Firma bzw. Name, Ansprechpartner:in,
// Anschrift, Telefon, Mobil, E-Mail, Internet. Nur ein Vorschlag: die Vorschau zeigt alles zum Ändern, angelegt wird erst nach „Anlegen“.
// Reine Rechnung, im Browser und in den Tests gleich.

export interface KontaktVorschlag { name: string; art: 'firma' | 'bauherr'; anrede: string; ansprechpartner: string; funktion: string;
  strasse: string; plz: string; ort: string; telefon: string; mobil: string; email: string; web: string }

const RECHTSFORM = /\b(gmbh|mbh|ag|kg|ohg|gbr|ug|e\.\s?k\.|e\.\s?v\.|partg|& co)\b/i;
const FIRMA = /\b(gmbh|mbh|ag|kg|ohg|gbr|ug|e\.\s?k\.|e\.\s?v\.|partg|& co|inh\.|ingenieur|architekt|büro|planung|bau\w*|werk|dienst|service|handwerk|betrieb|stadt|amt|gemeinde|kreis|verwaltung)\b/i;
const STRASSE = /(straße|strasse|str\.|weg|allee|platz|ring|gasse|damm|ufer|chaussee|pfad|markt|hof|steig|wall|graben|berg|feld|kamp|siepen|stieg)\s*\d/i;
const TEL = /(?:\+\s?49|\(?0)[\d\s/()\-–.]{5,}\d/;
/** Mobilnetz (015x, 016x, 017x – auch +49 …): auch ohne „Mobil:“ davor eine Handynummer */
const MOBIL = /^(?:\+\s?49\s?\(?0?\)?\s?|0)1[5-7]\d/;
const nummer = (t: string) => (t.match(TEL)?.[0] ?? '').replace(/[–]/g, '-').replace(/\s+/g, ' ').trim();

export function kontaktAusText(text: string): KontaktVorschlag { return kontaktTeile(text).v; }

/** Wie kontaktAusText, dazu die Zeilen, die keinem Feld zugeordnet wurden (ohne Grußformel, Überschriften) – zum Ergänzen per Drag & Drop. */
export function kontaktTeile(text: string): { v: KontaktVorschlag; rest: string[] } {
  const v: KontaktVorschlag = { name: '', art: 'firma', anrede: '', ansprechpartner: '', funktion: '', strasse: '', plz: '', ort: '', telefon: '', mobil: '', email: '', web: '' };
  // Zeilen auch an „|“, „•“ und breiten Lücken trennen: Signaturen und Briefköpfe stehen oft in einer Zeile oder in Spalten nebeneinander
  const zeilen = text.replace(/\s*\((?:at|ät)\)\s*|\s*\[(?:at|ät)\]\s*|\s+@\s+/gi, '@').split(/\r?\n|\s*[|•·]\s*|\t+| {3,}/)
    .map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const genutzt = new Set<number>();
  zeilen.forEach((z, i) => {
    const mail = z.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/);
    if (mail && !v.email) { v.email = mail[0].toLowerCase(); genutzt.add(i); }
    const web = z.match(/\b(?:https?:\/\/)?(?:www\.)[\w-]+(?:\.[\w-]+)+(?:\/\S*)?/i) ?? (mail ? null : z.match(/\bhttps?:\/\/[\w-]+(?:\.[\w-]+)+(?:\/\S*)?/i)
      ?? z.match(/^(?:web|internet|homepage)?\s*:?\s*([a-z0-9][\w-]*(?:\.[\w-]+)*\.(?:de|com|net|org|eu|info|nrw|ruhr|biz))\/?$/i));
    if (web && !v.web) { v.web = (web[1] ?? web[0]).replace(/[.,;]+$/, ''); genutzt.add(i); }
    // ausgeschriebene Kennwörter auch ohne Doppelpunkt („Fax 0209 …“), einzelne Buchstaben nur mit („M: 0171 …“)
    if (/\b(mobil|handy|mobile)\b\s*[:.]?|\b(mob\.?|m)\s*[:.]/i.test(z) && TEL.test(z)) { if (!v.mobil) v.mobil = nummer(z.replace(/^.*?(mobile?|handy|mob\.?|m)\s*[:.]?/i, '')); genutzt.add(i); }
    else if ((/\b(fax|telefax)\b\s*[:.]?|\bf\s*[:.]/i.test(z)) && TEL.test(z) && !/\b(tel|telefon|fon)\b/i.test(z)) genutzt.add(i);
    else if (/\b(tel|telefon|fon|phone|t)\s*[:.]?/i.test(z) && TEL.test(z)) { const n = nummer(z.replace(/^.*?(tel(efon)?|fon|phone|t)\s*[:.]?/i, ''));
      if (MOBIL.test(n) && !v.mobil) v.mobil = n; else if (!v.telefon) v.telefon = n; genutzt.add(i); }
    const plzOrt = z.match(/\b(?:D-)?(\d{5})\s+([A-ZÄÖÜ][A-Za-zÄÖÜäöüß.\-/() ]*[A-Za-zÄÖÜäöüß)])/);
    if (plzOrt && !v.plz) {
      v.plz = plzOrt[1]!; v.ort = plzOrt[2]!.trim(); genutzt.add(i);
      const davor = z.slice(0, plzOrt.index).replace(/[,\s]+$/, '');   // „Musterstraße 1, 45127 Essen“ in einer Zeile
      if (davor && /\d/.test(davor)) v.strasse = davor;
      else if (i > 0 && !v.strasse && /\d/.test(zeilen[i - 1]!) && !TEL.test(zeilen[i - 1]!.replace(/\s\d+[a-z]?$/i, ''))) { v.strasse = zeilen[i - 1]!; genutzt.add(i - 1); }
    }
  });
  if (!v.strasse) { const i = zeilen.findIndex((z, k) => !genutzt.has(k) && STRASSE.test(z)); if (i >= 0) { v.strasse = zeilen[i]!; genutzt.add(i); } }
  // Telefon ohne Kennwort: die erste Nummer, die nicht PLZ, Straße oder Mobil ist
  if (!v.telefon) for (const [k, z] of zeilen.entries()) { if (genutzt.has(k) && !/@/.test(z)) continue;   // Fax- und Mobilzeilen sind keine Telefonnummer
    const r = z.replace(/[\w.+-]+@\S+/g, ' ').replace(/\b\d{5}\s+[A-ZÄÖÜ]\S*/g, ' ').replace(/\S*(straße|str\.|weg)\s*\d+\w?/gi, ' ');
    if (TEL.test(r) && !(v.mobil && nummer(r) === v.mobil)) { const n = nummer(r); genutzt.add(k); if (MOBIL.test(n)) { if (!v.mobil) v.mobil = n; continue; } v.telefon = n; break; } }
  // Name: die ersten freien Zeilen – eine Firma (Rechtsform, Büro …) wird Name, eine Person mit „Herr/Frau“ oder Vor- und Nachname Ansprechpartner:in
  const frei = zeilen.map((z, i) => ({ z, i })).filter((x) => !genutzt.has(x.i) && !/^(impressum|kontakt|anschrift|adresse|angaben gemäß.*|vertreten durch)\s*:?\s*$/i.test(x.z)
    && !/^((viele|beste|freundliche|herzliche|liebe)\s+grüße|mit freundlichen grüßen|grüße|mfg|lg|vg)\b/i.test(x.z)
    && !/^(ust|steuer|handelsregister|registergericht|hrb|amtsgericht|sitz)/i.test(x.z) && x.z.length <= 80);
  const vergeben = new Set<string>();
  // eine Zeile mit Rechtsform ist der Name, auch wenn davor schon ein Wort wie „Bauleitung“ nach Firma aussieht (18.12.2026)
  const mitRechtsform = frei.find((x) => RECHTSFORM.test(x.z));
  if (mitRechtsform) { v.name = mitRechtsform.z; vergeben.add(mitRechtsform.z); }
  for (const { z } of frei) {
    if (vergeben.has(z)) continue;
    const person = z.match(/^(?:(?:geschäftsführ\w*|inhaber\w*|vertreten durch|ansprechpartner\w*)\s*:?\s*)?(herr|frau)?\s*((?:dr\.|prof\.|dipl\.-?\w*\.?)\s*)*([A-ZÄÖÜ][a-zäöüß]+(?:[-\s][A-ZÄÖÜ][a-zäöüß]+){1,2})$/i);
    if (!v.name && FIRMA.test(z)) { v.name = z; vergeben.add(z); continue; }
    if (!v.ansprechpartner && person && !FIRMA.test(z)) { v.anrede = person[1] ? person[1][0]!.toUpperCase() + person[1].slice(1).toLowerCase() : ''; v.ansprechpartner = person[3]!; vergeben.add(z); continue; }
    if (!v.name) { v.name = z; vergeben.add(z); continue; }
    if (v.ansprechpartner && !v.funktion && z.length <= 40 && !/\d/.test(z)) { v.funktion = z.replace(/:\s*$/, ''); vergeben.add(z); }
  }
  // ohne Firma: eine Person allein ist Bauherr:in (Privatperson), ihr Name wird der Name
  if (!v.name && v.ansprechpartner) { v.name = v.ansprechpartner; v.ansprechpartner = ''; v.art = 'bauherr'; }
  else if (v.name && !FIRMA.test(v.name) && !v.ansprechpartner && /^[A-ZÄÖÜ][a-zäöüß]+(\s[A-ZÄÖÜ][a-zäöüß]+){1,2}$/.test(v.name)) v.art = 'bauherr';
  const gruss = /^((viele|beste|freundliche|herzliche|liebe)\s+grüße|mit freundlichen grüßen|grüße|mfg|lg|vg)\b|^(impressum|kontakt|anschrift|adresse)\s*:?\s*$/i;
  const rest = zeilen.filter((z, i) => !genutzt.has(i) && !vergeben.has(z) && !gruss.test(z));
  return { v, rest };
}
