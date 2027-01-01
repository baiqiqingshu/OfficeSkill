---
name: icon-library
description: 内网离线图库与程序图标设计。查找软件、语言和部署图标（Nginx、K8s 等），浏览导出 SVG、PNG、ICO；为应用、favicon 设计原创图标，比较多稿、检查实际像素、管理本机品牌资产、导出 Windows / Wails 图标包。
---

# 内网图标库

先判断要表示的是已有产品还是用户自己的程序。前者查库，后者按设计指南绘制。全程本地处理，不访问图标站、CDN 或外部字体，不把用户素材上传。运行时只需带 `sqlite3` 的 Python 3.10+；不需要安装 npm 包、启动服务或重建数据库。

下列 `scripts/` 均相对此 `SKILL.md` 所在目录。实际执行用脚本绝对路径，输出写到用户指定目录，不写回技能目录。示例的 `python` 指可用的 Python 3 解释器。

## 内网边界

- 查图、设计、预览、导出只使用随包资源和本机工具。不要调用公网搜索、远程图标 API、在线转换器或远程浏览器。不得把关键词、内部名称、图纸、路径或 SVG 发送给第三方。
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

先读[程序图标设计指南](references/程序图标设计.md)和[配色与隐喻](references/配色与隐喻.md)。明确核心动作、投放平台、最小尺寸和品牌限制。用 `styles` 从 12 个案例中找参考；不要把已有产品标志或参考图换色冒充原创。根据需求由 Agent 直接绘制三份不同轮廓的独立 SVG，不依赖外部生成服务。针对已选稿的修改或用户只要一稿时按需缩减。

```sh
python scripts/design.py styles
python scripts/design.py styles 容器 --json
python scripts/design.py example iso -o reference.svg
python scripts/design.py compare A.svg B.svg C.svg -o review.html
python scripts/preview.py A.svg -o single.html
```

`compare` 支持两至三稿，输出无需服务的自包含 HTML。也可比较改稿前后的两份 SVG。所有输出使用新文件名。检查实际渲染而不是只读源码；没有目检时标记待评审，不编造审美得分。

### 本机设计工作台

启动浏览器后点「设计工作台」或打开 http://127.0.0.1:47873/design 。使用自定义端口时相应替换。

用户想确定审美方向时，先打开[六稿选型](http://127.0.0.1:47873/design#directions)。以同一款「知屿」知识库比较 A 潮页、B 精装本、C 折码、D 索引、E 寻向、F 展卷。先隐藏说明，从 16/24/32/48 px 小图判断轮廓，再看深浅底和灰度。可单独下载 SVG、送入评审或保存一份无需服务的 HTML。六稿是选型参考，不是用户已经认可的默认品牌风格。记录用户喜欢的造型、材质和不想要的细节，再为具体产品创作。

1. 在「风格案例」查看构图、配色和小尺寸建议，或「导入方案」一次选择最多三份 SVG。源码尽量使用 `viewBox`、基础图形和渐变，元素色值用六位十六进制，避免 CSS、滤镜和外部资源。
2. 在「方案评审」对照深浅底、灰度、Windows 模拟和像素检测。占用、透明度重心、留白和可见率用于找问题，不是审美评分。按指南逐项填写人工评分和意见，先解决小尺寸误读。
3. 用「编辑 SVG」调色或修改路径，也可导入改稿。切换版本复核，最多建议三轮。评审状态仅保留在当前页面，离开前保存选中稿并导出评审记录。
4. 交付选中 SVG、对比页和选型理由。工程资源包包含 Windows 多尺寸 ICO、Wails v2 常用路径、Web 图标、PNG 和预览。默认不附评语。所有尺寸均从所选版本生成；若小尺寸另画，需单独交付并核对集成。先解压到独立目录，不直接覆盖项目。

「品牌资产」只导入有权使用的 SVG。名称、分组、色值、授权备注及 SVG 存在当前浏览器和端口的 IndexedDB，可单独备份、恢复、加入评审。备份是含原图的明文 JSON，应按内部资料保护，不放入公共技能包。更换浏览器或端口前先备份。
