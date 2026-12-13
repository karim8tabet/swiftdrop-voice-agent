"""Small CLI for the SwiftDrop agent on the Aethex Developer API. Standard library only.

Usage (from the repo root):
  python scripts/aethex.py models              list LLM models available to the key
  python scripts/aethex.py voices              list Nigerian voices
  python scripts/aethex.py deploy              create or update the agent and its tool
  python scripts/aethex.py show                print the live agent config and tools
  python scripts/aethex.py calls               list recent conversations for the agent
  python scripts/aethex.py transcript <id>     print one conversation transcript
  python scripts/aethex.py serve               browser test page on http://localhost:5000

Settings come from .env: AETHEX_API_KEY, AGENT_ID, TRACKER_URL (the Vercel forwarder URL), TRACKER_TOKEN.
"""

import json
import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = "https://api.aethexai.com/api/v1"
TOOL_FILE = ROOT / "agent" / "tool_log_rider_outcome.json"


def load_env():
    env = {}
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                env[key.strip()] = value.strip().strip('"')
    return env


ENV = load_env()


def need(name):
    value = ENV.get(name)
    if not value:
        sys.exit(f"Missing {name} in .env")
    return value


def api(method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE_URL + path, data=data, method=method)
    req.add_header("X-API-Key", need("AETHEX_API_KEY"))
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", "replace")
        try:
            return err.code, json.loads(raw)
        except json.JSONDecodeError:
            return err.code, {"error": raw}


def call_or_die(method, path, body=None):
    status, data = api(method, path, body)
    if status >= 300:
        sys.exit(f"{method} {path} failed ({status}): {json.dumps(data, indent=2)}")
    return data


def show_json(data):
    print(json.dumps(data, indent=2, ensure_ascii=False))


def agent_body():
    body = json.loads((ROOT / "agent" / "agent_config.json").read_text(encoding="utf-8"))
    body["system_prompt"] = (ROOT / "agent" / "system_prompt.md").read_text(encoding="utf-8")
    body["webhook_url"] = need("TRACKER_URL") + "?type=call_ended"
    return body


def as_list(data):
    return data.get("data", data) if isinstance(data, dict) else data


def deploy():
    body = agent_body()
    agent_id = ENV.get("AGENT_ID")
    if agent_id:
        agent = call_or_die("PATCH", f"/agents/{agent_id}", body)
        print(f"Updated agent {agent_id}")
    else:
        agent = call_or_die("POST", "/agents", body)
        agent_id = agent["id"]
        print(f"Created agent {agent_id}\nAdd this line to .env:  AGENT_ID={agent_id}")

    tool = json.loads(TOOL_FILE.read_text(encoding="utf-8"))
    tool["endpoint_url"] = need("TRACKER_URL") + "?type=outcome"
    tool["headers"] = {"X-Tracker-Token": need("TRACKER_TOKEN")}
    for existing in as_list(call_or_die("GET", f"/agents/{agent_id}/tools")) or []:
        if existing.get("name") == tool["name"]:
            call_or_die("DELETE", f"/agents/{agent_id}/tools/{existing['id']}")
    created = call_or_die("POST", f"/agents/{agent_id}/tools", tool)
    print(f"Tool {tool['name']} attached ({created.get('id')})")
    if agent.get("unfilled_variables"):
        print("Warning, unfilled variables:", agent["unfilled_variables"])


def show():
    agent_id = need("AGENT_ID")
    agent = call_or_die("GET", f"/agents/{agent_id}")
    agent["system_prompt"] = agent.get("system_prompt", "")[:200] + "..."
    show_json(agent)
    show_json(call_or_die("GET", f"/agents/{agent_id}/tools"))


def calls():
    agent_id = need("AGENT_ID")
    for conv in as_list(call_or_die("GET", "/conversations?limit=50")) or []:
        if conv.get("agent_id") == agent_id:
            secs = round((conv.get("total_duration_ms") or 0) / 1000)
            print(conv["id"], conv.get("created_at"), conv.get("status"), f"{secs}s", conv.get("turn_count"), "turns")


def transcript(conversation_id):
    for turn in as_list(call_or_die("GET", f"/conversations/{conversation_id}/transcript")) or []:
        tools = f"  [tool calls: {json.dumps(turn['tool_calls'])}]" if turn.get("tool_calls") else ""
        print(f"{turn.get('role', '?'):>9}: {turn.get('text', '')}{tools}")


class TestPage(BaseHTTPRequestHandler):
    """Serves web/index.html and proxies session calls so the API key stays on this machine."""

    def reply(self, status, data, content_type="application/json"):
        payload = data if isinstance(data, bytes) else json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            self.reply(200, (ROOT / "web" / "index.html").read_bytes(), "text/html; charset=utf-8")
        elif self.path == "/riders":
            self.reply(200, json.loads((ROOT / "test" / "riders.json").read_text(encoding="utf-8")))
        else:
            self.reply(404, {"error": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        parts = self.path.strip("/").split("/")
        if parts == ["session"]:
            riders = json.loads((ROOT / "test" / "riders.json").read_text(encoding="utf-8"))
            rider = riders.get(body.get("rider"), {})
            status, data = api("POST", "/conversation/connect",
                               {"agent_id": need("AGENT_ID"), "dynamic_variables": rider})
        elif len(parts) == 3 and parts[0] == "session" and parts[2] in ("offer", "end"):
            status, data = api("POST", f"/conversation/{parts[1]}/{parts[2]}", body)
        else:
            status, data = 404, {"error": "not found"}
        self.reply(status, data)

    def log_message(self, fmt, *args):
        print("  " + fmt % args)


def serve():
    need("AGENT_ID")
    print("Test page: http://localhost:5000  (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", 5000), TestPage).serve_forever()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "models":
        show_json(call_or_die("GET", "/models"))
    elif cmd == "voices":
        for v in as_list(call_or_die("GET", "/voices?country=NG&limit=100")) or []:
            print(v.get("id"), v.get("name"), v.get("gender"), v.get("language"))
    elif cmd == "deploy":
        deploy()
    elif cmd == "show":
        show()
    elif cmd == "calls":
        calls()
    elif cmd == "transcript" and len(sys.argv) > 2:
        transcript(sys.argv[2])
    elif cmd == "serve":
        serve()
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
