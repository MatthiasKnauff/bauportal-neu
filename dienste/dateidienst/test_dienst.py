"""Test des Dateidienstes gegen einen kleinen SMB-Server im selben Prozess (impacket)."""
import io
import os
import tempfile
import threading
import time

os.environ["DIENST_SCHLUESSEL"] = "test"
from fastapi.testclient import TestClient  # noqa: E402
from impacket import ntlm  # noqa: E402
from impacket.smbserver import SimpleSMBServer  # noqa: E402
# wie Windows und Samba (14.12.2026): eine fehlende Datei meldet STATUS_OBJECT_NAME_NOT_FOUND – impacket meldet STATUS_NO_SUCH_FILE,
# daran scheitert das Umbenennen von smbprotocol (es prüft vorher, ob das Ziel fehlt)
from impacket import smbserver as _s  # noqa: E402
_anlegen = _s.SMB2Commands.smb2Create
def _wie_windows(connId, smbServer, recvPacket):
    r = _anlegen(connId, smbServer, recvPacket)
    return (r[0], r[1], _s.STATUS_OBJECT_NAME_NOT_FOUND) if r[2] == _s.STATUS_NO_SUCH_FILE else r
_s.SMB2Commands.smb2Create = staticmethod(_wie_windows)

import dienst  # noqa: E402

PORT = int(os.environ.get("SMB_TESTPORT", "4455"))


def starte_server(ordner: str) -> None:
    s = SimpleSMBServer(listenAddress="127.0.0.1", listenPort=PORT)
    s.addShare("PROJEKTE", ordner, "")
    s.setSMB2Support(True)
    s.addCredential("bauportal", 0, ntlm.compute_lmhash("geheim"), ntlm.compute_nthash("geheim"))
    threading.Thread(target=s.start, daemon=True).start()
    time.sleep(1)


def text_pdf(zeilen: list[str], inhalt: str | None = None) -> bytes:
    """Kleine PDF mit Textebene (Helvetica), eine Zeile je Eintrag – oder mit eigenem Inhaltsstrom."""
    inhalt = inhalt or "BT /F1 11 Tf 60 780 Td 14 TL " + " ".join(f"({z}) Tj T*" for z in zeilen) + " ET"
    teile = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
             "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
             f"<< /Length {len(inhalt)} >>\nstream\n{inhalt}\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]
    aus, stellen = "%PDF-1.4\n", []
    for i, t in enumerate(teile, 1):
        stellen.append(len(aus)); aus += f"{i} 0 obj\n{t}\nendobj\n"
    x = len(aus)
    aus += f"xref\n0 {len(teile) + 1}\n0000000000 65535 f \n" + "".join(f"{s:010d} 00000 n \n" for s in stellen)
    return (aus + f"trailer\n<< /Size {len(teile) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n").encode("latin-1")


def docx(absaetze: list[str]) -> bytes:
    import zipfile
    roh = io.BytesIO()
    with zipfile.ZipFile(roh, "w") as z:
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
                   + "".join(f"<w:p><w:r><w:t>{a}</w:t></w:r></w:p>" for a in absaetze) + "</w:body></w:document>")
    return roh.getvalue()


def strom(text: str) -> bytes:
    """Inhalt einer Seite: der Text in Zeilen zu zehn Wörtern (WinAnsi, auch Umlaute)."""
    w = text.split()
    zeilen = [" ".join(w[i:i + 10]) for i in range(0, len(w), 10)] or [""]
    roh = b"BT /F1 9 Tf 10 190 Td 11 TL " + b" ".join(b"(" + z.encode("cp1252", "replace").replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)") + b") '" for z in zeilen) + b" ET"
    return f"<< /Length {len(roh)} >>\nstream\n".encode() + roh + b"\nendstream"


def textpdf(text: str) -> bytes:
    """Ein PDF mit einer Zeile Text (zum Vergleich mit dem unterschriebenen)."""
    obj = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
           "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> >> >> >>",
           strom(text)]
    pdf, lage = b"%PDF-1.7\n", []
    for i, o in enumerate(obj, 1):
        lage.append(len(pdf)); pdf += f"{i} 0 obj\n".encode() + (o if isinstance(o, bytes) else o.encode()) + b"\nendobj\n"
    xref = len(pdf)
    pdf += f"xref\n0 {len(obj) + 1}\n0000000000 65535 f \n".encode() + b"".join(f"{x:010d} 00000 n \n".encode() for x in lage)
    return pdf + f"trailer\n<< /Size {len(obj) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()


def signiertes_pdf(text: str = "Bauantrag Haus Muster", qualifiziert: bool = True) -> bytes:
    """Kleines PDF mit einer Zeile Text und einer Signatur (PKCS#7, abgetrennt) – Inhaber „Max Muster“, ausgestellt von einer Test-CA;
    qualifiziert: das Zertifikat trägt die Kennung „QcCompliance“ wie bei sign-me."""
    import datetime as dt
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.serialization import pkcs7
    from cryptography.x509.oid import NameOID
    jetzt = dt.datetime.now(dt.timezone.utc)
    def zert(cn, schluessel, aussteller, aus_schluessel, qc=False):
        n = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, cn)])
        b = (x509.CertificateBuilder().subject_name(n).issuer_name(aussteller or n).public_key(schluessel.public_key()).serial_number(x509.random_serial_number())
             .not_valid_before(jetzt - dt.timedelta(days=1)).not_valid_after(jetzt + dt.timedelta(days=700)))
        if qc:   # qcStatements mit QcCompliance (0.4.0.1862.1.1)
            b = b.add_extension(x509.UnrecognizedExtension(x509.ObjectIdentifier("1.3.6.1.5.5.7.1.3"), bytes.fromhex("300a3008060604008e460101")), critical=False)
        return b.sign(aus_schluessel, hashes.SHA256())
    ka, kb = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())
    ca = zert("Test-CA qualifiziert", ka, None, ka)
    du = zert("Max Muster", kb, ca.subject, ka, qualifiziert)
    platz = "0" * 8192
    obj = ["<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] /SigFlags 3 >> >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
           "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Annots [4 0 R] /Contents 6 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> >> >> >>",
           "<< /Type /Annot /Subtype /Widget /FT /Sig /T (Unterschrift) /Rect [0 0 0 0] /P 3 0 R /V 5 0 R >>",
           f"<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /Name (Max Muster) /M (D:20261206090000+01'00') /Reason (Bauantrag) /ByteRange [0 0000000000 0000000000 0000000000] /Contents <{platz}> >>",
           strom(text)]
    pdf, lage = b"%PDF-1.7\n", []
    for i, o in enumerate(obj, 1):
        lage.append(len(pdf)); pdf += f"{i} 0 obj\n".encode() + (o if isinstance(o, bytes) else o.encode()) + b"\nendobj\n"
    xref = len(pdf)
    pdf += f"xref\n0 {len(obj) + 1}\n0000000000 65535 f \n".encode() + b"".join(f"{x:010d} 00000 n \n".encode() for x in lage)
    pdf += f"trailer\n<< /Size {len(obj) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    a = pdf.index(b"/Contents <") + len(b"/Contents "); e = a + len(platz) + 2
    br = f"[0 {a:010d} {e:010d} {len(pdf) - e:010d}]".encode()
    pdf = pdf.replace(b"[0 0000000000 0000000000 0000000000]", br, 1)
    s = (pkcs7.PKCS7SignatureBuilder().set_data(pdf[:a] + pdf[e:]).add_signer(du, kb, hashes.SHA256()).add_certificate(ca)
         .sign(serialization.Encoding.DER, [pkcs7.PKCS7Options.DetachedSignature, pkcs7.PKCS7Options.Binary]))
    return pdf[:a + 1] + s.hex().encode().ljust(len(platz), b"0") + pdf[e - 1:]


