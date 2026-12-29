"""KI-Ausgang: die EINE Stelle, an der das Bauportal mit einer KI spricht – im Büro (Ollama) oder außerhalb
(Claude, ChatGPT, Gemini).

Hilfsdienst – nur aus dem Bauportal erreichbar, kein Port nach außen, merkt sich nichts: Zugangsschlüssel und Text
kommen mit jeder Anfrage und werden nicht aufbewahrt oder protokolliert. Was nach außen geht, hat das Bauportal
vorher von Namen befreit (Anonymisierung); dieser Dienst reicht nur durch.
"""
import os

import httpx
from fastapi import FastAPI, Header
from fastapi.responses import JSONResponse
from pydantic import BaseModel

SCHLUESSEL = os.environ.get("DIENST_SCHLUESSEL", "")
ADRESSEN = {"claude": "https://api.anthropic.com", "openai": "https://api.openai.com", "gemini": "https://generativelanguage.googleapis.com",
            "mistral": "https://api.mistral.ai"}   # Mistral (EU, 20.12.2026): dieselbe Schnittstelle wie OpenAI
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
transport: httpx.AsyncBaseTransport | None = None   # in den Tests ein nachgestellter Anbieter


class Anbindung(BaseModel):
    art: str                 # ollama | claude | openai | gemini | mistral
    adresse: str = ""        # nur Ollama: wo es im Büro läuft, z. B. http://192.168.1.20:11434
    schluessel: str = ""     # Zugangsschlüssel des Anbieters (nicht bei Ollama)
    modell: str = ""


class Frage(Anbindung):
    anweisung: str           # was die KI tun soll
    text: str                # womit
    hoechstens: int = 16000  # Länge der Antwort in Token – bei Claude zählt das Nachdenken mit, 2000 reichten dafür nicht (29.12.2026)
    json_antwort: bool = False   # die Antwort ist JSON – wo der Anbieter dafür einen Schalter hat, wird er gesetzt
    netz: bool = False       # im Internet suchen und mit Fundstellen antworten (nur Anbieter außerhalb)


class Anbieterfehler(Exception):
    """Der Anbieter hat nicht brauchbar geantwortet. ein, aus, suchen: was die Anfrage trotzdem verbraucht hat."""

    def __init__(self, text: str, ein: int = 0, aus: int = 0, suchen: int = 0):
        super().__init__(text)
        self.verbrauch = {"ein": ein, "aus": aus, "suchen": suchen}


def basis(a: Anbindung) -> str:
    if a.art == "ollama":
        if not a.adresse.startswith(("http://", "https://")):
            raise Anbieterfehler("Die Adresse der KI im Büro fehlt (z. B. http://192.168.1.20:11434)")
        return a.adresse.rstrip("/")
    if a.art not in ADRESSEN:
        raise Anbieterfehler(f"Unbekannte Art der Anbindung: {a.art}")
    if not a.schluessel:
        raise Anbieterfehler("Für diese Anbindung ist noch kein Zugangsschlüssel hinterlegt")
    return ADRESSEN[a.art]


def kopf(a: Anbindung) -> dict:
    if a.art == "claude":
        return {"x-api-key": a.schluessel, "anthropic-version": "2023-06-01"}
    if a.art in ("openai", "mistral"):
        return {"authorization": f"Bearer {a.schluessel}"}
    if a.art == "gemini":
        return {"x-goog-api-key": a.schluessel}
    return {}


async def ruf(a: Anbindung, methode: str, pfad: str, body: dict | None = None, zeit: float = 300) -> dict:
    try:
        async with httpx.AsyncClient(timeout=zeit, transport=transport) as c:
            r = await c.request(methode, basis(a) + pfad, headers=kopf(a), json=body)
    except httpx.TimeoutException:
        raise Anbieterfehler("Die KI hat nicht rechtzeitig geantwortet") from None
    except httpx.HTTPError:
        raise Anbieterfehler("Die KI ist nicht erreichbar" + (" – läuft Ollama, und stimmt die Adresse?" if a.art == "ollama" else "")) from None
    if r.status_code in (401, 403):
        raise Anbieterfehler("Der Anbieter lehnt den Zugangsschlüssel ab")
    if r.status_code == 404 and body is not None:
        raise Anbieterfehler(f"Das Modell „{a.modell}“ kennt der Anbieter nicht")
    if r.status_code == 429:
        raise Anbieterfehler("Der Anbieter meldet: zu viele Anfragen oder Guthaben aufgebraucht")
    if r.status_code in (500, 502, 503, 504, 529):
        raise Anbieterfehler("Der Anbieter ist gerade gestört oder überlastet – bitte gleich noch einmal")
    if r.status_code >= 400:
        try:
            d = r.json()
            f = d.get("error", d)
            grund = f.get("message", "") if isinstance(f, dict) else str(f)
        except ValueError:
            grund = ""
        raise Anbieterfehler(f"Der Anbieter meldet Fehler {r.status_code}" + (f": {grund[:300]}" if grund else ""))
    return r.json()


