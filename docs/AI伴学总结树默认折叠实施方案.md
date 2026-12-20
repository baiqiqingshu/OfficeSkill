# AI 伴学总结树默认折叠实施方案

## 背景

「总结文档」页侧栏导航树由 `ai-study-src/web/study.js` 的 `archive()` → `directory()` 渲染。当前每个分组目录的默认折叠状态为 `body.hidden = depth > 0 && !items.length`：专题根（depth 0）恒展开，含总结的子目录也全部展开。总结一多整棵树铺满侧栏，需要改为默认折叠。

## 实施约定

- 所有分组目录（专题根、节点目录、未归类）默认折叠，不再区分层级深度。
- 为让右侧阅读区当前显示的总结在树中可定位，仅展开其所在祖先链：判断条件为 `branch.items.includes(selected)`，selected 为当前选中的总结条目。
- 处于筛选状态（搜索词、节点筛选、更新日期范围）时维持原逻辑：含命中总结的目录自动展开、无命中目录折叠，保证筛选结果可见。
- 目录行手动点击仍展开/折叠，行尾复制续学提示不受影响；折叠状态不持久化，`load()` 重渲染后回到默认。
- 改完执行 `node ai-study-src/build.mjs --install`（仓库根目录）重编译 exe 并同步 `~/.agents/skills/ai-study/`。

## 实施结果

`directory()` 中默认折叠判定由 `depth > 0 && !items.length` 改为 `filtering ? !items.length : !(selected && items.includes(selected))`（`ai-study-src/web/study.js`）。未筛选时打开总结文档页，仅当前阅读总结所在专题与节点路径展开，其余分组目录均折叠；筛选时命中目录照常展开。已通过 `node ai-study-src/build.mjs --install` 重编译并同步安装目录，两处 `ai-study.exe` SHA256 一致。
