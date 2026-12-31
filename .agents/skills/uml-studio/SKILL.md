---
name: uml-studio
description: 用结构化 JSON 绘制 UML 各类图、系统架构、4+1 视图、鱼骨图与项目里程碑图，输出可编辑 HTML 及 SVG/PNG/JPEG/WebP 图片。支持亿图图示 EDDX、draw.io 和 Mermaid 导入、连线端点拖动吸附、多主题与多色渐变（默认云龙）；可先提供 ASCII 文字草稿。
license: MIT
metadata:
  version: "2.6.0"
---

# UML Studio

模型负责语义与结构，组件负责布局、图元、样式及导出。默认由组件自动布局；用户要求手动调整时，可在 `layout.adjustments` 中配置偏移、固定坐标及连线途经点。不要生成 SVG 路径或 draw.io XML。

## 选择图类型

| 用户内容 | `type` | 数据字段 | 示例 |
|---|---|---|---|
| 活动、流程、跨角色流程 | `activity` / `flowchart` / `swimlane` | `nodes`, `edges`，泳道另用 `lanes` | `examples/templates.json` |
| 参与者之间的消息 | `sequence` | `participants`, `messages`, 可选 `fragments` | `examples/templates.json` |
| 角色、业务能力、系统边界 | `usecase` | `nodes`, `edges`, `groups` | `examples/templates.json` |
| 类、状态、组件、包 | `class` / `state` / `component` / `package` | `nodes`, `edges`, 可选 `groups` | `examples/templates.json` |
| 系统架构、功能模块、部署 | `architecture` / `module` / `deployment` | `nodes`, `edges`, 可选嵌套 `groups` | `examples/templates.json` |
| 4+1：逻辑、开发、进程、物理、场景 | `logical` / `development` / `process` / `physical` / `scenario` | `nodes`, `edges`, 可选 `groups` | `examples/scenarios.json` 同名类型 |
| 原因分析、鱼骨图 | `fishbone` | `fishbone.effect`, `fishbone.categories` | `examples/templates.json` |
| 项目交付节点、责任人、优先级、计划与实际日期、关键时间点 | `milestone` | `milestone.items`，可选 `milestone.asOfDate`、`milestone.keyDates` | `--example milestone` |

4+1 是架构视角，不是五种新的 UML 记法。选择视角后，以有明确语义的类、组件、包、部署节点或业务场景表达；不要把同一张架构图改标题充当五个视图。

## 极速生成与工作流（一步出图，无需先读完整 Schema）

先判断交付阶段：用户说“先给草稿”“先看文字流程”“先不生成文件”等时，进入下方的**纯文本草稿模式**，本轮不执行 HTML / 图片生成。用户直接要求成品时，直接用 `--json`（或 `-` stdin）一步出图，**不必先读 `schemas/*.schema.json` 或写临时中间文件**：

```bash
# 1. 一步生成可编辑 HTML + 图片（--json 自动容错补全 version/id，可用节点 label 直接连线）
node scripts/diagram.mjs --json '{"type":"flowchart","title":"需求评审","nodes":[{"id":"a","label":"评审需求","kind":"action"},{"id":"b","label":"通过？","kind":"decision"},{"id":"c","label":"进入迭代","kind":"end"}],"edges":[{"from":"a","to":"b"},{"from":"b","to":"c","label":"是"},{"from":"b","to":"a","label":"修改"}]}' --out output.html --image output.png

# 2. 对已有 HTML 或 JSON 直接增量修改并重导出（支持 --set 与 --patch）
node scripts/diagram.mjs output.html --set theme=industrial --set title="更新标题" --out output.html --image output.png

# 3. 速查 19 类图 / 21 套主题（含黑白 mono、7 套多色与云龙 yunlong，默认云龙）/ 5 类最小结构
node scripts/diagram.mjs --presets
node scripts/diagram.mjs --example sequence
node scripts/diagram.mjs --example milestone

# 4. 已有 Mermaid 直接迁移：.mmd / .mermaid / .md（可含多个 mermaid 代码块）或 --mermaid 源码
node scripts/diagram.mjs local.mmd --out output.html --image output.png
node scripts/diagram.mjs --mermaid 'sequenceDiagram\n A->>B: hi' --save-json out.json --validate
```

### 亿图图示与 draw.io 迁移

用户提供已有图示时，优先用内置 CLI 离线解析，不要把二进制文件当文本读取，也不要先截图再重画。以下命令在技能目录运行：

```bash
node scripts/diagram.mjs input.eddx --save-json edraw.json --out edraw.html
node scripts/diagram.mjs input.drawio --save-json drawio.json --out drawio.html
```

也接受 draw.io 导出的 `.xml`。每页映射为本库可编辑的 `flowchart`，并非原软件样式或 UML 语义的无损还原。若无法布线，CLI 会逐步释放该页的途经点、位置尺寸及其余布局约束，直到可以渲染。核对各页文字、连线方向及转换警告。用输出的 JSON 继续修改，或在生成的 HTML 中编辑，不要覆盖原文件。

### Mermaid 迁移

支持 `flowchart/graph`、`sequenceDiagram`、`stateDiagram(-v2)`、`classDiagram`，其余 Mermaid 图头会明确报“暂不支持”。未识别的单条语句只给警告，不中断导入。用户已有 Mermaid 时优先直接转换，不要手工重写 JSON。