ABGESCHNITTEN = "Die Antwort der KI war zu lang und wurde abgeschnitten – bitte die Aufgabe kleiner fassen"
ABGELEHNT = "Die KI hat diese Anfrage abgelehnt"
UNVOLLSTAENDIG = "Die KI hat ihre Antwort abgebrochen"


def antwort(text: str, ende: str, ein: int, aus: int, suchen: int = 0, quellen: list[dict] | None = None, **mehr) -> dict:
    """Eine Antwort gilt nur, wenn sie vollständig ist: ende sagt, warum die KI aufgehört hat („fertig“, sonst der Grund für den Fehler)."""
    if ende != "fertig":
        raise Anbieterfehler(ende, ein, aus, suchen)
    if not text.strip():
        raise Anbieterfehler("Die KI hat nichts geantwortet", ein, aus, suchen)
    return {"text": text, "ein": ein, "aus": aus, "suchen": suchen, "quellen": quellen or [], **mehr}


def quellen_sammeln(funde: list[tuple[str, str, str]]) -> list[dict]:
    """Fundstellen, jede Adresse einmal, in der Reihenfolge der Antwort: Adresse, Titel, Wortlaut."""
    aus: dict[str, dict] = {}
    for url, titel, stelle in funde:
        if not url.startswith(("https://", "http://")):
            continue
        q = aus.setdefault(url, {"url": url, "titel": titel or url, "stelle": ""})
        q["stelle"] = q["stelle"] or stelle
    return list(aus.values())


async def frage_ollama(f: Frage) -> dict:
    # Ollama kürzt still, was nicht in sein Fenster passt: das Fenster nach dem Text wählen (in Stufen, sonst lädt es das Modell jedes Mal neu)
    platz = (len(f.anweisung) + len(f.text)) // 3 + min(f.hoechstens, 8000)
    fenster = next((n for n in (8192, 16384, 32768, 65536) if platz <= n), 131072)
    body = {"model": f.modell, "stream": False, "options": {"num_predict": f.hoechstens, "num_ctx": fenster},
            "messages": [{"role": "system", "content": f.anweisung}, {"role": "user", "content": f.text}]}
    if f.json_antwort:
        body["format"] = "json"
    d = await ruf(f, "POST", "/api/chat", body)
    return antwort(d.get("message", {}).get("content", ""), ABGESCHNITTEN if d.get("done_reason") == "length" else "fertig", d.get("prompt_eval_count", 0), d.get("eval_count", 0))


ENDE_CLAUDE = {"max_tokens": ABGESCHNITTEN, "model_context_window_exceeded": ABGESCHNITTEN, "refusal": ABGELEHNT}
SUCHEN_HOECHSTENS = 6


async def frage_claude(f: Frage) -> dict:
    body: dict = {"model": f.modell, "max_tokens": f.hoechstens, "system": f.anweisung, "messages": [{"role": "user", "content": f.text}]}
    if f.netz:
        # die einfache Fassung der Suche: die gibt es für alle Modelle, sie braucht keine Programmausführung beim Anbieter
        body["tools"] = [{"type": "web_search_20250305", "name": "web_search", "max_uses": SUCHEN_HOECHSTENS,
                          "user_location": {"type": "approximate", "country": "DE", "timezone": "Europe/Berlin"}}]
    ein = aus = suchen = 0
    bloecke: list[dict] = []
    for _ in range(6):
        d = await ruf(f, "POST", "/v1/messages", body)
        u = d.get("usage", {})
        ein, aus = ein + u.get("input_tokens", 0), aus + u.get("output_tokens", 0)
        suchen += (u.get("server_tool_use") or {}).get("web_search_requests", 0)
        bloecke += d.get("content", [])
        if d.get("stop_reason") != "pause_turn":
            break
        # eine lange Suche macht Pause: dieselben Teile zurückgeben, dann geht sie weiter
        body = {**body, "messages": [{"role": "user", "content": f.text}, {"role": "assistant", "content": bloecke}]}
    grund = d.get("stop_reason") or "end_turn"
    texte = [t for t in bloecke if t.get("type") == "text"]
    # mit Suche steht vor dem ersten Suchen oft nur „Ich sehe nach …“ – die Antwort beginnt hinter dem letzten Suchergebnis
    if f.netz:
        letzte = max((i for i, t in enumerate(bloecke) if t.get("type") == "web_search_tool_result"), default=-1)
        texte = [t for t in bloecke[letzte + 1:] if t.get("type") == "text"]
    funde = [(z.get("url", ""), z.get("title") or "", z.get("cited_text") or "") for t in texte for z in t.get("citations") or []]
    ende = "fertig" if grund in ("end_turn", "stop_sequence") else ENDE_CLAUDE.get(grund, UNVOLLSTAENDIG)
    return antwort("".join(t.get("text", "") for t in texte), ende, ein, aus, suchen, quellen_sammeln(funde))


