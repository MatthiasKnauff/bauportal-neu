// Ansichten der Module. Die Ansicht eines Objekts kommt von selbst (ObjektAnsicht: Baum, Tabelle, Detailkarte im Rahmen).
// Hier steht nur, was ein Modul darüber hinaus zeigt – und was es an den Bausteinen über die Stellschrauben einstellt.
import { Wertstand, istOffen } from './baukasten/belegstufe';
import { Objektlegende, hatObjektzeichen } from './baukasten/objektzeichen';
import { BelegVorgabe, Eigenschaftskarte, ErrechnetHinweis, WerteVonFrueher, Zustandswahl, gewaehlterZustand, imZustand } from './gebaeudeeingabe';
import { BaustoffVerwendung } from './baustoffverwendung';
import { personenVon } from '../kern/personen';
import { dateiZeigen } from './baukasten/ansehen';
import { AntwortAn, setVrGewaehlt, vrGewaehlt } from './bietertabelle';
import { LvNachrichten, nachrichtenFuer, nachrichtenMarke, nachrichtenTitel } from './lvnachrichten';
import { VordruckQuellen } from './vordruckquellen';
import type { Feld, Wert, Werte } from '../kern/modell';
import { FeldEingabe } from './baukasten/feld';
import { PositionKarte, preisHeute } from './positionkarte';
import { raumbuchVorschlaege } from './raumbuch';
import { ProjektFehlt } from './projektwahl';
import { DoppelteDateien } from './dateidoppelt';
import { projektordnerFragen } from './projektordner';
import { BaukastenWahl, preisText } from './baukastenwahl';
import { EigenePreise } from './eigenepreise';
import { MeldungenBuero } from './meldungen';
import { ZUTUN_REGELN } from '../module/post/zutun';
import { ImportKatalogKarte, allplanKatalog, setEinlesenOffen } from './katalogeinlesen';
import { aufbauPreis, teileLesen } from '../module/gebaeudemodell/baukasten';
import { positionenZu } from './positionen';
import { faktorVon, loehne } from './umrechnung';
import { VerrechnungsloehneKnopf } from './verrechnungsloehne';
import { BesprechungPunkte, besprechungVorgabe } from './baubesprechung';
import { EinleitungDerArt, AusDemBautagebuch, FristInDieMaengel, NaechsterSchritt, NeueMaengelInsBautagebuch, setNeuWahlOffen, PostVerlauf, onlineImVerlauf, onlineOeffnen, VorgangSchriftverkehr, vorgangVorgabe } from './post';
import { AllesOffen, FristKnoepfe, OffenDetails, OffenSuche, offenGewaehlt } from './allesoffen';
import { WikiDateien, WikiPruefung, WikiTitel } from './wiki';
import { HandyGeraete } from './handy';
import { AbnahmeKnoepfe, AbnahmeMaengel, ErklaerungHinweis, abnahmeNeu } from './abnahme';
import { BauvertragArt, BesprechungAbgleich, BauherrWahl, BesprechungKnopf, GrundlagenMerken, VerguetungPruefung } from './besprechung';
import { GRUNDLAGEN } from '../module/ava/besprechung';
import { BueroDatei } from './buerodatei';
import { BueroStempel } from './stempel';
import { KatalogNetz } from './katalognetz';
import { GebaeudeTeile } from './gebaeudeschritte';
import { Kostenrahmen } from './kostenrahmen';
import { GebaeudeAssistent } from './gebaeudeassistent';
import { BausteinTeilzeichen, GehoertZu, Teillegende, Teilwahl, teilZuSehen, teilwahlFolgt } from './gebaeudeteile';
import { NachRaum, raumBauteil, setRaumBauteil } from './nachraum';
import { Vergleich } from './vergleich';
import { Massnahmen } from './massnahmen';
import { KontaktOben, Kontaktwege, mitAnsprechpartner, routeUrl } from './kontaktwege';
import { Nachschlagen } from './baukasten/nachschlagen';
import { LvDokument, lvDokumente } from './lvdokument';
import { KORB_QUELLEN, KorbKnopf, baudatenKnoepfe, korbStellschrauben } from './korb';
import { For, Show, createEffect, createMemo, createRoot, createSignal, onCleanup, untrack, type JSX } from 'solid-js';
import type { Ansicht, Beipackzettel } from '../kern/modul';
import { einVorgang, type Zeile } from '../kern/befehl';
import { ausfuehren, ausfuehrenMehrere, gemerkt, sicht, lebende, lebendeMit, rueckgaengig, verlauf, verweisname } from './unterbau/abgleich';
import { ausdrucke, darf, darfBereich, ich, istAdmin, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { bauherrVon, gewaehlteVersion, projektId, waehleVersion, gewaehltesProjekt } from './projekt';
import { versionenBauen } from './baukasten/versionen';
import type { Versionsweg } from '../kern/modul';
import { Auswahlliste } from './baukasten/auswahlliste';
import { VerwerfenFrage, Dialog } from './baukasten/dialog';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import type { Anpassung, Kartenteile } from './baukasten/anpassung';
import { AVA_OBEN, AvaProjektKopf, ausschreibungsdatenOeffnen, gewaehltesLv, lvBefehle, lvReiter, lvVon, setLvReiter } from './avakopf';
import { KatasterHolen } from './kataster';
import { ElementBau, ElementErgebnis } from './tuerbau';
import { FENSTER_SAETZE, TUER_SAETZE, TuerlisteOben, ersteListe, gewaehlteListe, neueZeileVorgabe, tuerKnoepfe } from './tuerliste';
import { AUSSTATTUNG, gattungVon, type Gattung } from '../module/ava/tueren';
import { Detailkarte, alsFensterOeffnen } from './baukasten/detailkarte';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Rahmen } from './baukasten/rahmen';
import { ObjektAnsicht } from './objektansicht';
import { AlleDateien } from './dateien';
import { Bauvertraege } from './bauvertraege';
import { MailFenster, MailLesen, mailOhneWahl, MailsLinks, MailsMitte, mailImFenster } from './mails';
import { PosteingangPruefen } from './posteingangpruefen';
import { DruckBlatt } from './druck';
import { OfficeEinstellungen, OfficeNeu, officeAn, officeOeffnen } from './office';
import { Papierkorb } from './papierkorb';
import { PlaeneAnsicht, planuebergabe } from './plaene';
import { BautagebuchSuche } from './btsuche';
import { BauzeitenplanHandy } from './planhandy';
import { ifcEinlesen } from './uebernahme';
import { wohnflaechenEinlesen } from './wohnflaechen';
import { druckOeffnen, layoutNeuOeffnen, layoutOeffnen } from './druckauftrag';
import { PLAN_REITER, PlanAusModell, PlanAusModellAnlegen, PlanFolgeBand, VorgangAusModell, planReiter, setPlanReiter } from './planmodell';
import { LayoutBearbeiten } from './layouteditor';
import { handy, nurAnsehen } from './unterbau/geraet';
import { ansehen } from './baukasten/ansehen';
import { PositionBemerkungen, Preisspiegel, bemerkungenAnzahl, psAngebot, setPsAngebot } from './preisspiegel';
import { BesprechungVergabe } from './besprechungvergabe';
import { Auftraege } from './auftraege';
import { kostenlisteEinlesen } from './vergleichsprojekt';
import { aufbauVorschlaege } from './aufbauvorschlaege';
import { AufmassKarte, Aufmasspruefung } from './aufmasspruefung';
import { NUR_PRUEFABLAUF, NachtragOben, pruefablaufFuer } from './nachtragsakte';
import { PositionAusModell } from './lvfolge';
import { LvBearbeiten, lvBlaettern, lvZeiger, projektKarte, setLvZeiger } from './lvbearbeiten';
import { Updates, katalogZuruecksetzen } from './updates';
import { Datensicherung } from './sicherung';
import { AblageAufraeumen } from './ablagepruefung';
import { AufbauAnsicht } from './aufbau';
import { Altdaten } from './altdaten';
import { KiEinrichten } from './baukasten/ki';
import { uAusSchichten } from './aufbauwert';
import { ifcAusgeben } from './ifcausgabe';
import { Unterliste } from './baukasten/unterliste';
import { Gebaeude3d } from './gebaeude3d';
import { Grundriss } from './grundriss';
import { Kopierquelle } from './kopierquelle';
import { ModellInsLv } from './modellinslv';
import type { KartenReiter } from './baukasten/kartenrahmen';
import { WikiHinweis } from './wiki';
import { BAUANTRAG_MITTE, BAUANTRAG_OBEN } from './bauantrag';
import { BAUKOSTEN_MITTE, BAUKOSTEN_OBEN, BaukostenHandy } from './baukosten';
import { ArbeitszeitTabelle, ZEITEN_MITTE, ZEITEN_OBEN, ZeitenHandy } from './zeiten';
import { HONORAR_KARTE, HONORAR_MITTE } from './honorar';
import { AKQUISE_KARTE, AKQUISE_MITTE, AkquiseDateien } from './akquise';
import { KARTE_MITTE } from './karte';
import { PERSONAL_KARTE, PERSONAL_MITTE, PersonalAkte } from './personal';
import { WAERMESCHUTZ_MITTE, WAERMESCHUTZ_OBEN, WS_BAUTEIL, WS_KATALOG } from './waermeschutz';
import { PositionElement } from './lvelement';
import { BezugHinweis, BezugMarke, LvDetailsOben, LvDetailsUnten, AngebotSumme, AuftragKarte, GliederungUeberblick, ProjektUeberblick, Kostenkontrolle, Nachverfolgen, Versand, LvUeberblick, BieterKnopf, GliederungNachtrag, MengeAusRechenweg, PositionBilder, PositionSchalter, PositionSumme, PreisImNetz, Quellverweis, ZuschlagAuf } from './ava';
import { RechnungLeiter, RechnungRechts, Rechnungen } from './rechnungen';
import { AvaHandy } from './avahandy';
import { HonorarHandy } from './honorarhandy';
import { planDerVersion, tagKurz, vorgaengerDaten } from './plandaten';
import { vorgaengerLesen } from '../module/bauzeitenplan/schreibweise';
import { vorgaengerSetzen } from '../module/bauzeitenplan/bearbeiten';
import { gewaehlteRechnung } from './rechnungpruefen';
import { naechsteOz, vergabenummer } from '../module/ava/rechnung';
import { NeuigkeitenMail } from './neumail';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { indexHeute } from '../module/kataloge/umrechnung';
import { Balkenplan } from './balkenplan';
import { PlanAblauf } from './planablauf';
import { MehrfachHinweis, katalogAusProjekten } from './katalogausprojekten';
import { DauerGelernt, VorgaengerGelernt } from './dauergelernt';
import { tabelleEinlesen } from './baukasten/tabelleeinlesen';
import { GewerkeFirmen } from './gewerke';
import { appOeffnen, springeZu } from './sprung';
import { ArbeitszeitFenster, ProjektinfoFenster } from './arbeitszeit';
import { BerichtDetails, BerichtLinks, Berichtsseite, BtReiter, berichtDetailsDa } from './bautagebuch';
import { neuerBericht } from '../module/bautagebuch/beipackzettel';
import { aufraeumenOeffnen } from './aufraeumen';
import { adressenEinlesen } from './adresseneinlesen';
import { kontaktAusKopiertemText, kontaktVomBildschirm } from './bildschirmkontakt';
import { rechnungEinlesen } from './rechnungeinlesen';
import { EingangAnsicht, ablageZiel, dokumenteAblegen, setAblageZiel } from './dokumentablage';
import { kontaktAuswahl } from './kontaktauswahl';
import { PruefSchluessel } from './pruefki';
import { TelefonSchluessel } from './telefonanlage';
import { MailVersand, NachrichtAnhaenge } from './versand';
import { AvaSuche } from './avasuche';
import { RECHTE_KNOEPFE, Rechte } from './rechte';
import { Schwebefenster } from './baukasten/schwebefenster';
import { leistungReiter } from './leistungsfenster';
import { karteImFenster, setKarteImFenster } from './unterbau/kartendialog';
import { heuteIso, datumText, tagVonZeit } from '../kern/datum';
import { holenText, merkenText } from './unterbau/speicher';
import { langtextMenue } from './textergaenzung';
import { AblageVerbindung, Angemeldet, AppBautagebuch, AppBauzeitenplan, Darstellung, KontoAnmeldung, MeinKonto, ProjektAktionen, ProjektOrdnerWahl, m365Holen } from './verwaltungsseiten';
import { LeereSeite } from './baukasten/leereseite';
import { projektNummer, projektTitel, anschriftText, ortText } from '../kern/werttext';
import { PartnerportalStand } from './freigaben';
import { OzBloecke } from './ozbloecke';
import { istHinweis } from '../kern/lvarten';

const rolle = (id: unknown) => sicht.rolle?.[String(id ?? '')]?.werte;

// ---------- Projekte: wer arbeitet mit ----------
function Mitglieder(p: { projekt: Zeile }) {
  const darfAendern = () => darf('projekt_mitglied', 'schreiben');
  const eintrag = (benutzerId: string) => Object.values(sicht.projekt_mitglied ?? {}).find((m) => m.werte.projekt === p.projekt.id && m.werte.benutzer === benutzerId);
  const leute = createMemo(() => lebende('benutzer').filter((b) => !b.werte.gesperrt).sort((a, b) => String(a.werte.name).localeCompare(String(b.werte.name), 'de')));
  const schalten = (b: Zeile) => {
    const e = eintrag(b.id);
    const kopf = { objekt: 'projekt_mitglied', objektId: e?.id ?? neueKennung() };
    const wo = `„${b.werte.name}“ – Projekt „${p.projekt.werte.name}“`;
    if (!e) ausfuehren({ ...kopf, art: 'anlegen', werte: { projekt: p.projekt.id, benutzer: b.id } }, `Mitglied ${wo} hinzufügen`);
    else if (e.geloescht) ausfuehren({ ...kopf, art: 'wiederherstellen' }, `Mitglied ${wo} hinzufügen`);
    else ausfuehren({ ...kopf, art: 'loeschen' }, `Mitglied ${wo} entfernen`);
  };
  // Teams (05.12.2026): gespeichert am Team (Projekte), hier von der anderen Seite zugeordnet – ihre Leute sind dann „über Team“ dabei
  const teamsHier = () => lebende('projektteam').filter((t) => String(t.werte.projekte ?? '').split(',').includes(p.projekt.id)).map((t) => t.id).join(',');
  const teamsSetzen = (w: Wert) => {
    const soll = new Set(String(w ?? '').split(',').filter(Boolean));
    ausfuehrenMehrere(lebende('projektteam').flatMap((t) => {
      const pr = String(t.werte.projekte ?? '').split(',').filter(Boolean), drin = pr.includes(p.projekt.id);
      if (drin === soll.has(t.id)) return [];
      return [{ objekt: 'projektteam', art: 'aendern' as const, objektId: t.id, werte: { projekte: (drin ? pr.filter((x) => x !== p.projekt.id) : [...pr, p.projekt.id]).join(',') } }];
    }), `Teams – Projekt „${p.projekt.werte.name}“`);
  };
  const ueberTeam = (b: Zeile) => { const e = eintrag(b.id); return e && !e.geloescht && e.werte.team ? verweisname('projektteam', String(e.werte.team)) : ''; };
  const stufe = () => lebende('zutun_projekt').find((z) => z.werte.projekt === p.projekt.id);
  const stufeSetzen = (w: Wert) => { const z = stufe(); if (z) ausfuehren({ objekt: 'zutun_projekt', art: 'aendern', objektId: z.id, werte: { stufe: w } }, 'Benachrichtigungen im Projekt');
    else ausfuehren({ objekt: 'zutun_projekt', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.projekt.id, stufe: w } }, 'Benachrichtigungen im Projekt'); };
  return (
    <fieldset>
      <legend>Wer arbeitet mit</legend>
      <p class="still-text klein-text">Mitglieder sehen dieses Projekt und alles, was daran hängt – einzeln oder über ein Projektteam. Wer ohnehin alle Projekte sieht, hat es als Mitglied unter „Meine Projekte“ und bei den Meldungen.</p>
      <FeldEingabe feld={{ name: 'teams', titel: 'Teams', art: 'mehrfach', ziel: 'projektteam' }} wert={teamsHier()} gesperrt={!darf('projektteam', 'schreiben')} onWert={teamsSetzen} />
      <Show when={darf('projektteam', 'schreiben')}><p class="still-text klein-text"><button type="button" class="knopf klein still" onClick={() => appOeffnen('verwaltung', 'projektteams')}>Projektteams anlegen und ändern …</button></p></Show>
      <Show when={darf('zutun_projekt', 'schreiben')}>
        <FeldEingabe feld={modell('zutun_projekt').felder.find((f) => f.name === 'stufe')!} wert={String(stufe()?.werte.stufe ?? '')} onWert={stufeSetzen} />
        <p class="still-text klein-text">lauter: was in der Liste steht, kommt mindestens als Meldung · leiser: höchstens in der Liste · aus: nichts aus diesem Projekt (die eigenen To-dos bleiben).</p>
      </Show>
      <ul class="schaltliste">
        <For each={leute()}>{(b) => {
          const alle = () => rolle(b.werte.rolle)?.alle_projekte === true;
          const an = () => { const e = eintrag(b.id); return !!e && !e.geloescht; };
          return (
            <li>
              <span><strong>{String(b.werte.name)}</strong><small>{String(rolle(b.werte.rolle)?.titel ?? '')}{alle() ? ' – sieht alle Projekte' : ''}{ueberTeam(b) ? ` – über ${ueberTeam(b)}` : ''}</small></span>
              {/* auch wer alle Projekte sieht (Admin, Büroleitung), ist hier Mitglied oder nicht – danach richten sich „Meine Projekte“ und die Meldungen (13.12.2026) */}
              <button type="button" role="switch" aria-checked={an()} aria-label={`${b.werte.name} ist Mitglied`} class="schalter" classList={{ aktiv: an() }} disabled={!darfAendern() || !!ueberTeam(b)} onClick={() => schalten(b)}><span /></button>
            </li>
          );
        }}</For>
      </ul>
    </fieldset>
  );
}

