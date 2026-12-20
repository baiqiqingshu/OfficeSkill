import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from project import init_suite, init_unit
from runtime import SuiteError, load_suite, run_suite


class EnvironmentTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.path = init_suite(project=self.root)
        self.assertTrue(self.path.parent.joinpath(".gitignore").is_file())
        self.suite = load_suite(self.path)

    def test_unit_scaffolds_target_real_modules_and_never_overwrite(self):
        java = self.root / "backend/src/main/java/org/example/StockService.java"
        vue = self.root / "ui/src/Stock.vue"
        java.parent.mkdir(parents=True)
        vue.parent.mkdir(parents=True)
        java.write_text("package org.example;\nclass StockService {}")
        vue.write_text('<script setup lang="ts"></script>')
        (self.root / "ui/package.json").write_text("{}")
        for source, expected in [(java, "backend/src/test/java/org/example/StockServiceTest.java"),
                                 (vue, "ui/src/__tests__/Stock.spec.ts")]:
            dest = init_unit(source)
            self.assertEqual(dest, self.root / expected)
            self.assertNotIn("{{", dest.read_text(encoding="utf-8"))
            with self.assertRaises(FileExistsError):
                init_unit(source)

    def test_no_fallback_to_unscoped_credentials_or_database(self):
        env = {"WEBTEST_QA_FRONTEND_URL": "http://localhost:5173", "WEBTEST_TOKEN": "unscoped",
               "TEST_DATABASE_URL": "sqlite:///:memory:"}
        with patch.dict(os.environ, env, clear=True), patch("runtime.http_step") as http:
            with self.assertRaisesRegex(SuiteError, "WEBTEST_QA_TEST_DATABASE_URL"):
                run_suite(self.path, environment="qa")
            os.environ["WEBTEST_QA_TEST_DATABASE_URL"] = "sqlite:///:memory:"
            with self.assertRaisesRegex(SuiteError, "WEBTEST_QA_TOKEN"):
                run_suite(self.path, environment="qa")
            http.assert_not_called()

    def test_case_cleanup_and_new_ids_after_failure(self):
        calls = []
        def execute(step, api, auth, token, variables, redactor):
            calls.append((step["path"], token, variables["case_key"]))
            if step["path"] == "/create":
                variables["created"] = 42
                raise AssertionError("failure after write")
            if step["path"] == "/next":
                self.assertNotIn("created", variables)
            return {"message": token}

        self.path.write_text(json.dumps({"version": 1, "cases": [
            {"id": "a", "steps": [{"type": "http", "path": "/create"}],
             "teardown": [{"type": "http", "path": "/remove/${created}"}]},
            {"id": "b", "steps": [{"type": "http", "path": "/next"}]}
        ]}), encoding="utf-8")
        credential = self.root / "fixture"
        credential.write_text("synthetic-test-value\n", encoding="utf-8")
        with patch.dict(os.environ, {"WEBTEST_CI_TOKEN_FILE": str(credential),
                                     "WEBTEST_CI_FRONTEND_URL": "http://localhost:5173"}, clear=True), \
                patch("runtime.http_step", side_effect=execute):
            reports = [run_suite(self.path, environment="ci") for _ in range(2)]
        self.assertNotEqual(reports[0]["run_id"], reports[1]["run_id"])
        self.assertEqual([c[0] for c in calls], ["/create", "/remove/42", "/next"] * 2)
        self.assertEqual(calls[0][1], "synthetic-test-value")
        self.assertNotEqual(calls[0][2], calls[2][2])
        for report in reports:
            self.assertEqual(report["status"], "fail")
            self.assertEqual(report["cases"][1]["status"], "pass")
            self.assertNotIn("synthetic-test-value", json.dumps(report))
