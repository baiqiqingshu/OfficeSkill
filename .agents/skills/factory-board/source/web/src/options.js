// 各图表控件的 option 构建器
// 查询结果形态：{columns:[{key,title}],rows:[{...}]} 或多查询 {main:{...},target:{...}}
import { PALETTE, STATUS_COLORS, fmtValue, fmtPercent, fmtNumber, statusOf, deepMerge } from './util.js'

export function firstResult(data) {
  if (!data) return null
  if (data.columns || data.rows) return data
  if (data.main) return data.main
  const keys = Object.keys(data)
  for (const k of keys) if (data[k] && (data[k].columns || data[k].rows)) return data[k]
  return null
}
export function resultOf(data, name) {
  if (!data) return null
  if (name && data[name]) return data[name]
  return firstResult(data)
}
export function colKey(c) { return typeof c === 'string' ? c : (c.key || c.as || c.field) }
export function colTitle(c) { return typeof c === 'string' ? c : (c.title || c.key || c.as || c.field) }
export function rowsOf(res) {
  if (!res || !res.rows) return []
  const cols = (res.columns || []).map(colKey)
  return res.rows.map(r => {
    if (Array.isArray(r)) {
      const o = {}
      cols.forEach((k, i) => { o[k] = r[i] })
      return o
    }
    return r
  })
}
function titleMap(res) {
  const m = {}
  for (const c of res && res.columns || []) m[colKey(c)] = colTitle(c)
  return m
}
function measureFormat(res, key) {
  for (const c of res && res.columns || []) {
    if (colKey(c) === key && typeof c === 'object' && c.format) return c.format
  }
  return null
}
const axLabel = v => (v === null || v === undefined ? '' : String(v))

export function axisOption({ res, x, series, horizontal = false, stack = false, area = false, rightSeries = [], rightAxisFormat, targetLine, props = {} }) {
  const rows = rowsOf(res)
  const tm = titleMap(res)
  const cats = rows.map(r => axLabel(r[x]))
  const left = series.filter(s => !rightSeries.includes(s))
  const mkSeries = (key, type, yAxisIndex) => ({
    name: tm[key] || key,
    type,
    data: rows.map(r => r[key]),
    yAxisIndex,
    stack: stack ? 'total' : undefined,
    areaStyle: area ? { opacity: 0.15 } : undefined,
    barMaxWidth: 36,
    markLine: targetLine ? {
      symbol: 'none', silent: true,
      lineStyle: { type: 'dashed', color: STATUS_COLORS.info },
      label: { formatter: (targetLine.label || '目标') + ' {c}', fontSize: 11 },
      data: [{ yAxis: targetLine.value }]
    } : undefined
  })
  const valueAxis = i => ({
    type: 'value',
    axisLabel: { fontSize: 11, formatter: v => (rightAxisFormat && i === 1) ? (rightAxisFormat === 'percent' ? fmtPercent(v, 0) : v) : fmtNumber(v) },
    splitLine: { show: i === 0 }
  })
  const opt = {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, type: 'scroll' },
    xAxis: horizontal
      ? valueAxis(0)
      : { type: 'category', data: cats, axisLabel: { fontSize: 11, rotate: cats.length > 12 ? 30 : 0 } },
    yAxis: horizontal
      ? { type: 'category', data: cats, inverse: true, axisLabel: { fontSize: 11 } }
      : [valueAxis(0), ...(rightSeries.length ? [valueAxis(1)] : [])],
    series: [
      ...left.map(k => mkSeries(k, props.seriesTypes && props.seriesTypes[k] || (area ? 'line' : (horizontal ? 'bar' : 'bar')), 0)),
      ...rightSeries.map(k => mkSeries(k, 'line', 1))
    ]
  }
  return opt
}

export function lineOption(res, props) {
  const s = props.series || []
  const opt = {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, type: 'scroll' },
    xAxis: { type: 'category', data: [] },
    yAxis: { type: 'value' },
    series: []
  }
  const rows = rowsOf(res)
  const tm = titleMap(res)
  opt.xAxis.data = rows.map(r => axLabel(r[props.x]))
  opt.series = s.map((k, i) => ({
    name: tm[k] || k, type: 'line', smooth: !!props.smooth,
    data: rows.map(r => r[k]),
    areaStyle: props.area ? { opacity: 0.15 } : undefined,
    markLine: props.targetLine ? {
      symbol: 'none', silent: true, lineStyle: { type: 'dashed', color: STATUS_COLORS.info },
      data: [{ yAxis: props.targetLine.value }], label: { fontSize: 11 }
    } : undefined
  }))
  return opt
}

export function barOption(res, props) {
  return axisOption({ res, x: props.x, series: props.series || [], horizontal: props.horizontal, stack: props.stack, targetLine: props.targetLine, props })
}

