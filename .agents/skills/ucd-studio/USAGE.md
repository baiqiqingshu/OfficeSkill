# UCD Studio 离线技能包

本目录是完整可搬运技能，无需联网安装依赖。把整个 `ucd-studio` 目录复制到目标工具的技能目录（如 `.agents/skills/ucd-studio`），不要只复制 `SKILL.md`。

## 先打开工作区

双击工作区 HTML 即可离线编辑，纯演示版不含编辑器，均无需启动服务。要体验「查看详情 → 返回」，把 [SKILL.md](SKILL.md) 中的机台工作区 JSON 保存为 `design.json`，在 `ucd-studio` 的上级目录运行 `python ucd-studio/scripts/ucd.py canvas --from-spec design.json --out design.html`，再打开 `design.html`。用户配置和输出均放在技能目录外，不覆盖内置示例；技能目录总文件数不超过 100。

半导体内网后台和商用工具按 2K 屏紧凑排版。`style` 优先级为显式画板 > 工作区 > 模板默认值。

- 管理、配置、门户、审批默认 `ocean`：主色 `#2761F5`，主按钮底色 `#285FF3`，链接 `#2355D6`，页面背景 `#F7F8FA`，侧栏 `#F9F9FB`，卡片为白色。选中导航项用实色蓝底、白色图标和文字；同组指标放在一条白色汇总带中。
- 监控与 `dashboard` 默认 `plum`（亮紫 `#7950ED`）。自由画布监控在画板上写 `"style":"plum"`。

| 场景 | 工作区 | 精简配置 |
|---|---|---|
| 晶圆厂申请审批 | [打开工作区](demo/index.html) | [审批工作区配置](examples/workspace.json) |
| 厂务监控与机台服务门户 | [查看机台 → 机台配置 → 下发配置](demo/engineering.html) | [门户配置](examples/engineering.json) |
| 晶圆厂设备树 | [搜索、按列筛选、翻页](demo/factory-tree.html) | [设备树配置](examples/factory-tree.json) |
| 晶圆厂当班监控 | [可编辑工作区](demo/operations.html) · [纯演示](demo/operations-demo.html) | [监控配置](examples/operations.json) |
| 申请列表 | [可编辑工作区](demo/admin-list.html) · [纯演示](demo/admin-list-demo.html) | [admin-list](examples/admin-list.json) |
| 晶圆测试良率 | [打开仪表盘](demo/dashboard.html) | [dashboard](examples/dashboard-template.json) |
| 涂胶配方配置 | [打开表单](demo/form.html) | [form](examples/form-template.json) |
| 工艺变更详情 | [打开详情页](demo/detail.html) | [detail](examples/detail-template.json) |

模板可选填导航字符串，例如 `"breadcrumb":"设备管理 / 机台列表"`、`"navGroup":"生产管理"`、`"navUser":"E1024"`、`"navSite":"一厂"`。

表单模板的 `formColumns` 默认是 4 列。监控指标卡的 `stat.sparkline` 接受数字数组（如 `[82,87,85,91]`），`delta` 是变化量字符串（如 `"+6%"`），`accent` 是六位十六进制色值（如 `"#7950ED"`）。

## 设计、预览与交付

1. **设计**：通过画板标签切页。在本地组件库搜「按钮」，点击新增或拖到指定位置；先选容器再点组件可加入子层。选中图层后，在属性面板修改文字、尺寸、样式并查看交互配置。重叠时从图层列表选取。
2. **预览**：打开审批工作区，切到预览，点首行「查看申请」→「审批记录」→「审批」→ 首行「审批」→「通过审批」返回列表。Tab 自带点击切换，不改设计初值。表格 `part` 从表头起逐行编号，行列从 0 起，首条「查看申请」是 `1 × 6 + 5 = 11`。
3. **检查数据交互**：在设备树中搜索、筛选后翻页，结果以实际数据为准。在[表单示例配置](SKILL.md#列表联动与表单校验)中试填空值、超出范围的值和有效值，点击保存检查校验。预览不会实际提交。
4. **保存与交付**：刷新前保存可编辑 HTML，保留全部画板和交互，供后续修改。评审时可在浏览器另导出纯演示 HTML，或用下方 `--demo` 命令。**去掉编辑器不会移除数据，外发前先脱敏。** 导出 JSON 保留模板和局部覆盖；SVG/PNG 只得到当前画板的静态图片。

### 编辑快捷操作

- 双击标题、按钮、表格单元格或字段值原位编辑，Enter 或点击别处提交，Esc 取消。步骤序号、坐标刻度等计算文字不能直接修改。
- 按 Shift 多选，拖动时吸附对齐；Ctrl/Cmd+D 复制选区，Delete 删除，Ctrl/Cmd+C 和 Ctrl/Cmd+V 可在工作区内跨板粘贴。各画板独立撤销和重做。
- 导出 PNG 始终下载整板；复制 PNG 有选区时只复制所选图层（保留相对位置），无选区时复制整板。按 Esc 或点击空白处取消选择。浏览器阻止写入剪贴板时可手动复制图片。

## 命令行生成与修改

以下命令在 `ucd-studio` 的上级目录运行，需要 Python 3.10+。命令行导出 SVG 另需 Node.js 18+，浏览器导出不需要。

本地组件库有 58 个组件。可用「膜厚」跨组检索，按「树表」分组筛选，或用 `--key spc-monitor` 精确查找「SPC 膜厚监控」：

```text
python ucd-studio/scripts/ucd.py components 膜厚
python ucd-studio/scripts/ucd.py components --group 树表
python ucd-studio/scripts/ucd.py components --key spc-monitor
```

取 `--key` 返回的 `items[0].node`，为它和 `children` 中的所有后代递归补齐本画板唯一的 `id`，再加入配置。生成和修改工作区示例：

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/admin-list.json --out list.html
python ucd-studio/scripts/ucd.py canvas --html list.html --node table --set rows.0.2=E1032 --out revised-list.html
python ucd-studio/scripts/ucd.py canvas --html revised-list.html --demo --out review.html
python ucd-studio/scripts/ucd.py canvas --html ucd-studio/demo/index.html --board approve --out approve.svg
```

要演示万级设备树，先生成数据再生成工作区：

```text
python ucd-studio/scripts/factory_tree.py --out tree.json
python ucd-studio/scripts/ucd.py canvas --from-spec tree.json --out tree.html
```

独立单页的审批工作台可[直接看矢量图](demo/purchase.svg)。[示例配置](examples/purchase.json) 无需手写坐标。试着点选折线数据点修改数值，或者改变画布宽度观察筛选栏换行：

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/purchase.json --set width=960 --out narrow.html
```

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/canvas.json --out approval.html
python ucd-studio/scripts/ucd.py canvas --html approval.html --node new --set text=创建申请 --out revised.html
python ucd-studio/scripts/ucd.py canvas --html revised.html --out revised.svg
```

## 重建示例

`python ucd-studio/scripts/make_demo.py --out output/demo` 从示例 JSON 生成离线 HTML。`index.html` 是申请审批多画板工作区。静态图片可在工作区导出，不是 HTML 的运行依赖。
