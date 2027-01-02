"""Assemble offline wafer-release decks and self-contained gallery previews."""
from __future__ import annotations

from base64 import b64encode
from html import escape
from io import BytesIO
import os
from pathlib import Path
import re
from string import Template
from tempfile import mkdtemp


ASSETS = Path(__file__).resolve().parents[2] / "assets" / "fab"
THEMES = ("fab", "swiss", "blueprint", "consulting")
PAGES = (
    "cover", "flow", "console", "scope", "acceptance", "exceptions",
    "architecture", "tradeoff", "sequence", "trace", "evidence",
    "metrics", "milestones", "risks", "decision", "ucd", "uml", "compare",
    "matrix", "rollout", "contract",
    "briefing", "rules", "budget", "retro", "layers",
)
SCENES = {
    "walkthrough": ("cover", "briefing", "flow", "console", "exceptions", "ucd", "compare", "trace", "evidence"),
    "requirements": ("cover", "scope", "flow", "rules", "matrix", "exceptions", "ucd", "acceptance", "decision"),
    "solution": ("cover", "architecture", "tradeoff", "budget", "contract", "uml", "sequence", "compare", "exceptions", "decision"),
    "progress": ("cover", "metrics", "milestones", "evidence", "retro", "risks", "rollout", "decision"),
    "sharing": ("cover", "flow", "compare", "uml", "sequence", "trace", "layers", "tradeoff", "evidence"),
    "all": PAGES,
}
TITLES = {
    "walkthrough": "晶圆批次放行演示",
    "requirements": "晶圆批次放行需求评审",
    "solution": "晶圆批次放行方案",
    "progress": "晶圆批次放行进展",
    "sharing": "晶圆批次放行技术分享",
    "all": "晶圆批次放行全景",
}
SUBTITLES = {
    "walkthrough": "从配方比对到异常锁定与复核放行",
    "requirements": "刻蚀站的放行边界与异常恢复验收条件",
    "solution": "MES 原键重试，EAP 持久化去重",
    "progress": "首线试点成效与扩线前的待验证项",
    "sharing": "用回执和日志验证重试不会重复放行",
    "all": "从放行规则、幂等设计到首线试点",
}


def _select(scene, pages):
    if pages is None:
        return SCENES[scene]
    if isinstance(pages, str):
        return [item.strip() for item in pages.split(",")]
    return pages


def _image(value):
    from PIL import Image
    from .cli import _local_argument

    raw = str(value).replace("\\", "/")
    path = Path(value)
    if (raw.startswith("//") or ":" in raw[len(path.drive):] or "://" in raw
            or path.is_reserved() or path.suffix.lower() not in {".png", ".jpg", ".jpeg"}):
        raise ValueError("仅支持本地 PNG/JPEG 图片")
    path = _local_argument(path)
    if os.name == "nt":
        from ctypes import windll
        if windll.kernel32.GetDriveTypeW(path.anchor) == 4:
            raise ValueError("禁止使用网络驱动器图片")
    if not path.is_file() or path.stat().st_size > 50 * 1024 * 1024:
        raise ValueError(f"图片不存在或超过 50 MiB：{path}")
    data = path.read_bytes()
    try:
        with Image.open(BytesIO(data), formats=("PNG", "JPEG")) as image:
            if image.width * image.height > 40_000_000 or getattr(image, "is_animated", False):
                raise ValueError("仅接受不超过 4000 万像素的静态图片")
            fmt = image.format.lower()
            image.verify()
        with Image.open(BytesIO(data), formats=("PNG", "JPEG")) as image:
            image.load()
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValueError(f"无效的 PNG/JPEG 图片：{path.name}") from exc
    return fmt, data


def _images(selected, ucd, uml):
    images = {}
    for key, value in (("ucd", ucd), ("uml", uml)):
        if key in selected or "compare" in selected:
            images[key] = _image(ASSETS / f"{key}.png" if value is None else value)
        elif value is not None:
            raise ValueError(f"--{key} 需要选择 {key} 或 compare 版式")
    return images


def document(scene, theme, title=None, pages=None, *, ucd=None, uml=None) -> str:
    """Build a standalone HTML preview without writing to disk."""
    selected = _select(scene, pages)
    sources = {key: f"data:image/{fmt};base64,{b64encode(data).decode('ascii')}"
               for key, (fmt, data) in _images(selected, ucd, uml).items()}
    return _document(scene, theme, title, selected, sources)


def _document(scene, theme, title, selected, sources):
    for name in selected:
        if name not in PAGES:
            raise ValueError(f"无效版式：{name!r}，请用 fab --list 查看可选版式")
    if len(set(selected)) != len(selected):
        raise ValueError("--pages 中的版式不能重复")

    heading = escape((title or "").strip() or TITLES[scene])
    css = (ASSETS / "style.css").read_text(encoding="utf-8-sig")
    pages = (ASSETS / "pages.html").read_text(encoding="utf-8-sig")
    parts = re.split(r"^<!-- page: (\w+) -->\n", pages, flags=re.MULTILINE)
    if tuple(parts[1::2]) != PAGES:
        raise ValueError("pages.html 中的版式名称或顺序与 PAGES 不一致")
    fragments = dict(zip(PAGES, parts[2::2]))
    sections = []
    for index, name in enumerate(selected, 1):
        fragment = fragments[name]
        sections.append(Template(fragment).substitute(
            page=f"{index:02d} / {len(selected):02d}",
            title=heading,
            subtitle=escape(SUBTITLES[scene]),
            label=escape("虚构案例 · 演示数据"),
            **sources,
        ))
    body = "\n".join(sections)
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{heading} · 演示数据</title>
<style>
{css}
</style>
</head>
<body class="{escape(theme)}">
{body}
</body>
</html>
"""


def render(scene, theme, output, title=None, pages=None, *, ucd=None, uml=None):
    selected = _select(scene, pages)
    images = _images(selected, ucd, uml)
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists() or output.is_symlink():
        raise ValueError(f"拒绝覆盖已有文件：{output}")
    # Only safe generated names enter the HTML, regardless of the user's filenames.
    folder = Path(mkdtemp(prefix="fab-", dir=output.parent)) if images else None
    sources = {}
    created = []
    try:
        for key, (fmt, data) in images.items():
            path = folder / f"{key}.{fmt}"
            with path.open("xb") as stream:
                created.append(path)
                stream.write(data)
            sources[key] = f"{folder.name}/{path.name}"
        html = _document(scene, theme, title, selected, sources)
        with output.open("x", encoding="utf-8") as stream:
            created.append(output)
            stream.write(html)
    except Exception:
        for path in created:
            path.unlink(missing_ok=True)
        if folder:
            folder.rmdir()
        raise
    return {"output": str(output), "scene": scene, "theme": theme,
            "pages": selected, "pageCount": len(selected), "images": sources}
