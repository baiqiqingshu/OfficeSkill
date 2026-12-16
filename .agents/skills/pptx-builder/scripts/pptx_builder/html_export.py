"""Offline static HTML measurement and native PowerPoint export."""
from __future__ import annotations

import base64
from io import BytesIO
from pathlib import Path
import re

from lxml import html
from PIL import Image


_TAGS = set("""
    html head body meta title style main section article header footer aside nav div
    h1 h2 h3 h4 h5 h6 p span strong b em i u s del ins small mark sub sup br wbr hr
    blockquote pre code kbd samp cite time ul ol li dl dt dd figure figcaption img
""".split())
_ATTRS = set("""
    id class style lang dir role hidden title charset name content alt width height
    start type value
""".split())
_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"


def _check_css(css):
    # No CSS escapes or resource-producing functions, including string image-set().
    if re.search(r"\\|<|@\s*(?:import|font-face|namespace)|(?:url|src|image(?:-set)?|paint|expression)\s*\(", css, re.I):
        raise ValueError("HTML 仅允许静态内联 CSS，禁止外部资源、@font-face 及 CSS 转义")


def _image_uri(path):
    if path.stat().st_size > 50 * 1024 * 1024:
        raise ValueError("图片超过 50 MiB")
    data = path.read_bytes()
    try:
        with Image.open(BytesIO(data), formats=("PNG", "JPEG")) as image:
            if image.width * image.height > 40_000_000 or getattr(image, "is_animated", False):
                raise ValueError("仅接受不超过 4000 万像素的静态图片")
            mime = image.format.lower()
            image.verify()
    except (OSError, Image.DecompressionBombError) as exc:
        raise ValueError(f"无效的 PNG/JPEG 图片：{path.name}") from exc
    return f"data:image/{mime};base64," + base64.b64encode(data).decode("ascii")


def _static_html(source, destination):
    from .cli import _asset

    if source.is_relative_to(destination):
        raise ValueError("输出目录不能包含输入 HTML，请使用独立目录")
    if source.stat().st_size > 8 * 1024 * 1024:
        raise ValueError("HTML 超过 8 MiB 限制")
    parser = html.HTMLParser(no_network=True, remove_comments=True, remove_pis=True)
    root = html.document_fromstring(source.read_text(encoding="utf-8-sig"), parser=parser)
    images = {}
    for element in root.iter():
        tag = element.tag
        if tag not in _TAGS:
            raise ValueError(f"静态 HTML 不允许标签 <{tag}>")
        for attr in element.attrib:
            if tag == "img" and attr == "src":
                continue
            if attr in _ATTRS or (attr != "data-pptx-src" and re.fullmatch(r"(?:data|aria)-[a-z0-9_-]+", attr)):
                continue
            raise ValueError(f"静态 HTML 不允许属性 <{tag} {attr}>")
        _check_css(element.get("style", ""))
        if tag == "style":
            _check_css(element.text or "")
        if tag == "img":
            src = element.get("src", "")
            if src.startswith(("/", "\\")) or Path(src).suffix.lower() not in {".png", ".jpg", ".jpeg"}:
                raise ValueError("img.src 必须是相对本地 PNG/JPEG 路径")
            path = _asset(source.parent, src, "img.src")
            if path.is_relative_to(destination) or (source.parent / src.replace("\\", "/")).is_relative_to(destination):
                raise ValueError("输出目录不能包含输入图片，请使用独立目录")
            images[src] = path
            element.set("data-pptx-src", src)
            element.set("src", _image_uri(path))

    # Serialize only the validated tree. The browser never navigates to a file URL.
    head = root.find("head")
    if head is None:
        head = html.Element("head")
        root.insert(0, head)
    head.insert(0, html.Element("meta", {"http-equiv": "Content-Security-Policy", "content": _CSP}))
    return html.tostring(root, encoding="unicode", doctype="<!DOCTYPE html>"), images


def _measure(markup):
    from .cli import DEFAULT_SIZE

    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError as exc:
        raise RuntimeError("缺少 Python Playwright，请使用本地 wheel 离线安装 scripts/requirements-html.txt") from exc

    script = Path(__file__).with_name("html_scene.js").read_text(encoding="utf-8")
    with sync_playwright() as playwright:
        for channel in ("msedge", "chrome", None, "chromium"):
            try:
                browser = playwright.chromium.launch(channel=channel, headless=True)
                break
            except Error:
                continue
        else:
            raise RuntimeError("无法启动本地 Edge、Chrome 或 Playwright Chromium，请离线准备可用浏览器")
        try:
            context = browser.new_context(viewport=DEFAULT_SIZE, java_script_enabled=False,
                                          offline=True, service_workers="block")
            context.route("**/*", lambda route: route.abort())
            page = context.new_page()
            page.set_content(markup, wait_until="load")
            return page.evaluate(script)
        finally:
            browser.close()


def _audit(path, issues):
    from . import layout_checks

    native = layout_checks.audit_pptx(path)
    combined = list(issues)
    # Both checks can flag the same out-of-page element. Prefer the DOM diagnosis.
    seen = {(i["pageIndex"], i["kind"], tuple(i["elements"])) for i in issues}
    for issue in native["issues"]:
        ids = tuple(e.removeprefix("generated-") for e in issue["elements"])
        if (issue["pageIndex"], issue["kind"], ids) not in seen:
            combined.append({**issue, "source": "nativePptx"})
    layout = layout_checks._finish(combined, method="浏览器实测 DOM 与已保存 PPTX 的几何检查，不估算文字高度。")
    return layout, native


def render_html(source: Path, destination: Path, overwrite: bool, strict_layout: bool) -> dict:
    from . import cli, pptx_backend

    markup, images = _static_html(source, destination)
    scene = _measure(markup)
    pages, size = scene["pages"], scene["pageSize"]
    for page in pages:
        for node in page["nodes"]:
            if node["type"] == "image":
                if node.get("src") not in images:
                    raise ValueError("HTML 场景引用了未经校验的图片")
                node["src"] = images[node["src"]]

    def writer(stage):
        master, pptx = stage / "blank.pptx", stage / "presentation.pptx"
        pptx_backend.create_default_master(master, size, background="FFFFFF")
        pptx_backend.render_pptx(master, pages, size, pptx)
        master.unlink()
        layout, native = _audit(pptx, scene["issues"])
        report = {
            "schemaVersion": 1, "title": scene["title"] or source.stem,
            "pageCount": len(pages), "pageSize": size,
            "preview": f"请直接查看原 HTML：{source}",
            "warnings": ["请在本地 PowerPoint 或 LibreOffice 复核字体、换行和最终版式。"],
            "layout": layout, "nativeChecks": {"presentation.pptx": native},
            "outputs": ["presentation.pptx", "report.json"],
        }
        cli._write_json(stage / "report.json", report)
        return {
            "output": str(destination), "pageCount": len(pages), "pptx": str(destination / "presentation.pptx"),
            "layoutChecked": True, "layoutStatus": layout["status"], "layoutIssueCount": layout["issueCount"],
            "report": str(destination / "report.json"),
        }

    result = cli._directory_transaction(destination, overwrite, writer)
    result["strictLayoutFailed"] = bool(strict_layout and result["layoutIssueCount"])
    return result