// ---------- Projekte: Beteiligte aus den Adressen ----------
function Beteiligte(p: { projekt: Zeile }) {
  const schreiben = () => darf('projekt_kontakt', 'schreiben');
  const name = (id: unknown) => String(sicht.kontakt?.[String(id)]?.werte.name ?? '(Kontakt nicht sichtbar)');
  const eintraege = createMemo(() => [...lebendeMit('projekt_kontakt', 'projekt', p.projekt.id)].sort((a, b) => name(a.werte.kontakt).localeCompare(name(b.werte.kontakt), 'de')));
  const frei = createMemo(() => {
    const drin = new Set(eintraege().map((e) => e.werte.kontakt));
    return lebende('kontakt').filter((k) => !drin.has(k.id)).map((k) => ({ wert: k.id, titel: [k.werte.name, k.werte.gewerk].filter(Boolean).join(' – ') })).sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  });
  const dazu = (kontaktId: string) => {
    const alt = Object.values(sicht.projekt_kontakt ?? {}).find((e) => e.geloescht && e.werte.projekt === p.projekt.id && e.werte.kontakt === kontaktId);
    const titel = `„${name(kontaktId)}“ am Projekt „${p.projekt.werte.name}“ beteiligen`;
    if (alt) ausfuehren({ objekt: 'projekt_kontakt', art: 'wiederherstellen', objektId: alt.id }, titel);
    else ausfuehren({ objekt: 'projekt_kontakt', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.projekt.id, kontakt: kontaktId, aufgabe: String(sicht.kontakt?.[kontaktId]?.werte.gewerk ?? '') } }, titel);
  };
  return (
    <Show when={darf('projekt_kontakt', 'lesen')}>
      <fieldset>
        <legend>Beteiligte</legend>
        <p class="still-text klein-text">Firmen, Personen und Behörden aus den Adressen, die an diesem Projekt mitwirken.</p>
        <ul class="schaltliste">
          <For each={eintraege()}>{(e) => (
            <li>
              <span class="beteiligt">
                <strong>{name(e.werte.kontakt)}</strong>
                <input aria-label={`Aufgabe von ${name(e.werte.kontakt)}`} placeholder="Aufgabe im Projekt" value={String(e.werte.aufgabe ?? '')} readOnly={!schreiben()}
                  onKeyDown={(x) => { if (x.key === 'Enter') x.currentTarget.blur(); }}
                  onChange={(x) => ausfuehren({ objekt: 'projekt_kontakt', art: 'aendern', objektId: e.id, werte: { aufgabe: x.currentTarget.value.trim() } }, `Aufgabe von „${name(e.werte.kontakt)}“ ändern`)} />
                <Auswahlliste titel={`Vergabe an ${name(e.werte.kontakt)}`} wert={String(e.werte.vergabe ?? '')} gesperrt={!schreiben()}
                  optionen={modell('projekt_kontakt').felder.find((f) => f.name === 'vergabe')!.optionen!.map((o) => ({ wert: o.wert, titel: o.wert ? o.titel : 'Vergabe …' }))}
                  onWert={(w) => ausfuehren({ objekt: 'projekt_kontakt', art: 'aendern', objektId: e.id, werte: { vergabe: w } }, `Vergabe an „${name(e.werte.kontakt)}“ ändern`)} />
              </span>
              <Show when={darf('projekt_kontakt', 'loeschen')}>
                <button class="knopf klein still" aria-label={`${name(e.werte.kontakt)} entfernen`} title="Entfernen"
                  onClick={() => ausfuehren({ objekt: 'projekt_kontakt', art: 'loeschen', objektId: e.id }, `„${name(e.werte.kontakt)}“ aus Projekt „${p.projekt.werte.name}“ entfernen`)}>×</button>
              </Show>
            </li>
          )}</For>
        </ul>
        <Show when={schreiben() && darf('kontakt', 'lesen')}>
          <Auswahlliste titel="Kontakt hinzufügen" platzhalter="+ Kontakt hinzufügen …" optionen={frei()} wert={null} onWert={dazu} />
        </Show>
      </fieldset>
    </Show>
  );
}

const EINHEIT_TEXT: Record<string, string> = { m2: 'm²', m3: 'm³', m: 'm', stk: 'St', psch: 'psch' };
// ---------- Bautagebuch: was im Bericht steht – Anwesende, Notizen, Mängel, Aufgaben, Weisungen ----------
// Aufbau: seine Schichten von innen nach außen, dazu Gesamtdicke, überschlägiger U-Wert und wer ihn verwendet
function AufbauSchichten(p: { aufbau: Zeile }) {
  // U-Wert wie im Wärmeschutz (DIN EN ISO 6946, mit Baustoff und Gefachen) – nur, wenn jede Schicht ein λ hat
  const u = () => uAusSchichten(p.aufbau);
  const dicke = () => alle().reduce((s, x) => s + (Number(x.werte.dicke) || 0), 0);
  const nutzer = () => lebendeMit('bauteil', 'aufbau', p.aufbau.id);
  const bauteile = () => nutzer().length;
  const zahl = (x: number, n = 1) => x.toLocaleString('de', { maximumFractionDigits: n });
  // Aus dem Baukasten: Preis je Einheit aus den Positionen der Schichten, Kosten = Preis × Menge der Bauteile
  const alle = () => lebendeMit('aufbau_schicht', 'aufbau', p.aufbau.id);
  const preis = createMemo(() => { const codes = [...teileLesen(p.aufbau.werte.teile), ...alle().flatMap((s) => teileLesen(s.werte.teile))].map((t) => t[0]); return codes.length ? aufbauPreis(p.aufbau, alle(), positionenZu(codes), faktorVon) : null; });
  const einheit = () => String(p.aufbau.werte.einheit ?? 'm2');
  const menge = () => nutzer().filter((b) => String(b.werte.einheit ?? 'm2') === einheit()).reduce((x, b) => x + (Number(b.werte.menge) || 0), 0);
  const [baukasten, setBaukasten] = createSignal(false);
  return (
    <Show when={darf('aufbau_schicht', 'lesen')}>
      <Unterliste titel="Schichten (Reihenfolge wie im Plan)" objekt="aufbau_schicht" fest={{ projekt: p.aufbau.werte.projekt ?? null, version: p.aufbau.werte.version ?? null, aufbau: p.aufbau.id }}
        haupt="material" neben={['dicke', 'lambda', 'baustoff']} platzhalter="Material eingeben und Enter" offen={(z) => istOffen(z, 'material')} zusatz={(z) => <Wertstand zeile={z} feld="material" />} />
      {/* was zu einer Schicht gesagt ist oder was sie noch sein kann – ein Klick auf ihre Belegstufe */}
      <For each={alle()}>{(s) => <Eigenschaftskarte objekt="aufbau_schicht" zeile={s} />}</For>
      <p class="still-text">
        Gesamtdicke {zahl(dicke())} cm · U-Wert {u() == null ? '– (dafür braucht jede Schicht ein λ)' : `≈ ${zahl(u()!, 2)} W/(m²K)`} · verwendet von {bauteile()} {bauteile() === 1 ? 'Bauteil' : 'Bauteilen'}
      </p>
      <Show when={preis()}>{(pr) => <p class="still-text bk-preis">
        {p.aufbau.werte.vorlage ? `Aus dem Baukasten (Vorlage ${String(p.aufbau.werte.vorlage)}) · ` : ''}Preis {preisText(pr(), EINHEIT_TEXT[einheit()] ?? einheit())}{menge() ? ` · Kosten ≈ ${Math.round(pr().mittel * menge()).toLocaleString('de-DE')} € netto für ${zahl(menge(), 2)} ${EINHEIT_TEXT[einheit()] ?? einheit()}` : ''}
      </p>}</Show>
      <Show when={darf('aufbau_schicht', 'schreiben') && darf('aufbau', 'schreiben')}>
        <p><button type="button" class="knopf klein" onClick={() => setBaukasten(true)}>Aus dem Baukasten …</button></p>
      </Show>
      <Show when={baukasten()}><BaukastenWahl aufbau={p.aufbau} onZu={() => setBaukasten(false)} /></Show>
    </Show>
  );
}

// ---------- AVA: Vergabenummer nach dem Schema des Büros vorschlagen (wie bisher in „LV- & Auftragsdaten“) ----------
function VergabenummerVorschlag(p: { lv: Zeile }) {
  const v = () => {
    const pr = sicht.projekt?.[String(p.lv.werte.projekt ?? '')]?.werte;
    return vergabenummer(String(sicht.buero?.[BUERO_ID]?.werte.vergabenummer_schema ?? ''), { projektnummer: projektNummer(pr), projektname: String(pr?.name ?? ''), lv: String(p.lv.werte.nummer ?? ''),
      gewerk: String(sicht.gewerk?.[String(p.lv.werte.gewerk ?? '')]?.werte.name ?? ''), jahr: new Date().getFullYear() });
  };
  return (
    <Show when={!p.lv.werte.vergabenummer && v() && darf('lv', 'schreiben')}>
      <p class="still-text klein-text">Vorschlag: <b>{v()}</b>{' '}<button type="button" class="knopf klein still" onClick={() => ausfuehren({ objekt: 'lv', art: 'aendern', objektId: p.lv.id, werte: { vergabenummer: v() } }, 'Vergabenummer')}>übernehmen</button></p>
    </Show>
  );
}

// ---------- Bauzeitenplan: Termin und Abhängigkeiten in der Karte (wie bisher: Anfang/Ende, Vorgänger wie in der Tabelle, Nachfolger) ----------
function Abhaengigkeiten(p: { vorgang: Zeile }) {
  const version = () => String(p.vorgang.werte.version ?? '');
  const plan = createMemo(() => (version() ? planDerVersion(version()) : undefined));
  const zeile = () => plan()?.zeilen.find((z) => z.id === p.vorgang.id);
  const nrVon = (id: string) => plan()?.zeilen.find((z) => z.id === id)?.nr;
  const nach = () => lebendeMit('verknuepfung', 'von', p.vorgang.id)
    .map((l) => { const id = String(l.werte.nach); return `${nrVon(id) ?? ''} ${String(sicht.vorgang?.[id]?.werte.name ?? '')}`.trim(); }).filter(Boolean).sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
  const [fehler, setFehler] = createSignal('');
  const setzen = (text: string) => {
    setFehler('');
    const pl = plan(); if (!pl) return;
    const l = vorgaengerLesen(text.trim(), pl.kal.woche);
    if (!l) { setFehler('Zeilennummern mit ; getrennt, z. B. 3;4AA+2t;5EE-1t'); return; }
    const { V, L } = vorgaengerDaten(version());
    try { ausfuehrenMehrere(vorgaengerSetzen(V, L, p.vorgang.id, l, { projekt: p.vorgang.werte.projekt ?? null, version: version() }, neueKennung), `Vorgänger von „${String(p.vorgang.werte.name ?? '')}“ ändern`); }
    catch (x) { setFehler((x as Error).message); }
  };
  const tag = tagKurz;
  return (
    <fieldset class="bzp-abhaengig">
      <legend>Termin und Abhängigkeiten</legend>
      <Show when={zeile()}>{(z) => <p class="bzp-termin">Zeile <b>{z().nr}</b> · {z().termin.anfang === z().termin.ende && !z().dauer ? `Meilenstein am ${tag(z().termin.anfang)}` : `${tag(z().termin.anfang)} – ${tag(z().termin.ende)}`}{z().termin.kritisch ? ' · kritischer Weg' : ''}</p>}</Show>
      <FeldEingabe feld={{ name: 'vorg', titel: 'Vorgänger (Zeilen, z. B. 3; 5EA+2)', art: 'text' }} wert={zeile()?.vorg ?? ''} gesperrt={!darf('verknuepfung', 'schreiben')} fehler={fehler() || undefined} onWert={(w) => setzen(String(w ?? ''))} />
      <p class="still-text klein-text">Nachfolger: {nach().join(', ') || 'keine'}</p>
    </fieldset>
  );
}

// ---------- Adressen: ein Kontakt als Kachel ----------
/** Kachel eines Projekts: Nummer und Stand, Name, Bauherr:in, Baustelle – darunter, was es im Projekt schon gibt. */
function ProjektKachel(p: { projekt: Zeile }) {
  const w = () => p.projekt.werte;
  const status = () => modell('projekt').felder.find((f) => f.name === 'status')?.optionen?.find((o) => o.wert === w().status)?.titel;
  const zahl = (objekt: string) => gemerkt(objekt, 'je-projekt', () => { const m = new Map<string, number>(); for (const z of lebende(objekt)) m.set(String(z.werte.projekt), (m.get(String(z.werte.projekt)) ?? 0) + 1); return m; }).get(p.projekt.id) ?? 0;
  const inhalt = () => [[zahl('tagesbericht'), 'Bericht', 'Berichte'], [zahl('vorgang'), 'Leistung im Plan', 'Leistungen im Plan'], [zahl('lv'), 'LV', 'LVs']]
    .filter(([n]) => Number(n) > 0).map(([n, e, m]) => `${n} ${n === 1 ? e : m}`).join(' · ');
  return (
    <div class="kontakt-kachel projekt-kachel">
      <span class="leise">{[w().nummer, status()].filter(Boolean).join(' · ')}</span>
      <strong>{String(w().name ?? '')}</strong>
      <Show when={bauherrVon(w(), sicht.kontakt)}>{(n) => <span>{n()}</span>}</Show>
      <Show when={w().ort || w().strasse}><span class="leise">{anschriftText(w())}</span></Show>
      <Show when={inhalt()}><span class="leise klein-text">{inhalt()}</span></Show>
    </div>
  );
}

function KontaktKachel(p: { kontakt: Zeile }) {
  const w = () => p.kontakt.werte;
  const art = () => modell('kontakt').felder.find((f) => f.name === 'art')?.optionen?.find((o) => o.wert === w().art)?.titel;
  const tel = (t: unknown) => String(t ?? '').replace(/[^\d+]/g, '');
  return (
    <div class="kontakt-kachel">
      <strong>{String(w().name ?? '')}</strong>
      <span class="leise">{[art(), w().gewerk].filter(Boolean).join(' · ')}</span>
      <Show when={w().ansprechpartner}><span>{String(w().ansprechpartner)}</span></Show>
      <Show when={w().ort}><span class="leise">{ortText(w())}</span></Show>
      <span class="kontakt-wege">
        <Show when={w().telefon}><a href={`tel:${tel(w().telefon)}`}>☎ {String(w().telefon)}</a></Show>
        <Show when={w().mobil}><a href={`tel:${tel(w().mobil)}`}>📱 {String(w().mobil)}</a></Show>
        <Show when={w().email}><a href={`mailto:${String(w().email)}`}>✉ {String(w().email)}</a></Show>
        <Show when={w().strasse || w().ort}><a href={routeUrl(anschriftText(w()))} target="_blank" rel="noopener noreferrer">🧭 Route</a></Show>
      </span>
    </div>
  );
}

