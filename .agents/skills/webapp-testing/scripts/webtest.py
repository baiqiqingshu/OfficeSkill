#!/usr/bin/env python3
"""Unified command line for project analysis and real-service functional testing."""
from __future__ import annotations

import argparse
import json
import os
import sys

from runtime import load_suite, run_suite, service_command


def parser():
    root = argparse.ArgumentParser(description="Spring Boot + Vue real-service functional verification")
    commands = root.add_subparsers(dest="command", required=True)
    analyze = commands.add_parser("analyze", help="Collect concise project context and optional staged changes")
    analyze.add_argument("--project", required=True)
    analyze.add_argument("--output", required=True)
    analyze.add_argument("--requirements")
    analyze.add_argument("--staged", action="store_true")
    init = commands.add_parser("init", help="Create an editable suite directory")
    destination = init.add_mutually_exclusive_group(required=True)
    destination.add_argument("--output")
    destination.add_argument("--project", help="Create tests/functional in an existing checkout")
    unit = commands.add_parser("unit-init", help="Scaffold a failing unit test next to a real Java or Vue target")
    unit.add_argument("--source", required=True, help="Existing src/main/java/...java or src/...vue")
    export = commands.add_parser("export", help="Export a standalone, manually runnable suite")
    export.add_argument("--suite", required=True)
    export.add_argument("--output", required=True)
    validate = commands.add_parser("validate", help="Check suite structure and browser actions without connecting to services")
    validate.add_argument("--suite", required=True)
    run = commands.add_parser("run", help="Execute HTTP / SQL / browser steps")
    run.add_argument("--suite", required=True)
    target = run.add_mutually_exclusive_group(required=True)
    target.add_argument("--frontend-url", help="http(s) URL or HOST:PORT; also used for API proxy")
    target.add_argument("--env", choices=["local", "dev", "test", "qa", "ci"], help="Use WEBTEST_<ENV>_* settings")
    run.add_argument("--token", default=None, help="Token; WEBTEST_TOKEN avoids shell history")
    run.add_argument("--api-url", help="Independent backend base URL, including API prefix")
    run.add_argument("--output", help="Report directory; default creates a unique .webtest/runs directory")
    run.add_argument("--start-services", action="store_true")
    run.add_argument("--stop-services", action="store_true", help="Stop only services owned by this suite after execution")
    run.add_argument("--state-dir")
    run.add_argument("--mcp-url", help="Native MCP HTTP endpoint, e.g. http://HOST:8000/mcp")
    services = commands.add_parser("services", help="Manage only service processes started by this tool")
    services.add_argument("action", choices=["start", "status", "stop"])
    services.add_argument("--suite", required=True)
    services.add_argument("--state-dir")
    return root


def main(argv=None):
    args = parser().parse_args(argv)
    try:
        if args.command == "run":
            result = run_suite(args.suite, args.frontend_url, token=args.token, api_url=args.api_url,
                               output=args.output, start_services=args.start_services, stop_services=args.stop_services,
                               state_dir=args.state_dir, mcp_url=args.mcp_url, environment=args.env)
            print(json.dumps({key: result[key] for key in ("name", "status", "duration_seconds", "report_json", "report_markdown")}, ensure_ascii=False, indent=2))
            return 0 if result["status"] == "pass" else 1
        if args.command == "validate":
            suite = load_suite(args.suite)
            steps = [*suite.get("setup", []), *suite.get("teardown", []),
                     *(step for case in suite["cases"] for step in case["steps"] + case.get("teardown", []))]
            result = {"status": "valid", "cases": len(suite["cases"]), "steps": len(steps),
                      "fixture_instances": sum(len(case.get("fixtures", [])) for case in suite["cases"]),
                      "browser_actions": sum(len(step["actions"]) for step in steps if step["type"] == "browser"),
                      "note": "Structure only; no service, selector or business behavior has been verified"}
        elif args.command == "services":
            result = service_command(args.action, args.suite, args.state_dir)
        else:
            import project
            if args.command == "analyze":
                result = project.analyze_project(args.project, args.output, requirements=args.requirements, staged=args.staged)
            elif args.command == "init":
                result = {"suite": str(project.init_suite(args.output, args.project))}
            elif args.command == "unit-init":
                result = {"test": str(project.init_unit(args.source)), "status": "needs_business_assertions"}
            else:
                result = {"directory": str(project.export_suite(args.suite, args.output))}
        from runtime import Redactor
        result = Redactor({}, os.getenv("WEBTEST_TOKEN", "")).clean(result)
        print(json.dumps(result, ensure_ascii=False, indent=2, default=str))
        return 0
    except KeyboardInterrupt:
        print("Interrupted; services remain available. Use services stop to close owned services.", file=sys.stderr)
        return 130
    except Exception as exc:
        # Database driver exceptions can contain connection URLs; omit traceback/secret details.
        from runtime import Redactor
        cleaner = Redactor({}, os.getenv("WEBTEST_TOKEN", ""))
        if getattr(args, "token", None):
            cleaner.secrets.add(args.token)
        print(cleaner.clean(f"{type(exc).__name__}: {exc}"), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
