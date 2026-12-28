// E-Rechnung für Honorarrechnungen (XRechnung 3.0, Syntax CII – EN 16931): dieselben Zahlen wie im Ausdruck, aus dem Stand der
// Rechnung (druck.ts). Je Bestandteil eine Zeile – Leistungsphasen (bzw. Pauschal-/Aufwandshonorar), Umbauzuschlag, Nebenkosten,
// Fremdleistungen –, frühere Rechnungen als Zeilen mit negativem Betrag; die Summe der Zeilen ist der Rechnungsbetrag netto.
// Läuft im Browser und in den Tests gleich. Fehlt etwas, das die XRechnung verlangt, sagt fehlt(), was – erzeugt wird dann nichts.
import type { Stand } from './druck';
import { abzugVon } from './rechnen';
import { euro, mengeText, prozentText, rund2 } from '../../kern/werttext';
import { xmlText as esc } from '../../kern/xml';
import { datumText } from '../../kern/datum';

export interface ERechnungDaten {
  nr: string; datum: string; art: string;                         // art: abschlag | schluss
  text?: string; zahlungsziel: number;                              // Tage
  leistung: string;                                                 // z. B. „Architektenleistungen LPh 1–9 · A498 Wieprechtstraße 15“
  referenz: string;                                                 // Leitweg-ID (öffentliche Auftraggeber:innen), sonst z. B. die Projektnummer
  verkaeufer: { name: string; strasse: string; plz: string; ort: string; email: string; telefon: string; steuer: string; iban: string; bic?: string; kontoinhaber?: string };
  kaeufer: { name: string; strasse: string; plz: string; ort: string; email?: string };   // E-Mail: Pflicht (elektronische Adresse, BT-49), prüft fehlt()
  stand: Stand;
  auftragsdatum?: string;                                           // Beginn des Leistungszeitraums der ersten Rechnung
}

/** Leistungszeitraum einer Honorarrechnung (§ 14 UStG; XRechnung BG-14, Entscheidung 16.12.2026): vom Tag nach der letzten früheren
 *  Rechnung – bei der ersten vom Auftragsdatum – bis zum Rechnungsdatum. Ohne bekannten Beginn nur das Ende. Für XRechnung und Ausdruck. */
export function leistungszeitraum(s: Pick<Stand, 'frueher'>, datum: string, auftragsdatum?: string): { von?: string; bis: string } {
  const vorher = s.frueher.filter((x) => !x.storniert).map((x) => String(x.datum ?? '')).filter((x) => x && x < datum).sort().at(-1);
  const von = vorher ? plusTage(vorher, 1) : auftragsdatum && auftragsdatum <= datum ? auftragsdatum : undefined;
  return von && von <= datum ? { von, bis: datum } : { bis: datum };
}

/** Was für eine gültige XRechnung fehlt – leer: alles da. */
export function fehlt(d: Omit<ERechnungDaten, 'stand'> & { stand: Stand | null }): string[] {
  const f: string[] = [];
  if (!d.nr) f.push('Rechnungsnummer (erst beim Stellen vergeben)');
  if (!d.datum) f.push('Rechnungsdatum');
  if (!d.stand) f.push('Berechnung der Rechnung');
  const v = d.verkaeufer;
  if (!v.name || !v.ort || !v.plz || !v.strasse) f.push('Anschrift des Büros (Verwaltung → Büro)');
  if (!v.steuer) f.push('Steuernummer oder USt-IdNr. des Büros');
  if (!v.email || !v.telefon) f.push('E-Mail und Telefon des Büros');
  if (!v.iban) f.push('IBAN des Büros (Verwaltung → Büro)');
  const k = d.kaeufer;
  if (!k.name) f.push('Empfänger:in (An bzw. Auftraggeber:in in den Projektdaten)');
  else {
    if (!k.strasse || !k.plz || !k.ort) f.push(`Anschrift von ${k.name} (Straße, Postleitzahl, Ort – in den Kontakten)`);
    if (!k.email) f.push(`E-Mail-Adresse von ${k.name} (in den Kontakten; die XRechnung verlangt sie)`);
  }
  return f;
}

const betrag = (cent: number) => (cent / 100).toFixed(2);
const tag = (iso: string) => iso.slice(0, 10).replace(/-/g, '');
const plusTage = (iso: string, n: number) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const cent = (x: number) => Math.round((x ?? 0) * 100);

/** Die Zeilen der Rechnung in Cent – ihre Summe ist der Rechnungsbetrag netto. */
export function zeilenVon(s: Stand): { text: string; cent: number }[] {
  const z: { text: string; cent: number }[] = [];
  if (s.zeilen.length) for (const x of s.zeilen) z.push({ text: `${x.key.replace('lph', 'LPh ')} ${x.name} (${prozentText(x.erbracht)} von ${euro(x.honorar ?? 0)})`, cent: cent(x.betrag) });
  else z.push({ text: s.art === 'pauschal' ? `Pauschalhonorar, erbracht ${prozentText(s.anteil ?? 0)}` : 'Leistungen nach Aufwand', cent: cent(s.lph) });
  if (s.umbau) z.push({ text: `Umbauzuschlag ${prozentText(s.umbau_p)}`, cent: cent(s.umbau) });
  for (const x of s.zusatz ?? []) if (!x.ohne) z.push({ text: x.einheit ? `${x.text} (${mengeText(x.menge)} ${x.einheit} × ${euro(x.ep)})` : x.text, cent: cent(x.betrag) });
  if (s.nk) z.push({ text: s.nk_art === 'pauschal' ? `Nebenkosten ${prozentText(s.nk_p)}` : 'Nebenkosten nach Aufwand', cent: cent(s.nk) });
  for (const f of s.fremd) z.push({ text: f.text, cent: cent(f.betrag) });
  // abgezogen: die Zahlungen auf die Rechnungen davor (17.12.2026) – Stände von vorher: die Rechnungen selbst
  for (const f of s.frueher) z.push({ text: `abzüglich ${f.zahlung != null ? 'Zahlung auf ' : ''}${f.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} ${f.nr}${f.zahlung == null ? ` vom ${datumText(f.datum)}${f.zahlung === null ? ' (offen)' : ''}` : ''}`, cent: -cent(abzugVon(f)) });
  return z.filter((x) => x.cent !== 0);
}

