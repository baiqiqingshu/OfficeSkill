# AI 伴学桌面版实施方案

以 `project-board-src/runtime` 和 `ai-study-src` 现有代码为依据，保留手动技能入口和本地数据协议。

1. Windows x64 使用 Go + WebView2 原生宿主，内嵌现有界面，无参数双击进入桌面窗口，窗口关闭时停止本地服务。保留 CLI、显式 `serve`；应用图标用看板 `cmd/iconpatch` 处理。
2. 使用新绘制的墨绿、金色书页图标统一 EXE、窗口与应用品牌。WebView2 缓存在用户本地缓存目录，不放进知识库。
3. 仍用一个 `data/study.json` 管理多个专题。新资料按 `knowledge/<topicId>/<docId>.txt` 分目录，兼容读取旧版平铺资料。界面按专题浏览、检索、读取；Agent 使用 `search --topic ID 关键词`。保留旧 CLI 全库查询兼容性。
4. 交付 `.agents/skills/ai-study/demo/`，包含可直接启动的 EXE、示例状态和 Spring Boot 专题正文。同步更新技能指引、构建方式和发布包。
5. 由独立代理在临时副本检查桌面窗口、知识库隔离、旧项目读取和命令行。仅做冒烟，不提交测试代码。

## 使用与升级

- 演示：双击 `.agents/skills/ai-study/demo/ai-study.exe`。需要 Windows x64 和 Microsoft Edge WebView2 Runtime。示例项目可写，编辑会保存在示例目录；个人记录请另建项目。
- 新建：在技能目录用 PowerShell 执行 `.\bin\ai-study.exe init "D:\学习\我的项目" --demo | Out-Host`。去掉 `--demo` 可创建空项目。目标须为新目录或空目录。启动时双击项目中的 EXE，不是初始化工具目录中的 EXE。
- 升级：关闭旧程序并备份整个项目，仅用新版 `bin/ai-study.exe` 替换项目 EXE。不要重新初始化。旧正文原地保留，新资料进入专题目录。备份时同时保留 `data/`、`knowledge/`。不建议将个人学习项目纳入 Git。
- 通过左侧“新建专题”添加专题，用下拉框切换。知识树、进度、问答与资料按专题展示，导入前会显示目标专题。专题是内容分组，不是权限隔离：`state` 仍返回全项目记录。
- Agent 定位项目后用 `state` 确认专题 ID，再用 `search --topic boot32 SpringApplication` 检索。PowerShell 调用 GUI 程序时使用 `| Out-Host` 等待输出，或 `| Out-String | ConvertFrom-Json` 接收 JSON。显式 `serve` 可单独运行本机网站，无需打开桌面窗口。

## 交付与检查

Windows 上安装 Go 1.26 和 Node.js，在仓库根执行 `node ai-study-src/build.mjs`，生成 `bin` 和 `demo` 两份相同的桌面 EXE。脚本只替换程序，不覆盖演示数据。图标源为 `ai-study-src/web/icon.svg`，修改后需同步导出 512 像素的 `icon.png`。更新示例时同步维护 `ai-study-src/demo.json`、`ai-study-src/demo/` 和技能内示例项目，避免提交个人记录。

临时副本已验证桌面窗口启动、WebView2 子进程退出、图标提取、PowerShell JSON 输出、第二专题建库、同关键词分专题命中、跨专题正文请求拒绝，以及旧平铺资料的检索与读取。
