---
name: ucd-studio
description: 设计、修改或审查半导体晶圆厂 UCD 界面、效果图和可点击原型。适用于机台管理、设备树、采集配置、审批、生产门户、监控和仪表盘。评审需求、截图或已有原型的可用性，按岗位走查任务，识别交互断点、误操作风险与反馈缺失，给出改进方案。用本地模板和组件交付离线多画板 HTML、纯演示 HTML 或 SVG/PNG。
---

# UCD Studio

## 先审任务，再画界面

设计、修改和单独评审都先读[交互设计与审查](DESIGN.md#交互设计与审查)。不用等用户说「审查」。从现有材料提取**谁，在什么场景，对哪个对象做什么，怎样确认完成**。区分首次使用者和高频岗位，优先解决错对象、不可恢复和主路径中断，不用视觉偏好替代可用性判断。

- **新设计**：先检查需求本身。明确主任务、操作范围和成功/取消/失败后的去向，再选模板。例如「保存参数」与「下发机台」不是同一结果；若未说明是否立即生效，分开展示并说明待确认项。低风险优化直接纳入设计并解释，不能暗改权限、审批规则或生产语义。
- **修改**：以最新稿为准，先审受影响的入口、上下游及返回状态，保留无关手工调整。修改后复查同一路径，比较修复前后的证据。
- **只审查**：先给问题，不改稿。需求/截图可做专家评审，不能断言点击结果；本技能的 JSON 或可编辑 HTML 再跑静态检查。独立形成专家判断，再与程序提示去重，筛掉已声明的纯展示范围。没有可验证输入时指出缺的证据，不虚构实测。

```text
python <skill>/scripts/ucd.py canvas --from-spec design.json --review
python <skill>/scripts/ucd.py canvas --html design.html --check
```

**交付前**：生成或修改时带 `--check`，无 Node.js 用 `--review`，`--deliver` 已含两项。按十原则复核 `issues`，再用新手和熟练岗视角逐步问：想做什么、能找到吗、会选对吗、能确认结果吗？可运行时在离线预览走主路径及取消、失败恢复分支；表格至少换一行、筛选后重试，核对单号/机台号始终一致。不要在真实系统执行生产操作。

**反馈**：按影响先报最重要的问题，列出「优先级 · 画板/控件 · 步骤与证据 · 对用户的影响 · 修改建议与复核方式」。区分已优化、仍需决策和未验证；只展示必要的结论，不逐条抄检查表。`ok:true` 只表示命令执行成功，零提示不代表通过。静态审查不能证明提交成功、后台权限或真实设备状态。

## 选择交付方式

用户要原型、效果图、界面设计时用 `canvas`。只编写紧凑 JSON，**不要读取或改写大段 HTML、SVG、渲染库源码**。每屏一个画板，相关页面放进同一份 `artboards`。要演示操作就加点击事件，交付 HTML 并说明预览路径；不接后台、不真实提交数据。接手已有稿时见下方「接手用户保存的 HTML」。

以下在 `ucd-studio` 上级目录执行。Python 3.10+；`--deliver`、`--check`、命令行 SVG 另需 Node.js 18+，无需 npm。无 Node 时生成 HTML，在浏览器导出 SVG/PNG。

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/workspace.json --deliver review
python ucd-studio/scripts/ucd.py canvas --html review/workspace.html --board approve --out approve.html
python ucd-studio/scripts/ucd.py canvas --html review/workspace.html --board approve --set title=待办 --single --demo --out todo.html
python ucd-studio/scripts/ucd.py canvas --html review/workspace.html --board approve --workspace --out all.html
```

- **整套交付**：`--deliver` 指向新目录或空目录，自动检查全板。给用户 `review/index.html`，说明 `workspace.html` 可编辑、`demo.html#board=approve&clean=1` 可纯净演示；另含源 JSON、清单和逐板 SVG。复核 `issues`，外发前脱敏。
- **只要 HTML**：`--out 文件.html` 默认可编辑，加 `--demo` 去掉编辑器。多板输入指定 `--board` 且无修改时默认只出该板；未选板或带修改（含 `--batch`）默认保留全板。互斥的 `--single` / `--workspace` 强制单板 / 全板。单板移除 `navigate/back`，保留板内交互；要跨页演示用全板。
- **其他输出**：`--out 文件.svg` 只出当前板，`.json` 和 `--deliver` 保留全板。`--board` 用 ID 选板（兼容 `--borad`），全板输出时设为起始页。`--deliver` 与 `--out` 二选一。

### 晶圆厂默认设计

- 面向半导体内网后台和商用工具，采用白色轻量工作区、浅灰底和弱分隔。导航与指标配图标，保持 2K 屏紧凑排版和真实操作层次，避免海报式渐变外框。
- 以厂区、工艺区、机台、批次组织数据，示例人员优先用岗位或工号，如「设备工程师」「E1024」。
- 管理、配置、门户、审批默认 `ocean`：主色 `#2761F5`，主按钮底色 `action` 为 `#285FF3`，链接 `link` 为 `#2355D6`。页面背景用 `#F7F8FA`，侧栏用 `#F9F9FB`，卡片用白色。选中导航项用实色蓝底、白色图标和文字；同组指标放在一条白色汇总带中。
- 监控与 `dashboard` 默认 `plum`（亮紫 `#7950ED`）。自由画布做监控时在画板上显式写 `"style":"plum"`。
- `style` 优先级：**显式画板 > 工作区 > 模板默认值**。例如工作区设为 `ocean` 时，监控板即使用 `dashboard` 也要显式设为 `plum`；用 `dashboard` 做普通门户则指定 `ocean`。
- 技能目录总文件数不超过 100。命令中的 `<skill>` 是技能路径；在技能目录外的用户项目中执行，用户配置、工作区和导出文件都存放在技能目录外。

```text
python <skill>/scripts/ucd.py canvas --from-spec design.json --check --out design.html
python <skill>/scripts/ucd.py canvas --html design.html --demo --out review.html
python <skill>/scripts/ucd.py canvas --html design.html --out design.svg
```

### 首选页面模板，先写业务数据

```json
{"template":"admin-list","title":"机台管理","action":"新增机台",
 "columns":["机台编号","责任工号"],"rows":[["ETCH-01","E1024"]]}
```

不必写 `nodes`、坐标、组件 ID 或重复样式。模板默认宽 1920px，适配 2K 屏。`title` 为页标题，`action` 为按钮（`false` 隐藏），可选 `nav` 导航文字数组、`product`、`active`、`stats` 指标名到值的映射。

导航还可选填四个字符串：`breadcrumb`（面包屑）、`navGroup`（导航分组）、`navUser`（用户）、`navSite`（站点）。查看[申请列表纯演示](demo/admin-list-demo.html)。

| template | 业务字段 | 源配置 |
|---|---|---|
| `admin-list` | `columns`、`rows`，可选 `search`（文字或 false）、`filters`（字符串数组或按列配置）、`total`、`badges`、`linkColumn`、`pageSize`、`rowHeight`、`levels` | [列表](examples/admin-list.json) |
| `tree-table` | 同列表，必填 `levels`，默认行高 28、字号 13，无默认主按钮 | [设备台账](examples/tree-table.json) |
| `dashboard` | `stats` 或 `charts:[{"title":"趋势","type":"line","data":{"周一":8,"周二":12}}]`；`bar` 横向柱图 | [晶圆测试良率仪表盘](examples/dashboard-template.json) |
| `form` | `fields:{"配方编号":"PR-300-A"}` 或 `sections:{"配方信息":{"配方编号":"PR-300-A"}}`；`formColumns` 默认 4 | [涂胶配方配置](examples/form-template.json) |
| `detail` | 同表单，生成只读字段，可追加 `nodes` | [工艺变更详情](examples/detail-template.json) |

模板与原生图层共用 `canvas` 命令。修改业务字段直接用根级 `--set rows.0.1=E1032`；修改单层先查摘要，再用 `--node table --set size=15`。导出 JSON 保留模板，样式与非直连字段的修改保存在 `overrides`，优先于模板默认值。按序生成的 `stat-1`、`field-1-1`、`chart-1` 等 ID 在重排业务字段后要核对覆盖项。若只需改现有页面，到此即可，不要重写为组件树。

### 列表联动与表单校验

- `admin-list` 每页 `pageSize` 默认 20（1–200），行高 `rowHeight` 默认 32px（26–60）。`"filters":[{"text":"全部状态","column":1}]` 筛选第二列。搜索、筛选、分页只用实际 `rows`，`total` 不会补数据。树表 `levels` 与行一一对应，规则同 `tree`。见[工厂设备树](demo/factory-tree.html)和[配置](examples/factory-tree.json)。
- 自由层 `search`、`select`、`pagination` 用 `tableId` 指向本板表格；`select` 再用 `filterColumn` 指定列（从 0 起）。
- 列表模板与 `table` 均可设 `columnWidths`（逐列整数像素）、`actionColumn`（从 0 起，居中链接样式，不参与关键词搜索，点击另配事件）、`readonly:true`（禁用表格文字原位编辑）。
- `form` 的 `fields` 和 `sections` 内字段值可沿用字符串，也可用对象。`options` 为字符串数组，`inputType` 可选 `text/number/email/date`。表单 `action` 自动启用 `validate:true`；自由层 `button` 可显式开启。预览只校验，不实际提交。

```json
{"template":"form","title":"涂胶配方配置","action":"提交审批","fields":{
  "申请人":{"value":"周舟","readonly":true},
  "适用机台":{"value":"TRK-01","options":["TRK-01","TRK-11"],"required":true},
  "旋涂转速（rpm）":{"value":3200,"inputType":"number","required":true,"min":500,"max":6000}}}
```

### 多画板：同一份 HTML 交付一组页面

- [晶圆厂申请审批](demo/index.html)（[配置](examples/workspace.json)）：预览点首行「查看申请」→「审批记录」→「审批」→ 首行「审批」→「通过审批」返回列表。
- [厂务监控与机台服务门户](demo/engineering.html)（[配置](examples/engineering.json)）：从厂务监控页点「查看机台」→「机台配置」→「下发配置」。

`artboards` 的每项是带唯一 `id` 的单页配置，可以混用模板和自由画布；不同画板可以复用图层 ID。页面主题优先于工作区的 `style`。`activeArtboard` 默认第一张。

```json
{"title":"机台工作区","activeArtboard":"list","artboards":[
  {"id":"list","template":"admin-list","title":"机台列表","action":"查看详情",
   "columns":["机台编号","责任工号"],"rows":[["ETCH-01","E1024"]],
   "overrides":{"action":{"events":[{"on":"click","action":"navigate","target":"detail"}]}}},
  {"id":"detail","template":"detail","title":"机台详情","action":"返回",
   "fields":{"机台编号":"ETCH-01","责任工号":"E1024"},
   "overrides":{"action":{"events":[{"on":"click","action":"back"}]}}}
]}
```

保存为 `design.json`，用开头命令生成 HTML。切到预览，点「查看详情」再点「返回」。模板的 `action` 是按钮文案，`overrides.action` 按生成层 ID 覆盖按钮属性，事件里的 `action` 才是动作。以下命令另用审批示例：

```text
python <skill>/scripts/ucd.py canvas --from-spec <skill>/examples/workspace.json --out workspace.html
python <skill>/scripts/ucd.py canvas --html workspace.html
python <skill>/scripts/ucd.py canvas --html workspace.html --board list --node table --set rows.0.2=E1032 --out revised.html
python <skill>/scripts/ucd.py canvas --html revised.html --board approve --out approve.svg
```

`--node` 选板内图层，默认在当前板查找。命令行 `--set/--append/--remove` 不带 `--node` 时修改指定板，连 `--board` 也省略则修改输入根对象。

工作区或单页根可用 `customStyles` 派生主题，用 `style` 引用；工作区和画板可附 `meta` 对象，板上用 `number` 设置展示编号。重复区域用 `fragments` 定义节点树，通过 `use`、`id`、`overrides` 实例化，见[复用示例](examples/reuse.json)。输出已展开，保留原始片段稿。

### 按需添加点击交互

自由节点直接写 `events` 数组，模板生成层写在该板的 `overrides.<层ID>`。每项固定 `"on":"click"`：

| `action` | `target` 与参数 |
|---|---|
| `navigate` / `back` | 前者填工作区画板 ID；后者按预览历史返回，不写 `target` |
| `open` / `close` | 本板 `modal` 或 `drawer` 的 ID；被 `open` 指向的浮层在预览中默认隐藏 |
| `setTab` | 本板 `tabs` 的 ID；必填 `index`（从 0 起的有效标签序号），其他动作不写 `index` |

可选非负整数 `part` 匹配点击来源的 SVG `data-part`，省略则绑定整层。`tabs` 标签从 0 起，`sidebar` 菜单从 1 起。表格含表头按行从 0 编号：`part = 行号 × 列数 + 列号`（表头第 0 行，首列第 0 列）。申请列表首行「查看申请」为 `1 × 6 + 5 = 11`。

预览中 `tabs` 自带点击切换，`active` 定初态，内容用 `visibleWhen` 绑定。其他按钮要切到「记录」时才需配置 `{"on":"click","action":"setTab","target":"view","index":1}`。以下示例还可点「说明」打开弹窗：

```json
{"nodes":[
  {"id":"view","type":"tabs","items":["概览","记录"],"active":0},
  {"id":"summary","type":"text","text":"待审批 3 项","visibleWhen":{"target":"view","index":0}},
  {"id":"log","type":"text","text":"设备工程师提交机台复机申请","visibleWhen":{"target":"view","index":1}},
  {"id":"help","type":"button","text":"说明","events":[{"on":"click","action":"open","target":"tips"}]},
  {"id":"tips","type":"modal","text":"审批说明","value":"请核对机台编号和复机验证记录。","action":"知道了","cancel":"取消",
   "events":[{"on":"click","part":2,"action":"close","target":"tips"},
             {"on":"click","part":3,"action":"close","target":"tips"}]}
]}
```

### 先检索本地组件，再定制

```text
python <skill>/scripts/ucd.py components 膜厚
python <skill>/scripts/ucd.py components --group 树表
python <skill>/scripts/ucd.py components --key spc-monitor
```

本地组件库有 58 个组件。用「膜厚」跨组检索，或用 `--group 树表` 限定分组。也可搜批次台账、配方参数、厂务测点趋势、配方复核、良率趋势、测试分档。用 `--key spc-monitor` 精确查找「SPC 膜厚监控」，取 `items[0].node`，给原型及所有 `children` 递归补齐本板唯一 `id`，再放入 `nodes` 或容器的 `children`。

### 定制页面或追加区域

- `--from-spec` 支持 JSON 文件、内联对象或 `-` 标准输入。需要自由组合时参考 [零坐标工作台](examples/purchase.json)（独立单页）和 [可编辑多画板 Demo](demo/index.html)，自由定位见 [基础画板](examples/canvas.json)。
- `nodes` 可单独成页，或追加在模板下方。容器用 `children` 递归嵌套，指定 `height` 时允许为空，ID 每板唯一。`form-group` 是默认两列的表单分组。`panel` 是带可选 `text` 标题的面板，默认纵排，设 `columns` 切到网格；`grid` 默认为两列；`split` 按子项 `width/minWidth/grow` 分栏并换行。`padding/gap` 控制内外间距，`minCell` 控制网格最小列宽（默认 160），子项坐标相对于父容器。`field` 用 `text/value/readonly`。
- 自由画布 `width` 默认 960、`height` 默认自适应；2K 页面建议显式设 `"width":1920,"layout":{"padding":18,"gap":12}`。`fill` 可设背景色。
- `nodes` 从底到顶，每个节点要唯一 `id`。`text/button/input` 用 `text`，`stat` 用 `text` 和 `value`，`table` 用 `columns` 和等列数 `rows`，`rect` 画底板。
- [晶圆厂当班监控](demo/operations.html)（[配置](examples/operations.json) · [纯演示](demo/operations-demo.html)）：自由画板写 `"style":"plum"`。`stat.sparkline` 用数字数组绘制趋势线（如 `[82,87,85,91]`），`delta` 用字符串显示变化量（如 `"+6%"`），`accent` 用六位十六进制色值（如 `"#7254B8"`）。
- 省略 `x/y` 时默认左边距 32、自动纵排，间距 16。可指定 `x/y/width/height/size/radius`（整数像素）、`color/fill`（`#rrggbb`）。

### 自动布局与组件速查

优先不写坐标。根级 `layout: {"padding":28,"gap":16}` 设置边距和间距。连续节点用相同 `row` 字符串即可同行、垂直居中，空间不足自动换行。固定 `width` 优先；其余留出 `minWidth`（默认 120）后按 `grow`（默认 1）瓜分余宽。显式 `x/y` 覆盖自动位置，可能重叠。画布 `width` 控制重排，窗口缩放只改变查看比例。

```json
{"nodes":[
  {"id":"q","type":"search","row":"filters","text":"搜索申请人"},
  {"id":"state","type":"select","row":"filters","width":160,"text":"全部状态"},
  {"id":"submit","type":"button","row":"filters","width":96,"text":"查询"}
]}
```

- `sidebar` 自动预留左栏并撑满画布，仅一个，`text` 为产品名；`tabs`、`sidebar`、`pagination` 用 `items` 和从 0 开始的 `active`，分页 `text` 为总数说明。
- `search/select/date/badge` 用 `text`；`switch` 另设 `checked` 布尔值；`progress` 另设 `value` 数值 0–100。
- `line-chart/bar-chart` 用 `text` 标题、`items` 标签和等长非负数数组 `values`，折线至少两点。选中图表标签可改数值。
- `table` 可配 `badges: {"已通过":"success","待审批":"warning","已驳回":"danger"}` 和 `linkColumn`（从 0 开始）。链接样式不等于跳转，需另配 `events`。
- `tree`、`steps`、`timeline`、`person-picker` 分别表示树、步骤条、时间线和人员选择器，用 `text`、非空 `items` 和从 0 起的 `active`。树可用 `levels:[0,1,2,1]` 表示缩进，与标签等长、从 0 开始，每次最多加深一级。
- `upload` 用 `text` 和 `value` 表示上传提示与格式说明。`modal` 和 `drawer` 用 `text/value/action/cancel` 表示标题、说明和操作文字，可嵌套 `children`。顶层弹窗默认居中、抽屉靠右，`mask:false` 关闭背景遮罩。
- `floating:true` 使指定位置的图层不占自动排版位置。图层坐标相对父级。复制、插入和删除后以最新 HTML 为准；模板原生层被删除时记录在 `removed`，往模板容器加入的子层记录在 `insertions`，新增顶层保存在 `nodes`。

### 接手用户保存的 HTML

先查摘要，仅在需要时取单层，直接改到新文件。**以用户最新保存的 HTML 为准**，不要用旧 JSON 覆盖手工调整。以下 `design.html` 来自 [admin-list](examples/admin-list.json)。

```text
python <skill>/scripts/ucd.py canvas --html design.html
python <skill>/scripts/ucd.py canvas --html design.html --node action
python <skill>/scripts/ucd.py canvas --html design.html --node action --set text=创建申请 --set width=128 --out v2.html
python <skill>/scripts/ucd.py canvas --html v2.html --node table --set rows.0.2=E1032 --out v3.html
python <skill>/scripts/ucd.py canvas --html v3.html --out v3.json
python <skill>/scripts/ucd.py canvas --html v3.html --diff design.html --check
```

摘要每次 30 层，单表每次 10 行，`--offset` 从 0 起。可重复 `--set`、`--append`、`--remove`，未指定 `--node` 则修改根对象（如 `--set style=jade`）。输出用新文件名。需要图片时从修改后的 HTML 导出。

多处改动用 `--batch edits.json --out v4.html`（[五种操作与限制](USAGE.md#批量编辑)）。`--diff 旧文件` 比较源结构，`--check` 检查全部画板。仅获准覆盖时加 `--overwrite`，记录返回的 `backup` 路径。交付前走一遍关键路径；预览状态不写回设计。**纯演示仍含数据，外发前先脱敏。** 详见[设计规范](DESIGN.md)。
