# UCD Studio 离线交互与企业组件实施方案

## 实施前设计

目标是让内网用户在一份可编辑 HTML 中演示数据管理、配置、网站和工程监控流程。保留静态 SVG/PNG 输出，不引入服务端、CDN、脚本表达式或真实业务请求。

1. 设计态维护源数据和撤销栈；预览态隔离当前画板、浮层与 Tab 状态，退出还原。属性面板配置声明式点击动作，按画板 ID 或板内图层 ID 引用。
2. Python 校验协议，模板覆盖与自由图层使用同一格式。旧配置不要求补字段；保存 HTML 保留配置，不固化演示状态。
3. 本地组件目录支持名称、类型、场景关键词检索。用可编辑图层组合企业组件，复用现有布局和导出路径。
4. 沿用主题和稳定图层 ID，优化导航、表格、表单、图表与浮层层次。参考 DawnUI 的分类和操作反馈，不打包第三方素材或代码。
5. 更新工作区示例和技能说明，独立走查跨板跳转、浮层、Tab、检索、保存和静态导出，不新增测试代码。推送 master 后核对仓库自动发布结果。

## 交付与操作路径

下载完整技能包后，在本机双击 HTML。旧 HTML 自带旧版编辑器；需要新功能时，用新版 `ucd.py canvas --html 旧稿.html --out 新稿.html` 生成副本，不覆盖原稿。

| 入口 | 切到「预览」后操作 |
| --- | --- |
| [采购审批](../.agents/skills/ucd-studio/demo/index.html) | 首行「查看申请」→「审批记录」→「审批」→首行「审批」→「通过审批」返回列表。侧栏「审批指派」→「指派审批人」演示抽屉。 |
| [工程监测](../.agents/skills/ucd-studio/demo/engineering.html) | 查看青溪大桥挠度、位移和事件记录，进入设备台账和采集配置，打开下发确认框；从侧栏切到网站首页。 |

点击「返回设计」后单选图层，在属性栏「点击交互」中添加动作。预览以当前设计画板为起点，支持返回、重置和直接选板。Esc 先关浮层，再退出预览。审批、配置下发只是点击演示，不会更新台账或发出请求。

## 声明式协议

节点使用 `events` 数组，触发器为 `on: "click"`。模板生成层通过 `overrides` 指定。例如列表主按钮进入新建页：

```json
{"overrides":{"action":{"events":[{"on":"click","action":"navigate","target":"create"}]}}}
```

- `navigate` 指向画板 ID，`back` 不带目标。`open`、`close` 指向同板弹窗或抽屉。被 `open` 引用的浮层在预览时初始隐藏。
- `setTab` 指向同板标签层，`index` 从 0 开始。标签可直接点击；在内容节点上写 `visibleWhen: {"target":"detail-tabs","index":1}` 即可与第二项联动。
- `part` 可选，省略时匹配整层。侧栏菜单从 1 开始，标签从 0 开始；表格按行从 0 计入表头。确认按钮是 2，取消按钮是 3。多个动作按声明顺序处理，跳转或返回应放最后。
- 预览独立维护历史和显隐状态。保存 HTML 保留可编辑数据及规则，SVG/PNG 是设计画板的静态快照，不是预览会话截图。

## 离线组件与样式

[本地注册表](../.agents/skills/ucd-studio/assets/canvas-components.js)包含 29 个原生组件和 10 个企业组合。浏览器与 Python 共用目录，按中英文名称、类型、场景、分组和关键词检索。从仓库根运行：

```text
python .agents/skills/ucd-studio/scripts/ucd.py components --group enterprise
python .agents/skills/ucd-studio/scripts/ucd.py components 工程监测 trend
python .agents/skills/ucd-studio/scripts/ucd.py components --key sensor-monitor
```

浏览器插入时自动分配 ID。直接取命令返回的 `node` 编写 JSON 时，需递归补齐板内唯一 ID。组合包括数据台账、批量导入、参数设置、阈值规则、顶部导航、帮助目录、测点趋势、施工进度、审计日志、告警处置。

列表、仪表盘、表单、详情共用 SVG 渲染器。更新导航和操作图标、表格数字对齐、状态徽章、指标卡、图表和表单层次，保留原有主题键及模板层 ID。详见[技能配置示例](../.agents/skills/ucd-studio/SKILL.md)。

## 走查记录

独立浏览器走查覆盖采购审批主路径、抽屉、返回设计、搜索插入和属性配置；工程门户在 1440×900 与 390×844 下检查。窄屏适配窗口会缩小整板，查看图表细节可在设计态切到 100%。命令行检查覆盖 8 份示例的 15 个画板和 39 个组件原型的 SVG 导出。

在 Edge 将「新建申请」的跳转目标从 `create` 改为 `detail`，保存 HTML 后重新打开副本，事件 JSON 与属性面板均保留新目标。现有 9 项回归检查通过。
