"""Serve one synthetic GET /health response on the loopback interface."""

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


SCENARIOS = {
    "healthy": {"details": {"state": "ready"}},
    "missing-field": {"details": {}},
    "wrong-type": {"details": {"state": 7}},
}


def handler_for(scenario):
    response = json.dumps(SCENARIOS[scenario]).encode("utf-8")

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            found = self.path == "/health"
            body = response if found else b'{"error":"not found"}'
            self.send_response(200 if found else 404)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scenario", choices=SCENARIOS, nargs="?", default="healthy")
    scenario = parser.parse_args().scenario
    with ThreadingHTTPServer(("127.0.0.1", 8765), handler_for(scenario)) as server:
        print(f"Serving {scenario} at http://127.0.0.1:8765/health  (Ctrl+C to stop)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
