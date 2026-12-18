"""
SMART CAMPUS - local web server
===============================

Run:  python app.py      then open http://127.0.0.1:8000
Uses only the Python standard library - nothing to install.

* The business logic lives in campus.py (same functions as main.py).
* The data structures live in structures.py (unchanged).
* This file only serves the website (web/ folder) and passes each browser
  request to campus.handle().

On Vercel there is no server: the browser runs campus.py + structures.py
itself with Pyodide (see web/app.js). Both ways run the same Python code.
"""

import json
import os
import threading
import webbrowser
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

from campus import Campus, handle

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(ROOT, "web")
CONTENT_TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                 ".js": "application/javascript; charset=utf-8", ".svg": "image/svg+xml"}

campus = Campus()
lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # keep the terminal quiet
        pass

    def send_json(self, data, status=200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/state":
            with lock:
                return self.send_json(handle(campus, "state", {}))
        if path == "/":
            path = "/index.html"
        full = os.path.normpath(os.path.join(WEB_DIR, path.lstrip("/")))
        if not full.startswith(WEB_DIR) or not os.path.isfile(full):
            self.send_error(404)
            return
        with open(full, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", CONTENT_TYPES.get(os.path.splitext(full)[1], "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        try:
            data = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            data = {}
        if not self.path.startswith("/api/"):
            self.send_error(404)
            return
        with lock:
            result = handle(campus, self.path[len("/api/"):], data)
        if result is None:
            self.send_error(404)
            return
        self.send_json(result)


def run():
    port = int(os.environ.get("PORT", "8000"))
    # On a hosting service (Render, Railway ...) set HOST=0.0.0.0 so the public can reach it.
    host = os.environ.get("HOST", "127.0.0.1")
    server = ThreadingHTTPServer((host, port), Handler)
    url = f"http://127.0.0.1:{port}"
    print("SMART CAMPUS website running at", url, "  (Ctrl+C to stop)")
    if os.environ.get("NO_BROWSER") != "1" and host == "127.0.0.1":
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")


if __name__ == "__main__":
    run()
