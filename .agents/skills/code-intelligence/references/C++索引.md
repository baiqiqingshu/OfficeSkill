# C++ 调用关系

工程根应同时覆盖头文件和实现文件。沿用主文档的 `CG`、`ROOT`。

```bash
"$CG" search 'ManifestStartup' -p "$ROOT"
"$CG" callers 'Apply' -p "$ROOT"
"$CG" callees 'run_manifest' -p "$ROOT"
```

核对命名空间、类名、签名和定义位置；`[references]` 可能只是类型引用，不等同于函数调用。修改头文件后同步并复查依赖源文件。宏、模板、虚调用、函数指针和条件编译需结合实际构建配置、编译器或 clangd 验证；有 `compile_commands.json` 时核对目标翻译单元的参数。
