"""Build the offline layout, example deck and component gallery."""
from __future__ import annotations

import json
from html import escape
from pathlib import Path

from . import components, fab, themes
from .cli import _directory_transaction

SKILL_ROOT = Path(__file__).resolve().parents[2]
BUILTIN_LIBRARY = SKILL_ROOT / "assets/libraries/builtin/library.json"
EXAMPLES_DIR = SKILL_ROOT / "examples"
DEMO_FILENAME = "library-demo.html"
SAMPLE_IMAGE = "images/placeholder.png"
DEFAULT_PAGE_SIZE = {"width": 1280, "height": 720}
CARD_FALLBACK_WIDTH = 272  # 无 JS 时的组件画布宽度（卡片最小宽度减去内边距）
SLIDE_FALLBACK_WIDTH = 520  # 无 JS 时的整页画布宽度

_TABLE_SAMPLE = {"rows": [["项目", "指标", "状态"], ["接口联调", "86%", "正常"], ["数据迁移", "42%", "关注"]]}
_TEXT_HINTS = {
    "value": "92.6%", "num": "03", "number": "03", "no": "03", "index": "03", "step": "03",
    "date": "2026-01", "period": "第一阶段", "percent": "86%", "version": "v2.1",
    "label": "示例标签", "tag": "标签", "status": "进行中", "badge": "NEW",
    "title": "示例标题", "heading": "示例标题", "name": "示例名称", "caption": "示例图注",
}


def _read_samples(component):
    """Return curated inputs from the library's samples.json, or {} if absent.

    Accepts keys ``库ID/组件ID``（推荐）或裸 ``组件ID``；value 可以是 inputs
    对象本身，也可以是 {"inputs": {...}} 包装。
    """
    path = Path(component["_root"]) / "samples.json"
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(data, dict):
        return {}
    declared = set(component.get("inputs", {}))
    sample = data.get(f'{component["libraryId"]}/{component["id"]}')
    if sample is None:
        sample = data.get(component["id"])
    if not isinstance(sample, dict):
        return {}
    if "inputs" in sample and isinstance(sample["inputs"], dict) and "inputs" not in declared:
        sample = sample["inputs"]
    return {slot: value for slot, value in sample.items() if slot in declared}


def _auto_inputs(component, index):
    """Generate reasonable demo inputs for every declared slot of a component."""
    inputs = {}
    name = str(component.get("name", component["id"]))
    suffix = f" {index + 1}" if index else ""
    for slot, spec in component.get("inputs", {}).items():
        kind = spec.get("type")
        if kind in {"text", "richtext"}:
            inputs[slot] = _TEXT_HINTS.get(slot, f"{name}示例文本{suffix}".rstrip())
        elif kind == "list":
            inputs[slot] = [f"示例要点{index * 3 + i + 1}" for i in range(3)]
        elif kind == "table":
            inputs[slot] = dict(_TABLE_SAMPLE)
        elif kind == "image":
            inputs[slot] = None
    return inputs


def _prepare_element(element, libraries, base):
    """Keep image paths relative to their source. _preview_node_html embeds the PNGs."""
    component = libraries[element["component"]]
    inputs = element.get("inputs", {})
    slots = [slot for slot, spec in component.get("inputs", {}).items()
             if spec.get("type") == "image" and slot in inputs]
    try:
        for slot in slots:
            value = inputs[slot]
            src = value.get("src") if isinstance(value, dict) else value
            components._resource(src, base, image=True)
    except (OSError, ValueError, RuntimeError, SyntaxError):
        # An element has one base_dir. Never resolve supplied paths against the fallback root.
        inputs = dict(inputs)
        for slot in slots:
            value = inputs[slot]
            inputs[slot] = {**value, "src": SAMPLE_IMAGE} if isinstance(value, dict) else SAMPLE_IMAGE
        return {**element, "inputs": inputs}, BUILTIN_LIBRARY.parent
    return element, base


def _canvas(nodes, width, height, fallback_width, *, component_page=False, focus=None):
    """Scaled scene: a clipped canvas whose .surface is transformed to fit.

    Inline sizes are a no-JS fallback; the page script recomputes them from the
    real card width on load and on every resize.
    """
    scale = min(1.0, fallback_width / width)
    body = "".join(components._preview_node_html(node) for node in nodes)
    if focus:
        body += (f'<div class="component-focus" aria-hidden="true" style="left:{focus["x"]:g}px;'
                 f'top:{focus["y"]:g}px;width:{focus["w"]:g}px;height:{focus["h"]:g}px"></div>')
    css_class = "canvas comp-page" if component_page else "canvas"
    return (f'<div class="{css_class}" data-w="{width:g}" data-h="{height:g}" data-max="1" '
            f'style="width:{width * scale:.1f}px;height:{height * scale:.1f}px">'
            f'<div class="surface" style="width:{width:g}px;height:{height:g}px;'
            f'transform:scale({scale:.5f});transform-origin:top left">{body}</div></div>')


