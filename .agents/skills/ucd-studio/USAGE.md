# UCD Studio 离线技能包

本目录是完整可搬运技能，无需联网安装依赖。把整个 `ucd-studio` 目录复制到目标工具的技能目录（如 `.agents/skills/ucd-studio`），不要只复制 `SKILL.md`。

## 先打开工作区

双击示例 HTML 即可离线编辑，不需要启动服务。要体验「查看详情 → 返回」，把 [SKILL.md](SKILL.md) 中的客户工作区 JSON 保存为 `design.json`，在 `ucd-studio` 的上级目录运行 `python ucd-studio/scripts/ucd.py canvas --from-spec design.json --out design.html`，再打开 `design.html`。

| 场景 | 工作区 | 精简配置 |
|---|---|---|
| 采购申请多画板 | [打开工作区](demo/index.html) | [采购工作区配置](examples/workspace.json) |
| 工程监测门户 | [查看设备 → 配置采集 → 下发配置](demo/engineering.html) | [工程门户配置](examples/engineering.json) |
| 采购申请列表 | [打开列表](demo/admin-list.html) | [admin-list](examples/admin-list.json) |
| 采购分析 | [打开仪表盘](demo/dashboard.html) | [dashboard](examples/dashboard-template.json) |
| 新建采购申请 | [打开表单](demo/form.html) | [form](examples/form-template.json) |
| 详情、审批记录、执行情况 | [打开嵌套容器示例](demo/detail.html) | [detail](examples/detail-template.json) |

## 设计、预览与交付

1. **设计**：通过画板标签切页。在本地组件库搜「按钮」，点击新增或拖到指定位置；先选容器再点组件可加入子层。选中图层后，在属性面板修改文字、尺寸、样式并查看交互配置。重叠时从图层列表选取。
2. **预览**：打开采购工作区，切到预览，点首行「查看申请」→「审批记录」→「审批」→ 首行「审批」→「通过审批」返回列表。Tab 自带点击切换，不改设计初值。表格 `part` 从表头起逐行编号，行列从 0 起，首条「查看申请」是 `1 × 6 + 5 = 11`。
3. **保存**：刷新前保存 HTML，下载的副本包含全部画板及交互，可直接发给评审或交还 Agent 续改。导出 JSON 保留模板和局部覆盖。离线导出 SVG/PNG 只得到当前画板的静态图片，不能点击演示。

### 编辑快捷操作

- 双击标题、按钮、表格单元格或字段值原位编辑，Enter 或点击别处提交，Esc 取消。步骤序号、坐标刻度等计算文字不能直接修改。
- 按 Shift 多选，拖动时吸附对齐；Ctrl/Cmd+D 复制选区，Delete 删除，Ctrl/Cmd+C 和 Ctrl/Cmd+V 可在工作区内跨板粘贴。各画板独立撤销和重做。
- 导出 PNG 始终下载整板；复制 PNG 有选区时只复制所选图层（保留相对位置），无选区时复制整板。按 Esc 或点击空白处取消选择。浏览器阻止写入剪贴板时可手动复制图片。

## 命令行生成与修改

以下命令在 `ucd-studio` 的上级目录运行，需要 Python 3.10+。命令行导出 SVG 另需 Node.js 18+，浏览器导出不需要。

企业组合包括数据台账、批量导入、参数设置、阈值规则、顶部导航、帮助目录、测点趋势、施工进度、审计日志和告警处置。先检索，再按键取原型：

```text
python ucd-studio/scripts/ucd.py components --group 企业 --scene 工程监测
python ucd-studio/scripts/ucd.py components --key sensor-monitor
```

取 `--key` 返回的 `items[0].node`，为它和 `children` 中的所有后代递归补齐本画板唯一的 `id`，再加入配置。生成和修改工作区示例：

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/admin-list.json --out list.html
python ucd-studio/scripts/ucd.py canvas --html list.html --node table --set rows.0.2=林青 --out revised-list.html
python ucd-studio/scripts/ucd.py canvas --html ucd-studio/demo/index.html --board approve --out approve.svg
```

独立单页的采购审批工作台可[直接看矢量图](demo/purchase.svg)。[示例配置](examples/purchase.json) 的 16 个图层无需手写坐标。试着点选折线数据点修改数值，或者改变画布宽度观察筛选栏换行：

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/purchase.json --set width=960 --out narrow.html
```

```text
python ucd-studio/scripts/ucd.py canvas --from-spec ucd-studio/examples/canvas.json --out approval.html
python ucd-studio/scripts/ucd.py canvas --html approval.html --node new --set text=创建申请 --out revised.html
python ucd-studio/scripts/ucd.py canvas --html revised.html --out revised.svg
```

## 重建示例

`python ucd-studio/scripts/make_demo.py --out output/demo` 从示例 JSON 生成离线 HTML。`index.html` 是采购申请多画板工作区。静态图片可在工作区导出，不是 HTML 的运行依赖。