def main() -> None:
    with tempfile.TemporaryDirectory() as ordner:
        os.makedirs(f"{ordner}/2026-01 Haus A/Pläne")
        open(f"{ordner}/2026-01 Haus A/Pläne/Grundriss EG.pdf", "wb").write(b"%PDF-1.4 " + b"x" * 3_000_000)
        open(f"{ordner}/2026-01 Haus A/Notiz.txt", "w").write("Hallo")
        open(f"{ordner}/2026-01 Haus A/~$gesperrt.docx", "w").write("x")
        starte_server(ordner)
        c = TestClient(dienst.app)
        k = {"X-Schluessel": "test"}
        z = {"freigabe": f"//127.0.0.1:{PORT}/projekte", "benutzer": "bauportal", "kennwort": "geheim"}

        assert c.post("/liste", json={"zugang": z}).status_code == 403, "ohne Schlüssel kein Zugriff"
        r = c.post("/liste", json={"zugang": z, "pfad": ""}, headers=k)
        assert r.status_code == 200, r.text
        assert [(e["name"], e["ordner"]) for e in r.json()["eintraege"]] == [("2026-01 Haus A", True)]
        r = c.post("/liste", json={"zugang": z, "pfad": "2026-01 Haus A"}, headers=k).json()["eintraege"]
        assert [e["name"] for e in r] == ["Pläne", "Notiz.txt"], r   # Ordner zuerst, Sperrdateien ausgeblendet
        assert r[1]["groesse"] == 5 and r[1]["geaendert"].endswith("+00:00")
        r = c.post("/alle", json={"zugang": z, "pfad": "2026-01 Haus A"}, headers=k).json()
        assert sorted(d["pfad"] for d in r["dateien"]) == ["Notiz.txt", "Pläne/Grundriss EG.pdf"] and not r["abgeschnitten"], r   # mit Unterordnern
        assert all(d["erstellt"] for d in r["dateien"]) and list(r["ordnerzeit"]) == ["Pläne"], r   # Erstellzeit, Zeit der Ordner (Zeitraum)
        r = c.post("/datei", json={"zugang": z, "pfad": "2026-01 Haus A/Pläne/Grundriss EG.pdf"}, headers=k)
        assert r.status_code == 200 and len(r.content) == 3_000_009 and r.content.startswith(b"%PDF")
        # Prüfsummen (Dubletten-Schutz): nur lesen; was fehlt, steht nicht im Ergebnis
        import hashlib
        r = c.post("/pruefsummen", json={"zugang": z, "pfad": "2026-01 Haus A", "pfade": ["Notiz.txt", "gibt es nicht.pdf"]}, headers=k).json()
        assert r["summen"] == {"Notiz.txt": hashlib.sha256(b"Hallo").hexdigest()}, r
        # Texte für die tiefe Suche: nur lesbare Arten, was fehlt, steht nicht im Ergebnis
        r = c.post("/texte", json={"zugang": z, "pfad": "2026-01 Haus A", "pfade": ["Notiz.txt", "Pläne/Grundriss EG.pdf", "gibt es nicht.txt"]}, headers=k).json()
        assert r["texte"].get("Notiz.txt") == "Hallo" and "gibt es nicht.txt" not in r["texte"], r
        assert c.post("/texte", json={"zugang": z, "pfad": "", "pfade": ["x"] * 51}, headers=k).status_code == 400
        # Datensicherung außer Haus: als Strom, fertig umbenannt, nur die letzten „behalten“ bleiben
        import base64 as b64, json as js
        kz = {**k, "X-Zugang": b64.b64encode(js.dumps(z).encode()).decode(), "content-type": "application/octet-stream"}
        for i in range(4):
            r = c.post("/sicherung/ablegen", params={"pfad": "_Sicherung/Bauportal", "name": f"bauportal-2026120{i + 1}-023000-auto.dump", "behalten": 3},
                       content=b"PGDMP" + bytes([i]) * 200_000, headers=kz)
            assert r.status_code == 200 and r.json()["groesse"] == 200_005, r.text
        assert r.json()["geloescht"] == ["bauportal-20261201-023000-auto.dump"], r.json()
        assert sorted(os.listdir(f"{ordner}/_Sicherung/Bauportal")) == [f"bauportal-2026120{i}-023000-auto.dump" for i in (2, 3, 4)]
        assert open(f"{ordner}/_Sicherung/Bauportal/bauportal-20261204-023000-auto.dump", "rb").read()[:6] == b"PGDMP\x03"
        assert c.post("/sicherung/ablegen", params={"name": "../boese.dump"}, content=b"x", headers=kz).status_code == 400, "nur Namen einer Sicherung"
        assert c.post("/sicherung/ablegen", params={"name": "bauportal-20261201-023000-auto.dump"}, content=b"x", headers={**k, "content-type": "application/octet-stream"}).status_code == 400, "ohne Zugang nichts"
        assert c.post("/pruefsummen", json={"zugang": z, "pfad": "", "pfade": ["x"] * 201}, headers=k).status_code == 400
        r = c.post("/liste", json={"zugang": z, "pfad": "gibt/es/nicht"}, headers=k)
        assert r.status_code == 404, (r.status_code, r.text)
        assert c.post("/liste", json={"zugang": z, "pfad": "../.."}, headers=k).status_code == 400
        assert c.post("/liste", json={"zugang": {**z, "freigabe": "unsinn"}}, headers=k).status_code == 400
        r = c.post("/liste", json={"zugang": {**z, "kennwort": "falsch"}}, headers=k)
        assert r.status_code == 401, (r.status_code, r.text)
        assert c.post("/liste", json={"zugang": z}, headers=k).status_code == 200, "danach geht es mit richtigem Kennwort wieder"
        r = c.post("/liste", json={"zugang": {**z, "freigabe": "//127.0.0.1:1/projekte"}}, headers=k)
        assert r.status_code == 502, (r.status_code, r.text)
        # Ablegen: Ordner entstehen, nichts wird überschrieben
        import base64
        bild = base64.b64encode(b"\xff\xd8\xff" + b"y" * 200_000).decode()
        ziel = {"zugang": z, "pfad": "2026-01 Haus A/Bautagebuch/Fotos/2026-11-24 Bericht 7", "name": "Sohle.jpg", "inhalt": bild}
        assert c.post("/schreiben", json=ziel).status_code == 403
        r = c.post("/schreiben", json=ziel, headers=k)
        assert r.status_code == 200 and r.json() == {"name": "Sohle.jpg", "groesse": 200_003}, r.text
        assert c.post("/schreiben", json=ziel, headers=k).json()["name"] == "Sohle (2).jpg", "gleicher Name: die neue Datei bekommt eine Nummer"
        assert c.post("/schreiben", json={**ziel, "name": "ohne Endung"}, headers=k).json()["name"] == "ohne Endung"
        assert sorted(os.listdir(f"{ordner}/2026-01 Haus A/Bautagebuch/Fotos/2026-11-24 Bericht 7")) == ["Sohle (2).jpg", "Sohle.jpg", "ohne Endung"]
        assert os.path.getsize(f"{ordner}/2026-01 Haus A/Bautagebuch/Fotos/2026-11-24 Bericht 7/Sohle.jpg") == 200_003
        assert c.post("/schreiben", json={**ziel, "name": "../x.jpg"}, headers=k).status_code == 400
        assert c.post("/schreiben", json={**ziel, "pfad": "../raus"}, headers=k).status_code == 400
        assert c.post("/schreiben", json={**ziel, "inhalt": "kein base64 !"}, headers=k).status_code == 400
        # Ersetzen (geprüfte Fassung): die alte wandert in den Papierkorb, die neue trägt den Namen; ohne alte einfach ablegen
        neu_inhalt = base64.b64encode(b"neu").decode()
        r = c.post("/schreiben", json={**ziel, "inhalt": neu_inhalt, "papierkorb": "2026-01 Haus A/_Papierkorb"}, headers=k)
        assert r.json()["name"] == "Sohle.jpg", r.text
        assert open(f"{ordner}/2026-01 Haus A/Bautagebuch/Fotos/2026-11-24 Bericht 7/Sohle.jpg", "rb").read() == b"neu"
        assert os.listdir(f"{ordner}/2026-01 Haus A/_Papierkorb") == ["Sohle.jpg"]
        assert c.post("/schreiben", json={**ziel, "name": "GEPRÜFT.pdf", "papierkorb": "2026-01 Haus A/_Papierkorb"}, headers=k).json()["name"] == "GEPRÜFT.pdf"
        assert c.post("/schreiben", json={**ziel, "papierkorb": "../raus"}, headers=k).status_code == 400
        # Vorschaubilder: ein echtes Bild und ein echtes PDF (erste Seite), kaputtes PDF, fremde Art
        import io
        from PIL import Image
        Image.new("RGB", (1600, 1200), (200, 30, 30)).save(f"{ordner}/2026-01 Haus A/Foto.jpg", "JPEG")
        import pypdfium2 as pdfium
        neu = pdfium.PdfDocument.new()
        neu.new_page(595, 842)
        neu.save(f"{ordner}/2026-01 Haus A/Plan.pdf")
        v = {"zugang": z, "breite": 200}
        r = c.post("/vorschau", json={**v, "pfad": "2026-01 Haus A/Foto.jpg"}, headers=k)
        assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg", r.text
        assert Image.open(io.BytesIO(r.content)).size == (200, 150)
        # viele Vorschaubilder gleichzeitig (18.12.2026): pdfium ist nicht threadsicher – ohne Sperre stürzte der Dienst ab („double free“)
        pdf_bytes = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tests", "daten", "anlage_i_2.pdf"), "rb").read()   # ein echtes PDF – ein leeres stürzt auch ohne Sperre selten ab
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(8) as pool:
            bilder = list(pool.map(lambda _i: dienst.vorschaubild(pdf_bytes, "pdf", 160), range(200)))
        assert all(b[:2] == b"\xff\xd8" for b in bilder)
        r = c.post("/vorschau", json={**v, "pfad": "2026-01 Haus A/Plan.pdf"}, headers=k)
        assert r.status_code == 200 and Image.open(io.BytesIO(r.content)).size[0] == 200, r.text
        assert c.post("/vorschau", json={**v, "pfad": "2026-01 Haus A/Pläne/Grundriss EG.pdf"}, headers=k).status_code == 422, "kaputtes PDF"
        assert c.post("/vorschau", json={**v, "pfad": "2026-01 Haus A/Paket.zip"}, headers=k).status_code == 415
        # Office und CAD (wie bisher): gezeichnet aus dem Inhalt bzw. das mitgebrachte Bild
        import zipfile
        open(f"{ordner}/2026-01 Haus A/Brief.docx", "wb").write(docx(["Baubeschreibung", "Das Haus hat zwei Geschosse."]))
        x = io.BytesIO()
        with zipfile.ZipFile(x, "w") as zz:
            zz.writestr("xl/workbook.xml", "<workbook/>")
            zz.writestr("xl/sharedStrings.xml", "<sst><si><t>Gewerk</t></si><si><t>Summe</t></si></sst>")
            zz.writestr("xl/worksheets/sheet1.xml", '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" s="2"/></row>'
                        '<row r="2"><c r="A2"><v>12</v></c></row></sheetData></worksheet>')
        open(f"{ordner}/2026-01 Haus A/Kosten.xlsx", "wb").write(x.getvalue())
        open(f"{ordner}/2026-01 Haus A/Grundriss.dxf", "w").write("0\nSECTION\n2\nENTITIES\n0\nLINE\n10\n0\n20\n0\n11\n100\n21\n50\n0\nCIRCLE\n10\n50\n20\n25\n40\n20\n0\nENDSEC\n0\nEOF\n")
        bild = io.BytesIO(); Image.new("RGB", (160, 120), (200, 30, 30)).save(bild, "PNG")
        open(f"{ordner}/2026-01 Haus A/Modell.skp", "wb").write(b"SketchUp Model" + b"\0" * 100 + bild.getvalue() + b"\0" * 50)
        for n in ("Notiz.txt", "Brief.docx", "Kosten.xlsx", "Grundriss.dxf", "Modell.skp"):
            r = c.post("/vorschau", json={**v, "pfad": f"2026-01 Haus A/{n}"}, headers=k)
            assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg", (n, r.text)
            im = Image.open(io.BytesIO(r.content)).convert("L")
            assert im.size[0] <= 200 and im.getextrema()[0] < 200, (n, im.size, im.getextrema())   # etwas Dunkles drauf (Text, Linien, Bild)
        r = c.post("/vorschau", json={**v, "pfad": "2026-01 Haus A/Modell.skp"}, headers=k)
        assert Image.open(io.BytesIO(r.content)).size == (160, 120), "eingebettetes Bild in Originalgröße (kleiner als die Breite)"
        assert c.post("/vorschau", json={**v, "pfad": "2026-01 Haus A/Foto.jpg"}).status_code == 403
        # Lesen: PDF mit Textebene direkt, Scan (Bild ohne Text) über die Texterkennung
        import base64
        from PIL import ImageDraw, ImageFont
        scan = Image.new("RGB", (1700, 600), "white")
        schrift = ImageFont.load_default(size=56)
        ImageDraw.Draw(scan).text((80, 120), "Abschlagsrechnung Nr. 4711", fill="black", font=schrift)
        ImageDraw.Draw(scan).text((80, 300), "Malerbetrieb Kunz GmbH", fill="black", font=schrift)
        roh = io.BytesIO(); scan.save(roh, "PDF", resolution=150)
        r = c.post("/lesen", json={"name": "scan.pdf", "inhalt": base64.b64encode(roh.getvalue()).decode()}, headers=k)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["ocr"] and "4711" in j["seiten"][0] and "Kunz" in j["seiten"][0], j["seiten"]
        assert Image.open(io.BytesIO(base64.b64decode(j["vorschau"]))).size[0] == 600
        leer = open(f"{ordner}/2026-01 Haus A/Plan.pdf", "rb").read()
        assert c.post("/lesen", json={"name": "a.txt", "inhalt": base64.b64encode(b"x").decode()}, headers=k).status_code == 415
        assert c.post("/lesen", json={"name": "a.pdf", "inhalt": base64.b64encode(b"%PDF kaputt").decode()}, headers=k).status_code == 422
        assert c.post("/lesen", json={"name": "a.pdf", "inhalt": base64.b64encode(leer).decode()}).status_code == 403
        # Wörter mit Stelle: PDF mit Textebene (Spalten bleiben getrennt), Scan über die Texterkennung, Word ohne Bild
        r = c.post("/woerter", json={"name": "lv.pdf", "inhalt": base64.b64encode(text_pdf(["01.0010   Wand streichen   120,00 m2", "Dispersion weiss"])).decode()}, headers=k)
        assert r.status_code == 200, r.text
        j = r.json(); w = j["seiten"][0]["woerter"]
        assert not j["ocr"] and [x[4] for x in w][:4] == ["01.0010", "Wand", "streichen", "120,00"], w
        assert 0 < w[0][0] < w[1][0] < 1 and 0 < w[0][1] < w[-1][1] < 1 and j["seiten"][0]["bild"], "Rahmen in Anteilen, oben zuerst"
        r = c.post("/woerter", json={"name": "scan.pdf", "inhalt": base64.b64encode(roh.getvalue()).decode()}, headers=k)
        assert r.status_code == 200 and r.json()["ocr"] and any("4711" in x[4] for x in r.json()["seiten"][0]["woerter"]), r.text
        # Güte der Texterkennung (20.12.2026): sauberer Druck hoch, Rauschen niedrig – darunter 60 warnt das Bauportal
        assert r.json()["ocr_guete"] >= 60, r.json()["ocr_guete"]
        rausch = Image.effect_noise((1700, 600), 80).convert("RGB")
        ImageDraw.Draw(rausch).text((80, 120), "Ab5chl4gsr3chnung", fill="black", font=schrift)
        rn = io.BytesIO(); rausch.save(rn, "PDF", resolution=150)
        rr = c.post("/woerter", json={"name": "rausch.pdf", "inhalt": base64.b64encode(rn.getvalue()).decode()}, headers=k).json()
        assert rr["ocr"] and rr.get("ocr_guete", 0) < 60, rr.get("ocr_guete")
        assert "ocr_guete" not in j, "ohne Texterkennung keine Güte"
        # Kopierer (wie bisher): Textebene nur Salat → selbst lesen; Blatt quer eingelegt → gedreht lesen, Rahmen in der Lage der Seite
        assert dienst._salat(["Ww;", "ii|l", "~r", "a8&"] * 10) and not dienst._salat(["Malerbetrieb", "Kunz", "120,00", "Wand"] * 10)
        assert [dienst._ocr_text(t) for t in ["m?", "rn²", "m3", "9m?", "195.", "m2"]] == ["m2", "m2", "m3", "9m2", "195", "m2"]
        quer = io.BytesIO(); scan.rotate(90, expand=True).save(quer, "PDF", resolution=150)
        r = c.post("/woerter", json={"name": "quer.pdf", "inhalt": base64.b64encode(quer.getvalue()).decode()}, headers=k)
        w = [x for x in r.json()["seiten"][0]["woerter"] if "4711" in x[4]]
        assert r.status_code == 200 and w and w[0][2] - w[0][0] < w[0][3] - w[0][1], ("quer gelesen, Rahmen hochkant wie auf der Seite", r.text[:300])
        r = c.post("/woerter", json={"name": "lv.docx", "inhalt": base64.b64encode(docx(["01 Erdarbeiten", "01.0010 Aushub 25 m3"])).decode()}, headers=k)
        assert r.status_code == 200 and [x[4] for x in r.json()["seiten"][0]["woerter"]][:3] == ["01", "Erdarbeiten", "01.0010"] and r.json()["seiten"][0]["bild"] is None, r.text
        # Zeichen nicht von links nach rechts im PDF (erst die Einheit, dann die OZ links davon): zwei Wörter, nicht „Stck1.1“
        r = c.post("/woerter", json={"name": "a.pdf", "inhalt": base64.b64encode(text_pdf([], "BT /F1 11 Tf 150 700 Td (Stck) Tj ET BT /F1 11 Tf 60 700 Td (1.1) Tj ET")).decode()}, headers=k)
        assert sorted(x[4] for x in r.json()["seiten"][0]["woerter"]) == ["1.1", "Stck"], r.json()["seiten"][0]["woerter"]
        # Briefbogen → Word-Vorlage: Bild hinter dem Text, Ränder frei von Kopf und Fuß
        r = c.post("/briefbogen", json={"inhalt": base64.b64encode(text_pdf([], "BT /F1 20 Tf 430 790 Td (Kopf) Tj ET BT /F1 7 Tf 60 40 Td (Fuss) Tj ET")).decode()}, headers=k)
        assert r.status_code == 200, r.text
        import zipfile
        wz = zipfile.ZipFile(io.BytesIO(base64.b64decode(r.json()["docx"])))
        doc = wz.read("word/document.xml").decode()
        assert "word/media/briefbogen1.png" in wz.namelist() and 'behindDoc="1"' in wz.read("word/header1.xml").decode() and 'w:top="2552"' in doc, doc
        assert c.post("/briefbogen", json={"inhalt": base64.b64encode(b"kein pdf").decode()}, headers=k).status_code == 415
        # Logo aus dem bisherigen Bauportal (auch JPG) → PNG, verkleinert
        from PIL import Image as _Bild
        jb = io.BytesIO(); _Bild.new("RGB", (2400, 1200), (200, 30, 30)).save(jb, "JPEG")
        r = c.post("/bild/png", json={"inhalt": base64.b64encode(jb.getvalue()).decode()}, headers=k)
        pb = base64.b64decode(r.json()["png"])
        assert pb[:8] == b"\x89PNG\r\n\x1a\n" and _Bild.open(io.BytesIO(pb)).size == (1200, 600), r.text
        assert c.post("/bild/png", json={"inhalt": base64.b64encode(b"kein bild").decode()}, headers=k).status_code == 415
        # Vorlagen im Stil des Büros (07.12.2026): Protokoll auf dem Briefbogen bzw. nur mit seinen Rändern, Tabelle, Präsentation
        bb = base64.b64encode(text_pdf([], "BT /F1 20 Tf 430 790 Td (Kopf) Tj ET BT /F1 7 Tf 60 40 Td (Fuss) Tj ET")).decode()
        for unterlegt in (True, False):
            r = c.post("/buerodokument", json={"art": "protokoll", "briefbogen": bb, "unterlegt": unterlegt}, headers=k)
            dz = zipfile.ZipFile(io.BytesIO(r.content)); doc = dz.read("word/document.xml").decode()
            assert r.status_code == 200 and "Protokoll" in doc and ("headerReference" in doc) == unterlegt and 'w:top="2552"' in doc, doc[:300]
        assert "xl/worksheets/sheet1.xml" in zipfile.ZipFile(io.BytesIO(c.post("/buerodokument", json={"art": "tabelle"}, headers=k).content)).namelist()
        assert "ppt/slides/slide2.xml" in zipfile.ZipFile(io.BytesIO(c.post("/buerodokument", json={"art": "praesentation"}, headers=k).content)).namelist()
        assert c.post("/buerodokument", json={"art": "gibtsnicht"}, headers=k).status_code == 400
        # vervollständigt 19.12.2026: Bürokopf (Logo, Bürodaten, Folgeseiten „Seite x von y“), Form A oben 27 mm, Empfänger und Betreff aus dem Projekt
        r = c.post("/buerodokument", json={"art": "brief_a", "papier": "kopf", "kopf": {"name": "GK3", "anschrift": "Weg 1 · 45127 Essen", "kontakt": "Tel. 1", "bank": ""},
                   "empfaenger": ["Max Muster", "Musterweg 2", "45128 Essen"], "betreff": "Bauvorhaben Haus – [Betreff]"}, headers=k)
        dz = zipfile.ZipFile(io.BytesIO(r.content)); doc = dz.read("word/document.xml").decode()
        assert r.status_code == 200 and 'w:top="1531"' in doc and "Max Muster" in doc and "Bauvorhaben Haus" in doc and "footerReference" in doc, doc[:400]
        assert "NUMPAGES" in dz.read("word/bkopf2.xml").decode() and "Weg 1" in dz.read("word/bkopf1.xml").decode()
        for art in ("gutachten", "kurzmitteilung", "telefonnotiz", "flaechen", "aufmass", "kosten"):
            assert c.post("/buerodokument", json={"art": art, "papier": "kopf"}, headers=k).status_code == 200, art
        # Platzhalter auch in Kopf- und Fußzeilen der Excel-Blätter („&“ dort verdoppelt)
        x = base64.b64encode(c.post("/buerodokument", json={"art": "tabelle"}, headers=k).content).decode()
        assert "projekt.name" in c.post("/platzhalter", json={"inhalt": x}, headers=k).json()["schluessel"]
        neu = c.post("/platzhalter", json={"inhalt": x, "werte": {"projekt.name": "Haus & Hof", "projekt.nummer": "", "buero.name": "GK3", "heute": "19.12.2026"}}, headers=k).content
        blatt = zipfile.ZipFile(io.BytesIO(neu)).read("xl/worksheets/sheet1.xml").decode()
        assert "Haus &amp;&amp; Hof" in blatt and "{projekt.name}" not in blatt and "{heute}" not in blatt and "19.12.2026" in blatt, blatt[-600:]
        # Brief (09.12.2026): Informationsblock mit Platzhaltern, die /platzhalter beim Anlegen füllt – Anschrift bleibt zum Ausfüllen
        r = c.post("/buerodokument", json={"art": "brief", "absender": "GK3 · Frankenstr. 1 · 45134 Essen"}, headers=k)
        inhalt = base64.b64encode(r.content).decode()
        sl = c.post("/platzhalter", json={"inhalt": inhalt}, headers=k).json()["schluessel"]
        assert {"projekt.nummer|projekt", "ich", "ich.telefon", "ich.email", "heute"} <= set(sl), sl
        werte = {"projekt.nummer|projekt": "A498", "ich": "Matthias Knauff", "ich.telefon": "0201 777861", "ich.email": "mk@example.org", "heute": "09.12.2026"}
        doc = zipfile.ZipFile(io.BytesIO(c.post("/platzhalter", json={"inhalt": inhalt, "werte": werte}, headers=k).content)).read("word/document.xml").decode()
        assert all(w in doc for w in werte.values()) and "{" not in doc and "[Firma]" in doc, doc[:400]
        # Briefbogen unter einen Ausdruck legen: Ränder, Seite 1 auf dem Briefbogen, Folgeseiten ohne
        bb = base64.b64encode(text_pdf([], "BT /F1 20 Tf 430 790 Td (Kopf) Tj ET BT /F1 7 Tf 60 40 Td (Fuss) Tj ET")).decode()
        r = c.post("/briefbogen/unterlegen", json={"briefbogen": bb}, headers=k)
        assert r.status_code == 200 and r.json()["oben"] >= 45 and r.json()["unten"] >= 20, r.text
        from pypdf import PdfReader, PdfWriter
        w2 = PdfWriter(); [w2.add_blank_page(595, 842) for _ in range(2)]; zw = io.BytesIO(); w2.write(zw)
        r = c.post("/briefbogen/unterlegen", json={"briefbogen": bb, "pdf": base64.b64encode(zw.getvalue()).decode()}, headers=k)
        rd = PdfReader(io.BytesIO(r.content))
        assert r.status_code == 200 and len(rd.pages) == 2 and "Kopf" in rd.pages[0].extract_text() and "Kopf" not in (rd.pages[1].extract_text() or ""), r.text[:200]
        assert c.post("/woerter", json={"name": "a.doc", "inhalt": base64.b64encode(b"x").decode()}, headers=k).status_code == 415
        # Projektvorlage: Baum mit leeren Ordnern; anlegen und kopieren, nie überschreiben
        os.makedirs(f"{ordner}/A0 Projektvorlage LEER/A000 1. Planung/A000 Gewerk 1")
        os.makedirs(f"{ordner}/A0 Projektvorlage LEER/A000 Fotos")
        open(f"{ordner}/A0 Projektvorlage LEER/A000 1. Planung/A000 Adressdatei.xlsx", "wb").write(b"xlsx")
        r = c.post("/baum", json={"zugang": z, "pfad": "A0 Projektvorlage LEER"}, headers=k).json()["eintraege"]
        assert [(e["pfad"], e["ordner"]) for e in r] == [("A000 1. Planung", True), ("A000 1. Planung/A000 Adressdatei.xlsx", False),
                                                       ("A000 1. Planung/A000 Gewerk 1", True), ("A000 Fotos", True)], r
        v = {"zugang": z, "pfad": "A483 Neubau", "vorlage": "A0 Projektvorlage LEER", "ordner": ["A483 1. Planung", "A483 Fotos"],
             "kopien": [["A000 1. Planung/A000 Adressdatei.xlsx", "A483 1. Planung/A483 Adressdatei.xlsx"]]}
        r = c.post("/vorlage", json=v, headers=k).json()
        assert r == {"ordner": 2, "dateien": 1, "fehler": []}, r
        assert open(f"{ordner}/A483 Neubau/A483 1. Planung/A483 Adressdatei.xlsx", "rb").read() == b"xlsx"
        open(f"{ordner}/A483 Neubau/A483 1. Planung/A483 Adressdatei.xlsx", "wb").write(b"eigen")
        assert c.post("/vorlage", json=v, headers=k).json()["dateien"] == 0, "vorhandene Datei bleibt"
        assert open(f"{ordner}/A483 Neubau/A483 1. Planung/A483 Adressdatei.xlsx", "rb").read() == b"eigen"
        assert c.post("/vorlage", json={**v, "ordner": ["../raus"]}, headers=k).status_code == 400
        # „＋ Neuer Ordner“ in einem Ordner, den es erst mit dem Ablegen gäbe (28.12.2026): er entsteht mit; gibt es ihn schon, bleibt er
        for name in ("Neu", "Noch einer"):
            r = c.post("/aktion", json={"zugang": z, "art": "ordner", "ziel": "2026-01 Haus A/A001 5. Protokolle", "name": name}, headers=k)
            assert r.status_code == 200 and r.json()["neu"] == [f"2026-01 Haus A/A001 5. Protokolle/{name}"], r.text
        assert c.post("/vorlage", json={**v, "kopien": [["../x", "y"]]}, headers=k).status_code == 400
        # Bauportal Office: Datei ersetzen – vorher eine Fassung; leere Dateien
        os.makedirs(f"{ordner}/Office", exist_ok=True)
        open(f"{ordner}/Office/Brief.docx", "wb").write(b"alt")
        e = {"zugang": z, "pfad": "Office", "name": "Brief.docx", "inhalt": base64.b64encode(b"neu").decode(), "fassung": ["Office/_Fassungen/Brief", "2026-12-01 10-00-00 Matthias.docx"]}
        r = c.post("/ersetzen", json=e, headers=k)
        assert r.status_code == 200 and r.json()["groesse"] == 3 and r.json()["geaendert"], r.text
        assert open(f"{ordner}/Office/Brief.docx", "rb").read() == b"neu"
        assert open(f"{ordner}/Office/_Fassungen/Brief/2026-12-01 10-00-00 Matthias.docx", "rb").read() == b"alt"
        assert c.post("/ersetzen", json=e, headers=k).status_code == 200
        assert open(f"{ordner}/Office/_Fassungen/Brief/2026-12-01 10-00-00 Matthias (2).docx", "rb").read() == b"neu", "Fassung nie überschrieben"
        assert c.post("/ersetzen", json={**e, "fassung": ["../raus", "x.docx"]}, headers=k).status_code == 400
        assert c.post("/ersetzen", json={**e, "name": "../x.docx"}, headers=k).status_code == 400
        import zipfile
        for art, teil in (("docx", "word/document.xml"), ("xlsx", "xl/workbook.xml"), ("pptx", "ppt/presentation.xml"), ("odg", "content.xml")):
            r = c.post("/leer", json={"art": art}, headers=k)
            assert r.status_code == 200 and teil in zipfile.ZipFile(io.BytesIO(r.content)).namelist(), art
        assert zipfile.ZipFile(io.BytesIO(c.post("/leer", json={"art": "odg"}, headers=k).content)).namelist()[0] == "mimetype"
        assert c.post("/leer", json={"art": "exe"}, headers=k).status_code == 400
        # Verschieben: in einen (neuen) Unterordner, ohne zu überschreiben
        open(f"{ordner}/Eingang.pdf", "wb").write(b"%PDF eins")
        r = c.post("/verschieben", json={"zugang": z, "pfad": "Eingang.pdf", "nach": "Scans/verarbeitet"}, headers=k)
        assert r.status_code == 200 and r.json()["name"] == "Eingang.pdf", r.text
        open(f"{ordner}/Eingang.pdf", "wb").write(b"%PDF zwei")
        assert c.post("/verschieben", json={"zugang": z, "pfad": "Eingang.pdf", "nach": "Scans/verarbeitet"}, headers=k).json()["name"] == "Eingang (2).pdf"
        assert open(f"{ordner}/Scans/verarbeitet/Eingang.pdf", "rb").read() == b"%PDF eins"
        assert c.post("/verschieben", json={"zugang": z, "pfad": "../x.pdf", "nach": "a"}, headers=k).status_code == 400
        # Amtlicher Vordruck (Bauantrag): Felder lesen und ausfüllen
        vd = base64.b64encode(open(os.path.join(os.path.dirname(__file__), "../../tests/daten/anlage_i_2.pdf"), "rb").read()).decode()
        r = c.post("/formular/felder", json={"inhalt": vd}, headers=k)
        assert r.status_code == 200, r.text
        F = {f["name"]: f for f in r.json()["felder"]}
        assert F["Text1"]["tu"] == "Bauherrschaft Name" and F["KK1"]["typ"] == "kreuz" and len(F) == 13, F
        L = F["Text1"]["lagen"]   # Lage auf dem Blatt (Im PDF ausfüllen)
        assert len(L) == 1 and L[0]["seite"] == 1 and 0 < L[0]["x"] < 1 and 0 < L[0]["y"] < 1 and 0 < L[0]["w"] < 1 and 0 < L[0]["h"] < 0.2, L
        assert F["KK1"]["lagen"][0]["an"] == "/Yes", F["KK1"]
        r = c.post("/formular/fuellen", json={"inhalt": vd, "werte": {"Text1": "Familie Muster", "KK1": True}}, headers=k)
        assert r.status_code == 200 and r.content.startswith(b"%PDF"), r.text
        from pypdf import PdfReader
        g = PdfReader(io.BytesIO(r.content)).get_fields()
        assert g["Text1"].get("/V") == "Familie Muster" and g["KK1"].get("/V") == "/Yes", g
        assert c.post("/formular/felder", json={"inhalt": base64.b64encode(b"kein pdf").decode()}, headers=k).status_code == 415
        for seite in PdfReader(io.BytesIO(r.content)).pages:   # Textfelder ohne weiße Fläche über der Beschriftung des Vordrucks
            for an in seite.get("/Annots") or []:
                an = an.get_object()
                assert an.get("/FT") != "/Tx" or "/BG" not in (an.get("/MK") or {}), an.get("/T")
        r = c.post("/pdf/zusammen", json={"teile": [vd, vd]}, headers=k)
        assert r.status_code == 200 and len(PdfReader(io.BytesIO(r.content)).pages) == 2, r.text
        from pypdf import PdfWriter
        qw = PdfWriter(); qw.add_blank_page(width=1191, height=842); qb = io.BytesIO(); qw.write(qb)
        r = c.post("/pdf/zusammen", json={"teile": [vd, base64.b64encode(qb.getvalue()).decode()]}, headers=k)   # Plan quer → hochkant gedreht
        assert [int(s.get("/Rotate") or 0) for s in PdfReader(io.BytesIO(r.content)).pages] == [0, 90], r.text
        r = c.post("/pdf/zusammen", json={"teile": [vd, vd], "kopien": [vd, vd, vd]}, headers=k)   # drei Ausfertigungen hintereinander
        assert r.status_code == 200 and len(PdfReader(io.BytesIO(r.content)).pages) == 6, r.text
        # Katalogdatei *.ava: Tabellen → Zeilen (die Access-Datei selbst ist lizenziert und liegt hier nicht)
        t = "Mauerwerk aus Kalksandstein\nd = 17,5 cm"
        lt = b"\xb1\x04" + b"\x00" * 12 + (len(t) | 0x20000).to_bytes(4, "little") + t.encode("utf-16-le") + b"\x00\x00"
        L = {"id": [1, 2, 3, 4, 5], "idParent": [0, 1, 2, 2, 1], "Nr": [1, 1, 1, 2, 2], "Art": ["1", "2", "P", "T", "2"],
             "OZ": ["012", "01", "0010", "0020", "02"], "Bez": ["Mauerarbeiten", "Wände", "KS-Mauerwerk 17,5", "Hinweis", "Leer"],
             "Eh": ["", "", "m2", "", ""], "KG": [None, None, "331", None, None], "EP": [0, 0, 0, 0, 0], "LTextID": [None, None, 7, None, None], "Faktor": [None] * 5}
        T = {"ID": [7], "txt4TT": ["gekürzt"], "LT": [lt]}
        E = {"id": [1, 2, 3], "IDParent": [3, 3, 3], "Bem": ['"von"', '"mittel"', '"bis"'], "EP": [500000, 620000, 800000], "Eh": ["m2"] * 3, "Datum": ["2019-07-01"] * 3, "Deleted": [False] * 3}
        zeilen, stand = dienst.katalog_zeilen(L, T, E, False)
        assert [(z["art"], z["ebene"], z["oz"], z["kurz"]) for z in zeilen] == [("titel", 0, "012", "Mauerarbeiten"), ("titel", 1, "01", "Wände"),
            ("position", 2, "01.0010", "KS-Mauerwerk 17,5"), ("titel", 1, "02", "Leer")], zeilen
        p = zeilen[2]
        assert p["lang"] == t and (p["ep_von"], p["ep_mittel"], p["ep_bis"]) == (50, 62, 80) and p["kg"] == "331" and stand == "2019-07", p
        assert c.post("/katalog/ava", json={"name": "x.ava", "inhalt": base64.b64encode(b"keine access-datei").decode()}, headers=k).status_code == 422
        # Qualifiziert unterschreiben (sign-me): PDF/A-2b zum Hochladen, danach die Signaturen des zurückgegebenen PDFs lesen
        from pypdf import PdfReader as Leser, PdfWriter as Schreiber
        w = Schreiber(); w.add_blank_page(200, 200); roh = io.BytesIO(); w.write(roh)
        r = c.post("/pdf/pdfa", json={"inhalt": base64.b64encode(roh.getvalue()).decode(), "titel": "Bauantrag (Test)"}, headers=k)
        assert r.status_code == 200 and r.content.startswith(b"%PDF"), r.text[:200]
        pa = Leser(io.BytesIO(r.content))
        assert "/OutputIntents" in pa.trailer["/Root"] and b"pdfaid:part" in pa.trailer["/Root"]["/Metadata"].get_object().get_data(), "PDF/A: Farbprofil und Kennung"
        assert c.post("/pdf/pdfa", json={"inhalt": base64.b64encode(b"kein pdf").decode()}, headers=k).status_code == 400
        sig = signiertes_pdf()
        r = c.post("/pdf/signaturen", json={"inhalt": base64.b64encode(sig).decode()}, headers=k).json()
        s0 = r["signaturen"][0]
        assert (s0["name"], s0["grund"], s0["inhaber"], s0["aussteller"], s0["ganz"], s0["gueltig"], s0["qualifiziert"]) == (
            "Max Muster", "Bauantrag", "Max Muster", "Test-CA qualifiziert", True, True, True), r
        assert r["ok"] and r["inhalt"] is None, r
        r = c.post("/pdf/signaturen", json={"inhalt": base64.b64encode(sig + b"\n% angehaengt\n").decode()}, headers=k).json()
        assert r["signaturen"][0]["ganz"] is False and not r["ok"] and "geändert" in r["fehler"], "danach etwas angehängt"
        r = c.post("/pdf/signaturen", json={"inhalt": base64.b64encode(sig.replace(b"(Bauantrag Haus Muster)", b"(Bauantrag Haus Mustar)")).decode()}, headers=k).json()
        assert r["signaturen"][0]["gueltig"] is False and "geändert" in r["signaturen"][0]["fehler"] and not r["ok"], "im signierten Bereich geändert: die Prüfsumme stimmt nicht"
        r = c.post("/pdf/signaturen", json={"inhalt": base64.b64encode(signiertes_pdf(qualifiziert=False)).decode()}, headers=k).json()
        assert r["ok"] and r["signaturen"][0]["qualifiziert"] is False, "fortgeschritten statt qualifiziert: gültig, aber nicht qualifiziert"
        o = lambda t: base64.b64encode(textpdf(t)).decode()
        assert c.post("/pdf/signaturen", json={"inhalt": base64.b64encode(sig).decode(), "original": o("Bauantrag Haus Muster")}, headers=k).json()["inhalt"] is True
        r = c.post("/pdf/signaturen", json={"inhalt": base64.b64encode(sig).decode(), "original": o("Bauantrag Haus Anders")}, headers=k).json()
        assert r["inhalt"] is False and not r["ok"] and "zuletzt gespeicherte" in r["fehler"], "anderer Text als das Schreiben"
        r = c.post("/pdf/signaturen", json={"inhalt": base64.b64encode(roh.getvalue()).decode()}, headers=k).json()
        assert r["signaturen"] == [] and not r["ok"] and "keine elektronische Unterschrift" in r["fehler"]
        # SMB-Credits: ein Server, der nur so viele Credits gewährt, wie verlangt (Fenster 1) – gleichzeitige Anfragen über dieselbe
        # Verbindung gehen trotzdem, weil der Dienst je Verbindung einmal um einen Vorrat bittet (vorher: „only 0 credits are available“)
        import smbclient._pool as pool
        verbindung = next(iter(pool._SMB_CONNECTIONS.values()))
        verbindung.sequence_window["high"] = verbindung.sequence_window["low"] + 1
        dienst._aufgestockt.discard(verbindung)
        assert c.post("/liste", json={"zugang": z, "pfad": ""}, headers=k).status_code == 200
        assert verbindung.sequence_window["high"] - verbindung.sequence_window["low"] >= 64, verbindung.sequence_window
        antworten = []
        laeufe = [threading.Thread(target=lambda: antworten.append(c.post("/liste", json={"zugang": z, "pfad": ""}, headers=k).status_code)) for _ in range(20)]
        [t.start() for t in laeufe]; [t.join() for t in laeufe]
        assert antworten == [200] * 20, antworten
        # VPN-Tunnel: ohne Stand aus; mit Stand Endpunkt, letzter Kontakt und Erreichbarkeit des Dateiservers (hier: Port 445 zu)
        dienst.TUNNEL_STAND = os.path.join(tempfile.mkdtemp(), "stand.json")
        assert c.post("/tunnel", headers=k).json() == {"an": False}
        with open(dienst.TUNNEL_STAND, "w") as f:
            f.write('{"an": true, "endpunkt": "x.myfritz.net:51820", "handshake": 1765180000}')
        os.environ["DATEISERVER_IP"] = "127.0.0.1"
        t = c.post("/tunnel", headers=k).json()
        assert t["an"] and t["endpunkt"] == "x.myfritz.net:51820" and t["handshake"] == 1765180000 and t["erreichbar"] is False, t
        assert c.post("/tunnel").status_code == 403
        # gespeicherte Mail (.eml): Kopf, Text, HTML mit eingebettetem Bild (cid), Anhang
        from email.message import EmailMessage
        em = EmailMessage(); em["From"] = "Anna <anna@example.org>"; em["To"] = "buero@example.org"; em["Subject"] = "Mängel Bad"
        em["Date"] = "Thu, 11 Dec 2026 10:15:00 +0100"; em.set_content("Hallo, anbei die Fotos.")
        em.add_alternative('<p>Hallo, <b>anbei</b></p><img src="cid:bild1">', subtype="html")
        em.get_payload()[1].add_related(b"\x89PNG\r\n", maintype="image", subtype="png", cid="<bild1>")
        em.add_attachment(b"%PDF-1.4", maintype="application", subtype="pdf", filename="Mängel.pdf")
        m = dienst._mail_lesen(em.as_bytes())
        assert m["betreff"] == "Mängel Bad" and "Anna" in m["von"] and m["datum"].startswith("2026-12-11T10:15") and "anbei die Fotos" in m["text"], m
        assert "<b>anbei</b>" in m["html"] and m["bilder"][0]["cid"] == "bild1" and m["anhaenge"] == [{"name": "Mängel.pdf", "groesse": 8}], m
        g, _ = dienst._mail_info(em.as_bytes())
        assert g[0][0] == "E-Mail" and ["Anhänge", "Mängel.pdf"] in g[0][1], g
        print("Dateidienst: alle Prüfungen bestanden")


if __name__ == "__main__":
    try:
        main()
    except BaseException:  # noqa: BLE001 – der Testserver läuft in eigenen Threads, deshalb hart beenden
        import traceback
        traceback.print_exc()
        os._exit(1)
    os._exit(0)