- 流程图：全部常见节点形状（`[]` `()` `([])` `[[]]` `[()]` `(())` `{}` `{{}}` `[/ /]` `[\ \]` `[/ \]` `>]` 及 `@{shape:…}`）、链接（`-->` `---` `-.->` `==>` `--o` `--x` `<-->` `~~~`、`-- 文字 -->`、`-->|文字|`、`A & B --> C`、链式）、`subgraph`（嵌套分组）、`classDef/class/style/:::`、`TB/TD/BT/LR/RL`。
- 时序图：`participant/actor/boundary/control/entity/database/collections/queue`、`as` 别名、`box`、`create/destroy`、全部箭头（含 `-x` `-)` `<<->>`）、`+/-` 与 `activate/deactivate`、`Note left of/right of/over`、`loop/alt/else/opt/par/and/critical/option/break/rect`、`autonumber`、`title`。
- 状态图：`[*]`、`state "x" as a`、`a : 描述`、复合状态（转为分组，内部 `[*]` 作为入口/出口）、`<<choice/fork/join>>`、`note`、`direction`。类图：类成员、泛型、注解、全部关系与基数、`namespace`、`note for`。
- 网页：“导入”可选 `.mmd/.md`（追加为新图）；侧栏“粘贴 Mermaid 新增”；JSON 源码框直接粘贴 Mermaid 后“应用”会自动转换。示例见 `examples/mermaid/samples.md`。

五类数据家族最小结构（其余常用命令如 `--diagram 2`、`--all --out-dir`、`--format svg|png|jpeg|webp`、`--scale 2`、`--theme ocean` 均支持）：
1. **节点连线图**（`activity|flowchart|usecase|class|state|component|package|architecture|module|deployment|logical|development|process|physical|scenario`）：`{"type":"flowchart","title":"标题","nodes":[{"id":"a","label":"步骤","kind":"action"}],"edges":[{"from":"a","to":"b","label":"条件"}],"groups":[{"id":"g1","label":"分组"}]}`
2. **泳道图**（`swimlane`）：在节点连线图基础上加 `"lanes":[{"id":"l1","label":"角色"}]`，节点加 `"lane":"l1"`。
3. **时序图**（`sequence`）：`{"type":"sequence","title":"标题","participants":[{"id":"u","label":"用户","kind":"actor"},{"id":"s","label":"服务"}],"messages":[{"from":"u","to":"s","label":"请求","kind":"sync"}],"fragments":[{"kind":"alt","label":"条件","from":0,"to":1,"elseAt":1,"elseLabel":"否则"}]}`
4. **鱼骨图**（`fishbone`）：`{"type":"fishbone","title":"标题","fishbone":{"effect":"问题","categories":[{"label":"分类","causes":[{"label":"原因","children":[{"label":"子因"}]}]}]}}`
5. **项目里程碑图**（`milestone`）：`{"type":"milestone","title":"发布里程碑","milestone":{"keyDates":[{"date":"2026-06-01","label":"PI01"}],"items":[{"id":"m1","label":"灰度上线","plannedDate":"2026-06-18"}]}}`

多图文档使用 `{"version":1,"title":"文档名","diagrams":[...]}`；同类图可重复，每张独立保存主题与布局。仅当需要冷门进阶字段（如 `layout.adjustments`、`style` 细项）时，再按需查阅 `schemas/diagram.schema.json` 或 `examples/`。

以下命令在本 SKILL 目录执行；从其它目录调用时，使用脚本和数据文件的实际路径。输出路径相对当前工作目录。

```bash
node scripts/diagram.mjs input.json --validate
node scripts/diagram.mjs input.json --out output.html --image output.png --scale 2
node scripts/diagram.mjs saved.html --diagram 2 --image selected.png
node scripts/diagram.mjs saved.html --all --out-dir images --format webp --scale 1
```

默认云龙（`yunlong`）主题、均衡布局、隐藏图内标题；只有用户要求标题时才设置 `layout.showTitle:true`。检查命令退出码和生成回执。SVG、PNG、JPEG、WebP 均可在 Node 中直接导出，无需浏览器。多图必须用 `--diagram` 选择从 1 开始的序号或图形 id，或用 `--all --out-dir` 批量输出。

### 纯文本草稿模式

- 直接在回复的 `text` 代码块中手工绘制多行 ASCII / Unicode Art，用 `┌─┐│└─┘`、`→↓`、`◇` 等字符组成框、连线和分支。也可全用 ASCII。不能以 Mermaid、JSON、HTML、图片或仅有步骤列表代替文字图；此阶段不生成 HTML / 图片文件。
- 保留用户要求的节点、先后、分支条件、回路和职责/区域；框内文字短而明确，分支在线旁标注。尽量用窄图，按中文显示宽度对齐；回路过长时用一致的 `[A]` 跳转标记并写明目标。不同图型使用相应文字结构（如时序列、泳道列），不强行改成线性流程。文字连线交叉也须避免歧义：优先绕开，或用跳转标记；仅在实际连通时使用 `●`。
- 草稿结尾简短说明可以直接修改文字图并回传。用户继续改草稿时返回更新后的完整文字图；用户要求定稿、HTML 或图片时，以最新草稿及补充要求提取结构化 JSON，再走成品流程。文字位置只用于阅读，不转成渲染坐标。业务关系仍有歧义时，只澄清会改变图意的信息。

