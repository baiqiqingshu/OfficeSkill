# AI 伴学后台启动说明实施方案

> 历史方案，已由《AI伴学独立后台启动实施方案》取代。`Start-Process` 不能保证进程在 Agent 清理子进程后存活。现在使用 `& $exe --root $root start --port $port | Out-Host`。

## 背景

`.agents/skills/ai-study/SKILL.md`「启动与停止」中无窗口实例写作 `& $exe --root $root serve --port 47865 | Out-Host`，属前台调用：服务进程占用当前 PowerShell 会话，Agent 会话或终端关闭时程序被一并杀掉。浏览器和桌面两种启动方式已是 `Start-Process` 后台脱离会话，需要对齐 serve 并明确"一律后台启动"。

## 实施约定

- SKILL.md 明确要求所有启动方式都用 `Start-Process` 后台拉起，服务脱离会话独立存活；禁止 `&` 前台运行 `serve`。
- `serve` 改为 `Start-Process -FilePath $exe -ArgumentList ('--root "{0}" serve --port 47865' -f $root)`，访问地址即 `http://127.0.0.1:47865`，不再需要读取其标准输出。
- 停止说明去掉"serve 占用终端另开窗口"的表述，改为任意会话设好 `$exe`、`$root` 后即可执行 `stop`。
- 仅改文档不动程序；改完在仓库根执行 `node ai-study-src/build.mjs --install` 同步 SKILL.md 到 `~/.agents/skills/ai-study/`。

## 实施结果

SKILL.md「启动与停止」已更新：三种启动方式统一 `Start-Process` 后台拉起，新增"一律后台启动、禁止 `&` 前台运行 `serve`"的明确要求；serve 示例改为 `Start-Process … serve --port 47865`，访问地址写为 `http://127.0.0.1:47865`；停止说明改为任意会话执行。已 `node ai-study-src/build.mjs --install` 同步，两处 SKILL.md SHA256 一致，程序行为未变（exe 重编译内容不变）。