def _signature(component):
    parts = []
    for slot, spec in component.get("inputs", {}).items():
        required = '<span class="req">*</span>' if spec.get("required") else ""
        parts.append(f'{escape(str(slot))}: {escape(str(spec.get("type")))}' + required)
    return " · ".join(parts) if parts else "无输入"


def _element_snippet(component, key, inputs):
    size = component["size"]
    return {"id": str(component["id"]), "component": key,
            "box": {"x": 0, "y": 0, "w": size["width"], "h": size["height"]},
            "inputs": inputs}


def _component_page(key, element, base, libraries, samples):
    """Compose a review slide using native instances. Keep the copied element unplaced."""
    component = libraries[key]
    builtin = component["libraryId"] == "builtin"
    kind = component["id"] if builtin else key
    nodes = []
    focus = None

    def place(component_id, x, y, scale=1, **overrides):
        nonlocal focus
        if component_id == kind and not overrides:
            item, root = element, base
        else:
            ref = component_id if "/" in component_id else "builtin/" + component_id
            definition = libraries[ref]
            item = _element_snippet(definition, ref, {**samples[ref], **overrides})
            item, root = _prepare_element(item, libraries, definition["_root"])
        box = item["box"]
        placed = {**item, "box": dict(x=x, y=y, w=box["w"] * scale, h=box["h"] * scale)}
        if component_id == kind and not overrides:
            focus = placed["box"]
        nodes.extend(components.compile_element(placed, libraries, root, DEFAULT_PAGE_SIZE))

    def heading(text):
        place("title", 64, 42, text=text)

    def row(y, *names):
        widths = [libraries["builtin/" + name]["size"]["width"] for name in names]
        gap = (1152 - sum(widths)) / max(1, len(names) - 1)
        x = 64
        for name, width in zip(names, widths):
            place(name, x, y)
            x += width + gap

    if Path(component["_root"]).resolve() == (BUILTIN_LIBRARY.parent.parent / "studio").resolve():
        _studio_page(component["id"], place)
    elif not builtin:
        heading(component.get("name") or key)
        w, h = element["box"]["w"], element["box"]["h"]
        scale = min(1152 / w, 514 / h, 2)
        place(kind, (1280 - w * scale) / 2, 394 - h * scale / 2, scale)
    elif kind in {"cover", "cover-dark", "thanks", "section-break"}:
        if kind == "cover-dark":
            heading("年度方案评审 · 统一身份平台")
            place(kind, 160, 142, .75)
        elif kind == "cover":
            place(kind, 64, 48)
            place("process-4step", 64, 488)
        else:
            heading("统一认证平台 · 方案评审")
            place(kind, 64, 164)
            place("highlight-quote" if kind == "thanks" else "milestone-strip", 64, 510)
    elif kind in {"title", "eyebrow", "section-title", "ar-header", "header-bar", "divider", "caption", "footnote"}:
        if kind not in {"ar-header", "header-bar", "title"}:
            place("eyebrow", 64, 26)
        top = kind if kind in {"section-title", "ar-header", "header-bar"} else "title"
        place(top, 64, 60)
        place("lead", 64, 178)
        if kind in {"section-title", "ar-header", "caption"}:
            row(294, "feature-card", "capability-tile", "value-card")
        else:
            place("pillars", 64, 272)
        if kind == "divider":
            place(kind, 64, 628)
        place("caption" if kind == "caption" else "footnote", 64, 648)
    elif kind in {"image", "image-frame", "ui-frame", "figure", "funnel"}:
        funnel = kind == "funnel"
        heading("需求从评审到投产" if funnel else "统一认证平台 · 运行视图")
        place(kind, 64, 405 - element["box"]["h"] / 2)
        if funnel:
            for i, (label, value) in enumerate([("进入方案设计", "88 项"), ("最终上线", "30 项"), ("整体投产率", "9.1%")]):
                place("metric", 820, 158 + i * 170, label=label, value=value)
        else:
            place("feature-card", 840, 154)
            place("metric", 840, 422)
            place("footnote", 64, 650)
    elif kind in {"matrix2x2", "swot"}:
        heading("统一认证平台 · " + ("战略分析" if kind == "swot" else "需求优先级"))
        place(kind, 64, 148)
    elif kind in {"agenda-item", "api-item", "status-row", "scorecard", "layer", "comparison-row"}:
        title, variants = {
            "agenda-item": ("方案评审议程", [
                dict(num="01", title="建设背景", desc="接入现状与改造目标"),
                dict(num="02", title="总体架构", desc="服务分层与部署边界"), {},
                dict(num="04", title="上线计划", desc="灰度范围与验收标准")]),
            "api-item": ("认证网关 · 核心接口", [{},
                dict(method="GET", path="/api/v1/auth/user", desc="读取当前账户与权限范围"),
                dict(method="POST", path="/api/v1/auth/refresh", desc="刷新会话并签发新令牌"),
                dict(method="POST", path="/api/v1/auth/logout", desc="注销当前账户的全部会话")]),
            "status-row": ("平台建设进度", [{},
                dict(num="02", name="账号中心改造", note="已完成字段映射"),
                dict(num="03", name="审计报表", note="进入联调阶段"),
                dict(num="04", name="容灾演练", note="回退脚本已就绪")]),
            "scorecard": ("接入能力成熟度", [{},
                dict(name="协议兼容性", rating="●●●○○", note="3/5 需扩展"),
                dict(name="故障恢复能力", rating="●●●●●", note="5/5 已验证"),
                dict(name="审计覆盖度", rating="●●●●○", note="4/5 较成熟")]),
            "layer": ("统一认证平台 · 分层架构", [{},
                dict(name="服务层", text="身份认证 / 会话管理 / 权限校验"),
                dict(name="数据层", text="账号目录 / 缓存 / 审计日志")]),
            "comparison-row": ("统一接入前后对比", [{},
                dict(label="权限审计", before="登录记录分散，需要逐个系统导出。", after="按用户统一检索登录与授权记录。"),
                dict(label="异常处理", before="逐个通知业务管理员冻结账号。", after="一次撤销全部活跃会话。")]),
        }[kind]
        heading(title)
        if kind != "comparison-row":
            place("lead", 64, 148)
        start, span = (160, 480) if kind == "comparison-row" else (260, 414)
        for i, variant in enumerate(variants):
            place(kind, 64, start + i * span / len(variants), **variant)
    elif kind in {"field", "tag", "status", "icon-badge"}:
        heading("试点验收 · 发布状态")
        row(148, "field", "status", "tag")
        row(252, "icon-badge", "quote", "arch-node")
        place("checklist", 64, 404)
        place("footnote", 64, 644)
    elif kind in {"flow-step", "flow-arrow"}:
        heading("灰度发布 · 流量切换")
        place("lead", 64, 142)
        place("flow-step", 64, 266)
        place("flow-arrow", 377, 266)
        place("flow-step", 508, 266, num="2", title="观察指标", desc="对比错误率与响应延迟")
        place("flow-arrow", 831, 266)
        place("flow-step", 952, 266, num="3", title="扩大范围", desc="指标达标后分批放量")
        row(506, "callout", "callout-warn")
    elif kind in {"arch-zone", "arch-node"}:
        heading("登录链路与服务边界")
        place("layer", 64, 132)
        place("arch-zone", 64, 236)
        for i, info in enumerate([{}, dict(title="账号中心", desc="核对用户身份与权限"),
                                  dict(title="令牌服务", desc="签发和刷新访问令牌"),
                                  dict(title="审计中心", desc="记录登录与异常事件")]):
            place("arch-node", 88 + 286 * i, 286, **info)
        row(438, "card", "risk-card")
    elif kind in {"feature-card", "insight-card", "value-card", "capability-tile", "metric", "stat-card", "person-card", "phase", "timeline-h-item"}:
        heading("统一接入 · 建设目标与交付")
        place("lead", 64, 146)
        if kind in {"phase", "timeline-h-item"}:
            row(254, "timeline-h-item", "phase", "flow-step", "arch-node")
        elif kind in {"metric", "stat-card", "person-card"}:
            row(266, "stat-card", "metric", "person-card")
        else:
            row(238, "insight-card" if kind == "insight-card" else "feature-card", "capability-tile", "value-card")
        place("summary-band", 64, 514)
    elif kind in {"card", "panel", "code", "bar-metric", "risk-card", "decision-card", "action-card",
                  "timeline-item", "callout", "callout-warn", "callout-danger"}:
        heading("统一认证 · 试点接入与风险控制")
        row(154, kind if kind in {"card", "panel", "code", "bar-metric", "decision-card"} else "card",
            "action-card" if kind == "action-card" else "risk-card")
        row(474, "timeline-item" if kind == "timeline-item" else "callout",
            "callout-danger" if kind == "callout-danger" else "callout-warn")
        place("footnote", 64, 646)
    else:
        titles = {"compare": "令牌管理方案对比", "pros-cons": "改造方案的收益与代价", "table": "需求排期与分工",
                  "stairs": "平台运营能力演进", "kpi-band": "平台建设年度成效", "roadmap-4col": "统一认证建设路线图",
                  "checklist": "上线验收清单", "outline": "方案评审提纲", "conclusion": "评审结论与后续安排"}
        heading(titles.get(kind, "统一认证平台 · 接入方案"))
        w, h = element["box"]["w"], element["box"]["h"]
        scale = min(1152 / w, 514 / h, 1)
        height = h * scale
        if height <= 150:
            place(kind, (1280 - w * scale) / 2, 220 - height / 2, scale)
            if kind in {"conclusion", "highlight-quote", "quote"}:
                row(362, "action-card", "decision-card")
            else:
                row(362, "feature-card", "capability-tile", "value-card")
            place("footnote", 64, 650)
        elif height <= 265:
            place("process-4step" if kind != "process-4step" else "summary-band", 64, 150)
            place(kind, (1280 - w * scale) / 2, 492 - height / 2, scale)
            place("footnote", 64, 650)
        else:
            place(kind, (1280 - w * scale) / 2, 150, scale)
            if height <= 378:
                place("conclusion", 64, 568)
    return _canvas(nodes, 1280, 720, CARD_FALLBACK_WIDTH, component_page=True, focus=focus)