// ---------- Adressen: in welchen Projekten ein Kontakt beteiligt ist – dazunehmen (＋) und lösen (✕) wie bisher ----------
const [dokNeu, setDokNeu] = createSignal<string | null>(null);
/** Je Kontakt seine Beteiligungen an (lebenden) Projekten, nach Projektnummer – einmal für alle (Reiter „Projekte“ und Spalte „Projekte“). */
const beteiligungen = createRoot(() => createMemo(() => {
  const je = new Map<string, { b: Zeile; projekt: Zeile }[]>();
  for (const b of lebende('projekt_kontakt')) {
    const projekt = sicht.projekt?.[String(b.werte.projekt)]; if (!projekt || projekt.geloescht) continue;
    const k = String(b.werte.kontakt); (je.get(k) ?? je.set(k, []).get(k)!).push({ b, projekt });
  }
  for (const l of je.values()) l.sort((a, b) => String(a.projekt.werte.nummer ?? '').localeCompare(String(b.projekt.werte.nummer ?? ''), 'de', { numeric: true }));
  return je;
}));
function KontaktProjekte(p: { kontakt: Zeile }) {
  const vergabe = (w: unknown) => modell('projekt_kontakt').felder.find((f) => f.name === 'vergabe')?.optionen?.find((o) => o.wert === w)?.titel;
  const schreiben = () => darf('projekt_kontakt', 'schreiben');
  const liste = () => beteiligungen().get(p.kontakt.id) ?? [];
  const pname = (z: Zeile) => projektTitel(z.werte, ' · ');
  const frei = () => { const drin = new Set(liste().map((x) => x.projekt!.id)); return lebende('projekt').filter((z) => !drin.has(z.id)).sort((a, b) => pname(a).localeCompare(pname(b), 'de', { numeric: true })).map((z) => ({ wert: z.id, titel: pname(z) })); };
  const dazu = (pid: string) => {
    const alt = Object.values(sicht.projekt_kontakt ?? {}).find((e) => e.geloescht && e.werte.projekt === pid && e.werte.kontakt === p.kontakt.id);
    const titel = `„${String(p.kontakt.werte.name ?? '')}“ am Projekt beteiligen`;
    if (alt) ausfuehren({ objekt: 'projekt_kontakt', art: 'wiederherstellen', objektId: alt.id }, titel);
    else ausfuehren({ objekt: 'projekt_kontakt', art: 'anlegen', objektId: neueKennung(), werte: { projekt: pid, kontakt: p.kontakt.id, aufgabe: String(p.kontakt.werte.gewerk ?? '') } }, titel);
  };
  return (
    <fieldset>
      <legend>Projekte<span class="anzahl">{liste().length}</span></legend>
      <Show when={liste().length} fallback={<p class="still-text klein-text">In keinem Projekt beteiligt, das du siehst.</p>}>
        <ul class="kontakt-projekte"><For each={liste()}>{(x) => (
          <li><button class="verweis" onClick={() => springeZu('projekt', x.projekt!.id)}>{pname(x.projekt!)}</button>
            <span class="still-text klein-text">{[x.b.werte.aufgabe, vergabe(x.b.werte.vergabe)].filter(Boolean).join(' · ')}</span>
            <Show when={darf('projekt_kontakt', 'loeschen')}><button type="button" class="knopf klein still" aria-label={`Vom Projekt lösen: ${pname(x.projekt!)}`} title="Vom Projekt lösen (Rückgängig möglich)"
              onClick={() => ausfuehren({ objekt: 'projekt_kontakt', art: 'loeschen', objektId: x.b.id }, `„${String(p.kontakt.werte.name ?? '')}“ vom Projekt lösen`)}>✕</button></Show></li>
        )}</For></ul>
      </Show>
      <Show when={schreiben() && frei().length}><Auswahlliste titel="Projekt aus der Projektliste dazunehmen" platzhalter="Projekt aus der Liste wählen …" wert={null} optionen={frei()} onWert={(w) => { if (w) dazu(w); }} /></Show>
    </fieldset>
  );
}

// ---------- Adressen: Schriftverkehr mit einem Kontakt (wie bisher Reiter „Schriftverkehr“) – alle Mails der Versandstelle an ihn ----------
function KontaktSchriftverkehr(p: { kontakt: Zeile }) {
  const adressen = () => new Set([p.kontakt.werte.email, ...lebendeMit('kontaktweg', 'kontakt', p.kontakt.id).flatMap((w) => [w.werte.art === 'email' ? w.werte.wert : '', w.werte.email])]
    .map((x) => String(x ?? '').trim().toLowerCase()).filter((x) => x.includes('@')));
  const zeit = (n: Zeile) => String(n.werte.verschickt_am || n.werte.faellig || '');
  const liste = () => lebende('nachricht').filter((n) => n.werte.kontakt === p.kontakt.id || adressen().has(String(n.werte.an ?? '').trim().toLowerCase())).sort((a, b) => zeit(b).localeCompare(zeit(a)));
  const stand = (w: unknown) => modell('nachricht').felder.find((f) => f.name === 'stand')?.optionen?.find((o) => o.wert === w)?.titel ?? '';
  return (
    <fieldset>
      <legend>Schriftverkehr<span class="anzahl">{liste().length}</span></legend>
      <Show when={liste().length} fallback={<p class="still-text klein-text">Noch keine Mails an diesen Kontakt (Bieteranfragen, Erinnerungen, Mail an alle …).</p>}>
        <ul class="kontakt-projekte"><For each={liste()}>{(n) => (
          <li><button class="verweis" onClick={() => alsFensterOeffnen(modell('nachricht'), n.id)}>{String(n.werte.betreff ?? '')}</button>
            <span class="still-text klein-text">{[datumText(zeit(n)), stand(n.werte.stand), n.werte.projekt ? verweisname('projekt', String(n.werte.projekt)) : ''].filter(Boolean).join(' · ')}</span></li>
        )}</For></ul>
      </Show>
    </fieldset>
  );
}

// ---------- Verwaltung: Bürodaten (gibt es genau einmal) ----------
/** Eine Einstellungsseite: das Objekt, das es einmal gibt (Stellschraube „einzeln“), in seiner Detailkarte. */
function Einstellungsseite(p: { objekt: string; schluessel: string; gruppen?: string[]; dazu?: { objekt: string; gruppen?: string[] }[]; zusatz?: () => JSX.Element }) {
  // dazu, was das Objekt in jeder Karte bringt (ANPASSUNG.kartenZusatz, z. B. die Arbeitszeit je Wochentag); im Kopf der Titel der
  // Einstellungen – nicht der Wert des Anzeigefelds (sonst stand z. B. „phase, variante, planart, lfd“ über den Plan-Einstellungen)
  const karte = (objekt: string, gruppen?: string[], extra?: () => JSX.Element) => {
    const m = modell(objekt), z = () => sicht[objekt]?.[m.einzeln!];
    const zusatz = (zeile: Zeile) => (extra || ANPASSUNG[objekt]?.kartenZusatz ? () => <>{extra?.()}{ANPASSUNG[objekt]?.kartenZusatz?.(zeile)}</> : undefined);
    return <Show when={z()} fallback={<p class="still-text">Wird geladen …</p>}>{(zeile) => <Detailkarte modell={m} zeile={zeile()} zusatz={zusatz(zeile())} kopfTitel={() => m.titel} nurGruppen={gruppen} gruppenAlsKarten />}</Show>;
  };
  // eine App kann Gruppen eines weiteren Objekts dazunehmen, das es einmal gibt (z. B. beim Bauantrag die Bauvorlageberechtigte:n des Büros)
  return <Rahmen schluessel={p.schluessel} inhalt={<section class="blatt frei">{karte(p.objekt, p.gruppen, p.zusatz)}<For each={p.dazu ?? []}>{(d) => karte(d.objekt, d.gruppen)}</For></section>} />;
}
// Büro & Standort: nur, was fürs ganze Büro gilt – was eine App betrifft, steht unter Verwaltung → Apps (Entscheidung 05.12.2026)
const Buero = () => <Einstellungsseite objekt="buero" schluessel="verwaltung.buero" gruppen={['Büro', 'Anmeldung', 'Anschrift', 'Papierkorb', 'Entwicklung']} zusatz={() => <><BueroDatei name="logo" /><BueroDatei name="briefbogen" /><BueroStempel /></>} />;
/** Was eine App-Einstellungsseite unter der Karte zusätzlich bringt (z. B. bei den Katalogen die Verrechnungslöhne). */
const EINSTELLUNG_ZUSATZ: Record<string, () => JSX.Element> = { 'verwaltung.app_kataloge': () => <VerrechnungsloehneKnopf /> };

// Für mich: eigenes Konto (Kennwort) und Darstellung (Design) – für jede:n, wie im bisherigen Bauportal

const EIGENE: Record<string, () => JSX.Element> = { 'verwaltung.konto': MeinKonto, 'verwaltung.app_bautagebuch': AppBautagebuch, 'verwaltung.app_bauzeitenplan': AppBauzeitenplan, 'verwaltung.darstellung': Darstellung, 'verwaltung.rechte': () => <Rahmen schluessel="verwaltung.rechte" knoepfe={RECHTE_KNOEPFE()} inhalt={<Rechte />} />, 'verwaltung.buero': Buero, 'verwaltung.meldungen': MeldungenBuero, 'verwaltung.ablage': AblageVerbindung, 'verwaltung.mail': MailVersand, 'verwaltung.updates': Updates, 'verwaltung.sicherung': Datensicherung, 'verwaltung.ablagepruefung': AblageAufraeumen, 'verwaltung.angemeldet': Angemeldet, 'verwaltung.aufbau': AufbauAnsicht, 'verwaltung.uebernahme': Altdaten, 'verwaltung.neumail': NeuigkeitenMail, 'verwaltung.posteingang': PosteingangPruefen, 'verwaltung.app_office': OfficeEinstellungen, 'verwaltung.papierkorb': Papierkorb, 'dateien.alle': () => <AlleDateien />, 'dateien.ich': () => <AlleDateien mein />, 'personal.akte': PersonalAkte, 'akquise.dateien': AkquiseDateien, 'wiki.dateien': WikiDateien, 'bautagebuch.suche': BautagebuchSuche, 'dateien.plaene': PlaeneAnsicht, 'dateien.doppelt': DoppelteDateien, 'dateien.eingang': EingangAnsicht };
/** Verlauf (und unter Mails „Nach Art“): rechts die Karte des gewählten Eintrags, was er auch ist (Wunsch 15.12.2026) – mit den Einstellungen
 *  seiner Objektart; die Dateien dazu im Reiter „Dokumente“ der Karte, die Anhänge einer Mail in der Mail. */
const VERLAUF_OBJEKTE = ['eingang', 'postvorgang', 'nachricht', 'abnahme', 'baubesprechung', 'dokument'];
function VerlaufKarte(p: { id: string; heftzwecke: () => JSX.Element; zu: () => void }): JSX.Element {
  const art = createMemo(() => VERLAUF_OBJEKTE.find((o) => { const z = sicht[o]?.[p.id]; return z && !z.geloescht; }));
  const online = () => onlineImVerlauf().find((x) => `online:${x.id}` === p.id);
  return <Show when={art()} keyed fallback={<Show when={online()} keyed>{(e) => (
    <Kartenrahmen label="Online eingegangen" titel={`Eingegangen: ${e.wort}`} heftzwecke={p.heftzwecke()} onZu={p.zu}>
      <p>{[e.titel, e.text].filter(Boolean).join(' – ')}</p>
      <p class="still-text">von {e.von} · {datumText(tagVonZeit(e.zeit))}{e.projekt ? ` · ${verweisname('projekt', e.projekt)}` : ''}</p>
      <div class="knopfreihe"><button type="button" class="knopf haupt" onClick={() => onlineOeffnen(e)}>In der AVA öffnen</button></div>
    </Kartenrahmen>)}</Show>}>
    {(o) => { const z = () => sicht[o]![p.id]!, a = ANPASSUNG[o] ?? {};
      return o === 'eingang' ? <MailLesen z={z()} heftzwecke={p.heftzwecke} />
        : <Detailkarte modell={modell(o)} zeile={z()} heftzwecke={p.heftzwecke()} onZu={p.zu} zusatz={a.kartenZusatz} oben={a.kartenOben} seite={a.kartenSeite} einschub={a.kartenEinschub} reiter={a.kartenReiter} verborgen={['projekt']} />; }}
  </Show>;
}

