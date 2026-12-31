# UML 连接点与图示导入实施

## 实施前方案

- 在 UML Studio 现有画布上为选中连线提供两端拖动手柄。靠近边界提示可吸附点，拖回中心恢复默认连接，取消拖动不改变原图。
- 扩展现有连线调整参数，使用相对坐标，未指定时保留原路由。复用渲染与保存路径，避免只在编辑层移动线头。
- 内置离线解析脚本，分别读取 draw.io 和亿图 EDDX，映射为本库可编辑图表 JSON，复用现有 CLI 校验和导出。重点保留节点、文字、关系、分页与布局；报告不支持的内容。
- 由独立验证人员检查导入、再编辑、保存和旧图兼容性。重新生成发布所需资源，推送 master 后核对 Office Skills 发布工作流。

## 使用方法（UML Studio 2.6.0）

选中节点之间的连线，拖动任一端手柄。沿轮廓移动可选连接位置，接近四边中点时自动吸附；按住 Alt 暂停吸附。拖到其他节点可以改接，松在空白处或按 Esc 取消。拖回节点中心只恢复该端的自动选点，使用「恢复自动端点」同时恢复两端。时序、鱼骨、里程碑不使用这套节点连线编辑。

端点存在 `layout.adjustments.edges[连线键]`，相对节点包围盒取值 0 到 1。示例 `{"sourceAnchor":{"x":1,"y":0.5},"waypoints":[]}` 固定起点右侧中点，终点自动。途经点仍是画布绝对坐标。

在仓库根目录执行：

```bash
npm run diagram -- input.eddx --save-json temp/edraw.json --out temp/edraw.html
npm run diagram -- input.drawio --save-json temp/drawio.json --out temp/drawio.html
npm run diagram -- input.xml --diagram 1 --image temp/first.svg
```

独立发布包在 `uml-studio` 目录用 `node scripts/diagram.mjs` 替换 `npm run diagram --`。转换入口是命令行；网页可打开转换后的 HTML 或导入 JSON。支持 draw.io 压缩页、明文页、原始 mxGraphModel 和亿图 EDDX，按页转换为本库的 `flowchart` 节点图，不推断完整 UML 类型或还原所有样式、图片与组合图形。旧版二进制 EDD 不在支持范围内。

导入会逐页预渲染。若原布局无法布线，依次尝试去掉途经点、元素定位和尺寸、剩余布局约束；一旦成功即停止并输出警告。原文件不变，JSON、HTML 与图片使用同一份结果。请留意跳页、缺失端点和布局回退警告。

## 验证记录

独立运行时禁止加载外部 npm 包。两份亿图 13.0.5 样本分别保留 15 个节点和 17 条边、25 个节点和 26 条边；前者触发布局回退，后者保留原布局。draw.io 明文、压缩、夹有损坏页的多页文档均完成 JSON、HTML、SVG 输出，HTML 内嵌数据与 JSON 一致；仅有损坏页时报告失败。

在离线 HTML 上实测选线、沿边拖动、中点吸附、中心复位、终点改接、保存重开和撤销。修正选线工具栏占位导致的画布跳动后，选中和取消选中前后的画布、节点及端点位置保持一致。

构建通过。已有测试 134 项中 133 项通过，`layout.test.mjs:190` 的 `commerce-development: api escapes apps` 在改动前的 `d3d49e3` 上单独运行也失败，本次未调整该分组布局逻辑。