示例（含条件和回路，`[A]` 表示返回评审）：

```text
        ┌──────────┐
        │ 提交需求 │
        └────┬─────┘
             ↓
    [A] ┌──────────┐
        │ 评审需求 │
        └────┬─────┘
             ↓
       ◇ 评审通过？◇
        │         │
       是        否
        ↓         ↓
 ┌──────────┐ ┌──────────┐
 │ 进入迭代 │ │ 修改需求 │
 └──────────┘ └────┬─────┘
                  └──→ [A]
```

## 安装与构建

已附带运行资源、构建产物与 Schema。全新环境先安装本地 npm 依赖；原生位图编码库由 npm 安装，不需要 Chromium。仅浏览已生成的 HTML 不需要 Node。

```bash
npm install
# 修改组件源码后才需要重新构建
npm run build
# 开发 31 图场景册，覆盖全部 19 类与复杂布局对照
npm run dev
# 导出逐图 SVG / PNG、检查报告和视觉拼图至工作区 temp/
npm run demo:verify
```

安装、构建、开发命令也可在 OfficeSkill 根目录执行；Demo 维护命令在本 SKILL 目录执行。`npm run diagram -- ...` 是根目录 CLI 入口。

修改组件源码时，下拉框一律用 `src/VSelect.vue`（用法与原生 `<select>` 相同：`v-model`/`v-model.number` 或 `:value`+`@change`，插槽写 `<option>`/`<optgroup>`），不得新写裸 `<select>`——`appearance:none` 只能美化关闭态，打开的原生选项列表不受 CSS 控制。模式与细节见 DESIGN.md。

完整构建将公开类型声明归并为 `dist/core.d.ts`、`dist/index.d.ts`、`dist/native.d.ts`，三个包入口及 API 保持不变。逐文件声明中间产物与 Vite 缓存在仓库 `temp/uml-studio-types/`、`temp/uml-studio-vite/`；独立安装时使用系统临时目录，不写回技能目录。组件样式保留在 Vue 文件的全局 style 中。构建将 LICENSE 中的 Fishbone Studio MIT 附录与依赖许可一起写入 THIRD_PARTY_NOTICES.txt、运行时和离线 HTML，维护时须保留。

复杂输入参考 `examples/scenarios.json`（按 `type` / `id` 检索 21 个场景），入门集合保留在 `examples/templates.json` 与 `examples/documents/quickstart.json`。场景索引、布局对照与验证方法见 [references/demo-coverage.md](references/demo-coverage.md)。修改场景源文件后运行 `npm run demo:refresh` 或完整构建来更新设计册。

## JSON 规则