// Was die Module an den Bausteinen einstellen – nur über die vorgesehenen Stellschrauben (baukasten/anpassung.ts).
// Mehrere wählen: ein Feld für alle setzen und die Auswahl als Excel – dazu kommt vom Baustein der Papierkorb
/** To-dos: ändern und abhaken nur die Zuständigen und wer es angelegt hat (Entscheidung 18.12.2026) – die anderen sehen es nur */
const aufgabeNurAnsehen = (z: Zeile): boolean => { const an = personenVon(z.werte.personen, (id) => sicht.projektteam?.[id]?.werte); return !(an.includes(ich().id) || String(z.werte.von ?? '') === ich().id || (!an.length && !z.werte.von)); };
const ANPASSUNG: Record<string, Anpassung> = {
  // abgelegtes Dokument: Doppelklick zeigt das Original (wie im Verlauf)
  // „Neue Datei …“ fürs eingebaute Office (Wunsch 15.12.2026): Ordner im Fenster wählen, danach steht sie als Dokument in der Liste und öffnet sich
  dokument: { knoepfe: (z) => (officeAn() && darf('dokument', 'schreiben') && z.projekt ? [{ titel: 'Neue Datei …', zeichen: 'neu', gruppe: 'Neu', tun: () => setDokNeu(String(z.projekt)) }] : []),
    oben: () => <Show when={dokNeu()} keyed>{(pr) => <OfficeNeu projekt={pr} ordner="" ordnerWahl onZu={() => setDokNeu(null)} onFertig={(pfad) => {
      setDokNeu(null);
      void ruf<{ id: string }>('/api/dokument/verweis', { projekt: pr, pfad, id: neueKennung(), art: 'Dokument' }).then(() => officeOeffnen(pr, pfad), fehlerMelden); }} />}</Show>,
    doppelklick: (z) => { const url = `/api/dokument/original/${z.id}`, n = String(z.werte.name || 'Dokument'); dateiZeigen([{ name: n, url, laden: url }], n); } },
  // Zeiten: Arbeitszeit je Wochentag im Büro und je Person (ein Baustein)
  ...HONORAR_KARTE,
  ...AKQUISE_KARTE,
  ...PERSONAL_KARTE,
  zeit_einstellung: { kartenZusatz: (z) => <ArbeitszeitTabelle zeile={z} objekt="zeit_einstellung" /> },
  partnerportal: { kartenZusatz: () => <PartnerportalStand /> },
  // Fenster- & Türliste: jedes Element bauen wie in Schüco Polyplan (Typ, Form, Teilung, Öffnung je Feld) – Entscheidung 06.12.2026
  // Türen (08.12.2026): Türbauer statt Fensterbau – zwei Bauer (Innen-/Außentür), Normmaß nach DIN 18101, Zubehör als eigene Positionen
  tuer: { kartenSeite: (z) => <ElementErgebnis zeile={z} />, kartenEinschub: { 'Maße': (z) => <ElementBau zeile={z} /> } },   // Ansicht neben den Angaben, Werkzeuge gleich nach den Maßen
  zeit_person: { kartenZusatz: (z) => <ArbeitszeitTabelle zeile={z} objekt="zeit_person" /> },
  // Kataloge: eigene Preise unter jeder Position (Positionsdatenbank und eigene)
  position: { kartenZusatz: (z) => <EigenePreise zeile={z} katalog /> },
  baustoff: { kartenZusatz: (z) => <BaustoffVerwendung baustoff={z} /> },   // wo der Baustoff steckt (wie bisher in der Baustoff-Datenbank)
  eigene_position: { kartenZusatz: (z) => <EigenePreise zeile={z} /> },
  importposition: { kartenZusatz: (z) => <EigenePreise zeile={z} katalog /> },
  katalogposition: { kartenZusatz: (z) => <EigenePreise zeile={z} katalog={!String(z.id).startsWith('eigene_position:')} /> },
  bauantrag_einstellung: { kartenZusatz: (z) => <VordruckQuellen zeile={z} /> },
  // Zu-tun-Regeln: worum es geht und was die Schwelle bedeutet (die Liste der Regeln steht im Programm – nichts anlegen)
  zutun_regel: { kartenZusatz: (z) => { const r = ZUTUN_REGELN.find((x) => x.key === z.werte.regel); return <Show when={r}>{(x) => <p class="still-text">{x().text}{x().schwelle ? ` · Schwelle: ${x().schwelle!.titel} (${x().schwelle!.einheit}, ab Werk ${x().schwelle!.wert})` : ' · ohne Schwelle'}</p>}</Show>; } },
  importkatalog: { kartenZusatz: (z) => <Show when={darf('importkatalog', 'schreiben')}><ImportKatalogKarte katalog={z} /></Show> },
  projekt: {
    kachel: (z) => <ProjektKachel projekt={z} />,   // Projekte als Karten (wie im bisherigen Bauportal)
    // Beteiligte vor der Notiz, „Wer arbeitet mit“ danach (01.12.2026); der Projektordner steht in der Karte (Entscheidung 15.12.2026: eine Projektkarte)
    kartenZusatz: (z) => <><ProjektOrdnerWahl projekt={z} /><Mitglieder projekt={z} /><ProjektAktionen projekt={z} /></>,
    nachNeu: (id) => void projektordnerFragen(id),   // Projektordner nach der Vorlage des Büros (wie bisher)
    kartenEinschub: { Grundstück: (z) => <KatasterHolen projekt={z} />, Termine: (z) => <Beteiligte projekt={z} /> },
    zelle: (f, z) => (f.name === 'status' ? <span class={`marke-${z.werte.status}`}>{f.optionen!.find((o) => o.wert === z.werte.status)?.titel}</span> : undefined),
  },
  // Gebäudemodell: in jeder seiner Ansichten lässt sich eine IFC-Datei einlesen
  ...Object.fromEntries(['bauteil', 'raum', 'geschoss', 'gebaeude'].map((o) => [o, {
    knoepfe: (z) => [...(darf('bauteil', 'schreiben') ? [{ titel: 'IFC einlesen', zeichen: 'datei_hoch', gruppe: 'Planen', tun: () => ifcEinlesen(String(z.projekt), String(z.version)) },
      ...(o === 'raum' ? [{ titel: 'Raumbuch: Vorschläge', zeichen: 'assistent', gruppe: 'Planen', tun: () => void raumbuchVorschlaege(String(z.projekt), String(z.version)) },
        { titel: 'Wohnflächen einlesen', zeichen: 'datei_hoch', gruppe: 'Planen', tun: () => wohnflaechenEinlesen(String(z.projekt), String(z.version)) }] : [])] : []),
      { titel: 'IFC ausgeben', zeichen: 'export', gruppe: 'Datei', rechts: true, tun: () => ifcAusgeben(String(z.projekt), String(z.version)) },
],
    // mehrere wählen und gemeinsam ändern (ein Feld für alle setzen), Excel der Auswahl
    // die Gebäudekarte: Plan einlesen, Kostenrahmen und weitere Gebäudeteile
    ...(o === 'gebaeude' ? {
      // zwei Wege zum Gebäude: ein Plan, oder anlegen mit den Angaben, aus denen „Wissen“ seine Größe und Form rechnet (24.12.2026, der alte
      // Assistent ist weg – Entscheidung 22.12.2026); alles Weitere steht danach in der Karte
      neuFelder: ['name', 'nutzung', 'grundflaeche', 'geschosszahl', 'nachbarn', 'wohnflaeche', 'einheiten', 'dach_oben', 'dachform', 'keller'],
      kartenZusatz: (z: Zeile) => <><ModellWege projekt={String(z.werte.projekt)} version={String(z.werte.version)} /><Kostenrahmen gebaeude={z} /><GebaeudeTeile gebaeude={z} /></>,
      // ohne Gebäude: wie im bisherigen Bauportal fragen, wie man beginnen will
      leer: (z: Record<string, string | number | boolean | null>, neu: () => void) => (
        <LeereSeite mitte titel="Noch kein Gebäude in diesem Projekt">
          <p class="still-text">Wie willst du beginnen? Am genauesten mit dem Plan aus dem CAD-Programm (IFC). Ohne Plan genügen dem Assistenten vier Angaben: Er nimmt an, was bei Baujahr und Gebäudeart üblich ist, und fragt nach dem, was am Ergebnis am meisten ändert.</p>
          <Show when={darf('bauteil', 'schreiben')}><div class="reihe">
            <button class="knopf haupt" onClick={() => ifcEinlesen(String(z.projekt), String(z.version))}>Plan einlesen (IFC) …</button>
            <button class="knopf" onClick={() => appOeffnen('gebaeudemodell', 'wissen')}>Mit dem Assistenten beginnen</button>
            <button class="knopf" onClick={neu}>Gebäude anlegen …</button>
          </div></Show>
        </LeereSeite>
      ),
    } : {}),
  } satisfies Anpassung])),
  tagesbericht: {
    // nächste Nummer im Projekt, heutiges Datum und Uhrzeit, Bauleitung: wer den Bericht anlegt
    neuVorgabe: (vorhandene) => neuerBericht(vorhandene, ich().id),
    mitte: (m) => <Berichtsseite {...m} />,
    links: (m) => <BerichtLinks {...m} />,
    // wie im bisherigen Bautagebuch: oben links das Projekt und wie viele Berichte es hat
    linksTitel: (m) => { const n = m.alle().length, pr = sicht.projekt?.[projektId() ?? '']?.werte; return `${pr ? projektTitel(pr) + ' · ' : ''}${n} ${n === 1 ? 'Bericht' : 'Berichte'}`; },
    linksZuerst: true,
    details: (z, heftzwecke) => (berichtDetailsDa() || !handy() ? BerichtDetails(z, heftzwecke) : undefined),
  },
  aufbau: { kartenZusatz: (z) => <AufbauSchichten aufbau={z} />,
    // Aufbauten ohne Vorlage dem Baukasten zuordnen – nach Baustoff und Dicke, mit KI-Modus auch das Übrige (25.12.2026)
    knoepfe: (z) => (darf('aufbau', 'schreiben') ? [{ titel: 'Vorlagen vorschlagen', zeichen: 'assistent', gruppe: 'Planen', tun: () => void aufbauVorschlaege(String(z.projekt), String(z.version)) }] : []) },
  ws_bauteil: WS_BAUTEIL,
  ws_katalog: WS_KATALOG,
  nachricht: { kartenZusatz: (z) => <NachrichtAnhaenge nachricht={z} /> },
  // ändern und abhaken nur die Zuständigen und wer es angelegt hat (Entscheidung 18.12.2026) – die anderen sehen es nur
  aufgabe: { kartenZusatz: (z) => <FristKnoepfe objekt="aufgabe" z={z} datum="faellig" />,
    kartenGesperrt: aufgabeNurAnsehen },
  bericht_eintrag: { kartenZusatz: (z) => <Show when={['mangel', 'weisung', 'aufgabe'].includes(String(z.werte.art))}><FristKnoepfe objekt="bericht_eintrag" z={z} datum="frist" /></Show> },
  // Fehler & Fragen: das Bildschirmfoto der Meldung (verkleinert, nur für den Bereich „System“)
  // Fehler & Fragen: der Eingang für „?“ → „Fehler melden“ / „Frage stellen“ – angelegt wird dort, nicht hier (ohne „Neu“); leer erklärt die Seite sich selbst
  meldung: { kartenZusatz: (z) => <Show when={z.werte.bild === true}><img class="meldung-bild" src={`/api/meldung/${z.id}/bild`} alt="Bildschirmfoto zur Meldung" /></Show>, ohneNeu: true,
    leer: () => <LeereSeite titel="Noch nichts gemeldet"><p class="still-text">Hier kommt an, was jemand im Bauportal oben über „?“ → „Fehler melden“ oder „Frage stellen“ schickt – mit Bildschirmfoto und den Angaben, wo es passiert ist (App, Projekt, Browser). Eine Antwort hier sieht, wer gefragt hat, unter seinen Fragen am „?“. Links nach Stand gegliedert: neu, in Arbeit, beantwortet, erledigt.</p></LeereSeite> },
  // Ausschreibung: Summen in den Karten
  lv: { kartenOben: (z) => <><WikiHinweis worte={() => [z.werte.name, verweisname('gewerk', String(z.werte.gewerk ?? '')),
    ...lebende('lv_position').filter((q) => q.werte.lv === z.id && q.werte.art === 'titel').map((q) => q.werte.kurztext)]} /><LvUeberblick lv={z} /></>, kartenEinschub: { vergabenummer: (z) => <VergabenummerVorschlag lv={z} /> } },
  nachtrag: { kartenOben: (z) => <NachtragOben nachtrag={z} /> },
  lv_position: { kartenFeldKontext: { langtext: (z, e, el) => langtextMenue(e, el, (t) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: z.id, werte: { langtext: t } }, 'Bietertextergänzung')) },
    // Fenster „Eigenschaften“ wie bisher (ava-bearbeiten.js eigDialog): 760 × 640, Reiter Allgemein · Weiteres (Kostengruppen als Tabelle) · Menge · Foto (Drag & Drop ins Fenster); Felder wie in jeder Karte
    fensterGroesse: { breite: 760, hoehe: 640 },
    fensterReiter: (z) => (z.werte.art === 'titel' ? [{ titel: 'Gliederungspunkt', felder: ['kurztext'], links: true, dazu: (q) => <GliederungNachtrag titel={q} /> }] : [
      // Menge, Einheit, EP und Rechenweg als ein Block unter dem Langtext (Wunsch 09.12.2026); der Langtext hat eine feste Höhe und lässt sich
      // von Hand ziehen – dann rollt das Fenster (Wunsch 21.12.2026, statt „nimmt die freie Höhe“)
      // die Ordnungszahl in Blöcken wie in den Details rechts (Hinweistexte haben keine eigene) – 17.12.2026
      { titel: 'Allgemein', felder: ['oz', 'kurztext', 'langtext'], block: ['menge', 'einheit', 'ep', 'mengen_rechenweg'], links: true,
        statt: { oz: (q) => (istHinweis(q.werte.art) ? undefined : <OzBloecke pos={q} gesperrt={lvBefehle()?.sperre() === 'gesperrt'} />) }, dazu: (q) => <><PositionAusModell pos={q} /><PositionSumme pos={q} /></> },
      // die Bietertextergänzung steht unter „Weiteres“ (21.12.2026) – unter dem Langtext nahm sie Platz weg
      { titel: 'Weiteres', felder: ['art', 'bezug'], links: true, dazu: (q) => <BieterKnopf pos={q} />,
        tabelle: { titel: 'Kostengruppen', kopf: ['Kostenberechnung', 'Kostengruppe'], zeilen: [{ text: 'DIN 276 (2018-12)', feld: 'kostengruppe' }, { text: 'DIN 276-1 (2008-12) für die HOAI', feld: 'kg_2008' },
          // die Fassung von 1981 ist längst ersetzt – sie steht nur noch, wo sie aus alten Katalogen schon gesetzt ist
          ...(z.werte.kg_1981 ? [{ text: 'DIN 276 (1981)', feld: 'kg_1981' }] : []), { text: 'Leistungsbereiche', feld: 'leistungsbereich' }] } },
      { titel: 'Fenster & Türen', felder: [], dazu: (q) => <PositionElement pos={q} schalter /> },   // an der Stelle des Reiters „Menge“ (09.12.2026)
      { titel: 'Fotos & Dokumente', felder: [], dazu: (q) => <PositionBilder pos={q} offen ohneElement /> }]),   // ein Register für alles an der Position (Wunsch 07.12.2026)
    fensterEinschub: { kurztext: (z) => <BezugMarke pos={z} />, art: (z) => <><ZuschlagAuf pos={z} /><PositionSchalter pos={z} /></>, bezug: (z) => <><BezugHinweis pos={z} /><Quellverweis pos={z} /></>, mengen_rechenweg: (z) => <MengeAusRechenweg pos={z} />, ep: (z) => <PreisImNetz pos={z} /> },
    fensterDateien: (z) => { const t = `Position ${String(z.werte.oz ?? '')} ${String(z.werte.kurztext ?? '')}`.trim();
      return { titel: `Fotos und Skizzen zu ${t}`, dateien: (f) => dokumenteAblegen(f, { zu: { objekt: 'lv_position', id: z.id, titel: t, art: 'lvbild' }, direkt: true }) }; },
    kartenOben: (z) => <GliederungUeberblick titel={z} />, kartenZusatz: (z) => PositionSumme({ pos: z }), kartenEinschub: { kurztext: (z) => <BezugMarke pos={z} />, bezug: (z) => <BezugHinweis pos={z} />, ep: (z) => <ZuschlagAuf pos={z} />, mengen_rechenweg: (z) => <MengeAusRechenweg pos={z} />, langtext: (z) => <PositionBilder pos={z} /> }, neuVorgabe: (vorh, schon) => {
    // im Nachtrag: dessen Nummer vorne (N1.0010, N1.0020 …), sonst hinter der letzten Position der Ausschreibung
    const nt = schon.nachtrag ? sicht.nachtrag?.[String(schon.nachtrag)] : undefined;
    if (nt) { const eigene = vorh.filter((x) => x.werte.nachtrag === nt.id); return { art: 'normal', oz: eigene.length ? naechsteOz(eigene) : `${String(nt.werte.nummer || 'N')}.0010` }; }
    return { art: 'normal', oz: naechsteOz(vorh.filter((x) => x.werte.lv === schon.lv && !x.werte.nachtrag)) };
  } },
  angebot: { kartenZusatz: (z) => <><AngebotSumme angebot={z} /><BesprechungKnopf angebot={z} /></> },
  // Bieterfrage: unter der Antwort, an wen sie geht (16.12.2026)
  bieterfrage: { kartenEinschub: { Antwort: (z) => <AntwortAn z={z} /> }, fensterEinschub: { Antwort: (z) => <AntwortAn z={z} /> } },
  // Post & Vorgänge: neu von heute und von mir; der Satz der Art im Schreiben an die Firma
  drucklayout: { kartenZusatz: (z) => <LayoutBearbeiten layout={z} oeffnen={layoutOeffnen} objektVon={(id) => zustand()!.module.flatMap((x) => x.ausdrucke ?? []).find((x) => x.id === id)?.objekt} />,
    // Neues Layout (11.12.2026: Layouts entstehen hier, nicht mehr in jeder Druckvorschau): Ausdruck wählen – der Layouteditor öffnet mit dem
    // jüngsten Eintrag als Muster, dort „Neu“. Nur Ausdrucke, zu denen es schon einen Eintrag gibt.
    knoepfe: () => (darf('drucklayout', 'schreiben') ? [{ titel: 'Neues Layout', gruppe: 'Neu', tun: () => {}, inhalt: () => {
      const wahl = () => zustand()!.module.flatMap((x) => x.ausdrucke ?? []).filter((a) => lebende(a.objekt).length).map((a) => ({ wert: a.id, titel: a.titel })).sort((x, y) => x.titel.localeCompare(y.titel, 'de'));
      return <Auswahlliste titel="Neues Layout für …" platzhalter="Neues Layout für …" wert="" optionen={wahl()} onWert={(id) => { const a = zustand()!.module.flatMap((x) => x.ausdrucke ?? []).find((x) => x.id === id);
        const z = a ? [...lebende(a.objekt)].sort((x, y) => y.id.localeCompare(x.id))[0] : undefined; if (a && z) layoutNeuOeffnen(a.id, z.id); }} />; } }] : []) },
  // wie bisher „＋ Neu …“: erst wählen, was angelegt wird (Vorgang, Nachricht, Schreiben nach VOB/B)
  // Abnahme vor Ort (wie bisher): oben in der Karte Stand, „Abnahme vor Ort öffnen“, PDF, Nachtrag; neu über „Abnahme vor Ort“
  // in der Karte wie im Ablauf vor Ort: nach den Teilnehmer:innen die Mängel (mit Fotos), unter der Erklärung der Satz zur Mängelliste (15.12.2026)
  abnahme: { ohneNeu: true, kartenOben: (z) => <AbnahmeKnoepfe z={z} />,
    kartenEinschub: { 'Teilnehmer:in': (z) => <fieldset class="abnahme-maengel"><legend>Mängel</legend><AbnahmeMaengel id={z.id} /></fieldset>, 'Erklärung': (z) => <ErklaerungHinweis id={z.id} /> },
    knoepfe: (f) => (darf('abnahme', 'schreiben') && f.projekt ? [{ titel: 'Abnahme vor Ort', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => abnahmeNeu(String(f.projekt)) }] : []) },
  // Wiki: Prüfung unter der Karte, „zu prüfen“ vor dem Titel in der Liste
  wiki_eintrag: { kartenZusatz: (z) => <WikiPruefung z={z} />, zelle: (f, z) => (f.name === 'titel' ? <WikiTitel z={z} /> : undefined),
    neuVorgabe: () => ({ von: ich().id, am: heuteIso() }) },
  // Baubesprechung (08.12.2026): neu mit nächster Nummer und den Teilnehmer:innen der letzten; unter der Karte die Punkte
  baubesprechung: { neuVorgabe: besprechungVorgabe, kartenZusatz: (z) => <BesprechungPunkte z={z} /> },
  planversand: { ohneNeu: true, knoepfe: (f) => (darf('planversand', 'schreiben') && f.projekt ? [{ titel: 'Planübergabe', zeichen: 'senden', gruppe: 'Neu', haupt: true, tun: () => planuebergabe(String(f.projekt)) }] : []) },
  postvorgang: { neuVorgabe: () => vorgangVorgabe(), ohneNeu: true, kartenZusatz: (z) => <VorgangSchriftverkehr z={z} />, kartenEinschub: { einleitung: (z) => <EinleitungDerArt z={z} />, text: (z) => <><AusDemBautagebuch z={z} /><NeueMaengelInsBautagebuch z={z} /></>, frist: (z) => <><FristInDieMaengel z={z} /><NaechsterSchritt z={z} /></> },
    knoepfe: (f) => (darf('postvorgang', 'schreiben') && f.projekt ? [{ titel: 'Neu …', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => setNeuWahlOffen(String(f.projekt)) }] : []) },
  // wie im Mock (Entscheidung 09.12.2026): drei Reiter wie der rechte Seitenbereich – am Bildschirm ausfüllen, auf Papier, zurück in die Plattform
  bauvertrag: { kartenOben: (z) => <BauvertragArt z={z} />, kartenAngabenTitel: 'Am Bildschirm', kartenReiter: (z) => [{ titel: 'Auf Papier', inhalt: () => <DruckBlatt ausdruck="ava.bauvertrag" objekt={z.id} /> }] },
  // ohne Reiter (12.12.2026): das Formular steht immer zuerst da; Papier über die Menüleiste, der Rückweg als Leiste über dem Formular
  besprechung: {
    kartenOben: (z) => <BesprechungAbgleich z={z} />, kartenEinschub: { [GRUNDLAGEN[GRUNDLAGEN.length - 1]![0]]: (z) => <GrundlagenMerken z={z} />, bauherr: (z) => <BauherrWahl z={z} />, preis: (z) => <VerguetungPruefung z={z} /> } },
  rechnung: { kartenZusatz: (z) => <RechnungLeiter rechnung={z} />, fensterGroesse: { breite: 1180, hoehe: 1400 },   // im Fenster so groß wie „Rechnung prüfen“ (15.12.2026); die Höhe endet am Bildschirmrand
    knoepfe: (z) => (darf('rechnung', 'schreiben') ? [{ titel: 'Rechnung einlesen …', zeichen: 'datei_hoch', gruppe: 'Austausch', tun: () => rechnungEinlesen(String(z.projekt)) }] : []) },
  // Fotos wie im bisherigen Bauportal: Vorschaubilder nebeneinander, rechts das Foto groß (‹ 1 von n › blättert)
  foto: {
    kachelnZuerst: true, kachelBreite: 150, kachelDicht: true,
    kachel: (z) => <figure class="foto-kachel"><img src={`/api/foto/vorschau/${z.id}`} alt={String(z.werte.beschriftung || z.werte.name)} loading="lazy" /><figcaption>{String(z.werte.beschriftung || '') || <span class="still-text">{String(sicht.tagesbericht?.[String(z.werte.bericht)]?.werte.nummer ? `Bericht ${String(sicht.tagesbericht[String(z.werte.bericht)]!.werte.nummer)}` : '')}</span>}</figcaption></figure>,
    kartenOben: (z) => <a class="foto-gross" href={`/api/foto/original/${z.id}`} title="Groß ansehen" onClick={(e) => { e.preventDefault(); ansehen([{ url: `/api/foto/original/${z.id}`, name: String(z.werte.beschriftung || z.werte.name), typ: 'bild' }]); }}><img src={`/api/foto/original/${z.id}`} alt={String(z.werte.beschriftung || z.werte.name)} /></a>,
  },
  kontakt: {
    kachel: (z) => <KontaktKachel kontakt={z} />,
    // wie im bisherigen Bauportal: oben Anrufen, E-Mail, Route, Ins Handy
    kartenOben: (z) => <KontaktOben kontakt={z} />,
    // weitere Kontaktwege jeweils unter dem ersten Eintrag ihrer Art; ohne Gruppe Ansprechpartner:in (Privatperson) stehen Ansprechpartner:innen unter der Anschrift
    kartenEinschub: { 'Ansprechpartner:in': (z) => <Kontaktwege kontakt={z} art="person" />, mobil: (z) => <Kontaktwege kontakt={z} art="telefon" />, web: (z) => <Kontaktwege kontakt={z} art="email" />,
      Anschrift: (z) => <><Kontaktwege kontakt={z} art="anschrift" /><Show when={!mitAnsprechpartner(z)}><Kontaktwege kontakt={z} art="person" /></Show></> },
    kartenReiter: (z) => [{ titel: 'Projekte', inhalt: () => <KontaktProjekte kontakt={z} /> }, ...(darf('nachricht', 'lesen') ? [{ titel: 'Schriftverkehr', inhalt: () => <KontaktSchriftverkehr kontakt={z} /> }] : [])],
    knoepfe: () => [...(darf('kontakt', 'schreiben') ? [{ titel: 'Vom Bildschirm …', zeichen: 'foto', gruppe: 'Neu', tun: () => void kontaktVomBildschirm() }, { titel: 'Aus kopiertem Text', zeichen: 'einfuegen', gruppe: 'Neu', tun: () => void kontaktAusKopiertemText() },
      { titel: 'Einlesen …', zeichen: 'datei_hoch', gruppe: 'Datei', rechts: true, tun: () => adressenEinlesen() }] : []), ...(darf('kontakt', 'loeschen') ? [{ titel: 'Aufräumen', zeichen: 'aufraeumen', gruppe: 'Liste', tun: () => aufraeumenOeffnen() }] : [])],
    auswahl: kontaktAuswahl,   // mehrere wählen: Projekt, Ändern, Ausgeben, Zusammenführen
    // Spalte „Projekte“ (Wunsch 16.12.2026): die Projektnummern, an denen der Kontakt beteiligt ist
    rechenSpalten: [{ feld: { name: 'projekte', titel: 'Projekte', art: 'text', inListe: true, breite: 160 },
      wert: (z) => (beteiligungen().get(z.id) ?? []).map((x) => String(x.projekt.werte.nummer || x.projekt.werte.name || '')).join(', ') || null }],
  },
  vorgang: { mitte: (m) => <Balkenplan {...m} />, kartenOben: (z) => <VorgangAusModell vorgang={z} />, kartenEinschub: { Termine: (z) => <Abhaengigkeiten vorgang={z} /> },
    // Doppelklick: „Leistungsinformationen“ wie bisher (bisher 640 × 520 bei kleineren Feldern – hier 720 × 640, Reiter Allgemein · Vorgänger · Abschnitte · Notizen)
    fensterGroesse: { breite: 720, hoehe: 640 }, fensterReiter: (z) => leistungReiter(z) },
  leistungsvorlage: { kartenEinschub: { dauer: (z) => <DauerGelernt vorlage={z} />, vorgaenger: (z) => <VorgaengerGelernt vorlage={z} /> } },   // gelernte Dauer gleich unter der Richtdauer
  ki_anbindung: { kartenZusatz: (z) => <KiEinrichten anbindung={z} /> },
  pruefzugang: { kartenZusatz: (z) => <PruefSchluessel zugang={z} /> },
  telefonanlage: { kartenZusatz: (z) => <TelefonSchluessel anlage={z} /> },
  benutzer: {
    kartenZusatz: (z) => <><KontoAnmeldung benutzer={z} /><HandyGeraete benutzer={z.id} /></>,
    // wie bisher: Konten aus Microsoft 365 übernehmen (nur Administrator:innen)
    knoepfe: () => (istAdmin() ? [{ titel: 'Aus Microsoft 365 …', zeichen: 'import', gruppe: 'Neu', tun: () => m365Holen() }] : []),
    zelle: (f, z) => (f.name === 'gesperrt' && z.werte.gesperrt ? <span class="marke-gesperrt">gesperrt</span> : undefined),
  },
};
// Gebäudemodell, Bauteile, Geschosse, Räume, Aufbauten: der Zustand des Gebäudes über der Liste – sie zeigt, was es in diesem Zustand gibt, und in der Spalte „Im Zustand“,
// was sich gegenüber dem Zustand davor ändert (Entscheidungen zum Entwurf, 23.12.2026)
for (const o of ['bauteil', 'geschoss', 'raum', 'aufbau']) { const vor = ANPASSUNG[o] ?? {};   // überall derselbe Baustein (Entscheidung 23.12.2026: Feld „Zustand“ wie beim Bauteil)
  ANPASSUNG[o] = { ...vor, oben: (zus) => <>{vor.oben?.(zus)}<Zustandswahl legende={hatObjektzeichen(o)} /></>, nurFolgt: () => (vor.nurFolgt?.(), gewaehlterZustand()),
    nur: (w) => (vor.nur?.(w) ?? true) && imZustand(w.zustand) !== null,
    rechenSpalten: [...(vor.rechenSpalten ?? []), { feld: { name: 'im_zustand', titel: 'Im Zustand', art: 'text', inListe: true, breite: 120 }, wert: (z) => imZustand(z.werte.zustand) ?? '' }],
    zelle: (f, z) => (f.name === 'im_zustand' ? <span class={`im-zustand ${imZustand(z.werte.zustand) === 'neu' ? 'neu' : imZustand(z.werte.zustand) === 'entfällt' ? 'weg' : ''}`}>{imZustand(z.werte.zustand)}</span> : vor.zelle?.(f, z)) }; }
