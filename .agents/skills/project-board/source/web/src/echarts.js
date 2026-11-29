// ECharts 统一主题：fb-steel（浅色）/ fb-graphite（深色），以及通用 EChart 组件
import * as echarts from 'echarts'
import { paletteOf, statusHex, isDarkTheme, isElement, observeResize } from './util.js'

const FONT = '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Segoe UI",sans-serif'

// 图表用到的真实色值（Canvas 无法读取 CSS 变量，必须与 theme.css 保持一致）
export function chartTokens(theme) {
  const dark = isDarkTheme(theme)
  return dark ? {
    dark, text: '#E7EBF1', text2: '#9AA6B8', text3: '#6F7B8E', grid: '#222A35', border: '#364152',
    surface: '#161B22', surface2: '#1B212A', accent: '#5B9BFF', palette: paletteOf(true), status: statusHex(true)
  } : {
    dark, text: '#1B2230', text2: '#566176', text3: '#8591A5', grid: '#EBEEF3', border: '#CBD2DC',
    surface: '#FFFFFF', surface2: '#F7F9FB', accent: '#2F6FDE', palette: paletteOf(false), status: statusHex(false)
  }
}

export function alpha(hex, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`
}

function registerTheme(name, themeKey) {
  const t = chartTokens(themeKey)
  echarts.registerTheme(name, {
    color: t.palette,
    backgroundColor: 'transparent',
    textStyle: { color: t.text2, fontFamily: FONT, fontSize: 12 },
    animationDuration: 420,
    animationDurationUpdate: 260,
    animationEasing: 'cubicOut',
    title: { textStyle: { color: t.text, fontSize: 14, fontFamily: FONT } },
    grid: { top: 44, left: 8, right: 16, bottom: 8, containLabel: true },
    legend: {
      top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, itemGap: 16,
      textStyle: { color: t.text2, fontSize: 12 },
      inactiveColor: t.border, pageIconColor: t.accent, pageIconInactiveColor: t.border,
      pageTextStyle: { color: t.text2 }, animation: false
    },
    tooltip: {
      confine: true, backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, padding: [10, 12],
      textStyle: { color: t.text, fontSize: 12, fontFamily: FONT },
      extraCssText: `border-radius:10px;box-shadow:0 8px 24px ${t.dark ? 'rgba(0,0,0,.5)' : 'rgba(16,24,40,.14)'};`,
      axisPointer: {
        lineStyle: { color: t.border, width: 1 },
        crossStyle: { color: t.border },
        shadowStyle: { color: t.dark ? 'rgba(255,255,255,.04)' : 'rgba(16,24,40,.05)' }
      }
    },
    categoryAxis: {
      axisLine: { lineStyle: { color: t.border } },
      axisTick: { show: false },
      axisLabel: { color: t.text2, fontSize: 12, hideOverlap: true },
      splitLine: { show: false }
    },
    valueAxis: {
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: t.text3, fontSize: 11 },
      splitLine: { lineStyle: { color: t.grid } }
    },
    line: { symbol: 'circle', symbolSize: 6, smooth: true, lineStyle: { width: 2.5 } },
    bar: { barMaxWidth: 28 },
    pie: { label: { color: t.text2, fontSize: 12 } },
    gauge: {
      axisLine: { lineStyle: { color: [[1, t.grid]] } },
      axisLabel: { color: t.text3 }, axisTick: { show: false }, splitLine: { show: false },
      title: { color: t.text2 },
      detail: { color: t.text, fontFamily: '"Bahnschrift","Segoe UI",sans-serif' }
    },
    radar: {
      axisName: { color: t.text2, fontSize: 12 },
      splitLine: { lineStyle: { color: t.grid } },
      axisLine: { lineStyle: { color: t.grid } },
      splitArea: { show: false }
    },
    visualMap: { textStyle: { color: t.text2 } }
  })
}
registerTheme('fb-steel', 'steel')
registerTheme('fb-graphite', 'graphite')

export function themeName(t) { return isDarkTheme(t) ? 'fb-graphite' : 'fb-steel' }
export { echarts }

// 通用图表组件：props {option, theme}
export const EChart = {
  name: 'EChart',
  props: { option: Object, theme: { type: String, default: 'steel' } },
  template: '<div ref="el" style="flex:1;min-height:0;width:100%;min-width:0"></div>',
  mounted() {
    this.setup()
    // 个别 WebView2/异步组件场景下 mounted 早期 ref 可能尚未就绪；补做一次安全初始化。
    if (!this._chart || !this._ro) this.$nextTick(() => { if (!this._destroyed) this.setup() })
  },
  beforeUnmount() {
    this._destroyed = true
    if (this._ro) { this._ro.disconnect(); this._ro = null }
    cancelAnimationFrame(this._raf)
    if (this._chart) { this._chart.dispose(); this._chart = null }
  },
  methods: {
    setup() {
      const el = this.$refs.el
      if (!isElement(el)) return
      if (!this._chart) this.create()
      if (!this._ro) {
        this._ro = observeResize(el, () => {
          cancelAnimationFrame(this._raf)
          this._raf = requestAnimationFrame(() => { if (this._chart) this._chart.resize() })
        })
      }
    },
    create() {
      const el = this.$refs.el
      if (!isElement(el)) return
      if (this._chart) this._chart.dispose()
      this._chart = echarts.init(el, themeName(this.theme), { renderer: 'canvas' })
      if (this.option) this._chart.setOption(this.option, true)
    }
  },
  watch: {
    // option 在数据变化时整体重建，使用浅比较即可，避免对大数组做深度遍历
    option(o) { if (this._chart && o) this._chart.setOption(o, true) },
    theme() { this.create() }
  }
}
