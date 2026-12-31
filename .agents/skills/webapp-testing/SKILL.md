---
name: webapp-testing
description: Write Spring Boot JUnit Jupiter/Mockito and Vue Vitest unit tests, build project-owned functional suites, validate requirements and staged changes with HTTP, SQL and bundled Obscura MCP, and export portable regression bundles.
---

# Web 项目功能验证

以运行中的 Spring Boot + Vue 服务验证完整业务行为。优先通过真实业务接口串联创建、操作、查询，使用浏览器和数据库断言补足证据。模型负责读源码、理解需求和编写用例；脚本执行已明确的步骤。

`SKILL_DIR` 为本文件所在目录。命令在任意目录执行，路径带空格时加引号。Python 3.10+；首次执行或缺依赖时读 [安装与连接](references/install.md)。

浏览器仅使用内置 Obscura 原生 HTTP MCP。Windows x86_64 默认按会话自动分配独立回环端口，运行结束关闭。HTTP、SQLite 和 MCP 客户端只需 Python 标准库。

## 按请求选择工作

- **编写单元测试**：先读 [单元测试](references/单元测试.md)，Spring Boot 用 JUnit Jupiter + Mockito，Vue 3 用 Vitest + Vue Test Utils。按目标项目已有约定落库。`unit-init` 只生成待补齐的失败骨架，必须完成业务断言并运行或说明阻塞。
- **项目归档和环境隔离**：先读 [项目与环境](references/项目与环境.md)。默认将功能用例放在业务仓库 `tests/functional/`，新项目执行 `init --project APP`；已有用例增量维护，不覆盖。测试凭据、日志、报告、本机配置不提交。
- **免复用登录态 / mock 登录**：读 [测试身份接入](references/测试身份接入.md)。按目标后端的认证链接入测试专用签发和用户解析；`auth.mode: mock` 在业务步骤前自动换取短期 token 并核对身份。不得关闭业务鉴权或把测试模块打进生产包。
- **项目测试数据工厂**：读 [数据工厂](references/数据工厂.md)，优先复用业务仓库 `tests/functional/fixtures/*.json`。根据真实创建、返回、回收契约补齐项目工厂，随用例一起纳入版本管理。公共基础数据只读，每例独立创建可变数据；不把工厂生成的真实记录入库。

- **总结项目**：运行 `analyze` 收集有界源码线索，然后回读相关文档、Controller/Service、实体、Vue 页面、配置与迁移，填写输出目录中的业务知识、约束、实体关系和启动方式。扫描结果只是线索，不能把“待 agent 补充”当作已完成的分析。见 [项目上下文与用例生成](references/authoring.md)。
- **传入用例**：保留用户用例 ID、操作与预期，映射为 suite JSON 的 HTTP、browser、SQL 步骤；不擅自弱化断言。
- **需求或暂存区验证**：先收集需求/`git diff --cached`，再依据目标源码补充功能用例，覆盖正常、权限、失败、边界与数据库结果。需求变化而未实现的行为应报告差距。见 [编写指南](references/authoring.md)。
- **补充后端用例**：从需求梳理业务前置、多个真实接口调用、状态变更、失败响应、事务和数据库断言，输出用例包；没有运行环境时仍完成可审阅的用例。
- **运行或导出**：读 [运行配置](references/services.md) 和 [用例格式](references/suite-format.md)，检查操作及数据范围，启动实际服务或连接既有服务，再运行统一 Python 入口；按需导出独立目录。
- **前端复杂/长用例**：读 [浏览器执行层](references/browser-control.md)，将已知业务流程写为 JSON 动作批次，一次交给脚本执行。使用内置点击、输入、选择、勾选、键盘、滚动、等待和断言；模型不逐条拼 MCP 或反复回读整页 DOM。

```text
python SKILL_DIR/scripts/webtest.py analyze --project APP --output APP/docs/testing-context --requirements requirements.md --staged
python SKILL_DIR/scripts/webtest.py init --project APP
python SKILL_DIR/scripts/webtest.py validate --suite APP/tests/functional/suite.json
python SKILL_DIR/scripts/webtest.py run --suite APP/tests/functional/suite.json --env qa
python SKILL_DIR/scripts/webtest.py export --suite APP/tests/functional/suite.json --output delivery/feature-cases
python delivery/feature-cases/run.py --frontend-url http://HOST:5173
```

## 执行约定

1. 先确认目标是用户指定的开发/测试环境；按现有授权执行业务写操作。优先通过外部业务接口准备数据，不 mock Service/Repository，不以 HTTP 200 替代业务断言。数据库预处理/清理应有测试标记或精确主键约束，不清空库表。
2. 保持鉴权。优先由测试身份助手或 CI 注入环境专属短期令牌，不要求用户粘贴，不读取或复用个人浏览器会话。缺凭据先完成可审阅用例，说明缺少的配置名。
3. 浏览器以稳定且唯一的 DOM `id` 定位输入框和按钮。缺失时列出所需控件及拟加 ID，取得用户同意后补充；本会话已授权则直接实施。Vue 组件应核实 ID 确实落在可交互 DOM 上，列表行加入稳定业务键以避免重复。
4. 前后端实际运行并保留，告知用户访问 URL、业务数据标记和日志/报告路径，方便观察执行效果。只停止本工具启动的进程；用户要求关闭或显式配置清理时再停止。
5. 默认通过 obscura 原生 MCP 执行业务交互；自动拉起的进程仅绑定回环地址、随运行结束终止。`assert_visible` 仅检查 DOM 可见语义，不能证明视觉正确性；不承诺像素/截图验收，也不默默改用 Chromium 或其它后端。工具能力或控件不兼容时保留错误证据并说明受阻范围。
6. 用例、预处理 SQL、执行动作和断言放在项目内；运行报告放在忽略目录 .webtest/runs 下。交付说明覆盖执行命令、环境变量、未运行项与缺口；凭据不写入 suite、文档、Git 或执行报告。导出前审查业务数据与 SQL 中的敏感值。
7. 浏览器先等待唯一控件满足 DOM 可见、启用、可编辑等前置，再派发动作；只重试未派发动作的就绪检查与读取。点击/输入已发出后发生断连或超时，不自动重放；先用业务接口/数据库核对结果，再决定如何恢复。长流程按业务阶段拆成多个 browser 步骤，每阶段用可观察业务状态收尾，页面会话保持复用。

内置 [完整业务链示例](assets/example-suite/suite.json) 同时展示 API、DOM、DB 断言；[纯 HTTP 示例](assets/http-suite.json) 可作为无需浏览器/数据库的起点。它们是需按目标项目改写的示范，不代表目标业务已经被验证。

[前端分阶段示例](assets/browser-suite.json) 展示无需模型逐动作参与的表单提交与结果验证；执行前替换页面路径、控件 ID 和预期。
