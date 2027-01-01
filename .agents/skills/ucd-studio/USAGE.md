# UCD Studio 离线技能包

本目录是完整可搬运技能，无需联网安装依赖。把整个 `ucd-studio` 目录复制到目标工具的技能目录（如 `.agents/skills/ucd-studio`），不要只复制 `SKILL.md`。

## 先打开工作区

双击工作区 HTML 即可离线编辑，纯演示版不含编辑器，均无需启动服务。要体验「查看详情 → 返回」，把 [SKILL.md](SKILL.md) 中的机台工作区 JSON 保存为 `design.json`，在 `ucd-studio` 的上级目录运行 `python ucd-studio/scripts/ucd.py canvas --from-spec design.json --out design.html`，再打开 `design.html`。用户配置和输出均放在技能目录外，不覆盖内置示例；技能目录总文件数不超过 100。

半导体内网后台和商用工具按 2K 屏紧凑排版。`style` 优先级为显式画板 > 工作区 > 模板默认值。

- 管理、配置、门户、审批默认 `ocean`：主色 `#2761F5`，主按钮底色 `#285FF3`，链接 `#2355D6`，页面背景 `#F7F8FA`，侧栏 `#F9F9FB`，卡片为白色。选中导航项用实色蓝底、白色图标和文字；同组指标放在一条白色汇总带中。
- 监控与 `dashboard` 默认 `plum`（亮紫 `#7950ED`）。自由画布监控在画板上写 `"style":"plum"`。

| 场景 | 工作区 | 精简配置 |
|---|---|---|
| 晶圆厂申请审批 | [打开工作区](demo/index.html) | [审批工作区配置](examples/workspace.json) |
| 厂务监控与机台服务门户 | [查看机台 → 机台配置 → 下发配置](demo/engineering.html) | [门户配置](examples/engineering.json) |
| 晶圆厂设备树 | [搜索、按列筛选、翻页](demo/factory-tree.html) | [设备树配置](examples/factory-tree.json) |
| 晶圆厂当班监控 | [可编辑工作区](demo/operations.html) · [纯演示](demo/operations-demo.html) | [监控配置](examples/operations.json) |
| 申请列表 | [可编辑工作区](demo/admin-list.html) · [纯演示](demo/admin-list-demo.html) | [admin-list](examples/admin-list.json) |
| 晶圆测试良率 | [打开仪表盘](demo/dashboard.html) | [dashboard](examples/dashboard-template.json) |
| 涂胶配方配置 | [打开表单](demo/form.html) | [form](examples/form-template.json) |
| 工艺变更详情 | [打开详情页](demo/detail.html) | [detail](examples/detail-template.json) |

模板可选填导航字符串，例如 `"breadcrumb":"设备管理 / 机台列表"`、`"navGroup":"生产管理"`、`"navUser":"E1024"`、`"navSite":"一厂"`。

表单模板的 `formColumns` 默认是 4 列。监控指标卡的 `stat.sparkline` 接受数字数组（如 `[82,87,85,91]`），`delta` 是变化量字符串（如 `"+6%"`），`accent` 是六位十六进制色值（如 `"#7950ED"`）。

## 设计、预览与交付