- 主结构见 schema。除通用元数据外，节点、时序、鱼骨和里程碑数据不可混用；未知字段会报错，不静默丢弃。
- 默认云龙 `theme:"yunlong"`（样式见下条）；主题列表前五位为 `yunlong,mono,industrial,business,slate`。`mono`（黑白）复刻 diagram-design 默认样式：纯白底、白色扁平图元、墨色 `#2d3142` 描边与文字、灰蓝 `#4f5d75` 连线、1.2px 细线与 6px 圆角、灰阶配色无任何渐变，适合打印与文档插图；`modern`（现代多彩）保留纯白底、浅色卡片与彩色描边。还支持 `ocean,white,paper,forest,blueprint,midnight,lavender,rose,amber,slate,mint,industrial`，以及多色主题 `vivid`（缤纷彩色，实色）、`pastel`（马卡龙，浅色）、`business`（商务多彩，浅色）、`steel`（工业渐变）、`aurora`（极光渐变）、`neon`（暗夜霓虹，深色底）。`white` 为“纯白”预设，图表背景和节点表面均为 `#ffffff`，使用深色文字与蓝色线条，适合文档插图。`industrial` 为“工业汇报”预设，参考华为云 UML 示例采用白底、浅杏色图元（`#fff4e8`）、灰色关系线与边框、深灰正文、2px 小圆角和 1.3px 线宽；通过纯色参数表达，适合工业技术汇报和方案评审。示例见 `examples/templates.json` 中的 `industrial-equipment-model`，网页“调整样式”中可直接选择，也可为任意图指定 `theme:"industrial"` 或 CLI `--theme industrial`。`style` 覆盖主题，节点可覆盖各自样式；网页切换主题会清除全局自定义覆盖，CLI `--theme` 与 `--set theme=` 同样清除该图 `style` 覆盖（避免残留其它主题的渐变或多色设置）。
- `yunlong`（云龙）参照华为云 CodeArts Modeling UML 样式：白底，图元采用水平渐变、灰色边框和浅灰投影；包有独立页签，系统/子系统使用浅绿容器，用例系统边界保持空心，泳道使用浅杏色表头。判断为绿色菱形，开始为深灰实心圆，结束为灰环加青绿色圆点；流程用开放箭头，依赖用细虚线，构造型写作 `<<X>>`。可用 `style.grid:true` 显式开启出图网格；节点 `style.surface` 或多色模式可覆盖自动配色。
- 云龙顺序图：普通参与者使用约 141×57 的直角灰边框，浅蓝到近白的横向渐变，名称留出顶部内边距；角色和构造型保留专属图标，数据库名称避开圆柱顶缘。生命线为灰色短虚线，激活块为浅蓝底深色边；同步消息用深色实心箭头，返回用虚线，创建消息指向较低的目标头框，销毁以 `X` 终止生命线。参与者列按相邻头框和消息所需空间分别排布，长标题、消息及条件可换行。组合片段保留浅橙页签、细边框和分支分隔线。可用 `--example yunlong|yunlong-sequence|yunlong-component` 查看云龙示例。
- 云龙复刻范围不包含华为的 Send/Receive 五边形、Port、Lollipop 接口、Gate 和时间图等图元。
- 网页“主题”页的“应用至所有图”按钮把当前图的主题统一应用到文档内全部图（与单图切换一致，会清除各图 `style` 自定义覆盖）；CLI 对应 `--theme <name>`。
- 多色渲染：`style.palette`（颜色数组）、`style.paletteMode: mono|tint|solid|gradient`、`style.paletteBy: auto|group|kind|node`。`auto` 有分组/泳道时按区域着色，否则逐元素轮换；起止、分叉、汇合保持主色；分组/泳道/时序 box 按区域浅染；时序参与者、鱼骨分类同样轮换。任意单色主题可通过“调整样式 → 多色模式”叠加默认调色板。渐变使用 SVG 线性渐变，原生导出一致。
- 默认云龙字号 14、字重 400；其它主题通常字号 16、字重 500（节点标题约 700），仍可用 `style.fontSize/fontWeight` 调整。
- 色值支持十六进制 `#RGB` / `#RRGGBB` 和 `transparent`。网页支持粘贴色值、系统拾色器与精选色板。PNG / WebP / SVG 可保留透明；JPEG 无透明通道，铺白底。字体使用本机字体；Node 导出可重复传入 `--font-file path.ttf`，不下载远程字体。
- `direction: "TB" | "LR"` 控制图布局；用例图默认 `LR`，其它节点图默认 `TB`。开始 / 结束节点使用独立的顶部 / 底部留白带；单开始、单结束的符号中心固定同轴，不通过横移结束节点挤占其它节点。显式 `LR` 时对应左 / 右及同一水平轴。起止带位于区域容器外，节点的 `group/lane` 数据仍保留。普通节点关系按正交折线路由，用例图关系按 UML 常见的直线路由，交叉处再按 `layout.edgeCrossing` 绘制。时序顺序由 `messages` 顺序决定，鱼骨分类按数组顺序排列。
- `layout.edgeCrossing: "bridge" | "plain"` 控制当前节点图的连线交叉表示。默认 `bridge` 在穿越处画拱桥形跳线（小半圆弧），表示不相连；`plain` 保留直接交叉，正交线形成无圆点的十字，也表示不相连，不改变用例图斜线方向。共用端点、共线重合不添加跳线；密集交叉合并相邻拱桥，端点或折角附近空间不足、两侧均被节点/文字阻挡时保留原线。设置不改变拓扑，时序图生命线和鱼骨分支不使用此选项。网页“连线”表单和“布局与尺寸”均可设置，保存 HTML / JSON 与图片导出保留该选择。真实连通必须显式建节点并让连线引用它；不可将几何交叉自动解释为连接，或给所有交叉加实心圆点。
- 节点 `kind` 另有 Mermaid 兼容形状 `terminal`（胶囊）、`subroutine`、`io`（平行四边形）、`hexagon`、`circle`、`trapezoid`；连线 `arrow` / `startArrow: none|arrow|open|triangle|circle|cross` 覆盖端点，`thick:true` 加粗。节点 `kind:"image"` 渲染内嵌图片：`src` 为 `data:image/` data URL（≤5MB），`width`/`height` 指定显示尺寸，`label` 作题注；随 HTML / JSON 保存，SVG / PNG / JPEG / WebP 导出一致。
- 网页画布支持直接 Ctrl+V 粘贴：剪贴板 PNG / JPEG / WebP / SVG 图片追加为 `image` 节点（自动探测尺寸）；剪贴板纯文本按内容分流——UML JSON 导入为新图、Mermaid 源码转换新增、其它文本追加 `note` 节点。时序图和鱼骨图会新建流程图承载粘贴的图片或普通文本，里程碑图不将两者转换为节点。焦点在输入框时粘贴不拦截。
- 泳道图：`lanes` 声明职责，所有节点必须设置 `lane`。分组使用 `groups` 和节点 `group`；`parent` 允许嵌套，禁止循环包含。
- 类节点可有 `attributes`、`operations`；用 `kind` 选择 UML 图元。依赖、包含、扩展、继承、实现、聚合、组合用连线 `kind`，不要只改标签冒充 UML 关系。
- 时序消息支持 `sync`、`async`、`return`、`create`、`destroy`，另有占一行时间轴、不编号的 `note`（`from`/`to` 为覆盖范围，`position: left|right|over`）和 `divider`（分割线，`label` 为分节标题）。`arrow: filled|open|none|cross`、`dashed`、`bidirectional` 可覆盖线型。参与者另支持 `boundary/control/entity/collections/queue`；顶层 `boxes:[{label,participants,color?}]` 为参与者分组框；`layout.autonumber:false` 关闭消息编号（默认开启）。`activate` 打开接收方激活条；`return` 的 `deactivate` 关闭发送方激活，其他消息关闭接收方激活。销毁关闭目标的全部激活，未关闭的激活绘至图底；`database` 参与者使用标准圆柱体图元。
- `fragments` 支持 `alt`、`opt`、`loop`、`par`、`critical`、`break`、`rect`（`color` 背景高亮），使用从 0 开始、首尾包含的消息索引（备注、分割线也占索引）；`alt` / `par` / `critical` 的 `elseAt` 是第二分支首条消息索引，`elseLabel` 描述该分支，更多分支用 `elses:[{at,label}]`。长消息和条件文字自动换行并扩展时间轴间距。
- 鱼骨 `causes` 可有递归 `children`，保留原因层级。默认 `fishbone.headStyle:"classic"` 保留原版鱼头、文字比例和鱼骨样式；未设置时也使用原版。可显式选择 `fish`、`slim`、`shark`、`roundfish`、`carp`、`sunfish`、`triangle`、`rounded`、`label` 九种附加轮廓，不改变原因、层级及连接。网页鱼骨表单可选择，保存 HTML / JSON 和 SVG / PNG / JPEG / WebP 导出保留该值。

