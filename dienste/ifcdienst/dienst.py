"""IFC-Dienst des Bauportals.

Liest eine IFC-Datei (IFC2x3 oder IFC4) und gibt zurück, was das Gebäudemodell braucht:
Gebäude, Geschosse, Räume und Bauteile – jeweils mit der Kennung aus dem Plan (GlobalId), damit ein neuer
Planstand mit dem vorhandenen Modell verglichen werden kann. Mengen kommen aus den Mengenangaben der Datei;
fehlen sie, werden Wand- und Deckenflächen aus der Geometrie gerechnet.
"""
import os
import re
import tempfile
import time

import ifcopenshell
import ifcopenshell.util.element as el
import numpy as np
import ifcopenshell.util.unit as einheit
from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response

SCHLUESSEL = os.environ.get("DIENST_SCHLUESSEL", "")
app = FastAPI(title="Bauportal IFC-Dienst", docs_url=None, redoc_url=None)

# IFC-Klasse -> Bauteilart des Gebäudemodells (None = hängt von weiteren Angaben ab)
ARTEN = {
    "IfcWall": None, "IfcWallStandardCase": None, "IfcCurtainWall": "aussenwand",
    "IfcSlab": None, "IfcRoof": "dach",
    "IfcWindow": "fenster", "IfcDoor": "tuer",
    "IfcColumn": "stuetze", "IfcBeam": "stuetze", "IfcStair": "treppe", "IfcStairFlight": None,
    "IfcFooting": "fundament",
}
FLAECHE_NETTO = ("NetSideArea", "NetArea", "NetFloorArea")
FLAECHE_BRUTTO = ("GrossSideArea", "GrossArea", "GrossFloorArea")   # hier sind die Öffnungen noch nicht abgezogen
FLAECHE_OFFEN = ("Area", "Fläche", "Flaeche")   # ob mit oder ohne Öffnungen, sagt der Name nicht


def _menge(e, namen) -> float | None:
    for werte in el.get_psets(e, qtos_only=True).values():
        for n in namen:
            w = werte.get(n)
            if isinstance(w, (int, float)) and w > 0:
                return float(w)
    return None


def _aus_psets(e, namen):
    for werte in el.get_psets(e, psets_only=True).values():
        for n in namen:
            if werte.get(n) not in (None, ""):
                return werte[n]
    return None


def _schichten(e, laenge: float) -> list[dict]:
    """Schichten des Bauteils von außen nach innen: Material und Dicke in cm (None, wenn die Datei keine nennt).
    Fehlt der Materialname (Allplan), steht dort das Material oder Gewerk aus den Allplan-Attributen der Schicht."""
    m = el.get_material(e, should_skip_usage=True)
    if m is None:
        return []
    if m.is_a("IfcMaterialLayerSet"):
        angaben = [s.get("properties", {}) for k, s in sorted(el.get_psets(e).get("AllplanAttributes", {}).items()) if k.startswith("Object Layer Attributes") and isinstance(s, dict)]
        aus = []
        for i, s in enumerate(m.MaterialLayers):
            name = ((s.Material.Name if s.Material else None) or getattr(s, "Name", None) or "").strip()
            if not name and i < len(angaben):
                name = str(angaben[i].get("Material") or angaben[i].get("Gewerk") or "").strip()
            dicke = round((s.LayerThickness or 0) * laenge * 100, 1)
            aus.append({"material": name, "dicke": dicke or None})
        return aus
    if m.is_a("IfcMaterialConstituentSet"):
        return [{"material": c.Material.Name.strip(), "dicke": None} for c in (m.MaterialConstituents or []) if c.Material and c.Material.Name.strip()]
    if m.is_a("IfcMaterialList"):
        return [{"material": x.Name.strip(), "dicke": None} for x in m.Materials if x.Name.strip()]
    name = (getattr(m, "Name", "") or "").strip()
    return [{"material": name, "dicke": None}] if name else []


def _dreiecke(k) -> tuple:
    """Flächen und Normalen aller Dreiecke eines schon berechneten Körpers (Weltkoordinaten)."""
    _, _, v, d = k
    a, b, c = v[d[:, 0]], v[d[:, 1]], v[d[:, 2]]
    kreuz = np.cross(b - a, c - a)
    laenge = np.linalg.norm(kreuz, axis=1)
    gut = laenge > 1e-12
    return a[gut], b[gut], c[gut], laenge[gut] / 2, kreuz[gut] / laenge[gut][:, None]


def _netto(e, menge: float | None, art: str, koerper: dict) -> float | None:
    """Fläche abzüglich der Öffnungen im Bauteil (Körper ohne ausgeschnittene Öffnungen): Wand – Breite × Höhe der Öffnung,
    Decke/Bodenplatte – ihre Grundfläche, Dach – ihre Fläche in der Dachneigung."""
    if not menge:
        return menge
    ab = 0.0
    for r in getattr(e, "HasOpenings", None) or []:
        o = r.RelatedOpeningElement
        if o.id() not in koerper:
            continue
        # nur der Teil der Öffnung, der im Bauteil liegt (Öffnungskörper ragen oft über die Wand hinaus)
        lo = np.maximum(koerper[o.id()][0], koerper[e.id()][0])
        hi = np.minimum(koerper[o.id()][1], koerper[e.id()][1])
        d = np.clip(hi - lo, 0, None)
        if art in ("aussenwand", "innenwand"):
            ab += float(max(d[0], d[1]) * d[2])
        else:   # Decke/Dach: die Grundfläche der Öffnung selbst (Treppenlöcher sind oft nicht rechteckig), höchstens ihr Rechteck im Bauteil
            flaechen, n = _dreiecke(koerper[o.id()])[3:]
            ab += min(float(flaechen[n[:, 2] > 0.5].sum()), float(d[0] * d[1]))
    if ab and art == "dach":   # von der Grundfläche auf die geneigte Fläche
        ab *= menge / (_flaeche_aus_koerper(e, "decke", koerper) or menge)
    return round(max(0.0, menge - ab), 2) or None


def _volumen_aus_koerper(k) -> float | None:
    a, b, c, _, _ = _dreiecke(k)
    if not len(a):
        return None
    v = abs(float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum()) / 6)
    return round(v, 2) if v > 0 else None


def _ohne_ausschnitt():
    import ifcopenshell.geom
    e = ifcopenshell.geom.settings()
    e.set("disable-opening-subtractions", True)   # Öffnungen zieht _netto ab – das Ausschneiden kostete ¾ der Zeit
    return e


_OHNE_AUSSCHNITT = _ohne_ausschnitt()


def _flaeche_aus_geometrie(e, art: str) -> float | None:
    """Fläche aus der Geometrie, wenn die Datei keine Mengen mitbringt. Wand: größte Seitenfläche, Decke: Grundfläche. Dach: nichts –
    seine Neigung steckt oft erst in der Lage des Bauteils, und die kennt nur der Körper in Weltkoordinaten."""
    if art == "dach":
        return None
    try:
        import ifcopenshell.geom
        import ifcopenshell.util.shape as form
        g = ifcopenshell.geom.create_shape(_OHNE_AUSSCHNITT, e).geometry
        f = form.get_side_area(g) if art in ("aussenwand", "innenwand") else form.get_footprint_area(g)
        return round(float(f), 2) if f and f > 0 else None
    except Exception:  # noqa: BLE001 – ohne brauchbare Geometrie bleibt die Menge leer
        return None


