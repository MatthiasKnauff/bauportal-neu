"""Dateidienst des Bauportals.

Liest die Ablage auf dem Dateiserver über SMB und legt neue Dateien dort ab (nie über eine vorhandene). Der Dienst merkt sich nichts: Das Bauportal schickt bei jedem
Aufruf die Zugangsdaten mit (dort liegen sie verschlüsselt) und einen Pfad innerhalb der Freigabe.
Erreichbar ist der Dienst nur im Docker-Netz und nur mit dem gemeinsamen Schlüssel.
"""
import base64
import secrets
import binascii
import datetime
import hashlib
import io
import os
import re
import threading
import weakref

import smbclient
import smbclient.path
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel
from smbprotocol.exceptions import SMBException, SMBOSError
import office_cad   # Vorschaubilder für Office und CAD

SCHLUESSEL = os.environ.get("DIENST_SCHLUESSEL", "")
app = FastAPI(title="Bauportal Dateidienst", docs_url=None, redoc_url=None)


class Zugang(BaseModel):
    freigabe: str          # \\server\freigabe oder //server/freigabe, auch mit Unterordner
    benutzer: str = ""
    kennwort: str = ""
    domaene: str = ""


class Anfrage(BaseModel):
    zugang: Zugang
    pfad: str = ""


class Ablegen(Anfrage):
    """pfad = Ordner innerhalb der Freigabe, name = Dateiname, inhalt = Datei als Base64.
    papierkorb = Ordner innerhalb der Freigabe: gibt es den Namen schon, wandert die alte Datei dorthin und die neue ersetzt sie."""
    name: str
    inhalt: str
    papierkorb: str | None = None


class Fehler(Exception):
    def __init__(self, text: str, status: int = 400):
        self.text, self.status = text, status


@app.exception_handler(Fehler)
async def _fehler(_req, e: Fehler):
    return JSONResponse({"fehler": e.text}, status_code=e.status)


_sperre = threading.Lock()
_angemeldet: dict[tuple[str, int], tuple[str, str]] = {}


def _ziel(z: Zugang) -> tuple[dict, str]:
    """Zerlegt die Freigabe in Verbindung (Server, Port, Anmeldung) und UNC-Wurzel.
    Die Anmeldung geht bei jedem Zugriff mit – so meldet smbclient sich von selbst neu an, wenn der Dateiserver
    die Verbindung getrennt hat (Neustart, Leerlauf). Ohne sie versuchte es das ohne Kennwort und scheiterte."""
    m = re.fullmatch(r"[\\/]{2}([^\\/:]+)(?::(\d+))?[\\/]+(.+?)[\\/]*", z.freigabe.strip())
    if not m:
        raise Fehler(r"Die Freigabe muss so aussehen: \\server\freigabe")
    server, port, rest = m.group(1), int(m.group(2) or 445), re.sub(r"[\\/]+", r"\\", m.group(3))
    name = f"{z.domaene}\\{z.benutzer}" if z.domaene else z.benutzer
    with _sperre:
        if _angemeldet.get((server, port)) not in (None, (name, z.kennwort)):
            # andere Zugangsdaten als zuletzt: die alte Sitzung schließen, sonst bliebe sie mit den alten Daten bestehen
            try:
                smbclient.delete_session(server, port=port)
            except Exception:
                pass
        _angemeldet[(server, port)] = (name, z.kennwort)
    v = {"port": port, "username": name or None, "password": z.kennwort or None, "connection_timeout": 10}
    _credits(smbclient.register_session(server, **v))
    return v, f"\\\\{server}\\{rest}"


# SMB-Flusskontrolle: Jede Anfrage verbraucht „Credits“, die der Dateiserver gewährt. smbprotocol bittet bei jeder Anfrage nur um so
# viele, wie sie verbraucht – das Fenster bleibt so groß wie beim Anmelden gewährt, bei manchen Servern genau 1. Der Dienst beantwortet
# Anfragen aber gleichzeitig (Ordnerbaum, Vorschaubilder, Ablegen) über dieselbe Verbindung; dann scheiterte die zweite mit „Request
# requires 1 credits but only 0 credits are available“. Wie übliche SMB-Clients bittet der Dienst darum einmal je Verbindung um einen Vorrat.
CREDITS = 128
_aufgestockt: "weakref.WeakSet" = weakref.WeakSet()


def _credits(sitzung) -> None:
    verbindung = sitzung.connection
    with _sperre:
        if verbindung in _aufgestockt:
            return
        verbindung.echo(sid=sitzung.session_id, timeout=10, credit_request=CREDITS)
        _aufgestockt.add(verbindung)


def _pfad(wurzel: str, pfad: str) -> str:
    teile = [t for t in re.split(r"[\\/]+", pfad) if t]
    if any(t in (".", "..") or re.search(r'[<>:"|?*\x00-\x1f]', t) for t in teile):
        raise Fehler("Ungültiger Pfad")
    return "\\".join([wurzel, *teile])


def _deute(e: Exception) -> Fehler:
    text = str(e)
    if isinstance(e, SMBOSError):
        if e.errno == 2 or "NOT_FOUND" in text or "NO_SUCH_FILE" in text:
            return Fehler("Den Ordner oder die Datei gibt es auf dem Dateiserver nicht", 404)
        if e.errno == 13 or "ACCESS_DENIED" in text:
            return Fehler("Der Dateiserver verweigert den Zugriff auf diesen Ordner", 403)
    if "LOGON_FAILURE" in text or "ACCOUNT" in text or "WRONG_PASSWORD" in text:
        return Fehler("Der Dateiserver hat die Anmeldung abgelehnt – Benutzer oder Kennwort stimmen nicht", 401)
    if "BAD_NETWORK_NAME" in text:
        return Fehler("Diese Freigabe gibt es auf dem Dateiserver nicht", 404)
    if isinstance(e, (OSError, TimeoutError, ValueError)) and not isinstance(e, SMBException):
        return Fehler(f"Der Dateiserver ist nicht erreichbar ({text[:120]})", 502)
    return Fehler(f"Fehler vom Dateiserver: {text[:200]}", 502)


def _pruefe(schluessel: str | None) -> None:
    if not SCHLUESSEL or schluessel != SCHLUESSEL:
        raise HTTPException(status_code=403)


def _zeit(sekunden: float) -> str:
    return datetime.datetime.fromtimestamp(sekunden, datetime.timezone.utc).isoformat(timespec="seconds")


@app.get("/health")
def health():
    return {"status": "ok", "version": os.environ.get("APP_VERSION", "dev")}


# VPN-Tunnel zum Büro (08.12.2026): läuft das Bauportal außer Haus, schreibt der Dienst „tunnel“ (gleiches Netz wie dieser Dienst)
# seinen Stand nach /tunnel/stand.json. Hier dazu: ist der Dateiserver (DATEISERVER_IP, Port 445) gerade erreichbar?
TUNNEL_STAND = os.environ.get("TUNNEL_STAND", "/tunnel/stand.json")


@app.post("/tunnel")
def tunnel(x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    import json
    import socket
    try:
        with open(TUNNEL_STAND, encoding="utf-8") as f:
            st = json.load(f)
    except (OSError, ValueError):
        return {"an": False}
    if not st.get("an"):
        return {"an": False}
    ip, erreichbar = os.environ.get("DATEISERVER_IP", ""), False
    if ip:
        try:
            socket.create_connection((ip, 445), timeout=3).close()
            erreichbar = True
        except OSError:
            erreichbar = False
    return {"an": True, "endpunkt": st.get("endpunkt", ""), "handshake": int(st.get("handshake") or 0),
            "jetzt": int(datetime.datetime.now().timestamp()), "dateiserver": ip, "erreichbar": erreichbar}


_UNSICHTBAR = ("Thumbs.db", "desktop.ini")


@app.post("/liste")
def liste(a: Anfrage, x_schluessel: str | None = Header(default=None)):
    """Inhalt eines Ordners. kennung = Dateikennung des Dateiservers: bleibt beim Umbenennen und Verschieben gleich."""
    _pruefe(x_schluessel)
    try:
        v, wurzel = _ziel(a.zugang)
        eintraege = []
        for e in smbclient.scandir(_pfad(wurzel, a.pfad), **v):
            if e.name.startswith(("~$", ".")) or e.name in _UNSICHTBAR:
                continue
            i = e.smb_info   # kommt mit der Ordnerliste – keine weitere Anfrage je Datei
            ordner = bool(i.file_attributes & 0x10)
            eintraege.append({"name": e.name, "ordner": ordner, "groesse": 0 if ordner else i.end_of_file,
                              "geaendert": i.last_write_time.isoformat(timespec="seconds"), "kennung": str(i.file_id or "")})
        eintraege.sort(key=lambda x: (not x["ordner"], x["name"].lower()))
        return {"eintraege": eintraege}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001 – jede Störung wird in eine verständliche Meldung übersetzt
        raise _deute(e) from e


@app.post("/alle")
def alle(a: Anfrage, x_schluessel: str | None = Header(default=None)):
    """Alle Dateien unter einem Ordner, mit Unterordnern (Pfad relativ dazu, Größe, Änderung, Erstellung) – höchstens 20 000;
    darüber steht „abgeschnitten“. Eine Ordnerliste je Ordner, keine Anfrage je Datei. ordnerzeit: jüngeres aus Änderung und
    Erstellung je Unterordner (für den Zeitraum in „Ablage aufräumen“)."""
    _pruefe(x_schluessel)
    try:
        v, wurzel = _ziel(a.zugang)
        dateien, ordner, ordnerzeit, offen, abgeschnitten = [], [], {}, [""], False
        while offen and not abgeschnitten:
            rel = offen.pop()
            for e in smbclient.scandir(_pfad(wurzel, "/".join(t for t in (a.pfad, rel) if t)), **v):
                if e.name.startswith(("~$", ".")) or e.name in _UNSICHTBAR:
                    continue
                i, pfad = e.smb_info, f"{rel}/{e.name}" if rel else e.name
                if i.file_attributes & 0x10:
                    offen.append(pfad)
                    ordner.append(pfad)   # auch leere Ordner (Ordnerbaum in „Alle Dateien“)
                    ordnerzeit[pfad] = max(i.last_write_time, i.creation_time).isoformat(timespec="seconds")
                elif len(dateien) >= 20000:
                    abgeschnitten = True
                    break
                else:
                    dateien.append({"pfad": pfad, "groesse": i.end_of_file, "geaendert": i.last_write_time.isoformat(timespec="seconds"),
                                    "erstellt": i.creation_time.isoformat(timespec="seconds")})
        return {"dateien": dateien, "ordner": ordner, "ordnerzeit": ordnerzeit, "abgeschnitten": abgeschnitten}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


class Pruefsummen(Anfrage):
    """pfad = Ordner (z. B. der Projektordner), pfade = Dateien darunter (relativ)."""
    pfade: list[str]


@app.post("/pruefsummen")
def pruefsummen(a: Pruefsummen, x_schluessel: str | None = Header(default=None)):
    """SHA-256 je Datei (Dubletten-Schutz, 02.12.2026) – nur lesen. Eine Datei, die gerade fehlt oder gesperrt ist,
    steht nicht im Ergebnis; höchstens 200 Dateien je Anfrage."""
    _pruefe(x_schluessel)
    if len(a.pfade) > 200:
        raise Fehler("Höchstens 200 Dateien je Anfrage")
    try:
        v, wurzel = _ziel(a.zugang)
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e
    summen = {}
    for rel in a.pfade:
        try:
            h = hashlib.sha256()
            with smbclient.open_file(_pfad(wurzel, "/".join(t for t in (a.pfad, rel) if t)), mode="rb", share_access="rwd", **v) as f:
                while True:
                    teil = f.read(1024 * 1024)
                    if not teil:
                        break
                    h.update(teil)
            summen[rel] = h.hexdigest()
        except Exception:  # noqa: BLE001 – fehlt oder gesperrt: beim nächsten Abgleich wieder
            continue
    return {"summen": summen}


class Texte(Anfrage):
    """pfad = Ordner, pfade = Dateien darunter (relativ) – höchstens 50 je Anfrage."""
    pfade: list[str]


_TEXT_ARTEN = {"pdf", "docx", "xlsx", "eml", "txt"}
_TEXT_ZEICHEN = 6000   # je Datei: reicht für Kopf, Betreff und Projektangaben


def _inhaltstext(daten: bytes, endung: str) -> str:
    """Text einer Datei ohne Texterkennung (Entscheidung 07.12.2026, tiefe Suche in „Ablage aufräumen“): PDF mit Textebene
    (erste 5 Seiten), Word, Excel, Mail, Text. Scans ohne Textebene bleiben leer."""
    if endung == "pdf":
        import pypdfium2 as pdfium
        with _PDFIUM:
            pdf = pdfium.PdfDocument(daten)
            try:
                return "\n".join(pdf[i].get_textpage().get_text_range() for i in range(min(5, len(pdf))))
            finally:
                pdf.close()
    if endung == "docx":
        import zipfile
        with zipfile.ZipFile(io.BytesIO(daten)) as z:
            xml = z.read("word/document.xml").decode("utf-8", "replace")
        return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", xml.replace("</w:p>", "\n")))
    if endung == "xlsx":
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(daten), read_only=True, data_only=True)
        teile: list[str] = []
        try:
            for ws in wb.worksheets[:3]:
                for zeile in ws.iter_rows(max_row=200, values_only=True):
                    teile.extend(str(v) for v in zeile if v not in (None, ""))
                    if sum(len(t) for t in teile) > _TEXT_ZEICHEN:
                        return " ".join(teile)
        finally:
            wb.close()
        return " ".join(teile)
    if endung == "eml":
        import email
        from email import policy
        m = email.message_from_bytes(daten, policy=policy.default)
        teil = m.get_body(preferencelist=("plain", "html"))
        rumpf = teil.get_content() if teil else ""
        return f"{m.get('subject', '')}\n{re.sub(r'<[^>]+>', ' ', rumpf)}"
    return daten.decode("utf-8", "replace")


@app.post("/texte")
def texte(a: Texte, x_schluessel: str | None = Header(default=None)):
    """Text je Datei für die tiefe Suche – nur lesen. Was fehlt, gesperrt, zu groß (über 30 MB) oder nicht lesbar ist,
    steht nicht im Ergebnis."""
    _pruefe(x_schluessel)
    if len(a.pfade) > 50:
        raise Fehler("Höchstens 50 Dateien je Anfrage")
    try:
        v, wurzel = _ziel(a.zugang)
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e
    aus = {}
    for rel in a.pfade:
        endung = rel.rsplit(".", 1)[-1].lower() if "." in rel else ""
        if endung not in _TEXT_ARTEN:
            continue
        try:
            pfad = _pfad(wurzel, "/".join(t for t in (a.pfad, rel) if t))
            if smbclient.stat(pfad, **v).st_size > 30 * 1024 * 1024:
                continue
            with smbclient.open_file(pfad, mode="rb", share_access="rwd", **v) as f:
                aus[rel] = _inhaltstext(f.read(), endung)[:_TEXT_ZEICHEN]
        except Exception:  # noqa: BLE001 – fehlt, gesperrt oder kaputt: diese Datei ohne Text
            continue
    return {"texte": aus}


@app.post("/datei")
def datei(a: Anfrage, x_schluessel: str | None = Header(default=None)):
    """Inhalt einer Datei, stückweise durchgereicht."""
    _pruefe(x_schluessel)
    try:
        v, wurzel = _ziel(a.zugang)
        pfad = _pfad(wurzel, a.pfad)
        s = smbclient.stat(pfad, **v)
        f = smbclient.open_file(pfad, mode="rb", share_access="rwd", **v)
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e

    def stuecke():
        try:
            while True:
                teil = f.read(1024 * 1024)
                if not teil:
                    break
                yield teil
        finally:
            f.close()

    return StreamingResponse(stuecke(), media_type="application/octet-stream",
                             headers={"Content-Length": str(s.st_size), "X-Geaendert": _zeit(s.st_mtime)})


# ---------- Angaben aus einer Datei (wie bisher in „Alle Dateien“ → Details) ----------
INFO_GRENZE = 60 * 1024 * 1024
_PAPIER = [("A0", 841, 1189), ("A1", 594, 841), ("A2", 420, 594), ("A3", 297, 420), ("A4", 210, 297), ("A5", 148, 210)]


def _papier(b_pt: float, h_pt: float) -> str:
    """Seitengröße in Punkt → „A1 quer“, sonst die Maße in mm."""
    b, h = b_pt * 25.4 / 72, h_pt * 25.4 / 72
    k, l = sorted((b, h))
    for n, x, y in _PAPIER:
        if abs(k - x) <= 6 and abs(l - y) <= 6:
            return f"{n} {'quer' if b > h else 'hoch'}"
    return f"{round(b)} × {round(h)} mm"


def _bruch(x) -> float | None:
    try:
        return float(x)
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def _exif_datum(t) -> str:
    t = str(t or "").strip()
    m = re.match(r"(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)", t)
    return f"{m[3]}.{m[2]}.{m[1]} {m[4]}:{m[5]}" if m else ""


def _foto_info(daten: bytes):
    from PIL import Image
    bild = Image.open(io.BytesIO(daten))
    ex = bild.getexif()
    sub = ex.get_ifd(0x8769) if ex else {}
    gps = ex.get_ifd(0x8825) if ex else {}
    marke, modell = str(ex.get(271) or "").strip(), str(ex.get(272) or "").strip()
    belichtung = []
    if _bruch(sub.get(33437)):
        belichtung.append(f"f/{_bruch(sub.get(33437)):.1f}".replace(".", ","))
    if _bruch(sub.get(33434)):
        z = _bruch(sub.get(33434))
        belichtung.append(f"1/{round(1 / z)} s" if z < 1 else f"{z:g} s")
    if sub.get(34855):
        belichtung.append(f"ISO {sub.get(34855)}")
    b, h = bild.size
    A = [["Aufgenommen", _exif_datum(sub.get(36867) or ex.get(306))],
         ["Kamera", " ".join(x for x in (marke, modell) if x) if not modell.startswith(marke or "#") else modell],
         ["Brennweite", f"{_bruch(sub.get(37386)):g} mm".replace(".", ",") if _bruch(sub.get(37386)) else ""],
         ["Belichtung", " · ".join(belichtung)],
         ["Bildgröße", f"{b} × {h} Pixel"], ["Ausrichtung", "quer" if b > h else "hoch" if h > b else "quadratisch"]]
    lage = None
    try:
        def grad(w, ref):
            v = float(w[0]) + float(w[1]) / 60 + float(w[2]) / 3600
            return -v if ref in ("S", "W") else v
        if gps.get(2) and gps.get(4):
            lage = [round(grad(gps[2], gps.get(1)), 6), round(grad(gps[4], gps.get(3)), 6)]
    except (TypeError, ValueError, ZeroDivisionError, IndexError):
        lage = None
    return [["Aufnahme", [x for x in A if x[1]]]], lage


def _pdf_info(daten: bytes):
    from pypdf import PdfReader
    r = PdfReader(io.BytesIO(daten))
    formate = []
    for seite in r.pages[:200]:
        f = _papier(float(seite.mediabox.width), float(seite.mediabox.height))
        if f not in formate:
            formate.append(f)
    m = r.metadata or {}
    erstellt = re.sub(r"^D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2}).*", r"\3.\2.\1 \4:\5", str(m.get("/CreationDate") or ""))
    A = [["Seiten", str(len(r.pages))], ["Format", ", ".join(formate[:4]) + (" …" if len(formate) > 4 else "")],
         ["Titel", str(m.get("/Title") or "").strip()], ["Verfasser", re.sub(r"^\(?anonymous\)?$", "", str(m.get("/Author") or "").strip())],
         ["Erstellt mit", str(m.get("/Creator") or m.get("/Producer") or "").strip()[:60]],
         ["Erstellt am", erstellt if re.match(r"\d\d\.\d\d\.\d{4}", erstellt) else ""], ["Geschützt", "ja" if r.is_encrypted else ""]]
    return [["PDF", [x for x in A if x[1]]]], None


