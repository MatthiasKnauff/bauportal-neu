"""Vorschaubilder für Office- und CAD-Dateien (wie im bisherigen Bauportal) – ohne zusätzliche Programme.

Office (DOCX, XLSX, PPTX, OpenDocument, TXT, CSV): das Vorschaubild, das die Datei selbst mitbringt; sonst eine erste Seite aus dem
Inhalt gezeichnet – Text, das Raster der ersten Zellen oder die erste Folie. Alte Binärformate (DOC, XLS …) bleiben beim Symbol.
CAD: DXF wird gezeichnet (Linien, Polylinien, Kreise, Bögen, Blöcke); DWG bringt beim Speichern ein Bild mit (BMP oder PNG im Kopf);
DWF/DWFX, SketchUp, Revit, Rhino, Archicad, Vectorworks: das mitgelieferte bzw. größte eingebettete Bild.
Gelesen wird nur aus den Bytes – kein XML-Parser (nichts wird nachgeladen), Grenzen für Zeilen, Zellen und Linien.
Ergebnis ist immer ein PIL-Bild; ohne Bild → ValueError.
"""
from __future__ import annotations

import csv
import html
import io
import math
import re
import struct
import textwrap
import zipfile

from PIL import Image, ImageDraw, ImageFont, ImageStat

OFFICE = {"docx", "xlsx", "xlsm", "pptx", "odt", "ods", "odp", "txt", "csv"}
CAD = {"dxf", "dwg", "dwf", "dwfx", "skp", "rvt", "3dm", "pln", "pla", "vwx"}   # IFC und PLT bringen kein Bild mit
_FARBE = {"docx": (43, 87, 154), "odt": (43, 87, 154), "xlsx": (33, 115, 70), "xlsm": (33, 115, 70), "ods": (33, 115, 70), "csv": (33, 115, 70),
          "pptx": (196, 75, 40), "odp": (196, 75, 40)}
_ZIP_GRENZE = 6 * 1024 * 1024   # aus einem Office-Paket höchstens so viel je Teil lesen


# ---------------------------------------------------------------- gemeinsam
def _schrift(groesse: int, fett: bool = False):
    name = "DejaVuSans-Bold.ttf" if fett else "DejaVuSans.ttf"
    for pfad in (name, f"/usr/share/fonts/truetype/dejavu/{name}"):
        try:
            return ImageFont.truetype(pfad, groesse)
        except OSError:
            continue
    return ImageFont.load_default(groesse)


def _bild(b: bytes):
    """Ein Bild aus Bytes – zu klein gilt als keins (Symbole, Bruchstücke)."""
    im = Image.open(io.BytesIO(b))
    im.load()
    return im if min(im.size) >= 32 else None


