# Excel 模板、导入与快速编辑（excel.md）

每个数据集在管理端提供：下载模板 / 导出数据 / 上传导入 / Excel 快速编辑（仅本机）。模板由数据集 schema 自动生成，`datasets/*.json` 的 `excel` 选项可微调。

## 单数据集模板结构

| 部分 | 说明 |
|---|---|
| 工作表 `数据` | 第 1 行中文标题；冻结首行；列宽按 `display.width`；数值/日期有数字格式；必填列表头为浅琥珀底色并带批注（类型、必填、范围、枚举说明） |
| 隐藏列 A `_rid` | 导出时填内部行号用于更新定位；**新行留空**。用户不应填写 |
| 隐藏表 `_lists` | 枚举取值区域，供数据验证下拉引用（规避内联列表 255 字符限制） |
| 隐藏表 `_meta` | `boardId`、`datasetId`、`schemaHash`、列序号→key 映射、`exportedAt`、`fbVersion` |
| 数据验证 | enum→下拉；int→整数范围；number→小数范围；date→日期；string.maxLength→文本长度 |
| 表头保护 | 默认不保护（WPS 与 Office 差异大）；`excel.protectHeader:true` 时仅锁表头，仍允许插入/删除行、排序、筛选 |

## 导出

- “下载模板”：空模板。
- “导出数据”：带现有数据（可按当前筛选），格式与模板一致，改后可回导。
- 控件导出：导出当前查询结果（表头为度量/维度标题），**仅查看用，不可回导**。

## 上传导入校验流水线

1. 文件：仅 `.xlsx`，≤50MB，能打开，存在 `数据` 表。
2. 身份：读 `_meta`。`datasetId` 不符→拒绝；缺 `_meta` 或 `schemaHash` 不符→按表头中文标题映射列并警告。
3. 表头：缺必填列→错误；未知列→警告忽略；重复列→错误。
4. 单元格解析容错：千分位/首尾空格/全角数字符号自动处理；文本型数字可接受（int 列出现小数→错误）；日期支持 `2026/11/28`、`2026-11-28`、`2026年11月28日`、`2026.11.28` 与 Excel 序列值；公式读缓存值，非 Excel 生成文件无缓存值→报错；合并单元格→错误；布尔接受 `是/否/true/false/1/0/Y/N`；枚举忽略首尾空格，大小写敏感可配置。
5. 规则：required / enum / min/max / pattern / maxLength。
6. 唯一性：文件内重复主键→错误；与库内冲突（insert 模式）→错误。
7. 差异：按 `_rid` 或业务主键算新增/修改/不变；导入模式支持 `append/upsert`（默认追加或更新，不删除）、`insert`（只新增）、`sync/replace`（整表替换，库有文件无的行删除，提交前自动快照）。
8. 输出：有错误即阻断；界面显示前 1000 条（行号、列名、原值、原因）；可“下载错误标注版”（错误单元格标红+批注 + 新增`错误清单`表）。
9. 提交：单事务 + 前置快照 + 审计。上传后形成的待提交 `importId` **30 分钟过期**，最多同时保留 10 个待提交会话。

性能目标：5 万行 × 20 列校验 ≤10 秒；单次导入上限 10 万行。

## Excel 快速编辑会话

快速编辑是管理端的本机单例会话：点击“快速编辑”后，服务端把所选数据集导出到 `%TEMP%\board-quickedit-*` 下的临时 xlsx 并调用系统关联程序（Excel/WPS）打开。会话期间看板界面被遮罩锁定，防止两边同时修改；页面刷新后可通过 `GET /api/admin/excel/quick-edit` 恢复状态。

### 文件结构

- 每个数据集一个可见 Sheet，Sheet 名由数据集标题生成（≤31 字符并去重）；首行表头，结构与单数据集导出一致。
- 每个 Sheet 的隐藏 A 列 `_rid` 是内部行号：已有行必须保留；新增行留空；**整行除 `_rid` 外全部清空视为删除该行**。
- 隐藏 `_lists` Sheet 保存枚举下拉源。
- 隐藏 `_meta` Sheet 保存 `boardId`、`type=quick-edit`、会话 id、导出时间，以及每个 Sheet 对应的 `datasetId/schemaHash`。

### 严格校验与整表替换语义

快速编辑采用比普通上传更严格的整表替换语义：

