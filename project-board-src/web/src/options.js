// 各图表控件的 option 构建器
// 查询结果形态：{columns:[{key,title}],rows:[{...}]} 或多查询 {main:{...},target:{...}}
// 全部构建器签名 (res, props, ctx)：ctx 为 chartTokens(theme)，提供主题相关的真实色值
import { fmtValue, fmtPercent, fmtNumber, statusOf, deepMerge, escapeHtml } from './util.js'
import { chartTokens, alpha } from './echarts.js'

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

// ---------- 通用数值显示 ----------
function fmtAxisNum(v) {
  const a = Math.abs(v)
  if (a >= 1e8) return fmtNumber(v / 1e8, { decimals: 1 }) + '亿'
  if (a >= 1e4) return fmtNumber(v / 1e4, { decimals: 1 }) + '万'
  return fmtNumber(v)
}
// 百分比数据量级：坐标轴与 tooltip/标签必须共用同一判断。
// 最大绝对值 ≤3 视为比例值（1=100%，因此 1.5=150%）；否则视为已经写成百分点（1.5=1.5%）。
function percentIsRatio(rows, keys) {
  let mx = 0
  for (const r of rows) for (const k of keys) { const n = Math.abs(Number(r[k])); if (!Number.isNaN(n) && n > mx) mx = n }
  return mx <= 3
}
function pctAxisFmt(rows, keys) {
  const ratio = percentIsRatio(rows, keys)
  return ratio ? v => Math.round(Number(v) * 100) + '%' : v => Math.round(Number(v)) + '%'
}
function fmtPercentScaled(v, ratio, decimals = 1) {
  if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return '—'
  const n = Number(v) * (ratio ? 100 : 1)
  return n.toFixed(decimals) + '%'
}
function valueFmt(format, decimals, percentRatio) {
  return v => (v === null || v === undefined || v === '-') ? '—' : (format === 'percent'
    ? (percentRatio === undefined ? fmtPercent(v, decimals ?? 1) : fmtPercentScaled(v, percentRatio, decimals ?? 1))
    : fmtNumber(v, decimals !== undefined ? { decimals } : {}))
}

// 坐标轴 tooltip：卡片式，系列色点 + 名称 + 右对齐数值
function axisTooltip(res, fmts, ctx) {
  return {
    trigger: 'axis',
    formatter(params) {
      const arr = Array.isArray(params) ? params : [params]
      if (!arr.length) return ''
      const head = escapeHtml(arr[0].axisValueLabel ?? arr[0].name ?? '')
      const rows = arr.map(p => {
        const f = (fmts && fmts[p.seriesName]) || valueFmt(null)
        const v = Array.isArray(p.value) ? p.value[p.value.length - 1] : p.value
        const color = typeof p.color === 'string' ? p.color : ctx.accent
        return `<div style="display:flex;align-items:center;gap:8px;margin-top:6px">` +
          `<span style="width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0"></span>` +
          `<span style="flex:1;color:${ctx.text2}">${escapeHtml(p.seriesName)}</span>` +
          `<b style="margin-left:18px;font-variant-numeric:tabular-nums;color:${ctx.text}">${escapeHtml(f(v))}</b></div>`
      }).join('')
      return `<div style="font-weight:600;color:${ctx.text}">${head}</div>${rows}`
    }
  }
}

function targetMarkLine(targetLine, ctx, fmt) {
  if (!targetLine) return undefined
  return {
    symbol: 'none', silent: true,
    lineStyle: { type: 'dashed', color: ctx.status.info, width: 1.2 },
    label: { formatter: (targetLine.label || '目标') + ' ' + (fmt ? fmt(targetLine.value) : targetLine.value), fontSize: 11, color: ctx.status.info, position: 'insideEndTop' },
    data: [{ yAxis: targetLine.value }]
  }
}

