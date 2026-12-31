from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

SKILL = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SKILL / "scripts"))
from runtime import SuiteError, run_suite


class MockAuthTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "suite.json"
        self.suite = json.loads((SKILL / "assets/mock-suite.json").read_text(encoding="utf-8"))
        self.suite["teardown"] = [{"type": "http", "path": "/cleanup"}]
        self.secret = "qa-" + "s" * 32
        self.token = "wt_" + "t" * 43
        self.calls = []
        test = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                test.calls.append((self.path, self.headers.get("X-Webtest-Secret")))
                if self.headers.get("X-Webtest-Secret") != test.secret:
                    self.send_error(401)
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"token": test.token}).encode())

            def do_GET(self):
                bearer = self.headers.get("Authorization")
                test.calls.append((self.path, bearer))
                self.send_response(200 if bearer == "Bearer " + test.token else 401)
                self.end_headers()
                self.wfile.write(b'{"username":"wt-reader"}')

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}"
        env = patch.dict(os.environ, {"WEBTEST_QA_FRONTEND_URL": url, "WEBTEST_QA_API_URL": url + "/api",
                                     "WEBTEST_QA_MOCK_SECRET": self.secret, "WEBTEST_QA_TOKEN": "unused"}, clear=True)
        env.start()
        self.addCleanup(env.stop)

    def execute(self):
        self.path.write_text(json.dumps(self.suite), encoding="utf-8")
        report = run_suite(self.path, environment="qa")
        for key in ("report_json", "report_markdown"):
            text = Path(report[key]).read_text(encoding="utf-8")
            self.assertNotIn(self.secret, text)
            self.assertNotIn(self.token, text)
        return report

    def test_issue_verify_and_share_with_browser_and_cleanup(self):
        self.suite["cases"][0]["steps"].append({"type": "browser", "actions": [{"action": "goto", "path": "/"}]})
        with patch("browser.BrowserSession") as session:
            session.return_value.run_step.return_value = {"echo": self.token}
            report = self.execute()
            self.assertEqual(report["status"], "pass", report)
            self.assertEqual(session.call_args.kwargs["config"]["storage"]["localStorage"]["token"], self.token)
        me = ("/api/__webtest/me", "Bearer " + self.token)
        self.assertEqual(self.calls, [("/api/__webtest/token", self.secret), me, me,
                                     ("/api/__webtest/me", None), ("/api/cleanup", "Bearer " + self.token)])

    def test_mismatch_or_rejected_secret_stops_before_setup_and_cleanup(self):
        self.suite["setup"] = [{"type": "http", "path": "/prepare"}]
        self.suite["auth"]["user"] = "wt-other"
        self.assertEqual(self.execute()["status"], "error")
        self.assertEqual(len(self.calls), 2)
        os.environ["WEBTEST_QA_MOCK_SECRET"] = "x" * 32
        self.assertEqual(self.execute()["status"], "error")
        self.assertEqual(len(self.calls), 3)

    def test_no_fallback_and_no_remote_plaintext(self):
        os.environ["WEBTEST_MOCK_SECRET"] = os.environ.pop("WEBTEST_QA_MOCK_SECRET")
        self.assertIn("WEBTEST_QA_MOCK_SECRET", self.execute()["error"])
        os.environ["WEBTEST_QA_API_URL"] = "http://qa.invalid/api"
        with self.assertRaisesRegex(SuiteError, "HTTPS"):
            self.execute()
        self.assertFalse(self.calls)