async def frage_chat(f: Frage) -> dict:
    """ChatGPT und Mistral ohne Suche: dieselbe Schnittstelle."""
    body: dict = {"model": f.modell, "messages": [{"role": "system", "content": f.anweisung}, {"role": "user", "content": f.text}]}
    if f.json_antwort:
        body["response_format"] = {"type": "json_object"}
    d = await ruf(f, "POST", "/v1/chat/completions", body)
    w = (d.get("choices") or [{}])[0]
    n, u = w.get("message") or {}, d.get("usage", {})
    grund = w.get("finish_reason") or "stop"
    ende = ABGELEHNT if n.get("refusal") or grund == "content_filter" else ABGESCHNITTEN if grund in ("length", "model_length") else "fertig" if grund == "stop" else UNVOLLSTAENDIG
    return antwort(n.get("content") or "", ende, u.get("prompt_tokens", 0), u.get("completion_tokens", 0))


async def netz_openai(f: Frage) -> dict:
    d = await ruf(f, "POST", "/v1/responses", {"model": f.modell, "instructions": f.anweisung, "input": f.text, "store": False, "tool_choice": "required", "max_tool_calls": SUCHEN_HOECHSTENS,
                                              "tools": [{"type": "web_search", "user_location": {"type": "approximate", "country": "DE", "timezone": "Europe/Berlin"}}]})
    teile = [t for o in d.get("output", []) if o.get("type") == "message" for t in o.get("content", [])]
    suchen = sum(1 for o in d.get("output", []) if o.get("type") == "web_search_call" and (o.get("action") or {}).get("type", "search") == "search")
    grund = (d.get("incomplete_details") or {}).get("reason", "")
    ende = ABGELEHNT if any(t.get("type") == "refusal" for t in teile) or grund == "content_filter" else ABGESCHNITTEN if grund == "max_output_tokens" else "fertig" if d.get("status") == "completed" else UNVOLLSTAENDIG
    funde = [(a.get("url", ""), a.get("title") or "", "") for t in teile for a in t.get("annotations") or [] if a.get("type") == "url_citation"]
    u = d.get("usage") or {}
    return antwort("".join(t.get("text", "") for t in teile if t.get("type") == "output_text"), ende, u.get("input_tokens", 0), u.get("output_tokens", 0), suchen, quellen_sammeln(funde))


async def netz_mistral(f: Frage) -> dict:
    d = await ruf(f, "POST", "/v1/conversations", {"model": f.modell, "instructions": f.anweisung, "inputs": f.text, "stream": False, "store": False, "tools": [{"type": "web_search"}]})
    text, funde = "", []
    for o in d.get("outputs", []):
        if o.get("type") != "message.output":
            continue
        inhalt = o.get("content") or ""
        for t in [{"type": "text", "text": inhalt}] if isinstance(inhalt, str) else inhalt:
            if t.get("type") == "text":
                text += t.get("text", "")
            elif t.get("type") == "tool_reference":
                funde.append((t.get("url") or "", t.get("title") or "", ""))
    u = d.get("usage") or {}
    suchen = sum(n for k, n in (u.get("connectors") or {}).items() if k.startswith("web_search"))
    return antwort(text, "fertig", u.get("prompt_tokens", 0) + (u.get("connector_tokens") or 0), u.get("completion_tokens", 0), suchen, quellen_sammeln(funde))


