# AI 伴学实施方案

> 以下记录首版网页原型，供追溯。当前安装、启动、资料路径和构建步骤以 [桌面版实施方案](AI伴学桌面版实施方案.md) 为准。双击项目 EXE 已改为独立桌面窗口，旧项目无需重新初始化。

目标：手动触发 `ai-study`，由当前 Agent 教学，本机 Windows 单文件程序负责留存、检索与复习，不绑定模型或密钥。独立学习目录，数据默认不入 Git。

## 实施顺序与接口约定

1. `ai-study-src` Go package main，内嵌 `web/` 和 `demo.json`。`ai-study.exe init DIR [--demo]` 复制自身并初始化 `data/study.json` 与 `knowledge/`，禁止覆盖已有项目。项目 EXE 无参数启动回环网站，`serve` 不开浏览器；`state` 输出 JSON，`apply` 从标准输入接受一次变更，`search 关键词` 检索。所有命令按 EXE 所在目录定位。跨进程串行更新。
2. `GET /api/state` 返回 `{topics,nodes,qas,docs}` 四个数组。记录均有字符串 `id,createdAt,updatedAt`（RFC3339）。专题 `title,description`；节点 `topicId,parentId,title,notes,status`（根 parentId 空串，status 为 new/learning/mastered）；问答 `topicId,nodeId,question,answer,tags`（tags 字符串数组）；资料 `topicId,nodeId,title,source`。节点可选关联，问答驱动未学转学习中，掌握手动确认。
3. `POST /api/apply` application/json `{kind:"topic|node|qa|doc",op:"save|delete",item:{...}}`，save 传完整对象，无 id 新增；delete 传 id。资料只支持删除。`POST /api/import` multipart 字段 topicId,nodeId,title 和 file 或 url。变更成功均返回完整 state，错误非 2xx `{error:"..."}`。`GET /api/doc?id=...` 返回 `{text}`。`GET /api/search?topicId=...&q=...` 返回 `[{id,title,snippet}]`（资料）。无嵌入，按文本关键词检索，面向个人小型资料库。
4. 中文本地网页以专题知识树、节点阅读区、问答历史、资料检索为核心。复制上下文回 Agent，学习后通过 CLI 归档。提供 Spring Boot 源码导读示例。
5. 发布到 `.agents/skills/ai-study/bin/ai-study.exe`，接入仓库全量技能包。仅做构建及临时项目冒烟，不增加测试代码。

## 首版使用

在仓库根目录或解压后的安装根目录用 PowerShell 运行：

```powershell
& ".\.agents\skills\ai-study\bin\ai-study.exe" init "D:\学习\SpringBoot" --demo
& "D:\学习\SpringBoot\ai-study.exe"
```

新建空项目时去掉 `--demo`，目标必须是新目录或空目录。之后双击项目内的 EXE 即可，控制台显示随机的本机地址，关闭控制台即停止网站。只在本机访问，不需要数据库或常驻后台。示例是 Spring Boot 启动、自动配置等源码阅读笔记，不含整个源码仓库。

1. 在学习目录中手动选择 `ai-study` 技能或使用客户端支持的 `/skill:ai-study`。例如：“从启动流程开始，先问我 Runner 和就绪事件的顺序，答完帮我记录易错点。”网页本身不调用 AI。
2. 选中知识节点，阅读笔记、关联资料和历史问答。复制节点或单条问答的续学提示，交给启用了技能的 Agent；如果不在项目目录，再附学习目录路径。提示包含私人笔记和问答，粘贴前检查内容。
3. Agent 调用项目 EXE 保存有价值的问答后，点击网页“刷新本地记录”。关联问答会把未学节点推进到学习中，不根据次数推断已掌握。可编辑创建时间、标签、问题、回答、关联专题和节点，最后更新时间由程序维护。
4. 调整树结构时修改上级节点。删除专题或节点前，先处理引用它的问答、资料和子节点，不级联删除。删除资料会移除对应正文。

## 存储与限制

- `data/study.json` 是结构化记录，`knowledge/<id>.txt` 是抽取后的正文。保留原文件请自行另存。停止程序后将两者一起备份；项目生成的 `.gitignore` 忽略全部内容，建议放在仓库外。不要提交私人学习数据。升级时关闭程序，备份后只替换项目 EXE，不要重新初始化。
- 无向量库或嵌入模型。检索按标题、正文做不区分大小写的连续子串匹配，返回首处命中附近的摘录。每次扫描资料，适合个人小库；问答在历史页单独筛选。
- 文件上限 32 MiB，支持 UTF-8 TXT/Markdown、HTML 和带文字层的 PDF（最多 3000 页，提取正文不超过 16 MiB）。扫描版先 OCR，复杂排版及部分字体可能导致提取不完整。
- 网址仅支持公网 HTTP(S)，15 秒、8 MiB、最多五次重定向；不使用浏览器登录态，不执行网页脚本。动态页面可另存为文本导入。
- CLI 和网页共享项目文件锁。更新时传上次读取的 `updatedAt` 可检测并发修改；发生冲突请刷新后合并。每次 `apply` 只提交一个对象，具体示例见 [技能说明](../.agents/skills/ai-study/SKILL.md)。

## 构建与交付

Windows x64、Go 1.26，在仓库根目录的 Git Bash 执行：

```bash
CGO_ENABLED=0 go -C ai-study-src build -trimpath -buildvcs=false -ldflags="-s -w" -o ../.agents/skills/ai-study/bin/ai-study.exe .
```

网页和示例在编译时嵌入。修改源码、网页或示例后需重建并提交 EXE。统一发布工作流打包已提交的技能目录，不在 CI 重新编译。用户只需安装包内的 `.agents/skills/ai-study/`。
