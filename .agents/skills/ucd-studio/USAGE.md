# UCD Studio 离线技能包

本目录是完整可搬运技能，无需联网安装依赖。把整个 `ucd-studio` 目录复制到目标工具的技能目录（如 `.agents/skills/ucd-studio`），不要只复制 `SKILL.md`。

## 默认：SVG 设计稿与离线工作区

优先使用整页模板。每个示例 HTML 都可独立离线编辑，导出的 JSON 仍然是精简模板。

| 场景 | 工作区 | 精简配置 |
|---|---|---|
| 采购申请五画板 | [打开工作区](demo/index.html) | [列表、详情、新增、弹窗、抽屉](examples/workspace.json) |
| 采购申请列表 | [打开列表](demo/admin-list.html) | [admin-list](examples/admin-list.json) |
| 采购分析 | [打开仪表盘](demo/dashboard.html) | [dashboard](examples/dashboard-template.json) |
| 新建采购申请 | [打开表单](demo/form.html) | [form](examples/form-template.json) |
| 详情、审批记录、执行情况 | [打开嵌套容器示例](demo/detail.html) | [detail](examples/detail-template.json) |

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

双击打开 HTML，可拖动、修改文字与样式、撤销、保存副本或导出 PNG/SVG。将最新副本交还 Agent 即可继续修改。仅最后一步命令行出 SVG 需要 Node.js 18+，浏览器导出不需要。详见 [画布配置与局部修改](SKILL.md)。

## 重建示例

`python ucd-studio/scripts/make_demo.py --out output/demo` 从示例 JSON 生成五份离线 HTML。`index.html` 是采购申请五画板工作区。静态图片可在工作区导出，不是 HTML 的运行依赖。

编辑时可点击组件面板条目新增，或拖到画布指定位置。按住 Shift 多选，选区支持复制、粘贴和删除，拖动时自动吸附对齐；通过画板标签切换页面。
