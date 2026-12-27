# UCD 工作室企业交互升级实施方案

## 实施前约定

以 `.agents/skills/ucd-studio` 的 Python 模板、SVG 渲染器和预览状态为准。保持单文件、无联网、无后台；保留编辑版 HTML 和静态图导出。

1. 表单：在预览中提供键盘输入、选项和字段校验，校验失败阻止提交动作；重置还原设计值。
2. 表格：先搜索和筛选，再分页；树表按层级展开、收起，万级数据仅绘制可见页，保持原始行的点击语义。
3. 导出：编辑器与命令行共用独立演示入口，不包含编辑工具；演示内容不是真实业务提交，也不等于数据脱敏。
4. 组件：参考 DawnUI 的操作模式，使用本地原生图层构建数据治理、配置、审批、门户、生产和监控组合，不引入第三方组件代码。
5. 密度：以 2560×1440 内网屏幕为主，压缩表格行高、间距和表单占用，增加每屏有效数据；保留显式尺寸。
6. 更新示例、生成演示、独立检查核心操作，不新增测试代码。提交并推送 master，由现有 GitHub Actions 发布技能包。

## 实施结果与使用入口

下列链接指向可离线打开的本地文件。编辑版先点「预览」，演示版打开即可操作。

| 场景 | 入口 | 建议操作 |
| --- | --- | --- |
| 生产监控 | [纯演示](../.agents/skills/ucd-studio/demo/operations-demo.html) · [编辑版](../.agents/skills/ucd-studio/demo/operations.html) | 查看六项指标趋势、产线进度、工单，打开「派发检修」或「审核申请」 |
| 内网数据管理 | [采购列表](../.agents/skills/ucd-studio/demo/admin-list.html) | 在 11 列、24 条记录中组合搜索和部门筛选，再清空条件翻页 |
| 树形台账 | [工厂设备树](../.agents/skills/ucd-studio/demo/factory-tree.html) | 收起工厂，按资产编号搜索下级设备；清空条件恢复折叠状态 |
| 配置与审批 | [表单](../.agents/skills/ucd-studio/demo/form.html) · [审批工作区](../.agents/skills/ucd-studio/demo/index.html) | 修改部门、日期、邮箱，将数量设为 0 后提交，再改成 1；在工作区走审批路径 |
| 工程门户 | [工程监测](../.agents/skills/ucd-studio/demo/engineering.html) | 从监测概览进入设备台账、采集配置、网站首页 |

模板默认宽 1920 像素，给 2560×1440 屏幕的编辑器两侧面板留空间。默认页边距 18、区块间距 12，列表每页 20 行、行高 32，表单默认四列。可显式指定 `width`、`layout`、`pageSize`、`rowHeight`、`formColumns`。静态图只绘制设计初态，不能用来演示筛选或提交。

## 数据与交互约定

- `admin-list` 的 `filters` 可写成 `{"text":"全部状态","column":3}`，列号从 0 起。自由画板用 `tableId` 关联搜索框、筛选框和分页器，筛选框另写 `filterColumn`。分页按实际数据计算，点击区域仍按原始行编号，不按筛选后的次序重编。
- 树表 `levels` 与 `rows` 等长，首行为 0，每行最多比上一行加深一级。筛选时直接列出匹配项，不受折叠影响。只渲染当前页，但完整数据仍在浏览器内存中，搜索扫描本地行，并非服务端分页。
- 表单字段支持 `value`、`readonly`、`options`、`required`、`inputType` 和数字上下限。`validate:true` 的按钮校验通过后才执行跳转或开窗等预设事件。重置会丢弃演示输入，演示不会修改设计或发起真实审批。
- 「保存 HTML」用于续改；「导出演示」或 `canvas --demo` 输出无编辑器的独立文件，保留返回、切换画板和重置。**演示文件包含所有画板和原始业务数据，外发前须脱敏。**

## 复现万行设备树

在仓库根运行，使用未占用的输出文件名。生成器使用确定性示例数据，不依赖数据库。20 家工厂、200 个车间、9,800 台设备共 10,020 行，每页 24 行。

```bash
skill=.agents/skills/ucd-studio
.venv/Scripts/python.exe "$skill/scripts/factory_tree.py" --out temp/factory-10020.json
.venv/Scripts/python.exe "$skill/scripts/ucd.py" canvas --from-spec temp/factory-10020.json --demo --out temp/factory-10020.html
.venv/Scripts/python.exe "$skill/scripts/ucd.py" components 企业
.venv/Scripts/python.exe "$skill/scripts/ucd.py" components --group 树表
```

## 组件参考

参考 [DawnUI 组件目录](https://dawnui.csuyincs.dpdns.org/components/) 及本地 `approval-queue`、`table-answer`、`reset-dot`、`live-tasks`、`approval-gate` 等示例。工厂大屏借鉴深色底、青柠强调、紧凑状态区和操作确认；指标卡用 `sparkline`、`delta`、`accent` 配置趋势、变化文字和强调色。由 UCD 自有 SVG 图层与浏览器原生控件实现，不打包 DawnUI 源码、图像或在线依赖。

新增 18 个组合，分属内网台账、审批、数据治理、配置、门户网站、工厂、指标和树表。它们是可编辑的原型素材，不提供真实脱敏、权限管理、设备控制或后台工作流。

## 本次浏览器检查

编辑器和命令行导出的演示均可离线打开。采购申请数量填 51 时被阻断，改为 5 后校验通过。列表第二页 4 条，筛选研发中心后 8 条，再搜索 `PO-128` 命中 1 条。万行树表共 418 页，首厂收起后可见 9,520 行，搜索 `EQ-20-10-049` 命中末行；初始表格只生成 150 个文本元素（表头加 24 行，每行 6 列）。

2560×1440 下已检查监控大屏和两个操作弹窗；确认只关闭弹窗，不更改工单。390×844 下保留桌面画板，在预览容器内滚动查看，不自动改排成手机界面。