### 项目里程碑

`type:"milestone"` 使用 `milestone:{asOfDate?,keyDates?:[{date,label,note?}],items:[{id,label,plannedDate,actualDate?,progress?,status?,owner?,deliverable?,priority?,phase?,note?}]}`。至少须有一个条目，`id`、`label` 和 `plannedDate` 必填，`id` 在同图内唯一。`deliverable` 是可选的交付内容文字；`priority` 可填 `normal`、`high` 或 `critical`，省略按 `normal`（普通）显示。所有日期（含可选的 `actualDate`、`asOfDate` 与 `keyDates[].date`）须为真实日历日期，格式严格为 `YYYY-MM-DD`，不接受时间戳或时区。`progress` 是 0–100 的数值，`status` 可填 `not-started`、`in-progress`、`blocked` 或 `completed`。

- 计划节点按 `plannedDate` 定位于单条横向时间轴，交付卡片在轴的上下交错排列；拥挤时优先横向避让，空间不足时分层。落点标注 `MM-DD`（跨年或首个落点带年份，同日共用一个标签，过近时自动错行）。卡片依次显示优先级、计划日与状态、名称、交付内容、「责任人 · 实际日期 · 偏差」或「责任人 · 进度」、未完成时的进度条及备注；阶段与完整字段放在悬停提示中。`actualDate` 写在卡片上，不另设实际时间轴。轴上标记按状态区分：同日全部完成才实心、未完成空心、阻塞或逾期加粗描边并带中心点；轴线在基准日后变浅。
- `keyDates` 是可选的命名关键时间点（如 `{"date":"2026-01-01","label":"PI01"}`、封版日、节假日），`date`、`label`（非空）必填，`note` 可选并作为悬停提示。关键时间点和基准日均使用「名称 + MM-DD」旗标，以短线连接时间轴，不绘制贯穿画布的背景虚线。时间轴范围同时覆盖计划日、`asOfDate` 与 `keyDates`。关键时间点只作标注，不计入统计、不判定逾期，可为空数组。
- 顶部进度条显示已完成项数占总项数的比例。云龙和暖纸的里程碑图使用冷白底，青绿表示完成、蓝色表示进行中、红色提示阻塞或逾期、灰色表示未开始。责任人显示为文字，不再按人分配颜色。优先级用形状区分：普通（`normal`）为圆点，高（`high`）为菱形，关键（`critical`）为星形。

- 填写实际日或进度为 100 时视为完成；否则优先采用显式状态，再按进度推断（大于 0 为进行中，否则未开始）。完成的条目按 100% 计，但卡片不再显示占满的进度条；没有实际日不计算计划偏差。
- 有实际日时，从实际日减去计划日得到天数偏差（负数为提前，0 为同日，正数为延迟）。仅显式设置了 `asOfDate`、条目未完成且计划日早于基准日时标记逾期；计划日等于基准日不算逾期，不使用系统当天作为默认基准。
- `--json`、stdin、`--patch`、`--set` 或显式 `--tolerant` 可为缺少 ID 的条目补齐 ID，不会补日期或改写非法日期、进度、状态。Mermaid 导入不生成里程碑图。

```bash
node scripts/diagram.mjs --example milestone | node scripts/diagram.mjs - --out milestones.html --image milestones.svg
node scripts/diagram.mjs --json '{"type":"milestone","title":"发布里程碑","milestone":{"asOfDate":"2026-06-17","keyDates":[{"date":"2026-06-01","label":"PI01"},{"date":"2026-06-20","label":"封版","note":"代码冻结"}],"items":[{"label":"灰度上线","deliverable":"灰度发布报告","owner":"发布组","priority":"high","plannedDate":"2026-06-18","progress":35}]}}' --out milestones.html --image milestones.svg
```

网页「新建图表」可从里程碑模板开始；点击画布上的条目，右侧检查器显示摘要，可用「编辑此里程碑」定位到表单。在完整编辑表单或 JSON 中可增删条目与关键时间点（日期、名称、备注）、修改基准日和条目数据（计划交付日、实际日期、交付内容、优先级、责任人、状态、进度、阶段、备注等）。轴上位置由计划交付日自动计算，不用画布拖拽或连线改变日期。SVG 是静态图像，可用于插图；需要继续编辑时保存 HTML 或 JSON 以保留源数据。