def _normalen_aller(k):
    """Normalen aller Dreiecke eines Körpers (auch entarteter: dort Null) – in derselben Reihenfolge wie die Dreiecke."""
    _, _, v, d = k
    kreuz = np.cross(v[d[:, 1]] - v[d[:, 0]], v[d[:, 2]] - v[d[:, 0]])
    laenge = np.linalg.norm(kreuz, axis=1)
    return np.divide(kreuz, laenge[:, None], out=np.zeros_like(kreuz), where=laenge[:, None] > 1e-12)


def _von_oben(v, dreiecke):
    """Umriss der Dreiecke von oben gesehen – was übereinanderliegt, zählt einmal."""
    import shapely
    import shapely.ops
    return shapely.ops.unary_union([shapely.Polygon(v[t][:, :2]) for t in dreiecke])


def _hausumriss(waende: list, koerper: dict):
    """Das Haus von oben: die Umrisse seiner Außenwände, das Innere ausgefüllt – kleine Fugen an den Ecken geschlossen. None ohne geschlossenen Umriss."""
    import shapely
    import shapely.ops
    teile = [_von_oben(koerper[w][2], koerper[w][3]) for w in waende if w in koerper]
    if not teile:
        return None
    g = shapely.ops.unary_union(teile).buffer(0.1, join_style="mitre")
    ringe = [p for p in (g.geoms if hasattr(g, "geoms") else [g]) if p.interiors]   # nur, wo die Wände einen Raum umschließen
    return shapely.ops.unary_union([shapely.Polygon(p.exterior) for p in ringe]).buffer(-0.1, join_style="mitre") if ringe else None


def _dachflaeche(k, haus=None) -> float:
    """Fläche der Oberseite in der Dachneigung: je Dachrichtung der Umriss von oben, geteilt durch den Kosinus ihrer Neigung. Die größte
    Richtung zuerst; was unter ihr liegt (eine zweite Lage, die Stirnseite am First), zählt nicht noch einmal. `haus`: nur, was über dem
    Umriss des Hauses liegt – ohne Dachüberstand."""
    _, _, v, d = k
    je: dict = {}
    for t, n in zip(d, _normalen_aller(k)):
        if n[2] > 0.01:
            je.setdefault(tuple(np.round(n, 2)), []).append((t, n[2]))
    richtungen = sorted(((_von_oben(v, [t for t, _ in teile]), teile[0][1]) for teile in je.values()), key=lambda x: -x[0].area)
    summe, gedeckt = 0.0, None
    for umriss, kosinus in richtungen:
        frei = umriss if gedeckt is None else umriss.difference(gedeckt)
        if haus is not None:
            frei = frei.intersection(haus)
        summe += frei.area / kosinus
        gedeckt = umriss if gedeckt is None else gedeckt.union(umriss)
    return float(summe)


def _dachrichtung(k) -> tuple[float, float | None]:
    """Neigung einer Dachfläche in Grad und wohin sie fällt (Grad, gegen den Uhrzeigersinn ab der x-Achse; None, wenn sie flach ist) – nach ihrer größten Seite."""
    _, _, v, d = k
    je: dict = {}
    for t, n in zip(d, _normalen_aller(k)):
        if n[2] > 0.01:
            je.setdefault(tuple(np.round(n, 2)), []).append((t, n))
    if not je:
        return 0.0, None
    n = max(je.values(), key=lambda teile: _von_oben(v, [t for t, _ in teile]).area)[0][1]
    neigung = float(np.degrees(np.arccos(min(1.0, n[2]))))
    return round(neigung, 1), round(float(np.degrees(np.arctan2(n[1], n[0]))) % 360, 1) if neigung > 5 else None


def _flaeche_aus_koerper(e, art: str, koerper: dict) -> float | None:
    """Wie _flaeche_aus_geometrie, aber aus dem schon berechneten Körper (Weltkoordinaten) – ohne die Geometrie ein zweites Mal
    zu rechnen (das kostete bei Plänen ohne Mengenangaben fast so viel wie das ganze Einlesen). Wand: Seitenfläche in Richtung
    ihrer eigenen Y-Achse (eine Seite), Dach: die Oberseite in ihrer Neigung, sonst die Grundfläche von oben gesehen."""
    k = koerper.get(e.id())
    if k is None:
        return _flaeche_aus_geometrie(e, art)
    _, _, _, flaechen, normalen = _dreiecke(k)
    if not len(flaechen):
        return None
    if art in ("aussenwand", "innenwand"):
        import ifcopenshell.util.placement as lage
        y = np.array(lage.get_local_placement(e.ObjectPlacement))[:3, 1] if e.ObjectPlacement else np.array([0.0, 1.0, 0.0])
        y = y / (np.linalg.norm(y) or 1)
        f = float(flaechen[normalen @ y > 0.01].sum())   # wie get_side_area: sichtbar aus Y (Winkel unter 90°)
    elif art == "dach":
        f = _dachflaeche(k)
    else:
        oben = k[3][[i for i, n in enumerate(_normalen_aller(k)) if n[2] > 0.01]]
        f = float(_von_oben(k[2], oben).area) if len(oben) else 0.0   # wie get_footprint_area
    return round(f, 2) if f > 0 else None


def _volumen_aus_geometrie(e) -> float | None:
    try:
        import ifcopenshell.geom
        import ifcopenshell.util.shape as form
        v = form.get_volume(ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), e).geometry)
        return round(float(v), 2) if v and v > 0 else None
    except Exception:  # noqa: BLE001 – ohne brauchbare Geometrie bleibt die Menge leer
        return None


def _koerper(f, nur: list | None = None) -> dict:
    """Alle Bauteile (oder nur die genannten) einmal als Körper in Weltkoordinaten: id -> (kleinste Ecke, größte Ecke, Punkte, Dreiecke)."""
    import multiprocessing

    import ifcopenshell.geom
    einst = ifcopenshell.geom.settings()
    einst.set("use-world-coords", True)
    # Öffnungen nicht ausschneiden: das Ausschneiden (Boolesche Geometrie) kostete bei echten Plänen ¾ der Zeit.
    # Die Flächen der Öffnungen zieht _netto ab; für die Grundrisse (Außenwände) sind ungeteilte Wände sogar besser.
    einst.set("disable-opening-subtractions", True)
    aus = {}
    teile = nur if nur is not None else f.by_type("IfcElement") + f.by_type("IfcSpace")
    if not teile:
        return {}
    lauf = ifcopenshell.geom.iterator(einst, f, max(1, min(4, multiprocessing.cpu_count())), include=teile)
    if lauf.initialize():
        while True:
            k = lauf.get()
            v = np.array(k.geometry.verts).reshape(-1, 3)
            if len(v):
                aus[k.id] = (v.min(0), v.max(0), v, np.array(k.geometry.faces).reshape(-1, 3))
            if not lauf.next():
                break
    return aus


