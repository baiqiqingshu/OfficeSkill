"""Inspect native slides and replace one literal without rebuilding the deck."""
from __future__ import annotations

from pathlib import Path

from . import layout_checks, pptx_backend as backend


def _segments(slide):
    """Only adjacent ordinary runs can form a match; fields and breaks split it."""
    for paragraph in slide.iterfind(".//a:p", backend.NS):
        nodes = []
        for child in paragraph:
            node = child.find("a:t", backend.NS) if child.tag == f"{{{backend.A}}}r" else None
            if node is not None:
                nodes.append(node)
            elif nodes:
                yield nodes
                nodes = []
        if nodes:
            yield nodes


def _text(nodes):
    return "".join(node.text or "" for node in nodes)


def _overview(slide, page):
    text = "\n".join(filter(None, map(_text, _segments(slide))))
    sizes = slide.xpath(".//a:r/a:rPr/@sz | .//a:pPr/a:defRPr/@sz", namespaces=backend.NS)
    points = sorted({int(size) / 100 for size in sizes if size.isdigit()}, reverse=True)
    return {"pageIndex": page, "text": text[:240], "fontSizesPt": points[:8],
            "truncated": len(text) > 240 or len(points) > 8}


def _report(path, strict_layout):
    layout = layout_checks.audit_pptx(path)
    return {
        "pptx": str(path), "pageCount": layout["pageCount"], "layout": layout,
        "layoutChecked": True, "layoutStatus": layout["status"], "layoutIssueCount": layout["issueCount"],
        "strictLayoutFailed": bool(strict_layout and layout["issueCount"]),
        "capabilities": ["原生对象几何检查", "按页唯一、区分大小写的普通文本替换，保留原有 run 样式"],
        "limitations": ["只匹配幻灯片内同一段连续的 a:r，不跨换行、字段或段落；不改母版、备注和图表数据。",
                        "不自动重排，请在 PowerPoint 或 LibreOffice 复核文字换行和溢出。"],
    }


def audit(source: Path, strict_layout: bool) -> dict:
    report = _report(source, strict_layout)
    parts = backend._package(source.read_bytes())
    names = backend._slide_names(parts)
    report["pages"] = [_overview(backend._xml(parts[name]), i) for i, name in enumerate(names[:50], 1)]
    report["limitations"].append("概览仅列前 50 页，每页最多 240 字、8 种显式字号（pt），不推断继承字号。")
    return report


def _replace(slide, page, old, new):
    match = None
    for nodes in _segments(slide):
        text = _text(nodes)
        start = text.find(old)
        if start < 0:
            continue
        if match is not None or start != text.rfind(old):
            raise ValueError(f"第 {page} 页原文有多处匹配，请提供更长的唯一原文")
        match = nodes, start
    if match is None:
        raise ValueError(f"第 {page} 页未匹配到原文（仅限同段连续普通文字，不跨换行或字段）")

    # Keep run boundaries up to the old lengths; the last matched run takes any excess.
    nodes, start = match
    end = start + len(old)
    offset = 0
    for node in nodes:
        text = node.text or ""
        left, right = max(0, start - offset), min(len(text), end - offset)
        if left < right:
            count = len(new) if offset + right == end else right - left
            node.text = text[:left] + new[:count] + text[right:]
            new = new[count:]
        offset += len(text)


def edit(source: Path, output: Path, page: int, old: str, new: str, strict_layout: bool) -> dict:
    if output.suffix.lower() != ".pptx" or output.exists():
        raise ValueError("请指定不存在的 .pptx 输出文件，不能覆盖源文件或已有文件")
    if not old or any(c in old or c in new for c in "\r\n\v"):
        raise ValueError("原文不能为空，原文和替换文字均须为单行")
    parts = backend._package(source.read_bytes())
    names = backend._slide_names(parts)
    if type(page) is not int or not 1 <= page <= len(names):
        raise ValueError(f"页码从 1 开始，文件共 {len(names)} 页")
    name = names[page - 1]
    if names.count(name) != 1:
        raise ValueError("多页共用同一个幻灯片文件，无法只修改指定页")
    slide = backend._xml(parts[name])
    _replace(slide, page, old, new)
    parts[name] = backend._serialize(slide)
    data = backend._zip(parts)
    output.parent.mkdir(parents=True, exist_ok=True)
    stream = output.open("xb")
    try:
        with stream:
            stream.write(data)
        report = _report(output, strict_layout)
    except Exception:
        output.unlink(missing_ok=True)
        raise
    report.update(source=str(source), output=str(output), pageIndex=page, replacements=1)
    report["limitations"].append("跨样式替换按各 run 原匹配字数分配新文字，超出部分沿用最后一个匹配 run 的样式。")
    return report
