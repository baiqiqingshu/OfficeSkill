# UCD Studio · SVG 设计规范

业务原型只用原生 SVG 绘制。HTML 是离线编辑器外壳，不实现业务表单、请求或导航。工作区与命令行导出共用 `assets/canvas-render.js`，导出时不包含工具栏、属性面板、选中框或外部资源。

## 视觉与布局

- 主题取自 `data/styles.json`，默认 `ocean`。内容面用 `surface`，画布用 `bg`，主操作用 `primary` 与 `primary-ink`。状态使用 `success/warning/danger` 和配套浅底。
- 默认页标题 26px、正文 14px、辅助标注 12px。沿用本地中文字体，图标用 SVG 路径，不加载远程字体。
- 页面模板默认宽 1200px，自由画布默认宽 960px。默认外边距 32px、间距 16px。容器先分配宽度，再由内向外测量高度。图片使用设计尺寸，编辑器缩放不改变导出尺寸。
- 优先用模板和容器排版。子项坐标相对容器，手动指定时可能覆盖自动排版结果。

## 维护约定

- 业务数据只写入 JSON；模板在 `scripts/canvas_templates.py` 展开。生成图层的 ID 要稳定，避免已有覆盖项指向其他内容。
- 编辑器保存用户输入和局部覆盖，不保存计算出的布局。演示工作区由 `scripts/make_demo.py` 构建，不手改交付 HTML。
- 新组件需同步校验、排版、绘制和文字绑定，并验证浏览器回存、命令行导出与窄画布重排。
- `assets/canvas-components.js` 只维护组件原型和线性图标，`canvas-model.js` 按画板和稳定图层 ID 管理源数据。`canvas.js` 处理交互，`canvas-render.js` 仍是浏览器和命令行共用的唯一绘制实现。
- 保存时写回工作区源配置，不序列化 DOM、参考线、历史和自动测量结果。模板数据与展开基线分离；增删记录用 `nodes`、`insertions`、`removed`，属性差异用 `overrides`，层索引仅用于当前绘制，不作持久标识。