// zu welchem Gebäude oder Gebäudeteil etwas gehört – überall dasselbe Zeichen, und über der Liste die Wahl, welche Teile zu sehen sind (T1, T2; 27.12.2026)
const OHNE_TEILWAHL = { raum: ANPASSUNG.raum! };
for (const o of ['bauteil', 'geschoss', 'raum']) { const vor = ANPASSUNG[o]!;
  ANPASSUNG[o] = { ...vor, vorName: (z) => <BausteinTeilzeichen objekt={o} zeile={z} />, oben: (zus) => <>{vor.oben?.(zus)}<Teilwahl version={zus.version} /></>,
    nurFolgt: () => (teilwahlFolgt(), vor.nurFolgt?.()), nur: (w) => (vor.nur?.(w) ?? true) && teilZuSehen(w) }; }
ANPASSUNG.gebaeude = { ...ANPASSUNG.gebaeude, vorName: (z) => <BausteinTeilzeichen objekt="gebaeude" zeile={z} /> };
ANPASSUNG.bauteil = { ...ANPASSUNG.bauteil, karteFelder: ['geschoss', 'menge', 'aufbau', 'zustand'] };   // am Handy: wo, wie viel, woraus
// Gebäudemodell: oben in der Karte eines Bausteins die Eigenschaftskarte des gewählten Werts (Klick auf die Belegstufe)
for (const o of ['gebaeudeteil', 'geschoss', 'zone', 'raum', 'bauteil', 'aufbau', 'aufbau_schicht', 'leistung']) { const vor = ANPASSUNG[o]?.kartenOben; ANPASSUNG[o] = { ...ANPASSUNG[o], detailsHinweis: ANPASSUNG[o]?.detailsHinweis ?? 'Eine Zeile anklicken – hier stehen dann alle Angaben. Was das Bauportal errechnet, änderst du im Assistenten.', kartenOben: (z) => <><ErrechnetHinweis objekt={o} zeile={z} /><Eigenschaftskarte objekt={o} zeile={z} /><Show when={!o.startsWith('aufbau')}><GehoertZu objekt={o} zeile={z} /></Show>{vor?.(z)}</> }; }
{ const vor = ANPASSUNG.gebaeude!.kartenOben; ANPASSUNG.gebaeude!.kartenOben = (z) => <><GehoertZu objekt="gebaeude" zeile={z} />{vor?.(z)}</>; }

// Anpassung je Objekt; eine einzelne Ansicht kann darüber eigene Stellschrauben haben (Schlüssel „modul.ansicht“, z. B. die 3D-Ansicht der Bauteile)
// und eine ganze App eigene für alle ihre Ansichten (Schlüssel „modul“, z. B. AVA: Kopf des LV und Ablauf)
const anpassung = (objekt: string, ansicht?: string): Anpassung => ({ ...ANPASSUNG[objekt], ...(ansicht ? { ...MODUL_ANPASSUNG[ansicht.split('.')[0]!], ...ANSICHT_ANPASSUNG[ansicht] } : {}), kartenZusatz: kartenZusatz(objekt) });
const MODUL_ANPASSUNG: Record<string, Anpassung> = { ava: AVA_OBEN, bauantrag: BAUANTRAG_OBEN, baukosten: BAUKOSTEN_OBEN, waermeschutz: WAERMESCHUTZ_OBEN, zeiten: ZEITEN_OBEN };

/** Karte im Fenster (kartendialog.ts): dieselbe Karte mit ihren Stellschrauben. Jede Änderung ist sofort ein Schritt; OK schließt,
 *  Abbrechen nimmt mit Rückfrage alle Schritte zurück, die im Fenster gemacht wurden. */
