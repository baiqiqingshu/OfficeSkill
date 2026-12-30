# UCD 工作室画板交付与批量编辑实施方案

## 实施前约定

- 以现有 Python CLI 和内嵌 SVG 运行时为准，保留离线能力，不新增 npm 依赖。
- 工作区和演示支持 `#board=<编码后的ID>`，并提供无工具栏截图模式。完整工作区先校验引用，单板导出再移除跨板动作，保留板内交互。无修改时 `--board ID --out single.html` 导出单板，修改时默认保留工作区，兼容 `--borad`。
- `--deliver` 输出可编辑 HTML、演示、索引、逐板 SVG 和机器可读清单。画板编号默认取顺序，允许显式编号及元数据。
- 在 CLI 中提供批量结构操作、可复用片段、配置差异与显式覆盖前备份；自定义主题沿用现有令牌。增加紧凑树表、列宽、操作列和只读配置。
- 复用渲染布局检查空板、越界、文字截断、重叠和列数。区分结构错误和启发式提示。
- 独立验证跨页、截图、导出、编辑及异常路径；重建内置示例。推送 master 由现有 Office Skills 工作流打包发布。

## 实施结果

在仓库根运行以下命令。输出目录需为新目录或空目录，避免旧稿混入新交付。

```bash
skill=.agents/skills/ucd-studio
cli="$skill/scripts/ucd.py"
py=.venv/Scripts/python.exe
"$py" "$cli" canvas --from-spec "$skill/examples/workspace.json" --deliver temp/审批交付
"$py" "$cli" canvas --html temp/审批交付/workspace.html --board list --out temp/单板.html
"$py" "$cli" canvas --html temp/单板.html --out temp/单板.svg
"$py" "$cli" canvas --from-spec "$skill/examples/tree-table.json" --check
```

- `index.html` 按编号展示缩略图。`demo.html#board=approve&clean=1` 无顶栏，截图可直接选取 `#preview-svg`。`workspace.html#board=approve` 打开编辑器。`manifest.json` 提供每板链接、静态 SVG 路径、编号、元数据及检查结果。交付目录含完整数据和 `source.json`，外发前脱敏。
- `--board` 不带编辑参数导出 HTML 时只保留指定页，`--workspace` 可保留全板并定位。带编辑参数时用 `--single` 显式裁成单板。单板只去掉 `navigate`、`back`，不修改原稿；原稿中真正不存在的目标仍报错。导出 JSON 和 `--deliver` 面向整个工作区。
- `--batch` 顺序执行 JSON 数组中的 `update/insert/copy/move/delete`，按 `board` 和 `node` 定位；模板原生层不能直接移动。片段 `fragments` 在输入时展开，实例内部引用随 ID 改写，修改实例不会联动其他实例。保留原片段 JSON 供再次生成。
- `--diff 旧稿.html` 按 JSON 路径返回增删改，数组按序号比较，不是像素对比。默认不覆盖；`--overwrite` 写已有文件前在同目录创建带随机标识的 `.bak` 副本并保留原扩展名。
- 工作区根 `customStyles` 从内置主题继承颜色等令牌；根对象和画板可写 `meta` 对象，画板 `number` 用于显示，链接始终使用 `id`。`tree-table` 使用 `levels`、像素 `columnWidths`、零基 `actionColumn` 和 `readonly`；只读限制设计器内的单元格文字编辑，不限制点击、搜索或折叠。
- 普通 HTML 保持纯 Python 生成。`--check`、`--deliver` 和 SVG 需要 Node.js。结构错误阻止输出；`issues` 是首屏布局提示，不阻断交付，不替代对分页、交互状态及实际字体的检查。

示例和完整参数见 [技能入口](../.agents/skills/ucd-studio/SKILL.md) 与 [离线操作](../.agents/skills/ucd-studio/USAGE.md)。

## 验证记录

- 审批示例交付 5 板；`list` 单板 HTML 再导出的 SVG 与交付目录首板逐字节一致。`detail` 的标签动作和可见性绑定保留。
- 浏览器验证编辑器和演示的深链、纯净模式下跨页、树表九列尺寸、只读和折叠。命令行验证批量操作、片段内部引用、自定义配色、元数据、备份、差异及五类异常输入。
- 内置 10 份 HTML 可重复生成。既有 9 个测试方法中 6 个仍失败，与修改前 `a81d7b9` 一致，涉及示例数据、产物清单、尺寸及窄屏重排；固定高度仪表盘在窄宽度下仍可能越界。未修改旧断言。