1. **设计**：通过画板标签切页。在本地组件库搜「按钮」，点击新增或拖到指定位置；先选容器再点组件可加入子层。选中图层后，在属性面板修改文字、尺寸、样式并查看交互配置。重叠时从图层列表选取。
2. **预览**：打开审批工作区，切到预览，点首行「查看申请」→「审批记录」→「审批」→ 首行「审批」→「通过审批」返回列表。Tab 自带点击切换，不改设计初值。表格 `part` 从表头起逐行编号，行列从 0 起，首条「查看申请」是 `1 × 6 + 5 = 11`。
3. **检查数据交互**：在设备树中搜索、筛选后翻页，结果以实际数据为准。在[表单示例配置](SKILL.md#列表联动与表单校验)中试填空值、超出范围的值和有效值，点击保存检查校验。预览不会实际提交。
4. **保存与交付**：刷新前在浏览器保存可编辑 HTML，保留当前工作区内的画板和交互。另导出纯演示 HTML 供评审。**去掉编辑器不会移除数据，外发前先脱敏。** JSON 保留模板和局部覆盖；SVG/PNG 只得到当前画板的静态图片。

### 编辑快捷操作

- 双击标题、按钮、表格单元格或字段值原位编辑，Enter 或点击别处提交，Esc 取消。步骤序号、坐标刻度等计算文字不能直接修改。
- 按 Shift 多选，拖动时吸附对齐；Ctrl/Cmd+D 复制选区，Delete 删除，Ctrl/Cmd+C 和 Ctrl/Cmd+V 可在工作区内跨板粘贴。各画板独立撤销和重做。
- 导出 PNG 始终下载整板；复制 PNG 有选区时只复制所选图层（保留相对位置），无选区时复制整板。按 Esc 或点击空白处取消选择。浏览器阻止写入剪贴板时可手动复制图片。

## 命令行生成与修改

以下命令在 `ucd-studio` 的上级目录运行，需要 Python 3.10+。`--review` 只需 Python；`--deliver`、`--check` 和命令行 SVG 另需 Node.js 18+，浏览器导出不需要。`--from-spec` 接受文件、内联 JSON 或 `-`（标准输入）；`--html` 读取可编辑 HTML，不读纯演示版。

### 审查交互

只想找问题时不必生成文件。先按[交互设计与审查](DESIGN.md#交互设计与审查)明确岗位和目标，再对照静态结果。需求文字、截图或其他来源的界面只做材料允许的评审，不直接传给命令。

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/workspace.json --review
python ucd-studio/scripts/ucd.py canvas --html design.html --review
python ucd-studio/scripts/ucd.py canvas --from-spec design.json --check --out design.html
```

- `--review` 在展开模板、片段和应用修改后检查交互。`--check`、`--deliver` 自动包含这项审查，不必重复指定。交付首页展开「交互审查」，点画板名进入对应演示。
- 检查按钮、表格链接和操作列的事件覆盖，典型控件的 `part` 越界、表格控件缺少联动、本板必填项缺少校验入口、取消按钮上不会执行的动作。对「提交」「批准」「确认」等主操作只关闭浮层的情况提示复核反馈。已有跨板导航时，按 `--board` 或默认入口检查 `navigate` 可达性，不把演示工具栏当业务入口。
- `issues` 中 `code` 以 `ux-` 开头的是交互提示，含 `board`、`node`、`message`、`severity`（优先级）、`principle`（设计原则）、`suggestion`（改进建议）。`node` 为 `null` 表示整板。`ok:true` 表示命令完成，不表示任务通过。
- 例：采购示例的「待我审批」有 12 个审批入口，但只有首行绑定弹窗。若只演示首行，请明确范围并去掉其他行的链接暗示；若都应可操作，逐行匹配对应单据，不能把所有行都指向 PO-128。复核时搜索 PO-127，打开审批并核对单号、金额，取消后检查筛选状态。
- 静态提示不是浏览器操作记录。整层绑定不意味着每行打开了正确的对象；独立展示板也可能有意不接业务导航。只在本地演示中核实，不把未测项或示意状态说成实测结果。

### 整套交付与单板导出

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/workspace.json --board list --deliver package
python ucd-studio/scripts/ucd.py canvas --html package/workspace.html --board approve --out approve.html
python ucd-studio/scripts/ucd.py canvas --html package/workspace.html --board approve --set number=A1 --single --demo --out one.html
python ucd-studio/scripts/ucd.py canvas --html package/workspace.html --board approve --workspace --demo --out flow.html
```

`--deliver` 只写新目录或空目录，不能与 `--out` 同用。打开 `package/index.html` 浏览缩略图，进入 `workspace.html` 编辑或 `demo.html` 演示。另含 `source.json`、`manifest.json`（画板信息、链接和检查提示）、`svg/01.svg` 等按顺序编号的静态图。移动时保留目录结构。

- `--board`（兼容 `--borad`）按 ID 选板，默认 `activeArtboard` 或首板。多板转 HTML 时，指定板且没有修改默认只出该板；否则默认全板。`--batch` 也算修改。`--single` 强制单板，`--workspace` 强制全板；二者互斥，仅用于 `--out 文件.html`，均可加 `--demo` 导出纯演示。
- 单板保留主题、编号、板内交互及合并的 `meta`（画板同名键优先），移除 `navigate/back`。全板输出以所选板起始。JSON 和交付包始终包含全板，SVG 仅当前板。
- 工作区与演示均可用 `#board=approve` 直达画板，未知 ID 回退到初始板。纯演示用 `demo.html#board=approve&clean=1` 隐藏工具栏、按宽度显示；这不是单板导出。

### 检查、比较和覆盖

```text
python ucd-studio/scripts/ucd.py canvas --html package/workspace.html --check --diff ucd-studio/examples/workspace.json
python ucd-studio/scripts/ucd.py canvas --html approve.html --set title=待办 --out approve.html --overwrite
```

- `--check` 默认检查全部画板的交互与布局。布局提示按 `board/node/code/message` 报告空板、越界、重叠、潜在截断。单板 HTML 导出时，`--check` 和 `--review` 只检查移除跨板事件后的导出板。提示不阻止交付，配置错误会中止。
- `--diff 旧JSON或可编辑HTML` 比较展开片段后的配置，单板 HTML 导出时以裁剪后的配置为新版。按键和数组下标返回 `added/removed/changed`（JSON Pointer 路径），不是截图对比。
- `--out` 默认拒绝覆盖。获准后加 `--overwrite`，先在同目录备份已有文件，再替换，返回 `backup` 路径。不能用它覆盖交付目录。

### 批量编辑

把以下数组存为 UTF-8 的 `edits.json`，配合[审批工作区](examples/workspace.json)运行。先改两板，再复制临时提示，把副本移入列表容器后删除原件。

```json
[
  {"board":"approve","set":{"number":"A2","meta":{"owner":"E1024"}}},
  {"op":"update","board":"list","node":"action","set":{"text":"创建申请"}},
  {"op":"insert","board":"list","value":{"id":"draft","type":"text","text":"金额含税"}},
  {"op":"copy","board":"list","node":"draft","newId":"notice"},
  {"op":"move","board":"list","node":"notice","parent":"list","index":0},
  {"op":"delete","board":"list","node":"draft"}
]
```

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/workspace.json --batch edits.json --out revised-workspace.html
python ucd-studio/scripts/ucd.py canvas --html revised-workspace.html --board list --node notice
```

- 逐项顺序执行，`board` 省略时用当前板，不继承命令行 `--board`。单次操作不跨板。先执行批次，再应用命令行修改；需 `--out` 或 `--deliver`。操作报错看从 0 起的 `operations[i]`；最终引用须有效，校验失败不写结果。
- 默认 `op` 为 `update`，省略 `node` 修改该板而非工作区根。按 `set`、`append`、`remove` 顺序处理，至少一项。前两者是点路径到 JSON 值的映射，后者是路径数组，如 `{"append":{"meta.tags":"复核"},"remove":["meta.owner"]}`（删除项须存在）。数组下标从 0 起，追加一次加一个元素。
- `insert.value` 用完整节点；`copy.newId` 指定副本根 ID，后代加前缀并重写内部引用。`insert/copy/move` 的 `parent` 只接受同板容器 ID，省略或 `null` 表示顶层。`index` 为目标可编辑数组中的位置（0 到数组长度，默认末尾），模板容器只计 `insertions`。
- 不得重复 ID、移入自身或后代、移动模板生成层。模板生成层可 `delete`，不能通过单层更新改 `id/type/children`。删除后同步修复外部引用。

### 主题、树表与片段复用

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/tree-table.json --out ledger.html
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/reuse.json --out regions.html
```

- 工作区和画板可附 `meta` 对象；画板 `number` 为非空字符串或整数，默认 `01`、`02`，不代替 `id`。工作区或独立单页根可写 `"customStyles":{"fab":{"base":"ocean","primary":"#006699","radius":"6px"}},"style":"fab"`。只能继承内置主题，默认 `ocean`；颜色用 `#rrggbb`，圆角用一至两位数字加 `px`，`scheme` 为 `light/dark`，`summaryBand` 为布尔值。
- [设备台账](examples/tree-table.json)：`tree-table` 需要与 `rows` 等长的 `levels`，从 0 开始，每次最多加深一级。它与 `admin-list`、自由 `table` 均支持逐列 `columnWidths`（与列数等长，每列 1–16384 整数像素）、`actionColumn`（从 0 起，居中、搜索跳过，另配点击事件）、`readonly:true`（禁用表格文字原位编辑，不锁定配置）。
- [区域采购](examples/reuse.json)：`fragments` 将名称映射到单根节点树，画板同名定义优先于工作区。`nodes`、`children` 或 `insertions` 中的实例只写 `{"use":"region","id":"east","overrides":{"name":{"text":"一厂"}}}`。按片段内 ID 覆盖属性，不改 `id/type/children/use`。根变为 `east`，子层如 `east-name`；内部 `tableId`、`visibleWhen.target`、`open/close/setTab` 目标随之更新。禁止循环，片段嵌套最多 32 层、展开最多 10000 层节点，容器深度仍限 12。片段先于编辑展开，导出不会保留定义，另存原稿。

### 组件与普通修改

本地组件库有 58 个组件。可用「膜厚」跨组检索，按「树表」分组筛选，或用 `--key spc-monitor` 精确查找「SPC 膜厚监控」：

```text
python ucd-studio/scripts/ucd.py components 膜厚
python ucd-studio/scripts/ucd.py components --group 树表
python ucd-studio/scripts/ucd.py components --key spc-monitor
```

取 `--key` 返回的 `items[0].node`，为它和 `children` 中的所有后代递归补齐本画板唯一的 `id`，再加入配置。生成和修改工作区示例：

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/admin-list.json --out list.html
python ucd-studio/scripts/ucd.py canvas --html list.html --node table --set rows.0.2=E1032 --out revised-list.html
python ucd-studio/scripts/ucd.py canvas --html revised-list.html --demo --out review.html
python ucd-studio/scripts/ucd.py canvas --html ucd-studio/demo/index.html --board approve --out approve.svg
```

要演示万级设备树，先生成数据再生成工作区：

```text
python ucd-studio/scripts/factory_tree.py --out tree.json
python ucd-studio/scripts/ucd.py canvas --from-spec tree.json --out tree.html
```

独立单页的审批工作台可[直接看矢量图](demo/purchase.svg)。[示例配置](examples/purchase.json) 无需手写坐标。试着点选折线数据点修改数值，或者改变画布宽度观察筛选栏换行：

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/purchase.json --set width=960 --out narrow.html
```

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/canvas.json --out approval.html
python ucd-studio/scripts/ucd.py canvas --html approval.html --node new --set text=创建申请 --out revised.html
python ucd-studio/scripts/ucd.py canvas --html revised.html --out revised.svg
```

## 重建示例

`python ucd-studio/scripts/make_demo.py --out output/demo` 从示例 JSON 生成离线 HTML。`index.html` 是申请审批多画板工作区。静态图片可在工作区导出，不是 HTML 的运行依赖。
