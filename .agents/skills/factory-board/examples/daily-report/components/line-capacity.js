// 自定义控件示例：产线产能达成条
// 按 references/custom-widget.md 协议编写：无外链、无 fetch、数据只来自控件 query。
export default {
  name: 'line-capacity',
  title: '产线产能达成',
  propsSchema: {
    type: 'object',
    properties: {
      valueField: { type: 'string', title: '数值字段（度量 as）' },
      targetField: { type: 'string', title: '目标字段（度量 as）' },
      labelField: { type: 'string', title: '标签字段（维度 as）' },
      thresholds: { type: 'array', title: '阈值着色' }
    },
    required: ['valueField']
  },
  // css 注入前自动加 .line-capacity 作用域前缀
  css: `
    .line-capacity { display:flex; flex-direction:column; gap:10px; height:100%; overflow:auto; }
    .line-capacity .row { display:flex; align-items:center; gap:8px; font-size:14px; }
    .line-capacity .name { width:44px; color:var(--fb-text-2); flex:none; }
    .line-capacity .track { flex:1; height:16px; background:var(--fb-grid); border-radius:2px; overflow:hidden; }
    .line-capacity .fill { height:100%; transition:width .2s; }
    .line-capacity .fill.run   { background:#2E9E5B; }
    .line-capacity .fill.warn  { background:#D9A21B; }
    .line-capacity .fill.alarm { background:#D0453B; }
    .line-capacity .num { width:96px; text-align:right; font-variant-numeric:tabular-nums; flex:none; }
  `,
  props: ['data', 'props', 'size', 'theme'],
  template: `
    <div class="line-capacity">
      <div v-for="r in rows" :key="r._label" class="row">
        <span class="name">{{ r._label }}</span>
        <div class="track"><div class="fill" :class="r._status" :style="{width: r._pct + '%'}"></div></div>
        <span class="num">{{ fb.format.number(r._value) }} / {{ fb.format.number(r._target) }}</span>
      </div>
      <div v-if="rows.length === 0" style="color:var(--fb-text-2)">暂无数据</div>
    </div>`,
  setup(p) {
    const fb = window.FB
    const get = (r, k) => (r && (r[k] !== undefined ? r[k] : (r[0] !== undefined ? null : undefined)))
    const rows = () => {
      const list = (p.data && p.data.rows) || []
      const label = p.props.labelField || 'line'
      const vf = p.props.valueField
      const tf = p.props.targetField || 'plan'
      const ths = p.props.thresholds || [{ lt: 0.85, status: 'alarm' }, { lt: 1, status: 'warn' }, { status: 'run' }]
      return list.map(r => {
        const v = Number(r[vf]) || 0
        const t = Number(r[tf]) || 0
        const ratio = t > 0 ? v / t : 0
        return {
          _label: r[label],
          _value: v,
          _target: t,
          _pct: Math.min(100, Math.round(ratio * 100)),
          _status: fb.status(ratio, ths)
        }
      })
    }
    return { fb, rows: rows() }
  }
}