def _text(x: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", x))


def _absaetze(xml: str, ende: str, lauf: str) -> list[str]:
    """Text je Absatz aus Office-XML: am Absatzende teilen, darin die Läufe zusammensetzen."""
    aus = []
    for teil in re.split(ende, xml)[:400]:
        t = "".join(_text(m) for m in re.findall(lauf, teil)).strip()
        if t:
            aus.append(t)
    return aus


# ---------------------------------------------------------------- Office
def _blatt(endung: str, quer: bool = False):
    """Leeres Blatt mit Farbstreifen und der Endung oben rechts."""
    w, h = (640, 360) if quer else (452, 640)
    im = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(im)
    farbe = _FARBE.get(endung, (110, 110, 110))
    d.rectangle([0, 0, w, 7], fill=farbe)
    d.rounded_rectangle([w - 74, 16, w - 14, 40], 5, fill=farbe)
    d.text((w - 44, 28), endung.upper()[:4], fill="white", font=_schrift(13, True), anchor="mm")
    return im, d


def _textseite(endung: str, zeilen: list[str], titel: str | None = None):
    im, d = _blatt(endung)
    y, schrift = 54, _schrift(15)
    if titel:
        d.text((34, y), titel[:40], fill=(30, 30, 30), font=_schrift(22, True))
        y += 40
    for z in zeilen:
        for t in (textwrap.wrap(z, 52) or [""])[:6]:
            if y > 610:
                return im
            d.text((34, y), t, fill=(60, 60, 60), font=schrift)
            y += 21
        y += 7
    return im


def _raster(endung: str, zeilen: list[list[str]]):
    im, d = _blatt(endung)
    schrift, x0, y0, bz, hz = _schrift(12), 20, 52, 69, 22
    spalten = min(6, max((len(z) for z in zeilen), default=1))
    for i, z in enumerate(zeilen[:26]):
        y = y0 + i * hz
        if i == 0:
            d.rectangle([x0, y, x0 + spalten * bz, y + hz], fill=(232, 240, 234))
        for j in range(spalten):
            x = x0 + j * bz
            d.rectangle([x, y, x + bz, y + hz], outline=(205, 210, 205))
            wert = str(z[j]) if j < len(z) and z[j] is not None else ""
            d.text((x + 4, y + 4), wert[:10], fill=(40, 40, 40), font=schrift)
    return im


def _spalte(buchstaben: str) -> int:
    n = 0
    for ch in buchstaben:
        n = n * 26 + ord(ch) - 64
    return n - 1


def office_bild(daten: bytes, endung: str):
    if endung in ("txt", "csv"):
        roh = daten[:200_000]
        text = "" if b"\x00" in roh else roh.decode("utf-8", "replace")
        if endung == "txt":
            return _textseite(endung, text.splitlines()[:60])
        try:
            art = csv.Sniffer().sniff(text[:4000], delimiters=";,\t")
            return _raster(endung, list(csv.reader(text.splitlines()[:30], dialect=art)))
        except csv.Error:
            return _raster(endung, [z.split(";") for z in text.splitlines()[:30]])
    paket = zipfile.ZipFile(io.BytesIO(daten))
    namen = set(paket.namelist())
    lies = lambda n: paket.open(n).read(_ZIP_GRENZE).decode("utf-8", "replace")   # noqa: E731
    # mitgebrachtes Vorschaubild – außer es ist leer (manche Programme legen ein weißes Bild ab)
    for n in ("docProps/thumbnail.jpeg", "docProps/thumbnail.jpg", "docProps/thumbnail.png", "Thumbnails/thumbnail.png"):
        if n in namen:
            im = _bild(paket.open(n).read(_ZIP_GRENZE))
            if im is not None and min(im.size) >= 120 and max(ImageStat.Stat(im.convert("L")).stddev) >= 6:
                return im
    if endung == "docx" and "word/document.xml" in namen:
        a = _absaetze(lies("word/document.xml"), r"</w:p>", r"<w:t[^>]*>(.*?)</w:t>")
        return _textseite(endung, a[1:], a[0] if a else None)
    if endung in ("odt", "odp") and "content.xml" in namen:
        a = _absaetze(lies("content.xml"), r"</text:(?:p|h)>", r"(?s)<text:(?:p|h)\b[^>]*>(.*)")
        return _textseite(endung, a[1:], a[0] if a else None)
    if endung == "pptx":
        folien = sorted((n for n in namen if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)), key=lambda n: int(re.findall(r"\d+", n)[-1]))
        a = _absaetze(lies(folien[0]), r"</a:p>", r"<a:t>(.*?)</a:t>") if folien else []
        im, d = _blatt(endung, quer=True)
        if a:
            d.text((40, 70), a[0][:34], fill=(30, 30, 30), font=_schrift(30, True))
            for i, t in enumerate(a[1:9]):
                d.text((52, 130 + i * 26), "• " + t[:52], fill=(70, 70, 70), font=_schrift(17))
        return im
    if endung in ("xlsx", "xlsm") and "xl/workbook.xml" in namen:
        texte = _absaetze(lies("xl/sharedStrings.xml"), r"</si>", r"<t[^>]*>(.*?)</t>") if "xl/sharedStrings.xml" in namen else []
        blatt = "xl/worksheets/sheet1.xml" if "xl/worksheets/sheet1.xml" in namen else next((n for n in sorted(namen) if n.startswith("xl/worksheets/sheet")), None)
        zellen: dict[int, dict[int, str]] = {}
        # leere, nur formatierte Zellen schließen sich selbst (<c r="A1" s="1"/>) – eigener Zweig, sonst sucht der Ausdruck je Zelle bis zum Ende
        for m in re.finditer(r'<c r="([A-Z]+)(\d+)"([^>]*?)(?:/>|>(.*?)</c>)', lies(blatt) if blatt else ""):
            zeile, spalte, art, inhalt = int(m[2]) - 1, _spalte(m[1]), m[3], m[4] or ""
            if zeile >= 26:
                break
            if spalte >= 6 or not inhalt:
                continue
            v = re.search(r"<v>(.*?)</v>", inhalt) or re.search(r"<t[^>]*>(.*?)</t>", inhalt)
            wert = _text(v[1]) if v else ""
            if 't="s"' in art and wert.isdigit() and int(wert) < len(texte):
                wert = texte[int(wert)]
            zellen.setdefault(zeile, {})[spalte] = wert
        n = max(zellen) + 1 if zellen else 1
        return _raster(endung, [[zellen.get(i, {}).get(j, "") for j in range(6)] for i in range(n)])
    if endung == "ods" and "content.xml" in namen:
        zeilen = []
        for z in re.finditer(r"<table:table-row\b[^>]*?(?:/>|>(.*?)</table:table-row>)", lies("content.xml")):
            if len(zeilen) >= 26:
                break
            zeilen.append([_text(x[1] or "") for x in re.finditer(r"<table:(?:covered-)?table-cell\b[^>]*?(?:/>|>(.*?)</table:(?:covered-)?table-cell>)", z[1] or "")][:6])
        return _raster(endung, zeilen)
    raise ValueError("keine Vorschau für diese Office-Datei")