def _mail_lesen(daten: bytes) -> dict:
    """Eine gespeicherte Mail (.eml) wie im Postfach: Kopf, Text, HTML, eingebettete Bilder (cid, bis 8 MB) und Anhänge – nur lesen."""
    import email
    import email.utils
    from email import policy
    m = email.message_from_bytes(daten, policy=policy.default)
    text_teil, html_teil = m.get_body(preferencelist=("plain",)), m.get_body(preferencelist=("html",))
    bilder, anhaenge, summe = [], [], 0
    for t in m.walk():
        if t.is_multipart() or t in (text_teil, html_teil):
            continue
        cid = (t.get("Content-ID") or "").strip("<> ")
        roh = t.get_payload(decode=True) or b""
        if cid and t.get_content_maintype() == "image" and summe + len(roh) <= 8 * 1024 * 1024:
            summe += len(roh)
            bilder.append({"cid": cid, "typ": t.get_content_type(), "daten": base64.b64encode(roh).decode()})
        elif t.get_filename() or t.get_content_disposition() == "attachment":
            anhaenge.append({"name": t.get_filename() or "Anhang", "groesse": len(roh)})
    lies = lambda t: t.get_content() if t is not None else ""   # noqa: E731
    datum = ""
    try:
        datum = email.utils.parsedate_to_datetime(str(m.get("date"))).isoformat()
    except Exception:  # noqa: BLE001 – ohne lesbares Datum
        pass
    return {"von": str(m.get("from") or ""), "an": str(m.get("to") or ""), "cc": str(m.get("cc") or ""), "betreff": str(m.get("subject") or ""),
            "datum": datum, "text": lies(text_teil), "html": lies(html_teil), "bilder": bilder, "anhaenge": anhaenge}


def _mail_info(daten: bytes):
    m = _mail_lesen(daten)
    A = [["Von", m["von"]], ["An", m["an"]], ["Cc", m["cc"]], ["Betreff", m["betreff"]],
         ["Anhänge", ", ".join(a["name"] for a in m["anhaenge"])]]
    return [["E-Mail", [x for x in A if x[1]]]], None


def _office_info(daten: bytes):
    import zipfile
    z = zipfile.ZipFile(io.BytesIO(daten))
    teil = lambda n: z.read(n).decode("utf-8", "replace") if n in z.namelist() else ""   # noqa: E731
    core, app_, meta = teil("docProps/core.xml"), teil("docProps/app.xml"), teil("meta.xml")
    tag = lambda x, n: (re.search(rf"<{n}[^>]*>([^<]*)</{n}>", x) or [None, ""])[1].strip()   # noqa: E731
    geaendert = tag(core, "dcterms:modified") or tag(meta, "dc:date")
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)", geaendert)
    blaetter = len([n for n in z.namelist() if n.startswith("xl/worksheets/sheet")])
    A = [["Titel", tag(core, "dc:title") or tag(meta, "dc:title")], ["Verfasser:in", tag(core, "dc:creator") or tag(meta, "meta:initial-creator")],
         ["Zuletzt geändert von", tag(core, "cp:lastModifiedBy") or tag(meta, "dc:creator")],
         ["Geändert am", f"{m[3]}.{m[2]}.{m[1]} {m[4]}:{m[5]}" if m else ""],
         ["Seiten", tag(app_, "Pages")], ["Folien", tag(app_, "Slides")], ["Tabellenblätter", str(blaetter) if blaetter else ""],
         ["Programm", (tag(app_, "Application") or tag(meta, "meta:generator"))[:60]]]
    return [["Dokument", [x for x in A if x[1]]]], None


@app.post("/mail")
def mail(a: Anfrage, x_schluessel: str | None = Header(default=None)):
    """Eine gespeicherte Mail (.eml) zum Ansehen – nur lesen, bis 60 MB."""
    _pruefe(x_schluessel)
    try:
        v, wurzel = _ziel(a.zugang)
        pfad = _pfad(wurzel, a.pfad)
        if smbclient.stat(pfad, **v).st_size > INFO_GRENZE:
            raise Fehler("Die Mail ist zu groß zum Ansehen – bitte herunterladen")
        with smbclient.open_file(pfad, mode="rb", share_access="rwd", **v) as f:
            daten = f.read()
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e
    return _mail_lesen(daten)


@app.post("/info")
def info(a: Anfrage, x_schluessel: str | None = Header(default=None)):
    """Was in einer Datei steht: Fotos (Aufnahme, Kamera, Belichtung, Ort), PDFs (Seiten, Format, Verfasser), Office (Titel, Verfasser:in,
    Seiten …). Gelesen wird nur bis 60 MB; unbekannte Arten liefern nichts."""
    _pruefe(x_schluessel)
    endung = a.pfad.rsplit(".", 1)[-1].lower() if "." in a.pfad else ""
    lesen = _foto_info if endung in {"jpg", "jpeg", "tif", "tiff", "heic", "png", "webp"} else _pdf_info if endung == "pdf" \
        else _office_info if endung in {"docx", "xlsx", "pptx", "odt", "ods", "odp"} else _mail_info if endung == "eml" else None
    if not lesen:
        return {"gruppen": [], "gps": None}
    try:
        v, wurzel = _ziel(a.zugang)
        pfad = _pfad(wurzel, a.pfad)
        if smbclient.stat(pfad, **v).st_size > INFO_GRENZE:
            return {"gruppen": [], "gps": None}
        with smbclient.open_file(pfad, mode="rb", share_access="rwd", **v) as f:
            daten = f.read()
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e
    try:
        gruppen, lage = lesen(daten)
    except Exception as e:  # noqa: BLE001 – kaputte oder fremde Datei: keine Angaben, kein Fehler
        return {"gruppen": [], "gps": None, "fehler": (str(e) or e.__class__.__name__)[:120]}
    return {"gruppen": [g for g in gruppen if g[1]], "gps": lage}


class Vorschau(Anfrage):
    breite: int = 320


VORSCHAU_GRENZE = 150 * 1024 * 1024   # größere Dateien bekommen kein Vorschaubild
# pdfium (pypdfium2) ist nicht threadsicher: gleichzeitige Aufrufe aus mehreren Anfragen (z. B. vier Vorschaubilder auf einmal) brachten den
# Dienst mit „double free“ zum Absturz (18.12.2026). Jeder Aufruf an pdfium läuft deshalb unter dieser einen Sperre – die Texterkennung
# (tesseract) dazwischen nicht, sie braucht pdfium nicht.
_PDFIUM = threading.RLock()

_BILDER = {"jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff"}


def vorschaubild(daten: bytes, endung: str, breite: int) -> bytes:
    """Vorschaubild (JPEG) aus einer Datei: Bilder verkleinert (Ausrichtung nach EXIF), PDF die erste Seite, Office und CAD wie bisher (office_cad.py).
    Nur das Vorschaubild geht zurück – das Original bleibt auf dem Dateiserver."""
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 120_000_000   # größere gelten als Angriff (Dekompressionsbombe) und werden abgelehnt
    breite = max(64, min(1024, breite))
    if endung == "pdf":
        import pypdfium2 as pdfium
        with _PDFIUM:
            pdf = pdfium.PdfDocument(daten)
            try:
                seite = pdf[0]
                b, _h = seite.get_size()
                bild = seite.render(scale=min(4.0, breite / max(1.0, b))).to_pil()
            finally:
                pdf.close()
    elif endung in _BILDER:
        bild = Image.open(io.BytesIO(daten))
        bild.draft("RGB", (breite, breite * 4))   # JPEG gleich verkleinert dekodieren
        bild = ImageOps.exif_transpose(bild)
    elif endung in office_cad.OFFICE:
        bild = office_cad.office_bild(daten, endung)
    elif endung in office_cad.CAD:
        bild = office_cad.cad_bild(daten, endung)
    else:
        raise Fehler("Für diese Dateiart gibt es kein Vorschaubild", 415)
    if bild.mode not in ("RGB", "L"):
        grund = Image.new("RGB", bild.size, "white")
        grund.paste(bild.convert("RGBA"), mask=bild.convert("RGBA").getchannel("A"))
        bild = grund
    bild.thumbnail((breite, breite * 4))
    aus = io.BytesIO()
    bild.convert("RGB").save(aus, "JPEG", quality=80, optimize=True)
    return aus.getvalue()


@app.post("/vorschau")
def vorschau(a: Vorschau, x_schluessel: str | None = Header(default=None)):
    """Vorschaubild einer Datei der Ablage (JPEG)."""
    _pruefe(x_schluessel)
    endung = a.pfad.rsplit(".", 1)[-1].lower() if "." in a.pfad else ""
    if endung != "pdf" and endung not in _BILDER | office_cad.OFFICE | office_cad.CAD:
        raise Fehler("Für diese Dateiart gibt es kein Vorschaubild", 415)
    try:
        v, wurzel = _ziel(a.zugang)
        pfad = _pfad(wurzel, a.pfad)
        if smbclient.stat(pfad, **v).st_size > VORSCHAU_GRENZE:
            raise Fehler("Die Datei ist für ein Vorschaubild zu groß", 413)
        with smbclient.open_file(pfad, mode="rb", share_access="rwd", **v) as f:
            daten = f.read()
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e
    try:
        bild = vorschaubild(daten, endung, a.breite)
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001 – kaputte oder verschlüsselte Datei, Dekompressionsbombe
        raise Fehler(f"Vorschaubild nicht möglich ({type(e).__name__})", 422) from e
    return Response(bild, media_type="image/jpeg")


class Lesen(BaseModel):
    """name = Dateiname (für die Art), inhalt = Datei als Base64."""
    name: str
    inhalt: str


LESEN_GRENZE = 40 * 1024 * 1024
OCR_SEITEN = 20


def _ocr(bild) -> str:
    """Texterkennung (Tesseract) für ein Bild als Text – im eigenen Prozess, nichts verlässt den Dienst; Kontrast ausgeglichen wie bisher."""
    from PIL import ImageOps
    o = io.BytesIO()
    ImageOps.autocontrast(bild.convert("L"), cutoff=1).save(o, "PNG")
    return _tess(o.getvalue(), "3", tsv=False)


def text_lesen(daten: bytes, endung: str) -> tuple[list[str], bool]:
    """Text je Seite: PDF mit Textebene direkt, Scans (Seite fast ohne Text) und Bilder über die Texterkennung."""
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 120_000_000
    if endung == "pdf":
        import pypdfium2 as pdfium
        with _PDFIUM:
            pdf = pdfium.PdfDocument(daten)
            anzahl = len(pdf)
        seiten, ocr = [], False
        try:
            for i in range(anzahl):
                with _PDFIUM:
                    seite = pdf[i]
                    t = seite.get_textpage().get_text_range()
                    scan = (len(t.strip()) < 40 or _salat(t.split())) and i < OCR_SEITEN   # Scan: keine Textebene oder nur Salat vom Kopierer
                    if scan:
                        b, _h = seite.get_size()
                        bild = seite.render(scale=min(300 / 72, 2500 / max(1.0, b))).to_pil()
                if scan:
                    t, ocr = _ocr(bild), True
                seiten.append(t)
        finally:
            with _PDFIUM:
                pdf.close()
        return seiten, ocr
    if endung in _BILDER:
        bild = ImageOps.exif_transpose(Image.open(io.BytesIO(daten)))
        return [_ocr(bild)], True
    raise Fehler("Lesen geht bei PDF und Bildern (Scan, Foto)", 415)


@app.post("/lesen")
def lesen(a: Lesen, x_schluessel: str | None = Header(default=None)):
    """Text und Vorschaubild einer hochgeladenen Datei (PDF, Scan, Foto) – zum Erkennen, was sie ist. Gespeichert wird hier nichts."""
    _pruefe(x_schluessel)
    try:
        daten = base64.b64decode(a.inhalt, validate=True)
    except (binascii.Error, ValueError):
        raise Fehler("Der Inhalt der Datei ist nicht lesbar") from None
    if len(daten) > LESEN_GRENZE:
        raise Fehler("Die Datei ist größer als 40 MB", 413)
    endung = a.name.rsplit(".", 1)[-1].lower() if "." in a.name else ""
    try:
        seiten, ocr = text_lesen(daten, endung)
        bild = vorschaubild(daten, endung, 600)
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001 – kaputte oder verschlüsselte Datei
        raise Fehler(f"Die Datei lässt sich nicht lesen ({type(e).__name__})", 422) from e
    return {"seiten": seiten, "ocr": ocr, "vorschau": base64.b64encode(bild).decode()}


# ---------- Wörter mit Stelle (LV oder Angebot aus einer Datei): je Seite ein Bild und die Wörter mit ihrem Rahmen ----------
SEITEN_GRENZE = 80
_WORT_LUECKE = re.compile(r"\s")


def _pdf_woerter(seite) -> list[list]:
    """Wörter einer PDF-Seite mit Textebene: Rahmen in Anteilen der Seite (0…1, oben links), aus den Zeichenrahmen."""
    b, h = seite.get_size()
    tp = seite.get_textpage()
    try:
        n, aus, wort, rahmen = tp.count_chars(), [], [], None
        vorher = (0.0, 0.0, 0.0)   # Rahmen des vorigen Zeichens (links, unten, rechts)
        def fertig():
            if wort and rahmen:
                aus.append([round(rahmen[0] / b, 4), round(1 - rahmen[3] / h, 4), round(rahmen[2] / b, 4), round(1 - rahmen[1] / h, 4), "".join(wort)])
        for i in range(n):
            z = tp.get_text_range(i, 1)
            if not z or _WORT_LUECKE.match(z):
                fertig(); wort, rahmen = [], None
                continue
            l, u, r, o = tp.get_charbox(i, loose=True)   # „loose“: der ganze Platz des Zeichens – Punkt und Ziffer stoßen aneinander
            hoehe = max(1.0, o - u)
            # neues Wort: Lücke ohne Leerzeichen (Tabellen-Spalte) – oder das Zeichen steht links vom vorigen bzw. in einer anderen
            # Zeile (manche Programme schreiben die Spalten nicht von links nach rechts, z. B. erst „Stck“, dann die OZ davor)
            if wort and rahmen and (l - vorher[2] > max(2.0, hoehe * 0.5) or l < vorher[0] - hoehe * 0.2 or abs(u - vorher[1]) > hoehe * 0.6):
                fertig(); wort, rahmen = [], None
            vorher = (l, u, r)
            wort.append(z)
            rahmen = [l, u, r, o] if rahmen is None else [min(rahmen[0], l), min(rahmen[1], u), max(rahmen[2], r), max(rahmen[3], o)]
        fertig()
        return aus
    finally:
        tp.close()


_OCR_EINZELN = threading.BoundedSemaphore(1)   # höchstens eine Texterkennung zugleich, mit einem Rechenkern – sonst steht der Dienst


def _tess(png: bytes, psm: str, tsv: bool = True) -> str:
    """Ein Bild durch Tesseract (deutsch und englisch); immer nur eine zugleich (wie bisher)."""
    import subprocess
    with _OCR_EINZELN:
        r = subprocess.run(["tesseract", "stdin", "stdout", "-l", "deu+eng", "--psm", psm, *(["tsv"] if tsv else [])], input=png,
                           capture_output=True, timeout=120, check=False, env=dict(os.environ, OMP_THREAD_LIMIT="1"))
    if r.returncode != 0:
        raise Fehler("Die Texterkennung ist fehlgeschlagen", 422)
    return r.stdout.decode("utf-8", "replace")


# Einheiten, die die Texterkennung verliest (wie bisher): „m?“/„rn²“ → m2, „m³“ → m3, „9m?“ → „9m2“; „195.“ → „195“
_EH_OCR = [(re.compile(r"^(m|rn)[?*'’z²2]\.?$"), "m2"), (re.compile(r"^(m|rn)[3³]\.?$"), "m3")]
_EH_KLEB = re.compile(r"^(\d[\d.,]*)(m|rn)[?*'’z²]$")
_ZAHL_PUNKT = re.compile(r"^\d[\d.,]*\.$")


def _ocr_text(t: str) -> str:
    for rx, ersatz in _EH_OCR:
        if rx.match(t):
            return ersatz
    m = _EH_KLEB.match(t)
    if m:
        return m.group(1) + "m2"
    return t[:-1] if _ZAHL_PUNKT.match(t) else t


def _tsv(text: str, b: int, h: int, zeilen: bool = True) -> list[list]:
    """Wörter aus der TSV-Ausgabe: Rahmen in Anteilen des Bilds; Schmutz (unsicher und ohne zwei Buchstaben/Ziffern) fällt weg."""
    aus = []
    for zeile in text.splitlines()[1:]:
        t = zeile.split("\t")
        if len(t) < 12 or t[0] != "5" or not t[11].strip():
            continue
        try:
            x, y, w, hh, conf = int(t[6]), int(t[7]), int(t[8]), int(t[9]), float(t[10])
        except ValueError:
            continue
        tx = t[11].strip().strip("‚‘’'`\"„“|")
        if conf < 15 or not tx or (len(tx) <= 1 and not tx.isalnum()) or (conf < 45 and not re.search(r"[A-Za-zÄÖÜäöü0-9]{2}", tx)):
            continue
        aus.append([round(x / b, 4), round(y / h, 4), round((x + w) / b, 4), round((y + hh) / h, 4), _ocr_text(tx), (int(t[2]), int(t[3]), int(t[4])) if zeilen else None, conf])
    return aus


def _gedreht(w: list, grad: int) -> list:
    """Rahmen aus einem gedrehten Bild (PIL rotate, gegen den Uhrzeigersinn) zurück in die Lage der Seite."""
    def p(x, y):
        return (1 - y, x) if grad == 90 else (y, 1 - x) if grad == 270 else (1 - x, 1 - y)
    a, b_ = p(w[0], w[1]), p(w[2], w[3])
    return [round(min(a[0], b_[0]), 4), round(min(a[1], b_[1]), 4), round(max(a[0], b_[0]), 4), round(max(a[1], b_[1]), 4), *w[4:]]


def _leer(bild) -> bool:
    """Leere Seite (Rückseite, beidseitig gescannt): kein dunkler Punkt."""
    return bild.convert("L").point(lambda v: 255 if v < 110 else 0).getbbox() is None


def _ocr_woerter(bild) -> list[list]:
    """Wörter über die Texterkennung (Tesseract-TSV), Rahmen in Anteilen des Bilds – wie bisher: Kontrast ausgleichen,
    erst als Textblock (Zeilen auch bei schiefem Blatt), dann „verstreuter Text“ für das, was der erste Durchgang auslässt
    (Mengen neben handschriftlichen Preisen); kaum Wörter → Blatt gedreht eingelegt, gedreht noch einmal lesen."""
    from PIL import ImageOps
    if _leer(bild):
        return []
    grau = ImageOps.autocontrast(bild.convert("L"), cutoff=1)
    def png(b):
        o = io.BytesIO(); b.save(o, "PNG"); return o.getvalue()
    b, h = grau.size
    gut = lambda ws: sum(1 for w in ws if _LESBAR.fullmatch(w[4]))   # lesbare Wörter – einzelne Ziffern liest Tesseract aus jedem Strich
    ws, grad = _tsv(_tess(png(grau), "6"), b, h), 0
    if gut(ws) < 15:
        for g in (90, 180, 270):
            gd = grau.rotate(g, expand=True)
            w2 = _tsv(_tess(png(gd), "6"), *gd.size)
            if gut(w2) > gut(ws) * 1.5 + 1:
                ws, grad = w2, g
    roh = grau.rotate(grad, expand=True) if grad else grau
    dazu = _tsv(_tess(png(roh), "11"), *roh.size, zeilen=False)
    def frei(w):
        cx, cy = (w[0] + w[2]) / 2, (w[1] + w[3]) / 2
        return not any(v[0] - 0.002 <= cx <= v[2] + 0.002 and v[1] - 0.002 <= cy <= v[3] + 0.002 for v in ws)
    alle = [w for w in ws] + [w for w in dazu if frei(w)]
    alle.sort(key=lambda w: (round((w[1] + w[3]) / 2 * 150), w[0]))
    _GUETE.append(_guete(alle))
    aus = [w[:5] for w in alle]
    return [_gedreht(w, grad) for w in aus] if grad else aus