def _studio_page(name, place):
    def add(part, y, x=64, **inputs):
        place("studio/" + part, x, y, **inputs)

    titles = {
        "fab-rate": "早班首检 50 批，两批因配方不符被拦截",
        "fab-kpt": "锁批后，怎样让值班员更快找到版本差异？",
        "fab-stairs": "配方纠正后，须经质量复核才能重新放行",
        "fab-rollout": "扩线分三档，每档均需逐批核对",
        "fab-access": "工艺组能纠正配方，但不能自行解除锁定",
        "fab-retry": "复核通过后，回执丢失不应导致重复放行",
        "fab-evidence": "从机台回执追溯配方错配",
        "batch-status": "刻蚀站批次状态与放行条件",
        "formula-compare": "机台实读配方与工单核准版不符",
        "review-gate": "放行评审：配方差异未复核，维持锁批",
    }
    if name in titles:
        add("num-header", 32, num="01", title=titles[name], meta="刻蚀站 · 虚构案例")
        if name == "fab-rate":
            add(name, 160)
            add("fab-evidence", 430)
            add("conclusion-band", 600, text="两批拦截均计入分母。后续复核通过，不改变首检结果。")
        elif name in {"fab-kpt", "fab-stairs"}:
            add("fab-evidence", 144)
            add(name, 302)
        elif name == "fab-rollout":
            add("statement", 152, label="扩线前提", text="先完成首线异常批次回放，再按核准机台数量分档放量。")
            add(name, 270)
            add(name, 270, 460, stage="扩线预案　/　半线", share="50%", scope="覆盖半数核准机台",
                gate="跨班次检查放行记录，确认无重复指令后再扩大范围。")
            add(name, 270, 856, stage="扩线预案　/　全线", share="100%", scope="覆盖全部核准机台",
                gate="保留人工切换入口，持续核对 MES 与机台记录。")
            add("conclusion-band", 588, text="任一档出现状态不一致，立即暂停自动放行，切回人工复核。")
        elif name in {"fab-access", "fab-retry"}:
            add("statement", 150, label="复核边界", text="工艺组负责纠正。质量组签认后，MES 重新校验，全部通过才发出指令。")
            add("fab-access", 278)
            add("fab-retry", 278, 664)
            add("conclusion-band", 582, text="分别核对异常单的授权记录与机台执行次数，确认无人越权、没有重复下发。")
        else:
            add("fab-evidence" if name == "fab-evidence" else "batch-status", 152)
            add("formula-compare", 322)
            add("review-gate", 322, 664)
        return

    add("num-header", 28)
    if name in {"risk-item", "innovation-row", "honor-item"}:
        add(name, 148)
        add("milestone-axis", 306)
    elif name in {"route-chain", "issue-fix"}:
        add("issue-fix", 144)
        add("route-chain", 406)
    elif name == "figure-points":
        add(name, 152)
    else:
        add("statement", 140)
        if name in {"versus-panel", "milestone-axis"}:
            add(name, 234)
        else:
            add("ribbon-panel", 244)
            add("big-number" if name == "big-number" else "flow-column", 244, 758)
    add("conclusion-band", 614)


