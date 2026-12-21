// Alle Druckquellen der Module (berechnete Tabellen im Ausdruck) – Browser und Server lesen dieselbe Liste.
import type { Anlagequelle, Druckquelle } from '../kern/druck';
import { ANLAGEN as avaAnlagen } from './ava/belegpruefung';
import { ANLAGEN as postAnlagen } from './post/ruegesuche';
import { DRUCKQUELLEN as ava } from './ava/freigabe';
import { DRUCKQUELLEN as tueren } from './ava/tueranlage';
import { DRUCKQUELLEN as lvdruck } from './ava/lvdruck';
import { DRUCKQUELLEN as abnahme } from './post/abnahme';
import { DRUCKQUELLEN as bauantrag } from './bauantrag/anschreiben';
import { DRUCKQUELLEN as berechnungen } from './bauantrag/berechnungen';
import { DRUCKQUELLEN as baukosten } from './baukosten/druck';
import { DRUCKQUELLEN as waermeschutz } from './waermeschutz/nachweis';
import { DRUCKQUELLEN as honorar } from './honorar/druck';
import { DRUCKQUELLEN as avaZahlen } from './ava/zahlen';
import { DRUCKQUELLEN as zeiten } from './zeiten/nachweisdruck';

export const DRUCKQUELLEN: Record<string, Druckquelle> = { ...ava, ...tueren, ...lvdruck, ...abnahme, ...bauantrag, ...berechnungen, ...baukosten, ...waermeschutz, ...honorar, ...avaZahlen, ...zeiten };

/** Anlagen (Dokumente mit Anmerkungen, hinten im PDF) – z. B. die Rechnung der Firma mit den Korrekturen. */
export const ANLAGEN: Record<string, Anlagequelle> = { ...avaAnlagen, ...postAnlagen };
