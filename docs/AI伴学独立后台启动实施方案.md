# AI 伴学独立后台启动实施方案

## 计划

原先用 `Start-Process` 启动，父命令返回不代表进程脱离 Agent 管理的进程树。提供 `ai-study.exe --root DIR start --port N`，PowerShell 或 CMD 都可调用。

- 将 PowerShell 启动脚本嵌入 EXE，使用本机 Windows CIM 创建无窗口的 `serve`，不保留终端，不打开浏览器，不注册开机任务。安装清单不变。
- 核对本库实例标识，重复调用复用同库服务，端口被其他服务占用时报告冲突，不停止其他程序。
- 临时库验证发起进程退出后访问、无窗口、重复启动和停止。同步安装后按项目配置恢复服务。

## 实施结果

`start-background.ps1` 编译进 Windows EXE，由短时隐藏的 PowerShell 调用本机 `Win32_Process.Create`。只让无窗口的 `serve` 持续运行，不安装系统服务或计划任务。正常登录期间可以关闭 Agent；注销、系统重启后需重新启动。系统禁用 CIM 时会报告失败。

```powershell
$exe = "$HOME\.agents\skills\ai-study\bin\ai-study.exe"
$root = 'D:\学习\后端 示例'
& $exe --root $root start --port 47863 | Out-Host
if ($LASTEXITCODE) { throw '启动失败' }
# 不再使用时再执行：
# & $exe --root $root stop --port 47863 | Out-Host
```

新命令不会接管已有进程。旧方式启动的服务需要先正常停止后再启动。临时库验证同库复用、跨库拒绝、正常停止均通过。安装后另开 PowerShell 确认发起进程已退出，服务父进程为 `WmiPrvSE`，主窗口句柄为 0，`/api/state` 响应 200。
