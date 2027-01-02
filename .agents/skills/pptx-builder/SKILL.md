---
name: pptx-builder
description: 离线制作、检查和修改 PowerPoint 演示文稿。适用于高信息密度技术汇报、需求串讲、方案评审、进度汇报和技术分享。可用静态 HTML 自由排版，导出原生可编辑 PPTX。
---

# 制作高信息密度技术汇报

## 先看示例大图画廊

打开[本地画廊](assets/demo/library-demo.html)，也可直接查看 [26 页总览](examples/fab-overview.png) 或[可编辑样稿](examples/fab-overview.pptx)。在“版式”按场景或“图文”筛选，搜索标题或 ID，切换主题，点击放大，左右键翻页。“组件”把示例嵌入白底幻灯片，放大后虚线框标出目标，复制 JSON 只取该组件。“整页示例”展示组合用法。晶圆批次放行是虚构案例，不必照搬术语或页序。

维护时保持技能目录少于 100 个文件。修改模板或示例后，用 `python SKILL_DIR/scripts/ppt_tool.py demo --library studio --out 新目录` 重建单文件画廊。

1. **先定问题，再写短结论。** 每页回答一个具体问题，标题用一句话写出对象、条件和结果。例如把“重试机制分析”改为“回执丢失后，重试未触发第二次放行”。区分实测结果、推断和建议。
2. **让证据可核对。** 讲机制时标出系统边界、触发条件和状态变化，用同一请求标识串起时序、日志和回执；讲性能时并列基线与结果，注明负载、时间窗、样本量、单位和来源；讲验收时对照输入、预期、实测与未覆盖分支。只选支持本页结论的材料。
3. **按信息关系换版式。** 流程看先后，矩阵比差异，曲线看趋势。相邻页从现象推进到原因、验证或决策，不机械重复三栏卡片，也不在页尾复述标题。删掉没有新增证据的页。
4. **逐项替换示例。** 从封面副题、案例标签、页眉到图例、坐标、日志标识、规则、指标和结论，均按用户资料重写，图形长度与数字同步调整。缺失信息标明待确认，不沿用示例数值。内网资料只在本地处理，不上传。

## 离线环境

使用 Python 3.10+，`SKILL_DIR` 换成本文件所在目录。检查或编辑已有 PPTX 仅需 `scripts/requirements.txt`。HTML 导出需 `scripts/requirements-html.txt`（含基础依赖和 Python Playwright）及本机 Edge、Chrome 或已离线部署的 Playwright Chromium。

内网离线安装示例（在虚拟环境中）：`python -m pip install --no-index --find-links=./wheels -r SKILL_DIR/scripts/requirements-html.txt`。缺依赖时说明缺项，不擅自联网或退回模板。

## 新建：默认先用 fab 生成 deck.html

```text
python SKILL_DIR/scripts/ppt_tool.py fab --list
python SKILL_DIR/scripts/ppt_tool.py fab solution --theme consulting --out deck.html --title "批次放行方案" --pages cover,architecture,compare,contract,decision --ucd ui.png --uml sequence.jpg
```

`--list` 查看页序和主题。`all` 生成全部 26 页；“图文”仅是画廊筛选项。五个场景各有一页可按需单独选用：

| 场景 | 版式 | 用法 |
| --- | --- | --- |
| 需求串讲 `walkthrough` | `briefing` | 围绕锁批原因，按 5W1H 讲清触发点、职责和恢复路径 |
| 需求评审 `requirements` | `rules` | 每列一条判定路径，标出首个失败项、跳过项和最终状态 |
| 方案评审 `solution`（默认） | `budget` | 以基线、增量和余量拆分时延上限，区分性能目标与超时阈值 |
| 进度汇报 `progress` | `retro` | 用 KPT 对照保留做法、遗留风险、下轮验证和责任组 |
| 技术分享 `sharing` | `layers` | 按 DIKW 从日志事件逐层推导重试决策和适用边界 |

`assets/fab/` 的 4 个 HTML 主题：`fab` 晶圆（默认）、`swiss` 瑞士、`blueprint` 蓝图、`consulting` 咨询。`--out` 指定新 HTML，不覆盖。`--title` 可选，建议 12 字以内。`--pages` 按逗号分隔的 ID 顺序替代场景页序，不可重复。

### 按问题选图文组合

- **用户在哪看、怎么操作？** `ucd` 左放界面截图或原型，右侧按编号解释字段、动作和反馈。
- **谁调用谁，失败后怎么办？** `uml` 左放 UML 时序图，右侧按消息编号解释契约、重试和适用条件。只需简述交互可用 `sequence`。
- **界面现象与后台行为是否一致？** `compare` 并排放界面图与时序图，图下用同一请求号或回执号串起证据，页脚写核验方法。缩小后看不清就拆成两页。
- 无需截图时，`flow` 讲业务步骤，`architecture` 划系统边界，`matrix` 对照角色权限，`contract` 定义接口，`rollout` 说明灰度放量与回退条件。

`--ucd` 替换 `ucd` 和 `compare` 的界面图，`--uml` 替换 `uml` 和 `compare` 的时序图。仅在选中对应页时传参；未传的图仍用示例。使用本地静态 PNG/JPEG（每张 ≤50 MiB、≤4000 万像素）。**替图不改文字**：按新图重写标题、编号标注、旁注、图注、`alt` 和页脚，核对图内标识与正文。

## 排版与严格导出

每页突出一个结论，按流程、对比或因果关系组织内容，对齐标题和正文边界，留足页边距与段间距，避免重复堆卡片。可改写生成稿；版式不合适或用户要求自由创作时，也可直接手写静态 HTML，语法参考 `examples/minimal.html`。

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
按目录离线交付 `deck.html`、同级 `fab-*/` 图片目录（含图时见命令输出 `images`）、`out/presentation.pptx` 和 `out/report.json`。保留所有图片相对路径，离线重开 HTML 验图，告知实际路径。直接编辑则交付 `new.pptx` 路径。

## 旧 JSON 与母版（按需）

要直接生成三页刻蚀站评审稿，运行 `python SKILL_DIR/scripts/ppt_tool.py quick --template fab-review --out 新目录 --strict-layout`。[模板](examples/fab-review.json)依次组合 `studio/fab-rate` 比例公式、`studio/fab-kpt` 复盘和 `studio/fab-stairs` 三级放行条件。比例、批次数和文字需同步替换，组件不自动计算。

查 `python SKILL_DIR/scripts/ppt_tool.py --help`。`quick` 需 `pages` 或 `--template`，默认不自动缩字；旧 JSON 的 `box` 仍可能按比例缩放。JSON 色板独立，默认 `fab`，沿用旧配色指定 `crimson`，不套用其他 HTML 主题。

画廊“组件”按 ID 搜索，输入示例见 [studio/samples.json](assets/libraries/studio/samples.json)：`studio/fab-evidence` 证据、`studio/fab-access` 权限、`studio/fab-retry` 重试、`studio/fab-rollout` 放量；批次状态、配方比对、放行门槛仍用 `studio/batch-status`、`studio/formula-compare`、`studio/review-gate`。