def _component_card(key, component, libraries, samples):
    size = component["size"]
    width, height = size["width"], size["height"]
    inputs = samples[key]
    element, base = _prepare_element(_element_snippet(component, key, inputs), libraries, component["_root"])
    page = _component_page(key, element, base, libraries, samples)
    label = escape(str(component.get("name", component["id"])), quote=True)
    details = ""
    if component.get("inputs"):
        sample = escape(json.dumps(element["inputs"], ensure_ascii=False, indent=2))
        details = f'<details class="sample"><summary>示例输入 JSON</summary><pre>{sample}</pre></details>'
    description = str(component.get("description", ""))
    haystack = " ".join(part for part in (str(component.get("name", "")), key, description) if part).lower()
    snippet = escape(json.dumps(element, ensure_ascii=False, separators=(",", ":")), quote=True)
    return (
        f'<article class="comp-card slide-card" data-label="{label}" data-search="{escape(haystack, quote=True)}"'
        + (f' title="{escape(description, quote=True)}"' if description else "")
        + '><div class="comp-head">'
        f'<span class="comp-name">{escape(str(component.get("name", component["id"])))}</span>'
        f'<code class="comp-id">{escape(key)}</code>'
        f'<span class="comp-size">{width:g}×{height:g}</span></div>'
        f'<div class="comp-sig">{_signature(component)}</div>'
        f'<button type="button" class="slide-open" aria-label="放大查看{label}">' + page + '</button>'
        + details +
        '<div class="comp-foot"><button class="copy" type="button" data-copy="' + snippet
        + '">复制元素 JSON</button></div></article>')


