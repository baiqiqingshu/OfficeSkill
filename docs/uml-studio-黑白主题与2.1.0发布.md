# UML Studio 2.1.0：黑白主题、主题排序与发布实施文档

日期：2026-11-28。目标 skill：`.agents/skills/uml-studio`。

## 任务清单

1. **新增黑白主题（`mono` / 黑白）**
   - 样式参考 `.agents/skills/diagram-design/assets/template.html` 的黑白配色：墨色 `#2d3142`、灰蓝 `#4f5d75`、浅灰 `#f5f5f5`；但本主题背景按需求改为**纯白 `#ffffff`**。
   - 落地为 `src/themes.ts` 新主题项：白底、白/浅灰图元表面、墨色文字与主色、灰蓝次色、灰阶 palette（供多色模式使用）、小圆角、细线宽。
   - 同步 `ThemeName`（`src/types.ts`）、`themeLabels`（黑白）、`schemas/diagram.schema.json` 与 `schemas/document.schema.json` 的 theme 枚举、`scripts/diagram.mjs --presets` 输出、`examples/templates.json` 增加一个示例。

2. **主题排序与默认主题**
   - `themes` 对象键序即 UI 列表顺序（`Object.keys(themes)`，见 `StyleDialog.vue` / `Studio.vue`）。新顺序：`yunlong`（云龙）、`mono`（黑白）、`industrial`（工业汇报）、`business`（商务多彩）、`slate`（岩灰），其余主题随后自行排列。
   - 默认主题改为 `yunlong`：`src/themes.ts` 的 `defaultTheme`；检查 `Studio.vue` 中 `spec.theme ?? "modern"` 兜底、`scripts/diagram.mjs` 帮助文案、SKILL.md 描述同步。

3. **版本与发布**
   - `package.json` 与 `SKILL.md` metadata version → `2.1.0`。
   - 提交并 push 到 `origin`（github.com/baiqiqingshu/OfficeSkill）。

4. **规模约束**
   - SKILL.md frontmatter `description` ≤ 200 字（当前超长需精简，保留图类型、输出格式、Mermaid 导入、草稿模式要点）。
   - skill 文件数（不含 node_modules）≤ 100：当前 76，保持不新增多余文件。

5. **修复示例图多余空白**
   - `examples/scenarios.json` 中 `commerce-physical`（4+1 物理视图 · 两可用区与三层容器）：同级分组（可用区 A/B、宿主机 A/B）高度被拉齐到远超内容所需，底部大片留白。
   - 方向：同级分组等高规则应只取"内容所需最大高度"而非被外层/对齐撑高；或修复分组高度计算低估/高估。改完后运行 `npm run demo:refresh` 重出设计册并目检。

## 分工

- 子代理 A：任务 1–4（主题、排序、默认、版本、描述、示例、构建）。
- 子代理 B：任务 5（布局空白修复 + demo:refresh），只改布局引擎与 scenarios.json，避开 themes/types/schema/SKILL.md 以防冲突。
- 主代理：汇合后统一验证、更新 docs、提交 push。

## 实施结果（2026-11-28 完成）

- **黑白主题 `mono`**：`src/themes.ts` 新增，纯白背景 `#ffffff`，墨色 `#2d3142` 文字/线条，灰蓝 `#4f5d75` 次色，灰阶 palette；`ThemeName`、`themeLabels`（黑白）、两个 schema 枚举、`examples/templates.json` 示例 `mono-review-flow` 同步。
- **主题排序**：`themes` 键序前五位固定 `yunlong, mono, industrial, business, slate`，共 21 套；`--presets` 动态读取自动生效。
- **默认主题云龙**：`defaultTheme='yunlong'`，`Studio.vue`/`StyleDialog.vue` 全部 modern 兜底同步；三处测试（edge-routing ×3、native、raster-markers）原本依赖 modern 默认，已显式 `theme:'modern'` 固定。
- **版本/描述**：`package.json` 与 SKILL.md metadata → `2.1.0`；description 压缩至 116 字；skill 文件数 76 ≤ 100。
- **物理视图空白修复**：`src/graph.ts` 中跨区域对齐后分组只增不减，保留 ELK 对齐前的过期高度并逐层传播。修复为对齐后先恢复分组合理最小高度再自内向外按内容计算。`commerce-physical` 由 3097×1154 → 2713×864（高 -25%），容器贴合内容。
- **验证**：`npm run build` 成功；`npm test` 130/130 通过；`npm run demo:refresh` 已重出设计册；CLI 冒烟 mono 与默认（云龙）出图正常。

## 二次修订：mono 复刻对齐 diagram-design（2026-11-28）

- **渐变误解根因**：L→R 水平渐变仅存在于 yunlong skin（`yl-*`，`x2="1"`）。用户看到的渐变来自 `spec.style` 残留覆盖——`resolveTheme` 用 `spec.style` 覆盖主题，网页端切主题会清除覆盖，但 CLI `--theme` / `--set theme=` 之前只改 `spec.theme`，导致旧主题的多色/渐变/sk 覆盖残留。
- **修复**：`scripts/diagram.mjs` 中 `--theme` 与 `--set theme=` 现在删除该图 `spec.style`，与网页端语义一致。
- **mono 精修**（对照 `diagram-design/assets/template.html`）：连线/主色灰蓝 `#4f5d75`（原纯黑）、次色 `#8a94a6`、节点描边墨色 `#2d3142`、`lineWidth 1.2`、`radius 6`、灰阶 palette；全部扁平填充，无任何渐变。
- **验证**：`npm run build` 成功；`npm test` 130/130 通过；CLI 用残留 `style.paletteMode:'gradient'` 的输入加 `--theme mono` 出图，渐变已消除。

## 三次修订：LR 主链拉直（2026-11-28）

- **问题**：LR 主链相邻 decision 菱形被 ELK BRANDES_KOEPF 均衡算法分到不同行，正交路由只能"先下后上"绕行。
- **修复**（`src/graph.ts` `place()`）：对 region 内前向边（剔除回退边）做最长路 DP 得主链 spine；`direction==='LR'` 时 spine 节点 y 中心吸附到中位轴，非 spine 节点按离轴距离推开避让。TB 不吸附（BK 本就同列，吸附反而挤压标注空间）。
- **效果**：login 活动图主链 10 节点全部共线直线相连；"否"提示与回退边绕行不变。`npm test` 130/130 通过，无断言修改。