### 布局与文字

分析输入时先提炼元素的核心信息，再写标签；节点、连线、参与者、区域和鱼骨原因都应精炼，避免把原文段落塞进图中：

- 动作优先用“动词＋对象”（如“校验订单”），组件/角色用简短名称，判断用短问题（如“库存充足？”），条件放在线旁（如“是 / 否”）。一般以一行或两行可读短语为目标，不机械限制字数。
- 合并重复措辞、去掉空泛修饰，保留否定、阈值、时限、责任人及用户指定术语等会改变图意的信息。例如“系统对用户提交的订单信息进行完整性校验”可写成“校验订单完整性”。
- 必要解释放在简短 `detail`、图的 `description` 或图外说明中，避免用长 `detail` 把节点再次撑成段落；复杂内容按视角拆图。用户要求逐字保留时遵循原文，不擅自删减节点、关系或业务条件，也不用缩小字号掩盖冗长。

`layout.mode` 支持 `compact`、`balanced`（默认）、`spacious`、`grid`。紧凑默认元素 / 区域间距为 32 / 56；均衡为 56 / 96；宽松为 88 / 132；网格默认 36 / 64 且每列 3 个节点。显式 `layout.elementGap/regionGap` 优先于 `style.gap`，后者优先于模式默认值。网页切换模式会清除间距覆盖，使预设立即生效。走线路由内置通道中线寻路、节点与容器边框避让及并行线距惩罚，检测到线条贴近节点、容器边框或并行线拥挤时会自动适度扩距回流。
- 用例图按角色关联排列业务用例，将包含 / 扩展能力放入辅助列；比较行序与角色在边界两侧的位置，优先避免直线穿过无关元素，再减少交叉和线长。角色的同侧关联共用端口，椭圆端点按实际轮廓裁切；保留显式分组、嵌套边界及每列数量限制。
- 其它节点图按连接关系布局：先分离回退边，再由 ELK 排列主流程；回退关系仍保留并从侧边绕回，不把返工步骤排到入口之前。布局优先让同一连接层级的节点共享行 / 列，保留已形成的中心线对齐；混合高度的横向主链不应改为顶边对齐后再用折线补偿。同一方向的多条关系复用源节点端口，再分配目标端口。汇入同一目标端口、样式相同且带箭头的多条关系会合流：最短的一条作主干并独占箭头，其余分支在主干中段（远离拐角与源端口）并入且不画箭头，渲染为 `data-merged="true"`；无箭头的关联线、带目标端标注或人工途经点的关系不合流。同源或同目标、线型相同的兄弟关系允许共线走同一主干（不再为避开彼此另开平行通道或绕行）；判断标注放在菱形右上方，四个顶点都留给分支；折列与泳道按节点本体中心对齐，相连节点只差几个像素时会吸附到同一中心线，消除小台阶式弯折。端口正对且中间无遮挡的关系优先路由并保持一条直线，同源的带标注分支在出线短桩处就近转向，不为避让标注或兄弟线绕行；判断的首选出线顶点被条件文字等挡住时改用其它顶点出线；外侧无遮挡的相邻回路出线对齐到同一通道。间距配置不会切换到忽略连接关系的数组平铺。
- 同级分组区域（含嵌套分组）按区域间关系自动排列（`layout.regionArrangement` 默认 `auto`）：同一区域内的子分组与区域内未连通的散点元素簇各作为一个区块，按跨区块关系的净方向分层——TB 时调用方在上、被依赖方在下，LR 时自左向右；双向关系数相同的区块视为同级，并排放在同一层；无关系的区块补入最短的一层。随后在“一层一行 / 一列”、整体折行及局部移动 / 交换之间择优：优先让相连区块相邻、少逆向、整图宽高比落在约 1.25–2.1 的横版区间，不再把所有区域串成一长行。同行区块顶边对齐、行居中；跨行的节点不强行对齐到同一行，对齐使区块变高时下方各层随之下移，保持层间距且不重叠。`regionArrangement: "row"` 恢复按声明顺序排成一行的旧布局（网页“调整样式 → 布局与尺寸 → 分组区域排列”可切换）。泳道图不受此项影响。泳道按 `direction` 连续相接，共用分隔边界和流程长度，`regionGap` 不在泳道之间留缝。默认道内节点沿泳道主轴排列；从完整流程识别回退关系，再确定道内先后，避免跨泳道回路把返工步骤排到入口之前。显式网格折列和嵌套分组保留各自布局。跨区域 / 跨列直接相连节点优先同一行；横向泳道对应同一列。对齐不得导致节点重叠、破坏列内先后关系或挤出所属区域；无法同时满足时保留顺序与避让。
- `maxPerColumn` 按连接关系排序后蛇形折列，相邻列交接节点尽量同一行；开始 / 结束不计入列内上限。未指定上限时，直接节点数超过 6、且高度超过同级区域典型高度两倍的区域会自动分列；显式 `0` 禁止自动折列。折列、对齐完成后统一重新路由，优先短路径、少折点、少交叉与少重叠，避让节点、标题和外置文字；分支标签需要时会扩大列间留白。
- 连线标注优先贴近本关系的独立线段；决策分支在分叉后标注，端点标注靠近对应端点。布局为文字预留必要间距，密集区域无法就近避让时用引线明确指向原连线，不把文字孤立移到其它分支旁。

