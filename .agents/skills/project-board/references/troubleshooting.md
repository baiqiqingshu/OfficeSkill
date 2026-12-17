# 排障指南（troubleshooting.md）

## 窗口、WebView2 与浏览器

打包后的 exe 默认尝试用 **WebView2** 打开原生桌面窗口，关闭窗口即退出服务。

1. 双击没有窗口：先确认没有杀毒拦截，再查看 exe 旁 `<文件名>.data\logs\` 与 Windows 事件查看器。
2. WebView2 缺失或初始化失败：程序会自动寻找 Edge/Chrome，并用 `--app=<url>` 打开独立应用窗口。
3. Edge/Chrome 也不可用：会尝试系统默认浏览器；若连默认浏览器都无法打开，Windows 上会弹出提示框。可手动访问 `http://127.0.0.1:<端口>`。
4. 完全无桌面/浏览器环境：用 `--no-window` 只启动服务（旧参数 `--no-browser` 仍兼容）；如需其他电脑访问，先在管理端开启局域网访问。
5. 想强制使用浏览器而不是 WebView2：使用 `--browser`。测试浏览器 app 模式可用 `FB_WINDOW_MODE=app`。
6. 窗口内点击外链会交给系统默认浏览器；下载仍走窗口内置下载。

## 杀毒软件/终端管控拦截

现象：双击 exe 无反应、被隔离、提示“未知发布者”或“潜在风险”。

1. 在杀毒提示中选择“允许运行”；Windows SmartScreen 点“更多信息→仍要运行”。
2. 企业环境联系 IT 加白：提供 exe 完整路径与 SHA256（`certutil -hashfile board_xxx.exe SHA256`）。
3. 如需代码签名，**必须在 pack 之后签名**；签名后再 pack 会破坏签名。
4. 自 0.2.0 起运行时 exe 经 UPX 压缩（体积约束所致）。个别杀毒引擎对 UPX
   压缩壳误报率更高：若 exe 在交付前在本机可运行、到客户机被拦截，按第 2 条
   加白即可；加白后行为与未压缩版本完全一致。维护者重新构建时如需规避，
   可跳过 build.mjs 的 UPX 步骤自行分发未压缩 exe（体积约 16MB）。

## Windows 防火墙 / 局域网访问

默认只监听 `127.0.0.1`，其他电脑无法访问属正常设计。开启局域网：

1. 管理端 → 设置 → 开启“局域网访问” → 重启程序；设置页列出本机 IPv4。
2. 首次开启防火墙可能弹窗，选“允许”。无权限时把以下命令发给 IT（管理员 CMD，端口替换为设置页实际端口）：

```bat
netsh advfirewall firewall add rule name="ProjectBoard 28379" dir=in action=allow protocol=TCP localport=28379
```

3. viewer 只读页面不需要令牌；远程管理端/agent 接口需开启“访问令牌”，请求头用 `X-FB-Token`。
4. 仍不通：检查第三方防火墙/EDR、无线 AP 隔离、端口是否被修改。

## 端口与单实例

- 默认端口来自 `board.json.settings.port`（通常 28379），被占用时自动尝试 +1…+20；实际端口写入 `<数据目录>\lock.json`。
- 旧版本默认 18080 自动迁移：已有数据目录首次用新版本启动时，如果未显式 `--port` 且设置仍是旧默认 18080，会一次性迁移到 28379；迁移后用户再手工改回 18080 会被尊重。
- 查看占用：`netstat -ano | findstr :28379`，按 PID 在任务管理器查进程。
- 若 `lock.json` 指向同一 boardId 且 `/api/health` 正常，新实例只打开窗口连接已有服务，不会再起第二个服务。
- 想固定端口：在管理端设置中修改 `port`，避开常用端口。

## WPS 与 Office

- 模板只用基础数据验证；WPS 旧版若下拉失效，不影响导入（服务端全量校验）。
- 隐藏表 `_lists`/`_meta` 与隐藏列 `_rid` 请勿删除或改值。
- “快速编辑”用系统默认关联程序打开：若默认是 WPS 也正常。修改后必须 Ctrl+S；公式需要 Excel/WPS 保存出缓存值。
- 检测到 `~$`/`.~` 锁文件只表示 Excel/WPS 仍打开文件；不要求必须关闭，但文件必须能被读取且已保存最新内容。

## 旧版浏览器

- 最低版本：Chromium Edge 79+ / Chrome 80+ / Firefox 78+。
- IE 内核或 EdgeHTML 旧版会显示静态提示页；请安装新版 Edge（离线安装包可断网部署）。
- 页面白屏但版本足够：检查是否禁用 JavaScript，或企业浏览器策略拦截本地页面。

## 数据目录不可写

