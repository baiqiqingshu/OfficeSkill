# Vue 单文件组件

以包含组件、路由和 API 封装的工程为根。沿用主文档的 `CG`、`ROOT`。

```bash
"$CG" search 'withRowKeys' -p "$ROOT"
"$CG" callers 'withRowKeys' -p "$ROOT"
"$CG" callees 'doQuery' -p "$ROOT"
"$CG" context 'PermissionQuery' -p "$ROOT" -n 5 --no-code
```

核对命中的 `.vue` 文件和行号，区分不同组件中的同名函数。沿模板事件、脚本函数、store、请求封装逐段核实；请求前缀、代理重写及动态参数以配置和源码为准。前后端分仓时分别查询，以 HTTP 方法和最终路径对齐，不假设存在跨仓调用边。类型改动用项目已有的类型检查或构建验证。