/** XRechnung (CII) als Text. Vorher fehlt() prüfen. */
export function xrechnung(d: ERechnungDaten): string {
  const s = d.stand, z = zeilenVon(s), netto = z.reduce((a, x) => a + x.cent, 0), satz = s.mwst_p ?? 19;
  const steuer = cent(rund2((netto / 100 * satz) / 100)), brutto = netto + steuer, v = d.verkaeufer, k = d.kaeufer;
  const ust = /^[A-Z]{2}[0-9A-Z]+$/.test(v.steuer.replace(/\s/g, ''));   // USt-IdNr. (DE…) – sonst Steuernummer; dann steht sie auch als Kennung des Büros da, ohne die eine XRechnung ungültig ist (BR-CO-26)
  const faellig = plusTage(d.datum, d.zahlungsziel), lz = leistungszeitraum(s, d.datum, d.auftragsdatum);
  const anschrift = (a: { strasse: string; plz: string; ort: string }) =>
    `<ram:PostalTradeAddress><ram:PostcodeCode>${esc(a.plz)}</ram:PostcodeCode><ram:LineOne>${esc(a.strasse)}</ram:LineOne><ram:CityName>${esc(a.ort)}</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>`;
  const zeile = (x: { text: string; cent: number }, i: number) => `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>${esc(x.text)}</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${betrag(Math.abs(x.cent))}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="C62">${x.cent < 0 ? '-1' : '1'}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>${satz}</ram:RateApplicablePercent></ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${betrag(x.cent)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>
    <ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${esc(d.nr)}</ram:ID>
    <ram:TypeCode>${d.art === 'schluss' ? '877' : '875'}</ram:TypeCode>
    <ram:IssueDateTime><udt:DateTimeString format="102">${tag(d.datum)}</udt:DateTimeString></ram:IssueDateTime>
    <ram:IncludedNote><ram:Content>${esc(`${d.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} – ${d.leistung}`)}</ram:Content></ram:IncludedNote>${d.text ? `
    <ram:IncludedNote><ram:Content>${esc(d.text)}</ram:Content></ram:IncludedNote>` : ''}
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${z.map(zeile).join('')}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>${esc(d.referenz || 'n/a')}</ram:BuyerReference>
      <ram:SellerTradeParty>${ust ? '' : `
        <ram:ID>${esc(v.steuer)}</ram:ID>`}
        <ram:Name>${esc(v.name)}</ram:Name>
        <ram:DefinedTradeContact><ram:PersonName>${esc(v.name)}</ram:PersonName><ram:TelephoneUniversalCommunication><ram:CompleteNumber>${esc(v.telefon)}</ram:CompleteNumber></ram:TelephoneUniversalCommunication><ram:EmailURIUniversalCommunication><ram:URIID>${esc(v.email)}</ram:URIID></ram:EmailURIUniversalCommunication></ram:DefinedTradeContact>
        ${anschrift(v)}
        <ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(v.email)}</ram:URIID></ram:URIUniversalCommunication>
        <ram:SpecifiedTaxRegistration><ram:ID schemeID="${ust ? 'VA' : 'FC'}">${esc(ust ? v.steuer.replace(/\s/g, '') : v.steuer)}</ram:ID></ram:SpecifiedTaxRegistration>
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${esc(k.name)}</ram:Name>
        ${anschrift(k)}${k.email ? `
        <ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(k.email)}</ram:URIID></ram:URIUniversalCommunication>` : ''}
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery/>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${esc(v.iban.replace(/\s/g, ''))}</ram:IBANID>${v.kontoinhaber ? `<ram:AccountName>${esc(v.kontoinhaber)}</ram:AccountName>` : ''}</ram:PayeePartyCreditorFinancialAccount>${v.bic ? `
        <ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>${esc(v.bic.replace(/\s/g, ''))}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>` : ''}
      </ram:SpecifiedTradeSettlementPaymentMeans>
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${betrag(steuer)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>${betrag(netto)}</ram:BasisAmount>
        <ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>${satz}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      <ram:BillingSpecifiedPeriod>${lz.von ? `<ram:StartDateTime><udt:DateTimeString format="102">${tag(lz.von)}</udt:DateTimeString></ram:StartDateTime>` : ''}<ram:EndDateTime><udt:DateTimeString format="102">${tag(lz.bis)}</udt:DateTimeString></ram:EndDateTime></ram:BillingSpecifiedPeriod>
      <ram:SpecifiedTradePaymentTerms><ram:Description>${esc(`Zahlbar innerhalb von ${d.zahlungsziel} Tagen ohne Abzug`)}</ram:Description><ram:DueDateDateTime><udt:DateTimeString format="102">${tag(faellig)}</udt:DateTimeString></ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${betrag(netto)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${betrag(netto)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${betrag(steuer)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${betrag(brutto)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${betrag(brutto)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;
}