def _group_libraries(libraries):
    """Show the fab examples first, preserving manifest order within each group."""
    groups, order = {}, []
    for key, component in libraries.items():
        lid = component["libraryId"]
        if lid not in groups:
            groups[lid] = []
            order.append((lid, str(component.get("libraryName", lid))))
        groups[lid].append((key, component))
    if "studio" in groups:
        order.sort(key=lambda pair: pair[0] != "studio")
        groups["studio"].sort(key=lambda pair: not pair[0].startswith("studio/fab-"))
    return [(lid, name, groups[lid]) for lid, name in order]


def _page_size(value):
    if not isinstance(value, dict):
        return dict(DEFAULT_PAGE_SIZE)
    try:
        size = {"width": float(value["width"]), "height": float(value["height"])}
    except (KeyError, TypeError, ValueError):
        return dict(DEFAULT_PAGE_SIZE)
    if size["width"] <= 0 or size["height"] <= 0:
        return dict(DEFAULT_PAGE_SIZE)
    return size


def _load_decks(libraries):
    """Compile every examples/*.json deck; skip broken pages with a reason.

    A page referencing a component that the current library set does not
    provide, or a page that fails to compile (missing image, bad box, ...), is
    dropped instead of failing the whole demo build.
    """
    decks, warnings = [], []
    for path in sorted(EXAMPLES_DIR.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8-sig"))
        except (OSError, json.JSONDecodeError) as exc:
            warnings.append(f"{path.name}：无法读取（{exc}）")
            continue
        if not isinstance(data, dict) or not isinstance(data.get("pages"), list):
            continue
        size = _page_size(data.get("pageSize"))
        pages = []
        for index, page in enumerate(data["pages"]):
            elements = page.get("elements") if isinstance(page, dict) else None
            page_id = str(page.get("id") or f"page-{index + 1}") if isinstance(page, dict) else f"page-{index + 1}"
            if not isinstance(elements, list) or not elements:
                warnings.append(f"{path.name} / {page_id}：没有元素，已跳过")
                continue
            missing = sorted({str(element.get("component")) for element in elements
                              if isinstance(element, dict) and element.get("component") not in libraries})
            if missing:
                warnings.append(f"{path.name} / {page_id}：当前库未提供组件 {'、'.join(missing)}，已跳过")
                continue
            try:
                nodes = []
                for element in elements:
                    prepared, base = _prepare_element(element, libraries, path.parent)
                    nodes.extend(components.compile_element(prepared, libraries, base, size))
            except Exception as exc:  # 单页失败不影响整页 demo
                warnings.append(f"{path.name} / {page_id}：编译失败（{exc}），已跳过")
                continue
            title_node = max((node for node in nodes if node["type"] == "text" and node["y"] < size["height"] / 2),
                             key=lambda node: node["style"].get("fontSize", 24), default={})
            heading = "".join(run["text"] for run in title_node.get("runs", [])).strip() or page_id
            pages.append({"id": page_id, "nodes": nodes, "heading": " ".join(heading.split()),
                          "illustrated": any(node["type"] == "image" for node in nodes),
                          "components": " ".join(dict.fromkeys(e["component"] for e in elements))})
        if not pages:
            warnings.append(f"{path.name}：没有可展示的页面，已跳过该示例")
            continue
        decks.append({"title": str(data.get("title") or path.stem), "file": path.name,
                      "pageSize": size, "pages": pages})
    # 图文示例优先，同类按常用汇报场景排序，不改变示例内页序。
    priority = {
        "fab-review.json": -1,
        "modern-elements.json": 0,
        "technical-proposal.json": 1,
        "solution-review.json": 2,
        "technical-report.json": 3,
        "requirements-review.json": 4,
        "scenario-walkthrough.json": 5,
        "ipd-walkthrough.json": 6,
    }
    decks.sort(key=lambda deck: (not any(p["illustrated"] for p in deck["pages"]),
                                 priority.get(deck["file"], 99), -len(deck["pages"]), deck["title"]))
    return decks, warnings


def _slide_card(deck_index, page_index, page, deck):
    title = escape(deck["title"], quote=True)
    heading = escape(page.get("heading", page["id"]))
    illustrated = ' data-illustrated' if page.get("illustrated") else ''
    return (f'<figure class="slide-card" data-label="{heading} · {title}" data-page-id="{escape(page["id"])}"'
            f' data-components="{escape(page.get("components", ""))}"{illustrated}>'
            f'<button class="slide-open" type="button" data-deck="{deck_index}" data-open="{page_index}"'
            f' aria-label="放大查看「{title}」第 {page_index + 1} 页：{heading}">'
            + _canvas(page["nodes"], deck["pageSize"]["width"], deck["pageSize"]["height"],
                      SLIDE_FALLBACK_WIDTH)
            + '</button>'
            f'<figcaption><small>第 {page_index + 1} 页</small><b>{heading}</b><code>{escape(page["id"])}</code></figcaption>'
            '</figure>')


def _decks_section(decks, warnings):
    if not decks:
        return ('<section class="section" id="decks">'
                '<div class="sec-head"><h2>整页示例</h2></div>'
                '<p class="empty">未找到可展示的整页示例（examples/*.json）。</p></section>')
    total = sum(len(deck["pages"]) for deck in decks)
    images = sum(bool(page.get("illustrated")) for deck in decks for page in deck["pages"])
    tabs, panels = [], []
    if images:
        tabs.append(f'<button class="tab" data-deck-tab="images" aria-pressed="true">图文精选<small>{images}</small></button>')
    tabs.append(f'<button class="tab" data-deck-tab="all" aria-pressed="{str(not images).lower()}">'
                f'全部<small>{total}</small></button>')
    for deck_index, deck in enumerate(decks):
        tabs.append(f'<button class="tab" type="button" aria-pressed="false"'
                    f' aria-controls="deck-panel-{deck_index}" data-deck-tab="{deck_index}">'
                    f'<span class="tab-title">{escape(deck["title"])}</span>'
                    f'<span class="n">{len(deck["pages"])} 页</span></button>')
        cards = "".join(_slide_card(deck_index, page_index, page, deck)
                        for page_index, page in enumerate(deck["pages"]))
        panels.append(f'<div class="deck-panel" id="deck-panel-{deck_index}" data-deck-panel="{deck_index}">'
                      f'<div class="deck-meta"><b>{escape(deck["title"])}</b> {escape(deck["file"])} · '
                      f'{deck["pageSize"]["width"]:g}×{deck["pageSize"]["height"]:g}</div>'
                      f'<div class="deck-pages">{cards}</div></div>')
    notice = ""
    if warnings:
        items = "".join(f"<li>{escape(item)}</li>" for item in warnings)
        notice = (f'<details class="notice"><summary>{len(warnings)} 条整页示例提示（被跳过的页面不会影响其余展示）'
                  f'</summary><ul>{items}</ul></details>')
    return ('<section class="section" id="decks" data-nav="decks">'
            '<div class="sec-head"><h2>整页示例</h2>'
            '<span id="deck-count" class="sub" role="status"></span></div>'
            + notice + '<div class="tabs filters" role="group" aria-label="示例集">' + "".join(tabs) + '</div>'
            + "".join(panels) + '</section>')


def _theme_css():
    """Example decks follow the theme canvas; component pages use white paper."""
    rules = []
    for tid, theme in themes.THEMES.items():
        canvas = str(theme.get("canvas", "#FFFFFF"))
        rules.append(f'body[data-theme="{tid}"]{{--canvas:{canvas}}}')
    return "\n".join(rules)


def _theme_buttons(default):
    buttons = []
    for tid, theme in themes.THEMES.items():
        active = tid == default
        dot = theme["colors"].get("ACCENT", "#1476B8")
        buttons.append(f'<button class="swatch{" active" if active else ""}" type="button"'
                       f' data-theme-btn="{escape(tid)}" aria-pressed="{"true" if active else "false"}"'
                       f' style="--dot:{escape(dot)}"><i></i>{escape(str(theme.get("name", tid)))}</button>')
    return "".join(buttons)


_LABELS = {
    "cover": "封面", "architecture": "系统架构", "flow": "业务流程", "console": "操作台",
    "scope": "需求范围", "acceptance": "验收标准", "exceptions": "异常处理",
    "tradeoff": "方案对比", "sequence": "交互时序", "trace": "批次追溯",
    "evidence": "验证证据", "metrics": "关键指标", "milestones": "里程碑",
    "risks": "风险清单", "decision": "决策事项",
    "ucd": "界面标注", "uml": "UML 图 + 契约解读", "compare": "双图联读",
    "matrix": "权限矩阵", "rollout": "灰度放量", "contract": "接口契约",
    "briefing": "5W1H 需求串讲", "rules": "放行规则判定", "budget": "时延预算拆解",
    "retro": "KPT 进展复盘", "layers": "DIKW 日志分层",
}


_SCENE_LABELS = {
    "all": "全部", "illustrated": "图文", "walkthrough": "需求串讲", "requirements": "需求评审",
    "solution": "方案评审", "progress": "进度汇报", "sharing": "技术分享",
}
_ILLUSTRATED = ("ucd", "uml", "compare")
_GALLERY_SCENES = {
    **fab.SCENES, "illustrated": _ILLUSTRATED,
    "all": tuple(dict.fromkeys(("briefing", "rules", "budget", "retro", "layers",
                               *_ILLUSTRATED, "matrix", "rollout", "contract", *fab.PAGES))),
}


def _layouts():
    order = _GALLERY_SCENES["all"]
    source = fab.document("all", "fab", pages=order)
    filters = []
    for key, label in _SCENE_LABELS.items():
        title = fab.TITLES.get(key, label)
        filters.append(f'<button data-scene="{escape(key)}" title="{escape(title)}" '
                       f'aria-pressed="{str(key == "all").lower()}">{escape(label)}'
                       f'<small>{len(_GALLERY_SCENES[key])}</small></button>')
    cards = []
    for index, page in enumerate(order, 1):
        label = escape(_LABELS.get(page, page))
        cards.append(f'''<figure class="slide-card fab-card" data-page-id="{escape(page)}" data-label="{label}">
          <button class="slide-open" data-open="{index - 1}" aria-label="放大查看{label}">
            <div class="canvas" data-w="1280" data-h="720"><div class="fab-sheet"></div></div>
          </button>
          <figcaption><small>FIG. {index:02}</small><b>{label}</b><code>{escape(page)}</code>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 9v5h5M9 2h5v5M2 14l5-5m2-2 5-5"/></svg>
          </figcaption></figure>''')
    return f'''<section id="layouts" data-fab-theme="fab">
      <div class="toolbar">
        <div class="filters" role="group" aria-label="场景">{"".join(filters)}</div>
        <div class="swatches" role="group" aria-label="版式主题">
          <button data-fab-theme-btn="fab" aria-pressed="true" style="--dot:#194FDC"><i></i>晶圆</button>
          <button data-fab-theme-btn="swiss" aria-pressed="false" style="--dot:#cd281b"><i></i>瑞士</button>
          <button data-fab-theme-btn="blueprint" aria-pressed="false" style="--dot:#1457ce"><i></i>蓝图</button>
          <button data-fab-theme-btn="consulting" aria-pressed="false" style="--dot:#0b1f3a"><i></i>咨询</button>
        </div>
      </div>
      <div class="find"><input id="layout-search" type="search" aria-label="搜索版式" placeholder="搜索版式 / 标题 / ID" autocomplete="off">
        <span id="layout-count" class="sub" role="status"></span></div>
      <div class="deck-pages">{"".join(cards)}</div>
      <template id="fab-source">{escape(source, quote=False)}</template>
    </section>'''


def render_gallery(libraries, decks, warnings):
    groups = []
    samples = {key: {**_auto_inputs(c, 0), **_read_samples(c)} for key, c in libraries.items()}
    for lid, name, items in _group_libraries(libraries):
        cards = "".join(_component_card(key, component, libraries, samples) for key, component in items)
        groups.append(f'<section class="lib-group" id="lib-{escape(lid)}">'
                      f'<div class="sec-head"><h2>{escape(name)}</h2>'
                      f'<code>{escape(lid)} · {len(items)}</code></div>'
                      f'<div class="comp-grid">{cards}</div></section>')
    pages = sum(len(deck["pages"]) for deck in decks)
    default = themes.DEFAULT_THEME
    config = json.dumps({"themes": themes.THEMES, "base": themes.CANONICAL, "scenes": _GALLERY_SCENES,
                         "titles": fab.TITLES, "subtitles": fab.SUBTITLES},
                        ensure_ascii=False).replace("<", "\\u003c")
    css = Path(__file__).with_name("gallery.css").read_text(encoding="utf-8")
    js = Path(__file__).with_name("gallery.js").read_text(encoding="utf-8")
    return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PPTX Builder · 版式画廊</title><style>{css}
{_theme_css()}</style></head><body data-theme="{escape(default)}">
<header class="mast"><div class="wrap">
  <h1><svg viewBox="0 0 32 32" aria-hidden="true">
    <path fill="currentColor" d="M16 1A15 15 0 0 1 31 16L20 30H11A15 15 0 0 1 16 1"/>
    <path stroke="white" stroke-width="1.3" fill="none" d="M9 3v26M16 1v29M23 2v25M2 9h28M1 16h30M2 23h24"/>
    <path fill="currentColor" d="M25 25h6v6h-6z"/></svg>PPTX Builder</h1>
  <nav aria-label="画廊">
    <button data-view="layouts" aria-pressed="true">版式<small>{len(fab.PAGES)}</small></button>
    <button data-view="examples" aria-pressed="false">整页示例<small>{pages}</small></button>
    <button data-view="library" aria-pressed="false">组件<small>{len(libraries)}</small></button>
  </nav>
  <span class="hint">悬停预览　/　点击锁定　/　← → 翻页</span>
</div></header>
<main class="wrap">
  {_layouts()}
  <div id="legacy" hidden>
    <div class="toolbar">
      <input id="search-input" type="search" autocomplete="off" aria-label="搜索组件" placeholder="搜索组件名 / ID / 描述">
      <input id="deck-search" type="search" autocomplete="off" aria-label="搜索整页示例" placeholder="搜索全部示例 / 正文 / 组件 ID" hidden>
      <div class="swatches" role="group" aria-label="主题色板">{_theme_buttons(default)}</div>
    </div>
    <div id="examples" hidden>{_decks_section(decks, warnings)}</div>
    <div id="library" hidden>
      <p id="search-empty" hidden>没有匹配的组件，换个关键词试试。</p>{"".join(groups)}
    </div>
  </div>
</main>
<dialog id="lightbox" aria-label="放大预览">
  <div id="lb-fit"></div>
  <div class="lb-bar"><button data-lb-prev aria-label="上一页">←</button>
    <span id="lb-title" aria-live="polite"></span><small id="lb-page"></small>
    <button data-lb-next aria-label="下一页">→</button>
    <button data-lb-close aria-label="关闭" autofocus>×</button></div>
</dialog>
<div id="toast" role="status"></div>
<script type="application/json" id="config">{config}</script><script>{js}</script></body></html>'''


def build(destination, library_paths, overwrite):
    """Generate DIR/library-demo.html through the output-directory transaction."""
    paths = [Path(p).resolve() for p in (library_paths or [])]
    libraries = components.load_libraries(paths)
    sources = [BUILTIN_LIBRARY, *paths, EXAMPLES_DIR]
    if any(source.is_relative_to(destination) for source in sources):
        raise ValueError("输出目录不能包含输入元素库或示例目录，请使用独立目录")

    def writer(stage):
        stage = Path(stage)
        decks, warnings = _load_decks(libraries)
        html = render_gallery(libraries, decks, warnings)
        (stage / DEMO_FILENAME).write_text(html, encoding="utf-8")
        return {"output": str(destination), "html": str(destination / DEMO_FILENAME),
                "components": len(libraries), "themes": themes.theme_ids(),
                "decks": len(decks), "pages": sum(len(deck["pages"]) for deck in decks),
                "skipped": warnings}

    return _directory_transaction(destination, overwrite, writer)
