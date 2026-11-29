# 自定义控件协议（custom-widget.md）

内置控件无法满足需求时（特殊图形、复合布局、行业惯用展示），在工程 `components/<name>.js` 中编写 ES Module 自定义控件。**无需编译，validate/pack 直接打包**。

## 文件与使用

- 路径：`components/<name>.js`，`<name>` 为 kebab-case，且与文件内 `name` 字段一致。
- 使用：页面控件的 `type` 写该组件名即可，例如 `"type": "line-capacity"`。
- 自定义控件同样出现在管理端控件面板，属性表单由 `propsSchema` 自动生成。

## 协议结构

```js
export default {
  // 必填：组件名，与文件名一致，kebab-case
  name: 'line-capacity',
  // 必填：控件面板中的中文名
  title: '产线产能对比',
  // 必填：props 的 JSON Schema（type:'object' 起步）
  propsSchema: {
    type: 'object',
    properties: {
      target: { type: 'number', title: '目标产能' },
      showLabel: { type: 'boolean', title: '显示标签' }
    }
  },
  // 可选：CSS，注入前会自动加控件根类名作用域前缀
  css: `.line-capacity .row { display:flex; gap:8px; align-items:center; }
        .line-capacity .bar { height:14px; background:var(--fb-accent); }`,
  // 声明式 props（Vue），运行时会注入
  props: ['data', 'props', 'size', 'theme'],
  // Vue 模板字符串（运行时编译，需 Vue 完整版，已内置）
  template: `
    <div class="line-capacity">
      <div v-for="r in data.rows" :key="r.line" class="row">
        <span>{{ r.line }}</span>
        <div class="bar" :style="{width: (r.output / props.target * 100) + '%'}"></div>
        <span>{{ fb.format.number(r.output) }}</span>
      </div>
    </div>`,
  // Vue setup；返回的对象合并入模板作用域
  setup(p) {
    return { fb: window.FB }
  }
}
```

## 运行时注入

| 注入项 | 内容 |
|---|---|
| `data` | 控件查询结果：`{columns:[{key,title,format}], rows:[{col:val}…], meta:{}}`；多查询时为 `{main:{…}, target:{…}}` |
| `props` | 管理端/工程 JSON 中 `props` 的值（经 propsSchema 校验后的对象） |
| `size` | `{width, height}` 控件容器像素尺寸 |
| `theme` | 当前主题 token（`{name:'graphite', tokens:{'--fb-bg':…}}` 等） |

## window.FB API

| 成员 | 说明 |
|---|---|
| `fb.format.number(v, opts?)` | 数字格式化（千分位、tabular-nums） |
| `fb.format.percent(v, decimals?)` | 百分比 |
| `fb.format.date(v, fmt?)` | 日期 |
| `fb.status(value, thresholds)` | 按阈值语法返回 `run/warn/alarm/down/info`，用于状态色 |
| `fb.echarts` | 已注册工业主题的 ECharts，可自绘任意图表：`fb.echarts.init(el)` |
| `fb.theme` | 当前主题名 |

**没有也禁止任何网络能力**：不能 `fetch`/`XMLHttpRequest`/`WebSocket`/`import()` 外部地址；数据只能来自控件声明的 `query`。素材走 `/assets/<文件>`，服务自身接口走相对路径 `/api/...`（也只应读浏览端只读接口）。

## css 作用域

`css` 字段在注入前自动用控件根类名（`name`）做作用域前缀，样式不会泄漏到其他控件。样式只使用 `--fb-*` CSS 变量与 design.md 色板，保证两套主题下都正常。

## validate 检查项

| 检查 | 级别 |
|---|---|
| 文件名与 `name` 一致、kebab-case | 错误 |
| 存在 `export default`、含 `propsSchema`/`template` 等基本字段 | 错误 |
| 出现 `http://`/`https://` 外链（w3.org 命名空间除外） | 错误 |
| 出现 `fetch(`、`XMLHttpRequest`、`WebSocket`、外部地址 `import(`、`eval(` | 告警（建议消除） |

## 完整示例

见 `examples/daily-report/components/line-capacity.js`：产线产能对比条，使用 `data.rows`、`fb.format`、`fb.status`、阈值着色与 css 作用域，无外链无 fetch。

## 常见错误

- 控件报错占位：多为模板语法错误、`data.rows` 中列名写错（对照 query 的 `as`）。加载失败只影响该控件，不影响页面其他控件。
- `propsSchema` 声明的字段才能在管理端属性表单中编辑；工程 JSON 里的 `props` 可直接写但会被 schema 校验。
- 需要图表时优先用 `fb.echarts`，主题 token 已注册，不要自己引配色硬编码主题色。