_GUETE: list[int] = []   # Güte je gelesener OCR-Seite im laufenden Aufruf (woerter_lesen leert sie vorher)


def _guete(ws: list[list]) -> int:
    """Wie gut die Texterkennung einer Seite war, 0–100 (Wunsch 20.12.2026): halb der Anteil lesbarer Wörter, halb die mittlere
    Sicherheit von Tesseract. Darunter 60 lohnt sich das Weiterrechnen mit den Zahlen nicht – das Bauportal sagt es dann."""
    if not ws:
        return 0
    lesbar = sum(1 for w in ws if _LESBAR.fullmatch(w[4])) / len(ws)
    conf = sum(w[6] for w in ws) / len(ws) / 100
    return max(0, min(100, round((lesbar * 0.5 + conf * 0.5) * 100)))


_LESBAR = re.compile(r"[A-Za-zÄÖÜäöüß][a-zäöüß\-]{2,}[.,:;]?|\d[\d.,]*\d")
_GUTES_WORT = re.compile(r"[A-Za-zÄÖÜäöüß][a-zäöüß\-]{2,}[.,:;]?|\d[\d.,]*")


def _salat(woerter: list[str]) -> bool:
    """Textebene eines Scans, die nur Zeichensalat enthält – die schlechte Texterkennung des Kopierers (wie bisher): dann selbst lesen."""
    if len(woerter) < 30:
        return False
    return sum(1 for w in woerter if _GUTES_WORT.fullmatch(w)) / len(woerter) < 0.35


def _bild_b64(bild, breite=1000) -> str:
    bild = bild.convert("RGB")
    bild.thumbnail((breite, breite * 2))
    aus = io.BytesIO()
    bild.save(aus, "JPEG", quality=70, optimize=True)
    return base64.b64encode(aus.getvalue()).decode()


def _zeilen_als_seiten(zeilen: list[str]) -> list[dict]:
    """Text ohne Seitenbild (Word, Text): je Zeile Wörter mit gedachter Stelle – so gilt dieselbe Auswertung wie für PDF."""
    seiten = []
    for a in range(0, len(zeilen), 60):
        woerter = []
        for k, z in enumerate(zeilen[a:a + 60]):
            y = 0.04 + k * 0.015
            for m in re.finditer(r"\S+", z):
                woerter.append([round(0.05 + m.start() * 0.006, 4), round(y, 4), round(0.05 + m.end() * 0.006, 4), round(y + 0.012, 4), m.group()])
        seiten.append({"bild": None, "woerter": woerter})
    return seiten


def _docx_zeilen(daten: bytes) -> list[str]:
    """Absätze und Tabellenzeilen (Zellen mit Abstand) einer Word-Datei."""
    import zipfile
    import xml.etree.ElementTree as ET
    w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    try:
        koerper = ET.fromstring(zipfile.ZipFile(io.BytesIO(daten)).read("word/document.xml")).find(w + "body")
    except Exception:  # noqa: BLE001
        raise Fehler("Die Word-Datei lässt sich nicht öffnen", 422) from None
    text = lambda el: "".join(t.text or "" for t in el.iter(w + "t")).strip()
    aus = []
    for el in list(koerper if koerper is not None else []):
        if el.tag == w + "p":
            aus.append(text(el))
        elif el.tag == w + "tbl":
            for tr in el.iter(w + "tr"):
                zellen = [text(tc) for tc in tr.findall(w + "tc")]
                if any(zellen):
                    aus.append("     ".join(zellen))
    return aus


def woerter_lesen(daten: bytes, endung: str) -> tuple[list[dict], bool]:
    """Je Seite Bild und Wörter: PDF mit Textebene direkt, Scans und Fotos über die Texterkennung, Word und Text ohne Bild."""
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 120_000_000
    if endung == "pdf":
        import pypdfium2 as pdfium
        with _PDFIUM:
            pdf = pdfium.PdfDocument(daten)
            anzahl = min(len(pdf), SEITEN_GRENZE)
        seiten, ocr = [], False
        _GUETE.clear()
        try:
            for i in range(anzahl):
                with _PDFIUM:
                    seite = pdf[i]
                    b, _h = seite.get_size()
                    bild = seite.render(scale=min(300 / 72, 2500 / max(1.0, b))).to_pil()
                    w = _pdf_woerter(seite)
                if (sum(len(x[4]) for x in w) < 40 or _salat([x[4] for x in w])) and i < OCR_SEITEN:   # Scan: keine Textebene oder nur Salat vom Kopierer
                    w, ocr = _ocr_woerter(bild), True
                seiten.append({"bild": _bild_b64(bild), "woerter": w})
        finally:
            with _PDFIUM:
                pdf.close()
        return seiten, ocr
    if endung in _BILDER:
        _GUETE.clear()
        bild = ImageOps.exif_transpose(Image.open(io.BytesIO(daten)))
        return [{"bild": _bild_b64(bild), "woerter": _ocr_woerter(bild)}], True
    if endung == "docx":
        return _zeilen_als_seiten(_docx_zeilen(daten)), False
    if endung in ("txt", "csv"):
        for kod in ("utf-8", "cp1252"):
            try:
                t = daten.decode(kod)
                break
            except UnicodeDecodeError:
                continue
        return _zeilen_als_seiten([z.replace(";", "     ").replace("\t", "     ") for z in t.splitlines()]), False
    if endung == "doc":
        raise Fehler("Alte Word-Dateien (.doc) bitte in Word als .docx oder PDF speichern", 415)
    if endung == "heic":
        raise Fehler("HEIC-Fotos bitte als JPG teilen (iPhone: Einstellungen → Kamera → Formate → „Maximale Kompatibilität“)", 415)
    raise Fehler("Dieses Format geht nicht – bitte PDF, Foto/Scan, Word (.docx) oder Text", 415)


@app.post("/woerter")
def woerter(a: Lesen, x_schluessel: str | None = Header(default=None)):
    """Je Seite Bild und Wörter mit Rahmen (Anteile der Seite) – für „LV aus einer Datei“ und Angebote auf Papier. Gespeichert wird nichts."""
    _pruefe(x_schluessel)
    try:
        daten = base64.b64decode(a.inhalt, validate=True)
    except (binascii.Error, ValueError):
        raise Fehler("Der Inhalt der Datei ist nicht lesbar") from None
    if len(daten) > LESEN_GRENZE:
        raise Fehler("Die Datei ist größer als 40 MB", 413)
    endung = a.name.rsplit(".", 1)[-1].lower() if "." in a.name else ""
    try:
        seiten, ocr = woerter_lesen(daten, endung)
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001 – kaputte oder verschlüsselte Datei
        raise Fehler(f"Die Datei lässt sich nicht lesen ({type(e).__name__})", 422) from e
    # Güte der Texterkennung (0–100) über die gelesenen Seiten – ohne Texterkennung keine
    return {"seiten": seiten, "ocr": ocr, **({"ocr_guete": round(sum(_GUETE) / len(_GUETE))} if ocr and _GUETE else {})}


class Verschieben(Anfrage):
    """pfad = Datei innerhalb der Freigabe, nach = Ordner innerhalb der Freigabe (entsteht bei Bedarf)."""
    nach: str


def _ordner_anlegen(v: dict, wurzel: str, pfad: str) -> None:
    """Ordner Stufe für Stufe anlegen; was es schon gibt, bleibt."""
    stufe = wurzel
    for teil in [t for t in re.split(r"[\\/]+", pfad) if t]:
        stufe = f"{stufe}\\{teil}"
        try:
            smbclient.mkdir(stufe, **v)
        except SMBOSError as e:
            if e.errno != 17 and "NAME_COLLISION" not in str(e):
                raise


def _neu_schreiben(v: dict, ordner: str, name: str, daten: bytes) -> str:
    """Schreibt die Datei unter einem freien Namen – gibt es den Namen schon, „ (2)“, „ (3)“ … angehängt; überschrieben wird nie."""
    stamm, punkt, endung = name.rpartition(".")
    if not punkt:
        stamm, endung = name, ""
    for n in range(1, 1000):
        neu = name if n == 1 else f"{stamm} ({n}){punkt}{endung}"
        try:
            with smbclient.open_file(_pfad(ordner, neu), mode="xb", **v) as f:   # x = nur anlegen, nie überschreiben
                f.write(daten)
            return neu
        except SMBOSError as e:
            if e.errno != 17 and "NAME_COLLISION" not in str(e):
                raise
    raise Fehler("Für diese Datei ließ sich kein freier Name finden", 409)


def _verschiebe(v: dict, wurzel: str, quelle: str, nach: str) -> str:
    """Datei (voller Pfad) in einen Ordner der Freigabe verschieben, höchstens 40 MB: kopieren und dann löschen statt
    Umbenennen – geht auf jedem Dateiserver, auch über Freigabe-Grenzen. Gibt den Namen am Ziel zurück."""
    _ordner_anlegen(v, wurzel, nach)
    if smbclient.stat(quelle, **v).st_size > LESEN_GRENZE:
        raise Fehler("Die Datei ist größer als 40 MB", 413)
    with smbclient.open_file(quelle, mode="rb", share_access="r", **v) as f:
        daten = f.read()
    neu = _neu_schreiben(v, _pfad(wurzel, nach), re.split(r"[\\/]+", quelle)[-1], daten)
    smbclient.remove(quelle, **v)
    return neu


class Aktion(BaseModel):
    """Dateien und Ordner ändern (wie bisher in „Alle Dateien“): Pfade innerhalb der Freigabe.
    art: kopieren | verschieben (pfade → Ordner ziel), umbenennen (ein pfad → name), ordner (in ziel einen Ordner name anlegen, ein fehlendes ziel entsteht mit),
    pfad (den Ordner ziel samt fehlender Ordner darüber anlegen; vorhandene bleiben)."""
    zugang: Zugang
    art: str
    pfade: list[str] = []
    ziel: str = ""
    name: str = ""
    zielFreigabe: str = ""   # Ziel in einer anderen Freigabe (Mein Ordner ↔ Projekt), gleiche Anmeldung


def _frei(v: dict, ordner: str, name: str) -> str:
    """Ein freier Name im Ordner (voller Pfad): name, sonst „ (2)“, „ (3)“ … – überschrieben wird nie."""
    stamm, punkt, endung = name.rpartition(".")
    if not punkt or "." not in name[1:]:
        stamm, punkt, endung = name, "", ""
    for n in range(1, 1000):
        neu = name if n == 1 else f"{stamm} ({n}){punkt}{endung}"
        try:
            smbclient.stat(f"{ordner}\\{neu}", **v)
        except SMBOSError:
            return neu
    raise Fehler("Für diesen Namen ließ sich kein freier finden", 409)


def _kopiere(v: dict, quelle: str, neu: str) -> None:
    """Datei oder Ordner (mit allem darin) kopieren – Stück für Stück gelesen und geschrieben, geht auf jedem Dateiserver
    (ohne Kopieren am Server); angelegt wird nur neu, überschrieben nie."""
    if smbclient.path.isdir(quelle, **v):
        smbclient.mkdir(neu, **v)
        for e in smbclient.scandir(quelle, **v):
            _kopiere(v, f"{quelle}\\{e.name}", f"{neu}\\{e.name}")
        return
    with smbclient.open_file(quelle, mode="rb", share_access="r", **v) as f, smbclient.open_file(neu, mode="xb", **v) as g:
        while teil := f.read(4 * 1024 * 1024):
            g.write(teil)


def _loesche(v: dict, pfad: str) -> None:
    if smbclient.path.isdir(pfad, **v):
        for e in smbclient.scandir(pfad, **v):
            _loesche(v, f"{pfad}\\{e.name}")
        smbclient.rmdir(pfad, **v)
    else:
        smbclient.remove(pfad, **v)


def _freigabe_von(pfad: str) -> str:
    """\\\\server\\freigabe eines vollen Pfads"""
    return "\\".join(pfad.split("\\")[:4]).lower()


def _umlegen(v: dict, quelle: str, neu: str) -> None:
    """Datei oder Ordner an eine neue Stelle. In derselben Freigabe benennt der Dateiserver um – sofort, auch bei großen Projektordnern
    (14.12.2026: Kopieren und Löschen dauerte beim Archivieren länger als der Server wartet). In eine andere Freigabe: kopieren, dann löschen."""
    if _freigabe_von(quelle) == _freigabe_von(neu):
        smbclient.rename(quelle, neu, **v)
        return
    _kopiere(v, quelle, neu)
    _loesche(v, quelle)


@app.post("/aktion")
def aktion(a: Aktion, x_schluessel: str | None = Header(default=None)):
    """Kopieren und Verschieben (auch Ordner, auch in einen anderen Projektordner der Freigabe), Umbenennen, Neuer Ordner. Gibt je
    Eintrag den neuen Pfad zurück (relativ zur Freigabe) – daraus macht der Server die Schritte für Rückgängig."""
    _pruefe(x_schluessel)
    if a.art not in ("kopieren", "verschieben", "umbenennen", "ordner", "pfad"):
        raise Fehler("Unbekannte Aktion")
    if a.name and (re.search(r'[\\/<>:"|?*\x00-\x1f]', a.name) or a.name.strip() in ("", ".", "..")):
        raise Fehler("Ungültiger Name")
    try:
        v, wurzel = _ziel(a.zugang)
        rel = lambda voll: voll[len(wurzel) + 1:].replace("\\", "/")   # noqa: E731
        aus = []
        if a.art == "pfad":   # den Ordner ziel mit allen fehlenden darüber anlegen (z. B. die Ordner einer Personalakte)
            _ordner_anlegen(v, wurzel, a.ziel)
            return {"neu": [a.ziel]}
        if a.art == "ordner":
            _ordner_anlegen(v, wurzel, a.ziel)   # der vorgeschlagene Ordner im Ablegen-Fenster ist oft erst noch anzulegen („wird angelegt“)
            ziel = _pfad(wurzel, a.ziel)
            neu = f"{ziel}\\{_frei(v, ziel, a.name.strip())}"
            smbclient.mkdir(neu, **v)
            return {"neu": [rel(neu)]}
        if a.art == "umbenennen":
            quelle = _pfad(wurzel, a.pfade[0])
            neu = f"{quelle.rsplit(chr(92), 1)[0]}\\{a.name.strip()}"
            try:
                smbclient.stat(neu, **v)
                raise Fehler("Diesen Namen gibt es in dem Ordner schon", 409)
            except SMBOSError:
                pass
            _umlegen(v, quelle, neu)
            return {"neu": [rel(neu)]}
        zw = _ziel(a.zugang.model_copy(update={"freigabe": a.zielFreigabe}))[1] if a.zielFreigabe else wurzel
        ziel = _pfad(zw, a.ziel)
        _ordner_anlegen(v, zw, a.ziel)
        for p in a.pfade:
            quelle = _pfad(wurzel, p)
            if ziel == quelle or ziel.startswith(quelle + "\\"):
                raise Fehler("Ein Ordner lässt sich nicht in sich selbst legen")
            neu = f"{ziel}\\{_frei(v, ziel, quelle.rsplit(chr(92), 1)[-1])}"
            if a.art == "verschieben":
                _umlegen(v, quelle, neu)
            else:
                _kopiere(v, quelle, neu)
            aus.append(neu[len(zw) + 1:].replace("\\", "/"))
        return {"neu": aus}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


@app.post("/verschieben")
def verschieben(a: Verschieben, x_schluessel: str | None = Header(default=None)):
    """Verschiebt eine Datei in einen Ordner (Eingangsordner → „verarbeitet“). Gibt es den Namen dort schon,
    bekommt die Datei „ (2)“, „ (3)“ … angehängt – überschrieben wird nie."""
    _pruefe(x_schluessel)
    try:
        v, wurzel = _ziel(a.zugang)
        return {"name": _verschiebe(v, wurzel, _pfad(wurzel, a.pfad), a.nach)}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


@app.post("/schreiben")
def schreiben(a: Ablegen, x_schluessel: str | None = Header(default=None)):
    """Legt eine neue Datei ab. Fehlende Ordner entstehen; eine vorhandene Datei wird nie überschrieben –
    gibt es den Namen schon, bekommt die neue Datei „ (2)“, „ (3)“ … angehängt. Mit „papierkorb“ wandert stattdessen
    die alte Datei dorthin, und die neue bekommt ihren Namen (geprüfte Fassung ersetzen)."""
    _pruefe(x_schluessel)
    try:
        daten = base64.b64decode(a.inhalt, validate=True)
    except (binascii.Error, ValueError):
        raise Fehler("Der Inhalt der Datei ist nicht lesbar") from None
    if "/" in a.name or "\\" in a.name:
        raise Fehler("Ungültiger Dateiname")
    try:
        v, wurzel = _ziel(a.zugang)
        ordner = _pfad(wurzel, a.pfad)
        alt = _pfad(ordner, a.name)   # prüft den Namen
        if a.papierkorb is not None:
            _pfad(wurzel, a.papierkorb)   # prüft den Papierkorb
        _ordner_anlegen(v, wurzel, a.pfad)
        if a.papierkorb is not None:
            try:
                _verschiebe(v, wurzel, alt, a.papierkorb)
            except SMBOSError as e:
                if e.errno != 2 and "NO_SUCH_FILE" not in str(e) and "OBJECT_NAME_NOT_FOUND" not in str(e):
                    raise
        return {"name": _neu_schreiben(v, ordner, a.name, daten), "groesse": len(daten)}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


# ---------- Datensicherung außer Haus (Stufe 2, 06.12.2026) ----------
SICHERUNG = re.compile(r"bauportal-\d{8}-\d{6}-(auto|manuell)\.dump")


@app.post("/sicherung/ablegen")
async def sicherung_ablegen(request: Request, pfad: str = "", name: str = "", behalten: int = 14,
                            x_schluessel: str | None = Header(default=None), x_zugang: str | None = Header(default=None)):
    """Eine Momentaufnahme der Datenbank auf einen anderen Dateiserver (Strom, beliebig groß) – bricht es ab, wird die halbe Datei
    wieder gelöscht; danach bleiben dort nur die letzten „behalten“ Sicherungen (nur Dateien mit dem Namen einer Sicherung, sonst nichts)."""
    _pruefe(x_schluessel)
    if not SICHERUNG.fullmatch(name):
        raise Fehler("Ungültiger Name einer Sicherung")
    try:
        z = Zugang.model_validate_json(base64.b64decode(x_zugang or "", validate=True))
    except Exception:  # noqa: BLE001
        raise Fehler("Zugang fehlt") from None
    behalten = max(3, min(100, behalten))
    try:
        v, wurzel = _ziel(z)
        ordner = _pfad(wurzel, pfad)
        _ordner_anlegen(v, wurzel, pfad)
        ziel, groesse = f"{ordner}\\{name}", 0
        try:
            smbclient.remove(ziel, **v)   # dieselbe Sicherung noch einmal: die neue gilt
        except SMBOSError:
            pass
        try:
            with smbclient.open_file(ziel, mode="xb", **v) as f:
                async for stueck in request.stream():
                    f.write(stueck)
                    groesse += len(stueck)
        except BaseException:
            try:
                smbclient.remove(ziel, **v)   # keine halbe Sicherung liegen lassen
            except SMBOSError:
                pass
            raise
        alle = sorted(n for n in smbclient.listdir(ordner, **v) if SICHERUNG.fullmatch(n))
        weg = alle[:-behalten] if len(alle) > behalten else []
        for n in weg:
            smbclient.remove(f"{ordner}\\{n}", **v)
        return {"name": name, "groesse": groesse, "geloescht": weg}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


