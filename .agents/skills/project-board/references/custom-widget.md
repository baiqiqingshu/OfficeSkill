# 自定义控件协议（custom-widget.md）

内置控件无法满足需求时，在工程 `components/<name>.js` 中编写 ES Module 自定义控件。**无需编译**，`validate/pack` 会随工程打包，运行时从 `/custom/<name>.js` 加载。

## 文件与使用

- 文件名：`<name>.js`，`<name>` 必须是 kebab-case，正则 `^[a-z][a-z0-9-]{0,39}$`。
- 页面控件 `type` 直接写 `<name>` 即可使用。
- 运行时实际只强制要求 `export default` 且默认导出对象包含 `template`；`name/title/propsSchema` 字段可保留作说明，但当前版本不会从模块中读取它们，管理端对自定义控件使用通用 object 属性编辑器。
- 控件加载失败只影响该控件，不影响页面其他控件。

## 最小结构

```js
export default {
  // 必需：Vue 模板字符串（运行时编译，项目内置 Vue 完整版）
  template: `
    <div class="root">
      <div v-for="r in data.rows" :key="r.line" class="row">
        <span>{{ r.line }}</span>
        <strong>{{ fb.format.number(r.output) }}</strong>
      </div>
    </div>`,

  // 可选：CSS；注入前会自动添加 .fbc-<name> 作用域前缀
  css: `
    .root { height:100%; overflow:auto; display:flex; flex-direction:column; gap:8px; }
    .row { display:flex; justify-content:space-between; color:var(--fb-text); }
  `,

  // 可选：Vue setup。收到的 props 见下；返回对象合并入模板作用域
  setup(p) {
    return {}
  }
}
```

模板中自动可用的 `fb` 是 `window.FB`（见下）；`data/props/size/theme` 是 Vue props，可在模板直接引用。

## 注入 props

| 名称 | 类型 | 内容 |
|---|---|---|
| `data` | object | 控件查询结果 `{columns:[{key,title,format}], rows:[{col:val}...], meta:{}}` |
| `props` | object | 工程 JSON 中该控件的 `props` 对象 |
| `size` | object | `{width,height}`，控件容器像素尺寸，ResizeObserver 自动更新 |
| `theme` | string | 当前主题名（`steel` 浅色 / `graphite` 深色；兼容输入可能被归一化） |

多查询控件不会把整个 `{main,target}` 对象直接传给自定义模板；运行时根据 `widget.props.query` 选择命名查询，缺省取 `main`。若需要多查询，请在 props 中提供 `query` 指明使用哪一路。

## window.FB API

`window.FB` 是冻结对象：

| 成员 | 说明 |
|---|---|
| `fb.format.number(v, opts?)` | 数字格式化（千分位、tabular-nums） |
| `fb.format.percent(v, decimals?)` | 百分比 |
| `fb.format.date(v)` | 日期/日期时间（内部优先 datetime，再退回 date） |
| `fb.status(value, thresholds)` | 按阈值数组返回 `run/warn/alarm/stop/info` 或 `null`；支持 `lt/lte/gt/gte/eq` |
| `fb.echarts` | 已注册工业主题的 ECharts，可 `fb.echarts.init(el)` |
| `fb.theme.name` | 当前主题名 |
| `fb.theme.dark` | 是否深色 |
| `fb.theme.status` | 当前主题状态色对象 |
| `fb.theme.palette` | 当前主题数据色板 |

## 安全限制

- 禁止任何网络能力：不能 `fetch` / `XMLHttpRequest` / `WebSocket` / 动态 `import()` 外部地址；数据只能来自控件声明的 `query`。
- 模板含 `v-html`、`<script>`、`javascript:` 或内联事件（`onclick=` 等）会被拒绝加载。
- 工程 validate 会扫描外链；`http://www.w3.org` XML 命名空间除外。出现 `fetch(`、`XMLHttpRequest`、`WebSocket`、`eval(` 应视为不合规并消除。
- 素材只能通过 `/assets/<文件名>` 引用；服务自身只读接口可用相对路径 `/api/...`。
- 不要写死主题色；使用 `--fb-*` CSS 变量或 `fb.theme.palette/status`。

## css 作用域

`css` 字段在注入前自动用控件根类名 `.fbc-<name>` 做选择器前缀，样式不会泄漏到其他控件。编写时从根类或普通子选择器写起即可，例如：

```js
css: `
  .root { height:100%; }
  .row { border-bottom:1px solid var(--fb-border); }
`
```

注入后大致变为 `.fbc-line-capacity .root { ... }`。

## validate 检查项

| 检查 | 结果 |
|---|---|
| 组件必须是 `components/<name>.js` 且 name 为合法 kebab-case | 错误 |
| 文件包含 `export default` | 错误 |
| 出现外部 URL（w3.org 命名空间除外） | 错误 |
| 模板含 `v-html` / `<script>` / `javascript:` / 内联事件 | 运行时拒绝加载 |
| 其他协议字段缺失 | 当前不报错，但建议保留注释说明用途 |

## 完整示例

```js
export default {
  template: `
    <div class="root">
      <div v-for="r in rows" :key="r._label" class="row">
        <span class="name">{{ r._label }}</span>
        <div class="track"><div class="fill" :style="{width:r._pct+'%',background:r._color}"></div></div>
        <span class="num">{{ fb.format.number(r._value) }} / {{ fb.format.number(r._target) }}</span>
      </div>
      <div v-if="rows.length===0" class="empty">暂无数据</div>
    </div>`,
  css: `
    .root { display:flex; flex-direction:column; gap:10px; height:100%; overflow:auto; }
    .row { display:flex; align-items:center; gap:8px; font-size:14px; }
    .name { width:56px; color:var(--fb-text-2); flex:none; }
    .track { flex:1; height:16px; background:var(--fb-surface-2); border-radius:999px; overflow:hidden; }
    .fill { height:100%; }
    .num { width:110px; text-align:right; font-variant-numeric:tabular-nums; flex:none; }
    .empty { color:var(--fb-text-2); }
  `,
  setup(p) {
    const rows = () => {
      const label = p.props.labelField || 'line'
      const value = p.props.valueField || 'output'
      const target = p.props.targetField || 'plan'
      const ths = p.props.thresholds || [{ lt: .85, status:'alarm' }, { lt: 1, status:'warn' }, { status:'run' }]
      return ((p.data && p.data.rows) || []).map(r => {
        const v = Number(r[value]) || 0
        const t = Number(r[target]) || 0
        const ratio = t > 0 ? v / t : 0
        const st = fbStatus(ratio, ths)
        return { _label: r[label], _value: v, _target: t, _pct: Math.min(100, Math.round(ratio*100)), _color: fbColor(st) }
      })
    }
    const fbStatus = (v, ths) => window.FB.status(v, ths) || 'run'
    const fbColor = st => (window.FB.theme.status && window.FB.theme.status[st]) || window.FB.theme.palette[0]
    return { rows: rows() }
  }
}
```

注意：如果 rows 可能随筛选/刷新变化，`setup` 中应返回计算函数或使用 Vue `computed`；上例为了保持零依赖示例直接计算一次。需要图表时优先用 `fb.echarts`，不要引入外链图表库。
