# AI 伴学文件知识库实施方案

> 历史方案。以下本地 EXE、初始化与启停示例已由[单程序多知识库](AI伴学单程序多知识库实施方案.md)替代。目录与归档以[全专题总结树实施方案](AI伴学全专题总结树实施方案.md)为准。

## 实施前约定

- 以 `ai-study-src` 为准。原实现集中读写 `data/study.json`，改为项目 EXE 旁的 `knowledge/`，专题、节点和总结各自独立存储。旧数据只读迁移，保留原文件。
- 保留目录、图谱、学习进度和 CLI。取消问答与原资料文档入口，改为 `summaries`，每篇有 `topicId/nodeId/sessionId/title/content/tags` 和记录时间。同一 Agent 会话复用 `sessionId`，可写多篇总结。
- 网页按会话组织总结，可按本地更新日期过滤和多种顺序排列。同步替换网页及 EXE 图标。
- 采用本机后端托管内嵌网页，双击无控制台启动并打开默认浏览器，`serve` 仅输出本机地址。按追加需求用 `--desktop` 选用桌面端；默认 `127.0.0.1:47863`，支持 `--port` 和按项目停止。
- 更新示例、技能和项目约定，构建 Windows x64 EXE，安装至用户全局技能目录，提交推送后通过仓库工作流发布。

## 实施结果

本说明取代此前方案中的存储、资料导入和启动方式。保留目录和图谱，新版不再提供原问答与资料导入页。

### 创建与升级

在 PowerShell 中使用全局技能创建知识库。需要带 5 篇示例总结时，在 `init` 命令末尾加 `--demo`。

```powershell
$skill = "$HOME\.agents\skills\ai-study"
& "$skill\bin\ai-study.exe" init "D:\学习\后端" | Out-Host
$exe = "D:\学习\后端\ai-study.exe"
& $exe state | Out-Host
```

在学习项目 `AGENTS.md` 中写 `ai-study 知识库根路径：D:\学习\后端` 即可。路径指向包含 EXE 的目录，不是其下的 `knowledge`。全局安装不会替换已有学习项目里的 EXE。

旧项目先关闭旧程序、备份目录，再用新版 `bin/ai-study.exe` 替换项目中的同名程序，勿重新 `init`。首次读取把旧问答转成总结，按原创建日期归入 `legacy-YYYY-MM-DD`，不推断真实会话。旧 `data/study.json` 和资料文本保留，不再同步。`knowledge/.format` 标识已迁移，备份知识库时应包含它。

### 启停

以下启动方式三选一，默认仅监听 `127.0.0.1:47863`。若端口被占用，用同一个自定义端口启动和停止。关闭网页不会停止进程；关闭桌面窗口会停止该实例。

```powershell
Start-Process $exe                              # 浏览器
Start-Process $exe -ArgumentList '--desktop'    # WebView2 桌面端
Start-Process $exe -ArgumentList 'serve'        # 后台运行，手动访问 http://127.0.0.1:47863
& $exe stop | Out-Host

Start-Process $exe -ArgumentList 'serve','--port','47864'
& $exe stop --port 47864 | Out-Host
```

停止命令仅针对当前知识库和端口，使用运行时生成的 `knowledge/.server-<端口>` 核实实例。不要分享该文件。`state`、`apply`、`search` 无需启动服务。

### 总结文档

每个专题的 `knowledge/<topicId>/` 下有 `topic.json`、`nodes/<id>.json` 和 `summaries/<id>.json`。CLI 和网页使用相同的存储逻辑，逐文件替换，不保证进程中断时多文件操作整体原子。

同一 Agent 对话复用一个 `sessionId`，不同知识点分别成篇。可按节点、关键词和本地更新日期范围筛选，按更新时间或创建时间正逆序、标题升序排列。先排序再分组，每组首篇决定会话顺序。

### 构建与安装

仓库根执行 `node ai-study-src/build.mjs --install`。只同步技能说明、许可和两份 EXE，不复制演示知识库。项目 `AGENTS.md` 已列为更新后的必做步骤。
