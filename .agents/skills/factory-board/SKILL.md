---
name: factory-board
description: 在企业内网创建工业数据看板，交付为可双击运行的单文件 Windows exe（浏览器看板 + 本机管理端 + Excel 导入导出 + agent 更新接口）。触发词：工业看板、生产看板、数据大屏、车间看板、内网看板、Excel 看板。
---

# Factory Board 工业看板

## 适用场景

用户提到以下需求时使用本技能：**工业看板、生产看板、数据大屏、车间看板、内网看板、Excel 看板**，以及产量/良率/OEE/停机/安灯等车间数据的可视化展示。目标用户是 30 岁以上非技术人员，产物必须双击即用、不上传任何数据到外网。

## 一句话原理

`bin\asina_fb.exe` 是预编译好的看板程序：你编写看板工程目录（JSON + 种子数据）→ `validate` 校验 → `preview` 截图自查 → `pack` 生成单个 `asina_<boardId>.exe` 交付。全程不需要任何编译环境。

> 快速演示/调试：`demo\asina_产线日报示例.exe` 是已打包好的成品看板（含种子数据与自定义控件），双击即用，适合给用户演示或自验功能；对应工程源码在 `examples/daily-report/`。

## 标准流程

### 1. 需求澄清

与用户确认以下信息，然后再动手：

- **数据集与字段**：有几类数据（产量/不良/设备/...），每类有哪些列、类型、单位；数据来源（Excel？人工填报？）；大约多少行。
- **页面与指标**：看板要展示什么（KPI、趋势、柏拉图、明细表），几个页面。
- **使用形态**：电脑查看还是大屏轮播（轮播用深色主题并设置 `play`）；是否需要局域网访问。
- **刷新频率**与班次定义（默认白班 08:00–20:00、夜班 20:00–08:00）。

### 2. 创建工程

```bat
bin\asina_fb.exe new --out D:\Work\my-board --title "A厂产线日报看板" --template production
```

模板：`production`（产量/良率/停机）、`quality`（不良/SPC/合格率）、`equipment`（OEE/状态/工时）、`blank`（最小骨架）。模板细节见 `templates/` 各目录，字段格式见 `references/spec.md`。

### 3. 修改工程

- `board.json`：boardId（kebab 或下划线）、标题、主题、端口、班次、页面顺序。
- `datasets/<id>.json`：列定义（key 为 ASCII 小写下划线，标题中文，类型/规则/显示）。
- `pages/<id>.json`：控件数组，每个控件 `{id, type, title, grid:{x,y,w,h}, query, props, style}`；12 列栅格，控件不得越界（`x+w ≤ 12`）。
- `seed/<datasetId>.csv`：可选种子数据，**必须脱敏**（不得含真实人名、客户名、供应商名）。
- `components/<name>.js`：可选自定义控件，协议见 `references/custom-widget.md`。
- 控件类型与 props 用命令查最新：`bin\asina_fb.exe widgets`（清单）和 `bin\asina_fb.exe widgets <type>`（props 说明 + 最小示例）。只允许使用查到的控件或自定义控件。
- 查询写法见 `references/query.md`。

### 4. 校验

```bat
bin\asina_fb.exe validate --dir D:\Work\my-board
```

退出码 2 表示校验失败。错误信息会直接指出文件、控件与问题字段（如"度量 yield 引用了不存在的列 good_qtty"），按提示修复后重新校验，直到通过。

### 5. 预览与自查

```bat
bin\asina_fb.exe preview --dir D:\Work\my-board --port 18080
```

在浏览器打开 `http://127.0.0.1:18080` 逐页截图检查：数据是否正确、控件有无报错占位、布局有无溢出、空数据/加载/错误状态是否正常。改工程文件后 preview 自动重载。检查完终止进程。

### 6. 打包交付

```bat
bin\asina_fb.exe pack --dir D:\Work\my-board --out D:\Work\asina_my-board.exe
```

`pack` 内部会先 validate、失败即中止，成功后回读自检。把生成的 exe 与下节"交付说明"一起发给用户。

### 7. 交付说明（发送给最终用户的模板）

```
【<看板标题> 使用说明】

1. 运行：双击 asina_<boardId>.exe，浏览器会自动打开看板。首次运行会在 exe 旁边
   生成 "<文件名>.data" 文件夹存放数据，请勿删除。若 exe 所在目录不可写
  （如 Program Files），数据会放到 %LOCALAPPDATA%\AsinaFactoryBoard\<boardId>\。
2. 管理端：在运行看板的电脑上访问 http://127.0.0.1:<端口>/admin 修改数据、
   下载/上传 Excel、查看审计。默认仅本机可进管理端。
3. Excel：管理端每个数据集有"下载模板 / 导出数据 / 上传导入"。用模板填写后
   导入，校验有误可下载错误标注版修改再导。
4. 让 AI 更新数据：管理端"Agent 协作"页点"复制更新提示词"，把数据来源补充
   进去后发给 AI 即可。
5. 杀毒拦截：首次运行若被安全软件拦截，选择"允许"；企业环境请联系 IT 将
   该 exe 加入白名单。
6. 局域网/防火墙：默认只允许本机访问。如需其他电脑查看，在管理端"设置"
   开启局域网访问；若被防火墙阻止，请 IT 放行端口（命令见
   references/troubleshooting.md）。
7. 浏览器要求：新版 Edge / Chrome / Firefox。老电脑若只有 IE 内核浏览器
   请联系 IT 安装新版 Edge。
```

## 硬性约束

- **零外链**：工程 JSON、自定义控件、种子数据中禁止出现任何 `http://`/`https://` 外部 URL（`http://www.w3.org` XML 命名空间除外），`validate` 会扫描并拒绝。
- **不要修改 `source/` 目录**，也不要尝试编译运行时；你只用 `bin\asina_fb.exe` 和工程目录工作。
- **只用 `asina_fb widgets` 能查到的控件类型**，或按 `references/custom-widget.md` 编写自定义控件（同样零外链、无 fetch）。
- **视觉遵守 `references/design.md`**：工业灰阶风，颜色只表达状态与异常，不使用渐变/发光/3D/装饰动画。
- **示例与种子数据必须脱敏**：用 `L1/L2`、设备 A/B 等代号，不得含真实人名、客户、供应商、产品型号等敏感信息。
- 不提交 git；本 skill 产物（工程目录、exe）交还给用户的文件留在用户指定位置。

## 常见问题

预览、打包或运行中遇到问题（端口占用、杀毒、防火墙、WPS 差异、旧浏览器、数据目录不可写），查 `references/troubleshooting.md`。

## references 索引

| 文件 | 内容 |
|---|---|
| `references/spec.md` | 看板工程格式完整字段说明（board.json / datasets / pages / seed / components / assets） |
| `references/widgets.md` | 内置控件清单、各控件 props 与最小示例 |
| `references/query.md` | 查询 DSL：维度/度量/筛选/变量/后处理/明细模式 |
| `references/custom-widget.md` | 自定义控件协议（window.FB、css 作用域、校验规则） |
| `references/excel.md` | Excel 模板结构、导入容错规则、错误码、Office/WPS 兼容 |
| `references/agent-api.md` | agent 接口全表、dryRun/confirmToken、PowerShell/curl 示例 |
| `references/design.md` | 工业风视觉规范：token、状态色、字体、数字格式、反例 |
| `references/troubleshooting.md` | 杀毒/防火墙/端口/WPS/旧浏览器/数据目录排障 |
