"""Test des KI-Ausgangs gegen nachgestellte Anbieter: Jede der vier Arten bekommt die Anfrage in ihrer Form."""
import json
import os

os.environ["DIENST_SCHLUESSEL"] = "test"
import httpx  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import dienst  # noqa: E402

gesehen = []
OHNE_NETZ = {"suchen": 0, "quellen": []}
antworte = {}   # Rechnername -> Antworten, die der nachgestellte Anbieter der Reihe nach statt der üblichen gibt


def anbieter(req: httpx.Request) -> httpx.Response:
    body = json.loads(req.content) if req.content else None
    gesehen.append((req.method, str(req.url), dict(req.headers), body))
    u = req.url
    if antworte.get(u.host):
        return httpx.Response(200, json=antworte[u.host].pop(0))
    if u.host == "ollama.buero" and u.path == "/api/chat":
        return httpx.Response(200, json={"message": {"content": "Ollama: " + body["messages"][1]["content"]}, "prompt_eval_count": 12, "eval_count": 5})
    if u.host == "ollama.buero" and u.path == "/api/tags":
        return httpx.Response(200, json={"models": [{"name": "llama3.3:latest"}, {"name": "gemma3:12b"}]})
    if u.host == "api.anthropic.com" and u.path == "/v1/messages":
        if req.headers.get("x-api-key") != "sk-ant":
            return httpx.Response(401, json={"error": {"message": "invalid x-api-key"}})
        return httpx.Response(200, json={"content": [{"type": "text", "text": "Claude: " + body["messages"][0]["content"]}], "usage": {"input_tokens": 20, "output_tokens": 7}})
    if u.host == "api.anthropic.com" and u.path == "/v1/models":
        return httpx.Response(200, json={"data": [{"id": "claude-sonnet-5-5"}, {"id": "claude-haiku-5-5"}]})
    if u.host == "api.openai.com" and u.path == "/v1/chat/completions":
        if body["model"] == "gibt-es-nicht":
            return httpx.Response(404, json={"error": {"message": "model not found"}})
        return httpx.Response(200, json={"choices": [{"message": {"content": "OpenAI: " + body["messages"][1]["content"]}}], "usage": {"prompt_tokens": 9, "completion_tokens": 3}})
    if u.host == "api.mistral.ai" and u.path == "/v1/chat/completions":
        return httpx.Response(200, json={"choices": [{"message": {"content": "Mistral: " + body["messages"][1]["content"]}}], "usage": {"prompt_tokens": 7, "completion_tokens": 2}})
    if u.host == "api.mistral.ai" and u.path == "/v1/models":
        return httpx.Response(200, json={"data": [{"id": "mistral-large-latest"}]})
    if u.host == "generativelanguage.googleapis.com" and u.path.endswith(":generateContent"):
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "nachgedacht", "thought": True}, {"text": "Gemini: " + body["contents"][0]["parts"][0]["text"]}]}}],
                                         "usageMetadata": {"promptTokenCount": 8, "candidatesTokenCount": 4}})
    if u.host == "generativelanguage.googleapis.com" and u.path == "/v1beta/models":
        return httpx.Response(200, json={"models": [{"name": "models/gemini-flash", "supportedGenerationMethods": ["generateContent"]}, {"name": "models/einbettung", "supportedGenerationMethods": ["embedContent"]}]})
    return httpx.Response(500, json={"error": "unerwartet"})


dienst.transport = httpx.MockTransport(anbieter)
c = TestClient(dienst.app)
K = {"X-Schluessel": "test"}
frage = {"anweisung": "Formuliere aus.", "text": "Bodenplatte betoniert"}

assert c.post("/frage", json={"art": "ollama", **frage}).status_code == 403, "ohne Schlüssel kein Zugriff"
r = c.post("/frage", json={"art": "ollama", "adresse": "http://ollama.buero:11434/", "modell": "llama3.3", **frage}, headers=K)
assert r.status_code == 200 and r.json() == {"text": "Ollama: Bodenplatte betoniert", "ein": 12, "aus": 5, **OHNE_NETZ}, r.text
assert gesehen[-1][3]["messages"][0] == {"role": "system", "content": "Formuliere aus."} and gesehen[-1][3]["stream"] is False
assert c.post("/modelle", json={"art": "ollama", "adresse": "http://ollama.buero:11434"}, headers=K).json() == {"modelle": ["gemma3:12b", "llama3.3:latest"]}
assert "Adresse" in c.post("/frage", json={"art": "ollama", "modell": "x", **frage}, headers=K).json()["fehler"]