可设置 `showTitle`、`maxWidth/maxHeight`（整图等比上限，不裁切）、`nodeMaxWidth/nodeMaxHeight`（节点换行后自适应缩放）、`elementGap`、`regionGap`、`maxPerColumn`。尺寸上限和显式每列数量为 0 表示不限；未设置每列数量仍允许上述不均衡区域自动折列。节点尺寸 / 每列数量只用于节点图，时序、鱼骨和里程碑使用专用布局。不要用缩小字号代替删减用户要求的内容；极小节点上限会缩小文字，应按可读性设置。

### 手动位置、连接点与途经点

`layout.horizontalStagger` 默认 `false` 保留跨列水平对齐；在流程图、活动图、泳道图中设为 `true` 可让横向相连元素沿流程主轴错开。手动调整在自动布局之后应用：

```json
{
  "layout": {
    "horizontalStagger": false,
    "adjustments": {
      "elements": {
        "nodes/review": { "cx": 320, "cy": 180 },
        "groups/backend": { "cx": 640, "cy": 260 },
        "edge-labels/review-approve/main": { "cx": 300, "cy": 120 }
      },
      "edges": {
        "review-approve": {
          "sourceAnchor": { "x": 1, "y": 0.5 },
          "targetAnchor": { "x": 0, "y": 0.5 },
          "waypoints": [{ "x": 300, "y": 140 }]
        }
      }
    }
  }
}
```

节点与分组可在 `cx/cy` 之外写 `width/height` 设定手动尺寸，例如 `"groups/backend": { "cx": 640, "cy": 260, "width": 720, "height": 420 }`：元素以 `cx/cy` 为中心按该尺寸绘制，节点不会小于自动尺寸（避免裁切文字），分组不会小于成员范围（成员加内边距）；开始 / 结束、分叉 / 汇合、判断、角色、图片及泳道不支持改尺寸。网页中选中单个节点或分组后，拖动四角的方形手柄即可改变大小，拖动时对角保持不动并显示虚线预览；改分组大小时其成员固定在当前位置，不随之移动。之后再拖动该元素位置会保留手动尺寸；清空调整即恢复自动尺寸。

推荐用 `cx/cy` 记录元素**视觉中心的绝对坐标**（图内逻辑坐标，即 `[data-layout-root]` 坐标系，不是屏幕像素），该元素被固定：改文字、加节点后仍留在原处。未固定的元素继续自动布局；若与固定元素（含 `elementGap` 间距）重叠，会沿位移最小的方向（同等时优先流程方向）推到最近空位并连锁避让。固定分组带动其未单独固定的成员；容器自动扩展以包住成员，成员全部固定时贴合成员（保留内边距与标题）；固定的分组以设定中心对称扩展。泳道的 `cx/cy` 只定位泳道横跨流程的位置（TB 取 `cx`、LR 取 `cy`），沿流程方向所有泳道保持同一长度，泳道之间互不重叠。

将节点或分组拖到容器主体（不含包页签与泳道栏头），看到目标高亮后松手，即更新 `nodes[].group` 或 `groups[].parent`；嵌套优先最内层，拖到容器外解除分组。节点拖入其他泳道主体可换道，拖到泳道外仍保留其所属泳道。避让其他固定节点不会改变已高亮的归属；仅缩放容器、移动容器带动成员，不会重新判定成员归属。高亮仅在编辑时显示，不进入导出图。
中心定义：节点 / 分组 / 泳道 / 连线标注为其矩形中心；时序参与者为头部框中心，消息为连线中点（备注、分隔为其框中心），组合片段为外框中心；鱼骨鱼头、分类框为其中心，原因为文字行中心。
兼容旧格式：`dx/dy` 为相对自动布局的偏移（随自动布局漂移，不推开其它元素）；`x/y` 为左上角（时序 / 鱼骨为渲染锚点）固定位置，同样视为固定。三种格式互斥。网页拖动统一写入 `cx/cy`。有调整的图在可调整元素上额外输出 `data-layout-cx/cy`（当前渲染中心）与固定时的 `data-pinned="true"`。
图节点、分组、泳道键分别为 `nodes/<id>`、`groups/<id>`、`lanes/<id>`，连线标注为 `edge-labels/<连线键>/<main|from|to>`；连线键使用显式 `edge.id`，缺省为 `edge-<从0开始的序号>`。需要持久配置途经点时建议显式指定连线 id。网页可拖动调整、查看参数或清空恢复自动布局；HTML、JSON 与原生图片导出保留调整。字段约束见[图表 Schema](schemas/diagram.schema.json) 中的 `layout.adjustments`。

选中节点间的连线，拖动起点或终点手柄，靠近吸附点后松开即可固定；拖回节点中心恢复自动连接。`sourceAnchor` 和 `targetAnchor` 分别相对起点、终点节点的包围盒，左上为 `(0,0)`，右下为 `(1,1)`。省略某端即自动选点。仅固定端点时写 `"waypoints": []`，不要把相对坐标写进途经点。

文字使用 `style.fontFamily,fontSize,fontWeight,fontStyle,textDecoration`；字形为 `normal/italic`，装饰为 `none/underline`。可从字体预设选择，也可输入自定义回退列表。

最小流程示例：

