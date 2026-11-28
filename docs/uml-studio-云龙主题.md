# UML Studio 云龙主题实施记录

## 目标

为 `.agents/skills/uml-studio` 新增 `yunlong`（云龙）主题，复刻华为云 CodeArts Modeling UML 图样式（内网 UML 规范要求）。参考素材：`temp/huaweicloud-uml-yunlong-reference/`（联系表 `contact-sheets/`、样式线索 `manifests/style-analysis.json`、原图 `images/`）。

只复刻常用元素，不追求华为全部图元（如 Send/Receive 五边形、Port、Lollipop 接口、组合片段 Gate、时间图等不做）。

## 参考样式提炼（像素取样核对）

| 项 | 华为样式 | 云龙实现 |
| --- | --- | --- |
| 画布 | 白底（编辑器另有 40px / 10px 浅灰网格，属于编辑画布，不随图导出） | 纯白背景；`style.grid:true` 可选开启网格（任意主题，默认关闭） |
| 填充 | 水平线性渐变：左侧饱和浅色 → 右侧近白 | 固定 id 渐变 `yl-*`，左→右 |
| 边框 / 阴影 | 1px `#808080`，右下 1–2px 灰色投影 | `stroke #808080`，`feDropShadow` 右下偏移 2px |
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
| 时序图 | 参与者 `#B6D4FF` 蓝框，蓝色虚线生命线，蓝色激活条，编号 `1: ` | 专用参与者/激活/生命线配色，返回消息开放箭头 |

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

## 验证结果

- `npm run build`、`vue-tsc --noEmit` 通过；`npm test` 129 / 129 通过（约 52 秒；背景改纯白、新增“应用至所有图”后复跑仍 129 / 129）。
- 14 个入门模板以 `--theme yunlong` 原生导出 PNG，逐张与华为参考图目视对比：活动、类、时序、状态、用例、组件、包、部署、泳道、鱼骨均正常，无遮挡。
- 浏览器打开 `demo-dist/index.html` 选择“云龙”：主题卡片显示渐变色块，画布为纯白底与渐变图元，无脚本错误。点击“应用至所有图”后提示“已将“云龙”应用至全部 30 张图”，抽查第 2/4/13/20/30 张图主题均为云龙，按钮置灰。
- 验证材料在 `temp/yunlong/`（不提交）。