# ---------------------------------------------------------------- CAD: mitgebrachte Bilder
_DWG_WAECHTER = bytes.fromhex("1F256D07D43628289D57CA3F9D44102B")


def _dwg_bild(d: bytes):
    """DWG ab R13: bei 0x0D steht, wo der Bildbereich liegt; dort Wächter, dann je Bild Art (2 = BMP ohne Kopf, 6 = PNG), Anfang, Länge."""
    if not d.startswith(b"AC10") or len(d) < 0x20:
        return None
    try:
        lage = struct.unpack_from("<I", d, 0x0D)[0]
        if d[lage:lage + 16] != _DWG_WAECHTER:
            return None
        bilder = [struct.unpack_from("<BII", d, lage + 21 + 9 * k) for k in range(min(d[lage + 20], 8))]
    except (struct.error, IndexError):
        return None
    for art, anfang, laenge in sorted(bilder, key=lambda b: {6: 0, 2: 1}.get(b[0], 9)):
        b = d[anfang:anfang + laenge]
        if not laenge or len(b) != laenge or art not in (2, 6):
            continue
        try:
            if art == 2:   # Dateikopf davorsetzen; die Farbtabelle ergibt sich aus Kopfgröße, Bittiefe und Farbzahl
                kopf, bits, farben = struct.unpack_from("<I", b, 0)[0], struct.unpack_from("<H", b, 14)[0], struct.unpack_from("<I", b, 32)[0]
                tabelle = (farben or (1 << bits if bits <= 8 else 0)) * 4
                b = b"BM" + struct.pack("<IHHI", 14 + len(b), 0, 0, 14 + kopf + tabelle) + b
            im = _bild(b)
        except Exception:   # noqa: BLE001 – beschädigtes Bild: das nächste versuchen
            continue
        if im is not None:
            return im
    return None


def _paket_bild(d: bytes):
    """DWF/DWFX und andere ZIP-Pakete: zuerst „thumb“/„preview“/„vorschau“ im Namen, sonst das größte Bild."""
    try:
        paket = zipfile.ZipFile(io.BytesIO(d))
    except zipfile.BadZipFile:
        return None
    teile = [i for i in paket.infolist() if re.search(r"\.(png|jpe?g|bmp)$", i.filename, re.I) and i.file_size < 20 * 1024 * 1024]
    teile.sort(key=lambda i: (not re.search(r"thumb|preview|vorschau", i.filename, re.I), -i.file_size))
    for i in teile[:5]:
        try:
            im = _bild(paket.read(i))
        except Exception:   # noqa: BLE001
            continue
        if im is not None:
            return im
    return None


