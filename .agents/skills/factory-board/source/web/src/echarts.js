// ECharts 统一主题：fb-steel / fb-graphite，以及通用 EChart 组件
import * as echarts from 'echarts'
import { PALETTE, STATUS_COLORS } from './util.js'

function themeTokens(dark) {
  return dark ? {
    text: '#E6E8EB', text2: '#9AA3AD', grid: '#2A2F35', border: '#2E343B',
    surface: '#1E2227', accent: '#5B8DB8'
  } : {
    text: '#1F2328', text2: '#59636E', grid: '#E3E6EA', border: '#D5D9DE',
    surface: '#FFFFFF', accent: '#2F5D8A'
  }
}

function registerTheme(name, dark) {
  const t = themeTokens(dark)
  echarts.registerTheme(name, {
    color: PALETTE,
    backgroundColor: 'transparent',
    textStyle: { color: t.text, fontFamily: 'Microsoft YaHei, PingFang SC, sans-serif' },
    title: { textStyle: { color: t.text, fontSize: 14 } },
    grid: { top: 36, left: 48, right: 24, bottom: 30, containLabel: false },
    legend: {
      textStyle: { color: t.text2, fontSize: 12 },
      inactiveColor: t.text2, pageIconColor: t.accent, pageTextStyle: { color: t.text2 },
      animation: false
    },
    tooltip: {
      backgroundColor: t.surface,
      borderColor: t.border, borderWidth: 1,
      textStyle: { color: t.text, fontSize: 12 },
      axisPointer: { lineStyle: { color: t.border } }
    },
    categoryAxis: {
      axisLine: { lineStyle: { color: t.border } },
      axisTick: { lineStyle: { color: t.border } },
      axisLabel: { color: t.text2, fontSize: 11 },
      splitLine: { show: false }
    },
    valueAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: t.text2, fontSize: 11 },
      splitLine: { lineStyle: { color: t.grid } }
    },
    line: { symbolSize: 5, lineStyle: { width: 2 } },
    bar: { barMaxWidth: 40 },
    pie: { label: { color: t.text2, fontSize: 11 } },
    gauge: {
      axisLine: { lineStyle: { color: [[1, t.grid]] } },
      axisLabel: { color: t.text2 },
      axisTick: { lineStyle: { color: t.text2 } },
      splitLine: { lineStyle: { color: t.text2 } },
      title: { color: t.text2 },
      detail: { color: t.text, fontFamily: 'Bahnschrift, Segoe UI, sans-serif' }
    }
  })
}
registerTheme('fb-steel', false)
registerTheme('fb-graphite', true)

export function themeName(t) { return t === 'graphite' ? 'fb-graphite' : 'fb-steel' }
export { echarts }

// 通用图表组件：props {option, theme}
export const EChart = {
  name: 'EChart',
  props: { option: Object, theme: { type: String, default: 'steel' } },
  template: '<div ref="el" style="flex:1;min-height:0;width:100%"></div>',
  mounted() {
    this._chart = echarts.init(this.$refs.el, themeName(this.theme), { renderer: 'canvas' })
    if (this.option) this._chart.setOption(this.option, true)
    this._ro = new ResizeObserver(() => this._chart && this._chart.resize())
    this._ro.observe(this.$refs.el)
  },
  beforeUnmount() {
    if (this._ro) this._ro.disconnect()
    if (this._chart) { this._chart.dispose(); this._chart = null }
  },
  watch: {
    option: {
      deep: true,
      handler(o) { if (this._chart && o) this._chart.setOption(o, true) }
    },
    theme(t) {
      if (this._chart) { this._chart.dispose(); this._chart = echarts.init(this.$refs.el, themeName(t), { renderer: 'canvas' }); if (this.option) this._chart.setOption(this.option, true) }
    }
  }
}