async def frage_gemini(f: Frage) -> dict:
    body: dict = {"system_instruction": {"parts": [{"text": f.anweisung}]}, "contents": [{"role": "user", "parts": [{"text": f.text}]}]}
    if f.netz:
        body["tools"] = [{"google_search": {}}]
    elif f.json_antwort:
        body["generationConfig"] = {"responseMimeType": "application/json"}
    d = await ruf(f, "POST", f"/v1beta/models/{f.modell.removeprefix('models/')}:generateContent", body)
    k = (d.get("candidates") or [{}])[0]
    grund = k.get("finishReason") or ("SAFETY" if (d.get("promptFeedback") or {}).get("blockReason") else "STOP")
    ende = "fertig" if grund == "STOP" else ABGESCHNITTEN if grund == "MAX_TOKENS" else ABGELEHNT if grund in ("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII") else UNVOLLSTAENDIG
    teile = (k.get("content") or {}).get("parts") or []
    m, u = k.get("groundingMetadata") or {}, d.get("usageMetadata", {})
    funde = [((c.get("web") or {}).get("uri", ""), (c.get("web") or {}).get("title") or "", "") for c in m.get("groundingChunks") or []]
    # Suchvorschläge: Google verlangt, sie zur Antwort zu zeigen – fertiges HTML, das die Oberfläche abgeschottet zeigt
    mehr = {"vorschlaege": m["searchEntryPoint"]["renderedContent"]} if (m.get("searchEntryPoint") or {}).get("renderedContent") else {}
    # das Nachdenken zählt der Anbieter für sich und rechnet es wie die Antwort ab
    return antwort("".join(t.get("text", "") for t in teile if not t.get("thought")), ende, u.get("promptTokenCount", 0) + u.get("toolUsePromptTokenCount", 0), u.get("candidatesTokenCount", 0) + u.get("thoughtsTokenCount", 0),
                   len([q for q in m.get("webSearchQueries") or [] if q.strip()]), quellen_sammeln(funde), **mehr)


async def fragen(f: Frage) -> dict:
    if not f.modell:
        raise Anbieterfehler("Für diese Anbindung ist noch kein Modell gewählt")
    basis(f)   # Adresse, Art und Schlüssel prüfen, bevor etwas gefragt wird
    if f.art == "ollama":
        if f.netz:
            raise Anbieterfehler("Die KI im Büro kann nicht im Internet suchen – dafür braucht es eine KI außerhalb")
        return await frage_ollama(f)
    if f.art == "claude":
        return await frage_claude(f)
    if f.art == "gemini":
        return await frage_gemini(f)
    if f.netz:
        return await (netz_openai(f) if f.art == "openai" else netz_mistral(f))
    return await frage_chat(f)


async def modelle(a: Anbindung) -> list[str]:
    """Was der Anbieter gerade anbietet – so muss niemand Modellnamen auswendig wissen, und die Liste veraltet nicht."""
    if a.art == "ollama":
        return sorted(m["name"] for m in (await ruf(a, "GET", "/api/tags", zeit=15)).get("models", []))
    if a.art == "gemini":
        d = await ruf(a, "GET", "/v1beta/models?pageSize=1000", zeit=30)
        return sorted(m["name"].removeprefix("models/") for m in d.get("models", []) if "generateContent" in m.get("supportedGenerationMethods", []))
    d = await ruf(a, "GET", "/v1/models?limit=1000" if a.art == "claude" else "/v1/models", zeit=30)
    return sorted(m["id"] for m in d.get("data", []))


def gepruef(x_schluessel: str | None):
    return None if SCHLUESSEL and x_schluessel == SCHLUESSEL else JSONResponse({"fehler": "Kein Zugriff"}, status_code=403)


@app.get("/health")
def health():
    return {"status": "ok", "version": os.environ.get("APP_VERSION", "dev")}


@app.post("/frage")
async def route_frage(f: Frage, x_schluessel: str | None = Header(default=None)):
    if (nein := gepruef(x_schluessel)) is not None:
        return nein
    try:
        return await fragen(f)
    except Anbieterfehler as e:
        return JSONResponse({"fehler": str(e), **e.verbrauch}, status_code=502)   # auch eine abgeschnittene Antwort hat Geld gekostet


@app.post("/modelle")
async def route_modelle(a: Anbindung, x_schluessel: str | None = Header(default=None)):
    if (nein := gepruef(x_schluessel)) is not None:
        return nein
    try:
        return {"modelle": await modelle(a)}
    except Anbieterfehler as e:
        return JSONResponse({"fehler": str(e)}, status_code=502)
