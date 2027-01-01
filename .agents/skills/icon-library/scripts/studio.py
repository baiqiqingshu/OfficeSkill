"""在本机浏览只读图标库。"""

import argparse
import json
import sqlite3
import webbrowser
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs


ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DB_URI = (ROOT / "icons.sqlite").as_uri() + "?mode=ro"
FILES = {
    "/": (WEB / "index.html", "text/html"),
    "/studio.css": (WEB / "studio.css", "text/css"),
    "/app.js": (WEB / "app.js", "text/javascript"),
    "/detail.js": (WEB / "detail.js", "text/javascript"),
    "/detail.css": (WEB / "detail.css", "text/css"),
    "/export.js": (WEB / "export.js", "text/javascript"),
    "/design": (WEB / "design.html", "text/html"),
    "/styles.json": (WEB / "styles.json", "application/json"),
    "/directions.json": (WEB / "directions.json", "application/json"),
    **{
        f"/{name}.{ext}": (WEB / f"{name}.{ext}", mime)
        for name in ("design", "review", "brands")
        for ext, mime in (("js", "text/javascript"), ("css", "text/css"))
    },
    "/notices": (ROOT / "THIRD_PARTY_NOTICES.txt", "text/plain"),
}
CSP = (
    "default-src 'none'; script-src 'self'; connect-src 'self'; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    "base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
)


def catalog() -> bytes:
    aliases = json.loads((ROOT / "scripts/aliases.json").read_text(encoding="utf-8-sig"))
    with closing(sqlite3.connect(DB_URI, uri=True)) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute("SELECT id, name, collection FROM icons ORDER BY id")
        icons = [dict(row) for row in rows]
    return json.dumps({"icons": icons, "aliases": aliases}, ensure_ascii=False).encode()


class StudioHandler(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        # 网格滚动会连续加载缩略图，只在终端保留异常请求。
        if code != 200:
            super().log_request(code, size)

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    def respond(self, content_type: str, body: bytes):
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path, _, query = self.path.partition("?")
        try:
            if path in FILES:
                file, mime = FILES[path]
                self.respond(mime, file.read_bytes())
            elif path == "/api/catalog":
                self.respond("application/json", catalog())
            elif path == "/api/svg":
                ids = parse_qs(query, keep_blank_values=True).get("id", [])
                if len(ids) != 1 or not ids[0].strip():
                    return self.send_error(400, "Expected one icon id")
                with closing(sqlite3.connect(DB_URI, uri=True)) as db:
                    row = db.execute("SELECT svg FROM icons WHERE id = ?", (ids[0],)).fetchone()
                if row is None:
                    return self.send_error(404)
                self.respond("image/svg+xml", row[0].encode())
            else:
                self.send_error(404)
        except FileNotFoundError:
            self.send_error(404)
        except ConnectionError:
            pass  # 浏览器滚动时可能取消图片请求。
        except (sqlite3.Error, OSError, ValueError) as exc:
            self.log_error("Could not load resource: %s", exc)
            self.send_error(500)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=47873, help="监听端口，默认 47873")
    parser.add_argument("--no-browser", action="store_true", help="不自动打开浏览器")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口必须在 0 到 65535 之间")
    try:
        with ThreadingHTTPServer(("127.0.0.1", args.port), StudioHandler) as server:
            url = f"http://127.0.0.1:{server.server_port}/"
            print(url, flush=True)
            if not args.no_browser:
                webbrowser.open(url)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except OSError as exc:
        parser.exit(1, f"启动失败：{exc}\n")


if __name__ == "__main__":
    main()