r = c.post("/frage", json={"art": "claude", "schluessel": "sk-ant", "modell": "claude-haiku-5-5", **frage}, headers=K)
assert r.json() == {"text": "Claude: Bodenplatte betoniert", "ein": 20, "aus": 7, **OHNE_NETZ}, r.text
assert gesehen[-1][2]["anthropic-version"] == "2023-06-01" and gesehen[-1][3]["system"] == "Formuliere aus." and gesehen[-1][3]["max_tokens"] == 16000
r = c.post("/frage", json={"art": "claude", "schluessel": "falsch", "modell": "claude-haiku-5-5", **frage}, headers=K)
assert r.status_code == 502 and "lehnt den Zugangsschlüssel ab" in r.json()["fehler"]
assert "kein Zugangsschlüssel" in c.post("/frage", json={"art": "claude", "modell": "m", **frage}, headers=K).json()["fehler"]
assert c.post("/modelle", json={"art": "claude", "schluessel": "sk-ant"}, headers=K).json()["modelle"] == ["claude-haiku-5-5", "claude-sonnet-5-5"]

r = c.post("/frage", json={"art": "openai", "schluessel": "sk-oa", "modell": "modell-a", **frage}, headers=K)
assert r.json()["text"] == "OpenAI: Bodenplatte betoniert" and gesehen[-1][2]["authorization"] == "Bearer sk-oa"
assert "kennt der Anbieter nicht" in c.post("/frage", json={"art": "openai", "schluessel": "sk-oa", "modell": "gibt-es-nicht", **frage}, headers=K).json()["fehler"]

r = c.post("/frage", json={"art": "gemini", "schluessel": "g-key", "modell": "models/gemini-flash", **frage}, headers=K)
assert r.json() == {"text": "Gemini: Bodenplatte betoniert", "ein": 8, "aus": 4, **OHNE_NETZ}, r.text
assert gesehen[-1][1].endswith("/v1beta/models/gemini-flash:generateContent") and gesehen[-1][2]["x-goog-api-key"] == "g-key"
assert c.post("/modelle", json={"art": "gemini", "schluessel": "g-key"}, headers=K).json() == {"modelle": ["gemini-flash"]}
assert "noch kein Modell" in c.post("/frage", json={"art": "gemini", "schluessel": "g", **frage}, headers=K).json()["fehler"]
# Mistral (EU, 20.12.2026): wie OpenAI, eigene Adresse
r = c.post("/frage", json={"art": "mistral", "schluessel": "m-key", "modell": "mistral-large-latest", **frage}, headers=K)
assert r.json() == {"text": "Mistral: Bodenplatte betoniert", "ein": 7, "aus": 2, **OHNE_NETZ} and gesehen[-1][2]["authorization"] == "Bearer m-key", r.text
assert c.post("/modelle", json={"art": "mistral", "schluessel": "m-key"}, headers=K).json() == {"modelle": ["mistral-large-latest"]}

# ---- Eine Antwort gilt nur, wenn sie vollständig ist (29.12.2026) – was sie gekostet hat, steht trotzdem dabei ----
def fehler_von(host: str, roh: dict, **mehr) -> dict:
    antworte[host] = [roh]
    r = c.post("/frage", json={"schluessel": "k", "modell": "m", **frage, **mehr}, headers=K)
    assert r.status_code == 502, r.text
    return r.json()


