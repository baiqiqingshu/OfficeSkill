# OfficeSkill 项目约定

## ai-study 同步安装

- 每次更新 `ai-study-src/` 或 `.agents/skills/ai-study/` 后，必须在仓库根执行 `node ai-study-src/build.mjs --install`，重新构建并同步安装到 `~/.agents/skills/ai-study/`。
- 只按清单更新技能自带的说明、程序和资源，禁止清空目标目录或镜像删除。保留用户知识库（包括 `knowledge/`、旧版 `data/`）、配置、备份及示例目录中的用户改动，不用示例数据覆盖现有记录，不对已有库执行 `init`。
- 同步后核对安装版本。若文件被占用、无法区分用户数据或当前授权不允许安装，停止并明确报告未同步项，待用户确认后再处理。
