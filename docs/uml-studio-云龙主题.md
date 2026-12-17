# UML Studio 云龙主题实施记录

## 目标

为 `.agents/skills/uml-studio` 新增 `yunlong`（云龙）主题，复刻华为云 CodeArts Modeling UML 图样式（内网 UML 规范要求）。参考素材：`temp/huaweicloud-uml-yunlong-reference/`（联系表 `contact-sheets/`、样式线索 `manifests/style-analysis.json`、原图 `images/`）。

只复刻常用元素，不追求华为全部图元（如 Send/Receive 五边形、Port、Lollipop 接口、组合片段 Gate、时间图等不做）。

## 参考样式提炼（像素取样核对）

| 项 | 华为样式 | 云龙实现 |
| --- | --- | --- |
| 画布 | 白底（编辑器另有 40px / 10px 浅灰网格，属于编辑画布，不随图导出） | 纯白背景；`style.grid:true` 可选开启网格（任意主题，默认关闭） |
| 填充 | 水平线性渐变：左侧饱和浅色 → 右侧近白 | 固定 id 渐变 `yl-*`，左→右 |
| 边框 / 阴影 | 1px `#808080`，右下 1–2px 灰色投影 | `stroke #808080`，`feDropShadow` dx=2 / dy=2 / stdDeviation=0.25 / opacity=0.18（2.3.0 起改为清晰浅灰投影） |
| 动作 / 类 / 状态 | 奶油橙 `#FFE8D0 → #FFFEFE`；动作大圆角，类/状态小圆角 | `yl-orange` |
| 包 | 深一档橙 `#FFCFA0 → #FFFFFF`，左上页签 | `yl-package` |
| 接口 | 淡紫 `#E7D0FF → #FDFCFF` | `yl-purple` |
| 组件 / 逻辑元素 | 粉红 `#F9D1CF → #FFFDFD`，右上组件图标 | `yl-pink` |
| 用例 | 淡蓝 `#AFC8EC → #F4F7FC` 椭圆 | `yl-blue` |
| 数据存储 / 队列 | 蓝 `#B9D4F7 → #F5F9FF` | `yl-store` |
| 部署节点 | 立体盒，白 → `#AEC8EC` 垂直渐变 | `yl-node`（垂直） |
| 系统 / 子系统容器 | 绿 `#BBE1A7 → #FDFFFD`，实线灰边 | 分组 `boundary`（用例图边界保持白底细灰框） |
| 判断 | 绿色菱形 `#97D077` | `yl-green` 菱形，文字保留在内 |
| 开始 / 结束 | `#4D4D4D` 实心圆 / 灰环 + 青绿 `#67AB9F` 实心 | 专用绘制 |
| 分叉 / 汇合 | `#4D4D4D` 粗条 + 灰投影 | 专用绘制 |
| 备注 / 其它 | 黄 `#F6F3AE → #FDFDEE` | `yl-yellow` |
| 连线 | 黑色细线，流程为开放箭头，虚线依赖 | 主色 `#262626`、1px；流程默认箭头改为开放 V 形 |
| 文字 | `#333` 常规字重、小字号；构造型 `<<X>>` | 14px / 400，构造型写作 `<<X>>` |
| 时序图 | 参与者名称在图标上方；Actor 蓝色线框小人；Boundary/Control/Entity 直径约 30px 实心蓝圆 `#B6D4FF` + `#4272B6` 图标；对象约 100×40 圆角框；生命线蓝色短虚线；激活条宽约 11px；同步实心箭头，异步/返回/创建开放箭头，自消息直角小回环；组合片段棕色边框 + 浅橙斜切页签 + 橙色虚线分隔 + 页签下方守卫；黄色折角备注 | 2.3.0 按参考图重做（详见下文） |
| 组合片段 | 边框 `#AC7D49`，页签 `#FFDDB8`，分隔虚线 `#FFB570`，守卫 `#333` | 云龙专用配色与页签下方守卫；片段框按涉及参与者自动收窄 |

## 代码事实与改动点

- `src/types.ts`：`ThemeName` 增加 `yunlong`；`Theme` 增加 `skin?: 'yunlong'`（渲染皮肤）、`grid?: boolean`（画布网格）、`swatches?: string[]`（主题卡片预览色）。
- `src/themes.ts`：注册 `yunlong` 参数与中文名“云龙”。Schema 主题枚举、CLI `--theme`、网页主题列表均读取注册表，自动生效。
- `src/yunlong.ts`（新增）：集中定义渐变/阴影 defs、各图元配色映射、时序配色。
- `src/graph.ts`：`createNode` 按图元类型套用云龙填充（用户节点 `style.surface` 或多色模式优先）；`renderNode` / `renderContainer` 增加云龙专用形状（起止、分叉、判断、阴影、容器渐变）；流程箭头改开放箭头。
- `src/special.ts`：时序图参与者、生命线、激活条、编号格式云龙化。
- `src/svg.ts`：`frame()` 按 `theme.grid` 绘制网格背景。
- `src/schema.ts`：`style.grid` 可开关网格。
- `src/Studio.vue` / `src/StyleDialog.vue`：主题卡片支持 `swatches` 预览；样式弹框增加“画布网格”开关；主题页新增“应用至所有图”按钮（`applyThemeToAll`），把当前图主题写入全部图并清除各图 `style`，与单图切换主题规则一致，所有图已统一时按钮置灰。
- 示例：`examples/templates.json` 新增 `yunlong-activity`、`yunlong-class`、`yunlong-deployment` 三个示例，并加入示例册。