function catAxis(cats, horizontal, ctx) {
  return {
    type: 'category', data: cats,
    inverse: horizontal || undefined,
    axisLabel: horizontal
      ? { fontSize: 12, width: 96, overflow: 'truncate' }
      : { fontSize: 12, rotate: cats.length > 14 ? 30 : 0, hideOverlap: true }
  }
}
function valAxis(fmt, opts = {}) {
  return {
    type: 'value', scale: !!opts.scale,
    axisLabel: { fontSize: 11, formatter: fmt },
    splitLine: { show: opts.grid !== false },
    ...(opts.max !== undefined ? { max: opts.max } : {})
  }
}
function zoomFor(n) {
  return n > 80 ? [{ type: 'inside', throttle: 50 }] : undefined
}

// ---------- 柱 / 线 / 组合（统一实现）----------
// series: [{key, type:'bar'|'line', axis:0|1}]
function cartesian({ res, x, series, horizontal = false, stack = false, area = false, smooth = true, rightFormat, targetLine, ctx, valueLabels }) {
  const rows = rowsOf(res)
  const tm = titleMap(res)
  const cats = rows.map(r => axLabel(r[x]))
  const fmts = {}
  const leftKeys = series.filter(s => s.axis !== 1)
  const leftKeyNames = leftKeys.map(k => k.key)
  const rightKeys = series.filter(s => s.axis === 1).map(s => s.key)
  const leftFmt = measureFormat(res, leftKeys.length && leftKeys[0].key)
  const leftAxisPercent = leftFmt === 'percent'
  const rightAxisPercent = rightFormat === 'percent'
  const percentRatioOf = (s, format) => {
    if (format !== 'percent') return undefined
    if (s.axis === 1) return percentIsRatio(rows, rightAxisPercent ? rightKeys : [s.key])
    return percentIsRatio(rows, leftAxisPercent ? leftKeyNames : [s.key])
  }
  const manyPoints = rows.length > 2000
  const showSym = rows.length <= 24
  const showLabels = valueLabels !== undefined ? valueLabels : (series.length === 1 && rows.length <= 10)
  const stackedBarKeys = series.filter(s => s.type === 'bar')
  const out = series.map((s, idx) => {
    const name = tm[s.key] || s.key
    const format = measureFormat(res, s.key) || (s.axis === 1 && rightFormat)
    const f = valueFmt(format, undefined, percentRatioOf(s, format))
    fmts[name] = f
    const base = {
      name, type: s.type, data: rows.map(r => r[s.key]), yAxisIndex: s.axis === 1 ? 1 : 0,
      emphasis: { focus: 'series' },
      markLine: idx === 0 ? targetMarkLine(targetLine, ctx, f) : undefined
    }
    if (s.type === 'bar') {
      const isLastStack = stack && stackedBarKeys[stackedBarKeys.length - 1] === s
      return Object.assign(base, {
        barMaxWidth: horizontal ? 18 : 28, large: manyPoints,
        stack: stack ? 'total' : undefined,
        itemStyle: { borderRadius: stack ? (isLastStack ? (horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]) : 0) : (horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]) },
        label: showLabels ? { show: true, position: horizontal ? 'right' : 'top', fontSize: 11, color: ctx.text2, formatter: p => f(p.value) } : undefined
      })
    }
    return Object.assign(base, {
      smooth, showSymbol: showSym, symbolSize: showSym ? 6 : 4, sampling: manyPoints ? 'lttb' : undefined,
      lineStyle: { width: 2.5 },
      itemStyle: showSym ? { borderColor: ctx.surface, borderWidth: 1.5 } : undefined,
      areaStyle: area ? { opacity: 0.14 } : undefined,
      stack: stack && area ? 'total' : undefined
    })
  })
  const hasRight = series.some(s => s.axis === 1)
  const fmtL = leftAxisPercent ? pctAxisFmt(rows, leftKeyNames) : fmtAxisNum
  const opt = {
    tooltip: Object.assign(axisTooltip(res, fmts, ctx), { axisPointer: { type: series.some(s => s.type === 'bar') ? 'shadow' : 'line' } }),
    legend: series.length > 1 ? { type: 'scroll' } : undefined,
    grid: series.length > 1 ? undefined : { top: 24 },
    xAxis: horizontal ? valAxis(fmtL) : catAxis(cats, false, ctx),
    yAxis: horizontal ? catAxis(cats, true, ctx) : [valAxis(fmtL), ...(hasRight ? [valAxis(rightAxisPercent ? pctAxisFmt(rows, rightKeys) : fmtAxisNum, { grid: false })] : [])],
    series: out,
    dataZoom: zoomFor(rows.length)
  }
  if (horizontal && opt.legend === undefined) opt.grid = { top: 8, right: 36 }
  return opt
}