def _raster(teile: list, koerper: dict, zelle: float):
    """Bauteile von oben auf ein Raster gelegt: (Gitter mit 0 = frei, sonst Nummer des Bauteils + 1; Ecke unten links; Zelle) – None,
    wenn nichts da ist. Zelle wächst bei großen Grundrissen (höchstens 4 Mio. Zellen)."""
    da = [w for w in teile if w.id() in koerper]
    if not da:
        return None
    lo = np.min([koerper[w.id()][0][:2] for w in da], axis=0) - 1.0
    hi = np.max([koerper[w.id()][1][:2] for w in da], axis=0) + 1.0
    zelle = max(zelle, float(np.sqrt(np.prod(hi - lo) / 4_000_000)))
    nx, ny = (np.ceil((hi - lo) / zelle).astype(int) + 1).tolist()
    gitter = np.zeros((nx, ny), dtype=np.int32)
    for nr, w in enumerate(da):
        _, _, v, dreiecke = koerper[w.id()]
        p = (v[:, :2] - lo) / zelle
        for a, b, c in p[dreiecke]:
            x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
            x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
            if x1 - x0 > 4000 or y1 - y0 > 4000:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5, indexing="ij")
            d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-9:
                continue   # Dreieck steht senkrecht: im Grundriss nur eine Linie
            l1 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / d
            l2 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / d
            drin = (l1 >= -0.02) & (l2 >= -0.02) & (l1 + l2 <= 1.02)
            teil = gitter[x0:x1 + 1, y0:y1 + 1]
            teil[drin[: teil.shape[0], : teil.shape[1]] & (teil == 0)] = nr + 1
    return gitter, lo, zelle, da


def _wachsen(m, n: int):
    """Maske um n Zellen wachsen lassen (4er-Nachbarschaft)."""
    for _ in range(n):
        w = m.copy()
        w[1:, :] |= m[:-1, :]; w[:-1, :] |= m[1:, :]; w[:, 1:] |= m[:, :-1]; w[:, :-1] |= m[:, 1:]
        m = w
    return m


def _aussenwaende(waende: list, koerper: dict, zelle: float = 0.1) -> set:
    """Welche Wände eines Geschosses liegen außen? Die Wände werden als Grundriss auf ein Raster gelegt;
    von außen wird „geflutet“ – eine Wand, an die das Wasser kommt, ist eine Außenwand."""
    r = _raster(waende, koerper, zelle)
    if r is None:
        return set()
    wand, _, _, da = r
    from scipy import ndimage
    dicht = _wachsen(wand > 0, 2)   # kleine Fugen zwischen Wänden schließen, dann fluten
    # Fluten in einem Zug: zusammenhängende freie Flächen bestimmen; außen ist, was den Rand berührt.
    teile, _ = ndimage.label(~dicht)
    rand = np.unique(np.concatenate([teile[0, :], teile[-1, :], teile[:, 0], teile[:, -1]]))
    nah = _wachsen(np.isin(teile, rand[rand > 0]), 4)   # die geschlossenen Fugen wieder überbrücken
    return {da[nr - 1].id() for nr in np.unique(wand[nah & (wand > 0)])}


HINDERNIS = ("IfcWall", "IfcCurtainWall", "IfcColumn", "IfcDoor", "IfcWindow")   # trennen Räume (Körper ohne Öffnungen – der Sturz schließt die Tür)


def _raummasse(k) -> tuple[float | None, float | None]:
    """Umfang und lichte Höhe eines Raumkörpers in m. Die Höhe nur, wenn Grundfläche × Höhe sein Volumen ergibt – sonst ist er nicht überall gleich hoch."""
    g = _grundflaeche(k)
    if g is None or not g.area > 0:
        return None, None
    hoehe, volumen = float(k[2][:, 2].max() - k[2][:, 2].min()), _volumen_aus_koerper(k) or 0.0
    return float(g.buffer(-0.001).length), hoehe if hoehe > 0 and abs(g.area * hoehe - volumen) <= 0.02 * volumen else None


def _grundflaeche(k):
    """Grundfläche eines Körpers (Raum): die nach unten zeigenden Dreiecke ganz unten, vereinigt – None ohne Körper."""
    if k is None:
        return None
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    a, b, c, flaeche, normale = _dreiecke(k)
    z0 = k[0][2]
    unten = (normale[:, 2] < -0.9) & (np.minimum(np.minimum(a[:, 2], b[:, 2]), c[:, 2]) < z0 + 0.05)
    g = unary_union([Polygon([p[:2], q[:2], r[:2]]).buffer(0.001) for p, q, r in zip(a[unten], b[unten], c[unten])])
    return None if g.is_empty else g


def _raum_an(k, flaechen: list) -> str | None:
    """Der Raum vor bzw. hinter einem Fenster oder einer Tür: je eine Probe 40 cm vor und hinter dem Körper, quer zu seiner längsten Seite."""
    from shapely.geometry import MultiPoint, Point
    xy = k[2][:, :2]
    h = MultiPoint([tuple(p) for p in xy]).minimum_rotated_rectangle
    if h.geom_type != "Polygon":
        return None
    ecken = list(h.exterior.coords)[:4]
    seiten = [(np.array(ecken[i]), np.array(ecken[(i + 1) % 4])) for i in range(4)]
    a, b = max(seiten, key=lambda s: float(np.linalg.norm(s[1] - s[0])))
    d = (b - a) / (np.linalg.norm(b - a) or 1.0)
    n = np.array([-d[1], d[0]])
    mitte = np.array(h.centroid.coords[0])
    halb = max(abs(float((p - mitte) @ n)) for p in xy)
    for sg in (1, -1):
        q = Point(*(mitte + sg * n * (halb + 0.4)))
        for kennung, g in flaechen:
            if g.contains(q):
                return kennung
    return None


def _kurz(name: str, k: int) -> str:
    """Kürzel eines Geschosses für Raumnummern: „Erdgeschoss“ → EG, „1. Obergeschoss“ → 1OG, „Keller“ → KG …"""
    import re
    s = (name or "").strip()
    for wort, kz in (("erdgeschoss", "EG"), ("obergeschoss", "OG"), ("untergeschoss", "UG"), ("kellergeschoss", "KG"), ("keller", "KG"), ("dachgeschoss", "DG"), ("spitzboden", "SB")):
        if wort in s.lower():
            m = re.match(r"\s*(\d+)", s)
            return (m.group(1) if m else "") + kz
    m = re.match(r"\s*(KG|UG|EG|OG|DG|SB|\d+\.?\s*OG|\d+\.?\s*UG)\b", s, re.I)
    return re.sub(r"[\s.]", "", m.group(1)).upper() if m else f"G{k + 1}"