## 验收

- `"theme": "yunlong"` 可校验、渲染，SVG / PNG 原生导出一致（resvg 支持 pattern、feDropShadow）。
- 网页主题列表出现“云龙”，切换后应用；构建通过。
- 生成活动图、类图、部署图、时序图 PNG，与华为参考图目视对比。

## 实施结果

- 实现与上表一致；另：包图分组容器用奶油橙渐变（与包节点深橙区分），用例图系统边界保持白底细灰实线框，泳道表头参照华为 Partition 元素用纯色浅杏 `#ffe8d0`（不做渐变）；`include/extend` 标签同样写作 `<<include>>`。
- 多色模式（`style.paletteMode` 非 mono）或节点 `style.surface` 会覆盖云龙自动配色；时序图在多色模式下回退通用配色。
- 示例 `yunlong-morning-activity` / `yunlong-shopping-sequence` / `yunlong-sms-component`；CLI 别名 `--example yunlong|yunlong-sequence|yunlong-component`。示例册由 27 图增至 30 图（`tests/gallery.test.mjs` 数量断言同步）。

## 2.3.0 迭代（2026-12-18）

### 云龙时序图重做

- `src/yunlong.ts`：`seq` 配色改为 `participant #b6d4ff / participantStroke #4272b6 / lifeline #4272b6 / activation #b6d4ff / activationStroke #4272b6 / message #333333`；新增 `fragment` 配色（`stroke #ac7d49`、`tagFill #ffddb8`、`divider #ffb570`、`rectFill #fff4e6`）；`yl-shadow` 改为清晰浅灰右下投影（`dx=2 dy=2 stdDeviation=0.25 flood-opacity=0.18`）。
- `src/special.ts`：
  - 词感知换行（英文/数字标识符整词不拆、中文逐字断、行首闭合标点挂上一行）。
  - 云龙参与者名称移至图标上方；`headHeight` 按参与者类型分别计算（符号：名称 + 图标；非符号：约 40px 矩形）；Actor 头 r=8、Boundary/Control/Entity 圆 r=14 并绘制对应图标；非符号矩形 rx=4、最小宽度 100；生命线 `4 4` 短虚线，从头部底部开始。
  - 消息行距压缩（`messageGap=19`、标签距线 7、起始留白 22、底部 18），整体高度约压缩 35%；自消息改 24×20 直角回环；返回/创建虚线 `4 3`；销毁 X 位于生命线末端。
  - 组合片段：棕色外框、浅橙斜切页签、橙色虚线分隔、页签/分隔线下方守卫；片段左右边界按片段涉及参与者自动收窄（嵌套每层缩进 12px，最小宽 180）。
  - 备注：云龙改为右上折角黄色便签。
- `src/graph.ts`：节点文本换行同样改为词感知；云龙 Actor 改为桃色头 `#ffe6cc` + 灰线 `#808080`；云龙状态分隔线统一为 `#808080`。
- 验证：`npm run build`、`npm run typecheck`、`npm test` 133 项全部通过；渲染 `temp/yl-seq-new.png`、`temp/yl-seq-full.png`、`temp/yl-seq-symbolic.png` 与华为参考图目视对比，非云龙主题（ocean）时序图样式保持原样。

## 验证结果

- `npm run build`、`vue-tsc --noEmit` 通过；`npm test` 129 / 129 通过（约 52 秒；背景改纯白、新增“应用至所有图”后复跑仍 129 / 129）。
- 14 个入门模板以 `--theme yunlong` 原生导出 PNG，逐张与华为参考图目视对比：活动、类、时序、状态、用例、组件、包、部署、泳道、鱼骨均正常，无遮挡。
- 浏览器打开 `demo-dist/index.html` 选择“云龙”：主题卡片显示渐变色块，画布为纯白底与渐变图元，无脚本错误。点击“应用至所有图”后提示“已将“云龙”应用至全部 30 张图”，抽查第 2/4/13/20/30 张图主题均为云龙，按钮置灰。
- 验证材料在 `temp/yunlong/`（不提交）。