export function lineOption(res, props, ctx) {
  return cartesian({
    res, x: props.x, ctx, area: !!props.area, smooth: props.smooth !== false, targetLine: props.targetLine, rightFormat: props.rightAxisFormat,
    series: (props.series || []).map(k => ({ key: k, type: 'line', axis: 0 })),
    stack: !!props.stack
  })
}
export function barOption(res, props, ctx) {
  const seriesTypes = props.seriesTypes || {}
  return cartesian({
    res, x: props.x, ctx, horizontal: !!props.horizontal, stack: !!props.stack, targetLine: props.targetLine, rightFormat: props.rightAxisFormat,
    series: (props.series || []).map(k => ({ key: k, type: seriesTypes[k] === 'line' ? 'line' : 'bar', axis: 0 }))
  })
}
export function comboOption(res, props, ctx) {
  return cartesian({
    res, x: props.x, ctx, rightFormat: props.rightAxisFormat, targetLine: props.targetLine, smooth: props.smooth !== false,
    series: [
      ...(props.bars || []).map(k => ({ key: k, type: 'bar', axis: 0 })),
      ...(props.lines || []).map(k => ({ key: k, type: 'line', axis: 1 }))
    ]
  })
}

// ---------- 饼 / 环 ----------
export function pieOption(res, props, ctx) {
  const rows = rowsOf(res)
  const nameF = props.name, valF = props.value
  let items = rows.map(r => ({ name: axLabel(r[nameF]), value: Number(r[valF]) || 0 }))
  const max = props.maxSlices || 6
  items.sort((a, b) => b.value - a.value)
  if (items.length > max) {
    const rest = items.splice(max - 1)
    items.push({ name: '其他', value: rest.reduce((s, x) => s + x.value, 0) })
  }
  const total = items.reduce((s, x) => s + x.value, 0)
  const donut = props.donut !== false
  const f = valueFmt(measureFormat(res, valF))
  return {
    tooltip: {
      trigger: 'item',
      formatter: p => `<div style="display:flex;align-items:center;gap:8px"><span style="width:8px;height:8px;border-radius:50%;background:${p.color}"></span>` +
        `<span style="color:${ctx.text2}">${escapeHtml(p.name)}</span><b style="margin-left:16px;font-variant-numeric:tabular-nums;color:${ctx.text}">${escapeHtml(f(p.value))}</b>` +
        `<span style="color:${ctx.text3}">${p.percent}%</span></div>`
    },
    legend: { type: 'scroll', top: 'auto', bottom: 0, left: 'center' },
    title: donut ? {
      text: fmtAxisNum(total), subtext: '合计', left: 'center', top: '36%', itemGap: 2,
      textStyle: { fontSize: 22, fontWeight: 600, color: ctx.text, fontFamily: 'Bahnschrift,Segoe UI,sans-serif' },
      subtextStyle: { fontSize: 12, color: ctx.text3 }
    } : undefined,
    series: [{
      type: 'pie',
      radius: donut ? ['52%', '74%'] : ['0%', '72%'],
      center: ['50%', '44%'],
      data: items, avoidLabelOverlap: true,
      label: { show: !donut, fontSize: 12, color: ctx.text2, formatter: '{b} {d}%' },
      labelLine: { show: !donut },
      itemStyle: { borderColor: ctx.surface, borderWidth: 2, borderRadius: donut ? 6 : 4 },
      emphasis: { scaleSize: 4, itemStyle: { borderColor: ctx.surface } }
    }]
  }
}