# ---------- Projektordner nach der Projektvorlage des Büros (wie bisher) ----------
@app.post("/baum")
def baum(a: Anfrage, x_schluessel: str | None = Header(default=None)):
    """Ordner und Dateien unter einem Ordner (Pfad relativ dazu), auch leere Ordner – für die Projektvorlage. Höchstens 5000 Einträge."""
    _pruefe(x_schluessel)
    try:
        v, wurzel = _ziel(a.zugang)
        aus, offen = [], [""]
        while offen and len(aus) < 5000:
            rel = offen.pop()
            for e in smbclient.scandir(_pfad(wurzel, "/".join(t for t in (a.pfad, rel) if t)), **v):
                if e.name.startswith(("~$", ".")) or e.name in _UNSICHTBAR:
                    continue
                pfad, ordner = f"{rel}/{e.name}" if rel else e.name, bool(e.smb_info.file_attributes & 0x10)
                aus.append({"pfad": pfad, "ordner": ordner})
                if ordner:
                    offen.append(pfad)
        return {"eintraege": sorted(aus, key=lambda x: x["pfad"].lower())}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


class Vorlage(Anfrage):
    """pfad = neuer Projektordner, vorlage = Ordner der Projektvorlage; ordner = anzulegende Ordner (relativ zum Projektordner),
    kopien = [Datei in der Vorlage, Ziel im Projektordner]. Vorhandenes bleibt, überschrieben wird nie."""
    vorlage: str
    ordner: list[str] = []
    kopien: list[tuple[str, str]] = []