def _flaechen(teile: list, koerper: dict, geschoss: str, zelle: float = 0.05) -> list[dict]:
    """Räume aus den Wänden (wie bisher, wenn der Plan keine Räume mitbringt): die trennenden Bauteile eines Geschosses von oben ins
    Raster, das Außen von den Rändern her geflutet; jede übrige geschlossene Fläche ab 1 m² ist eine Raumfläche. Je Fläche:
    k = Kennung (Geschoss und Lage auf 0,5 m – bleibt beim nächsten Einlesen gleich, solange der Raum bleibt), u = Umriss in m,
    f = Fläche in m², p = Punkt sicher in der Fläche, h = lichte Höhe (Mittel der Wandhöhen). Ermittelt, nicht aufgemessen."""
    r = _raster([e for e in teile if any(e.is_a(k) for k in HINDERNIS)], koerper, zelle)
    if r is None:
        return []
    gitter, lo, zelle, da = r
    from scipy import ndimage
    from shapely.affinity import affine_transform
    from shapely.geometry import box
    from shapely.ops import unary_union
    teile_, _ = ndimage.label(gitter == 0)
    rand = set(np.unique(np.concatenate([teile_[0, :], teile_[-1, :], teile_[:, 0], teile_[:, -1]])).tolist())
    hoehen = sorted(float(koerper[w.id()][1][2] - koerper[w.id()][0][2]) for w in da if w.is_a("IfcWall"))
    hoehen = [x for x in hoehen if x > 1.5]
    hoehe = round(hoehen[len(hoehen) // 2], 2) if hoehen else None
    aus = []
    for nr, sl in enumerate(ndimage.find_objects(teile_), start=1):
        if sl is None or nr in rand:
            continue
        m = teile_[sl] == nr
        if m.sum() * zelle * zelle < 1.0:
            continue
        kaesten = []   # je Spalte die Läufe als Rechtecke – in ganzen Zellen, damit Nachbarn genau aneinanderstoßen
        for i in range(m.shape[0]):
            spalte = np.concatenate([[0], m[i].astype(np.int8), [0]])
            wechsel = np.flatnonzero(np.diff(spalte))
            for a, b in zip(wechsel[::2], wechsel[1::2]):
                kaesten.append(box(i, a, i + 1, b))
        g = affine_transform(unary_union(kaesten), [zelle, 0, 0, zelle, lo[0] + sl[0].start * zelle, lo[1] + sl[1].start * zelle])
        if g.geom_type != "Polygon":
            g = max(g.geoms, key=lambda x: x.area)
        # Treppen der Rasterkanten glätten (Zellen zählen über ihre Mitte: der Umriss liegt im Mittel richtig, ohne Zugabe)
        g = g.simplify(zelle * 1.5)
        if g.is_empty or g.geom_type != "Polygon":
            continue
        pkt = g.representative_point()
        c = g.centroid
        aus.append({"k": f"ermittelt:{geschoss}:{round(c.x * 2) / 2:g},{round(c.y * 2) / 2:g}", "g": geschoss,
                    "u": [[round(x, 3), round(y, 3)] for x, y in list(g.exterior.coords)[:-1]], "f": round(float(m.sum()) * zelle * zelle, 2), "l": round(g.exterior.length, 2),
                    "p": [round(pkt.x, 3), round(pkt.y, 3)], "h": hoehe})
    aus.sort(key=lambda x: (-round(x["p"][1]), x["p"][0]))   # Nummern von oben links nach unten rechts
    return aus


def _zahl(x: float) -> str:
    return f"{x:.2f}".replace(".", ",")


_OBER = r"(?:o\.?\s?g\.?|obergescho(?:ss|ß))"
_UNTER = r"(?:u\.?\s?g\.?|untergescho(?:ss|ß)|k\.?\s?g\.?|kellergescho(?:ss|ß))"


def _ebene_aus_name(name: str | None) -> int | None:
    """Die Ebene, die ein Geschossname eindeutig nennt: EG = 0, „2. OG“/„OG 2“ = 2, „1. UG“, KG, Keller = -1. Sonst None –
    ein Name ohne Zahl („Obergeschoss“, „Dachgeschoss“, „Ebene 3“) legt die Ebene nicht fest."""
    n = re.sub(r"\s+", " ", (name or "").strip().lower())
    if re.fullmatch(r"e\.?\s?g\.?|erdgescho(?:ss|ß)", n):
        return 0
    if re.fullmatch(_UNTER + r"|keller", n):
        return -1
    for muster, vorzeichen in ((_OBER, 1), (_UNTER, -1)):
        m = re.fullmatch(rf"(\d{{1,2}})\.?\s?{muster}|{muster}\s?(\d{{1,2}})", n)
        if m and int(m.group(1) or m.group(2)) > 0:
            return vorzeichen * int(m.group(1) or m.group(2))
    return None


def _ebenen(namen: list[tuple[str | None, str | None]], unten: int) -> list[int]:
    """Die Ebene je Geschoss (von unten nach oben geordnet). Nennen die Namen sie eindeutig, gelten die Namen: Eine Datei mit nur dem
    „2. OG“ zeigt Ebene 2, nicht das Erdgeschoss. Sonst ist das Geschoss nächst ±0,00 (`unten`) Ebene 0, und es wird durchgezählt."""
    genannt = []
    for lang, kurz in namen:
        e = _ebene_aus_name(lang)
        genannt.append(e if e is not None else _ebene_aus_name(kurz))
    if genannt and all(e is not None for e in genannt) and all(b > a for a, b in zip(genannt, genannt[1:])):
        return genannt
    versatz = {e - i for i, e in enumerate(genannt) if e is not None}   # wo jedes genannte Geschoss dieselbe Zählung ergibt, zählen die übrigen mit
    start = versatz.pop() if len(versatz) == 1 else -unten
    return [i + start for i in range(len(namen))]


def _geschossfolge(datei: list, inhalt: dict, lage_z: dict, koerper: dict) -> tuple[list, list[dict]]:
    """Die Geschosse eines Gebäudes von unten nach oben, mit Ebene und Höhe; `lage_z` bekommt die Höhenlagen aus den Wänden."""
    # Höhenlage aus den Wänden: verlässlicher als die Angabe am Geschoss (die bei Allplan teils fehlt oder für mehrere
    # Geschosse gleich ist). Genommen wird sie, wenn sie die Geschosse eindeutig trennt.
    aus_waenden = {}
    for s in datei:
        zs = sorted(koerper[e.id()][0][2] for e in inhalt[s.id()] if e.is_a("IfcWall") and e.id() in koerper)
        if zs:
            aus_waenden[s.id()] = round(float(zs[len(zs) // 4]), 2)   # unteres Viertel: einzelne tiefer reichende Wände zählen nicht
    if len(aus_waenden) > 1 and len({round(z, 1) for z in aus_waenden.values()}) == len(aus_waenden):
        lage_z.update(aus_waenden)
    # Reihenfolge: belegte Geschosse nach ihrer Höhenlage. Ein leeres Geschoss (z. B. ein noch ungezeichnetes Dachgeschoss)
    # hat oft keine brauchbare Höhe – es bleibt dort, wo es in der Datei steht, also hinter seinem Vorgänger.
    belegt = sorted((s for s in datei if inhalt[s.id()]), key=lambda s: lage_z[s.id()])
    etagen = list(belegt) if belegt else sorted(datei, key=lambda s: lage_z[s.id()])
    if belegt:
        for i, s in enumerate(datei):
            if s not in etagen:
                davor = next((v for v in reversed(datei[:i]) if v in etagen), None)
                etagen.insert(etagen.index(davor) + 1 if davor is not None else 0, s)
    leer = {s.id() for s in etagen if belegt and not inhalt[s.id()]}
    unten = min((i for i in range(len(etagen)) if etagen[i].id() not in leer), key=lambda i: abs(lage_z[etagen[i].id()]), default=0)   # das Geschoss nächst ±0,00 ist Ebene 0
    ebene_von = _ebenen([(s.LongName, s.Name) for s in etagen], unten)
    geschosse = []
    for i, s in enumerate(etagen):
        hoehe = round(lage_z[etagen[i + 1].id()] - lage_z[s.id()], 3) if i + 1 < len(etagen) and s.id() not in leer and etagen[i + 1].id() not in leer else None
        geschosse.append({"kennung": s.GlobalId, "name": s.LongName or s.Name or f"Geschoss {i + 1}", "ebene": ebene_von[i], "hoehe": hoehe if hoehe and hoehe > 0 else None})
    return etagen, geschosse


class _Uhr:
    """Zeit je Schritt – steht am Ende als eine Zeile im Protokoll des Dienstes (wo bleibt die Zeit bei großen Plänen?)."""
    def __init__(self, was: str):
        self.was, self.t0, self.t, self.teile = was, time.perf_counter(), time.perf_counter(), []

    def schritt(self, name: str) -> None:
        jetzt = time.perf_counter()
        self.teile.append(f"{name} {jetzt - self.t:.1f} s")
        self.t = jetzt

    def ende(self, mehr: str = "") -> None:
        print(f"{self.was}: {time.perf_counter() - self.t0:.1f} s – " + ", ".join(self.teile) + (f" – {mehr}" if mehr else ""), flush=True)


def auswerten(pfad: str) -> dict:
    uhr = _Uhr("IFC auswerten")
    f = ifcopenshell.open(pfad)
    uhr.schritt("öffnen")
    laenge = einheit.calculate_unit_scale(f)          # Längeneinheit der Datei -> Meter
    flaeche = einheit.calculate_unit_scale(f, "AREAUNIT")   # Flächen haben oft eine eigene Einheit (m², auch wenn in mm gezeichnet wird)
    koerper = _koerper(f)                              # Weltkoordinaten in Metern
    uhr.schritt(f"Geometrie ({len(koerper)} Körper)")
    ebenen = lambda e: [x.Name for x in el.get_layers(f, e) if x.Name]   # CAD-Layer, z. B. „Wand Mauerwerk tragend“  # noqa: E731
    allplan = lambda e: el.get_psets(e).get("AllplanAttributes", {})     # noqa: E731

    def name(e, sonst: str) -> str:
        """Bezeichnung: der Name aus dem Plan; fehlt er (Allplan lässt ihn oft leer), der Layer, sonst der Objektname."""
        return (e.Name or "").strip() or next((n for n in ebenen(e) if n.lower() not in ("undefiniert", "standard", "0")), "") or str(allplan(e).get("Objektname") or "") or sonst

    def gewerk(e) -> str:
        a = allplan(e)
        return str(a.get("Gewerk") or next((s["properties"]["Gewerk"] for s in a.values() if isinstance(s, dict) and s.get("properties", {}).get("Gewerk")), ""))

    projekt = f.by_type("IfcProject")[0]
    gebaeude = [{"kennung": b.GlobalId, "name": b.LongName or b.Name or "Gebäude"} for b in f.by_type("IfcBuilding")]
    if not gebaeude:   # Datei ohne Gebäude (Geschosse hängen direkt am Projekt): das Projekt steht für das Gebäude
        gebaeude = [{"kennung": projekt.GlobalId, "name": (projekt.LongName or projekt.Name or "Gebäude").strip()}]

    # Geschosse: Höhenlage aus den Wänden des Geschosses, wenn es welche gibt – die Angabe in der Datei stimmt nicht immer
    etagen = f.by_type("IfcBuildingStorey")
    inhalt = {s.id(): [] for s in etagen}
    for e in f.by_type("IfcElement"):
        ort = el.get_container(e)
        if ort is not None and ort.id() in inhalt:
            inhalt[ort.id()].append(e)
    lage_z = {s.id(): round((s.Elevation or 0) * laenge, 3) for s in etagen}
    # Jedes Gebäude hat seine eigene Geschossfolge: Stehen zwei Häuser in einer Datei, liegt jedes Erdgeschoss auf Ebene 0 (27.12.2026)
    haus_von = {s.id(): next((e.GlobalId for e in [el.get_aggregate(s)] if e is not None and e.is_a("IfcBuilding")), None) for s in etagen}
    je_haus: dict = {}
    for s in etagen:
        je_haus.setdefault(haus_von[s.id()], []).append(s)
    etagen, geschosse = [], []
    for haus_kennung, gruppe in je_haus.items():
        folge, g = _geschossfolge(gruppe, inhalt, lage_z, koerper)
        etagen += folge
        geschosse += [{**x, "gebaeude": haus_kennung} for x in g]

    raeume, raum_gerechnet = [], 0
    for r in f.by_type("IfcSpace"):
        eltern = el.get_aggregate(r)
        fl = _menge(r, ("NetFloorArea", "GrossFloorArea", "Area", "Fläche"))
        if not fl:   # keine Menge in der Datei: Grundfläche des Raumkörpers (schon in m²)
            fl = (_flaeche_aus_koerper(r, "raum", koerper) or 0) / flaeche or None
            raum_gerechnet += 1 if fl else 0
        h = _menge(r, ("FinishCeilingHeight", "Height", "NetHeight"))
        u = _menge(r, ("NetPerimeter", "GrossPerimeter", "Perimeter"))
        if not u or not h:   # Umfang und Höhe wie die Fläche aus dem Raumkörper – die Höhe nur, wenn er überall gleich hoch ist (keine Schräge)
            um, ho = _raummasse(koerper.get(r.id()))
            u, h = u or (um / laenge if um else None), h or (ho / laenge if ho else None)
        raeume.append({"umfang": round(u * laenge, 2) if u else None, "kennung": r.GlobalId, "nummer": r.Name or "", "name": r.LongName or r.Name or "Raum",
                       "nutzung": str(_aus_psets(r, ("Reference", "OccupancyType", "Category")) or ""),
                       "flaeche": round(fl * flaeche, 2) if fl else None, "hoehe": round(h * laenge, 3) if h else None,
                       "geschoss": eltern.GlobalId if eltern is not None and eltern.is_a("IfcBuildingStorey") else None})

    # Grundflächen der Räume (für „Fenster und Türen: in welchem Raum“): Geschoss, Kennung, Umriss
    from shapely.geometry import Polygon
    grundflaechen = []
    for r in f.by_type("IfcSpace"):
        eltern = el.get_aggregate(r)
        g = _grundflaeche(koerper.get(r.id()))
        if g is not None and eltern is not None and eltern.is_a("IfcBuildingStorey"):
            grundflaechen.append((eltern.GlobalId, r.GlobalId, g))
    # Keine Räume im Plan (Allplan gibt sie nur mit, wenn man es beim Export einschaltet): aus den Wänden ermitteln
    if not raeume:
        for i, s in enumerate(etagen):
            for nr, fl in enumerate(_flaechen(inhalt[s.id()], koerper, s.GlobalId), start=1):
                grundflaechen.append((s.GlobalId, fl["k"], Polygon(fl["u"])))
                raeume.append({"kennung": fl["k"], "nummer": f"{_kurz(s.LongName or s.Name or '', i)}.{nr:02d}", "name": "Raum", "nutzung": "",
                               "flaeche": fl["f"], "umfang": fl["l"], "hoehe": fl["h"], "geschoss": s.GlobalId, "punkt": fl["p"]})

    # Außen oder innen: steht es nicht in der Datei, wird es je Geschoss aus dem Grundriss ermittelt
    waende = [e for e in f.by_type("IfcWall")]
    angabe = {w.id(): _aus_psets(w, ("IsExternal",)) for w in waende}
    aussen_geo: set = set()
    if any(v is None for v in angabe.values()):
        for s in etagen:
            aussen_geo |= _aussenwaende([w for w in inhalt[s.id()] if w.is_a("IfcWall")], koerper)
    uhr.schritt("Geschosse, Räume, außen/innen")

    bauteile, uebersprungen, gerechnet, lage_gerechnet = [], {}, 0, 0
    lage_von = {}   # Wand -> Lage, für Fenster und Türen in dieser Wand
    dachteile, aussenwaende = [], []
    lose = []       # Bauteile ohne eigene Klasse (bei Allplan z. B. die Einzelteile von Fenstern und Türen)
    for e in f.by_type("IfcElement"):
        klasse = e.is_a()
        if klasse not in ARTEN:
            if e.is_a("IfcOpeningElement") or e.is_a("IfcVirtualElement"):
                continue
            if klasse == "IfcBuildingElementPart" and (ganzes := el.get_aggregate(e)) is not None and ganzes.is_a() in (*ARTEN, "IfcCovering"):
                continue   # eine Schicht als eigenes Teil (so gibt das Bauportal sie selbst aus): Es zählt das Bauteil, zu dem sie gehört
            lose.append(e)
            continue
        if klasse == "IfcStairFlight" and el.get_aggregate(e) is not None:
            continue   # Lauf einer Treppe: die Treppe selbst zählt
        if klasse == "IfcRoof" and any(t.is_a("IfcSlab") for t in el.get_parts(e)):
            continue   # Dach aus einzelnen Dachflächen: die Flächen zählen, nicht die Klammer darum
        dachteil = klasse == "IfcSlab" and el.get_aggregate(e) is not None and el.get_aggregate(e).is_a("IfcRoof")
        aussen = _aus_psets(e, ("IsExternal",))
        if aussen is None and "Wall" in klasse and koerper.get(e.id()) is not None and aussen_geo is not None and any(v is None for v in angabe.values()):
            aussen = e.id() in aussen_geo
            lage_gerechnet += 1
        typ = (getattr(e, "PredefinedType", None) or "").upper()
        art = ARTEN[klasse]
        if art is None:
            if "Wall" in klasse:
                art = "aussenwand" if aussen else "innenwand"
            elif klasse == "IfcSlab":
                art = "dach" if typ == "ROOF" or dachteil else "bodenplatte" if typ == "BASESLAB" else "decke"
            else:
                art = "treppe"
        ort = el.get_container(e)
        typname = getattr(el.get_type(e), "Name", None)
        menge, mass, abmessung = None, "stk", ""
        breite = hoch = None   # Fenster und Türen: Breite und Höhe in m als Zahlen (die Abmessung ist der Text dazu)
        if art in ("aussenwand", "innenwand", "decke", "dach", "bodenplatte"):
            mass = "m2"
            m = _menge(e, FLAECHE_NETTO)
            brutto = None if m else _menge(e, FLAECHE_BRUTTO)
            if m or not brutto and (m := _menge(e, FLAECHE_OFFEN)):
                menge = round(m * flaeche, 2)
            elif brutto and e.id() in koerper:   # die Fläche eines Bauteils ist netto: Öffnungen gehen ab
                menge = _netto(e, round(brutto * flaeche, 2), art, koerper)
            elif brutto:
                menge = round(brutto * flaeche, 2)
            else:
                menge = _netto(e, _flaeche_aus_koerper(e, art, koerper), art, koerper)
                gerechnet += 1 if menge else 0
        elif art in ("fenster", "tuer"):
            menge = 1
            b, h = getattr(e, "OverallWidth", None), getattr(e, "OverallHeight", None)
            if b and h:
                breite, hoch = round(b * laenge, 3), round(h * laenge, 3)
                abmessung = f"{_zahl(b * laenge)} × {_zahl(h * laenge)} m"
        elif art == "fundament":
            mass = "m3"
            m = _menge(e, ("NetVolume", "GrossVolume", "Volumen"))
            if m:
                menge = round(m * einheit.calculate_unit_scale(f, "VOLUMEUNIT"), 2)
            else:
                menge = _volumen_aus_koerper(koerper[e.id()]) if e.id() in koerper else _volumen_aus_geometrie(e)
                gerechnet += 1 if menge else 0
        elif art == "stuetze":
            mass = "m"
            m = _menge(e, ("Length", "Height", "Länge"))
            if m:
                menge = round(m * laenge, 2)
            elif e.id() in koerper:   # Länge aus dem Körper: die größte Ausdehnung
                menge = round(float((koerper[e.id()][1] - koerper[e.id()][0]).max()), 2)
        else:
            menge = 1
        lage = "" if aussen is None else ("aussen" if aussen else "innen")
        lage_von[e.id()] = lage
        bauteile.append({"kennung": e.GlobalId, "art": art, "name": name(e, typname or klasse[3:]), "geschoss": ort.GlobalId if ort is not None and ort.is_a("IfcBuildingStorey") else None,
                         "lage": lage, "menge": menge, "einheit": mass, "abmessung": abmessung, "breite": breite, "hoehe": hoch, "schichten": _schichten(e, laenge), "gewerk": gewerk(e),
                         "tragend": _aus_psets(e, ("LoadBearing",)), "wand": None})
        if art == "dach" and menge and e.id() in koerper:
            dachteile.append((bauteile[-1], koerper[e.id()]))
        elif art == "aussenwand":
            aussenwaende.append(e.id())
    # Dachflächen ohne Überstand (Entscheidung 24.12.2026: Deckung mit Überstand, Dämmung ohne): der Teil über dem Umriss der Außenwände
    haus = _hausumriss(aussenwaende, koerper) if dachteile else None
    for b, k in dachteile:
        b["neigung"], b["richtung"] = _dachrichtung(k)
    # die Fläche eines Geschosses, außen gemessen: was seine Außenwände umschließen
    je_geschoss: dict = {}
    for w in aussenwaende:
        ort = el.get_container(f.by_id(w))
        if ort is not None:
            je_geschoss.setdefault(ort.GlobalId, []).append(w)
    for g in geschosse:
        umriss = _hausumriss(je_geschoss.get(g["kennung"], []), koerper)
        g["flaeche"] = round(float(umriss.area), 2) if umriss is not None else None
    for b, k in dachteile if haus is not None else []:
        ganz = _dachflaeche(k)
        anteil = _dachflaeche(k, haus) / ganz if ganz else 1.0
        if anteil < 0.995:
            b["ohne_ueberstand"] = round(b["menge"] * anteil, 2)

    # Fenster und Türen ohne eigene Klasse: Manche Programme (Allplan) schreiben nur die Öffnung in der Wand und die
    # Einzelteile (Rahmen, Flügel, Glas …) als lose Körper. Dann zählt die Öffnung als ein Fenster oder eine Tür;
    # was davon, sagt der Layer der Teile, die in ihr liegen – sonst die Brüstungshöhe.
    in_oeffnung: set = set()
    lose_k = [(e, *koerper[e.id()][:2]) for e in lose if e.id() in koerper]
    for o in f.by_type("IfcOpeningElement"):
        if o.HasFillings or not o.VoidsElements or o.id() not in koerper:
            continue
        wirt = o.VoidsElements[0].RelatingBuildingElement
        if not wirt.is_a("IfcWall"):
            continue
        lo, hi = koerper[o.id()][:2]
        teile = [e for e, a, b in lose_k if (a >= lo - 0.15).all() and (b <= hi + 0.15).all()]
        in_oeffnung.update(e.id() for e in teile)
        ausdehnung = hi - lo
        hoehe = float(ausdehnung[2])
        # Breite: die waagerechte Ausdehnung, die nicht die Wanddicke ist
        dicke = sum((s.LayerThickness or 0) for s in getattr(el.get_material(wirt, should_skip_usage=True), "MaterialLayers", []) or []) * laenge
        waag = sorted((float(ausdehnung[0]), float(ausdehnung[1])), key=lambda x: abs(x - dicke) if dicke else -x)
        breite = waag[-1] if dicke else waag[0]
        bruestung = float(lo[2] - koerper[wirt.id()][0][2]) if wirt.id() in koerper else 0.0
        stimmen = [n.lower() for e in teile for n in ebenen(e)]
        tuer = sum(1 for n in stimmen if "tür" in n or "tuer" in n or "tor" in n)
        fenster = sum(1 for n in stimmen if "fenster" in n)
        art = "tuer" if tuer > fenster else "fenster" if fenster > tuer else ("tuer" if bruestung < 0.15 else "fenster")
        if breite < 0.2 or hoehe < 0.2:
            continue   # Schlitz, Durchbruch: kein Fenster und keine Tür
        ort = el.get_container(wirt)
        mass = f"{_zahl(breite)} × {_zahl(hoehe)} m"
        bauteile.append({"kennung": o.GlobalId, "art": art, "name": f"{'Tür' if art == 'tuer' else 'Fenster'} {mass}", "geschoss": ort.GlobalId if ort is not None and ort.is_a("IfcBuildingStorey") else None,
                         "lage": lage_von.get(wirt.id(), ""), "menge": 1, "einheit": "stk", "abmessung": mass + (f", Brüstung {_zahl(bruestung)} m" if art == "fenster" and bruestung >= 0.15 else ""),
                         "breite": round(breite, 3), "hoehe": round(hoehe, 3), "schichten": [], "gewerk": next((gewerk(e) for e in teile if gewerk(e)), ""), "tragend": None, "wand": wirt.GlobalId})
    # Fenster und Türen mit eigener Klasse liegen so außen oder innen wie ihre Wand
    kennung_wand = {}
    for o in f.by_type("IfcOpeningElement"):
        for fuellung in o.HasFillings or []:
            if o.VoidsElements:
                kennung_wand[fuellung.RelatedBuildingElement.GlobalId] = o.VoidsElements[0].RelatingBuildingElement
    for b in bauteile:
        if b["art"] in ("fenster", "tuer") and b["kennung"] in kennung_wand:
            wirt = kennung_wand[b["kennung"]]
            b["wand"] = wirt.GlobalId   # die Wand, in der das Fenster oder die Tür sitzt
            if not b["lage"]:
                b["lage"] = lage_von.get(wirt.id(), "")
    for e in lose:
        if e.id() not in in_oeffnung:
            uebersprungen[e.is_a()] = uebersprungen.get(e.is_a(), 0) + 1
    # Fenster und Türen: Brüstung (Unterkante über dem Boden – Unterkante der Wand, sonst des Geschosses) und der Raum davor bzw. dahinter
    for b in bauteile:
        if b["art"] not in ("fenster", "tuer"):
            continue
        try:
            e = f.by_guid(b["kennung"])
        except RuntimeError:
            continue
        k = koerper.get(e.id())
        if k is None:
            continue
        wand = f.by_guid(b["wand"]) if b.get("wand") else None
        boden = koerper[wand.id()][0][2] if wand is not None and wand.id() in koerper else next((lage_z[x.id()] for x in etagen if x.GlobalId == b["geschoss"]), None)
        if b["art"] == "fenster" and boden is not None:
            b["bruestung"] = round(max(0.0, float(k[0][2] - boden)), 2)
        b["raum"] = _raum_an(k, [(kn, g) for sg, kn, g in grundflaechen if sg == b["geschoss"]])

    uhr.schritt("Bauteile")
    uhr.ende(f"{len(bauteile)} Bauteile, {gerechnet} Flächen aus der Geometrie")
    return {"schema": f.schema, "gebaeude": gebaeude, "geschosse": geschosse, "raeume": raeume, "bauteile": bauteile,
            "uebersprungen": uebersprungen, "flaechen_aus_geometrie": gerechnet + raum_gerechnet, "lage_aus_geometrie": lage_gerechnet, "teile_in_oeffnungen": len(in_oeffnung)}


# Art je Klasse für die 3D-Darstellung: w Wand, f Fenster, d Tür, s Decke/Platte, r Dach, x Sonstiges
_NETZART = {"IfcWall": "w", "IfcWallStandardCase": "w", "IfcCurtainWall": "w", "IfcWindow": "f", "IfcDoor": "d", "IfcSlab": "s", "IfcRoof": "r",
            "IfcPlate": "f", "IfcMember": "x", "IfcColumn": "x", "IfcBeam": "x", "IfcStair": "x", "IfcStairFlight": "x", "IfcRailing": "x", "IfcCovering": "x"}


def netz(pfad: str) -> dict:
    """Das Gebäude als Dreiecke für die 3D-Ansicht: je Bauteil Kennung (GlobalId), Art, Geschoss, Punkte in cm und Dreiecke.
    Hier mit ausgeschnittenen Öffnungen (Fenster sitzen sichtbar in der Wand) – das kostet Zeit, läuft aber nach dem Einlesen
    für sich allein, die Übernahme wartet nicht darauf."""
    import multiprocessing

    import ifcopenshell.geom
    uhr = _Uhr("IFC 3D-Netz")
    f = ifcopenshell.open(pfad)
    uhr.schritt("öffnen")
    einst = ifcopenshell.geom.settings()
    einst.set("use-world-coords", True)
    teile = [e for e in f.by_type("IfcElement") if not e.is_a("IfcOpeningElement") and not e.is_a("IfcVirtualElement") and not e.is_a("IfcFurnishingElement")]
    geschosse = {}

    def geschoss(e):
        c = el.get_container(e)
        while c is None and (a := el.get_aggregate(e)) is not None:
            if a.is_a("IfcBuildingStorey"):   # Teil des Geschosses selbst (so hängen Räume am Geschoss)
                return a.GlobalId
            e, c = a, el.get_container(a)
        return c.GlobalId if c is not None and c.is_a("IfcBuildingStorey") else ""

    aus = []
    lauf = ifcopenshell.geom.iterator(einst, f, max(1, min(4, multiprocessing.cpu_count())), include=teile) if teile else None
    if lauf and lauf.initialize():
        while True:
            k = lauf.get()
            v = np.array(k.geometry.verts).reshape(-1, 3)
            if len(v):
                e = f.by_id(k.id)
                art = next((a for kl, a in _NETZART.items() if e.is_a(kl)), "x")
                if art == "s" and getattr(e, "PredefinedType", None) == "ROOF":
                    art = "r"
                aus.append({"k": e.GlobalId, "t": art, "g": geschoss(e), "v": np.round(v * 100).astype(int).ravel().tolist(), "i": list(k.geometry.faces)})
            if not lauf.next():
                break
    # Räume (IfcSpace) für den Grundriss: je Raum Kennung, Geschoss, Punkte und Dreiecke – in der 3D-Ansicht nicht gezeichnet
    raeume = []
    spaces = f.by_type("IfcSpace")
    lauf = ifcopenshell.geom.iterator(einst, f, 1, include=spaces) if spaces else None
    if lauf and lauf.initialize():
        while True:
            k = lauf.get()
            v = np.array(k.geometry.verts).reshape(-1, 3)
            if len(v):
                e = f.by_id(k.id)
                raeume.append({"k": e.GlobalId, "g": geschoss(e), "v": np.round(v * 100).astype(int).ravel().tolist(), "i": list(k.geometry.faces)})
            if not lauf.next():
                break
    masz = einheit.calculate_unit_scale(f)   # Höhen der Geschosse stehen in der Einheit der Datei (oft mm)
    for s in f.by_type("IfcBuildingStorey"):
        geschosse[s.GlobalId] = {"k": s.GlobalId, "name": (s.Name or "").strip() or "Geschoss", "ebene": round(float(s.Elevation or 0) * masz, 2)}
    uhr.schritt("Geometrie mit Öffnungen")
    # Flächen zwischen den Wänden für den Grundriss (dieselbe Rechnung wie beim Einlesen ohne Räume im Plan): Körper ohne Öffnungen
    trenner = [e for e in teile if any(e.is_a(k) for k in HINDERNIS)]
    koerper = _koerper(f, trenner)
    je = {}
    for e in trenner:
        je.setdefault(geschoss(e), []).append(e)
    flaechen = [x for g, T in je.items() if g for x in _flaechen(T, koerper, g)]
    uhr.schritt(f"Flächen zwischen den Wänden ({len(flaechen)})")
    uhr.ende(f"{len(aus)} Teile")
    return {"elemente": aus, "raeume": raeume, "flaechen": flaechen, "geschosse": sorted(geschosse.values(), key=lambda g: g["ebene"]), "lage": _lage(f, masz)}


def _lage(f, masz: float) -> dict:
    """Wo das Modell in der Welt steht (für die Umgebung im 3D): Nordrichtung (TrueNorth, in Modellachsen) und – wenn der Plan georeferenziert
    ist (IFC4: IfcMapConversion) – Rechtswert, Hochwert und Höhe des Ursprungs in Metern, Richtung der Modell-x-Achse im Kartennetz, Maßstab."""
    lage = {}
    for c in f.by_type("IfcGeometricRepresentationContext"):
        if c.is_a("IfcGeometricRepresentationSubContext"):
            continue
        r = getattr(getattr(c, "TrueNorth", None), "DirectionRatios", None)
        if r and "nord" not in lage:
            lage["nord"] = [float(r[0]), float(r[1])]
        for op in (getattr(c, "HasCoordinateOperation", None) or []) if f.schema != "IFC2X3" else []:
            if not op.is_a("IfcMapConversion"):
                continue
            mu = getattr(op.TargetCRS, "MapUnit", None)
            einh = {None: 1.0, "MILLI": 0.001, "CENTI": 0.01, "DECI": 0.1, "KILO": 1000.0}.get(mu.Prefix, 1.0) if mu is not None and mu.is_a("IfcSIUnit") else masz
            a = 1.0 if op.XAxisAbscissa is None else float(op.XAxisAbscissa)   # 0 ist ein gültiger Wert (x-Achse nach Norden)
            b = 0.0 if op.XAxisOrdinate is None else float(op.XAxisOrdinate)
            n = (a * a + b * b) ** 0.5 or 1.0
            lage["karte"] = {"e": float(op.Eastings) * einh, "n": float(op.Northings) * einh, "h": float(op.OrthogonalHeight or 0.0) * einh,
                             "a": a / n, "b": b / n, "s": 1.0 if op.Scale is None else float(op.Scale)}
    return lage


@app.get("/health")
def health():
    return {"status": "ok", "version": os.environ.get("APP_VERSION", "dev"), "ifcopenshell": ifcopenshell.version}


@app.post("/auswerten")
async def route_auswerten(req: Request, x_schluessel: str | None = Header(default=None)):
    if not SCHLUESSEL or x_schluessel != SCHLUESSEL:
        raise HTTPException(status_code=403)
    with tempfile.NamedTemporaryFile(suffix=".ifc") as t:
        async for teil in req.stream():
            t.write(teil)
        t.flush()
        if t.tell() == 0:
            return JSONResponse({"fehler": "Die Datei ist leer"}, status_code=400)
        try:
            return auswerten(t.name)
        except Exception as e:  # noqa: BLE001
            return JSONResponse({"fehler": f"Die Datei lässt sich nicht als IFC lesen ({str(e)[:160]})"}, status_code=400)


@app.post("/netz")
async def route_netz(req: Request, x_schluessel: str | None = Header(default=None)):
    """Die Dreiecke für die 3D-Ansicht, gepackt (gzip) – kann bei großen Plänen eine Weile dauern."""
    import gzip
    import json
    if not SCHLUESSEL or x_schluessel != SCHLUESSEL:
        raise HTTPException(status_code=403)
    with tempfile.NamedTemporaryFile(suffix=".ifc") as t:
        async for teil in req.stream():
            t.write(teil)
        t.flush()
        if t.tell() == 0:
            return JSONResponse({"fehler": "Die Datei ist leer"}, status_code=400)
        try:
            d = netz(t.name)
        except Exception as e:  # noqa: BLE001
            return JSONResponse({"fehler": f"Die Datei lässt sich nicht als IFC lesen ({str(e)[:160]})"}, status_code=400)
    return Response(gzip.compress(json.dumps(d, separators=(",", ":")).encode(), 6), media_type="application/gzip")


@app.post("/ausgeben")
def route_ausgeben(modell: UploadFile = File(), schichten: bool = Form(True), plan: UploadFile | None = File(None), netz: UploadFile | None = File(None), x_schluessel: str | None = Header(default=None)):
    """Das Gebäudemodell als IFC (ausgabe.py): in den eingelesenen Plan geschrieben (`plan`, gepackt) oder als neue Datei – `netz`: die Körper aus dem Plan."""
    import gzip
    import json
    import shutil

    from ausgabe import ausgeben, netz_lesen
    if not SCHLUESSEL or x_schluessel != SCHLUESSEL:
        raise HTTPException(status_code=403)
    uhr = _Uhr("IFC ausgeben")
    with tempfile.TemporaryDirectory() as ordner:
        pfad = None
        if plan is not None:
            pfad = os.path.join(ordner, "plan.ifc")
            with gzip.open(plan.file) as von, open(pfad, "wb") as nach:
                shutil.copyfileobj(von, nach)
        ziel = os.path.join(ordner, "aus.ifc")
        ausgeben(json.load(modell.file), pfad, netz_lesen(netz.file.read() if netz else None), schichten, ziel)
        with open(ziel, "rb") as d:
            inhalt = d.read()
    uhr.ende(f"{len(inhalt) // 1024} KB")
    return Response(inhalt, media_type="application/x-step")
