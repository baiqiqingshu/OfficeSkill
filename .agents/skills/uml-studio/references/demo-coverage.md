# Demo 场景与验证

离线入口是 `demo-dist/index.html`，开发入口是 `npm run dev`。两者都载入 `examples/documents/gallery.json` 的完整 32 图集合，覆盖 19 种图表类型。

`examples/templates.json` 以多图文档保留 14 种图表的简明入门模板和 `industrial-equipment-model` 工业汇报示例；4+1 视图（logical / development / process / physical / scenario）不设入门模板，直接参考 `examples/scenarios.json` 同名类型。复杂场景的源数据在 `examples/scenarios.json`；`scripts/gallery.mjs` 按固定顺序组合 21 个场景、3 张布局对照、1 张工业汇报图、4 张云龙示例及 `examples/documents/quickstart.json` 的 3 张图。修改源文件后运行 `npm run demo:refresh`，不要手改生成的 `gallery.json`。`npm run build` 也会先刷新设计册，再打包运行资源和离线 HTML。

## 场景索引

| 图 id（`scenarios.json`） | 场景 | 主要观察点 |
|---|---|---|
| `login-branches` | 登录认证 | 4 个判断、重复是/否、共用干线、回退与失败汇入 |
| `release-parallel` | 发布流水线 | 三路并行、fork/join、灰度失败回滚 |
| `checkout-sequence` | 订单支付 | 6 个参与者、2 个数据库、19 条消息、4 类片段、嵌套激活、自调用、创建与销毁 |
| `expense-swimlane` | 费用报销 | 4 个泳道、反复交接、退回补件、支付重试 |
| `import-pipeline` | 数据导入 | LR、多次返工、长文本、XML 特殊字符、显式折列 |
| `commerce-usecases` | 交易平台 | 4 个角色、系统边界、直线关系、include/extend、角色泛化 |
| `order-domain` | 订单领域 | 属性/方法分区、长签名、两端基数、继承/实现/聚合/组合 |
| `payment-lifecycle` | 支付单 | 内部动作、自转换、超时、失败重试、多个终态 |
| `checkout-components` | 结算服务 | 嵌套同级区域、跨边界依赖、接口及适配器 |
| `unbalanced-regions` | 文档处理 | 12 步主流程与短旁路、自动折列、无连线提示节点 |
| `monorepo-packages` | Monorepo | 嵌套包、共享核心、多入口依赖 |
| `commerce-architecture` | 系统架构 | 网关扇出、独立存储、事件汇入与订阅、深色主题 |
| `fulfillment-modules` | 功能分解 | 多层分解、三个分支、共享能力的交叉依赖 |
| `production-deployment` | 生产部署 | 双实例、主备复制、缓存/队列、协议端口标注 |
| `commerce-logical` | 4+1 逻辑 | 聚合所有权、领域端口、业务约束注释 |
| `commerce-development` | 4+1 开发 | 代码所有权、契约包、适配器与契约测试依赖 |
| `commerce-process` | 4+1 进程 | Outbox、并发消费者、幂等自环、死信与重放 |
| `commerce-physical` | 4+1 物理 | 两个可用区、三层包含、制品、跨区复制 |
| `commerce-scenario` | 4+1 场景 | 业务成功路径、支付失败释放库存、重新下单 |
| `incident-causes` | 支付延迟根因 | 6 个分类、数量不均、三层原因、长文字 |
| `platform-migration-milestones` | 平台迁移 | 单轴交错卡片、同一计划日的三项交付避让、责任人配色、三种优先级；同日完成、提前、延迟、缺实际日、逾期阻塞和当日到期；PI03 / 封版关键时间点旗标与落点 `MM-DD` 日期标签 |

另外 3 张对照图分别验证：登录图 `compact + LR`；嵌套组件 `grid + maxPerColumn:2`；数据导入 `spacious + 20px + transparent + showTitle + 尺寸上限`。它们与原图独立保存，适合比较模式和验证保存后重新打开。

工业汇报示例 `examples/templates.json` 的 `industrial-equipment-model` 以“工业设备监测 · 领域模型”展示 `industrial` 主题：白底、浅杏色图元、灰色线条与小圆角。5 个类/接口保留属性与方法分区，包含继承、组合、依赖、实现四种 UML 关系及两端基数；无节点样式覆盖，适合直接查看和复用主题效果。

在画册「图表」中选择「采购审批 · 云龙流程图」（`yunlong-flowchart`），可按申请部门、审批中心、采购执行三个分组查看流程。预算通过后创建采购订单；未通过时，虚线指回「补充申请资料」，重新提交后再核对预算。网页「新建图表 → 流程图」和 CLI `--example flowchart`、`--example yunlong-flowchart` 都使用这张模板。

其余云龙示例 `yunlong-morning-activity`（活动：判断、分叉/汇合、两个结束点）、`yunlong-shopping-sequence`（时序：actor/boundary/control/entity 参与者、自调用、异步与返回）、`yunlong-sms-component`（组件：绿色系统容器、组件、接口实现、数据库）同样来自 `examples/templates.json` 并收入示例册。