export function comboOption(res, props) {
  const rows = rowsOf(res)
  const tm = titleMap(res)
  const cats = rows.map(r => axLabel(r[props.x]))
  const rightFmt = props.rightAxisFormat
  return {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, type: 'scroll' },
    xAxis: { type: 'category', data: cats, axisLabel: { fontSize: 11, rotate: cats.length > 12 ? 30 : 0 } },
    yAxis: [
      { type: 'value', axisLabel: { fontSize: 11, formatter: v => fmtNumber(v) } },
      { type: 'value', splitLine: { show: false }, axisLabel: { fontSize: 11, formatter: v => rightFmt === 'percent' ? fmtPercent(v, 0) : fmtNumber(v) } }
    ],
    series: [
      ...(props.bars || []).map(k => ({ name: tm[k] || k, type: 'bar', barMaxWidth: 36, data: rows.map(r => r[k]) })),
      ...(props.lines || []).map(k => ({ name: tm[k] || k, type: 'line', yAxisIndex: 1, data: rows.map(r => r[k]) }))
    ]
  }
}

export function pieOption(res, props) {
  const rows = rowsOf(res)
  const tm = titleMap(res)
  const nameF = props.name, valF = props.value
  let items = rows.map(r => ({ name: axLabel(r[nameF]), value: Number(r[valF]) || 0 }))
  const max = props.maxSlices || 6
  items.sort((a, b) => b.value - a.value)
  if (items.length > max) {
    const rest = items.splice(max - 1)
    items.push({ name: '其他', value: rest.reduce((s, x) => s + x.value, 0) })
  }
  return {
    tooltip: { trigger: 'item', formatter: '{b}: {c}（{d}%）' },
    legend: { top: 0, type: 'scroll' },
    series: [{
      type: 'pie',
      radius: props.donut === false ? '62%' : ['38%', '62%'],
      center: ['50%', '56%'],
      data: items,
      label: { fontSize: 11 },
      itemStyle: { borderColor: 'transparent' }
    }]
  }
}

export function paretoOption(res, props) {
  const rows = rowsOf(res)
  const nameF = props.name, valF = props.value
  const tm = titleMap(res)
  // 若查询已带 pareto 后处理，可能有累计占比列；否则前端计算
  const cumKey = (res && (res.columns || []).map(colKey).find(k => /cum/i.test(k))) || null
  let items = rows.map(r => ({ name: axLabel(r[nameF]), value: Number(r[valF]) || 0, cum: cumKey ? r[cumKey] : null }))
  items.sort((a, b) => b.value - a.value)
  const total = items.reduce((s, x) => s + x.value, 0)
  let acc = 0
  const cums = items.map(x => {
    if (x.cum !== null && x.cum !== undefined) { const c = Number(x.cum); return c <= 1 ? c * 100 : c }
    acc += x.value
    return total ? acc / total * 100 : 0
  })
  return {
    tooltip: { trigger: 'axis' },
    legend: { top: 0 },
    xAxis: { type: 'category', data: items.map(x => x.name), axisLabel: { fontSize: 11, rotate: items.length > 6 ? 30 : 0 } },
    yAxis: [
      { type: 'value', axisLabel: { fontSize: 11, formatter: v => fmtNumber(v) } },
      { type: 'value', max: 100, splitLine: { show: false }, axisLabel: { fontSize: 11, formatter: '{value}%' } }
    ],
    series: [
      { name: tm[valF] || '数量', type: 'bar', barMaxWidth: 36, data: items.map(x => x.value) },
      {
        name: '累计占比', type: 'line', yAxisIndex: 1, data: cums.map(v => Math.round(v * 10) / 10),
        markLine: { symbol: 'none', silent: true, lineStyle: { type: 'dashed', color: STATUS_COLORS.warn }, data: [{ yAxis: 80 }], label: { formatter: '80%', fontSize: 11 } }
      }
    ]
  }
}

export function gaugeOption(res, props) {
  const rows = rowsOf(res)
  const v = rows.length ? Number(rows[0][props.value]) : (Number(props.value) || 0)
  const min = props.min ?? 0, max = props.max ?? 1
  // 分段阈值着色
  const segs = []
  if (Array.isArray(props.thresholds) && props.thresholds.length) {
    let prev = min
    for (const t of props.thresholds) {
      const bound = t.lt !== undefined ? t.lt : (t.lte !== undefined ? t.lte : max)
      const pct = Math.min(1, Math.max(0, (bound - min) / (max - min)))
      segs.push([pct, STATUS_COLORS[t.status] || PALETTE[0]])
      prev = bound
    }
    if (segs.length && segs[segs.length - 1][0] < 1) segs.push([1, STATUS_COLORS.stop])
  } else {
    segs.push([1, PALETTE[0]])
  }
  return {
    series: [{
      type: 'gauge', min, max,
      axisLine: { lineStyle: { width: 14, color: segs } },
      pointer: { width: 4 }, axisTick: { distance: -14, length: 5 }, splitLine: { distance: -14, length: 14 },
      axisLabel: { distance: 18, fontSize: 10, formatter: v => props.format === 'percent' ? Math.round(v * 100) + '%' : String(v) },
      detail: {
        fontSize: 26, offsetCenter: [0, '70%'], valueAnimation: false,
        formatter: x => fmtValue(x, props.format, { decimals: props.decimals }) + (props.unit ? ' ' + props.unit : '')
      },
      data: [{ value: v }]
    }]
  }
}

