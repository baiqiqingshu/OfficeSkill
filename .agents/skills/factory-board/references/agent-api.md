# Agent 协作接口（agent-api.md）

> 面向"看板运行后由 agent 更新数据"的接口。用户在管理端"Agent 协作"页点"复制更新提示词"发给 agent；agent 先读 guide，再 dryRun，再确认提交。

## 提示词模板（管理端复制内容）

```
请访问 {guideUrl} 获取「{boardTitle}」的数据更新方法，并按其中步骤更新「{datasetTitle}」数据。
数据来源：{请在此补充，例如某个 Excel 路径或口头描述}
要求：提交前先执行 dryRun，把新增/修改/删除的条数和样例给我确认后再正式提交。
```

`{guideUrl}` 默认 `http://127.0.0.1:<port>/api/agent/guide?dataset=<id>`；开启局域网+令牌时另有"远程 agent 版本"。

## 接口全表

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/agent/guide[?dataset=&format=md|json]` | 默认 Markdown：看板信息、数据集字段表（key/标题/类型/必填/枚举/范围/主键）、接口清单、PowerShell 与 curl 双示例、步骤、限制、错误码 |
| GET | `/api/agent/datasets` | 数据集清单 |
| GET | `/api/agent/datasets/:id/schema` | 字段 schema（JSON Schema 形式） |
| GET | `/api/agent/datasets/:id/stats` | 行数、日期范围、最近更新时间与来源（**无明细**） |
| GET | `/api/agent/datasets/:id/rows` | 明细读取，默认关闭（设置 `agentReadRows`） |
| POST | `/api/agent/datasets/:id/rows` | 写入（见下，dryRun/confirmToken 强制） |

约束：仅本机默认可达；远程需"访问令牌"（请求头 `X-FB-Token`）。写接口需请求头 `X-FB-Request: 1`。统一响应 `{"ok":true,"data":…}` / `{"ok":false,"error":{"code","message","details"}}`。若 agent 是云端模型，提交/读取的数据会进入模型上下文，由用户自行判断。

## 写入请求

```json
{
  "mode": "upsert",
  "matchBy": ["date", "line"],
  "rows": [
    { "date": "2026-11-28", "line": "L1", "qty": 1200, "good_qty": 1180 }
  ],
  "dryRun": true,
  "confirmToken": null
}
```

| 字段 | 说明 |
|---|---|
| `mode` | `insert` / `upsert` / `replace`（整表替换，自动快照）/ `delete` |
| `matchBy` | upsert/delete 匹配列；缺省用业务主键；无主键时必填 |
| `rows` | 字段名用列 key；单次 ≤50000 行；值容错与 Excel 导入共用校验器 |
| `dryRun` | `true`=预演不写库 |
| `confirmToken` | 正式提交时带回 dryRun 返回的 token（请求体哈希，10 分钟有效） |

dryRun 返回：

```json
{"ok":true,"data":{
  "summary":{"insert":10,"update":2,"delete":0,"unchanged":1},
  "samples":{"insert":[{"date":"2026-11-28","line":"L1"}]},
  "errors":[{"row":3,"field":"qty","value":"-5","reason":"小于最小值 0"}],
  "confirmToken":"ab12cd..."
}}
```

## dryRun → 提交 流程

1. `POST .../rows`，`dryRun:true` → 得到 summary/samples/errors/`confirmToken`。
2. **把新增/修改/删除条数与样例报给用户确认**；有 errors 先修数据。
3. 用户确认后重发同样请求体，`dryRun:false` + 原 `confirmToken`。
4. 未先 dryRun 直接提交 → `DRY_RUN_REQUIRED`；token 过期/不匹配 → 重新 dryRun。

## PowerShell 示例

```powershell
$base = "http://127.0.0.1:18080"
$body = @{
  mode = "upsert"; matchBy = @("date","line")
  rows = @(@{ date="2026-11-28"; line="L1"; qty=1200; good_qty=1180 })
  dryRun = $true
} | ConvertTo-Json -Depth 5

$r = Invoke-RestMethod -Method Post -Uri "$base/api/agent/datasets/daily_output/rows" `
     -ContentType "application/json; charset=utf-8" -Headers @{ "X-FB-Request" = "1" } -Body $body
$r.data.confirmToken   # 给用户确认后：

$commit = ($body | ConvertFrom-Json); $commit.dryRun = $false
$commit | Add-Member confirmToken $r.data.confirmToken
Invoke-RestMethod -Method Post -Uri "$base/api/agent/datasets/daily_output/rows" `
  -ContentType "application/json; charset=utf-8" -Headers @{ "X-FB-Request" = "1" } `
  -Body ($commit | ConvertTo-Json -Depth 5)
```

## curl 示例

```bash
curl -s -X POST http://127.0.0.1:18080/api/agent/datasets/daily_output/rows \
  -H "Content-Type: application/json" -H "X-FB-Request: 1" \
  -d '{"mode":"upsert","matchBy":["date","line"],
       "rows":[{"date":"2026-11-28","line":"L1","qty":1200,"good_qty":1180}],
       "dryRun":true}'
# 确认后：dryRun:false + "confirmToken":"<上一步返回>"
```

## 错误码

| code | 含义 | 处理 |
|---|---|---|
| `DRY_RUN_REQUIRED` | 未 dryRun 或无 token | 先 dryRun |
| `CONFIRM_TOKEN_INVALID` | token 过期/与请求体不符 | 重新 dryRun 再提交 |
| `VALIDATION_FAILED` | 行校验失败 | 看 `details` 中 row/field/reason |
| `DATASET_NOT_FOUND` | 数据集不存在 | 核对 id（`GET /api/agent/datasets`） |
| `MATCH_KEY_REQUIRED` | 无主键且未给 matchBy | 补 `matchBy` |
| `ROWS_LIMIT` | 超 50000 行 | 分批提交 |
| `READ_DISABLED` | 明细读取未开启 | 请用户在设置中开 `agentReadRows` |
| `FORBIDDEN` | 非本机/无令牌 | 用令牌头 `X-FB-Token` 或回本机 |
| `BODY_TOO_LARGE` | 请求体超限 | 减小 rows / 分批 |
