---
name: pptx-builder
description: 离线制作、检查和修改 PowerPoint 演示文稿。用静态 HTML 自由排版，导出原生可编辑 PPTX；也可检查既有 PPTX 或替换简单文字。
---

# 制作 PowerPoint

使用 Python 3.10+，`SKILL_DIR` 换成本文件所在目录。检查或编辑已有 PPTX 仅需 `scripts/requirements.txt`。HTML 导出需 `scripts/requirements-html.txt`（含基础依赖和 Python Playwright）及本机 Edge、Chrome 或已离线部署的 Playwright Chromium。

内网离线安装示例（在虚拟环境中）：`python -m pip install --no-index --find-links=./wheels -r SKILL_DIR/scripts/requirements-html.txt`。缺依赖时说明缺项，不擅自联网或退回模板。

## 新建：写一份 deck.html

先按受众和目标梳理每页结论和表达关系（如对比、因果、流程），再按内容决定是否显式写标题，自由设计层级、布局与留白，避免机械复用相同卡片。默认不读组件目录、标题组件或模板。仅需确认语法时看 `examples/minimal.html`，不必照搬版式。

- 每页一个 `.slide`，统一 `box-sizing:border-box;width:1280px;height:720px`。CSS 写在 `<style>` 中，可用 flex、grid 或绝对定位。建议给关键元素加唯一 `id`，便于按报告定位。
- 文字放在块级叶子元素里，显式设行高。用 CSS 跨页统一同一语义角色的字体和字号，标注 `data-role="title"` 等以校验两者。文字和形状保留原生可编辑，不用整页截图。
- 用实色、四角一致的圆角和四边一致的边框。不用伪元素、渐变、变换或脚本；不联网、不引外部资源，图片仅用相对路径的本地 PNG/JPEG。不依赖完整 CSS 或原生表格转换。

```text
python SKILL_DIR/scripts/ppt_tool.py html deck.html --out out --strict-layout
```

原 `deck.html` 即预览。检查 `out/report.json` 的 `layout.issues`；有问题就精简内容、调整布局或拆页，修源重导，不单独缩字。仅对本任务自有输出目录追加 `--overwrite`。

## 修改既有 PPTX

有 HTML 源稿优先改源重导。否则先用 `audit`（打印 JSON，`--strict-layout` 可选），它只检查几何布局，不能替代 HTML 导出报告。`edit` 仅替换指定页内唯一匹配且位于同一段落的普通文字；含外链、宏或嵌入附件等的文件包会被拒绝。输出文件必须不存在。

```text
python SKILL_DIR/scripts/ppt_tool.py audit SOURCE.pptx --strict-layout
python SKILL_DIR/scripts/ppt_tool.py edit SOURCE.pptx --page 1 --old "原文" --new "新文" --out new.pptx --strict-layout
```

## 审查与交付

严格模式发现布局问题返回 `2`，保留报告或控制台诊断，不自动修复。依据原始资料核对文字、数字和单位。用 PowerPoint 逐页对照 HTML 或原稿，检查换行、遮挡、裁切、对齐及文字和形状的可编辑性；无法核验的项目明确说明。
交付 `out/presentation.pptx`、`deck.html`（含所用图片）和 `out/report.json` 的实际路径；直接编辑则交付 `new.pptx` 路径。

仅明确要求旧 JSON、母版等兼容流程时查 `python SKILL_DIR/scripts/ppt_tool.py --help`。`quick` 需 `pages` 或 `--template`，默认不自动缩字；旧 JSON 的 `box` 仍可能按比例缩放。
