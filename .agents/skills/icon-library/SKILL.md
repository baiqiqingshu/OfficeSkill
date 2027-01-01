---
name: icon-library
description: 内网离线图库与程序图标设计。查找软件、语言和部署图标（Nginx、K8s 等），浏览导出 SVG、PNG、ICO；为应用、favicon 设计原创图标，比较多稿、检查实际像素、管理本机品牌资产、导出 Windows / Wails 图标包。
---

# 内网图标库

已有产品标志或通用符号可直接查库；为用户的程序创作时可以直接画。只需带 `sqlite3` 的 Python 3.10+，无需安装 npm 包或重建数据库。命令行操作不需要启动服务。

下列 `scripts/` 均相对此 `SKILL.md` 所在目录。实际执行用脚本绝对路径，输出写到用户指定目录，不写回技能目录。示例的 `python` 指可用的 Python 3 解释器。

## 内网边界

- 查图、设计、预览、导出只使用随包资源、本机素材和工具。不访问公网搜索、图标站、CDN、外部字体、远程 API、在线转换器或远程浏览器。不得把关键词、内部名称、图纸、路径或 SVG 发送给第三方。
- 搜不到就明确说明本地缺失，改用通用符号或原创绘制。缺少数据库或解释器时提示从内网可信分发源补齐；不自动下载、不执行 `npx`、不运行维护端构建脚本。
- 内网安装只需从经过审核的离线包复制整个技能目录。技能说明不是网络隔离措施；严格隔离时还需限制 Agent、模型和浏览器的外网访问，保留本机回环通信。

## 打开图标浏览器

用户想浏览整库、目选图形、收藏或转换格式时，Windows 双击技能根目录的 `启动图标库.cmd`，其他平台运行：

```sh
python scripts/studio.py
```

默认打开 http://127.0.0.1:47873/ ，仅本机可访问。浏览期间保持终端运行，按 Ctrl+C 停止。端口冲突时用 `--port 47874`，无需自动打开时加 `--no-browser`。不要直接双击 `web/index.html`，它需要本地服务读取 SQLite。

搜索名称或中文别名，点击图标查看详情。对 Lucide 可调整颜色和线宽，再复制 SVG 或下载；批量导出使用库中原图并附许可声明。收藏保存在当前浏览器和端口下。导入自有 SVG 时只在本页预览、转换，不写入图库。仅接受基本矢量图形，若被拒绝，请先在可信编辑器内将文字转路径、展开样式、移除脚本和外链。

## 查找和导出

```sh
python scripts/icons.py stats
python scripts/icons.py search k8s --json
python scripts/icons.py search nginx --collection devicon
python scripts/icons.py search 服务器 --collection lucide --limit 4
python scripts/icons.py export devicon:kubernetes -o k8s.svg
python scripts/icons.py export lucide:server -o server.svg
```

1. 每次查一个概念。具体产品、语言优先用 `devicon`，通用设备、网络拓扑和界面动作优先用 `lucide`。也可查 `反向代理`、`容器`、`数据库`、`流水线`、`C++` 等，常用词见 [aliases.json](scripts/aliases.json)。
2. 用返回的完整 `集合:名称` 导出。搜索默认最多 20 条，`--json` 返回 ID、名称和集合，不返回整库 SVG。核实相似拼写，未命中时可换英文名或退到通用符号并注明，不把相近品牌当成目标产品。
3. `export` 不带 `-o` 输出 SVG 源码；指定文件时只新建，不覆盖。用于内网图表时直接嵌入 SVG 或用本地文件。保留 `viewBox` 和纵横比；多份 SVG 内联到同一文档时给渐变、蒙版等 ID 和引用加唯一前缀。`currentColor` 随内联环境取色，独立图片不能继承页面文字色。
4. 同一张部署图统一视觉大小、描边和对齐方式，用文字标注服务名。保留产品标志原色和比例；随再分发素材保留对应的 [许可与来源](THIRD_PARTY_NOTICES.txt)，商标权不随图形许可转移。

## 设计程序图标

先看用户在做什么、图标出现在哪里、旁边有哪些容易混淆的图标。比如效率工具里的清单，侧栏入口要和「完成」按钮区分，可用空圈和短横排出列表；任务栏里要一眼找到应用，可让粗勾切开整块色面。做多稿时换一种识别线索，不只换色。

按用户参考图和品牌限制创作独立 SVG。看清用户喜欢的是线条、字形、材质还是神情，不描摹或换色冒充原创。按需看[场景与构图](references/程序图标设计.md)、[画法与配色](references/配色与隐喻.md)或[随包图标墙总览](references/图标墙.png)，图下是可导出的案例 ID。

```sh
python scripts/design.py styles
python scripts/design.py styles "效率工具 线性"
python scripts/design.py styles 终端 --json
python scripts/design.py example mist -o mist.svg
python scripts/preview.py A.svg -o single.html
python scripts/design.py compare A.svg B.svg -o review.html
```

`styles` 可组合检索场景和画法，`--json` 中 `scene` 是场景，`group` 是画法。`example` 按 ID 导出。`preview.py` 预览单个 SVG，`compare` 每次并排显示两个或三个 SVG，可对比改稿前后。生成的 HTML 可离线查看。输出请用新文件名。

### 本机设计工作台

启动 `studio.py` 后点「设计工作台」，默认进入[图标墙](http://127.0.0.1:47873/design#styles)。共 56 枚原创图标：保留原有 24 枚角色、柔光、叠色和物件，新增 16 对同用途的线性稿与扁平稿。场景和画法可叠加筛选，点开成对案例的详情可切换到同用途另一稿，再选稿加入评审。另有[知屿六稿](http://127.0.0.1:47873/design#directions)可单独查看。自定义端口时替换链接中的端口。

也可直接「导入方案」，评审区最多容纳三个 SVG。使用带命名空间和 `viewBox` 的基础矢量图形与渐变，六位十六进制色值便于调色，避免 CSS、滤镜和外部资源。

「方案评审」可看深浅底、灰度、Windows 模拟和像素检测，记录意见，不打分。以目标环境中的实际显示为准，未目检就注明。用「编辑 SVG」调色或修改路径，可切换版本。方案和意见仅在当前页保留，离开前按需保存选中稿、导出评审记录。

工程资源包包含 Windows 多尺寸 ICO、Wails v2 常用路径、Web 图标、PNG 和预览，默认不附评语。各尺寸均从选中版本生成；另画的小图需单独交付并核对集成。先解压到独立目录，不直接覆盖项目。

「品牌资产」只导入有权使用的 SVG。名称、分组、色值、授权备注及 SVG 存在当前浏览器和端口的 IndexedDB，可单独备份、恢复、加入评审。备份是含原图的明文 JSON，应按内部资料保护，不放入公共技能包。更换浏览器或端口前先备份。