@app.post("/vorlage")
def vorlage(a: Vorlage, x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    try:
        v, wurzel = _ziel(a.zugang)
        ziel = _pfad(wurzel, a.pfad)   # prüft alle Pfade vorab
        for o in a.ordner:
            _pfad(ziel, o)
        for von, nach in a.kopien:
            _pfad(wurzel, f"{a.vorlage}/{von}"); _pfad(ziel, nach)
        _ordner_anlegen(v, wurzel, a.pfad)
        angelegt, kopiert, fehler = 0, 0, []
        for o in sorted(a.ordner, key=lambda x: x.count("/")):
            try:
                _ordner_anlegen(v, wurzel, f"{a.pfad}/{o}"); angelegt += 1
            except Exception as e:  # noqa: BLE001 – Ordner überspringen, die übrigen laufen weiter
                fehler.append(f"{o}: {_deute(e).text}"[:200])
        for von, nach in a.kopien:
            try:
                with smbclient.open_file(_pfad(wurzel, f"{a.vorlage}/{von}"), mode="rb", **v) as f:
                    daten = f.read()
                with smbclient.open_file(_pfad(ziel, nach), mode="xb", **v) as f:   # x = nur anlegen, nie überschreiben
                    f.write(daten)
                kopiert += 1
            except SMBOSError as e:
                if e.errno != 17 and "NAME_COLLISION" not in str(e):
                    fehler.append(f"{nach}: {_deute(e).text}"[:200])
            except Exception as e:  # noqa: BLE001
                fehler.append(f"{nach}: {_deute(e).text}"[:200])
        return {"ordner": angelegt, "dateien": kopiert, "fehler": fehler}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


# ---------- Bauportal Office (wie bisher): Datei ersetzen mit Fassung davor, leere Dateien ----------
class Ersetzen(Ablegen):
    """pfad = Ordner, name = Datei, inhalt = neue Fassung (Base64). fassung = [Ordner, Name]: dorthin kommt vorher eine Kopie der bisherigen
    Datei (nie überschrieben – gibt es den Namen schon, mit „ (2)“). Danach wird die Datei selbst überschrieben (Speichern aus dem Editor)."""
    fassung: tuple[str, str] | None = None


@app.post("/ersetzen")
def ersetzen(a: Ersetzen, x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    try:
        daten = base64.b64decode(a.inhalt, validate=True)
    except (binascii.Error, ValueError):
        raise Fehler("Der Inhalt der Datei ist nicht lesbar") from None
    if "/" in a.name or "\\" in a.name:
        raise Fehler("Ungültiger Dateiname")
    try:
        v, wurzel = _ziel(a.zugang)
        ordner = _pfad(wurzel, a.pfad)
        ziel = _pfad(ordner, a.name)
        if a.fassung:
            f_ordner = _pfad(wurzel, a.fassung[0]); _pfad(f_ordner, a.fassung[1])   # prüft vorab
            try:
                with smbclient.open_file(ziel, mode="rb", share_access="rwd", **v) as f:
                    alt = f.read()
            except SMBOSError as e:
                if e.errno != 2 and "NOT_FOUND" not in str(e) and "NO_SUCH_FILE" not in str(e):
                    raise
                alt = None
            if alt is not None:
                _ordner_anlegen(v, wurzel, a.fassung[0])
                _neu_schreiben(v, f_ordner, a.fassung[1], alt)
        # erst neben die Datei schreiben, dann in einem Schritt an ihre Stelle – ein Abbruch hinterlässt nie eine halbe Datei
        zwischen = _pfad(ordner, f".~bp-{secrets.token_hex(6)}.tmp")
        try:
            with smbclient.open_file(zwischen, mode="xb", **v) as f:
                f.write(daten)
            smbclient.replace(zwischen, ziel, **v)
        except Exception:
            try:   # die halbe Zwischendatei nicht liegen lassen
                smbclient.remove(zwischen, **v)
            except Exception:  # noqa: BLE001 – gab es sie noch nicht, ist nichts aufzuräumen
                pass
            raise
        st = smbclient.stat(ziel, **v)
        return {"groesse": st.st_size, "geaendert": _zeit(st.st_mtime)}
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise _deute(e) from e


class Leer(BaseModel):
    art: str


def leere_datei(art: str) -> bytes:
    """Leeres Dokument (docx), leere Tabelle (xlsx), leere Präsentation (pptx, eine Folie 16:9) oder Zeichnung (odg, A4 quer)."""
    import zipfile
    aus = io.BytesIO()
    if art == "xlsx":
        from openpyxl import Workbook
        wb = Workbook(); wb.active.title = "Tabelle1"; wb.save(aus)
    elif art == "pptx":
        from pptx import Presentation
        from pptx.util import Emu
        pr = Presentation()
        pr.slide_width, pr.slide_height = Emu(12192000), Emu(6858000)
        pr.slides.add_slide(pr.slide_layouts[6])   # leere Folie ohne (englische) Platzhalter
        pr.core_properties.title = pr.core_properties.author = pr.core_properties.last_modified_by = ""
        pr.save(aus)
    elif art == "docx":
        w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        with zipfile.ZipFile(aus, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                       '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                       '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
            z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
            z.writestr("word/document.xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="{w}"><w:body><w:p/><w:sectPr>'
                       '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>')
    elif art == "odg":
        o = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"'
        with zipfile.ZipFile(aus, "w") as z:   # „mimetype“ zuerst und ungepackt (OpenDocument)
            z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.oasis.opendocument.graphics", compress_type=zipfile.ZIP_STORED)
            z.writestr("META-INF/manifest.xml", '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">'
                       '<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.graphics"/>'
                       '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/></manifest:manifest>',
                       compress_type=zipfile.ZIP_DEFLATED)
            z.writestr("content.xml", f'<?xml version="1.0" encoding="UTF-8"?><office:document-content {o} xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" office:version="1.3">'
                       '<office:body><office:drawing><draw:page draw:name="Seite 1" draw:master-page-name="Standard"/></office:drawing></office:body></office:document-content>', compress_type=zipfile.ZIP_DEFLATED)
            z.writestr("styles.xml", f'<?xml version="1.0" encoding="UTF-8"?><office:document-styles {o} xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" '
                       'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.3"><office:automatic-styles><style:page-layout style:name="PM1">'
                       '<style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21cm" style:print-orientation="landscape" fo:margin-top="1cm" fo:margin-bottom="1cm" fo:margin-left="1cm" fo:margin-right="1cm"/>'
                       '</style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="PM1"/></office:master-styles></office:document-styles>',
                       compress_type=zipfile.ZIP_DEFLATED)
    else:
        raise Fehler("Diese Art Datei lässt sich nicht neu anlegen")
    return aus.getvalue()


def _briefbogen_seite(seite) -> tuple[bytes, float, float]:
    """Eine Seite des Briefbogens als PNG (300 dpi) – dazu, wie weit oben der Kopf und unten der Fuß reichen (Anteil der Seite)."""
    from PIL import Image, ImageOps
    bild = seite.render(scale=300 / 72).to_pil().convert("L")
    h = bild.height
    dunkel = ImageOps.invert(bild).point(lambda v: 255 if v > 40 else 0)   # was nicht fast weiß ist
    zeilen = [dunkel.crop((0, y, bild.width, min(h, y + 4))).getbbox() is not None for y in range(0, h, 4)]
    n = len(zeilen)
    kopf = max((i for i in range(int(n * 0.35)) if zeilen[i]), default=-1)
    fuss = min((i for i in range(int(n * 0.65), n) if zeilen[i]), default=n)
    aus = io.BytesIO()
    bild.convert("RGB").save(aus, "PNG", optimize=True)
    return aus.getvalue(), (kopf + 1) / n, fuss / n


def _brief_inhalt(oben: int, kopf_mm: float, absender: str, form: str = "B", empfaenger: list | None = None, betreff: str = "") -> str:
    """Brief nach DIN 5008 Form B auf dem Briefbogen: Anschriftfeld (Rücksendeangabe, Empfänger:in) ab 45 mm und Informationsblock
    rechts ab 50 mm als feste Rahmen auf der Seite, darunter Betreff, Anrede, Text und Gruß. Reicht der Kopf des Briefbogens
    tiefer, rücken Anschriftfeld und Informationsblock mit (3 mm Abstand). Zum Ausfüllen in eckigen Klammern, grau; {Platzhalter} setzt das Bauportal ein.
    Form A (19.12.2026): Anschriftfeld ab 27 mm, Informationsblock ab 32 mm. Im Projekt angelegt: Anschrift der Bauherr:in und Betreff mit
    dem Bauvorhaben (empfaenger, betreff) – sonst Lücken zum Ausfüllen."""
    from xml.sax.saxutils import escape
    mm = 56.7
    y0 = max(27.0 if form == "A" else 45.0, kopf_mm + 3)
    def lauf(t: str, gross: int = 22, grau: bool = False, fett: bool = False) -> str:
        rp = f'<w:sz w:val="{gross}"/>' + ('<w:color w:val="808080"/>' if grau else '') + ('<w:b/>' if fett else '')
        return f'<w:r><w:rPr>{rp}</w:rPr><w:t xml:space="preserve">{escape(t)}</w:t></w:r>'
    def text(t: str, **k) -> str:   # [Platzhalter] grau, der Rest normal
        import re
        return "".join(lauf(x, grau=x.startswith("["), **k) for x in re.split(r"(\[[^\]]*\])", t) if x)
    def rahmen(x: float, y: float, breite: float, hoehe: float, tab: float = 0) -> str:
        return (f'<w:framePr w:w="{round(breite * mm)}" w:h="{round(hoehe * mm)}" w:hRule="exact" w:wrap="around" w:hAnchor="page" w:vAnchor="page" '
                f'w:x="{round(x * mm)}" w:y="{round(y * mm)}"/>' + (f'<w:tabs><w:tab w:val="left" w:pos="{round(tab * mm)}"/></w:tabs>' if tab else ''))
    anschrift = rahmen(25, y0, 80, 45)   # Anschriftfeld ab 20 mm, Text an der Fluchtlinie (25 mm)
    absatz = [f'<w:p><w:pPr>{anschrift}<w:spacing w:before="{round(9 * mm)}" w:after="{round(3.7 * mm)}"/></w:pPr>{lauf(absender, 14) if absender else text("[Absender · Straße · PLZ Ort]", gross=14)}</w:p>']
    absatz += [f'<w:p><w:pPr>{anschrift}</w:pPr>{text(z)}</w:p>' for z in (empfaenger or ["[Firma]", "[Name]", "[Straße Hausnummer]", "[PLZ Ort]"])]
    info = rahmen(125, y0 + 5, 65, 40, 30)
    # was das Bauportal weiß, setzt es beim Anlegen ein (/platzhalter: Projekt, wer anlegt, Datum); [ ] bleibt zum Ausfüllen
    zeilen = [("Ihr Zeichen", "[ ]"), ("Ihre Nachricht vom", "[ ]"), ("Unser Zeichen", "{projekt.nummer|projekt}"), ("Name", "{ich}"),
              ("Telefon", "{ich.telefon}"), ("E-Mail", "{ich.email}"), ("", ""), ("Datum", "{heute}")]
    absatz += [f'<w:p><w:pPr>{info}</w:pPr>{lauf(k + (":" if k else ""), 16)}{"<w:r><w:tab/></w:r>" if k else ""}{text(v, gross=18)}</w:p>' for k, v in zeilen]
    vor = max(0, round((y0 + 53.4) * mm) - oben)   # Betreff 2 Zeilen unter dem Anschriftfeld
    absatz.append(f'<w:p><w:pPr><w:spacing w:before="{vor}"/></w:pPr>{text(betreff or "[Betreff]", fett=True)}</w:p>')
    for z in ["", "", "Sehr geehrte Damen und Herren,", "", "[Text]", "", "Mit freundlichen Grüßen", "", "", "", "{ich}"]:
        absatz.append(f'<w:p>{text(z)}</w:p>')
    return "".join(absatz)


def _docx_paket(seiten: list, inhalt: str, unterlegt: bool = True, kopf: dict | None = None) -> bytes:
    """Ein Word-Dokument auf dem Briefbogen: seiten = Seiten des Briefbogens (PNG, Kopf, Fuß – _briefbogen_seite), Seite 1 hinter der
    ersten Seite, Seite 2 (wenn da) hinter den Folgeseiten. Ränder nach DIN 5008 (links 25 mm, rechts 20 mm), oben und unten so, dass
    der Text Kopf und Fuß nicht berührt. unterlegt=False: dieselben Ränder ohne Bild – zum Drucken auf vorgedrucktes Briefpapier.
    Ohne Briefbogen: oben 45 mm, unten 20 mm.
    kopf (19.12.2026, „Bürokopf“ ohne Briefbogen-PDF): Logo und Büro oben rechts auf Seite 1, unten die Bürodaten; Folgeseiten oben
    „Büro · Seite x von y“ – {"logo": PNG|None, "name", "anschrift", "kontakt", "bank", "oben_mm"}."""
    import zipfile
    mm = 56.7   # Twips je mm
    def raender(kopf: float, fuss: float) -> tuple[int, int]:
        return round(max(45, kopf * 297 + 12) * mm), round(max(20, (1 - fuss) * 297 + 12) * mm)   # 12 mm Abstand zu Kopf und Fuß
    oben, unten = raender(seiten[0][1], seiten[0][2]) if seiten else (round(45 * mm), round(20 * mm))
    if kopf:
        seiten, oben, unten = [], round(float(kopf.get("oben_mm") or 45) * mm), round(28 * mm)
    bilder = seiten if unterlegt else []
    w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    r = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    def kopfteil(nr: int) -> str:
        return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="{w}" xmlns:r="{r}" '
                'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
                'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:drawing>'
                '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1">'
                '<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>'
                '<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="7560000" cy="10692000"/>'
                f'<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="{nr}" name="Briefbogen {nr}"/><wp:cNvGraphicFramePr/>'
                '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>'
                f'<pic:nvPicPr><pic:cNvPr id="{nr}" name="briefbogen{nr}.png"/><pic:cNvPicPr/></pic:nvPicPr>'
                '<pic:blipFill><a:blip r:embed="rIdBild"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
                '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="7560000" cy="10692000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
                '</pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p></w:hdr>')
    zwei = len(bilder) > 1
    aus = io.BytesIO()
    with zipfile.ZipFile(aus, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                   '<Default Extension="png" ContentType="image/png"/>'
                   '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                   '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
                   + "".join(f'<Override PartName="/word/header{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' for i in range(1, len(bilder) + 1))
                   + ("".join(f'<Override PartName="/word/{t}{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.{"header" if t == "bkopf" else "footer"}+xml"/>'
                              for t in ("bkopf", "bfuss") for i in (1, 2)) if kopf else "")
                   + '</Types>')
        z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        z.writestr("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rIdStile" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                   + "".join(f'<Relationship Id="rIdKopf{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header{i}.xml"/>' for i in range(1, len(bilder) + 1))
                   + ("".join(f'<Relationship Id="rIdB{"k" if t == "bkopf" else "f"}{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/{"header" if t == "bkopf" else "footer"}" Target="{t}{i}.xml"/>'
                              for t in ("bkopf", "bfuss") for i in (1, 2)) if kopf else "")
                   + '</Relationships>')
        z.writestr("word/styles.xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="{w}"><w:docDefaults><w:rPrDefault><w:rPr>'
                   '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault>'
                   '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
                   '<w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style>'
                   '<w:style w:type="table" w:styleId="Tabelle"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>'
                   + "".join(f'<w:{k} w:val="single" w:sz="4" w:space="0" w:color="A0A0A0"/>' for k in ("top", "left", "bottom", "right", "insideH", "insideV"))
                   + '</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>')
        for i, (png, _k, _f) in enumerate(bilder, 1):
            z.writestr(f"word/header{i}.xml", kopfteil(i))
            z.writestr(f"word/_rels/header{i}.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       f'<Relationship Id="rIdBild" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/briefbogen{i}.png"/></Relationships>')
            z.writestr(f"word/media/briefbogen{i}.png", png)
        verweise = (f'<w:headerReference w:type="first" r:id="rIdKopf1"/><w:headerReference w:type="default" r:id="rIdKopf2"/>' if zwei
                    else '<w:headerReference w:type="default" r:id="rIdKopf1"/>' if bilder else '')
        abstand = ('w:header="0" w:footer="0"')
        if kopf:
            for name, teil in _buerokopf_teile(kopf).items():
                z.writestr(name, teil)
            verweise = ('<w:headerReference w:type="first" r:id="rIdBk1"/><w:headerReference w:type="default" r:id="rIdBk2"/>'
                        '<w:footerReference w:type="first" r:id="rIdBf1"/><w:footerReference w:type="default" r:id="rIdBf2"/>')
            abstand, zwei = f'w:header="{round(10 * mm)}" w:footer="{round(8 * mm)}"', True
        z.writestr("word/document.xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="{w}" xmlns:r="{r}"><w:body>{inhalt}<w:sectPr>'
                   f'{verweise}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="{oben}" w:right="{round(20 * mm)}" w:bottom="{unten}" w:left="{round(25 * mm)}" '
                   f'{abstand} w:gutter="0"/>{"<w:titlePg/>" if zwei else ""}</w:sectPr></w:body></w:document>')
    return aus.getvalue()


def _buerokopf_teile(k: dict) -> dict:
    """Kopf- und Fußzeilen des Bürokopfs (ohne Briefbogen-PDF): Seite 1 oben rechts Logo (sonst der Name groß) und Anschrift, unten
    Kontakt und Bank in kleiner Schrift; Folgeseiten oben rechts „Büro · Seite x von y“, unten nichts."""
    from xml.sax.saxutils import escape
    w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    r = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    ns = (f'xmlns:w="{w}" xmlns:r="{r}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
          'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"')
    def p(inhalt: str, rechts: bool = True, gross: int = 16, mitte: bool = False, grau: bool = True) -> str:
        jc = "center" if mitte else "right" if rechts else "left"
        return (f'<w:p><w:pPr><w:jc w:val="{jc}"/><w:spacing w:after="0"/></w:pPr>' + inhalt.replace("§RPR§", f'<w:rPr><w:sz w:val="{gross}"/>{"<w:color w:val=\"606060\"/>" if grau else ""}</w:rPr>') + '</w:p>')
    lauf = lambda t: f'<w:r>§RPR§<w:t xml:space="preserve">{escape(t)}</w:t></w:r>'
    feld = lambda f: f'<w:fldSimple w:instr=" {f} "><w:r>§RPR§<w:t>1</w:t></w:r></w:fldSimple>'
    teile, logo = {}, k.get("logo")
    if logo:
        from PIL import Image
        b = Image.open(io.BytesIO(logo)); hoch = 18.0; breit = min(70.0, hoch * b.width / max(1, b.height))
        cx, cy = round(breit * 36000), round(breit * 36000 * b.height / max(1, b.width))
        oben = ('<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="60"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
                f'<wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="90" name="Logo"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
                '<pic:pic><pic:nvPicPr><pic:cNvPr id="90" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
                f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>')
        teile["word/_rels/bkopf1.xml.rels"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                               '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/></Relationships>')
        teile["word/media/logo.png"] = logo
    else:
        oben = p(lauf(k.get("name") or ""), gross=28, grau=False)
    kopf1 = oben + p(lauf(k.get("anschrift") or ""))
    kopf2 = p(lauf(f'{k.get("name") or ""} · Seite ') + feld("PAGE") + lauf(" von ") + feld("NUMPAGES"))
    fuss1 = p(lauf(k.get("kontakt") or ""), mitte=True, gross=14) + (p(lauf(k["bank"]), mitte=True, gross=14) if k.get("bank") else "")
    kopfteil = lambda tag, inhalt: f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:{tag} {ns}>{inhalt}</w:{tag}>'
    teile.update({"word/bkopf1.xml": kopfteil("hdr", kopf1), "word/bkopf2.xml": kopfteil("hdr", kopf2),
                  "word/bfuss1.xml": kopfteil("ftr", fuss1), "word/bfuss2.xml": kopfteil("ftr", "<w:p/>")})
    return teile


def _briefbogen_seiten(daten: bytes) -> list:
    import pypdfium2 as pdfium
    with _PDFIUM:
        pdf = pdfium.PdfDocument(daten)
        try:
            if len(pdf) < 1:
                raise Fehler("Das PDF hat keine Seite", 422)
            return [_briefbogen_seite(pdf[i]) for i in range(min(2, len(pdf)))]
        finally:
            pdf.close()


def briefbogen_docx(daten: bytes, absender: str = "") -> tuple[bytes, bytes, bytes]:
    """Word-Vorlagen aus einem Briefbogen-PDF (_docx_paket): der leere Kopfbogen und der Geschäftsbrief (DIN 5008 Form B, _brief_inhalt).
    Dazu ein kleines Vorschaubild. Gespeichert wird hier nichts."""
    from PIL import Image
    seiten = _briefbogen_seiten(daten)
    mm = 56.7
    oben = round(max(45, seiten[0][1] * 297 + 12) * mm)
    kopfbogen = _docx_paket(seiten, "<w:p/>")
    brief = _docx_paket(seiten, _brief_inhalt(oben, seiten[0][1] * 297, absender))
    klein = Image.open(io.BytesIO(seiten[0][0]))
    klein.thumbnail((600, 900))
    v = io.BytesIO()
    klein.save(v, "PNG", optimize=True)
    return kopfbogen, brief, v.getvalue()


def _absaetze(zeilen: list) -> str:
    """Absätze für Word: Text oder (Text, Größe in halben Punkt, fett, Abstand danach in Twips) – {Platzhalter} setzt das Bauportal
    ein, [Lücken] stehen grau zum Ausfüllen."""
    import re
    from xml.sax.saxutils import escape
    def lauf(t: str, gross: int, fett: bool) -> str:
        grau = '<w:color w:val="808080"/>'
        return "".join(f'<w:r><w:rPr><w:sz w:val="{gross}"/>{"<w:b/>" if fett else ""}{grau if x.startswith("[") else ""}</w:rPr>'
                       f'<w:t xml:space="preserve">{escape(x)}</w:t></w:r>' for x in re.split(r"(\[[^\]]*\])", t) if x)
    aus = []
    for z in zeilen:
        t, gross, fett, nach = (z, 22, False, 0) if isinstance(z, str) else z
        aus.append(f'<w:p><w:pPr><w:spacing w:after="{nach}"/></w:pPr>{lauf(t, gross, fett)}</w:p>')
    return "".join(aus)


def _tabelle(kopf: list[str], breiten: list[int], zeilen: int) -> str:
    """Eine Tabelle mit Kopfzeile (fett, grau hinterlegt) und leeren Zeilen – Breiten in mm."""
    from xml.sax.saxutils import escape
    mm = 56.7
    def zelle(t: str, b: int, k: bool) -> str:
        return (f'<w:tc><w:tcPr><w:tcW w:w="{round(b * mm)}" w:type="dxa"/>{"<w:shd w:val=\"clear\" w:fill=\"E8E8E4\"/>" if k else ""}</w:tcPr>'
                f'<w:p><w:r><w:rPr><w:sz w:val="20"/>{"<w:b/>" if k else ""}</w:rPr><w:t xml:space="preserve">{escape(t)}</w:t></w:r></w:p></w:tc>')
    reihe = lambda w, k: f'<w:tr>{"".join(zelle(t, b, k) for t, b in zip(w, breiten))}</w:tr>'
    return (f'<w:tbl><w:tblPr><w:tblStyle w:val="Tabelle"/><w:tblW w:w="{round(sum(breiten) * mm)}" w:type="dxa"/></w:tblPr>'
            f'<w:tblGrid>{"".join(f"<w:gridCol w:w=\"{round(b * mm)}\"/>" for b in breiten)}</w:tblGrid>'
            + reihe(kopf, True) + "".join(reihe([""] * len(kopf), False) for _ in range(zeilen)) + '</w:tbl><w:p/>')


def _protokoll_inhalt() -> str:
    """Protokoll einer Besprechung: Kopf mit Projekt, Datum, Ort, Teilnehmenden; Punkte als Tabelle (Nr., Gegenstand, Wer, Bis)."""
    return _absaetze([("Protokoll", 32, True, 160), ("[Anlass, z. B. Baubesprechung Nr. ]", 24, True, 200),
                      "Projekt: {projekt.nummer} {projekt.name}", "Datum: {heute}", "Ort: [ ]", "Teilnehmer:innen: [ ]", "Verteiler: Teilnehmer:innen, [ ]",
                      ("Verfasst von: {ich}", 22, False, 240)]) + _tabelle(["Nr.", "Gegenstand / Festlegung", "Wer", "Bis"], [12, 108, 25, 20], 8) + _absaetze([
                      ("Einwände gegen dieses Protokoll bitte innerhalb von 5 Werktagen nach Erhalt schriftlich – danach gilt es als anerkannt.", 18, False, 0)])


def _aktennotiz_inhalt() -> str:
    """Aktenvermerk (bisher „Aktennotiz“): Projekt, Datum, Verfasser:in, Betreff, Beteiligte, Inhalt."""
    return _absaetze([("Aktenvermerk", 32, True, 200), "Projekt: {projekt.nummer} {projekt.name}", "Datum: {heute}", "Verfasst von: {ich}",
                      "Gesprächspartner:innen: [ ]", ("Art: [Telefonat / Ortstermin / Gespräch]", 22, False, 240), ("Betreff: [ ]", 22, True, 200),
                      "[Inhalt]", "", "", ("Verteiler: [ ]", 20, False, 0)])


def _kaestchen(texte: list[str]) -> str:
    """Ankreuzkästchen (☐) je Zeile – zum Ausfüllen am Rechner oder auf dem Ausdruck."""
    return _absaetze([f"☐  {t}" for t in texte])


def _gutachten_inhalt() -> str:
    """Gutachten / Bericht (Entscheidung 07.12.2026): Titel, Angaben zum Auftrag, Gliederung nach üblichem Aufbau, Schlussformel."""
    return _absaetze([("[Gutachten / Bericht]", 36, True, 120), ("[Titel – z. B. Feuchteschaden Kellerwand]", 26, True, 360),
                      "Bauvorhaben: {projekt.nummer} {projekt.name}", "Auftraggeber:in: {bauherrschaft}", "Verfasser:in: {ich}", ("Datum: {heute}", 22, False, 360),
                      ("1  Auftrag und Fragestellung", 26, True, 120), ("[Wer hat was beauftragt, welche Fragen sind zu beantworten?]", 22, False, 240),
                      ("2  Unterlagen und Grundlagen", 26, True, 120), ("[Pläne, Verträge, Normen, Regelwerke]", 22, False, 240),
                      ("3  Ortsbesichtigung", 26, True, 120), ("[Datum, Anwesende, Wetter, Vorgehen]", 22, False, 240),
                      ("4  Feststellungen", 26, True, 120), ("[Befund – sachlich, mit Fotos und Messwerten]", 22, False, 240),
                      ("5  Bewertung", 26, True, 120), ("[Ursachen, Einordnung nach den anerkannten Regeln der Technik]", 22, False, 240),
                      ("6  Ergebnis und Empfehlung", 26, True, 120), ("[Antworten auf die Fragen, Maßnahmen, Kosten]", 22, False, 480),
                      "Ich versichere, dieses Gutachten unparteiisch und nach bestem Wissen und Gewissen erstellt zu haben.", "", "", "", "{ich}", "{buero}"])


def _kurzmitteilung_inhalt() -> str:
    """Kurzmitteilung (Kurzbrief): Empfänger:in, Bauvorhaben, was beiliegt, Kästchen wofür, kurzer Text."""
    return (_absaetze([("Kurzmitteilung", 32, True, 200), "An: [Name, Firma]", "Bauvorhaben: {projekt.nummer} {projekt.name}", ("Datum: {heute}", 22, False, 240),
                       ("Anlagen: [ ]", 22, False, 240), ("Wir senden Ihnen", 22, True, 120)])
            + _kaestchen(["zur Kenntnis", "zur Prüfung", "zur Stellungnahme", "zur Freigabe", "zur Unterschrift", "zum Verbleib",
                          "mit Dank zurück", "wie besprochen", "mit der Bitte um Rückruf"])
            + _absaetze(["", ("Bemerkung: [ ]", 22, False, 480), "Mit freundlichen Grüßen", "", "{ich}"]))


def _telefonnotiz_inhalt() -> str:
    """Telefonnotiz: wann, wer, für wen, Rückruf ja/nein, worum es ging, was zu tun ist."""
    return (_absaetze([("Telefonnotiz", 32, True, 200), "Datum, Uhrzeit: {heute}, [ ] Uhr", "Bauvorhaben: {projekt.nummer} {projekt.name}",
                       "Anrufer:in: [Name, Firma]", "Telefon: [ ]", "Für: [ ]", ("Angenommen von: {ich}", 22, False, 240)])
            + _kaestchen(["bittet um Rückruf", "ruft wieder an", "zur Kenntnis"])
            + _absaetze(["", ("Gesprächsinhalt", 22, True, 80), "[ ]", "", "", ("Zu erledigen", 22, True, 80), "[ ]", "", ("Erledigt am: [ ]  von: [ ]", 20, False, 0)]))


def _xlsx_rahmen(titel: str, farbe: str, logo: bytes | None, blatt: str = "Tabelle"):
    """Arbeitsmappe im Stil des Büros: oben Büro, Titel, Projekt und Stand, rechts das Logo; Kopf- und Fußzeile mit Büro, Projekt und
    „Seite x von y“ (Platzhalter setzt das Bauportal ein). Gibt Mappe, Blatt und die Hilfen für Kopfzeilen und Ränder zurück."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    wb = Workbook(); ws = wb.active; ws.title = blatt
    f = (farbe or "#2f6f4f").lstrip("#").upper()
    rand = Side(style="thin", color="B0B0B0")
    def stil(ws):
        ws["A1"] = "{buero.name}"; ws["A1"].font = Font(bold=True, size=14, color=f)
        ws["A2"] = titel; ws["A2"].font = Font(bold=True, size=12)
        ws["A3"] = "{projekt.nummer} {projekt.name} · Stand: {heute}"; ws["A3"].font = Font(size=9, color="707070")
        if logo:
            from openpyxl.drawing.image import Image as XImage
            from PIL import Image
            b = Image.open(io.BytesIO(logo)); b.thumbnail((220, 60)); t = io.BytesIO(); b.save(t, "PNG")
            ws.add_image(XImage(t), "F1")
        ws.page_setup.orientation = "landscape"; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0; ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.oddHeader.left.text = "{buero.name}"; ws.oddHeader.right.text = "{projekt.nummer} {projekt.name}"
        ws.oddFooter.left.text = titel; ws.oddFooter.right.text = "Seite &P von &N"
    def kopfzeile(ws, zeile: int, kopf: list[str]):
        for i, t in enumerate(kopf, 1):
            c = ws.cell(row=zeile, column=i, value=t)
            c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor=f); c.alignment = Alignment(vertical="center", wrap_text=True)
            c.border = Border(top=rand, bottom=rand, left=rand, right=rand)
        ws.freeze_panes = ws.cell(row=zeile + 1, column=1)
        ws.print_title_rows = f"{zeile}:{zeile}"
    def raster(ws, von: int, bis: int, spalten: int):
        for r in range(von, bis + 1):
            for i in range(1, spalten + 1):
                ws.cell(row=r, column=i).border = Border(top=rand, bottom=rand, left=rand, right=rand)
    def breiten(ws, b: list[int]):
        from openpyxl.utils import get_column_letter
        for i, x in enumerate(b, 1):
            ws.column_dimensions[get_column_letter(i)].width = x
    stil(ws)
    return wb, ws, {"stil": stil, "kopfzeile": kopfzeile, "raster": raster, "breiten": breiten, "fett": lambda c: setattr(c, "font", Font(bold=True)), "farbe": f}


def _xlsx_speichern(wb) -> bytes:
    aus = io.BytesIO(); wb.save(aus); return aus.getvalue()


def _xlsx_flaechen(farbe: str, logo: bytes | None) -> bytes:
    """Flächen nach DIN 277 und Wohnfläche nach WoFlV: je Raum Nutzungsgruppe (NUF 1–7, TF 8, VF 9), Fläche und Anrechnungsfaktor;
    darunter die Summen je Gruppe und die Wohnfläche (Fläche × Faktor)."""
    wb, ws, h = _xlsx_rahmen("Flächen nach DIN 277 / Wohnfläche nach WoFlV", farbe, logo, "Flächen")
    kopf = ["Raum-Nr.", "Raum", "Geschoss", "Nutzung (DIN 277)", "Fläche m²", "Faktor WoFlV", "Wohnfläche m²", "Bemerkung"]
    h["kopfzeile"](ws, 5, kopf); h["raster"](ws, 6, 45, len(kopf)); h["breiten"](ws, [10, 30, 10, 18, 12, 12, 14, 28])
    from openpyxl.worksheet.datavalidation import DataValidation
    gruppen = ["NUF 1 Wohnen und Aufenthalt", "NUF 2 Büroarbeit", "NUF 3 Produktion", "NUF 4 Lagern", "NUF 5 Bildung", "NUF 6 Heilen", "NUF 7 Sonstige",
               "TF 8 Technik", "VF 9 Verkehr"]
    dv = DataValidation(type="list", formula1='"' + ",".join(g.split(" ", 2)[0] + " " + g.split(" ", 2)[1] for g in gruppen) + '"', allow_blank=True)
    ws.add_data_validation(dv); dv.add("D6:D45")
    for r in range(6, 46):
        ws.cell(row=r, column=5).number_format = "#,##0.00"; ws.cell(row=r, column=6).number_format = "0.00"
        ws.cell(row=r, column=7, value=f'=IF(E{r}="","",E{r}*IF(F{r}="",1,F{r}))').number_format = "#,##0.00"
    z = 47
    ws.cell(row=z, column=2, value="Summen nach DIN 277"); h["fett"](ws.cell(row=z, column=2))
    for i, g in enumerate(gruppen):
        k = " ".join(g.split(" ", 2)[:2])
        ws.cell(row=z + 1 + i, column=2, value=g)
        ws.cell(row=z + 1 + i, column=5, value=f'=SUMIF($D$6:$D$45,"{k}",$E$6:$E$45)').number_format = "#,##0.00"
    n = z + 1 + len(gruppen)
    ws.cell(row=n, column=2, value="Nutzungsfläche NUF (1–7)"); ws.cell(row=n, column=5, value=f"=SUM(E{z + 1}:E{z + 7})").number_format = "#,##0.00"
    ws.cell(row=n + 1, column=2, value="Netto-Raumfläche NRF"); ws.cell(row=n + 1, column=5, value=f"=SUM(E{z + 1}:E{z + 9})").number_format = "#,##0.00"
    ws.cell(row=n + 2, column=2, value="Wohnfläche nach WoFlV"); ws.cell(row=n + 2, column=7, value="=SUM(G6:G45)").number_format = "#,##0.00"
    for c in (ws.cell(row=n, column=2), ws.cell(row=n + 1, column=2), ws.cell(row=n + 2, column=2)):
        h["fett"](c)
    ws.cell(row=n + 4, column=2, value="Faktor WoFlV: 1 = voll (lichte Höhe ab 2 m), 0,5 = 1–2 m Höhe sowie Wintergärten, Schwimmbäder (unbeheizt), 0,25 = Balkone, Loggien, Terrassen (in der Regel), 0 = unter 1 m")
    return _xlsx_speichern(wb)


def _xlsx_aufmass(farbe: str, logo: bytes | None) -> bytes:
    """Aufmaß und Regiebericht: Blatt „Aufmaß“ (Position, Ort, Anzahl × Länge × Breite × Höhe = Menge) und Blatt „Regiebericht“
    (Lohn, Material, Geräte mit Betrag und Summe, Unterschriften)."""
    wb, ws, h = _xlsx_rahmen("Aufmaß", farbe, logo, "Aufmaß")
    kopf = ["Pos.", "Bezeichnung", "Ort / Achse", "Anzahl", "Länge m", "Breite m", "Höhe m", "Menge", "Einheit", "Bemerkung"]
    h["kopfzeile"](ws, 5, kopf); h["raster"](ws, 6, 45, len(kopf)); h["breiten"](ws, [9, 32, 16, 8, 9, 9, 9, 11, 8, 24])
    for r in range(6, 46):
        for c in (5, 6, 7):
            ws.cell(row=r, column=c).number_format = "#,##0.000"
        ws.cell(row=r, column=8, value=f'=IF(AND(D{r}="",E{r}="",F{r}="",G{r}=""),"",IF(D{r}="",1,D{r})*IF(E{r}="",1,E{r})*IF(F{r}="",1,F{r})*IF(G{r}="",1,G{r}))').number_format = "#,##0.000"
    from openpyxl.styles import Font
    rb = wb.create_sheet("Regiebericht"); h["stil"](rb); rb["A2"] = "Regiebericht (Stundenlohnarbeiten)"
    rb["A4"] = "Datum: [ ]   Firma: [ ]   Auftrag / LV: [ ]"; rb["A4"].font = Font(size=10)
    kopf2 = ["Art", "Bezeichnung / Name", "Qualifikation", "Menge / Std.", "Einheit", "Satz €", "Betrag €", "Bemerkung"]
    h["kopfzeile"](rb, 6, kopf2); h["raster"](rb, 7, 30, len(kopf2)); h["breiten"](rb, [10, 30, 16, 12, 9, 11, 13, 24])
    for i, art in enumerate(["Lohn"] * 8 + ["Material"] * 8 + ["Gerät"] * 8):
        r = 7 + i
        rb.cell(row=r, column=1, value=art)
        rb.cell(row=r, column=6).number_format = "#,##0.00"
        rb.cell(row=r, column=7, value=f'=IF(D{r}*F{r}=0,"",D{r}*F{r})').number_format = "#,##0.00"
    rb.cell(row=31, column=6, value="Summe netto"); h["fett"](rb.cell(row=31, column=6))
    rb.cell(row=31, column=7, value="=SUM(G7:G30)").number_format = "#,##0.00"; h["fett"](rb.cell(row=31, column=7))
    rb["A34"] = "Ausgeführt (Firma): ____________________"; rb["E34"] = "Anerkannt (Bauleitung): ____________________"
    rb["A35"] = "Die Anerkennung bestätigt Art und Umfang der Arbeiten, nicht die Vergütungspflicht dem Grunde nach (§ 15 VOB/B)."; rb["A35"].font = Font(size=8, color="707070")
    return _xlsx_speichern(wb)


def _xlsx_kosten(farbe: str, logo: bytes | None) -> bytes:
    """Kosten nach DIN 276 (Fassung 2018): Kostengruppen der ersten und zweiten Ebene (Bauwerk 300/400 in der zweiten), je Stufe
    Kostenschätzung, -berechnung, -anschlag und -feststellung; Summen je Hauptgruppe und gesamt, Abweichung Feststellung zu Berechnung."""
    wb, ws, h = _xlsx_rahmen("Kosten nach DIN 276", farbe, logo, "Kosten DIN 276")
    kopf = ["KG", "Bezeichnung", "Kostenschätzung €", "Kostenberechnung €", "Kostenanschlag €", "Kostenfeststellung €", "Abweichung zur Berechnung €", "Bemerkung"]
    h["kopfzeile"](ws, 5, kopf); h["breiten"](ws, [7, 42, 16, 17, 16, 18, 18, 24])
    gruppen = [("100", "Grundstück", []), ("200", "Vorbereitende Maßnahmen", []),
               ("300", "Bauwerk – Baukonstruktionen", [("310", "Baugrube / Erdbau"), ("320", "Gründung, Unterbau"), ("330", "Außenwände / Vertikale Baukonstruktionen, außen"),
                ("340", "Innenwände / Vertikale Baukonstruktionen, innen"), ("350", "Decken / Horizontale Baukonstruktionen"), ("360", "Dächer"), ("370", "Infrastrukturanlagen"),
                ("380", "Baukonstruktive Einbauten"), ("390", "Sonstige Maßnahmen für Baukonstruktionen")]),
               ("400", "Bauwerk – Technische Anlagen", [("410", "Abwasser-, Wasser-, Gasanlagen"), ("420", "Wärmeversorgungsanlagen"), ("430", "Raumlufttechnische Anlagen"),
                ("440", "Elektrische Anlagen"), ("450", "Kommunikations-, sicherheits- und informationstechnische Anlagen"), ("460", "Förderanlagen"),
                ("470", "Nutzungsspezifische und verfahrenstechnische Anlagen"), ("480", "Gebäude- und Anlagenautomation"), ("490", "Sonstige Maßnahmen für technische Anlagen")]),
               ("500", "Außenanlagen und Freiflächen", []), ("600", "Ausstattung und Kunstwerke", []), ("700", "Baunebenkosten", []), ("800", "Finanzierung", [])]
    from openpyxl.styles import PatternFill
    hell = PatternFill("solid", fgColor="EEF2EF")
    r, haupt = 6, []
    for kg, name, unter in gruppen:
        ws.cell(row=r, column=1, value=kg); ws.cell(row=r, column=2, value=name)
        for c in (1, 2): h["fett"](ws.cell(row=r, column=c))
        kopfzeile = r; r += 1
        for ukg, uname in unter:
            ws.cell(row=r, column=1, value=ukg); ws.cell(row=r, column=2, value="   " + uname); r += 1
        for c in range(3, 7):
            col = "CDEF"[c - 3]
            if unter:
                ws.cell(row=kopfzeile, column=c, value=f"=SUM({col}{kopfzeile + 1}:{col}{r - 1})")
            h["fett"](ws.cell(row=kopfzeile, column=c))
        for zeile in range(kopfzeile, r):
            for c in range(3, 8):
                ws.cell(row=zeile, column=c).number_format = "#,##0.00"
            ws.cell(row=zeile, column=7, value=f'=IF(OR(D{zeile}="",F{zeile}=""),"",F{zeile}-D{zeile})')
            if zeile == kopfzeile:
                for c in range(1, 9): ws.cell(row=zeile, column=c).fill = hell
        haupt.append(kopfzeile)
    h["raster"](ws, 6, r - 1, len(kopf))
    ws.cell(row=r, column=2, value="Gesamtkosten (100–800)"); h["fett"](ws.cell(row=r, column=2))
    ws.cell(row=r + 1, column=2, value="Bauwerkskosten (300 + 400)"); h["fett"](ws.cell(row=r + 1, column=2))
    for c in range(3, 8):
        col = "CDEFG"[c - 3]
        ws.cell(row=r, column=c, value="=" + "+".join(f"N({col}{z})" for z in haupt)).number_format = "#,##0.00"
        ws.cell(row=r + 1, column=c, value=f"=N({col}{haupt[2]})+N({col}{haupt[3]})").number_format = "#,##0.00"
        h["fett"](ws.cell(row=r, column=c)); h["fett"](ws.cell(row=r + 1, column=c))
    ws.cell(row=r + 3, column=2, value="Beträge brutto oder netto einheitlich angeben – hier: [brutto / netto]")
    return _xlsx_speichern(wb)


def _xlsx_buero(farbe: str, logo: bytes | None) -> bytes:
    """Tabelle im Stil des Büros: oben Logo und Büro, Projekt und Stand, darunter eine Tabelle mit Kopfzeile in der Farbe des Büros."""
    wb, ws, h = _xlsx_rahmen("Tabelle", farbe, logo)
    kopf = ["Nr.", "Bezeichnung", "Menge", "Einheit", "Einzelpreis €", "Gesamt €", "Bemerkung"]
    h["kopfzeile"](ws, 5, kopf); h["raster"](ws, 6, 25, len(kopf)); h["breiten"](ws, [8, 44, 10, 9, 14, 14, 28])
    for r in range(6, 26):
        ws.cell(row=r, column=6, value=f"=IF(C{r}*E{r}=0,\"\",C{r}*E{r})").number_format = "#,##0.00"
        ws.cell(row=r, column=5).number_format = "#,##0.00"
    ws.cell(row=26, column=5, value="Summe"); h["fett"](ws.cell(row=26, column=5))
    ws.cell(row=26, column=6, value="=SUM(F6:F25)").number_format = "#,##0.00"; h["fett"](ws.cell(row=26, column=6))
    return _xlsx_speichern(wb)


def _pptx_buero(farbe: str, logo: bytes | None) -> bytes:
    """Präsentation im Stil des Büros (16:9): Titelfolie mit Logo, Projekt und Datum, dazu eine Inhaltsfolie – Farbe des Büros als Band."""
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.util import Emu, Pt
    f = RGBColor.from_string((farbe or "#2f6f4f").lstrip("#").upper())
    pr = Presentation(); pr.slide_width, pr.slide_height = Emu(12192000), Emu(6858000)
    W, H = pr.slide_width, pr.slide_height
    def band(folie, hoch):
        s = folie.shapes.add_shape(1, 0, 0, W, hoch); s.fill.solid(); s.fill.fore_color.rgb = f; s.line.fill.background()
    def text(folie, x, y, b, h, t, gross, fett=False, weiss=False):
        tf = folie.shapes.add_textbox(x, y, b, h).text_frame; tf.word_wrap = True
        p = tf.paragraphs[0]; p.text = t; p.font.size = Pt(gross); p.font.bold = fett
        if weiss: p.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    def bild(folie):
        if logo:
            folie.shapes.add_picture(io.BytesIO(logo), W - Emu(2600000), Emu(300000), height=Emu(700000))
    t = pr.slides.add_slide(pr.slide_layouts[6])
    band(t, Emu(1800000)); bild(t)
    text(t, Emu(700000), Emu(2400000), W - Emu(1400000), Emu(1200000), "[Titel der Präsentation]", 40, True)
    text(t, Emu(700000), Emu(3600000), W - Emu(1400000), Emu(600000), "{projekt.nummer} {projekt.name}", 22)
    text(t, Emu(700000), Emu(4300000), W - Emu(1400000), Emu(600000), "{buero.name} · {heute}", 16)
    i = pr.slides.add_slide(pr.slide_layouts[6])
    band(i, Emu(250000)); bild(i)
    text(i, Emu(700000), Emu(450000), W - Emu(3600000), Emu(900000), "[Überschrift]", 30, True)
    text(i, Emu(700000), Emu(1500000), W - Emu(1400000), Emu(4200000), "[Inhalt]", 20)
    text(i, Emu(700000), H - Emu(600000), W - Emu(1400000), Emu(400000), "{buero.name} · {projekt.name}", 11)
    pr.core_properties.title = pr.core_properties.author = pr.core_properties.last_modified_by = ""
    aus = io.BytesIO(); pr.save(aus); return aus.getvalue()


def _farbe_aus_logo(logo: bytes) -> str:
    """Die Farbe des Büros aus dem Logo: der häufigste kräftige, nicht zu helle Farbton – sonst ein ruhiges Grün."""
    from PIL import Image
    b = Image.open(io.BytesIO(logo)).convert("RGBA"); b.thumbnail((120, 120))   # das Logo ist beim Hochladen schon als Bild geprüft
    zahl: dict = {}
    for r, g, bl, al in b.getdata():
        if al < 200 or max(r, g, bl) > 225 or max(r, g, bl) - min(r, g, bl) < 40:
            continue
        k = (r // 16 * 16, g // 16 * 16, bl // 16 * 16); zahl[k] = zahl.get(k, 0) + 1
    if not zahl:
        return "#2f6f4f"
    r, g, bl = max(zahl, key=zahl.get)
    return f"#{r:02x}{g:02x}{bl:02x}"


class Buerodokument(BaseModel):
    art: str                     # brief · brief_a · protokoll · aktennotiz · gutachten · kurzmitteilung · telefonnotiz · kopfbogen (Word)
                                 # tabelle · flaechen · aufmass · kosten (Excel) · praesentation (PowerPoint)
    briefbogen: str | None = None  # PDF des Briefbogens als Base64 (Word, Papier „briefbogen“ und „raender“)
    unterlegt: bool = True       # alt: Briefbogen hinterlegen – sonst nur seine Ränder
    papier: str = ""             # briefbogen (hinterlegt) · raender (Druck auf Briefpapier) · kopf (Bürokopf aus Logo und Bürodaten); leer: nach unterlegt
    absender: str = ""
    farbe: str = ""              # #rrggbb (Excel, PowerPoint)
    logo: str | None = None      # PNG als Base64 (Excel, PowerPoint, Bürokopf)
    kopf: dict[str, str] = {}    # Bürokopf: name, anschrift, kontakt, bank
    empfaenger: list[str] = []   # Brief: Anschrift (im Projekt die Bauherr:in) – leer: Lücken zum Ausfüllen
    betreff: str = ""            # Brief: Betreff (im Projekt mit dem Bauvorhaben)


_WORD = {"brief", "brief_a", "protokoll", "aktennotiz", "gutachten", "kurzmitteilung", "telefonnotiz", "kopfbogen"}
_EXCEL = {"tabelle": _xlsx_buero, "flaechen": _xlsx_flaechen, "aufmass": _xlsx_aufmass, "kosten": _xlsx_kosten}


@app.post("/buerodokument")
def buerodokument(a: Buerodokument, x_schluessel: str | None = Header(default=None)):
    """Vorlagen des Büros zum Neu-Erstellen (Wunsch 07.12.2026, vervollständigt 19.12.2026): Word – Brief nach DIN 5008 Form A und B,
    Protokoll, Aktenvermerk, Gutachten/Bericht, Kurzmitteilung, Telefonnotiz, leeres Blatt; je Vorlage das Papier: Briefbogen hinterlegt,
    nur seine Ränder (Druck auf Briefpapier) oder der Bürokopf aus Logo und Bürodaten (auch ohne Briefbogen-PDF). Excel – Tabelle,
    Flächen DIN 277/WoFlV, Aufmaß und Regiebericht, Kosten DIN 276; Präsentation. {Platzhalter} setzt das Bauportal danach ein."""
    _pruefe(x_schluessel)
    logo = base64.b64decode(a.logo) if a.logo else None
    farbe = a.farbe or (_farbe_aus_logo(logo) if logo else "")
    if a.art in _EXCEL:
        return Response(_EXCEL[a.art](farbe, logo), media_type="application/octet-stream")
    if a.art == "praesentation":
        return Response(_pptx_buero(farbe, logo), media_type="application/octet-stream")
    if a.art not in _WORD:
        raise Fehler("Diese Vorlage gibt es nicht", 400)
    papier = a.papier or ("briefbogen" if a.unterlegt else "raender")
    form = "A" if a.art == "brief_a" else "B"
    mm = 56.7
    if papier == "kopf":
        seiten, kopf_mm = [], 0.0
        kopf = {**a.kopf, "logo": logo, "oben_mm": 27 if form == "A" else 45}
        oben = round((27 if form == "A" else 45) * mm)
    else:
        seiten = _briefbogen_seiten(_formular_pdf(a.briefbogen)) if a.briefbogen else []
        kopf_mm, kopf = (seiten[0][1] * 297 if seiten else 0), None
        oben = round(max(27 if form == "A" and not seiten else 45, kopf_mm + 12) * mm)
    brief = lambda: _brief_inhalt(oben, kopf_mm, a.absender, form, a.empfaenger or None, a.betreff)
    inhalt = {"brief": brief, "brief_a": brief, "protokoll": _protokoll_inhalt, "aktennotiz": _aktennotiz_inhalt, "gutachten": _gutachten_inhalt,
              "kurzmitteilung": _kurzmitteilung_inhalt, "telefonnotiz": _telefonnotiz_inhalt, "kopfbogen": lambda: "<w:p/>"}[a.art]
    paket = _docx_paket(seiten, inhalt(), papier == "briefbogen", kopf)
    return Response(paket, media_type="application/octet-stream")


class Briefbogen(BaseModel):
    inhalt: str         # PDF als Base64
    absender: str = ""  # Rücksendeangabe im Geschäftsbrief (Büro · Straße · PLZ Ort)


@app.post("/briefbogen")
def briefbogen(a: Briefbogen, x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    docx, brief, vorschau = briefbogen_docx(_formular_pdf(a.inhalt), a.absender)
    return {"docx": base64.b64encode(docx).decode(), "brief": base64.b64encode(brief).decode(), "vorschau": base64.b64encode(vorschau).decode()}


class BildPng(BaseModel):
    inhalt: str         # Bild als Base64 (PNG, JPG, WebP)
    breite: int = 1200  # höchstens so breit und hoch (Bildpunkte)


@app.post("/bild/png")
def bild_png(a: BildPng, x_schluessel: str | None = Header(default=None)):
    """Ein Bild als PNG, verkleinert auf höchstens breite × breite – z. B. das Logo aus dem bisherigen Bauportal (dort auch JPG)."""
    _pruefe(x_schluessel)
    from PIL import Image, ImageOps
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(a.inhalt))))
    except Exception as e:  # noqa: BLE001
        raise Fehler("Das Bild ließ sich nicht lesen (PNG, JPG oder WebP)", 415) from e
    im.thumbnail((max(16, min(a.breite, 4000)),) * 2)
    aus = io.BytesIO(); im.convert("RGBA").save(aus, "PNG", optimize=True)
    return {"png": base64.b64encode(aus.getvalue()).decode()}


class Unterlegen(BaseModel):
    briefbogen: str          # PDF als Base64
    pdf: str | None = None   # der Ausdruck als Base64 – ohne: nur die Ränder des Briefbogens
    alle: bool = False       # auch unter die Folgeseiten (dann Seite 2 des Briefbogens, wenn er eine hat)


@app.post("/briefbogen/unterlegen")
def briefbogen_unterlegen(a: Unterlegen, x_schluessel: str | None = Header(default=None)):
    """Ausdruck auf dem Briefbogen (wie bisher das LV-Deckblatt): ohne pdf die Ränder in mm, die Kopf und Fuß frei lassen
    (oben mindestens 45, unten mindestens 20, je 12 mm Abstand – wie die Word-Vorlage); mit pdf der Ausdruck mit dem Briefbogen
    darunter – Seite 1 unter Seite 1, mit alle die Folgeseiten auf Seite 2 des Briefbogens (sonst wieder Seite 1). Gespeichert wird nichts."""
    _pruefe(x_schluessel)
    import pypdfium2 as pdfium
    from pypdf import PdfReader, PdfWriter
    bb = _formular_pdf(a.briefbogen)
    with _PDFIUM:
        p = pdfium.PdfDocument(bb)
        try:
            if len(p) < 1:
                raise Fehler("Der Briefbogen hat keine Seite", 422)
            _png, kopf, fuss = _briefbogen_seite(p[0])
        finally:
            p.close()
    oben, unten = round(max(45, kopf * 297 + 12)), round(max(20, (1 - fuss) * 297 + 12))
    if not a.pdf:
        return {"oben": oben, "unten": unten}
    unter = PdfReader(io.BytesIO(bb)).pages
    w = PdfWriter()
    for i, seite in enumerate(PdfReader(io.BytesIO(_formular_pdf(a.pdf))).pages):
        if i and not a.alle:
            w.add_page(seite)
            continue
        neu = w.add_blank_page(float(seite.mediabox.width), float(seite.mediabox.height))
        b = unter[1 if i and len(unter) > 1 else 0]
        _auflegen(neu, b, float(b.mediabox.width), float(b.mediabox.height))   # erst der Briefbogen …
        neu.merge_page(seite)                                                      # … dann der Ausdruck darüber
    aus = io.BytesIO(); w.write(aus)
    return Response(aus.getvalue(), media_type="application/pdf")


@app.post("/leer")
def leer(a: Leer, x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    return Response(leere_datei(a.art), media_type="application/octet-stream")


# ---------- Platzhalter in Office-Vorlagen (Wunsch 01.12.2026): {projekt.name}, {heute}, {eigen.gruss} … ----------
# Ohne werte: welche Platzhalter in der Datei stehen. Mit werte: die Datei mit eingesetzten Werten (unbekannte bleiben stehen).
# Word zerlegt Text oft in mehrere Läufe („{pro“ „jekt.name}“): ein Absatz mit Platzhalter kommt deshalb ganz in seinen ersten Lauf –
# die Schrift des Absatzanfangs gilt dann für den ganzen Absatz.
class Platzhalter(BaseModel):
    inhalt: str
    werte: dict[str, str] | None = None


_PH = re.compile(r"\{([a-z0-9_.:|]+)\}")
_TEILE = {"docx": (r"word/(document|header\d*|footer\d*)\.xml", r"<w:p[ >].*?</w:p>", r"(<w:t(?:\s[^>]*)?>)(.*?)(</w:t>)"),
          "pptx": (r"ppt/slides/slide\d+\.xml", r"<a:p>.*?</a:p>", r"(<a:t>)(.*?)(</a:t>)"),
          "xlsx": (r"xl/sharedStrings\.xml", r"<si>.*?</si>", r"(<t(?:\s[^>]*)?>)(.*?)(</t>)"),
          # Zellen mit Text direkt im Blatt (inlineStr – so schreibt openpyxl ohne sharedStrings, 19.12.2026)
          "xlsx_zelle": (r"xl/worksheets/sheet\d+\.xml", r"<is>.*?</is>", r"(<t(?:\s[^>]*)?>)(.*?)(</t>)"),
          # Kopf- und Fußzeilen der Blätter (19.12.2026): der Text steht als Ganzes im Element (Steuerzeichen wie &P bleiben)
          "xlsx_kopf": (r"xl/worksheets/sheet\d+\.xml", r"<(?:odd|even|first)(?:Header|Footer)>.*?</(?:odd|even|first)(?:Header|Footer)>", r"(<(?:odd|even|first)(?:Header|Footer)>)(.*?)(</(?:odd|even|first)(?:Header|Footer)>)"),
          "odf": (r"(content|styles)\.xml", r"<text:p[ >].*?</text:p>", None)}


def _ph_absatz(p, lauf, werte, gefunden):
    import html
    if lauf is None:   # OpenDocument: Platzhalter, die ganz in einem Textstück stehen
        def ersetze(m):
            gefunden.add(m.group(1))
            return html.escape(werte[m.group(1)], quote=False) if werte is not None and m.group(1) in werte else m.group(0)
        return re.sub(r">([^<]*)<", lambda t: ">" + _PH.sub(ersetze, t.group(1)) + "<", p)
    ts = list(re.finditer(lauf, p, re.S))
    text = "".join(html.unescape(t.group(2)) for t in ts)
    keys = _PH.findall(text)
    if not keys:
        return p
    gefunden.update(keys)
    if werte is None:
        return p
    neu = _PH.sub(lambda m: werte.get(m.group(1), m.group(0)), text)
    if neu == text:
        return p
    out, zuletzt = [], 0
    for i, t in enumerate(ts):
        tag = t.group(1)
        if i == 0 and tag.startswith("<w:t") and "xml:space" not in tag:
            tag = tag.replace("<w:t", '<w:t xml:space="preserve"', 1)
        out += [p[zuletzt:t.start()], tag, html.escape(neu, quote=False) if i == 0 else "", t.group(3)]
        zuletzt = t.end()
    out.append(p[zuletzt:])
    return "".join(out)


@app.post("/platzhalter")
def platzhalter(a: Platzhalter, x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    import zipfile
    try:
        daten = base64.b64decode(a.inhalt, validate=True)
        z = zipfile.ZipFile(io.BytesIO(daten))
    except (binascii.Error, ValueError, zipfile.BadZipFile):
        raise Fehler("Die Vorlage ist keine Office-Datei") from None
    namen = z.namelist()
    art = "docx" if "word/document.xml" in namen else "pptx" if "ppt/presentation.xml" in namen else "xlsx" if "xl/workbook.xml" in namen else "odf" if "content.xml" in namen else ""
    if not art:
        return {"schluessel": []} if a.werte is None else Response(daten, media_type="application/octet-stream")
    teile = [_TEILE[art]] + ([_TEILE["xlsx_zelle"], _TEILE["xlsx_kopf"]] if art == "xlsx" else [])
    gefunden, aus = set(), io.BytesIO()
    # in Excel-Kopfzeilen ist „&“ ein Steuerzeichen – eingesetzte Werte dort mit „&&“
    kopfwerte = {k: v.replace("&", "&&") for k, v in a.werte.items()} if a.werte is not None else None
    with zipfile.ZipFile(aus, "w", zipfile.ZIP_DEFLATED) as neu:
        for info in z.infolist():
            b = z.read(info.filename)
            for teil, absatz, lauf in teile:
                if re.fullmatch(teil, info.filename):
                    x = b.decode("utf-8")
                    w = kopfwerte if absatz.startswith("<(?:odd") else a.werte
                    x = re.sub(absatz, lambda m: _ph_absatz(m.group(0), lauf, w, gefunden), x, flags=re.S)
                    b = x.encode("utf-8")
            # mimetype von OpenDocument steht unkomprimiert vorn
            neu.writestr(info, b, compress_type=zipfile.ZIP_STORED if info.filename == "mimetype" else zipfile.ZIP_DEFLATED)
    if a.werte is None:
        return {"schluessel": sorted(gefunden)}
    return Response(aus.getvalue(), media_type="application/octet-stream")


# ---------- Amtliche Vordrucke (Bauantrag): Formularfelder lesen und ausfüllen – gespeichert wird hier nichts ----------
class Formular(BaseModel):
    inhalt: str                          # PDF als Base64
    werte: dict[str, str | bool] = {}    # Feldname → Text; Kästchen: true/false oder Zustand („/4“)
    ueberlagen: str | None = None        # PDF als Base64: Seite n wird auf Seite n gelegt (eingedruckte Werte bei Vordrucken ohne Felder)


def _formular_pdf(inhalt: str) -> bytes:
    try:
        daten = base64.b64decode(inhalt, validate=True)
    except (binascii.Error, ValueError):
        raise Fehler("Der Inhalt der Datei ist nicht lesbar") from None
    if len(daten) > LESEN_GRENZE:
        raise Fehler("Die Datei ist größer als 40 MB", 413)
    if not daten.startswith(b"%PDF"):
        raise Fehler("Ein Vordruck muss ein PDF sein", 415)
    return daten


def formularfelder(daten: bytes) -> list[dict]:
    """Felder eines PDF-Formulars in der Reihenfolge des Formulars: Name, Beschriftung (Tooltip), Art (text · kreuz · wahl),
    Zustand für „angekreuzt“, mögliche Zustände (Optionsfelder) und Seite."""
    from pypdf import PdfReader
    rd = PdfReader(io.BytesIO(daten))
    seite_von: dict[str, int] = {}
    lagen: dict[str, list[dict]] = {}   # wo jedes Feld auf dem Blatt steht (Anteil der Seite, y von oben) – für „Im PDF ausfüllen“ (wie bisher)
    for i, s in enumerate(rd.pages):
        bx = s.mediabox
        x0, y0, bw, bh = float(bx.left), float(bx.bottom), float(bx.width) or 1.0, float(bx.height) or 1.0
        for a in s.get("/Annots") or []:
            o = a.get_object()
            n = o.get("/T") or (o.get("/Parent") or {}).get("/T") if hasattr(o, "get") else None
            if n is not None:
                seite_von.setdefault(str(n), i + 1)
                r = o.get("/Rect")
                if r and len(r) == 4:
                    lx, ly, rx, ry = (float(v) for v in r)
                    ap = (o.get("/AP") or {}).get("/N") if hasattr(o.get("/AP") or {}, "get") else None
                    an = next((str(k) for k in (ap.keys() if hasattr(ap, "keys") else []) if str(k) != "/Off"), "")
                    lagen.setdefault(str(n), []).append({"seite": i + 1, "x": round((min(lx, rx) - x0) / bw, 5), "y": round(1 - (max(ly, ry) - y0) / bh, 5),
                                                         "w": round(abs(rx - lx) / bw, 5), "h": round(abs(ry - ly) / bh, 5), "an": an})
    aus = []
    for name, f in (rd.get_fields() or {}).items():
        typ = f.get("/FT")
        zustaende = [str(x) for x in (f.get("/_States_", []) or []) if x != "/Off"] if typ == "/Btn" else []
        aus.append({"name": name, "tu": str(f.get("/TU") or ""), "typ": {"/Tx": "text", "/Btn": "kreuz", "/Ch": "wahl"}.get(typ, "text"),
                    "an": (zustaende[0] if zustaende else "/Yes") if typ == "/Btn" else "", "zustaende": zustaende,
                    "radio": bool(int(f.get("/Ff") or 0) & 32768), "seite": seite_von.get(name.split(".")[-1], 0),
                    "mehrzeilig": typ == "/Tx" and bool(int(f.get("/Ff") or 0) & 4096), "lagen": lagen.get(name.split(".")[-1], [])})
    return aus


@app.post("/formular/felder")
def formular_felder(a: Formular, x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    daten = _formular_pdf(a.inhalt)
    try:
        from pypdf import PdfReader
        seiten = [[round(float(x.mediabox.width), 2), round(float(x.mediabox.height), 2)] for x in PdfReader(io.BytesIO(daten)).pages]
        return {"felder": formularfelder(daten), "seiten": seiten}
    except Exception as e:  # noqa: BLE001 – kaputtes oder verschlüsseltes PDF
        raise Fehler(f"Die Felder des Vordrucks lassen sich nicht lesen ({type(e).__name__})", 422) from e


@app.post("/formular/fuellen")
def formular_fuellen(a: Formular, x_schluessel: str | None = Header(default=None)):
    """Vordruck mit den Werten ausfüllen (wie bisher: Felder bleiben ausfüllbar, Leser zeichnen die Werte selbst)."""
    _pruefe(x_schluessel)
    daten = _formular_pdf(a.inhalt)
    from pypdf import PdfReader, PdfWriter, Transformation
    from pypdf.generic import BooleanObject, NameObject
    try:
        felder = {f["name"]: f for f in formularfelder(daten)}
        werte: dict[str, str] = {}
        for n, v in a.werte.items():
            f = felder.get(n)
            if not f:
                continue
            if f["typ"] == "kreuz":
                werte[n] = v if isinstance(v, str) and v.startswith("/") else ((f["an"] or "/Yes") if v else "/Off")
            else:
                werte[n] = str(v)
        rd = PdfReader(io.BytesIO(daten))
        for n, f in (rd.get_fields() or {}).items():   # jedes Textfeld neu zeichnen (auch leere) – sonst bleibt die alte Ansicht mit weißer Fläche
            if f.get("/FT") == "/Tx" and n not in werte:
                werte[n] = str(f.get("/V") or "")
        w = PdfWriter(clone_from=rd)
        for seite in w.pages:   # Textfelder ohne weißen Hintergrund: manche Vordrucke legen ihn über die Beschriftung („Ort, Datum“)
            for an in seite.get("/Annots") or []:
                an = an.get_object()
                ft = an.get("/FT") or (an["/Parent"].get_object().get("/FT") if an.get("/Parent") is not None else None)
                if ft == "/Tx" and an.get("/MK") is not None and "/BG" in an["/MK"]:
                    del an["/MK"]["/BG"]
            try:
                w.update_page_form_field_values(seite, werte, auto_regenerate=False)
            except Exception:  # noqa: BLE001 – Seite ohne Felder
                pass
        try:
            w._root_object["/AcroForm"][NameObject("/NeedAppearances")] = BooleanObject(True)
        except Exception:  # noqa: BLE001 – Formular ohne AcroForm
            pass
        if a.ueberlagen:
            oben = PdfReader(io.BytesIO(_formular_pdf(a.ueberlagen))).pages
            for i, s in enumerate(w.pages):
                if i < len(oben):
                    o = oben[i]
                    f = min(float(s.mediabox.width) / float(o.mediabox.width), float(s.mediabox.height) / float(o.mediabox.height))
                    s.merge_transformed_page(o, Transformation().scale(f, f).translate(float(s.mediabox.left), float(s.mediabox.bottom)))
        aus = io.BytesIO(); w.write(aus)
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001
        raise Fehler(f"Der Vordruck lässt sich nicht ausfüllen ({type(e).__name__})", 422) from e
    return Response(aus.getvalue(), media_type="application/pdf")


class Paket(BaseModel):
    teile: list[str]                  # PDFs als Base64, in dieser Reihenfolge
    kopien: list[str] | None = None   # mehrere Ausfertigungen hintereinander: je Ausfertigung eine Seite (PDF als Base64), die auf deren erste Seite kommt
    marken: list[str | None] | None = None   # Sprungmarke je Teil (Titel im Lesezeichen-Bereich des PDF-Programms), None: keine


def _auflegen(s, oben, ob, oh):
    """Eine Seite mittig und eingepasst über eine andere legen (Vermerk der Ausfertigung)."""
    from pypdf import Transformation
    sb, sh = float(s.mediabox.width), float(s.mediabox.height)
    f = min(sb / ob, sh / oh)
    s.merge_transformed_page(oben, Transformation().scale(f, f).translate(float(s.mediabox.left) + (sb - ob * f) / 2, float(s.mediabox.bottom) + (sh - oh * f) / 2))


@app.post("/pdf/zusammen")
def pdf_zusammen(a: Paket, x_schluessel: str | None = Header(default=None)):
    """Mehrere PDFs zu einem (Antragspaket) – gespeichert wird nichts."""
    _pruefe(x_schluessel)
    from pypdf import PdfReader, PdfWriter
    teile = [_formular_pdf(t) for t in a.teile]
    if not teile:
        raise Fehler("Nichts zum Zusammenfügen")
    try:
        w = PdfWriter()
        for i, t in enumerate(teile):
            m = a.marken[i] if a.marken and i < len(a.marken) else None
            w.append(PdfReader(io.BytesIO(t)), outline_item=m[:120] if m else None)
        for s in w.pages:   # Querformat (Pläne) hochkant gedreht: so druckt es auch ein Druckfenster mit fester Ausrichtung „Hochformat“ richtig (01.12.2026)
            br, ho = float(s.mediabox.width), float(s.mediabox.height)
            if (int(s.get("/Rotate") or 0) // 90) % 2:
                br, ho = ho, br
            if br > ho:
                s.rotate(90)
        aus = io.BytesIO(); w.write(aus)
        if a.kopien:   # dasselbe Paket je Ausfertigung noch einmal, jede mit ihrem Vermerk auf der ersten Seite
            eine, w = aus.getvalue(), PdfWriter()
            for k in a.kopien[:20]:
                oben = PdfReader(io.BytesIO(_formular_pdf(k))).pages[0]
                erste = len(w.pages)
                w.append(PdfReader(io.BytesIO(eine)))
                _auflegen(w.pages[erste], oben, float(oben.mediabox.width), float(oben.mediabox.height))
            aus = io.BytesIO(); w.write(aus)
    except Fehler:
        raise
    except Exception as e:  # noqa: BLE001 – kaputtes oder verschlüsseltes PDF
        raise Fehler(f"Die PDFs lassen sich nicht zusammenfügen ({type(e).__name__})", 422) from e
    return Response(aus.getvalue(), media_type="application/pdf")


# ---------- Katalogdatei *.ava (Access, z. B. sirAdos Positionen / Elemente) → Zeilen für Baudaten → Kataloge einlesen ----------
# Wie im bisherigen Bauportal: Tabelle LV (sonst Ele) als Baum über idParent – Art 1 Gewerk, 2–4 Titel, P Position, T Text;
# Langtext aus Texte.LT (sirAdos-Textformat), sonst die gekürzte Vorschau txt4TT; Preisspanne aus EPreise („von“/„mittel“/„bis“).
# Gespeichert wird nichts; die Datei ist lizenziert und bleibt beim Büro.
def _ktxt(v) -> str:
    return (v or "").replace("\r\n", "\n").replace("\r", "\n").replace("\xa0", " ").strip() if isinstance(v, str) else ""


def _sirados_lt(b) -> str | None:
    """Langtext aus dem Feld LT: Kopf b1 04 …, ab Byte 14 Länge mit Kennung (Bit 17 = UTF-16), dann der Text. None, wenn es nicht so aussieht."""
    if not isinstance(b, (bytes, bytearray)) or len(b) < 19 or b[:2] != b"\xb1\x04":
        return None
    v = int.from_bytes(b[14:18], "little")
    n = v & 0x1FFFF
    try:
        t = bytes(b[18:18 + 2 * n]).decode("utf-16-le") if v & 0x20000 else bytes(b[18:18 + n]).decode("cp1252")
    except UnicodeDecodeError:
        return None
    t = t.split("\x00", 1)[0].replace("\xad", "").replace("\x1f", "").replace("\xa0", " ")
    if not t.strip() or sum(1 for ch in t if ch.isprintable() or ch in "\n\r\t") < 0.97 * len(t):
        return None
    return _ktxt(t)


def katalog_zeilen(L: dict, T: dict, E: dict, elemente: bool) -> tuple[list[dict], str]:
    """Tabellen (Spalte → Werte, wie access_parser sie liefert) → (Zeilen in Katalog-Reihenfolge, Preisstand JJJJ-MM)."""
    texte = {}
    ids, tt, lt = T.get("ID") or [], T.get("txt4TT") or [], T.get("LT") or []
    for k, i in enumerate(ids):
        voll = _sirados_lt(lt[k]) if k < len(lt) else None
        texte[i] = voll if voll else (tt[k] if k < len(tt) else "")
    preise: dict = {}
    for i in range(len(E.get("id") or [])):
        if (E.get("Deleted") or [False] * (i + 1))[i]:
            continue
        bem = (E["Bem"][i] or "").lower()
        k = "von" if '"von"' in bem else "bis" if '"bis"' in bem else "mittel" if '"mittel"' in bem else None
        if k:
            p = preise.setdefault(E["IDParent"][i], {})
            p[k] = (E["EP"][i] or 0) / 10000   # Access-Währung: 1/10000
            p.setdefault("eh", E["Eh"][i] or "")
            if E.get("Datum") and E["Datum"][i]:
                p.setdefault("datum", str(E["Datum"][i])[:10])
    spalten = ("id", "idParent", "Nr", "Art", "OZ", "Bez", "Eh", "KG", "EP", "LTextID", "Faktor")
    zeilen = [{s: (L[s][i] if s in L and i < len(L[s]) else None) for s in spalten} for i in range(len(L.get("id") or []))]
    kinder: dict = {}
    for r in zeilen:
        kinder.setdefault(r["idParent"], []).append(r)
    for v in kinder.values():
        v.sort(key=lambda r: (r["Nr"] or 0, r["id"]))
    aus: list[dict] = []
    stand = ""
    gesehen: dict = {}

    def pos(r, voll, ebene, erbe=None):
        nonlocal stand
        lang = _ktxt(texte.get(r["LTextID"])) if r["LTextID"] else ""
        kurz = _ktxt(r["Bez"]) or (lang.split("\n", 1)[0][:200] if lang else "")
        p = preise.get(r["id"], {})
        stand = stand or p.get("datum", "")[:7]
        ep = p.get("mittel") if p.get("mittel") is not None else ((r["EP"] or 0) / 10000 or None)
        erbe = erbe or {}
        if erbe.get("element") and not lang:   # Feinelement = Bestandteil des Elements
            f = r.get("Faktor")
            lang = f"Bestandteil von „{erbe['element']}“" + (f" – Menge: {str(round(f, 3)).replace('.', ',')} × Menge des Elements ({erbe.get('einheit') or ''})" if f else "")
        aus.append({"art": "position", "ebene": ebene, "oz": voll, "kurz": kurz[:500], "lang": lang[:20000],
                    "einheit": (_ktxt(r["Eh"]) or p.get("eh") or erbe.get("einheit") or "")[:12],
                    "kg": re.sub(r"\D", "", str(r["KG"] or erbe.get("kg") or ""))[:3], "ep_von": p.get("von"), "ep_mittel": ep, "ep_bis": p.get("bis")})
        return aus[-1]

    def gehe(pid, oz_vor, ebene, erbe=None):
        for r in kinder.get(pid, []):
            art, oz = str(r["Art"] or ""), (r["OZ"] or "").strip()
            voll = f"{oz_vor}.{oz}" if oz_vor and oz else oz or oz_vor
            if art == "1":   # Gewerk; dasselbe ein zweites Mal = Altbau/Sanierung (Elemente)
                n = gesehen[oz] = gesehen.get(oz, 0) + 1
                aus.append({"art": "titel", "ebene": 0, "oz": oz if n == 1 else f"A{oz}", "kurz": _ktxt(r["Bez"]) or f"Gewerk {oz}"})
                gehe(r["id"], "", 1)
            elif art == "4" and elemente:   # Element: selbst eine Position, seine Feinelemente darunter
                e = pos(r, voll, ebene)
                gehe(r["id"], voll, ebene + 1, {"element": e["kurz"], "einheit": e["einheit"], "kg": e["kg"]})
            elif art in ("2", "3", "4"):
                aus.append({"art": "titel", "ebene": ebene, "oz": voll, "kurz": _ktxt(r["Bez"]) or f"Titel {oz}"})
                gehe(r["id"], voll, ebene + 1)
            elif art == "P":
                pos(r, voll, ebene, erbe)
            elif art != "T":   # Texte (Vorbemerkungen) gehören nicht in den Positionskatalog
                gehe(r["id"], oz_vor, ebene, erbe)

    gehe(0, "", 0)
    return aus, stand


class Katalog(BaseModel):
    name: str
    inhalt: str


@app.post("/katalog/ava")
def katalog_ava(a: Katalog, x_schluessel: str | None = Header(default=None)):
    _pruefe(x_schluessel)
    try:
        daten = base64.b64decode(a.inhalt, validate=True)
    except (binascii.Error, ValueError):
        raise Fehler("Der Inhalt der Datei ist nicht lesbar") from None
    import logging
    import tempfile
    logging.getLogger("access_parser").setLevel(logging.CRITICAL)
    from access_parser import AccessParser
    with tempfile.NamedTemporaryFile(suffix=".ava") as f:
        f.write(daten)
        f.flush()
        try:
            db = AccessParser(f.name)
            if "Texte" not in db.catalog or ("LV" not in db.catalog and "Ele" not in db.catalog):
                raise Fehler("Das ist kein Katalog (die Tabellen „LV“ bzw. „Ele“ und „Texte“ fehlen)", 422)
            L, elemente = (db.parse_table("LV") if "LV" in db.catalog else {}), False
            if not (L.get("id") or []) and "Ele" in db.catalog:
                L, elemente = db.parse_table("Ele"), True
            zeilen, stand = katalog_zeilen(L, db.parse_table("Texte"), db.parse_table("EPreise") if "EPreise" in db.catalog else {}, elemente)
        except Fehler:
            raise
        except Exception as e:  # noqa: BLE001 – keine Access-Datei oder beschädigt
            raise Fehler(f"Die Katalogdatei lässt sich nicht lesen ({type(e).__name__})", 422) from e
    if not any(z["art"] == "position" for z in zeilen):
        raise Fehler("Im Katalog stehen keine Positionen", 422)
    return {"zeilen": zeilen, "stand": stand}


class Kennwort(BaseModel):
    inhalt: str          # das PDF (base64)
    kennwort: str


@app.post("/pdf/kennwort")
def pdf_kennwort(a: Kennwort, x_schluessel: str | None = Header(default=None)):
    """PDF mit Kennwort (AES-256) – wie bisher für Verträge und Rechnungen im Projektordner: öffnen nur mit dem Kennwort des Büros."""
    _pruefe(x_schluessel)
    from pypdf import PdfReader, PdfWriter
    from pypdf.errors import PdfReadError
    if not a.kennwort:
        raise Fehler("Das Kennwort fehlt")
    try:
        r = PdfReader(io.BytesIO(base64.b64decode(a.inhalt, validate=True)))
    except (binascii.Error, ValueError, PdfReadError):
        raise Fehler("Das ist kein PDF") from None
    w = PdfWriter(clone_from=r)
    w.encrypt(user_password=a.kennwort, owner_password=a.kennwort, algorithm="AES-256")
    aus = io.BytesIO()
    w.write(aus)
    return Response(aus.getvalue(), media_type="application/pdf")


class PdfEin(BaseModel):
    inhalt: str          # das PDF (base64)
    titel: str = ""


def _icc_srgb() -> str:
    """Ein sRGB-Farbprofil für PDF/A – Ghostscript bringt es mit."""
    import glob
    for p in ["/usr/share/color/icc/ghostscript/srgb.icc", "/usr/share/color/icc/ghostscript/default_rgb.icc", *glob.glob("/usr/share/ghostscript/*/iccprofiles/srgb.icc")]:
        if os.path.exists(p):
            return p
    raise Fehler("Für PDF/A fehlt das Farbprofil (Ghostscript im Dateidienst)", 500)


@app.post("/pdf/pdfa")
def pdf_pdfa(a: PdfEin, x_schluessel: str | None = Header(default=None)):
    """PDF als PDF/A-2b (Ghostscript, sRGB) – zum qualifizierten Unterschreiben (sign-me nimmt nur PDF/A, bis 10 MB). Gespeichert wird nichts."""
    _pruefe(x_schluessel)
    import subprocess
    import tempfile
    try:
        roh = base64.b64decode(a.inhalt, validate=True)
    except (binascii.Error, ValueError):
        raise Fehler("Das ist kein PDF") from None
    if not roh.startswith(b"%PDF"):
        raise Fehler("Das ist kein PDF")
    icc = _icc_srgb()
    titel = re.sub(r"[()\\\x00-\x1f]", " ", a.titel)[:200] or "Dokument"
    with tempfile.TemporaryDirectory() as t:
        ein, aus, defi = os.path.join(t, "ein.pdf"), os.path.join(t, "aus.pdf"), os.path.join(t, "pdfa_def.ps")
        open(ein, "wb").write(roh)
        open(defi, "w").write(
            f"[ /Title ({titel}) /DOCINFO pdfmark\n/ICCProfile ({icc}) def\n"
            "[/_objdef {icc_PDFA} /type /stream /OBJ pdfmark\n[{icc_PDFA} << /N 3 >> /PUT pdfmark\n"
            "[{icc_PDFA} ICCProfile (r) file /PUT pdfmark\n"
            "[/_objdef {OutputIntent_PDFA} /type /dict /OBJ pdfmark\n"
            "[{OutputIntent_PDFA} << /Type /OutputIntent /S /GTS_PDFA1 /DestOutputProfile {icc_PDFA} /OutputConditionIdentifier (sRGB) >> /PUT pdfmark\n"
            "[{Catalog} << /OutputIntents [ {OutputIntent_PDFA} ] >> /PUT pdfmark\n")
        r = subprocess.run(["gs", "-dPDFA=2", "-dBATCH", "-dNOPAUSE", "-dNOOUTERSAVE", "-dQUIET", "-sColorConversionStrategy=RGB", "-dPDFACompatibilityPolicy=1",
                            f"--permit-file-read={icc}", "-sDEVICE=pdfwrite", f"-sOutputFile={aus}", defi, ein], capture_output=True, timeout=300)
        if r.returncode or not os.path.exists(aus):
            raise Fehler(f"PDF/A ließ sich nicht erzeugen ({r.stderr.decode(errors='replace').strip()[:200] or r.returncode})", 422)
        return Response(open(aus, "rb").read(), media_type="application/pdf")


class SignaturEin(BaseModel):
    inhalt: str               # das unterschriebene PDF (base64)
    original: str = ""        # wenn angegeben: das PDF, das unterschrieben werden sollte (base64) – steht sein Text unverändert darin?


_QC_STATEMENTS = "1.3.6.1.5.5.7.1.3"
_QC_COMPLIANCE = bytes.fromhex("060604008e460101")   # OID 0.4.0.1862.1.1 (ETSI QcCompliance): qualifiziertes Zertifikat
_HASH = {"sha1": "SHA1", "sha224": "SHA224", "sha256": "SHA256", "sha384": "SHA384", "sha512": "SHA512"}


def _eine_signatur(roh: bytes, v) -> dict:
    """Eine Signatur nachrechnen: Prüfsumme über die signierten Bereiche, die Signatur mit dem Schlüssel des Zertifikats, ob es zur Zeit
    der Signatur galt und ob es qualifiziert ist. Die Vertrauenskette bis zur Bundesnetzagentur zeigt der PDF-Betrachter des Empfängers."""
    import datetime as dt
    from asn1crypto import cms
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa
    from cryptography.x509.oid import NameOID
    br = [int(x) for x in v.get("/ByteRange", [])]
    if len(br) != 4:
        raise ValueError("Die Signatur sagt nicht, was sie abdeckt")
    c = bytes(v["/Contents"])   # DER, mit Nullen aufgefüllt
    sd = cms.ContentInfo.load(c, strict=False)["content"]
    si = sd["signer_infos"][0]
    H = getattr(hashes, _HASH.get(si["digest_algorithm"]["algorithm"].native, "SHA256"))
    h = hashes.Hash(H())
    h.update(roh[br[0]:br[0] + br[1]] + roh[br[2]:br[2] + br[3]])
    pruefsumme = h.finalize()
    attrs, zeit = si["signed_attrs"], None
    if attrs:
        werte = {x["type"].native: x["values"][0].native for x in attrs}
        if werte.get("message_digest") != pruefsumme:
            raise ValueError("Das PDF wurde nach dem Unterschreiben geändert")
        zeit = werte.get("signing_time")
        daten = b"\x31" + attrs.dump()[1:]   # die signierten Angaben als SET OF
    else:
        daten = roh[br[0]:br[0] + br[1]] + roh[br[2]:br[2] + br[3]]
    sid, alle = si["sid"], [x.chosen for x in sd["certificates"] or [] if x.name == "certificate"]
    if sid.name == "issuer_and_serial_number":
        z = next((x for x in alle if x.issuer == sid.chosen["issuer"] and x.serial_number == sid.chosen["serial_number"].native), None)
    else:
        z = next((x for x in alle if x.key_identifier == sid.chosen.native), None)
    if z is None:
        raise ValueError("Das Zertifikat der Unterzeichner:in fehlt in der Signatur")
    xc = x509.load_der_x509_certificate(z.dump())
    pub, sig, salg = xc.public_key(), si["signature"].native, si["signature_algorithm"]
    if isinstance(pub, rsa.RSAPublicKey):
        if salg["algorithm"].native == "rsassa_pss":
            ph = getattr(hashes, _HASH.get(salg["parameters"]["hash_algorithm"]["algorithm"].native, "SHA256"))()
            pub.verify(sig, daten, padding.PSS(mgf=padding.MGF1(ph), salt_length=salg["parameters"]["salt_length"].native), ph)
        else:
            pub.verify(sig, daten, padding.PKCS1v15(), H())
    elif isinstance(pub, ec.EllipticCurvePublicKey):
        pub.verify(sig, daten, ec.ECDSA(H()))
    else:
        raise ValueError("Unbekanntes Schlüsselverfahren")
    if zeit is None:   # PAdES: die Zeit steht im Signaturfeld (D:JJJJMMTThhmmss…)
        m = re.match(r"D:(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?(\d\d)?", str(v.get("/M", "")))
        zeit = dt.datetime(*[int(x or 0) for x in m.groups()], tzinfo=dt.timezone.utc) if m else None
    if zeit is not None and not (xc.not_valid_before_utc <= zeit <= xc.not_valid_after_utc):
        raise ValueError("Das Zertifikat galt zur Zeit der Unterschrift nicht")
    qualifiziert = any(e.oid.dotted_string == _QC_STATEMENTS and _QC_COMPLIANCE in e.value.value for e in xc.extensions
                       if isinstance(e.value, x509.UnrecognizedExtension))
    cn = lambda n: (n.get_attributes_for_oid(NameOID.COMMON_NAME) or [None])[0]
    return {"inhaber": cn(xc.subject).value if cn(xc.subject) else xc.subject.rfc4514_string(), "aussteller": cn(xc.issuer).value if cn(xc.issuer) else xc.issuer.rfc4514_string(),
            "gueltig_bis": xc.not_valid_after_utc.date().isoformat(), "qualifiziert": qualifiziert}


def _seitentexte(r) -> list[str]:
    """Text je Seite ohne Leerraum – wie Wörter getrennt ausgelesen werden, hängt vom Erzeuger ab (z. B. nach der Umwandlung in PDF/A)."""
    return [re.sub(r"\s+", "", s.extract_text() or "") for s in r.pages]


@app.post("/pdf/signaturen")
def pdf_signaturen(a: SignaturEin, x_schluessel: str | None = Header(default=None)):
    """Welche elektronischen Signaturen ein PDF trägt (Name, Zeit, Grund, Inhaber, Aussteller, gültig bis, qualifiziert), jede nachgerechnet
    (gueltig, sonst fehler) und ob sie das ganze Dokument abdeckt (nichts danach angehängt). Mit „original“: ob dessen Text unverändert im
    unterschriebenen PDF steht (inhalt). ok: die letzte Signatur ist gültig, deckt das Ganze ab und der Text stimmt (wie bisher)."""
    _pruefe(x_schluessel)
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError
    try:
        roh = base64.b64decode(a.inhalt, validate=True)
        r = PdfReader(io.BytesIO(roh))
        felder = r.get_fields() or {}
    except (binascii.Error, ValueError, PdfReadError):
        raise Fehler("Das ist kein PDF") from None
    aus = []
    for name, f in felder.items():
        if f.get("/FT") != "/Sig" or not f.get("/V"):
            continue
        v = f["/V"].get_object()
        br = [int(x) for x in v.get("/ByteRange", [])]
        e = {"feld": name, "name": str(v.get("/Name", "")), "zeit": str(v.get("/M", "")), "grund": str(v.get("/Reason", "")), "ort": str(v.get("/Location", "")),
             "ganz": len(br) == 4 and br[0] == 0 and br[2] + br[3] >= len(roh.rstrip()), "inhaber": "", "aussteller": "", "gueltig_bis": "", "qualifiziert": False,
             "gueltig": False, "fehler": ""}
        try:
            e.update(_eine_signatur(roh, v), gueltig=True)
        except Exception as x:  # noqa: BLE001 – eine Signatur, die sich nicht nachrechnen lässt, ist ungültig; der Grund steht dabei
            e["fehler"] = str(x) or type(x).__name__
        aus.append(e)
    inhalt = None
    if a.original:
        try:
            o, s = _seitentexte(PdfReader(io.BytesIO(base64.b64decode(a.original, validate=True)))), _seitentexte(r)
        except (binascii.Error, ValueError, PdfReadError):
            raise Fehler("Das Original ist kein PDF") from None
        inhalt = len(s) >= len(o) and all(x in y for x, y in zip(o, s))   # je Seite steht der Text des Originals unverändert darin
    fehler = ("Im PDF ist keine elektronische Unterschrift – bitte das bei sign-me unterschriebene PDF herunterladen und wählen" if not aus
              else next((f"Unterschrift ungültig: {x['fehler']}" for x in aus if x["fehler"]), "")
              or ("" if aus[-1]["ganz"] else "Nach dem Unterschreiben wurde am PDF noch etwas geändert")
              or ("Das unterschriebene PDF enthält nicht den Text des Schreibens – bitte die zuletzt gespeicherte Fassung unterschreiben" if inhalt is False else ""))
    return {"signaturen": aus, "seiten": len(r.pages), "inhalt": inhalt, "ok": not fehler, "fehler": fehler}


class Anmerken(BaseModel):
    inhalt: str          # das PDF (base64)
    marken: list[dict]   # je Marke: seite (ab 1), art (text · strich · haken · kreuz), x0 y0 x1 y1 (Anteile, oben links), text, farbe, gross


# Breiten der Helvetica-Bold (1/1000 em) für rechtsbündigen Text; was fehlt, zählt wie ein mittlerer Buchstabe
_HB = {**{c: 556 for c in "0123456789€"}, ",": 278, ".": 278, " ": 278, ":": 333, "-": 333, "%": 889, "Z": 611, "l": 278, "i": 278, "t": 333, "f": 333, "r": 389}


def _pdf_text(t: str) -> str:
    """Text für einen PDF-String in WinAnsi: \\, ( ) maskiert, alles außerhalb ASCII als Oktal."""
    aus = []
    for b in t.encode("cp1252", errors="replace"):
        c = chr(b)
        aus.append("\\" + c if c in "\\()" else c if 32 <= b < 127 else f"\\{b:03o}")
    return "".join(aus)


@app.post("/pdf/anmerken")
def pdf_anmerken(a: Anmerken, x_schluessel: str | None = Header(default=None)):
    """Anmerkungen auf ein PDF zeichnen (Prüf-PDF: geprüfte Werte rot über den durchgestrichenen Zahlen der Firma, ✔/✘) – gespeichert wird nichts."""
    _pruefe(x_schluessel)
    from pypdf import PdfReader, PdfWriter, Transformation
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
    from pypdf.errors import PdfReadError
    try:
        r = PdfReader(io.BytesIO(base64.b64decode(a.inhalt, validate=True)))
        if r.is_encrypted:
            r.decrypt("")
        w = PdfWriter(clone_from=r)
    except (binascii.Error, ValueError, PdfReadError) as e:
        raise Fehler("Das Dokument ist kein lesbares PDF") from e
    schrift = DictionaryObject({NameObject("/F1"): DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                                                                    NameObject("/BaseFont"): NameObject("/Helvetica-Bold"), NameObject("/Encoding"): NameObject("/WinAnsiEncoding")})})
    for n, s in enumerate(w.pages, 1):
        M = [m for m in a.marken if int(m.get("seite") or 0) == n]
        if not M:
            continue
        if s.rotation:   # Stellen sind in der Lage gemessen, wie die Seite gezeigt wird
            s.transfer_rotation_to_content()
        L, B, W, H = float(s.mediabox.left), float(s.mediabox.bottom), float(s.mediabox.width), float(s.mediabox.height)
        ops = []
        for m in M:
            f = str(m.get("farbe") or "#c62828").lstrip("#")
            rgb = " ".join(f"{int(f[i:i + 2], 16) / 255:.3f}" for i in (0, 2, 4)) if len(f) == 6 else "0.776 0.157 0.157"
            x0, x1 = float(m.get("x0", 0)) * W, float(m.get("x1", 0)) * W
            y0, y1 = H - float(m.get("y0", 0)) * H, H - float(m.get("y1", 0)) * H   # PDF zählt von unten
            art = m.get("art")
            if art == "strich":
                ops.append(f"q {rgb} RG {max(0.8, H / 700):.2f} w {x0:.2f} {y0:.2f} m {x1:.2f} {y1:.2f} l S Q")
            elif art in ("haken", "kreuz"):   # als Linien gezeichnet – Symbolschriften fehlen in manchen Betrachtern
                g, ym, d = max(7.0, H * 0.011), (y0 + y1) / 2, max(1.2, H / 450)
                pfad = (f"{x0:.2f} {ym:.2f} m {x0 + g * 0.35:.2f} {ym - g * 0.4:.2f} l {x0 + g:.2f} {ym + g * 0.45:.2f} l S" if art == "haken"
                        else f"{x0:.2f} {ym - g * 0.4:.2f} m {x0 + g * 0.8:.2f} {ym + g * 0.4:.2f} l S {x0:.2f} {ym + g * 0.4:.2f} m {x0 + g * 0.8:.2f} {ym - g * 0.4:.2f} l S")
                ops.append(f"q {rgb} RG {d:.2f} w 1 J 1 j {pfad} Q")
            elif art == "rahmen":
                ops.append(f"q {rgb} RG {max(0.8, H / 700):.2f} w {x0:.2f} {y1:.2f} {x1 - x0:.2f} {y0 - y1:.2f} re S Q")
            elif art == "notiz":   # Text der Notiz unter dem Rahmen, links, umbrochen auf die Breite
                g = max(6.0, H * 0.0105)
                woerter, zeilen, z = str(m.get("text") or "")[:600].split(), [], ""
                for wort in woerter:
                    t = f"{z} {wort}".strip()
                    if z and sum(_HB.get(c, 600) for c in t) / 1000 * g > max(60.0, x1 - x0):
                        zeilen.append(z)
                        z = wort
                    else:
                        z = t
                if z:
                    zeilen.append(z)
                for i, t in enumerate(zeilen[:8]):
                    ops.append(f"q {rgb} rg BT /F1 {g:.1f} Tf {x0:.2f} {y0 - g * (i + 1):.2f} Td ({_pdf_text(t)}) Tj ET Q")
            elif art == "text":
                t = str(m.get("text") or "")[:120]
                g = max(6.5, H * (0.0135 if m.get("gross") else 0.0115))
                breite = sum(_HB.get(c, 600) for c in t) / 1000 * g
                x = max(2.0, x1 - breite)
                ops.append(f"q 1 1 1 rg {x - 1:.2f} {y1 - 1:.2f} {breite + 2:.2f} {g + 2:.2f} re f {rgb} rg BT /F1 {g:.1f} Tf {x:.2f} {y1 + g * 0.18:.2f} Td ({_pdf_text(t)}) Tj ET Q")
        blatt = PdfWriter().add_blank_page(W, H)
        inhalt = DecodedStreamObject()
        inhalt.set_data("\n".join(ops).encode("latin-1"))
        blatt[NameObject("/Contents")] = inhalt
        blatt[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): schrift})
        s.merge_transformed_page(blatt, Transformation().translate(L, B))
    aus = io.BytesIO()
    w.write(aus)
    return Response(aus.getvalue(), media_type="application/pdf")