// welcher Reiter im Fenster zuletzt offen war (je Objektart, wie bisher „eigTab“) – beim nächsten Öffnen wieder dieser
const [fensterReiterWahl, setFensterReiterWahl] = createSignal<Record<string, string | null>>({});
export function KarteImFensterZeigen() {
  return <Show when={karteImFenster()} keyed>{(k) => {
    const m = modell(k.objekt), a = anpassung(k.objekt), start = k.seit ?? verlauf().zurueck;
    const [id, setId] = createSignal(k.id);
    // Rückgängig im schwebenden Fenster (wie bisher): nimmt zurück, was an diesem Eintrag seit dem Zeigen geändert wurde
    const [seit, setSeit] = createSignal(start);
    const zeile = () => sicht[k.objekt]?.[id()];
    const gehe = (n: string | undefined) => { if (n) { setId(n); setSeit(verlauf().zurueck); k.onEintrag?.(n); } };
    const stelle = () => { const ids = k.reihe?.() ?? []; return { ids, i: ids.indexOf(id()) }; };
    const blaettern = () => { const { ids, i } = stelle(); return i < 0 ? undefined : { nr: i + 1, anzahl: ids.length, onSchritt: (s: -1 | 1) => gehe(ids[i + s]) }; };
    const schritte = () => Math.max(0, verlauf().zurueck - start);
    const zu = () => setKarteImFenster(null);
    const verwerfen = () => { for (let i = schritte(); i > 0; i--) rueckgaengig(); zu(); };
    const tabs = (z: Zeile) => (k.nurGruppen || k.nurFelder ? undefined : a.fensterReiter?.(z));
    const titel = () => k.titelVon?.(id()) ?? k.titel;
    const karte = (mitBlaettern: boolean, ohneKi = false) => <Show when={zeile()} fallback={<p class="still-text">Nicht (mehr) vorhanden.</p>}>{(z) =>
      <Detailkarte modell={m} zeile={z()} ohneKopf ohneRahmen zusatz={k.nurGruppen || k.nurFelder || tabs(z()) ? undefined : a.kartenZusatz} oben={k.ohneOben || k.nurGruppen || k.nurFelder || tabs(z()) ? undefined : a.kartenOben} seite={k.nurGruppen || k.nurFelder || tabs(z()) ? undefined : a.kartenSeite} einschub={tabs(z()) ? a.fensterEinschub ?? a.kartenEinschub : a.kartenEinschub}
        abschnitte={k.abschnitte} angabenReiter={k.nurGruppen || k.nurFelder ? undefined : a.fensterReiter} reiterGewaehlt={fensterReiterWahl()[k.objekt] ?? null} onReiterGewaehlt={(t) => setFensterReiterWahl({ ...fensterReiterWahl(), [k.objekt]: t })} feldKontext={a.kartenFeldKontext} reiter={k.nurGruppen || k.nurFelder ? undefined : a.kartenReiter} nurGruppen={k.nurGruppen} nurFelder={k.nurFelder} blaettern={mitBlaettern ? blaettern() : undefined} verborgen={k.verborgen} ohneKi={ohneKi} />}</Show>;
    if (k.schwebend) {
      // solange das Fenster offen ist, gehören hineingezogene Dateien (Drag & Drop) zum Eintrag im Fenster
      if (a.fensterDateien && darf('dokument', 'schreiben')) { const vorher = untrack(ablageZiel); createEffect(() => { const z = zeile(); setAblageZiel(z ? a.fensterDateien!(z) : vorher); }); onCleanup(() => setAblageZiel(vorher)); }
      const zurueck = () => { for (let i = verlauf().zurueck - seit(); i > 0; i--) rueckgaengig(); setSeit(verlauf().zurueck); };
      // Leistungsinformationen: Abbrechen nimmt mit Rückfrage zurück, was im Fenster geändert wurde; OK behält es. Geschlossen wird nur über
      // die Knöpfe unten (Bedienregel: kein ×), Abbrechen links vom Hauptknopf
      const [frage, setFrage] = createSignal(false);
      const abbrechen = () => (schritte() > 0 ? setFrage(true) : zu());
      // über den Rand des Browsers gezogen steht das Fenster auf jedem Bildschirm (Wunsch 11.12.2026, z. B. Fenster- und Türbauer – Baustein Schwebefenster)
      return <Schwebefenster titel={titel()} ohneKreuz schluessel={`karte.${k.objekt}`} breite={a.fensterGroesse?.breite} hoehe={a.fensterGroesse?.hoehe} onZu={k.okAbbrechen ? abbrechen : zu}
        blaettern={blaettern() ? { schritt: (s) => blaettern()!.onSchritt(s), vor: stelle().i > 0, nach: stelle().i < stelle().ids.length - 1 } : undefined}
        fuss={<Show when={!frage()} fallback={<VerwerfenFrage onWeiter={() => setFrage(false)} onVerwerfen={verwerfen} />}><Show when={k.neu && darf(k.objekt, 'schreiben')}><button type="button" class="knopf" title="neuer Eintrag darunter" onClick={() => gehe(k.neu!(id()))}>Neu</button></Show>
          <button type="button" class="knopf" title="Änderungen an diesem Eintrag zurücknehmen" disabled={verlauf().zurueck <= seit()} onClick={zurueck}>Rückgängig</button>
          <span class="luecke" /><Show when={k.okAbbrechen}><button type="button" class="knopf" onClick={abbrechen}>Abbrechen</button></Show>
          <button type="button" class="knopf haupt" onClick={zu}>{k.okAbbrechen ? 'OK' : 'Schließen'}</button></Show>}>
        <div class="schwebe-karte">{karte(false, true)}</div>
      </Schwebefenster>;
    }
    return <Dialog titel={titel()} unter={k.unter} breit breite={k.breite} onAbbrechen={verwerfen} geaendert={() => schritte() > 0}
      knoepfe={<><Show when={k.loeschbar && zeile() && darf(k.objekt, 'loeschen')}><button type="button" class="knopf gefahr" title="In den Papierkorb – Rückgängig wie überall" onClick={() => {
          ausfuehren({ objekt: k.objekt, art: 'loeschen', objektId: id() }, `${m.titel} löschen`); zu(); hinweis(`${m.titel} gelöscht – rückgängig mit Strg+Z.`); }}>Löschen</button></Show>
        {(() => { const rest = () => <><Show when={k.neu && darf(k.objekt, 'schreiben')}><button type="button" class="knopf" title="neuer Eintrag darunter" onClick={() => gehe(k.neu!(id()))}>Neu</button></Show>
        <button type="button" class="knopf" data-abbrechen onClick={verwerfen}>Abbrechen</button><button type="button" class="knopf haupt" onClick={zu}>OK</button></>;
        return <Show when={k.loeschbar} fallback={rest()}><div class="knopf-paar">{rest()}</div></Show>; })()}</>}>
      <Show when={k.register}>{(r) => <div class="fenster-register" role="tablist">
        <For each={r()}>{(x) => <button type="button" role="tab" aria-selected={x.titel === k.reiter} classList={{ an: x.titel === k.reiter }}
          onClick={() => { if (x.titel !== k.reiter) setKarteImFenster({ ...x.auftrag, register: r(), reiter: x.titel, seit: start }); }}>{x.titel}</button>}</For></div>}</Show>
      {karte(true)}
    </Dialog>;
  }}</Show>;
}
/** Fenster- bzw. Türliste: dieselbe Tabelle über den Listen des Projekts, nur die Einträge der Gattung (Entscheidung 07.12.2026). */
const tuerAnsicht = (g: Gattung): Anpassung => ({ kopf: () => <AvaProjektKopf />, menueMitte: undefined, neuTitel: g === 'fenster' ? 'Fenster' : 'Tür', neuSofort: true,   // ohne Vordialog (Wunsch 08.12.2026): die Zeile entsteht, rechts steht gleich der Fenster- bzw. Türbauer
 
  knoepfe: (z, auswahl) => tuerKnoepfe(String(z.projekt), g, auswahl), oben: (z) => <TuerlisteOben projekt={String(z.projekt)} gattung={g} />,
  fest: (): Record<string, string> => { const l = projektId() ? gewaehlteListe(projektId()!) : undefined; return l ? { liste: l } : {}; },
  nur: (w) => gattungVon(w) === g,
  neuVorgabe: (vorhandene, schon, nach) => neueZeileVorgabe(vorhandene, g, nach), vorNeu: () => ersteListe(projektId()),
  zelle: (f, z) => (f.name === 'ausstattung' ? <span class="marken">{String(z.werte.ausstattung ?? '').split(',').filter(Boolean).map((w) => <span class="marke">{AUSSTATTUNG.find((o) => o.wert === w)?.titel ?? w}</span>)}</span> : undefined),
  tabelle: { saetze: g === 'fenster' ? FENSTER_SAETZE : TUER_SAETZE, excel: true, gruppenKopf: true, zeilenNummern: true, festeSpalten: ['nr', 'geschoss', 'raum'], filterOben: true,
    hinweis: 'Wie in Excel: klicken/ziehen markiert (Umschalt erweitert, Zeilennummer markiert ganze Zeilen), Tippen oder Doppelklick schreibt, Entf löscht, Strg+C / Strg+X / Strg+V kopiert und fügt ein – auch aus Excel –, Strg+D füllt nach unten, Strg+R nach rechts, das Kästchen unten rechts an der Markierung zieht eine Reihe (Nummern zählen hoch), Strg+Z macht rückgängig. Rechtsklick: Menü wie in Excel. Spalten wählen: Rechtsklick auf den Tabellenkopf; Klick auf eine Gruppe über den Spalten klappt sie zu.' },
  detailsHinweis: 'Zeile anklicken – hier stehen dann alle ihre Felder. Mehrere Zeilen markieren: Änderungen gelten für alle.' });
