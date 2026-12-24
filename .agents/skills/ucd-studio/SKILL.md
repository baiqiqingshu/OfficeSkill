---
name: ucd-studio
description: 快速设计和修改离线 UCD 原型。用 admin-list 等整页模板、嵌套容器和业务组件生成可编辑的单 HTML 多画板工作区，支持组件库拖放、多选复制、对齐吸附及 SVG/PNG 导出。
---

# UCD Studio

## 默认：SVG 设计稿

用户要原型、效果图、界面设计时用 `canvas`。只编写紧凑 JSON，**不要读取或改写大段 HTML、SVG、渲染库源码**。每屏一个画板；相关页面放进同一份 `artboards` 工作区。按钮、输入框、表格均为图形，不生成业务交互。

```text
python <skill>/scripts/ucd.py canvas --from-spec design.json --out design.html
python <skill>/scripts/ucd.py canvas --html design.html --out design.svg
```

只要图片时直接 `--from-spec design.json --out design.svg`。生成 HTML、查询与修改只需 Python 3.10+；命令行出 SVG 另需 Node.js 18+，不需 npm 安装。无 Node 时打开 HTML 导出 SVG/PNG。

### 首选页面模板，先写业务数据

```json
{"template":"admin-list","title":"客户管理","action":"新增客户",
 "columns":["客户","负责人"],"rows":[["远山科技","李欣"]]}
```

不必写 `nodes`、坐标、组件 ID 或重复样式。模板默认宽 1200，`title` 为页标题，`action` 为按钮（`false` 隐藏），可选 `nav` 导航文字数组、`product`、`active`、`stats` 指标名到值的映射。

| template | 业务字段 | 源配置 |
|---|---|---|
| `admin-list` | `columns`、`rows`，可选 `search`（文字或 false）、`filters` 字符串数组、`total`、`badges`、`linkColumn` | [列表](examples/admin-list.json) |
| `dashboard` | `stats` 或 `charts:[{"title":"趋势","type":"line","data":{"周一":8,"周二":12}}]`；`bar` 横向柱图 | [仪表盘](examples/dashboard-template.json) |
| `form` | `fields:{"申请人":"李欣"}` 或 `sections:{"基本信息":{"申请人":"李欣"}}`；`formColumns` 默认 2 | [表单](examples/form-template.json) |
| `detail` | 同表单，生成只读字段，可追加 `nodes` | [详情与嵌套容器](examples/detail-template.json) |

模板与原生图层共用 `canvas` 命令。修改业务字段直接用根级 `--set rows.0.1=陈晓`；修改单层先查摘要，再用 `--node table --set size=15`。导出 JSON 保留模板，样式与非直连字段的修改保存在 `overrides`，优先于模板默认值。按序生成的 `stat-1`、`field-1-1`、`chart-1` 等 ID 在重排业务字段后要核对覆盖项。若只需改现有页面，到此即可，不要重写为组件树。

### 多画板：同一份 HTML 交付一组页面

单页 JSON 不用改。列表、详情、新增、弹窗、抽屉一起交付时用 [采购工作区配置](examples/workspace.json) 和 [可编辑示例](demo/index.html)。`artboards` 的每项是带唯一 `id` 的单页配置，可以混用模板和自由画布；不同画板可以复用图层 ID。页面主题优先于工作区的 `style`。`activeArtboard` 默认第一张。

```json
{"title":"客户工作区","activeArtboard":"list","artboards":[
  {"id":"list","template":"admin-list","title":"客户列表","columns":["客户","负责人"],"rows":[["远山科技","李欣"]]},
  {"id":"detail","template":"detail","title":"客户详情","fields":{"客户":"远山科技","负责人":"李欣"}}
]}
```

```text
python <skill>/scripts/ucd.py canvas --from-spec <skill>/examples/workspace.json --out workspace.html
python <skill>/scripts/ucd.py canvas --html workspace.html
python <skill>/scripts/ucd.py canvas --html workspace.html --board list --node table --set rows.0.2=林青 --out revised.html
python <skill>/scripts/ucd.py canvas --html revised.html --board approve --out approve.svg
```

`--board` 选画板，`--node` 选其中的图层。未选画板时，查层、改层和导出 SVG 默认使用当前画板；不带 `--node` 的修改作用于 `--board` 指定的页面，未指定则修改整个输入对象。HTML/JSON 总是保留所有页面。

