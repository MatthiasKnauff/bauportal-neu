// Bieter:innen aus dem Netz: Gewerk → Berufe in OpenStreetMap, die Abfrage an Overpass und das Lesen der Treffer (Meldung 18.12.2026:
// die Freitextsuche fand nie etwas).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firmenAusOsm, osmBerufe, overpassAbfrage } from '../src/kern/osmberufe';

test('Gewerk → Berufe in OSM', () => {
  assert.deepEqual(osmBerufe('Dachdeckungsarbeiten'), ['roofer']);
  assert.deepEqual(osmBerufe('Maler- und Lackierarbeiten'), ['painter']);
  assert.deepEqual(osmBerufe('Heizungs-, Sanitärarbeiten'), ['plumber', 'hvac', 'heating_engineer']);
  assert.deepEqual(osmBerufe('Fliesen- und Plattenarbeiten'), ['tiler']);
  assert.deepEqual(osmBerufe('Rohbau'), ['builder', 'bricklayer']);
  assert.deepEqual(osmBerufe('Elektro'), ['electrician']);
  assert.deepEqual(osmBerufe('Vermessung'), []);
});

test('Abfrage: Berufe mit Namen im Umkreis', () => {
  const q = overpassAbfrage(['roofer', 'plumber'], 51.45, 7.01);
  assert.match(q, /nwr\["craft"~"\^\(roofer\|plumber\)\$"\]\["name"\]\(around:25000,51\.45,7\.01\)/);
  assert.match(q, /out tags center/);
});

test('Treffer → Firmen: die nächsten zuerst, ohne doppelte, ohne Namenlose', () => {
  const f = firmenAusOsm([
    { lat: 51.6, lon: 7.0, tags: { name: 'Weit weg GmbH', 'addr:city': 'Gladbeck' } },
    { center: { lat: 51.451, lon: 7.011 }, tags: { name: 'Dach Nah', 'addr:street': 'Hauptstr.', 'addr:housenumber': '3', 'addr:postcode': '45127', 'addr:city': 'Essen', phone: '0201 1', 'contact:email': 'a@b.example', website: 'https://nah.example' } },
    { lat: 51.452, lon: 7.012, tags: { name: 'Dach Nah', 'addr:street': 'Hauptstr.', 'addr:housenumber': '3' } },
    { lat: 51.45, lon: 7.01, tags: { craft: 'roofer' } },
  ], 51.45, 7.01);
  assert.deepEqual(f.map((x) => x.name), ['Dach Nah', 'Weit weg GmbH']);
  assert.deepEqual(f[0], { name: 'Dach Nah', strasse: 'Hauptstr. 3', plz: '45127', ort: 'Essen', telefon: '0201 1', email: 'a@b.example', web: 'https://nah.example' });
});