def _eingebettet(d: bytes):
    """Das größte lesbare PNG oder JPEG irgendwo in der Datei (so legen viele CAD-Programme ihr Vorschaubild ab)."""
    stellen = []
    for m in re.finditer(rb"\x89PNG\r\n\x1a\n", d):
        e = d.find(b"IEND", m.start())
        if e > 0:
            stellen.append((m.start(), e + 8))
        if len(stellen) > 40:
            break
    for m in re.finditer(rb"\xff\xd8\xff[\xe0\xe1\xdb]", d):
        e = d.find(b"\xff\xd9", m.start() + 4)
        if e > 0:
            stellen.append((m.start(), e + 2))
        if len(stellen) > 80:
            break
    bestes = None
    for a, e in sorted(stellen, key=lambda s: s[0] - s[1])[:12]:
        try:
            im = _bild(d[a:e])
        except Exception:   # noqa: BLE001 – Bruchstück
            continue
        if im is not None and (bestes is None or im.size[0] * im.size[1] > bestes.size[0] * bestes.size[1]):
            bestes = im
    return bestes


# ---------------------------------------------------------------- CAD: DXF zeichnen
def _paare(text: str):
    z = text.splitlines()
    for i in range(0, len(z) - 1, 2):
        try:
            yield int(z[i].strip()), z[i + 1].strip()
        except ValueError:
            continue


def _dxf_lesen(text: str):
    """Abschnitte ENTITIES und BLOCKS → (Objekte, Blöcke); ein Objekt = (Art, {Gruppencode: [Werte]})."""
    objekte: list = []
    bloecke: dict[str, list] = {}
    abschnitt, aktuell, ziel, block, kommt_name = "", None, None, None, False
    for code, wert in _paare(text):
        if code == 0:
            if aktuell is not None and ziel is not None:
                ziel.append(aktuell)
            aktuell = None
            if wert == "SECTION":
                kommt_name = True
            elif wert == "ENDSEC":
                abschnitt, ziel = "", None
            elif abschnitt == "BLOCKS" and wert == "BLOCK":
                block, aktuell, ziel = [], ("BLOCK", {}), None
            elif abschnitt == "BLOCKS" and wert == "ENDBLK":
                block, ziel = None, None
            elif abschnitt == "ENTITIES" or (abschnitt == "BLOCKS" and block is not None):
                aktuell, ziel = (wert, {}), (objekte if abschnitt == "ENTITIES" else block)
            continue
        if kommt_name and code == 2:
            abschnitt, kommt_name = wert, False
        elif aktuell is not None:
            if aktuell[0] == "BLOCK" and code == 2 and block is not None:
                bloecke[wert], ziel, aktuell = block, block, None
            else:
                aktuell[1].setdefault(code, []).append(wert)
    if aktuell is not None and ziel is not None:
        ziel.append(aktuell)
    return objekte, bloecke


def _zahl(o: dict, code: int, i: int = 0, sonst: float = 0.0) -> float:
    try:
        return float(o.get(code, [])[i])
    except (IndexError, ValueError):
        return sonst


