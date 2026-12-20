# AI 伴学 Markdown 知识库存储实施方案

## 实施计划

参考 DataPanda Studio 的 `studio/backend/routers/research_docs.py` 及其调用的 `lib/research_docs/core.py`，采用 UTF-8、独立行 `---` 分隔的 YAML 头部和原样 Markdown 正文。

- v3 按原专题和分组层级保存 `topic.md`、`node.md`、`总结标题.md`。说明、笔记、总结正文分别从 `description`、`notes`、`content` 提取，其他字段进头部。保留 ID、时间、关联、标签和来源。
- 保留内部 `.records.json` 索引和 CLI、HTTP 的 JSON 协议。网页复制总结指向实际 `.md`，分组仍指向目录。
- 新库默认 v3。旧版 v1/v2 保持原格式读写；显式 `migrate` 先暂存、校验，再保留原件备份并切换，目标冲突不覆盖。附件、已有备份和非托管文件不参与转换。
- 独立临时库验证后，按完整路径和端口协调运行实例，更新安装，迁移指定 DataPanda 库，核对备份与全部记录后恢复后台服务。

## 文件示例

```markdown
---
id: example
createdAt: "2026-12-21T00:00:00Z"
updatedAt: "2026-12-21T00:00:00Z"
topicId: example-topic
nodeId: example-node
title: 阅读笔记
tags: [复习, 示例]
---
## 本次要点

正文可用普通 Markdown 阅读器直接打开。
```

采用 Studio 的文件结构，不套用研报字段。多行元信息采用双引号转义，避免其中的 `---` 被当作分隔符。程序不自动添加正文标题，不改变正文换行。通过伴学界面或 CLI 管理标题、关联和路径；不要手改索引或移动文件。

## 实施结果

停止目标库实例后，用新版程序执行 `& $exe --root $root migrate | Out-Host`。返回的 `backup` 指向包含原格式 `knowledge/` 的备份根目录。重复执行返回 `migrated: false`。旧程序无法直接读取新库，迁移后刷新页面并重新复制路径。

已在隔离库验证 v1/v2 迁移、同名冲突回滚、编辑改名、空正文和多行元信息。指定库 107 份文档经 Studio 的 `parse_frontmatter` 逐份解析，元信息和正文与原记录一致。备份中的 109 个文件与原始字节一致。已恢复服务并核对网页路径及渲染结果。
