# AI 伴学单程序多知识库实施方案

## 实施计划

1. 技能只分发 `bin/ai-study.exe`。`init DIR [--demo]` 只建数据目录，不复制 EXE；旧库直接复用，不自动清理已有项目文件。
2. 通过 `--root DIR` 指定包含 `knowledge/` 的根目录。浏览器、无面板服务、桌面窗口、停止、查询和修改统一按此目录定位。缺少路径时提示用法，不回退到程序所在目录。
3. 以 `--port` 区分实例，默认 `127.0.0.1:47863`，不同进程用不同端口。桌面窗口的标题和缓存区分实例；关闭或停止一份不影响其他实例。
4. Markdown 附件、读写锁和停服标识均跟随知识库根路径。更新技能和安装说明，并用隔离的临时库验证并行读写与启停。

## 实施结果与用法

安装清单为 `bin/ai-study.exe`、`SKILL.md` 和 `THIRD_PARTY_NOTICES.txt`。新建知识库只有数据和防误提交的 `.gitignore`，不要求目录名为 `demo`。启动前在项目 `AGENTS.md` 中记录库根目录与预留端口即可，例如 `ai-study：根目录 D:\学习\后端 示例，端口 47864`。按项目使用独立空闲端口。

```powershell
$exe = "$HOME\.agents\skills\ai-study\bin\ai-study.exe"
$a = 'D:\学习\后端 示例'
$b = 'D:\学习\数据库'

# 仅首次新建时执行；已有知识库跳过
& $exe init $a --demo | Out-Host
& $exe init $b | Out-Host

# 两个独立桌面窗口
Start-Process $exe -ArgumentList ('--root "{0}" --desktop --port 47864' -f $a)
Start-Process $exe -ArgumentList ('--root "{0}" --desktop --port 47865' -f $b)

# 另开一个无面板网页实例；访问 http://127.0.0.1:47866
Start-Process $exe -ArgumentList ('--root "{0}" serve --port 47866' -f $a)
& $exe --root $a state | Out-Host
& $exe --root $a search --topic boot32 "SpringApplication" | Out-Host

# 按需单独停止；桌面窗口也可以直接关闭
& $exe --root $a stop --port 47866 | Out-Host
& $exe --root $a stop --port 47864 | Out-Host
& $exe --root $b stop --port 47865 | Out-Host
```

省略启动模式将打开默认浏览器，关闭浏览器标签不等于停止服务。窗口或网页标题显示目录名及端口。桌面模式需要 WebView2 Runtime，各实例的缓存按路径和端口区分。同一根目录的多个实例共享该库数据，不同根目录不共享数据。所有启动方式一律用 `Start-Process` 后台拉起，服务脱离 PowerShell 会话独立存活；不要用 `&` 前台运行 `serve`，会话关闭会终止服务。

旧版迁移时先按旧方式停止原实例，改用技能内的程序启动，`--root` 指向原来包含 `knowledge/` 的目录。无需移动或重建数据。后续更新只更新技能程序，使用同一个待替换程序的实例应先正常退出。

新版新建库使用标题目录和 Markdown 文档。已有 v1、v2 库仍可原样读写。如需切换为 v3，先停止该库的所有实例，再执行 `& $exe --root $a migrate | Out-Host`，核对返回的备份路径。迁移不对已有库执行 `init`。详见《AI伴学Markdown知识库存储实施方案》。