CLAUDE, OPENAI, GEMINI, MISTRAL = "api.anthropic.com", "api.openai.com", "generativelanguage.googleapis.com", "api.mistral.ai"
halb = [{"type": "text", "text": "Halber Sa"}]
f = fehler_von(CLAUDE, {"content": halb, "stop_reason": "max_tokens", "usage": {"input_tokens": 5, "output_tokens": 16000}}, art="claude")
assert "abgeschnitten" in f["fehler"] and f["ein"] == 5 and f["aus"] == 16000, f
assert "abgelehnt" in fehler_von(CLAUDE, {"content": [], "stop_reason": "refusal", "usage": {}}, art="claude")["fehler"]
assert "abgeschnitten" in fehler_von(OPENAI, {"choices": [{"finish_reason": "length", "message": {"content": "Halb"}}]}, art="openai")["fehler"]
assert "abgelehnt" in fehler_von(OPENAI, {"choices": [{"finish_reason": "stop", "message": {"content": None, "refusal": "nein"}}]}, art="openai")["fehler"]
assert "abgeschnitten" in fehler_von(GEMINI, {"candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": [{"text": "Halb"}]}}]}, art="gemini")["fehler"]
assert "abgelehnt" in fehler_von(GEMINI, {"promptFeedback": {"blockReason": "SAFETY"}}, art="gemini")["fehler"]
assert "abgeschnitten" in fehler_von("ollama.buero", {"message": {"content": "Halb"}, "done_reason": "length"}, art="ollama", adresse="http://ollama.buero:11434")["fehler"]
assert "nichts geantwortet" in fehler_von(CLAUDE, {"content": [], "stop_reason": "end_turn"}, art="claude")["fehler"]
# das Nachdenken von Gemini zählt mit
antworte[GEMINI] = [{"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "ja"}]}}], "usageMetadata": {"promptTokenCount": 8, "candidatesTokenCount": 4, "thoughtsTokenCount": 40}}]
assert c.post("/frage", json={"art": "gemini", "schluessel": "k", "modell": "m", **frage}, headers=K).json()["aus"] == 44
# JSON: der Schalter des Anbieters, wo es ihn gibt; das Fenster von Ollama wächst mit dem Text
c.post("/frage", json={"art": "openai", "schluessel": "k", "modell": "m", "json_antwort": True, **frage}, headers=K)
assert gesehen[-1][3]["response_format"] == {"type": "json_object"}
c.post("/frage", json={"art": "ollama", "adresse": "http://ollama.buero:11434", "modell": "m", "json_antwort": True, "anweisung": "x", "text": "y" * 60000}, headers=K)
assert gesehen[-1][3]["format"] == "json" and gesehen[-1][3]["options"]["num_ctx"] == 32768

# ---- Netzrecherche: Text, Fundstellen, Zahl der Suchen ----
def netz(art: str, host: str, *roh: dict) -> dict:
    antworte[host] = list(roh)
    r = c.post("/frage", json={"art": art, "schluessel": "k", "modell": "m", "netz": True, **frage}, headers=K)
    assert r.status_code == 200, r.text
    return r.json()


zitat = {"type": "web_search_result_location", "url": "https://a.de/x", "title": "Seite A", "cited_text": "kostet 80 €"}
# eine lange Suche macht Pause und geht mit denselben Teilen weiter
r = netz("claude", CLAUDE,
         {"content": [{"type": "text", "text": "Ich sehe nach."}, {"type": "server_tool_use", "id": "1", "name": "web_search", "input": {"query": "q"}}], "stop_reason": "pause_turn", "usage": {"input_tokens": 10, "output_tokens": 2, "server_tool_use": {"web_search_requests": 1}}},
         {"content": [{"type": "web_search_tool_result", "tool_use_id": "1", "content": []}, {"type": "text", "text": "Etwa 80 €."  , "citations": [zitat, zitat]}], "stop_reason": "end_turn", "usage": {"input_tokens": 20, "output_tokens": 5, "server_tool_use": {"web_search_requests": 1}}})
assert r == {"text": "Etwa 80 €.", "ein": 30, "aus": 7, "suchen": 2, "quellen": [{"url": "https://a.de/x", "titel": "Seite A", "stelle": "kostet 80 €"}]}, r
assert gesehen[-1][3]["messages"][1]["role"] == "assistant" and gesehen[-1][3]["tools"][0]["type"] == "web_search_20250305"
r = netz("openai", OPENAI, {"status": "completed", "output": [{"type": "web_search_call", "action": {"type": "search"}}, {"type": "web_search_call", "action": {"type": "open_page"}},
         {"type": "message", "content": [{"type": "output_text", "text": "Etwa 80 €.", "annotations": [{"type": "url_citation", "url": "https://b.de", "title": "B"}]}]}], "usage": {"input_tokens": 3, "output_tokens": 4}})
assert r["suchen"] == 1 and r["quellen"] == [{"url": "https://b.de", "titel": "B", "stelle": ""}] and gesehen[-1][1].endswith("/v1/responses") and gesehen[-1][3]["store"] is False, r
r = netz("mistral", MISTRAL, {"outputs": [{"type": "tool.execution"}, {"type": "message.output", "content": [{"type": "text", "text": "Etwa 80 €."}, {"type": "tool_reference", "url": "https://c.de", "title": "C"}]}],
                              "usage": {"prompt_tokens": 3, "connector_tokens": 10, "completion_tokens": 4, "connectors": {"web_search": 1}}})
assert (r["text"], r["ein"], r["suchen"], r["quellen"][0]["titel"]) == ("Etwa 80 €.", 13, 1, "C") and gesehen[-1][3]["store"] is False, r
r = netz("gemini", GEMINI, {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "Etwa 80 €."}]}, "groundingMetadata": {"webSearchQueries": ["q1", "q2", ""], "searchEntryPoint": {"renderedContent": "<div>q1</div>"},
         "groundingChunks": [{"web": {"uri": "https://d.de", "title": "d.de"}}, {"web": {"uri": "javascript:x", "title": "böse"}}]}}]})
assert r["suchen"] == 2 and [q["url"] for q in r["quellen"]] == ["https://d.de"] and r["vorschlaege"] == "<div>q1</div>" and gesehen[-1][3]["tools"] == [{"google_search": {}}], r
assert "nicht im Internet" in fehler_von("ollama.buero", {}, art="ollama", adresse="http://ollama.buero:11434", netz=True)["fehler"]
print("KI-Ausgang: alle Prüfungen bestanden")
