---
name: icon-library
description: 内网离线图标库。打开图标浏览器、按分类挑选或批量导出 SVG、PNG、ICO，查找软件、编程语言和部署图标（如 Nginx、K8s、Docker、Java、数据库），设计、改进和预览原创程序图标、应用图标、favicon。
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

阅读[程序图标设计指南](references/程序图标设计.md)。根据程序用途、投放平台、现有品牌和最小显示尺寸确定一个可辨识的轮廓，绘制独立的原创 SVG。库内图形可用于理解常用隐喻，不把第三方标志套上色块充当自有应用标志。

```sh
python scripts/preview.py app.svg -o app-preview.html
```

检查深浅背景及小尺寸，尤其是负空间是否粘连、视觉重心是否偏移。必要时单独绘制小尺寸版。交付 SVG 源文件、预览页及简短的选型理由；区分已实际目检和仅生成预览。需要 ICO 或 PNG 时，将 SVG 导入图标浏览器转换。平台资产包仍需按目标平台要求打包。