现象：启动提示无法创建数据目录（exe 放在 `Program Files`、只读网盘等）。

- 程序会回退到 `%LOCALAPPDATA%\ProjectBoard\<boardId>\`；数据不会丢，但建议把 exe 移到普通目录便于备份。
- 也可用 `project_board.exe serve --data-dir D:\data\my-board` 指定。
- “数据目录属于另一个看板”表示 exe 与 `.data` 不配套，恢复同名文件或清理旧数据目录。

## PowerShell 中文输出

- `bin\project_board.exe` 是 console 程序，直接执行和 `--json` 输出应为 UTF-8；管道/重定向时会写一次 UTF-8 BOM，但注意：Windows PowerShell 5.1 捕获 native 输出时仍按 OEM/ANSI 解码（BOM 不影响该解码），中文在 5.1 管道中会乱码，可用 PowerShell 7 (pwsh)、cmd 或 bash，或在脚本开头执行 `$OutputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8`。
- 打包产物是 GUI 程序。PowerShell 管道中读取输出建议 `& .\board_xxx.exe version | Out-String`；更简单是使用 `bin\project_board.exe` 或 cmd。

## 透明加密环境无法读取文件

现象：文件在 Office/WPS/记事本中打开内容正常，但 `validate` 报 JSON 格式错误（如 `invalid character ...`）、Excel/CSV 无法解析、自定义控件源码异常，或打包后的看板数据空白/启动报错；`pack` 打包后工程文件内容异常。

原理：企业透明加密（DLP）下，未加白的 exe 直接读取文本/Office 文件只能得到密文，而本机 Python 可透明解密。`project_board.exe` 与打包产物都内嵌了文件读取桥（`fb_file_bridge.py`），运行期把工程文件内容读取转交给本机 Python 3 子进程；读取 exe 自身/数据目录自建文件仍直读。找不到可用 Python 时会自动回退直读。

排查步骤：

1. 确认本机 Python 3 可用：`python --version` 或 `py -3 --version` 能输出 `Python 3.x`。没有则安装 Python 3，或用 `set FB_PYTHON=D:\Python312\python.exe` 指定路径（需能正常读取被加密文件）。
2. 确认没有误关转接层：检查环境变量 `FB_FILE_BRIDGE`，不要设置为 `off`/`0`/`false`（该开关仅用于非加密环境排障）。可临时 `set FB_FILE_BRIDGE=` 清空。
3. 确认没有覆盖成旧脚本：若设置了 `FB_FILE_BRIDGE_SCRIPT`，先清空；需要覆盖时使用 skill 内最新的 `bin\fb_file_bridge.py`（`set FB_FILE_BRIDGE_SCRIPT=<路径>`）。
4. `validate` 排查：`bin\project_board.exe validate --dir <工程目录>`，若 Python 可用仍报 JSON 格式错误，用 `python -c "print(open(r'<工程>\board.json', encoding='utf-8').read()[:80])"` 对比 Python 能否读到明文；能读到则确认 exe 与 Python 位数/环境一致后重试。
5. `pack` 排查：`pack` 先 validate 再复制工程文件并读取自身 exe；若 validate 通过但 pack 失败，确认打包源 exe 与输出目录不在透明加密策略强制加密的范围内，或把输出临时目录/最终目录加入 DLP 白名单。
6. 快速编辑排查：Excel/WPS 保存后的临时 xlsx 也会被透明加密，导入/校验依赖 Python 桥读取。确认 Python 可用且 `FB_FILE_BRIDGE` 未被关闭；仍失败时在管理端取消快速编辑后重新开始。
7. 打包产物（GUI exe）同样内置桥脚本；若仅交付后的 exe 出问题，检查运行机器是否安装 Python 3，以及是否被终端管控禁止启动 Python 子进程（可让 IT 放行 `python.exe` 或 `python -u <临时目录>\fb-file-bridge-*.py`）。

## 其他常见问题

| 现象 | 处理 |
|---|---|
| 浏览器/窗口没自动打开 | 手动访问 `http://127.0.0.1:<端口>`（端口见 `lock.json` 或启动输出） |
| 页面显示“连接中断” | 看板进程退出或被杀软结束，重新启动 exe |
| 升级 exe 后提示“检测到新版看板定义” | 管理端查看差异，确认后应用；删除类变更需单独勾选且自动快照 |
| Excel 导入报错 | 按错误清单的行号/列/原因修，或下载错误标注版；错误码见 `references/excel.md` |
| agent 接口 403 | 确认请求来自本机；远程需开令牌并带 `X-FB-Token` |
| 写请求 403 `CROSS_ORIGIN` / 被判定非本机 | 请求头加 `X-FB-Request: 1`；浏览器请求确保 Origin 与 Host 同源 |