const ANSICHT_ANPASSUNG: Record<string, Anpassung> = {
  // am Handy wie bisher oben im Bautagebuch: Bericht | Kontakte
  'bautagebuch.kontakte': { oben: () => (handy() ? <BtReiter hier="kontakte" /> : undefined) },
  'dateien.planversand': { anzahlLinks: true },
  // Allplan-Kundenkataloge aus dem Baukasten (wie bisher „Allplan-Katalog“) – Ordner kukat1–5 für den Bürostandard
  'kataloge.bauteile': { knoepfe: () => [{ titel: 'Allplan-Katalog', zeichen: 'export', gruppe: 'Datei', rechts: true, tun: () => void allplanKatalog() }] },
  'kataloge.vergleichsprojekte': { knoepfe: () => (darf('vergleichsprojekt', 'schreiben') ? [{ titel: 'Kostenliste einlesen …', zeichen: 'datei_hoch', gruppe: 'Datei', hilfe: 'Die Excel-Kostenliste eines abgerechneten Projekts (Summen je Firma/Gewerk brutto) als Vergleichsprojekt übernehmen', tun: kostenlisteEinlesen }] : []) },
  'kataloge.importe': { ohneNeu: true, knoepfe: () => (darf('importkatalog', 'schreiben') ? [{ titel: 'Katalog einlesen …', zeichen: 'datei_hoch', gruppe: 'Neu', haupt: true, tun: () => setEinlesenOffen({}) }] : []) },
  ...BAUANTRAG_MITTE,
  ...BAUKOSTEN_MITTE,
  ...WAERMESCHUTZ_MITTE,
  ...ZEITEN_MITTE,
  ...HONORAR_MITTE,
  ...AKQUISE_MITTE,
  ...KARTE_MITTE,
  ...PERSONAL_MITTE,
  'bauzeitenplan.abhaengigkeiten': { mitte: (m) => <KatalogNetz {...m} />, sucheInMitte: true, detailsHinweis: 'Eine Leistung anklicken – hier steht dann ihre Karte.' },
  // wie bisher „↺ Zurücksetzen …“: Leistungen des Katalogs zurück auf den Stand ab Werk (eigene Einträge bleiben) – nur Administrator:innen
  // dazu wie bisher „Aus Projekten …“ und Import (Excel/CSV über den Baustein „Tabelle einlesen“)
  'bauzeitenplan.leistungen': { oben: () => <MehrfachHinweis />, knoepfe: () => [
    ...(darf('leistungsvorlage', 'schreiben') ? [{ titel: 'Aus Projekten …', zeichen: 'import', gruppe: 'Katalog', tun: () => katalogAusProjekten() }] : []),
    ...(istAdmin() ? [{ titel: 'Zurücksetzen …', zeichen: 'zurueck', gruppe: 'Katalog', tun: () => katalogZuruecksetzen('leistungen', 'Leistungen für den Bauzeitenplan') }] : []),
    ...(darf('leistungsvorlage', 'schreiben') ? [{ titel: 'Import', zeichen: 'datei_hoch', gruppe: 'Datei', rechts: true, tun: () => tabelleEinlesen({ modell: modell('leistungsvorlage'),
      felder: modell('leistungsvorlage').felder.filter((f) => !f.verborgen && f.name !== 'kennung'), fest: { kennung: '' }, vorschau: ['name', 'abschnitt', 'gewerk', 'dauer'] }) }] : []),
  ] },
  // rechts neben „Details“ der Reiter „Gebäudemodell“ (Terminplan daraus erzeugen, folgen, dazunehmen), über dem Plan das Band, was dem Modell gefolgt ist
  'bauzeitenplan.plan': { oben: (z) => <Show when={z.projekt && z.version}><PlanFolgeBand projekt={String(z.projekt)} version={String(z.version)} /></Show>,
    detailsReiter: (m) => ({ reiter: [{ titel: PLAN_REITER, inhalt: () => <PlanAusModell projekt={String(m.fest().projekt ?? '')} version={String(m.fest().version ?? '')} /> }], wahl: planReiter, onWahl: setPlanReiter }),
    detailsHinweis: 'Im Plan eine Leistung anklicken – hier stehen dann Bezeichnung, Gewerk, Firma, Termine, Fortschritt und Abhängigkeiten, direkt änderbar.' },
  'bauzeitenplan.ablauf': { mitte: (m) => <PlanAblauf {...m} />, ohneNeu: true, detailsHinweis: 'Eine Kiste anklicken – hier steht dann ihre erste Leistung.' },
  // oben kein Suchfeld: es suchte in den Projektbeteiligten, die Tabelle zeigt Gewerke – gefiltert wird wie immer in der Filterzeile der Tabelle
  'bauzeitenplan.beteiligte': { mitte: (m) => <GewerkeFirmen {...m} />, menueMitte: () => <></>, neuTitel: 'Gewerk', detailsHinweis: 'Eine Zeile mit Firma anklicken – hier steht dann der Eintrag der Projektbeteiligten. Firma, Vergabe und Notiz direkt in der Tabelle.' },
  'ava.lv': { nur: (w) => !w.ohne_lv,   // LVs ohne Positionen (Auftrag ohne LV, Rechnungen ohne Auftrag) haben hier nichts zu suchen (15.12.2026)
     mitte: (m) => <LvBearbeiten {...m} />, neuTitel: 'LV',
    detailsHinweis: 'Eine Zeile anklicken – hier stehen dann alle Angaben der Position (Kurz- und Langtext, Menge, Einheit, Preis), direkt änderbar.',
    // rechts wie bisher: Reiter Details · Kataloge · Bauteile; „Details“ zeigt die markierte Zeile des LV
    detailsReiter: (m) => ({ reiter: lvRechtsReiter(() => lvVon(m)), wahl: lvReiter, onWahl: setLvReiter }),
    details: (lv, heftzwecke, standard) => {
      const rechts = { heftzwecke: heftzwecke(), reiter: () => lvRechtsReiter(() => lv), reiterGewaehlt: lvReiter(), onReiterGewaehlt: setLvReiter, angabenTitel: 'Details' };
      const projekt = sicht.projekt?.[String(lv.werte.projekt)];
      // die Projektzeile: Überblick des Projekts mit „＋ Neues LV“ und „Projektdaten …“
      if (projektKarte() && projekt) return <Detailkarte modell={modell('projekt')} zeile={projekt} {...rechts} nurFelder={[]} kopfTitel={(x) => projektTitel(x.werte)} oben={(x) => <ProjektUeberblick projekt={x} />} />;
      const z = lvZeiger() ? sicht.lv_position?.[lvZeiger()!] : undefined;
      // eine Position wie bisher: Kopf „OZ Kurztext“, nur Kurztext, Menge, Einheit, EP, Art, Kostengruppe, Langtext – alles Weitere unter „Details bearbeiten …“;
      // ein Gliederungspunkt zeigt nur seinen Überblick
      if (z && !z.geloescht) return <Detailkarte modell={modell('lv_position')} {...karteVon('lv_position')} zeile={z} blaettern={lvBlaettern()} {...rechts} onZu={() => setLvZeiger(null)} verborgen={['projekt', 'lv', 'reihe']}
        kopfTitel={(x) => [x.werte.oz, x.werte.kurztext].filter(Boolean).join(' ')} nurFelder={z.werte.art === 'titel' ? [] : LV_DETAILS_FELDER} gesperrt={lvBefehle()?.sperre() === 'gesperrt'}
        oben={(x) => <LvDetailsOben zeile={x} />} zusatz={(x) => <LvDetailsUnten zeile={x} />} einschub={{ ep: (x) => <ZuschlagAuf pos={x} /> }} />;
      // das LV selbst: nur sein Überblick – „Im Archiv“ hier nicht (Wunsch 17.12.2026), „Eigenschaften …“ öffnet die Ausschreibungsdaten; löschen: Menüleiste „Löschen …“
      return z ? standard() : <Detailkarte modell={modell('lv')} {...karteVon('lv')} zeile={lv} {...rechts} nurFelder={[]}
        zusatz={(x) => <div class="reihe"><button type="button" class="knopf klein" onClick={() => ausschreibungsdatenOeffnen({ projekt: String(x.werte.projekt), lv: x })}>Eigenschaften …</button></div>} />;
    } },
  // Besprechung & Vergabe wie im alten Bauportal (Mock „Besprechung“): Bieter:innen mit Rang und Stand des Protokolls, Vergabe, Bauvertrag danach
  'ava.bauvertraege': { mitte: (m) => <Bauvertraege {...m} karte={karteVon} />, ohneNeu: true, ohneDetails: true },   // Mock 10.12.2026: Aufträge links, der Vertrag groß daneben
  'ava.besprechungen': { nur: (w) => !w.ohne_lv, mitte: (m) => <BesprechungVergabe {...m} karte={karteVon} />, ohneNeu: true, ohneDetails: true },   // das Protokoll steht groß in der Mitte (Mock 10.12.2026)
  'ava.preisspiegel': { nur: (w) => !w.ohne_lv,   // LVs ohne Positionen (Auftrag ohne LV, Rechnungen ohne Auftrag) haben hier nichts zu suchen (15.12.2026)
     mitte: (m) => <Preisspiegel {...m} />, ohneNeu: true,
    details: (_, heftzwecke, standard) => { const q = lvZeiger() ? sicht.lv_position?.[lvZeiger()!] : undefined; const a = psAngebot() ? sicht.angebot?.[psAngebot()!] : undefined;
      // Bemerkungen je Bieter:in als eigener Reiter (17.12.2026), neben den Reitern der Position
      return q && !q.geloescht ? <Detailkarte modell={modell('lv_position')} {...karteVon('lv_position')} zeile={q} blaettern={lvBlaettern()} heftzwecke={heftzwecke()} onZu={() => setLvZeiger(null)} verborgen={['projekt', 'lv', 'reihe']}
        reiter={(z) => [...(karteVon('lv_position').reiter?.(z) ?? []), ...(istHinweis(z.werte.art) || z.werte.art === 'titel' ? [] : [{ titel: `Bemerkungen${bemerkungenAnzahl(z) ? ` (${bemerkungenAnzahl(z)})` : ''}`, inhalt: () => <PositionBemerkungen pos={z} /> }])]} />
        : a && !a.geloescht ? <Detailkarte modell={modell('angebot')} zeile={a} heftzwecke={heftzwecke()} onZu={() => setPsAngebot(null)} verborgen={['projekt', 'lv']} zusatz={(z) => <><AngebotSumme angebot={z} /><BesprechungKnopf angebot={z} /></>} /> : standard(); },
    detailsHinweis: 'Links ein Leistungsverzeichnis wählen. Preise direkt in der Tabelle eintragen; „Vergeben an …“ beauftragt das Angebot.' },
  'ava.auftraege': { nur: (w) => !w.ohne_auftrag,   // Rechnungen ohne Auftrag erst nach „In einen Auftrag umwandeln“
     mitte: (m) => <Auftraege {...m} />, ohneNeu: true,
    detailsHinweis: 'Eine Position anklicken – hier steht dann ihre Karte. Ohne Auswahl: der Auftrag mit Nachträgen, Summen und Sicherheiten.',
    details: (z, heftzwecke) => { const q = lvZeiger() ? sicht.lv_position?.[lvZeiger()!] : undefined; const n = q && q.werte.art === 'titel' && q.werte.nachtrag ? sicht.nachtrag?.[String(q.werte.nachtrag)] : undefined;
      if (n && !n.geloescht) return <Detailkarte modell={modell('nachtrag')} {...karteVon('nachtrag')} zeile={n} heftzwecke={heftzwecke()} onZu={() => setLvZeiger(null)} verborgen={['projekt', 'lv', ...(pruefablaufFuer(String(n.werte.lv)) ? [] : NUR_PRUEFABLAUF)]} />;
      return q && !q.geloescht ? <Detailkarte modell={modell('lv_position')} {...karteVon('lv_position')} zeile={q} blaettern={lvBlaettern()} heftzwecke={heftzwecke()} onZu={() => setLvZeiger(null)} verborgen={['projekt', 'lv', 'reihe']} /> : <div class="karte"><div class="karte-kopf">{heftzwecke()}</div><AuftragKarte lv={z} /></div>; } },
  'ava.rechnungen': { mitte: (m) => <Rechnungen {...m} />, ohneNeu: true, rechtsBreite: 640,
    detailsHinweis: 'Im Baum eine Rechnung wählen – hier steht dann ihre Karte mit Rechenleiter, Freigabe (PDF) und den Abzügen des Auftrags.',
    details: (z, heftzwecke, standard) => { const r = gewaehlteRechnung(z.id); return r ? <RechnungRechts r={r} heftzwecke={heftzwecke()} /> : standard(); },
    // ist in der Ansicht kein LV gewählt (z. B. nur „dieses LV“), gilt das gewählte LV der AVA
    detailsOhneWahl: (heftzwecke) => { const l = gewaehltesLv(); const r = l ? gewaehlteRechnung(l.id) : null; return r ? <RechnungRechts r={r} heftzwecke={heftzwecke()} /> : undefined; } },
  'ava.versand': { nur: (w) => !w.ohne_lv,   // LVs ohne Positionen (Auftrag ohne LV, Rechnungen ohne Auftrag) haben hier nichts zu suchen (15.12.2026)
     mitte: (m) => <Versand {...m} />, ohneNeu: true, detailsTitel: 'Adresse',
    details: (_, heftzwecke, standard) => bieterAdresse(heftzwecke) ?? standard(), detailsOhneWahl: bieterAdresse,
    detailsHinweis: 'Ein Leistungsverzeichnis in der Liste wählen. Bieter:innen oben mit „Bieter:in“ dazunehmen; Rückmeldung, Nachfassen und Eingang direkt in der Tabelle.' },
  'post.mails': { mitte: (m) => <MailsMitte {...m} />, links: (m) => <MailsLinks {...m} />, linksTitel: 'Postfächer', ohneNeu: true, ohneDrucken: true,
    details: (z, heftzwecke) => <MailLesen z={z} heftzwecke={heftzwecke} />, detailsOhneWahl: mailOhneWahl, rechtsNurMitInhalt: true,
    detailsFremd: (id, heftzwecke, zu) => <VerlaufKarte id={id} heftzwecke={heftzwecke} zu={zu} /> },
  'post.offen': { kartenGesperrt: aufgabeNurAnsehen, mitte: (m) => <AllesOffen {...m} />, menueMitte: () => <OffenSuche />, neuTitel: 'To-do', ohneDrucken: true, detailsOhneWahl: (heftzwecke) => offenGewaehlt() ? <OffenDetails heftzwecke={heftzwecke} /> : undefined,
    detailsHinweis: 'Einen Punkt anklicken – hier steht dann, worum es geht: die Karte der Aufgabe, des Mangels oder Vorgangs; bei Termin und Verzug der Weg zur Terminrüge.' },
  'post.verlauf': { mitte: (m) => <><PostVerlauf {...m} mailZeigen={mailImFenster} /><MailFenster /></>, ohneNeu: true, detailsFremd: (id, heftzwecke, zu) => <VerlaufKarte id={id} heftzwecke={heftzwecke} zu={zu} />,
    detailsHinweis: 'Einen Eintrag anklicken – hier steht dann seine Karte mit den Dateien dazu; ein Doppelklick öffnet ihn groß.' },
  'ava.nachverfolgen': { nur: (w) => !w.ohne_lv,   // LVs ohne Positionen (Auftrag ohne LV, Rechnungen ohne Auftrag) haben hier nichts zu suchen (15.12.2026)
     mitte: (m) => <Nachverfolgen {...m} />, detailsTitel: 'Adresse', details: (_, heftzwecke, standard) => bieterAdresse(heftzwecke) ?? standard(), detailsOhneWahl: bieterAdresse,
    detailsHinweis: 'Eine Bieter:in in der Tabelle anklicken – hier steht dann ihre Adresse mit dem Verlauf.' },
  'ava.kostenkontrolle': { mitte: (m) => <Kostenkontrolle {...m} />, ohneDetails: true },
  'ava.aufmass': { nur: (w) => !w.ohne_lv,   // LVs ohne Positionen (Auftrag ohne LV, Rechnungen ohne Auftrag) haben hier nichts zu suchen (15.12.2026)
     mitte: (m) => <Aufmasspruefung {...m} />, ohneNeu: true,
    detailsHinweis: 'Eine Position anklicken – hier stehen dann ihre Aufmaßzeilen (Datum, Ort, Rechenweg).',
    details: (_, heftzwecke, standard) => { const q = lvZeiger() ? sicht.lv_position?.[lvZeiger()!] : undefined; return q && !q.geloescht && q.werte.art !== 'titel' ? <AufmassKarte position={q} heftzwecke={heftzwecke()} /> : standard(); } },
  // Fensterliste und Türliste (getrennt, Entscheidung 07.12.2026) über denselben Listen: Kopf fürs ganze Projekt, Listen im Menü,
  // Spaltensätze als Reiter über der Tabelle, Gruppen über den Spaltenköpfen, Zeilennummern, Nr./Geschoss/Raum bleiben stehen, Ausstattung als Marken
  'ava.tueren': tuerAnsicht('tuer'),
  'ava.fenster': tuerAnsicht('fenster'),
  'gebaeudemodell.grundriss': { mitte: (m) => <Grundriss {...m} />, ohneNeu: true, oben: OHNE_TEILWAHL.raum.oben, nur: OHNE_TEILWAHL.raum.nur,   // er zeigt ein Geschoss als Ganzes: Ein weggelassener Raum sähe aus, als fehlte er
    detailsHinweis: 'Einen Raum im Grundriss anklicken – hier steht dann seine Karte, direkt änderbar.' },
  'gebaeudemodell.wissen': { mitte: (m) => <GebaeudeAssistent {...m} />, ohneNeu: true, ohneDetails: true },
  // Maßnahmen (Entwurf „Maßnahme und Leistung“, 23.12.2026): rechts die Karte der Maßnahme – oder der angeklickten Leistung, des Bauteils, des Raums
  'gebaeudemodell.massnahmen': { mitte: (m) => <Massnahmen {...m} />, oben: (zus) => <><div class="legendenzeile"><Objektlegende /></div><Teillegende version={zus.version} /></>, ohneDrucken: true, detailsHinweis: 'Eine Maßnahme oder eine Zeile anklicken – hier steht dann die Karte, direkt änderbar.',
    detailsFremd: (id, heftzwecke, zu) => { for (const o of ['leistung', 'bauteil', 'raum']) { const z = sicht[o]?.[id]; if (z && !z.geloescht) return <Detailkarte modell={modell(o)} {...karteVon(o)} zeile={z} heftzwecke={heftzwecke()} onZu={zu} />; } return undefined; } },
  // Vergleich zweier Zustände (Entscheidung zum Entwurf, 23.12.2026): rechts die Karte des Bauteils – oder des Raums, dessen Boden, Wand oder Decke sich ändert
  'gebaeudemodell.vergleich': { mitte: (m) => <Vergleich {...m} />, ohneNeu: true, ohneDrucken: true, detailsHinweis: 'Eine Zeile anklicken – hier steht dann die Karte des Bauteils oder des Raums.',
    detailsFremd: (id, heftzwecke, zu) => { const r = sicht.raum?.[id]; return r && !r.geloescht ? <Detailkarte modell={modell('raum')} {...karteVon('raum')} zeile={r} heftzwecke={heftzwecke()} onZu={zu} /> : undefined; } },
  // Nach Raum (Entwurf „Bad“, 23.12.2026): ein Raum mit allem, was zu ihm gehört; rechts die Karte des Raums – oder des angeklickten Bauteils, der angeklickten Leistung
  'gebaeudemodell.nachraum': { mitte: (m) => <NachRaum {...m} />, oben: (zus) => <><Zustandswahl legende /><Teilwahl version={zus.version} /></>, ohneDrucken: true,
    detailsHinweis: 'Einen Raum oder eine Zeile anklicken – hier steht dann die Karte, direkt änderbar.',
    details: (_z, heftzwecke, standard) => { const id = raumBauteil(), o = id && sicht.leistung?.[id] ? 'leistung' : 'bauteil', b = id ? sicht[o]?.[id] : undefined;
      return b && !b.geloescht ? <Detailkarte modell={modell(o)} {...karteVon(o)} zeile={b} heftzwecke={heftzwecke()} onZu={() => setRaumBauteil(null)} /> : standard(); } },
  'gebaeudemodell.modell3d': { mitte: (m) => <Gebaeude3d {...m} />, detailsHinweis: 'Ein Bauteil in der 3D-Ansicht anklicken – hier steht dann seine Karte, direkt änderbar.' },
};
/** Versand & Rücklauf, Nachverfolgen (12.12.2026): angeklickte Bieter:in → rechts ihre Adresskarte wie bei den Adressen (unten der Verlauf). */
function bieterAdresse(heftzwecke: () => JSX.Element): JSX.Element | undefined {
  const a = vrGewaehlt() ? sicht.angebot?.[vrGewaehlt()!] : undefined, k = a && !a.geloescht ? sicht.kontakt?.[String(a.werte.bieter ?? '')] : undefined;
  return k && !k.geloescht ? <Detailkarte modell={modell('kontakt')} {...karteVon('kontakt')} zeile={k} heftzwecke={heftzwecke()} onZu={() => setVrGewaehlt(null)} /> : undefined;
}
/** Unter der Karte: was das Modul dort ergänzt, und – für alles, was sich drucken lässt – der Weg zum Ausdruck. */
export const kartenZusatz = (objekt: string) => (z: Zeile): JSX.Element => <>
  {ANPASSUNG[objekt]?.kartenZusatz?.(z)}
  <For each={ausdrucke(objekt).filter((a) => !a.verzeichnis && !a.ohneKarte)}>{(a) => <div class="karte-fuss"><button class="knopf" onClick={() => druckOeffnen(a.id, z.id)}>⎙ Drucken / PDF{ausdrucke(objekt).filter((a) => !a.verzeichnis && !a.ohneKarte).length > 1 ? ` – ${a.titel}` : ''}</button></div>}</For>
</>;

/** Alles, was ein Modul der Karte eines Objekts mitgibt – auch für die Karte im eigenen Fenster. */
/** Reiter rechts im LV neben „Details“ (wie bisher): Kataloge (Kopierquelle), Bauteile (aus dem Gebäudemodell) – für das gewählte LV.
 *  „Planung“ gehört nicht hierher (Wunsch 07.12.2026). */
const lvRechtsReiter = (lv: () => Zeile | undefined): KartenReiter[] => (nachrichtenFuer(lv()), [
  // wie bisher: Details · Dokument (nur wenn beim LV eins liegt) · Kataloge · Bauteile
  ...(lv() && lvDokumente(lv()!.id).length ? [{ titel: 'Dokument', inhalt: () => <Show when={lv()}>{(l) => <LvDokument lv={l()} />}</Show> }] : []),
  { titel: 'Kataloge', ohneTitel: true, inhalt: () => <Show when={lv()}>{(l) => <Kopierquelle ziel={l()} />}</Show> },
  { titel: 'Bauteile', inhalt: () => <Show when={lv()}>{(l) => <ModellInsLv lv={l()} />}</Show> },
  // Wunsch 11.12.2026: was zum LV online eingegangen ist – rot bei Ungesehenem, blinkt bei frisch Eingegangenem
  { titel: 'Nachrichten', titelText: nachrichtenTitel, marke: nachrichtenMarke, inhalt: () => <Show when={lv()}>{(l) => <LvNachrichten lv={l()} />}</Show> }]);
/** Felder der Details rechts im LV (wie bisher) */
const LV_DETAILS_FELDER = ['kurztext', 'menge', 'einheit', 'ep', 'art', 'kostengruppe', 'langtext'];
/** Was ein neuer Eintrag ab Werk mitbekommt (Stellschraube `neuVorgabe`), auch wenn er nicht aus seiner Ansicht heraus entsteht (KI-Gespräch). */
export const vorgabeFuer = (objekt: string, vorhandene: Zeile[], schon: Werte): Werte => {
  const wo = zustand()!.module.flatMap((m) => m.ansichten.filter((a) => a.objekt === objekt).map((a) => `${m.id}.${a.id}`)).find((k) => ANSICHT_ANPASSUNG[k]?.neuVorgabe);
  return (wo ? ANSICHT_ANPASSUNG[wo] : ANPASSUNG[objekt])?.neuVorgabe?.(vorhandene, schon) ?? {};
};
/** Was das Objekt in jeder Karte bringt – als Eigenschaften der Detailkarte. */
export const karteVon: Kartenteile = (objekt) => ({ zusatz: kartenZusatz(objekt), gesperrtWenn: ANPASSUNG[objekt]?.kartenGesperrt, oben: ANPASSUNG[objekt]?.kartenOben, seite: ANPASSUNG[objekt]?.kartenSeite, einschub: ANPASSUNG[objekt]?.kartenEinschub, reiter: ANPASSUNG[objekt]?.kartenReiter, angabenTitel: ANPASSUNG[objekt]?.kartenAngabenTitel, feldKontext: ANPASSUNG[objekt]?.kartenFeldKontext });

export function sichtbar(a: Ansicht): boolean {
  if (a.bereich && !darfBereich(a.bereich)) return false;
  return a.objekt ? darf(a.objekt, 'lesen') : true;
}

