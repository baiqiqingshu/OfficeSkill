---
name: factory-board
description: 旧版 factory-board（工厂看板）兼容入口。用户指定 factory-board 时使用，与同级 project-board 共用运行时、工程和示例。
---

# 工厂看板

加载 [project-board](../project-board/SKILL.md)，从该目录运行各项命令。不要在两个目录分别创建工程或复制运行时。若单独安装了此入口，请从同一发布包安装同级 `project-board`。

- MySQL、PostgreSQL 或自编同步脚本：使用 `../project-board/sync/`。
- 内网 Docker 交付：使用 `../project-board/deploy/`。
- 多维表格、树形任务与个人视图：参考 `../project-board/examples/tree-board/`。
