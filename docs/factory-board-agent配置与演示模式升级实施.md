# Factory Board Agent 配置与演示模式升级实施

> 实施时间：2026-11-29。代码仍是唯一事实；本文记录本次改动前的方案取舍、实施范围与验收口径。

## 1. 本次问题

1. 管理端“Agent 协作”当前只提供数据行更新提示词与 `/api/agent/datasets/:id/rows` 写入链路，不能指导 agent 修改看板布局、页面、控件、数据列、表格显示格式等配置。
2. 运行时管理接口 `/api/admin/*` 实际已覆盖数据集/列/页面/控件/设置，但 agent 没有面向这些能力的发现入口与提示词。
3. 用户提出是否应让 guide 返回配置数据目录，由 agent 停掉程序后直接修改目录，再调用 exe 刷新。
4. 所有看板控件需要支持“复制为 PNG 图片到剪贴板”。
5. 演示模式存在三类问题：默认定时切页不符合预期；全屏按钮在桌面 WebView2 场景无效；单页内容超过屏幕时被裁剪且无法滚动查看。

## 2. 方案取舍：接口优先，不直接操作数据目录

结论：**运行期配置与数据修改都继续走 HTTP 接口；不推荐也不实施“直接操作数据目录”方案**。

原因：

- 运行后的真实配置不在 `board.json/pages/datasets` 源目录，而是在 `<board>.data/board.db` 的 SQLite 元数据中；exe 内嵌工程只是首次初始化种子。
- SQLite 同时保存数据表、列元数据、页面/控件定义、快照与审计。绕开服务直接改库会跳过校验、快照、审计、查询编译检查和写串行化，容易形成半更新状态。
- 停止程序再改库再重启，对用户和 agent 都更脆弱：需要处理进程占用、WAL/SHM、锁文件、备份一致性、失败恢复；而接口写入是即时生效且自动快照。
- 现有 `/api/admin/*` 已有大部分配置修改实现。本次通过 `/api/agent/config/*` 暴露受控代理入口并在 guide 中说明，避免重复实现一套文件协议。

适用边界：看板工程目录（未打包前的 `board.json/datasets/pages`）仍适用于创建和打包阶段；运行后的实例以接口为准。

## 3. 实施范围

### 3.1 Agent 配置协作

- 新增 `GET /api/agent/config/project`：读取当前完整项目定义（board/datasets/pages），隐藏 `accessToken` 等敏感设置。
- 新增 `/api/agent/config/*` 受控代理入口，覆盖：settings、datasets、columns、pages、widgets、query preview、export-project、apply-spec-upgrade。底层复用现有 admin 逻辑，保留快照、审计、校验、列迁移和危险操作确认参数。
- 扩展 `/api/agent/guide?topic=config`：输出配置协作指南，包含接口清单、操作流程、危险操作约束与示例。
- 管理端“Agent 协作”页新增“复制配置协作提示词”，明确先读取项目、dry-run/预览、向用户确认、再提交；数据提示词保留原链路。
- 明文记录：不要直接修改 `<board>.data/board.db` 或 WAL 文件。

### 3.2 控件复制 PNG

- 在控件统一标题栏操作区增加“复制 PNG”按钮，所有控件继承该能力。
- 使用 `util.js` 内的本地 DOM 转图片实现，不新增第三方截图依赖、不引入任何运行时外链；Canvas/SVG/表格均在同一个控件 DOM 中转换。
- 优先 `navigator.clipboard.write + ClipboardItem` 写入 PNG；不支持或权限失败时降级下载 PNG，并提示用户。
- 截图时隐藏控件操作按钮，避免把按钮拍进图片。

### 3.3 演示模式

- 关闭进入演示时的默认定时切页：进入 `/play` 后默认手动停留；默认不自动切页；即使旧配置已有 `play.duration`，也需用户按 P/点击播放，或使用 URL `?auto=1`/正数 `?interval=`。没有正数时长且未显式 auto 时暂停按钮禁用并显示手动模式；显式 `auto=1` 但未配置 duration 时按 30 秒。
- 清理模板与研发交付示例中的默认 `duration`，让默认示例不自动切页；用户需要轮播时可自行恢复配置。
- 修复全屏：
  - 前端兼容 `requestFullscreen` / `webkitRequestFullscreen`，并处理非 Promise 返回值。
  - Windows WebView2 宿主监听 `fullscreenchange`，进入全屏时去掉窗口边框并铺满屏幕，退出时恢复原窗口样式与位置；浏览器环境仍走原生全屏。
- 自动分段显示超高页面：按栅格行计算页面高度，超过一屏时生成多个虚拟演示页，下一屏通过纵向偏移展示后续内容；优先选择不切断控件的栅格边界。
- 演示页信息区显示逻辑页标题与分段序号；默认手动模式下不启动进度计时。

## 4. 验收口径

1. `node source/scripts/build.mjs` 能完成前端构建、外链扫描、Go 编译、validate 与 pack smoke。
2. `/api/agent/guide?topic=config` 返回配置协作指南；`/api/agent/config/project` 可读取项目定义。
3. 通过 `/api/agent/config/widgets/:id` 修改控件标题/布局后，`/api/agent/config/project` 与浏览端定义可见更新。
4. 控件标题栏有复制 PNG 按钮；支持剪贴板的环境能写入 PNG，不支持时至少下载 PNG 并明确提示。
5. `/play` 默认不自动切页；只有用户手动开始轮播、显式 `?auto=1` 或正数 `?interval=5` 才自动切页。
6. 超高页面在 `/play` 中可被拆成多屏，不再出现内容完全不可见。
7. WebView2/浏览器中点击全屏按钮或按 F，窗口进入/退出全屏；Esc 仍优先退出全屏，非全屏时退出演示。

## 5. 风险控制

- 配置写接口仍沿用本机/令牌、`X-FB-Request`、Origin 校验、JSON 请求体限制。
- 数据列删除、数据集删除等危险操作保持显式 confirm；列修改先支持 preview 报告。
- 每次配置写入自动快照，失败回滚；agent guide 要求先备份或导出工程。
- PNG 复制只读取当前 DOM，不上传网络；剪贴板失败不阻塞看板使用。


## 6. 2026-11-29 追加调整

- 演示控制条中的蓝色条是自动轮播倒计时进度；无正数轮播时长时不会显示。
- 全屏状态下隐藏整条演示工具栏，鼠标移动不再唤出；`Esc` 退出。另支持 `?controls=0` 完全关闭工具栏、`?progress=0` 只关闭倒计时进度条。
- 默认端口从常见的 18080 调整为 28379；已有数据目录中的旧默认端口会在首次启动时一次性自动迁移，显式 `--port` 优先。