// ---------- 柏拉图 ----------
export function paretoOption(res, props, ctx) {
  const rows = rowsOf(res)
  const nameF = props.name, valF = props.value
  const tm = titleMap(res)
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
  const vName = tm[valF] || '数量'
  const fmts = { [vName]: valueFmt(null), 累计占比: v => (Number(v)).toFixed(1) + '%' }
  return {
    tooltip: Object.assign(axisTooltip(res, fmts, ctx), { axisPointer: { type: 'shadow' } }),
    legend: {},
    xAxis: catAxis(items.map(x => x.name), false, ctx),
    yAxis: [valAxis(fmtAxisNum), valAxis(v => v + '%', { grid: false, max: 100 })],
    series: [
      { name: vName, type: 'bar', barMaxWidth: 28, data: items.map(x => x.value), itemStyle: { borderRadius: [6, 6, 0, 0] } },
      {
        name: '累计占比', type: 'line', yAxisIndex: 1, smooth: true, showSymbol: items.length <= 24, symbolSize: 6,
        itemStyle: { borderColor: ctx.surface, borderWidth: 1.5 },
        data: cums.map(v => Math.round(v * 10) / 10),
        markLine: { symbol: 'none', silent: true, lineStyle: { type: 'dashed', color: ctx.status.warn, width: 1.2 }, data: [{ yAxis: 80 }], label: { formatter: '80%', fontSize: 11, color: ctx.status.warn, position: 'insideEndTop' } }
      }
    ]
  }
}

// ---------- 仪表盘：阈值底环 + 实际值进度弧 ----------
export function gaugeOption(res, props, ctx) {
  const rows = rowsOf(res)
  const v = rows.length ? Number(rows[0][props.value]) : (Number(props.value) || 0)
  const min = props.min ?? 0, max = props.max ?? 1
  const span = (max - min) || 1
  const segs = []
  if (Array.isArray(props.thresholds) && props.thresholds.length) {
    for (const t of props.thresholds) {
      const bound = t.lt !== undefined ? t.lt : (t.lte !== undefined ? t.lte : max)
      const pct = Math.min(1, Math.max(0, (bound - min) / span))
      if (!segs.length || pct > segs[segs.length - 1][0]) segs.push([pct, alpha(ctx.status[t.status] || ctx.palette[0], 0.28)])
    }
    if (segs.length && segs[segs.length - 1][0] < 1) segs.push([1, alpha(ctx.status.stop, 0.28)])
  } else {
    segs.push([1, ctx.grid])
  }
  const st = statusOf(v, props.thresholds)
  const color = (st && ctx.status[st]) || ctx.palette[0]
  const fmt = x => fmtValue(x, props.format, { decimals: props.decimals }) + (props.unit ? ' ' + props.unit : '')
  return {
    series: [{
      type: 'gauge', min, max, splitNumber: 1, startAngle: 210, endAngle: -30, radius: '92%', center: ['50%', '58%'],
      axisLine: { lineStyle: { width: 14, color: segs }, roundCap: true },
      progress: { show: true, width: 14, roundCap: true, itemStyle: { color } },
      pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false },
      axisLabel: { show: true, distance: 20, fontSize: 11, color: ctx.text3, formatter: x => (x === min || x === max) ? (props.format === 'percent' ? Math.round(x * 100) + '%' : String(x)) : '' },
      anchor: { show: false },
      detail: { fontSize: 30, fontWeight: 600, offsetCenter: [0, '2%'], valueAnimation: false, color: ctx.text, formatter: fmt },
      data: [{ value: v }]
    }]
  }
}

