# UML Studio 端点吸附与外部图导入

## 实施计划

1. 在 `layout.adjustments.edges` 中使用可选 `sourceAnchor`、`targetAnchor`（节点包围盒内 0–1 相对坐标），缺省保留自动布线；统一校验、渲染与导出。
2. 选中连线后拖动任一端，提示候选点，支持边缘吸附、回到中心自动连接、改接节点及取消。复用编辑历史，不改变旧图。
3. 内置离线转换脚本，解析 draw.io XML（含压缩页）与亿图图示 EDDX，生成本库可编辑 JSON，说明不支持的内容。
4. 独立验证构建、交互和转换结果，更新使用说明。推送 master 后由仓库工作流发布技能包。

## 编辑已有连线

在可编辑 HTML 中单击节点间的连线，拖动任一端的圆形手柄。靠近四边中点会吸附；按住 Alt 沿轮廓微调。拖到另一节点可改接，拖回节点中心可恢复该端自动布线，中心不是穿过文字的固定落点。空白处释放或按 Esc 取消。可用“恢复自动端点”清除两端固定位置，保留途经点。

例如将 `review` 连线起点固定在右边中点，终点由布局决定：

```json
{"layout":{"adjustments":{"edges":{"review":{"waypoints":[],"sourceAnchor":{"x":1,"y":0.5}}}}}}
```

`review` 是连线 ID；无 ID 时用 `edge-0` 等从零开始的索引键。相对坐标随节点移动和尺寸变化，途经点仍为画布绝对坐标。时序消息、鱼骨分支和里程碑不使用此模型。

## 从外部图迁移

在仓库根目录运行，示例将源文件和输出文件分开：

```sh
node .agents/skills/uml-studio/scripts/diagram.mjs input.eddx --save-json edraw.json --out edraw.html
node .agents/skills/uml-studio/scripts/diagram.mjs input.drawio --save-json drawio.json --out drawio.html
```

只需 JSON 时可省略 `--out`。draw.io 也可使用 `.xml`，支持裸 `mxGraphModel` 和含压缩或未压缩页面的 `mxfile`。亿图图示请使用 `.eddx`，不要直接将旧二进制文件改名。

每个可解析页面转为一张 `flowchart`，可继续在工作台编辑。转换保留可映射的标签、节点位置、连接关系和折点，不推断类关系等 UML 语义。亿图组合图形可能展开；请根据终端警告核对推断的端点、未连接的线条和跳过的页面。

导入时先试渲染各页。若原布局无法布线，仅对失败页依次放宽途经点、位置与尺寸、剩余布局约束，每次重试成功即停止。此时请对照原图检查排版。

## 验证记录

- 浏览器鼠标验证：边中点吸附、拖回中心、恢复自动端点、改接和 Ctrl+Z 撤销通过。
- 普通与压缩 draw.io 样例均读出 3 个节点、2 条连线。真实 EDDX 流程图读出 15 个节点、17 条连线，验证时触发布局降级并保留锚点。三份 HTML 回读均与输出 JSON 一致。
- 现有连线路由、标签和交叉处理回归 18 项通过。
