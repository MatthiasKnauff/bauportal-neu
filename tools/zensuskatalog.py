#!/usr/bin/env python3
"""Katalog „Zensus 2022“ für den Katalog-Kanal: aus der Gitter-Tabelle des Statistischen Bundesamts („Beheizte Gebäude mit Wohnraum nach Baujahr,
Gebäudetyp und Energieträger in Gitterzellen“, 1 km, Stichtag 15.05.2022, erschienen 28.10.2025, Datenlizenz Deutschland – Namensnennung 2.0)
je Gitterzelle ein Eintrag. Die Zahlen bleiben, wie sie veröffentlicht sind (auch die wegen der Geheimhaltung leicht veränderten kleinen);
dazu ein Eintrag „DE“ mit den Summen für ganz Deutschland.

    python3 -I tools/zensuskatalog.py <Tabelle.csv> <Zielordner> [Fassung]

Je Eintrag: code (N<km>E<km> der Zelle im Gitter EPSG:3035), n (Gebäude), z (je gezählter Kombination „<Baujahr><Typ><Energie>:<Anzahl>“, durch
Leerzeichen getrennt – die Ziffern sind die Stellen in BAUJAHR, TYP, ENERGIE; dieselben Listen stehen in src/kern/zensus.ts)."""
import csv, collections, hashlib, json, os, sys

BAUJAHR = ['vor 1919', '1919 - 1949', '1950 - 1959', '1960 - 1969', '1970 - 1979', '1980 - 1989', '1990 - 1999', '2000 - 2009', '2010 - 2015', '2016 und später']
TYP = ['Freistehendes Einfamilienhaus', 'Einfamilienhaus: Doppelhaushälfte', 'Einfamilienhaus: Reihenhaus', 'Freistehendes Zweifamilienhaus', 'Zweifamilienhaus: Doppelhaushälfte',
       'Zweifamilienhaus: Reihenhaus', 'Mehrfamilienhaus: 3-6 Wohnungen', 'Mehrfamilienhaus: 7-12 Wohnungen', 'Mehrfamilienhaus: 13 und mehr Wohnungen', 'Anderer Gebäudetyp']
ENERGIE = ['Gas', 'Heizöl', 'Holz, Holzpellets', 'Biomasse (ohne Holz), Biogas', 'Solar-/Geothermie, Wärmepumpen', 'Strom (ohne Wärmepumpen)', 'Kohle', 'Fernwärme (verschiedene Energieträger)']
QUELLE = 'Statistische Ämter des Bundes und der Länder, Zensus 2022: Beheizte Gebäude mit Wohnraum nach Baujahr, Gebäudetyp und Energieträger in Gitterzellen (1 km), Stichtag 15.05.2022, erschienen 28.10.2025 – Datenlizenz Deutschland – Namensnennung – Version 2.0'
GRENZE = 17_000_000   # je Teil; das Bauportal nimmt höchstens 20 MB je Datei

def main(tabelle, ziel, fassung):
    stelle = lambda liste, wort: liste.index(next(x for x in liste if x.lower() == wort.lower()))
    zellen, land = collections.defaultdict(dict), collections.Counter()
    with open(tabelle, encoding='utf-8-sig', newline='') as h:
        r = csv.reader(h, delimiter=';'); kopf = next(r)
        assert kopf == ['GITTER_ID_1km', 'BAUJAHR_10JA', 'GEBTYPGROESSE', 'ENERGIETRAEGER', 'Werterlaeuternde_Zeichen', 'Anzahl_Gebaeude'], kopf
        for g, b, t, e, _, n in r:
            if b == 'Insgesamt': continue
            assert g.startswith('CRS3035RES1000mN') and 'E' in g[16:], g
            nord, ost = g[16:].split('E'); k = f'{stelle(BAUJAHR, b)}{stelle(TYP, t)}{stelle(ENERGIE, e)}'; zahl = int(n.replace('.', ''))
            zellen[f'N{int(nord) // 1000}E{int(ost) // 1000}'][k] = zahl; land[k] += zahl
    text = lambda je: ' '.join(f'{k}:{je[k]}' for k in sorted(je))
    eintraege = [{'schluessel': 'DE', 'werte': {'code': 'DE', 'n': sum(land.values()), 'z': text(land)}}] + [{'schluessel': c, 'werte': {'code': c, 'n': sum(je.values()), 'z': text(je)}} for c, je in sorted(zellen.items())]
    teile, lauf, groesse = [], [], 0
    for e in eintraege:
        s = len(json.dumps(e, ensure_ascii=False, separators=(',', ':')).encode()) + 1
        if lauf and groesse + s > GRENZE: teile.append(lauf); lauf, groesse = [], 0
        lauf.append(e); groesse += s
    teile.append(lauf)
    os.makedirs(os.path.join(ziel, 'zensus'), exist_ok=True); verzeichnis = []
    for i, teil in enumerate(teile, 1):
        name = f'zensus/zensus-{fassung}-{i:02d}.json'
        roh = json.dumps({'id': 'zensus', 'version': fassung, 'stand': '2022-05', 'quelle': QUELLE, 'eintraege': teil}, ensure_ascii=False, separators=(',', ':')).encode()
        with open(os.path.join(ziel, name), 'wb') as h: h.write(roh)
        verzeichnis.append({'datei': name, 'sha256': hashlib.sha256(roh).hexdigest()})
    print(json.dumps({'id': 'zensus', 'titel': 'Zensus 2022 (Gebäude nach Baujahr, Typ und Energieträger)', 'beschreibung': f'{len(zellen)} Gitterzellen von 1 km mit {sum(land.values())} beheizten Gebäuden mit Wohnraum: gezählt nach Baujahr, Gebäudetyp und Energieträger der Heizung. Liegt nur am Server; ein Projekt bekommt den Auszug seiner Zelle.', 'version': fassung, 'stand': '2022-05', 'quelle': QUELLE, 'teile': verzeichnis}, ensure_ascii=False, indent=1))

if __name__ == '__main__': main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