// ---------- SPC ----------
// 后端 post spc 返回 meta {subgroups:[{x,mean,ucl,lcl,cl,ooc}],cp,cpk} 或 rows 直接含均值/限值列
export function spcOption(res, props, ctx) {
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
  means.forEach((m, i) => { if (ooc[i] || (ucl[i] != null && m > ucl[i]) || (lcl[i] != null && m < lcl[i])) markData.push({ coord: [i, m], itemStyle: { color: ctx.status.alarm } }) })
  const limStyle = { type: 'dashed', width: 1.2 }
  return {
    tooltip: { trigger: 'axis' },
    xAxis: catAxis(xs, false, ctx),
    yAxis: valAxis(v => fmtNumber(v), { scale: true }),
    series: [
      { name: '均值', type: 'line', data: means, smooth: false, showSymbol: true, symbolSize: 7, markPoint: { data: markData, symbolSize: 12, symbol: 'circle', label: { show: false } } },
      { name: 'UCL', type: 'line', data: ucl, symbol: 'none', smooth: false, lineStyle: { ...limStyle, color: ctx.status.alarm }, itemStyle: { color: ctx.status.alarm }, tooltip: { show: false } },
      { name: 'LCL', type: 'line', data: lcl, symbol: 'none', smooth: false, lineStyle: { ...limStyle, color: ctx.status.alarm }, itemStyle: { color: ctx.status.alarm }, tooltip: { show: false } },
      { name: 'CL', type: 'line', data: cl, symbol: 'none', smooth: false, lineStyle: { ...limStyle, color: ctx.status.info }, itemStyle: { color: ctx.status.info }, tooltip: { show: false } }
    ],
    legend: { data: ['均值', 'UCL', 'CL', 'LCL'] },
    graphic: meta.cp !== undefined ? [{
      type: 'text', right: 8, top: 4,
      style: { text: `Cp ${Number(meta.cp).toFixed(2)}   Cpk ${Number(meta.cpk).toFixed(2)}`, fontSize: 12, fill: ctx.text2 }
    }] : []
  }
}

// ---------- 热力图 ----------
export function heatmapOption(res, props, ctx) {
  const rows = rowsOf(res)
  const xf = props.x, yf = props.y, vf = props.value
  const xs = [...new Set(rows.map(r => axLabel(r[xf])))]
  const ys = [...new Set(rows.map(r => axLabel(r[yf])))]
  const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]))
  const data = rows.map(r => [xi.get(axLabel(r[xf])), yi.get(axLabel(r[yf])), Number(r[vf]) || 0])
  let min = Infinity, max = -Infinity
  for (const d of data) { if (d[2] < min) min = d[2]; if (d[2] > max) max = d[2] }
  if (!data.length) { min = 0; max = 1 }
  if (min === max) { min = Math.min(0, min); max = max + 1 }
  const f = valueFmt(measureFormat(res, vf))
  return {
    tooltip: { position: 'top', formatter: p => `<span style="color:${ctx.text2}">${escapeHtml(ys[p.value[1]])} / ${escapeHtml(xs[p.value[0]])}</span>　<b style="color:${ctx.text}">${escapeHtml(f(p.value[2]))}</b>` },
    grid: { top: 8, left: 8, right: 56, bottom: 8, containLabel: true },
    xAxis: { type: 'category', data: xs, splitArea: { show: false }, axisLabel: { fontSize: 11, hideOverlap: true } },
    yAxis: { type: 'category', data: ys, inverse: true, axisLabel: { fontSize: 11 }, axisLine: { show: false } },
    visualMap: {
      min, max, orient: 'vertical', right: 0, top: 'center', itemWidth: 10, itemHeight: 110, calculable: false,
      text: ['高', '低'], textStyle: { fontSize: 11, color: ctx.text3 },
      inRange: { color: [ctx.dark ? '#1F2D45' : '#E8F0FD', ctx.palette[0]] }
    },
    series: [{
      type: 'heatmap', data,
      label: { show: data.length <= 80, fontSize: 11, formatter: p => f(p.value[2]), color: ctx.text },
      itemStyle: { borderColor: ctx.surface, borderWidth: 2, borderRadius: 5 },
      emphasis: { itemStyle: { borderColor: ctx.text3 } }
    }]
  }
}

