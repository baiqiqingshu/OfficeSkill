# Obscura MCP 浏览器执行层

默认每会话独立进程。参见 [安装说明](install.md) 和 [项目与环境](项目与环境.md)。

## 编写、等待与失败定位

1. 从 Vue 源码、需求和 analyze 的 ID 线索确认真实控件。使用唯一稳定 ID，动态列表可用 `#order-row-${order_id}`。给能力有限的模型提供当前阶段的源码、ID 清单和动作格式。
2. 改写 [前端示例](../assets/browser-suite.json)，一次提交明确的动作批次。按“填写 → 提交并验证 → 后续操作”分业务阶段，每阶段断言业务结果；多个 browser 步骤复用页面。
3. 先 validate，再 run。结构检查不连接服务，不验证 ID 存在、鉴权或业务预期。模型无需拼 MCP 报文、反复读取整页 DOM 或维护易失效节点 ref。
4. 失败时读取对应 case/step 的 failed_action.index（从 1 起）、last_state 和限量结构快照，再回查源码及业务结果，不盲重跑已经提交的业务。

动作预算 timeout_ms 默认 10000（1–300000ms），动作可单独覆盖；整个 browser 步骤含首次连接预算 step_timeout_ms 默认 60000（1–600000ms）。失败快照另有最多 1 秒，关闭自有 MCP 会话最多 3 秒。取消客户端等待不代表服务端撤销动作。

原生 MCP 先只读检查唯一性、DOM 可见、启用、可编辑及选项存在等前置；未就绪时用服务端脚本等待（obscura 的 browser_wait_for_function），再调用原生交互工具一次。obscura 的 check/scroll 无对应工具，由共享 DOM helper 原子完成前置复查、一次派发与结果核对。文本和值在页面内比较。

连接核验 tools/list 能力。obscura 是单浏览器服务，隔离来自自动拉起或自启动的独立进程，结束时 browser_close 关闭全部标签页，不停止外部服务进程。goto 等待 DOMContentLoaded，检查 HTTP 状态（obscura 经 browser_network_requests 的主文档记录）、加载超时和最终前端 origin；缺少可验证 HTTP 状态报错。随后仍等待具体业务控件/文本，不以 networkidle 替代业务断言。

重复 ID、错误控件类型及不支持的操作立即失败。点击/输入异常或超时后停止当前批次，该 case 后续步骤跳过；其它 case 与 teardown 遵循 suite 规则。MCP 传输失败后会话标为不确定，拒绝后续浏览器动作，不重连重放。先查 HTTP/数据库核对结果，再决定恢复方式。

报告保留动作类型、序号、selector、耗时和 engine。失败快照最多 20 个结构节点；显式 snapshot 默认 30、上限 80，可限定 ID 子树。省略正文、输入值、HTML、cookie/storage 和原生工具回显。

## 交互边界

动作字段见 [用例格式](suite-format.md)。当前支持顶层普通 DOM；iframe、Shadow DOM、文件上传、拖拽和原生弹窗需要额外适配。Vue 自定义下拉按 ID 点击展开按钮/选项，并断言应用绑定结果。select 数组通过共享 DOM helper 多选，原生 selectOption 仅接受单值。

原生 press 使用官方工具，Enter 可能触发表单默认行为。不承诺完整硬件输入或 isTrusted。优先点击明确提交按钮并检查业务结果。

suite scroll.x/y 为增量，由共享 DOM helper 按增量滚动并核对。偏移不变明确失败；移动也不证明视觉、虚拟列表、IntersectionObserver 或无限滚动正确。