- 不允许删除/重命名 Sheet；不允许新增未知 Sheet。
- 不允许新增、重命名或缺失列；隐藏 `_rid` 必须是整数；无有效表头但有数据的孤立列会报错。
- 编辑期间数据集列定义若发生变化，会话失效，必须放弃后重新开始。
- `check` 只解析和预演，不写库，返回每个数据集的 `{insert,update,delete,unchanged}`。
- `commit` 对每个涉及数据集执行**整表替换**：文件中缺失的旧 `_rid` 会删除；新增 `_rid` 为空的新行；更新已有 `_rid` 的内容。所有数据集在单事务中写入并自动快照，成功后删除临时文件并解锁界面。
- 有错误时不写入任何数据；错误包含数据集、Sheet、行、列、原值、原因，可下载“错误标注版”。
- 界面每 2 秒轮询文件状态：`modifiedSinceStart` 表示已检测到保存，`excelLockFile` 表示 Excel/WPS 仍打开文件。Excel 仍打开时会提示先确认已保存最新修改；并不要求必须关闭 Excel，但文件必须能被读取。
- `cancel` 放弃并删除临时文件；进程退出时也会清理当前会话临时目录，超过 72 小时的遗留快速编辑目录会被后台清理。

### 快速编辑接口（均在本机 `/api/admin` 下）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/excel/quick-edit` | 开始会话，body `{datasets:[...]}`；空数组=全部。已有会话返回 409 `QUICK_EDIT_ACTIVE` |
| GET | `/excel/quick-edit` | 会话状态 `{active,id,path,datasets,startedAt,fileModifiedAt,modifiedSinceStart,excelLockFile}` |
| POST | `/excel/quick-edit/reopen` | 重新打开 Excel 文件 |
| POST | `/excel/quick-edit/check` | 校验并预演差异，不写入 |
| POST | `/excel/quick-edit/commit` | 校验通过后单事务整表替换并结束会话 |
| GET | `/excel/quick-edit/report` | 下载错误标注版 xlsx |
| POST | `/excel/quick-edit/cancel` | 放弃并删除临时文件 |

## 错误码与修复建议

| 错误码 | 含义 | 修复 |
|---|---|---|
| `BAD_FILE` | 非 xlsx / 打不开 / 超 50MB | 用 Excel/WPS 另存为 .xlsx |
| `NO_DATA_SHEET` | 缺少 `数据` 工作表 | 使用“下载模板”获取正确结构 |
| `DATASET_MISMATCH` | `_meta.datasetId` 与目标不符 | 不要跨数据集导入；重新下载模板 |
| `NO_META` | 缺 `_meta`（用户自建文件） | 确认表头中文名与列标题一致；按警告核对列映射 |
| `SCHEMA_MISMATCH` | schema 已变更 | 重新“导出数据”拿最新模板 |
| `MISSING_COLUMN` | 缺必填列 | 补齐该列（中文标题） |
| `DUPLICATE_COLUMN` | 重复列 | 删除多余列 |
| `UNKNOWN_COLUMN` | 未知列（普通上传为警告，快速编辑为错误） | 删除或改正标题 |
| `TYPE_PARSE` | 值无法解析（如 int 列出现小数/非数字） | 按批注要求修正单元格 |
| `MERGED_CELL` | 存在合并单元格 | 取消合并，逐行填写 |
| `REQUIRED` | 必填为空 | 补值 |
| `ENUM` | 枚举值非法 | 从下拉选择允许值 |
| `RANGE` | 超出 min/max | 修正数值 |
| `PATTERN` / `MAX_LENGTH` | 格式/长度不符 | 按列批注修正 |
| `DUP_KEY` | 文件内重复主键 / 与库冲突 | 去掉重复行或改用更新模式 |
| `NO_FORMULA_CACHE` | 公式无缓存值 | 在 Excel/WPS 中打开保存一次再导入 |
| `QUICK_EDIT_ACTIVE` | 已有快速编辑会话 | 先导入更新或放弃当前会话 |
| `QUICK_EDIT_STALE` | 编辑期间列定义变化 | 放弃后重新开始 |

## Office / WPS 兼容

- 支持 Office 2016+ / WPS 2019+；模板只用基础数据验证类型。
- WPS 下拉或保护行为差异不影响导入：服务端始终全量校验。
- 隐藏表 `_lists`/`_meta` 与隐藏列 `_rid` 请勿删除或改值。
- “快速编辑”使用系统默认关联程序打开；默认是 WPS 也正常。公式必须先保存出缓存值。