### 定制页面或追加区域

- `--from-spec` 支持 JSON 文件、内联对象或 `-` 标准输入。需要自由组合时参考 [零坐标工作台](examples/purchase.json)（独立单页）和 [可编辑多画板 Demo](demo/index.html)，自由定位见 [基础画板](examples/canvas.json)。
- `nodes` 可单独成页，或追加在模板下方。容器用 `children` 递归嵌套，指定 `height` 时允许为空，ID 每板唯一。`form-group` 是默认两列的表单分组。`panel` 是带可选 `text` 标题的面板，默认纵排，设 `columns` 切到网格；`grid` 默认为两列；`split` 按子项 `width/minWidth/grow` 分栏并换行。`padding/gap` 控制内外间距，`minCell` 控制网格最小列宽（默认 160），子项坐标相对于父容器。`field` 用 `text/value/readonly`。
- 画布 `width` 默认 960、`height` 默认自适应，`style` 默认 ocean（沿用 10 套主题）；`fill` 可设背景色。
- `nodes` 从底到顶，每个节点要唯一 `id`。`text/button/input` 用 `text`，`stat` 用 `text` 和 `value`，`table` 用 `columns` 和等列数 `rows`，`rect` 画底板。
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
- `table` 可配 `badges: {"已通过":"success","待审批":"warning","已驳回":"danger"}` 和 `linkColumn`（从 0 开始）。以上均为静态 SVG，不产生真实操作。
- `tree`、`steps`、`timeline`、`person-picker` 分别表示树、步骤条、时间线和人员选择器，用 `text`、非空 `items` 和从 0 起的 `active`。树可用 `levels:[0,1,2,1]` 表示缩进，与标签等长、从 0 开始，每次最多加深一级。
- `upload` 用 `text` 和 `value` 表示上传提示与格式说明。`modal` 和 `drawer` 用 `text/value/action/cancel` 表示标题、说明和操作文字，可嵌套 `children`。顶层弹窗默认居中、抽屉靠右，`mask:false` 关闭背景遮罩。
- `floating:true` 使指定位置的图层不占自动排版位置。图层坐标相对父级。复制、插入和删除后以最新 HTML 为准；模板原生层被删除时记录在 `removed`，往模板容器加入的子层记录在 `insertions`，新增顶层保存在 `nodes`。

### 接手用户保存的 HTML

先查摘要，仅在需要时取单层，直接改到新文件。**以用户最新保存的 HTML 为准**，不要用旧 JSON 覆盖手工调整。以下以 `admin-list` 采购示例为例。

```text
python <skill>/scripts/ucd.py canvas --html design.html
python <skill>/scripts/ucd.py canvas --html design.html --node action
python <skill>/scripts/ucd.py canvas --html design.html --node action --set text=创建申请 --set width=128 --out v2.html
python <skill>/scripts/ucd.py canvas --html v2.html --node table --set rows.0.2=陈晓 --out v3.html
python <skill>/scripts/ucd.py canvas --html v3.html --out v3.json
```

摘要每次 30 层，单表每次 10 行，`--offset` 从 0 起。可重复 `--set`、`--append`、`--remove`，未指定 `--node` 则修改根对象（如 `--set style=jade`）。输出用新文件名。需要图片时从修改后的 HTML 导出。

点击组件库条目新增，选中容器后点击可加入子层，也可拖到画布指定位置。

双击画板上的标题、按钮文字、表格单元格、字段值或其他绑定文字，可在原位修改。按 Enter 或点击别处提交，按 Esc 取消。也可继续在属性栏编辑这些文字。步骤序号、坐标刻度等自动计算的文字不能直接修改。

导出 PNG 始终下载整板；复制 PNG 在没有选区时复制当前画板，选中时只复制所选图层（多选保留相对位置）。按 Esc 或点击画板空白处取消选择。若浏览器阻止写入剪贴板，可在预览中手动复制图片。

重叠元素可从图层下拉框选中。按住 Shift 点选多层，可成组移动、对齐、复制或删除；拖动时用吸附辅助线定位。Ctrl/Cmd+D 复制选区，Delete 删除。Ctrl/Cmd+C 和 Ctrl/Cmd+V 可在同一工作区跨画板粘贴。各画板独立撤销和重做。保存 HTML 会下载可继续编辑的全部画板，刷新前需保存；SVG/PNG 只导出当前画板，不含编辑器。
