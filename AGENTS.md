# OfficeSkill 项目约定

## ai-study 同步安装

- 更新前按程序完整路径核对占用。只需协调使用待替换 EXE 的实例，按各自的 `--root` 和 `--port` 正常停止，更新后恢复原启动方式；不要按进程名批量停服或影响其他版本。
- 每次更新 `ai-study-src/` 或 `.agents/skills/ai-study/` 后，在仓库根执行 `node ai-study-src/build.mjs --install`，只向 `~/.agents/skills/ai-study/` 安装 `bin/ai-study.exe`、`SKILL.md` 和 `THIRD_PARTY_NOTICES.txt`。
- 严禁将程序复制到 `demo/` 或任何知识库目录。禁止删除用户文件、清空目标目录或镜像删除。保留用户知识库（包括 `knowledge/`、旧版 `data/`）、配置、备份及示例目录中的用户改动，不用示例数据覆盖现有记录，不对已有库执行 `init`。
- 同步后核对安装版本。若文件被占用、无法区分用户数据或当前授权不允许安装，停止并明确报告未同步项，待用户确认后再处理。
