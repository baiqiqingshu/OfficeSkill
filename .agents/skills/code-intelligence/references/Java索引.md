# Java / Spring Boot

从 Maven 聚合 POM 或 Gradle settings 所在目录建索引，先确认相关模块都属于该工程。沿用主文档的 `CG`、`ROOT`。

```bash
MSYS2_ARG_CONV_EXCL='/api/' "$CG" search '/api/permissions/query' -p "$ROOT"
"$CG" callees 'PermissionController.query' -p "$ROOT"
"$CG" callers 'PermissionService.query' -p "$ROOT"
"$CG" impact 'PermissionService.query' -p "$ROOT"
```

Git Bash 会把 `/api/...` 当路径转换，换前缀时同步调整排除值。路由结果先核对 HTTP 方法、类和方法两级映射；同名方法核对包、参数和接收者。接口注入检查实现、Profile、Qualifier 和条件装配。MyBatis 核对 XML namespace、语句 id 和动态分支。重载、代理、反射和生成代码不能只凭图谱决定重构范围。