// SPC：后端 post spc 返回 meta {subgroups:[{x,mean,ucl,lcl,cl,ooc}],cp,cpk} 或 rows 直接含均值/限值列
export function spcOption(res, props) {
  const meta = (res && res.meta) || {}
  const subs = meta.subgroups || []
  let xs = [], means = [], ucl = [], lcl = [], cl = [], ooc = []
  if (subs.length) {
    subs.forEach(s => { xs.push(axLabel(s.x ?? s.group)); means.push(s.mean); ucl.push(s.ucl); lcl.push(s.lcl); cl.push(s.cl); ooc.push(s.ooc || s.outOfControl) })
  } else {
    const rows = rowsOf(res)
    const f = props || {}
    rows.forEach(r => {
      xs.push(axLabel(r[f.x || 'x'])); means.push(r[f.mean || 'mean'])
      ucl.push(r[f.ucl || 'ucl']); lcl.push(r[f.lcl || 'lcl']); cl.push(r[f.cl || 'cl'])
      ooc.push(r.ooc)
    })
  }
  const markData = []
  means.forEach((m, i) => { if (ooc[i] || (ucl[i] != null && m > ucl[i]) || (lcl[i] != null && m < lcl[i])) markData.push({ coord: [i, m], itemStyle: { color: STATUS_COLORS.alarm } }) })
  const limStyle = { type: 'dashed', width: 1 }
  return {
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: xs, axisLabel: { fontSize: 10 } },
    yAxis: { type: 'value', scale: true, axisLabel: { fontSize: 11 } },
    series: [
      { name: '均值', type: 'line', data: means, symbolSize: 6, markPoint: { data: markData, symbolSize: 10, symbol: 'circle', label: { show: false } } },
      { name: 'UCL', type: 'line', data: ucl, symbol: 'none', lineStyle: { ...limStyle, color: STATUS_COLORS.alarm }, tooltip: { show: false } },
      { name: 'LCL', type: 'line', data: lcl, symbol: 'none', lineStyle: { ...limStyle, color: STATUS_COLORS.alarm }, tooltip: { show: false } },
      { name: 'CL', type: 'line', data: cl, symbol: 'none', lineStyle: { ...limStyle, color: STATUS_COLORS.info }, tooltip: { show: false } }
    ],
    graphic: meta.cp !== undefined ? [{
      type: 'text', right: 8, top: 4,
      style: { text: `Cp ${Number(meta.cp).toFixed(2)}  Cpk ${Number(meta.cpk).toFixed(2)}`, fontSize: 11, fill: '#9AA3AD' }
    }] : []
  }
}

export function heatmapOption(res, props) {
  const rows = rowsOf(res)
  const xf = props.x, yf = props.y, vf = props.value
  const xs = [...new Set(rows.map(r => axLabel(r[xf])))]
  const ys = [...new Set(rows.map(r => axLabel(r[yf])))]
  const data = rows.map(r => [xs.indexOf(axLabel(r[xf])), ys.indexOf(axLabel(r[yf])), Number(r[vf]) || 0])
  const vals = data.map(d => d[2])
  const min = Math.min(...vals, 0), max = Math.max(...vals, 1)
  return {
    tooltip: { position: 'top', formatter: p => `${ys[p.value[1]]} / ${xs[p.value[0]]}：${fmtNumber(p.value[2])}` },
    grid: { top: 10, left: 90, right: 60, bottom: 30 },
    xAxis: { type: 'category', data: xs, axisLabel: { fontSize: 10 } },
    yAxis: { type: 'category', data: ys, axisLabel: { fontSize: 10 } },
    visualMap: {
      min, max, orient: 'vertical', right: 4, top: 'center', calculable: true,
      inRange: { color: ['#2E343B', PALETTE[0], STATUS_COLORS.warn] },
      textStyle: { fontSize: 10 }
    },
    series: [{ type: 'heatmap', data, label: { show: false }, itemStyle: { borderColor: 'transparent' } }]
  }
}

export function buildOption(type, res, props) {
  let opt = null
  switch (type) {
    case 'line': opt = lineOption(res, props); break
    case 'bar': opt = barOption(res, props); break
    case 'combo': opt = comboOption(res, props); break
    case 'pie': opt = pieOption(res, props); break
    case 'pareto': opt = paretoOption(res, props); break
    case 'gauge': opt = gaugeOption(res, props); break
    case 'spc': opt = spcOption(res, props); break
    case 'heatmap': opt = heatmapOption(res, props); break
  }
  if (opt && props && props.echartsPatch) opt = deepMerge(opt, props.echartsPatch)
  return opt
}
export function axisLabelFmt() {}