// Ansicht, die zum oben gewählten Projekt gehört – bei Modulen mit Versionen zusätzlich zur gewählten Version.
/** Links oben über den Ansichten einer App, in allen ihren Ansichten gleich (Ausschreibung: die Suche wie bisher). */
const LINKS_OBEN: Record<string, () => JSX.Element> = { ava: AvaSuche };
/** Gebäudemodell (Wunsch 21.12.2026): „Plan einlesen“ auch links unter der Version und in der Gebäudekarte, nicht nur in der Menüleiste. */
function ModellWege(p: { projekt: string; version: string; klein?: boolean }): JSX.Element {
  return <Show when={darf('bauteil', 'schreiben')}><div class="reihe modell-wege">
    <button type="button" class="knopf" classList={{ klein: p.klein }} onClick={() => ifcEinlesen(p.projekt, p.version)}>Plan einlesen (IFC) …</button>
  </div></Show>;
}
/** Leere Seite einer App mit Versionen: ein zweiter Knopf neben „… anlegen“ (25.12.2026: der Terminplan aus dem Gebäudemodell). */
const LEER_DAZU: Record<string, (projekt: string, ersteVersion: boolean, gewaehlt: (version: string) => void) => JSX.Element> = { bauzeitenplan: (projekt, ersteVersion, gewaehlt) => <PlanAusModellAnlegen projekt={projekt} ersteVersion={ersteVersion} gewaehlt={gewaehlt} /> };
const UNTER_VERSION: Record<string, (projekt: string, version: string) => JSX.Element> = { gebaeudemodell: (projekt, version) => <><ModellWege klein projekt={projekt} version={version} /><Show when={darf('bauteil', 'schreiben')}><BelegVorgabe projekt={projekt} /><WerteVonFrueher projekt={projekt} /></Show></> };

function ProjektAnsicht(p: { modul: Beipackzettel; ansicht: Ansicht }) {
  const m = modell(p.ansicht.objekt!);
  const schluessel = `${p.modul.id}.${p.ansicht.id}`;
  const bereich = zustand()!.module.flatMap((x) => x.versionen ?? []).find((v) => v.bereich === m.versionsBereich);
  const projekt = gewaehltesProjekt;
  const versionen = createMemo(() => (!bereich || !projekt() ? [] : lebende('version').filter((v) => v.werte.projekt === projekt()!.id && v.werte.bereich === bereich.bereich)
    .sort((x, y) => String(x.werte.name).localeCompare(String(y.werte.name), 'de', { numeric: true }))));
  const aktiv = createMemo(() => { const g = projekt() && bereich ? gewaehlteVersion(projekt()!.id, bereich.bereich) : undefined; return versionen().find((v) => v.id === g) ?? versionen().find((v) => v.werte.gueltig) ?? versionen()[0]; });
  const vorlagen = () => (!bereich ? [] : lebende('version').filter((v) => v.werte.bereich === bereich.bereich && v.werte.projekt !== projekt()?.id)
    .map((v) => ({ wert: v.id, titel: `${sicht.projekt?.[String(v.werte.projekt)]?.werte.name ?? 'Projekt'} – ${v.werte.name}` })).sort((x, y) => x.titel.localeCompare(y.titel, 'de')));
  const neu = async (weg: Versionsweg, name: string, vorlage?: string) => {
    const pr = projekt()!.id, id = neueKennung();
    if (weg === 'leer') ausfuehren({ objekt: 'version', art: 'anlegen', objektId: id, werte: { projekt: pr, bereich: bereich!.bereich, name, gueltig: !versionen().some((v) => v.werte.gueltig), notiz: '' } }, `Version „${name}“ anlegen`);
    else {
      // Kopieren macht der Server in einem Stück (alle Einträge oder keiner) – das geht nur mit Verbindung.
      try { await ruf('/api/version/kopieren', { vorgang: neueKennung(), quelle: weg === 'kopie' ? aktiv()!.id : vorlage, projekt: pr, name, versionId: id }); }
      catch (e) { hinweis(`Version nicht angelegt: ${(e as Error).message}`, { art: 'fehler' }); return; }
    }
    waehleVersion(pr, bereich!.bereich, id);
  };
  // Versionen links oben in der Gliederung (wie im bisherigen Bauportal); die Dialoge hängen einmal an der Seite
  const appOben = LINKS_OBEN[p.modul.id];
  const linksOben = () => <>{appOben?.()}{versionen_?.Wahl()}{aktiv() && UNTER_VERSION[p.modul.id] && <div class="unter-version">{UNTER_VERSION[p.modul.id]!(projekt()!.id, aktiv()!.id)}</div>}</>;
  const versionen_ = bereich ? versionenBauen({
    get titel() { return bereich!.titel; }, kennung: p.modul.id, get versionen() { return versionen(); }, get aktiv() { return aktiv()?.id ?? null; },
    wege: bereich.wege, get darfAendern() { return darf('version', 'schreiben'); }, vorlagen,
    onWahl: (id) => waehleVersion(projekt()!.id, bereich!.bereich, id), onNeu: neu,
    // die bisherige und die neue in einem Vorgang – so nimmt Rückgängig beides zurück
    onGueltig: (id) => ausfuehrenMehrere(einVorgang([...versionen().filter((v) => v.werte.gueltig && v.id !== id).map((v) => ({ id: v.id, gueltig: false })), { id, gueltig: true }]
      .map((v) => ({ objekt: 'version', art: 'aendern' as const, objektId: v.id, werte: { gueltig: v.gueltig } })), neueKennung), 'Version gültig machen'),
    onUmbenennen: (id, name) => ausfuehren({ objekt: 'version', art: 'aendern', objektId: id, werte: { name } }, 'Version umbenennen'),
    verlauf: zustand()!.module.flatMap((z) => z.objekte).filter((o) => o.versionsBereich === bereich.bereich).map((o) => ({ objekt: o.name, feld: 'version' })),
    // mit der Version gehen ihre Einträge (Leistungen, Bauteile …) – sonst blieben sie verwaist liegen
    onLoeschen: (id) => ausfuehrenMehrere(einVorgang([
      ...zustand()!.module.flatMap((z) => z.objekte).filter((o) => o.versionsBereich === bereich!.bereich)
        .flatMap((o) => lebende(o.name).filter((x) => x.werte.version === id).map((x) => ({ objekt: o.name, art: 'loeschen' as const, objektId: x.id }))),
      { objekt: 'version', art: 'loeschen', objektId: id },
    ], neueKennung), 'Version löschen'),
  }) : null;
  // Leere Seite wie im bisherigen Bauportal: großer Titel, ein Satz, ein Knopf
  const leerAnlegen = () => (
    <LeereSeite mitte titel={<>„{bereich!.titel}“ gibt es für {String(projekt()?.werte.name ?? 'dieses Projekt')} noch nicht</>}>
      <p class="still-text">{nurAnsehen() ? 'Am Handy nur zum Ansehen – angelegt wird am Rechner.' : 'Neu anlegen – leer, aus einer vorhandenen Version oder aus einem anderen Projekt.'}</p>
      <Show when={darf('version', 'schreiben')}><div class="reihe"><button class="knopf haupt" onClick={() => versionen_?.oeffneNeu()}>{bereich!.titel} anlegen …</button>{!nurAnsehen() && LEER_DAZU[p.modul.id]?.(projekt()!.id, !versionen().some((v) => v.werte.gueltig), (id) => waehleVersion(projekt()!.id, bereich!.bereich, id))}</div></Show>
    </LeereSeite>
  );
  // Listen ohne Versionen und ohne eigene Seite: auch über alle Projekte (Schalter über der Liste, gemerkt je Ansicht)
  const umfangMoeglich = !bereich && !anpassung(m.name, schluessel).mitte && !anpassung(m.name, schluessel).fest;   // mit festem Zusammenhang (z. B. eine Türliste) nur im Projekt
  const [alle, setAlle] = createSignal(umfangMoeglich && holenText(`bp.umfang.${schluessel}`) === 'alle');
  const umfang = (a: boolean) => { setAlle(a); merkenText(`bp.umfang.${schluessel}`, a ? 'alle' : 'projekt'); };
  // neben dem Suchfeld (Wunsch 18.12.2026: oben in der Gliederung schob es den Baum hinunter, sobald man die Ansicht wechselte); ohne Projekt oben links
  const umfangLeiste = () => (
    <div class="umfang-leiste">
      <div class="auswahl klein" role="radiogroup" aria-label="Umfang" title={alle() ? 'Gegliedert nach Projekt – du siehst die Projekte, in denen du mitarbeitest.' : undefined}>
        <button type="button" role="radio" aria-checked={!alle()} classList={{ aktiv: !alle() }} disabled={!projekt()} onClick={() => umfang(false)}>Dieses Projekt</button>
        <button type="button" role="radio" aria-checked={alle()} classList={{ aktiv: alle() }} onClick={() => umfang(true)}>Alle Projekte</button>
      </div>
    </div>
  );
  return (
    <Show when={!alle()} fallback={
      <ObjektAnsicht schluessel={`${schluessel}.alle`} modell={m} baum={[m.projektFeld!, ...(p.ansicht.baum ?? [])]} anpassung={anpassung(m.name, schluessel)} nebenSuche={umfangLeiste}
        fest={() => ({ ...p.ansicht.filter })} />}>
    <Show when={projekt()} fallback={<Rahmen schluessel={schluessel} linksOben={umfangMoeglich ? umfangLeiste : undefined} inhalt={<ProjektFehlt />} />}>
      <Show when={!bereich || aktiv()} fallback={<Rahmen schluessel={schluessel} unterMenue={versionen_!.Dialoge()} linksOben={linksOben}
        inhalt={leerAnlegen()} />}>
        <ObjektAnsicht schluessel={schluessel} modell={m} baum={p.ansicht.baum} baumZiehen={p.ansicht.baumZiehen} linksFilter={p.ansicht.linksFilter} suchArten={p.ansicht.suchArten} anpassung={anpassung(m.name, schluessel)} unterMenue={bereich ? versionen_!.Dialoge() : undefined} linksOben={appOben || versionen_ ? linksOben : undefined} nebenSuche={umfangMoeglich ? umfangLeiste : undefined}
          fest={() => ({ [m.projektFeld!]: projekt()!.id, ...(bereich ? { version: aktiv()!.id } : {}), ...p.ansicht.filter })} />
      </Show>
    </Show>
    </Show>
  );
}

export function AnsichtZeigen(p: { modul: Beipackzettel; ansicht: Ansicht }) {
  const eigene = EIGENE[`${p.modul.id}.${p.ansicht.id}`];
  if (eigene) return eigene();
  // Einstellungen einer App (ein einzelner Eintrag fürs Büro): immer dieselbe Seite
  if (p.ansicht.einstellungen && modell(p.ansicht.einstellungen).einzeln) {
    const k = `${p.modul.id}.${p.ansicht.id}`;
    return <Einstellungsseite objekt={p.ansicht.einstellungen} schluessel={k} gruppen={p.ansicht.gruppen} dazu={p.ansicht.dazu} zusatz={EINSTELLUNG_ZUSATZ[k]} />;
  }
  if (p.ansicht.brauchtProjekt) return <ProjektAnsicht modul={p.modul} ansicht={p.ansicht} />;
  if (p.ansicht.nachschlag) {
    // Positionen der Kataloge lassen sich im Korb sammeln (wie bisher): Knopf an der Karte, rechte Maustaste, Reiter „Korb“ rechts
    const nn = p.ansicht.nachschlag, zusatz = kartenZusatz(nn), mitKorb = (KORB_QUELLEN as readonly string[]).includes(nn);
    // alle Kataloge in einer Liste (wie bisher die Kataloge): links „Kataloge“, Filter wie in jeder Liste, oben ＋ Eigene Position und Korb
    const verbund = !!p.modul.nachschlagen!.find((n) => n.name === nn)?.verbund;
    return <Nachschlagen schluessel={`${p.modul.id}.${p.ansicht.id}`} nachschlag={p.modul.nachschlagen!.find((n) => n.name === nn)!}
      knoepfe={[...(verbund ? baudatenKnoepfe(nn) : []), ...(ANSICHT_ANPASSUNG[`${p.modul.id}.${p.ansicht.id}`]?.knoepfe?.({}) ?? [])]}
      {...(verbund ? { filtern: true, baumTitel: 'Kataloge', alleTitel: 'Alle Kataloge', linksUnten: <PreiseLinks />, linksZuerst: true,
        suchHinweis: 'Positionen durchsuchen und filtern – z. B. „Kalksand 17,5“ oder Code',
        // die Karte wie bisher (Kacheln tief · mittel · hoch, Langtext, Knöpfe, Kalkulation), darunter die eigenen Preise
        karte: (z: Zeile, fav: { an: boolean; umschalten?: () => void }) => <PositionKarte zeile={z} quelle={nn} favorit={fav} />,
        // Preise wie bisher: tief · mittel · hoch, jeweils der Preis heute (Baupreisindex und Regionalfaktor)
        zelle: (f: Feld, z: Zeile) => (f.name === 'ep_von' || f.name === 'ep_mittel' || f.name === 'ep_bis' ? <span class="zahl">{preisHeute(z.werte, f.name)}</span> : undefined) } : {})}
      zusatz={verbund ? (z) => <EigenePreise zeile={z} katalog={!String(z.id).startsWith('eigene_position:')} ohneHeute /> : mitKorb ? (z) => <><KorbKnopf quelle={nn} zeile={z} />{zusatz?.(z)}</> : zusatz} {...(mitKorb ? korbStellschrauben(nn) : {})} />;
  }
  // die Suche der App links oben (z. B. Ausschreibung) auch in Ansichten ohne Projekt – sonst sprang die Liste links (Fehler 10.12.2026, Nachverfolgen)
  return <ObjektAnsicht linksOben={LINKS_OBEN[p.modul.id]} schluessel={`${p.modul.id}.${p.ansicht.id}`} modell={modell(p.ansicht.objekt!)} baum={p.ansicht.baum} baumZiehen={p.ansicht.baumZiehen} linksFilter={p.ansicht.linksFilter} suchArten={p.ansicht.suchArten} anpassung={anpassung(p.ansicht.objekt!, `${p.modul.id}.${p.ansicht.id}`)} fest={p.ansicht.filter ? () => p.ansicht.filter! : undefined} />;
}

/** Ansichten mit „fenster“ (Beipackzettel): sie öffnen ein Fenster über der gerade gezeigten Ansicht – wie bisher. */
export const FENSTER: Record<string, (zu: () => void, oeffne: (id: string) => void) => JSX.Element> = {
  'bauzeitenplan.frei': (zu) => <ArbeitszeitFenster onZu={zu} />,
  'bauzeitenplan.projektinfo': (zu, oeffne) => <ProjektinfoFenster onZu={zu} onArbeitszeit={() => oeffne('bauzeitenplan.frei')} />,
};

/** Apps mit eigener Handyansicht (Beipackzettel handy: 'eigen'): am Handy steht sie statt der Ansichten. Schlüssel „app.ansicht“:
 *  nur für diese eine Ansicht – die anderen der App bleiben am Handy wie sie sind (Honorar: Aufträge eigen, Überschlag und Nebenkosten nicht). */
/** Die eigene Handyansicht für diese App und Ansicht – erst die der Ansicht, sonst die der ganzen App. */
export const handyAppVon = (app: string, ansicht: string | undefined) => HANDY_APPS[`${app}.${ansicht ?? ''}`] ?? HANDY_APPS[app];
export const HANDY_APPS: Record<string, () => JSX.Element> = { 'honorar.auftraege': () => <HonorarHandy />, ava: () => <AvaHandy />, bauzeitenplan: () => <BauzeitenplanHandy />, baukosten: () => <BaukostenHandy />, zeiten: () => <ZeitenHandy /> };

/** Links unter den Katalogen (wie bisher „Preise“): womit die Katalogpreise auf heute und die Region umgerechnet werden. */
function PreiseLinks(): JSX.Element {
  const h = () => indexHeute(lebende('baupreisindex').map((x) => ({ jahr: Number(x.werte.jahr), quartal: String(x.werte.quartal ?? ''), wohn: Number(x.werte.wohn), buero: Number(x.werte.buero), gewerbe: Number(x.werte.gewerbe) })));
  const b = () => sicht.buero?.[BUERO_ID]?.werte;
  return <div class="preise-links">
    <h3>Preise</h3>
    <p class="still-text klein-text">netto, umgerechnet auf heute<br />
      {h() ? `Baupreisindex ${h()!.wohn.toLocaleString('de-DE', { maximumFractionDigits: 1 })} (${h()!.jahr} ${h()!.quartal}, 2021 = 100)` : 'noch kein Baupreisindex'}<br />
      {`${String(b()?.regionalfaktor_name || 'Bundesdurchschnitt')} × ${(Number(b()?.regionalfaktor) || 1).toLocaleString('de-DE', { maximumFractionDigits: 3 })}`}<br />
      {Object.keys(loehne()).length ? `eigene Verrechnungslöhne für ${Object.keys(loehne()).length} ${Object.keys(loehne()).length === 1 ? 'Gewerk' : 'Gewerke'}` : 'Verrechnungslöhne des Katalogs'}</p>
    <VerrechnungsloehneKnopf />
  </div>;
}