// ---------- 雷达 ----------
export function radarOption(res, props, ctx) {
  const rows = rowsOf(res)
  const tm = titleMap(res)
  const indF = props.indicator, serF = props.series, valF = props.value
  const inds = [...new Set(rows.map(r => axLabel(r[indF])))]
  const sers = serF ? [...new Set(rows.map(r => axLabel(r[serF])))] : [tm[valF] || '数值']
  const cell = new Map()
  let maxV = 0
  for (const r of rows) {
    const v = Number(r[valF]) || 0
    cell.set((serF ? axLabel(r[serF]) : sers[0]) + '\u0001' + axLabel(r[indF]), v)
    if (v > maxV) maxV = v
  }
  const cap = props.max !== undefined ? Number(props.max) : niceMax(maxV)
  const f = valueFmt(measureFormat(res, valF))
  const multi = sers.length > 1
  return {
    tooltip: {
      trigger: 'item',
      formatter: p => {
        const head = `<div style="display:flex;align-items:center;gap:8px;font-weight:600;color:${ctx.text}"><span style="width:8px;height:8px;border-radius:50%;background:${p.color}"></span>${escapeHtml(p.name)}</div>`
        const body = inds.map((n, i) => `<div style="display:flex;margin-top:4px"><span style="flex:1;color:${ctx.text2}">${escapeHtml(n)}</span><b style="margin-left:18px;font-variant-numeric:tabular-nums;color:${ctx.text}">${escapeHtml(f(p.value[i]))}</b></div>`).join('')
        return head + body
      }
    },
    legend: multi ? { type: 'scroll' } : undefined,
    radar: {
      indicator: inds.map(n => ({ name: n, max: cap })),
      radius: '64%', center: ['50%', multi ? '55%' : '52%'], shape: 'polygon', splitNumber: 4, alignTicks: false,
      axisName: { color: ctx.text2, fontSize: 12 },
      splitLine: { lineStyle: { color: ctx.grid } }, axisLine: { lineStyle: { color: ctx.grid } }, splitArea: { show: false }
    },
    series: [{
      type: 'radar', symbol: 'circle', symbolSize: 5,
      data: sers.map((s, i) => ({
        name: s,
        value: inds.map(n => cell.get(s + '\u0001' + n) ?? 0),
        lineStyle: { width: 2.2 }, areaStyle: { opacity: multi ? 0.1 : 0.16 },
        itemStyle: { borderColor: ctx.surface, borderWidth: 1.5 }
      }))
    }]
  }
}
function niceMax(v) {
  if (!(v > 0)) return 1
  const e = Math.pow(10, Math.floor(Math.log10(v)))
  const m = v / e
  const n = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10
  return n * e
}

export function buildOption(type, res, props, theme) {
  const ctx = chartTokens(theme)
  props = props || {}
  let opt = null
  switch (type) {
    case 'line': opt = lineOption(res, props, ctx); break
    case 'bar': opt = barOption(res, props, ctx); break
    case 'combo': opt = comboOption(res, props, ctx); break
    case 'pie': opt = pieOption(res, props, ctx); break
    case 'pareto': opt = paretoOption(res, props, ctx); break
    case 'gauge': opt = gaugeOption(res, props, ctx); break
    case 'spc': opt = spcOption(res, props, ctx); break
    case 'heatmap': opt = heatmapOption(res, props, ctx); break
    case 'radar': opt = radarOption(res, props, ctx); break
  }
  if (opt && props.echartsPatch && typeof props.echartsPatch === 'object') opt = deepMerge(opt, props.echartsPatch)
  return opt
}
