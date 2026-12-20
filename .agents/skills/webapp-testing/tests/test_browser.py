from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))
from browser import validate_action, validate_config
from project import export_suite
from runtime import SuiteError, run_suite


class SuiteTests(unittest.TestCase):
    def suite(self):
        return {"version": 1, "auth": {"mode": "none"}, "cases": [{"id": "ui", "steps": [
            {"type": "browser", "actions": [{"action": "click", "selector": "#submit"}]}]}]}

    def test_validation_rejects_bad_parameters_and_typos(self):
        for action in [
            {"action": "check", "selector": "#x", "checked": "false"},
            {"action": "snapshot", "max_nodes": 1000},
            {"action": "scroll", "y": 0},
            {"action": "click", "selector": ".any"},
            {"action": "assert_text", "selector": "#x", "text": "hi", "excat": True},
            {"action": "press", "selector": "#x", "key": "Control+a"},
        ]:
            with self.subTest(action=action), self.assertRaises(ValueError):
                validate_action(action)

    def test_variable_selector_validates_then_runtime_rechecks(self):
        validate_action({"action": "click", "selector": "#order-${order_id}"}, allow_variables=True)
        with self.assertRaises(ValueError):
            validate_action({"action": "click", "selector": "#order-1 .other"})

    def test_config_validation_and_variable_endpoint(self):
        for config in [{"poll_interval_ms": 0}, {"step_timeout_ms": -1}, {"cdp_url": []},
                       {"cdp_url": "ws://localhost:bad"}, {"timeot_ms": 1}, {"backend": "chromium"},
                       {"obscura_bin": 1}, {"obscura_bin": "  "}, {"auto_start": "yes"},
                       {"backend": "lightpanda", "obscura_bin": "x"}, {"backend": "playwright", "auto_start": True},
                       {"backend": "obscura", "cdp_url": "ws://localhost:9222"},
                       {"backend": "playwright", "mcp_url": "http://localhost:8000/mcp"}]:
            with self.subTest(config=config), self.assertRaises(ValueError):
                validate_config(config)
        validate_config({"backend": "obscura", "mcp_url": "http://127.0.0.1:8000/mcp",
                         "auto_start": False, "obscura_bin": "C:/obscura/obscura.exe"})

    def test_suite_validation_happens_before_setup_requests(self):
        suite = self.suite()
        suite["setup"] = [{"type": "http", "method": "POST", "path": "/create"}]
        suite["cases"][0]["steps"][0]["actions"].append({"action": "fill", "selector": "#x"})
        with tempfile.TemporaryDirectory() as temp, patch("runtime.http_step") as http:
            source = Path(temp) / "suite.json"
            source.write_text(json.dumps(suite), encoding="utf-8")
            with self.assertRaises(SuiteError):
                run_suite(source, "http://127.0.0.1:5173")
            http.assert_not_called()

    def test_failed_action_evidence_is_in_report_and_teardown_runs(self):
        suite = self.suite()
        suite["teardown"] = [{"type": "http", "method": "DELETE", "path": "/cleanup"}]
        class FailedSession:
            def __init__(self, *args, **kwargs):
                self.last_evidence = {"failed_action": {"index": 1}, "snapshot": {"nodes": []}}

            def run_step(self, step):
                raise RuntimeError("Disconnected")

            def close(self):
                pass
        with tempfile.TemporaryDirectory() as temp, patch("browser.BrowserSession", FailedSession), patch("runtime.http_step", return_value={"cleanup": True}) as http:
            source = Path(temp) / "suite.json"
            source.write_text(json.dumps(suite), encoding="utf-8")
            result = run_suite(source, "http://127.0.0.1:5173")
            evidence = result["cases"][0]["steps"][0]["evidence"]
            self.assertEqual(evidence["failed_action"]["index"], 1)
            self.assertEqual(evidence["snapshot"], {"nodes": []})
            self.assertEqual(result["teardown"]["status"], "pass")
            http.assert_called_once()

    def test_export_contains_dom_helper_and_validates_offline(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "suite.json"
            source.write_text(json.dumps(self.suite()), encoding="utf-8")
            bundle = export_suite(source, Path(temp) / "bundle")
            self.assertTrue((bundle / "browser_dom.js").is_file())
            self.assertTrue((bundle / "bin" / "obscura" / "obscura.exe").is_file()
                            or (bundle / "bin" / "obscura" / "obscura").is_file())
            result = subprocess.run([sys.executable, "webtest.py", "validate", "--suite", "suite.json"], cwd=bundle, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(result.stdout)["status"], "valid")

    def test_exported_http_suite_runs_against_real_http_without_browser(self):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                body = b'{"data":{"status":"READY"}}'
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            def log_message(self, *args):
                pass
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with tempfile.TemporaryDirectory() as temp:
                suite = {"version": 1, "auth": {"mode": "none"}, "cases": [{"id": "api", "steps": [
                    {"type": "http", "path": "/ready", "expect": {"json": {"$.data.status": "READY"}}}]}]}
                source = Path(temp) / "suite.json"
                source.write_text(json.dumps(suite), encoding="utf-8")
                bundle = export_suite(source, Path(temp) / "bundle")
                result = subprocess.run([sys.executable, "run.py", "--frontend-url", f"http://127.0.0.1:{server.server_port}"],
                    cwd=bundle, capture_output=True, text=True, timeout=20)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(json.loads(result.stdout)["status"], "pass")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
