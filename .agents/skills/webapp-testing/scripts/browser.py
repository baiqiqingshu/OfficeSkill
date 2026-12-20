"""Action contract and batch execution for Obscura MCP."""
from __future__ import annotations

import asyncio
from pathlib import Path
import re
import time
from urllib.parse import urljoin, urlsplit

DOM_SCRIPT = Path(__file__).with_name("browser_dom.js").read_text(encoding="utf-8")
ID_PATTERN = r"#[A-Za-z_][A-Za-z0-9_.:-]*"
ACTIONS = {"goto", "click", "fill", "select", "check", "press", "scroll", "snapshot",
           "wait_for", "assert_text", "assert_value", "assert_visible", "assert_checked", "assert_url"}
READ_ACTIONS = {"wait_for", "assert_text", "assert_value", "assert_visible", "assert_checked"}
KEYS = {"Enter", "Escape", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "}
ACTION_FIELDS = {
    "goto": {"path"}, "click": set(), "fill": {"value"}, "select": {"value"},
    "check": {"checked"}, "press": {"key"}, "scroll": {"x", "y"}, "snapshot": {"max_nodes"},
    "wait_for": {"state"}, "assert_text": {"text", "exact"}, "assert_value": {"value"},
    "assert_visible": set(), "assert_checked": {"checked"}, "assert_url": {"path"},
}


def _origin(url):
    value = urlsplit(url)
    return (value.scheme.lower(), value.hostname, value.port or (443 if value.scheme == "https" else 80))


def _milliseconds(value, name, maximum=300000):
    if type(value) is not int or not 1 <= value <= maximum:
        raise ValueError(f"{name} must be an integer in [1, {maximum}]")
    return value


def validate_config(config, allow_variables=False):
    if not isinstance(config, dict):
        raise ValueError("browser must be an object")
    fields = {"backend", "mcp_url", "mcp_token_env", "timeout_ms",
              "step_timeout_ms", "storage", "obscura_bin", "auto_start"}
    if set(config) - fields:
        raise ValueError("Unknown browser configuration field")
    backend = config.get("backend", "obscura")
    if backend != "obscura":
        raise ValueError("Only the obscura MCP backend is supported")
    if "obscura_bin" in config and (not isinstance(config["obscura_bin"], str) or not config["obscura_bin"].strip()):
        raise ValueError("browser.obscura_bin must be a binary path")
    if "auto_start" in config and type(config["auto_start"]) is not bool:
        raise ValueError("browser.auto_start must be a boolean")
    field = "mcp_url"
    endpoint = config.get(field, "http://127.0.0.1:8000/mcp")
    if not isinstance(endpoint, str):
        raise ValueError("browser." + field + " must be a URL")
    if allow_variables:
        endpoint = re.sub(r"\$\{[A-Za-z_][\w.-]*\}", "1", endpoint)
        if re.fullmatch(r"\$\{[A-Za-z_][\w.-]*\}", config.get(field, "")):
            endpoint = "http://127.0.0.1:8000/mcp"
    try:
        parsed = urlsplit(endpoint)
        schemes = {"http", "https"}
        valid = parsed.scheme in schemes and parsed.hostname and parsed.port != 0 and not parsed.username and not parsed.password
    except ValueError:
        valid = False
    if not valid:
        raise ValueError("Invalid browser." + field + "; use a supported URL without embedded credentials")
    if "mcp_token_env" in config and (not isinstance(config["mcp_token_env"], str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", config["mcp_token_env"])):
        raise ValueError("browser.mcp_token_env must name an environment variable")
    _milliseconds(config.get("timeout_ms", 10000), "browser.timeout_ms")
    _milliseconds(config.get("step_timeout_ms", 60000), "browser.step_timeout_ms", 600000)
    storage = config.get("storage", {})
    if not isinstance(storage, dict) or set(storage) - {"localStorage", "sessionStorage"}:
        raise ValueError("browser.storage allows localStorage and sessionStorage objects")
    if any(not isinstance(entries, dict) for entries in storage.values()):
        raise ValueError("browser storage entries must be objects")


def validate_action(action, allow_variables=False):
    if not isinstance(action, dict) or not isinstance(action.get("action"), str) or action["action"] not in ACTIONS:
        raise ValueError("Unsupported browser action")
    name = action["action"]
    if set(action) - ({"id", "action", "selector", "timeout_ms"} | ACTION_FIELDS[name]):
        raise ValueError("Unknown field on browser action " + name)
    if name in {"goto", "assert_url"} and "selector" in action:
        raise ValueError(name + " does not take a selector")
    if "timeout_ms" in action:
        _milliseconds(action["timeout_ms"], "action.timeout_ms")
    selector = action.get("selector")
    if allow_variables and isinstance(selector, str):
        selector = re.sub(r"\$\{[A-Za-z_][\w.-]*\}", "value", selector)
    if name not in {"goto", "assert_url", "scroll", "snapshot"} or selector is not None:
        if not isinstance(selector, str) or not re.fullmatch(ID_PATTERN, selector):
            raise ValueError("Browser selector must be one stable ID, e.g. #order-create-submit")
    if name in {"goto", "assert_url"} and not isinstance(action.get("path"), str):
        raise ValueError(name + " needs a path")
    required = {"fill": "value", "select": "value", "assert_text": "text", "assert_value": "value", "press": "key"}
    if name in required and required[name] not in action:
        raise ValueError(name + " needs " + required[name])
    field = {"check": "checked", "assert_checked": "checked", "assert_text": "exact"}.get(name)
    if field and field in action and type(action[field]) is not bool:
        raise ValueError(field + " must be a boolean")
    if name == "wait_for" and action.get("state", "attached") not in {"attached", "detached", "visible", "hidden", "enabled"}:
        raise ValueError("wait_for state must be attached, detached, visible, hidden or enabled")
    if name == "press" and action["key"] not in KEYS:
        raise ValueError("press supports Enter, Escape, Tab, ArrowUp/Down/Left/Right and space")
    if name == "scroll":
        for field in ("x", "y"):
            if type(action.get(field, 0)) is not int or abs(action.get(field, 0)) > 100000:
                raise ValueError("scroll x/y must be integer deltas within +/-100000")
        if not action.get("x", 0) and not action.get("y", 0):
            raise ValueError("scroll needs a nonzero x or y delta")
    if name == "snapshot" and (type(action.get("max_nodes", 30)) is not int or not 1 <= action.get("max_nodes", 30) <= 80):
        raise ValueError("snapshot.max_nodes must be an integer in [1, 80]")


class BatchSession:
    """One owned context and page, reused across steps, with a private event loop."""

    def __init__(self, frontend_url, config=None, auth=None, token=""):
        self.frontend_url = frontend_url.rstrip("/") + "/"
        self.config, self.auth, self.token = {"backend": "obscura", **(config or {})}, auth or {}, token or ""
        validate_config(self.config)
        self.timeout = self.config.get("timeout_ms", 10000)
        self._page = None
        self._loop = None
        self.last_evidence = {}

    async def _start(self):
        if self._page is not None:
            return
        try:
            await self._connect()
        except BaseException:
            try:
                await self._close()
            except Exception as exc:
                self.last_evidence["connection_cleanup_error"] = type(exc).__name__
            raise

    @staticmethod
    def _condition(action, result):
        name = action["action"]
        exists = not result.get("error")
        if name == "wait_for":
            state = action.get("state", "attached")
            return {"attached": exists, "detached": result.get("count") == 0,
                    "visible": exists and result.get("visible"),
                    "hidden": result.get("count") == 0 or (exists and not result.get("visible")),
                    "enabled": exists and result.get("visible") and result.get("enabled")}[state]
        if not exists:
            return False
        if name in {"assert_text", "assert_value"}:
            return result.get("matches", False)
        if name == "assert_checked":
            if not result.get("checkable"):
                raise AssertionError("assert_checked needs a checkbox or radio")
            return result.get("checked") == action.get("checked", True)
        return result.get("visible", False)

    def _url(self, path):
        target = urljoin(self.frontend_url, path)
        if _origin(target) != _origin(self.frontend_url):
            raise ValueError("Browser navigation and URL assertions must stay on the frontend origin")
        return target

    async def _execute(self, step):
        await self._start()
        self.last_evidence["phase"] = "actions"
        for index, action in enumerate(step["actions"], 1):
            self.last_evidence["failed_action"] = {"index": index, "action": action["action"],
                **({"selector": action["selector"]} if "selector" in action else {})}
            self.last_evidence.pop("last_state", None)
            tick = time.monotonic()
            try:
                result = await asyncio.wait_for(self._action(action), action.get("timeout_ms", self.timeout) / 1000)
            except asyncio.TimeoutError as exc:
                raise AssertionError("Browser action timed out; dispatched actions are not replayed") from exc
            entry = {"index": index, "action": action["action"], "status": "pass",
                     "duration_ms": round((time.monotonic() - tick) * 1000)}
            if "selector" in action:
                entry["selector"] = action["selector"]
            if action["action"] in {"snapshot", "scroll"}:
                entry["result"] = result
            self.last_evidence["actions"].append(entry)
        self.last_evidence.pop("failed_action", None)
        self.last_evidence.pop("last_state", None)
        return self.last_evidence

    async def _diagnostic(self):
        if self._page is not None:
            try:
                self.last_evidence["snapshot"] = await asyncio.wait_for(
                    self._evaluate({"max_nodes": 20}, "snapshot"), 1)
            except Exception:
                self.last_evidence["snapshot"] = {"unavailable": True}

    def run_step(self, step):
        self.last_evidence = {"actions": [], "engine": self.engine,
                              "visibility": "DOM semantics; no visual layout validation", "phase": "validate"}
        if not isinstance(step.get("actions"), list) or not step["actions"]:
            raise ValueError("Browser step needs a nonempty actions list")
        for action in step["actions"]:
            validate_action(action)
        self.last_evidence.update(phase="connect", action_count=len(step["actions"]))
        if self._loop is None:
            self._loop = asyncio.new_event_loop()
        try:
            result = self._loop.run_until_complete(asyncio.wait_for(
                self._execute(step), self.config.get("step_timeout_ms", 60000) / 1000))
            result.pop("phase", None)
            return result
        except asyncio.TimeoutError as exc:
            self._loop.run_until_complete(self._diagnostic())
            raise AssertionError("Browser step budget exhausted; actions are not replayed") from exc
        except Exception:
            self._loop.run_until_complete(self._diagnostic())
            raise

    def close(self):
        if self._loop is not None:
            try:
                self._loop.run_until_complete(self._close())
            finally:
                self._loop.close()
                self._loop = None


def BrowserSession(frontend_url, config=None, auth=None, token=""):
    config = config or {}
    validate_config(config)
    from browser_mcp import NativeBrowserSession
    return NativeBrowserSession(frontend_url, config, auth, token)
