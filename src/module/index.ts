// Alle Module des Programms. Ein neues Modul wird hier eingetragen – sonst nirgends.
import { Modulregister } from '../kern/modul';
import { adressen } from './adressen/beipackzettel';
import { akquiseModul } from './akquise/beipackzettel';
import { karteModul } from './karte/beipackzettel';
import { ava } from './ava/beipackzettel';
import { bauantragModul } from './bauantrag/beipackzettel';
import { baukosten } from './baukosten/beipackzettel';
import { bautagebuch } from './bautagebuch/beipackzettel';
import { bauzeitenplan } from './bauzeitenplan/beipackzettel';
import { dateien } from './dateien/beipackzettel';
import { gebaeudemodell } from './gebaeudemodell/beipackzettel';
import { honorar } from './honorar/beipackzettel';
import { kataloge } from './kataloge/beipackzettel';
import { personalModul } from './personal/beipackzettel';
import { post } from './post/beipackzettel';
import { projekte } from './projekte/beipackzettel';
import { verwaltung } from './verwaltung/beipackzettel';
import { waermeschutz } from './waermeschutz/beipackzettel';
import { wiki } from './wiki/beipackzettel';
import { zeiten } from './zeiten/beipackzettel';

export const register = new Modulregister([adressen, projekte, gebaeudemodell, dateien, bautagebuch, bauzeitenplan, ava, baukosten, bauantragModul, waermeschutz, zeiten, honorar, akquiseModul, personalModul, karteModul, post, wiki, kataloge, verwaltung]);