```json
{
  "version": 1,
  "type": "flowchart",
  "title": "需求评审流程",
  "theme": "ocean",
  "nodes": [
    { "id": "review", "label": "评审需求", "kind": "action" },
    { "id": "accept", "label": "评审通过？", "kind": "decision" },
    { "id": "plan", "label": "进入迭代", "kind": "action" }
  ],
  "edges": [
    { "from": "review", "to": "accept" },
    { "from": "accept", "to": "plan", "label": "是" },
    { "from": "accept", "to": "review", "label": "修改后重审" }
  ]
}
```

## 单个 HTML 契约

- `#diagram-data` application/json 数据块保存单图或完整多图文档。多图用 `diagrams` 数组，不能以 `type` 为字典键，否则会丢失同类图。
- 全部 Vue / 布局 JS、CSS、数据内联，无 CDN 与远程字体，断网后仍可打开；保存按钮会先应用有效的编辑草稿，无效或冲突草稿会停止保存并提示。
- 界面为编辑器式布局：顶栏（保存 HTML、同步本地、⋯菜单：新建图、导入 JSON / HTML / Mermaid、下载文档 JSON、默认目录）＋左侧栏「主题 / 图表」Tab（默认主题）＋中央大画布＋右侧元素检查器。画布空白处右键单击弹出同一菜单，按住右键拖动为框选；同时按住左右键拖动可平移视窗（元素上或空白处、选择 / 连线模式均可，进入时取消进行中的拖动与框选，松开后不弹菜单、不选中）。画布浮动工具条提供选择 / 连线模式、添加元素、删除所选与复位，节点图还可直接切换布局模式、开关横向相连元素错开；浮动导出条提供格式、倍率、导出图片与复制图片，均不占主图布局。选择模式下点击元素即选中并可在右栏即改即生效（无应用按钮；文本字段输入完成（回车或失焦）后提交一次排版，输入过程中不重排）；拖动元素调整位置（同类元素边/中线吸附、Alt 关闭、连线实时跟随、不回弹）；选中单个节点或分组时拖动四角手柄调整大小；点击连线可选中并编辑途经点（双击加点）；Delete 删除所选；Shift+左键拖动也可框选，添加容器元素可把框选节点归入新容器，拖动节点进入已有分组容器也会自动归入（拖出自动移出，拖动分组可自动嵌套，泳道图自动切换泳道）；连线模式下依次点击两节点创建连线，Esc 或切回选择退出。调整样式为居中弹框，含主题、多色、配色、字体与布局参数；完整编辑（表单 / JSON）从右栏或菜单滑出抽屉打开。提示与错误信息在视口顶部居中展示。顶部“保存 HTML”先应用有效草稿，再下载完整文档；“授权本地保存”在支持的浏览器中选择文件并写入：页面为 `file://` 时建议文件名取当前 HTML 文件名；浏览器在 IndexedDB 记住“页面地址 → 文件句柄”，重开同一 HTML 后点击即可授权继续同步；菜单可设置默认保存目录，对话框从该目录（或上次文件所在目录）打开。浏览器不允许脚本指定任意路径，页面会提示当前 HTML 所在目录。窄屏图表列表为可关闭抽屉。
- 表单支持全部展开 / 全部折叠、按内容检索（仅显示命中元素及必要上级）和清空检索。检索与折叠只影响表单显示，不更改图表数据或布局。完整编辑抽屉以模态方式打开，打开期间画布不响应点击；元素字段改在右侧检查器中即改即生效。
- 下载按钮下的“复制图片（PNG）”写入图片剪贴板，不下载、不复制 URL。需要支持 ClipboardItem 的安全页面环境与权限；不支持或权限被拒绝时明确报错。
- `window.UmlStudio` 提供 `ready,getDocument,setDocument,selectDiagram,getSpec,setSpec,getSvg,exportImage,saveHtml,saveHtmlAsync,saveToLocal`。选择序号从 0 开始；`getSpec/setSpec/getSvg/exportImage` 只操作当前图。同步 `saveHtml()` 要求先应用全部草稿；异步 `saveHtmlAsync()` 先应用有效草稿，再返回完整多图 HTML。`saveToLocal(selectNew = false)` 授权写入本地文件，须从用户点击手势调用。等待 `ready` 与异步编辑 / 导出方法。
- Node API `@office/uml-studio/node` 提供 `readDiagramFile,documentFromHtml,renderNativeImage`，可直接从保存的 HTML 导出图片；不依赖浏览器，但需要本地 SKILL / Node 及 npm 原生依赖。跨机器字体可能不同，不承诺浏览器 / 原生导出逐像素相同。
- 位图单边最多 32,767 px，总计最多 4,000 万像素；超限必须降低倍率或改为 SVG，不静默裁切。

维护导出时，SVG 图元须兼容浏览器与 resvg。末端箭头使用 `orient="auto"`；源端聚合 / 组合菱形以 `refX="0"` 沿路径放置，避免 resvg 不支持 `auto-start-reverse` 导致方向错误。运行 `tests/raster-markers.test.mjs` 检查实际像素方向；Demo 图片使用与 CLI 相同的原生导出入口。

## 边界

这是以自动布局为基础、支持手动微调的语义化绘图和样式编辑器。它没有 UML 模型执行、代码逆向工程或任意 SVG/HTML 注入功能。大型图应按视角拆分后分别输出，不省略用户要求的节点或关系。
