import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from project import export_suite, init_suite
from runtime import SuiteError, load_suite, run_suite


class FactoryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        base = init_suite(project=self.root).parent
        self.path = base / "orders" / "suite.json"
        self.path.parent.mkdir()
        self.case = {
            "id": "buy",
            "fixtures": [{"factory": "customer", "as": "first"},
                         {"factory": "customer", "as": "second", "overrides": {"category": "VIP"}}],
            "steps": [{"type": "http", "path": "/check/${fixture.second.id}", "expect": {"status": 201}}],
            "teardown": [{"type": "http", "path": "/finish/${fixture.first.id}"}],
        }
        self.calls = []
        self.bodies = []
        self.mismatch = False

    def save(self):
        self.path.write_text(json.dumps({"version": 1, "auth": {"mode": "none"}, "cases": [self.case]}))

    def respond(self, req, timeout):
        method = req.get_method()
        self.calls.append((method, req.selector))
        response = MagicMock()
        response.__enter__.return_value = response
        response.headers.get_content_charset.return_value = "utf-8"
        response.code = {"POST": 201, "GET": 200, "DELETE": 204}[method]
        response.read.return_value = b""
        if method == "POST":
            body = json.loads(req.data)
            self.bodies.append(body)
            name = "not-owned" if self.mismatch and len(self.bodies) == 2 else body["name"]
            response.read.return_value = json.dumps({"data": {"id": len(self.bodies), "name": name}}).encode()
        return response

    def run_mock(self, source):
        with patch("runtime.request.build_opener") as opener:
            opener.return_value.open.side_effect = self.respond
            return run_suite(source, "http://localhost")

    def test_exported_factories_release_in_reverse_after_business_failure(self):
        self.save()
        bundle = export_suite(self.path, self.root / "delivery")
        report = self.run_mock(bundle / "suite.json")
        self.assertEqual(report["status"], "fail")
        self.assertNotEqual(self.bodies[0]["name"], self.bodies[1]["name"])
        self.assertEqual(self.bodies[1]["category"], "VIP")
        self.assertEqual(self.calls[2:], [("GET", "/api/check/2"), ("GET", "/api/finish/1"),
                                         ("DELETE", "/api/customers/2"), ("DELETE", "/api/customers/1")])

    def test_wrong_marker_releases_only_previously_verified_records(self):
        self.mismatch = True
        self.save()
        report = self.run_mock(self.path)
        self.assertEqual(report["status"], "fail")
        self.assertEqual(self.calls[2:], [("DELETE", "/api/customers/1")])

    def test_invalid_references_fail_before_execution(self):
        for ref in [{"factory": "../outside"}, {"factory": "missing"}, {"factory": "customer", "as": "first"},
                    {"factory": "customer", "overrides": {"name": "existing"}}]:
            self.case["fixtures"][1] = ref
            self.save()
            with self.subTest(ref=ref), self.assertRaises(SuiteError):
                load_suite(self.path)