项目里程碑入门模板 `project-delivery-milestones` 来自 `examples/templates.json`，用于网页「新建图表」及 CLI `--example milestone`。六张交付卡在单条横向计划轴上下交错，相同责任人保持同色并显示姓名；普通／高／关键优先级分别以圆点／菱形／星形区分。卡片显示交付内容、计划交付日、完成状态与实际日期，实际日期不用于轴上定位。`keyDates` 标注 PI01（与项目启动同日）和封版，检查旗标、辅助虚线和轴上的粗体日期互不遮挡。

设计册中的 `platform-migration-milestones` 用于检查卡片、旗标和时间轴之间的留白，以及 2026-07-20 的三张卡片是否明确指回同一日期。固定基准日也是 2026-07-20：未完成的当日交付不算逾期，较早计划日的阻塞项逾期；完成项不显示进度条，没有实际日不计算偏差。关键时间点 PI03（07-01）早于首个计划日，用于检查时间轴范围是否扩展覆盖；封版（07-15）夹在 07-14 与 07-17 两个落点之间，检查旗标标签与相邻日期标签错开排布。

## 自动验证

在本 SKILL 目录运行：

```bash
npm run build
npm test
npm run demo:verify
# 编辑器交互回归（需要本机 Playwright Chromium）
npm run test:editor
```

- `tests/gallery.test.mjs` 校验场景与生成设计册一致及图表类型覆盖；逐图检查节点、关系、标注及容器数量，普通关系连续正交、用例直线（交叉处允许局部拱桥弧线），SVG 引用有效、可识别图元不重叠、标注互不覆盖且不裁切。跳线必须沿原路由轴线跨越，直接交叉模式不得包含跳线。
- 复杂场景中的节点图都在 4 种模式 × TB/LR 下重复检查；已有 `edge-labels.test.mjs` 进一步验证登录分支归属、共用干线避让和端点基数位置。
- `tests/layout.test.mjs` 验证同级分组按关系分层：开发视图、系统架构、物理部署、Monorepo 与结算组件的整图宽高比不超过 2.2，同级区域互不重叠、成员不越出所属区域；访问渠道位于业务服务之上、存储与异步集成同层，负载均衡在两个可用区之上、对象存储在其下；`regionArrangement: "row"` 仍为单行。另验证节点 / 分组手动尺寸按中心生效，节点不小于自动尺寸、分组不小于成员范围。
- `tests/layout.test.mjs` 以进程视图验证角色、服务器、数据库、组件及队列高度不同时，横向主链仍共用中心线、无多余折点；同时保留分支、自环和反馈关系。
- `tests/edge-routing.test.mjs` 验证 TB/LR 下双线、三线汇入与分叉复用居中端口、保留至少 24px 主干且主干不误画跳线；覆盖边顺序反转、矩形/菱形、16 类非角色图元的原始与缩放轮廓、包顶部连接、用例直线/自环/途经点、双向关系端口隔离及活动/泳道/状态/流程图示例的菱形顶点。
- `tests/usecase-layout.test.mjs` 验证书店、登录认证和多角色交易平台的直线无交叉、无无关用例穿越；同时检查同行 / 同列、角色共用端口、边界外角色、TB/LR、四种模式，以及循环依赖、断开节点、嵌套与空边界。
- 时序验证消息箭头、4 种片段、两个数据库圆柱及任务生命周期；鱼骨在全部 12 个主题下验证递归原因无遗漏。
- HTML 往返验证完整集合、重复图类型和独立设置；4 类复杂图实际导出 SVG/PNG/JPEG/WebP，检查编码、尺寸限制、透明通道与 JPEG 白底。
- `tests/raster-markers.test.mjs` 实际栅格化 7 类箭头 / 菱形，在 8 个方向检查符号位于关系的正确一侧；原生尺寸测试验证 SVG 原始视口与位图向上取整规则，防止浏览器和原生导出产生尺寸偏差。
- `tests/crossings.test.mjs` 验证默认拱桥与直接交叉、斜线交叉、共用端点/干线排除、密集交叉合并、节点/文字避让，以及透明背景下拱桥与下穿线的实际像素间隙；同时检查各图独立设置和 HTML 往返保存。
- `tests/resize.browser.mjs` 在离线 HTML 中拖动选中节点 / 分组的角手柄：对角不动、虚线预览、尺寸写入 `cx/cy/width/height`、后续移动保留尺寸、分组成员不随缩放移动且分组不能缩到成员以内。
- `tests/editor.browser.mjs` 在构建后的离线 HTML 中验证表单检索、全部展开 / 折叠、点击展开与滚动定位、递归原因及草稿删除后的元素身份、拖动画布不误选，以及窄屏下无横向溢出。
- `demo:verify` 使用 CLI 的原生导出入口生成图形 PNG，统一字体配置与缩放规则；把每张图的 SVG、PNG、拼图、`report.json` 与可浏览的 `index.html` 输出到工作区 `temp/uml-demo-evidence/`。可用 `--out-dir` 指定证据目录；发现几何错误时仍保留预览，并以非零状态退出。

自动检查覆盖明确的结构和几何约束，不证明布局达到最佳视觉效果。发布前查看拼图，并打开复杂时序、跨泳道、用例、嵌套区域、项目里程碑和标注密集图的完整 SVG，检查文字可读性、关系归属、交叉与留白。