def _linien(objekte, bloecke, lage, tiefe=0, aus=None):
    """Alle Objekte als Linienzüge in Weltkoordinaten; lage = (dx, dy, sx, sy, Winkel) des Blocks."""
    aus = [] if aus is None else aus
    dx, dy, sx, sy, w = lage
    c, s = math.cos(w), math.sin(w)
    welt = lambda x, y: (dx + x * sx * c - y * sy * s, dy + x * sx * s + y * sy * c)   # noqa: E731
    zug = None
    for art, o in objekte:
        if len(aus) > 60000:
            break
        if art == "LINE":
            aus.append([welt(_zahl(o, 10), _zahl(o, 20)), welt(_zahl(o, 11), _zahl(o, 21))])
        elif art == "LWPOLYLINE":
            p = [welt(_zahl(o, 10, i), _zahl(o, 20, i)) for i in range(min(len(o.get(10, [])), len(o.get(20, []))))]
            if p and int(_zahl(o, 70)) & 1:
                p.append(p[0])
            if len(p) > 1:
                aus.append(p)
        elif art == "POLYLINE":
            zug = ([], int(_zahl(o, 70)) & 1)
        elif art == "VERTEX" and zug is not None:
            zug[0].append(welt(_zahl(o, 10), _zahl(o, 20)))
        elif art == "SEQEND" and zug is not None:
            p = zug[0] + (zug[0][:1] if zug[1] else [])
            if len(p) > 1:
                aus.append(p)
            zug = None
        elif art in ("CIRCLE", "ARC"):
            mx, my, r = _zahl(o, 10), _zahl(o, 20), _zahl(o, 40)
            a0, a1 = (math.radians(_zahl(o, 50)), math.radians(_zahl(o, 51))) if art == "ARC" else (0.0, 2 * math.pi)
            if a1 <= a0:
                a1 += 2 * math.pi
            n = max(8, min(64, int((a1 - a0) * 10)))
            aus.append([welt(mx + r * math.cos(a0 + (a1 - a0) * k / n), my + r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)])
        elif art == "INSERT" and tiefe < 4:
            b = bloecke.get((o.get(2) or [""])[0])
            if b:
                bx, by = welt(_zahl(o, 10), _zahl(o, 20))
                _linien(b, bloecke, (bx, by, sx * _zahl(o, 41, sonst=1.0), sy * _zahl(o, 42, sonst=1.0), w + math.radians(_zahl(o, 50))), tiefe + 1, aus)
    return aus


def dxf_bild(daten: bytes, groesse: int = 640):
    if daten.startswith(b"AutoCAD Binary DXF"):
        raise ValueError("Binär-DXF wird nicht gezeichnet")
    try:
        text = daten.decode("utf-8")
    except UnicodeDecodeError:
        text = daten.decode("cp1252", "replace")   # ältere DXF in der Windows-Codepage
    linien = _linien(*_dxf_lesen(text), (0.0, 0.0, 1.0, 1.0, 0.0))
    punkte = [p for li in linien for p in li if math.isfinite(p[0]) and math.isfinite(p[1])]
    if len(punkte) < 2:
        raise ValueError("keine Zeichnung in der DXF-Datei")
    xs, ys = sorted(p[0] for p in punkte), sorted(p[1] for p in punkte)
    anteil = lambda l, a: l[min(len(l) - 1, max(0, int(len(l) * a)))]   # noqa: E731 – weit entfernte Einzelteile abschneiden
    x0, x1, y0, y1 = anteil(xs, .005), anteil(xs, .995), anteil(ys, .005), anteil(ys, .995)
    if x1 - x0 <= 0 or y1 - y0 <= 0:
        x0, x1, y0, y1 = xs[0], xs[-1] or 1, ys[0], ys[-1] or 1
    rand = 12
    m = (groesse - 2 * rand) / max(x1 - x0, y1 - y0, 1e-9)
    b, h = int((x1 - x0) * m) + 2 * rand, int((y1 - y0) * m) + 2 * rand
    im = Image.new("RGB", (max(b, 64), max(h, 64)), "white")
    d = ImageDraw.Draw(im)
    for li in linien:
        d.line([(rand + (x - x0) * m, h - rand - (y - y0) * m) for x, y in li], fill=(30, 30, 30), width=1)
    return im


def cad_bild(daten: bytes, endung: str):
    if endung == "dxf":
        return dxf_bild(daten)
    im = _dwg_bild(daten) if endung == "dwg" else None
    if im is None and daten[:2] == b"PK":
        im = _paket_bild(daten)
    if im is None:
        im = _eingebettet(daten)
    if im is None:
        raise ValueError("kein Vorschaubild in der CAD-Datei")
    return im
