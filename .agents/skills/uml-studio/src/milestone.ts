import { defaultPalette, luminance, mix, paletteOf, parseHex, toHex } from './palette'
import { esc, frame, textBlock, textLineHeight } from './svg'
import { milestonePriorities } from './types'
import type { DiagramSpec, MilestoneItem, MilestonePriority, MilestoneStatus, RenderedDiagram, Theme } from './types'

const dayMs = 86_400_000
const utcDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / dayMs
const formatDay = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10)

const statusLabels: Record<MilestoneStatus, string> = {
  'not-started': '未开始', 'in-progress': '进行中', blocked: '阻塞', completed: '已完成',
}
const priorityLabels: Record<MilestonePriority, string> = { normal: '普通', high: '高优', critical: '关键' }

function resolveItem(item: MilestoneItem, asOfDay: number | undefined) {
  const plannedDay = utcDay(item.plannedDate)
  const actualDay = item.actualDate === undefined ? undefined : utcDay(item.actualDate)
  const status = actualDay !== undefined || item.progress === 100
    ? 'completed'
    : item.status ?? ((item.progress ?? 0) > 0 ? 'in-progress' : 'not-started')
  const progress = status === 'completed' ? 100 : item.progress
  const overdue = status !== 'completed' && asOfDay !== undefined && plannedDay < asOfDay
  const delta = actualDay === undefined ? undefined : actualDay - plannedDay
  const variance = delta === undefined ? (status === 'completed' ? '无实际日期' : '—')
    : delta === 0 ? '准时' : delta < 0 ? `提前 ${-delta} 天` : `延迟 ${delta} 天`
  return { item, plannedDay, status, progress, overdue, variance, priority: item.priority ?? 'normal' }
}

/** Offline-safe wrap: keep Latin words together where possible; split wide words and CJK by character. */
function wrap(value: string, width: number, size: number): string[] {
  const charWidth = (char: string) => size * (/[^\x00-\xff]/.test(char) ? 1.1 : /[MW@%]/.test(char) ? 1 : 0.68)
  const lines: string[] = []
  for (const paragraph of value.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '', used = 0, space = false
    const flush = () => { lines.push(line); line = ''; used = 0 }
    for (const token of paragraph.match(/[^\S\n]+|[!-~]+|./gu) ?? []) {
      if (/^\s/.test(token)) { space = !!line; continue }
      const chars = Array.from(token)
      const advance = chars.reduce((sum, char) => sum + charWidth(char), 0)
      const gap = space ? charWidth(' ') : 0
      if (line && used + gap + advance > width) flush()
      if (space && line) { line += ' '; used += gap }
      space = false
      if (advance <= width) { line += token; used += advance; continue }
      for (const char of chars) {
        const step = charWidth(char)
        if (line && used + step > width) flush()
        line += char
        used += step
      }
    }
    flush()
  }
  return lines
}

function gray(color: string) {
  const rgb = parseHex(color)
  if (!rgb) return color
  const ink = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
  return toHex([ink, ink, ink])
}

function ownerSlot(owner: string) {
  let hash = 2166136261
  for (let i = 0; i < owner.length; i++) hash = Math.imul(hash ^ owner.charCodeAt(i), 16777619)
  return hash >>> 0
}

function readableAccent(color: string, surface: string) {
  const against = luminance(surface)
  const contrast = (ink: string) => (Math.max(against, luminance(ink)) + 0.05) / (Math.min(against, luminance(ink)) + 0.05)
  const target = against > 0.179 ? '#000000' : '#ffffff'
  for (let step = 0; step < 10; step++) {
    const ink = mix(color, target, step / 10)
    if (contrast(ink) >= 4.5) return ink
  }
  return target
}

function priorityMarker(priority: MilestonePriority, x: number, y: number, r: number, fill: string) {
  if (priority === 'normal') return `<circle cx="${x}" cy="${y}" r="${r * 0.76}" fill="${fill}"/>`
  if (priority === 'high') return `<path d="M ${x} ${y - r} L ${x + r} ${y} L ${x} ${y + r} L ${x - r} ${y} Z" fill="${fill}"/>`
  const points = Array.from({ length: 10 }, (_, index) => {
    const angle = index * Math.PI / 5 - Math.PI / 2, radius = index % 2 ? r * 0.44 : r
    return `${x + Math.cos(angle) * radius},${y + Math.sin(angle) * radius}`
  })
  return `<polygon points="${points.join(' ')}" fill="${fill}"/>`
}

type Card = { anchor: number; height: number; accent: string; render: (x: number, y: number) => string }
type Placement = { card: Card; x: number; depth: number; leadX: number; leadDepth: number }

// Distances are measured out from the axis, so the same packing logic works on both sides.
function placeCards(cards: Card[], width: number, left: number, right: number, radius: number, u: number): Placement[] {
  const placed: Placement[] = []
  const gap = 14 * u, layerGap = 18 * u, firstDepth = 46 * u, half = width / 2
  const through = (lead: Placement, box: Placement) => {
    const end = Math.min(lead.leadDepth, box.depth + box.card.height)
    if (end <= box.depth) return false
    const xAt = (d: number) => lead.card.anchor + (lead.leadX - lead.card.anchor) * d / lead.leadDepth
    const a = xAt(box.depth), b = xAt(end)
    return Math.max(a, b) > box.x + 0.001 && Math.min(a, b) < box.x + width - 0.001
  }
  for (const [index, card] of cards.entries()) {
    const { anchor, height } = card
    const crowded = [cards[index - 1], cards[index + 1]].some(neighbor => neighbor && Math.abs(neighbor.anchor - anchor) < width * 0.64)
    const towardRoom = anchor <= (left + right) / 2 ? 1 : -1
    // In a cluster, start beside the anchor to leave room for more straight leaders from that date.
    const preferred = crowded ? towardRoom * (half + 14 * u) : 0
    const shifts = [preferred, 0, 28 * u, 56 * u, 94 * u, half + 14 * u, half + 34 * u]
    const positions = [...new Set(shifts.flatMap(shift => [shift, -shift])
      .map(shift => Math.max(left, Math.min(right - width, anchor - half + shift))))]
    const depths = [...new Set([firstDepth, ...placed.map(other => other.depth + other.card.height + layerGap)])].sort((a, b) => a - b)
    let best: Placement | undefined, bestObstructions = Infinity
    // Use the nearest viable layer, with a bounded card-only X shift.
    candidates: for (const depth of depths) {
      for (const x of positions) {
        if (placed.some(other => x < other.x + width + gap && x + width + gap > other.x
          && depth < other.depth + other.card.height + layerGap - 0.001
          && depth + height + layerGap > other.depth + 0.001)) continue
        const edgeX = Math.max(x + radius, Math.min(x + width - radius, anchor))
        const ends: Array<[number, number]> = [[x + half, depth], [edgeX, depth], [x, depth + radius], [x + width, depth + radius]]
        if (crowded) ends.sort((a, b) => Math.abs(a[0] - anchor) - Math.abs(b[0] - anchor))
        for (const [leadX, leadDepth] of ends) {
          const attempt = { card, x, depth, leadX, leadDepth }
          const obstructions = placed.reduce((count, other) => count + Number(through(attempt, other)) + Number(through(other, attempt)), 0)
          if (obstructions < bestObstructions) { best = attempt; bestObstructions = obstructions }
          if (!obstructions) break candidates
        }
      }
    }
    // The outermost depth always fits, even if an extreme cluster obscures part of a leader.
    placed.push(best!)
  }
  return placed
}

export function renderMilestone(spec: DiagramSpec, theme: Theme): RenderedDiagram {
  const data = spec.milestone!
  const mono = spec.theme === 'mono'
  if (mono) theme = { ...theme, background: gray(theme.background), surface: gray(theme.surface), border: gray(theme.border),
    primary: gray(theme.primary), secondary: gray(theme.secondary), text: gray(theme.text), muted: gray(theme.muted) }
  const asOfDay = data.asOfDate === undefined ? undefined : utcDay(data.asOfDate)
  // Stable sorting preserves declaration order at a shared planned-day anchor.
  const rows = data.items.map(item => resolveItem(item, asOfDay)).sort((a, b) => a.plannedDay - b.plannedDay)
  const minDay = Math.min(rows[0]!.plannedDay, asOfDay ?? Infinity)
  const maxDay = Math.max(rows[rows.length - 1]!.plannedDay, asOfDay ?? -Infinity)
  const span = maxDay - minDay
  const u = theme.fontSize / 14
  const pad = 28 * u, inset = 14 * u, cardWidth = 250 * u, small = 11 * u
  const radius = Math.min(12 * u, theme.radius), stroke = Math.min(1.3 * u, theme.lineWidth)
  const axisSpan = Math.max(560, Math.min(1420, 118 * rows.length)) * u
  const axisMin = pad + cardWidth / 2, axisMax = axisMin + axisSpan, width = axisMax + axisMin
  const xAt = (day: number) => span ? axisMin + (day - minDay) / span * axisSpan : width / 2
  const surface = esc(theme.surface), border = esc(theme.border), primary = esc(theme.primary), muted = esc(theme.muted)
  const palette = mono ? ['#474747', '#646464', '#737373', '#535353', '#343434']
    : paletteOf(theme)?.colors ?? defaultPalette
  const surfaceColor = theme.surface !== 'transparent' ? theme.surface : theme.background
  const accentFor = (owner: string) => owner
    ? readableAccent(palette[ownerSlot(owner) % palette.length]!, surfaceColor)
    : theme.primary
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, lineWidth = stroke, dash = false) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${lineWidth}" stroke-linecap="round"${dash ? ` stroke-dasharray="${4 * u} ${4 * u}"` : ''}/>`
  const label = (x: number, y: number, value: string, size: number, weight = 400, fill = theme.text, anchor = 'start') =>
    textBlock(x, y, value, theme, { anchor, size, weight, fill })
  const axisLabel = (x: number, y: number, value: string, weight = 400) => {
    const text = label(x, y, value, small, weight, theme.muted, 'middle')
    return theme.background === 'transparent' ? text
      : `<g paint-order="stroke" stroke="${esc(theme.background)}" stroke-width="${3 * u}" stroke-linejoin="round">${text}</g>`
  }

  const above: Card[] = [], below: Card[] = []
  const days = new Map<number, { priority: MilestonePriority; count: number }>()
  let completed = 0, overdue = 0, blocked = 0
  for (const [index, row] of rows.entries()) {
    const { item, plannedDay, status, progress, variance, priority } = row
    if (status === 'completed') completed++
    if (row.overdue) overdue++
    if (status === 'blocked') blocked++
    const shared = days.get(plannedDay)
    if (shared) {
      shared.count++
      if (milestonePriorities.indexOf(priority) > milestonePriorities.indexOf(shared.priority)) shared.priority = priority
    } else days.set(plannedDay, { priority, count: 1 })

    const owner = item.owner?.trim() ?? '', accent = accentFor(owner), color = esc(accent)
    const content: Array<(x: number, y: number) => string> = []
    let offset = 11 * u
    const add = (value: string, size = small, weight = 400, fill = theme.text) => {
      const lines = wrap(value, cardWidth - inset * 2, size), top = offset
      content.push((x, y) => label(x + inset, y + top, lines.join('\n'), size, weight, fill))
      offset += lines.length * textLineHeight(size) + 2 * u
    }
    const metaTop = offset
    content.push((x, y) => priorityMarker(priority, x + inset + 5 * u, y + metaTop + 7 * u, 6 * u, primary)
      + label(x + inset + 16 * u, y + metaTop, priorityLabels[priority], small, 650, theme.primary)
      + label(x + cardWidth - inset, y + metaTop, `${statusLabels[status]}${row.overdue ? ' · 已逾期' : ''}`,
        small, 650, row.overdue || status === 'blocked' ? theme.primary : theme.muted, 'end'))
    offset += textLineHeight(small) + 4 * u
    add(item.label, theme.fontSize, 700)
    add(`交付：${item.deliverable?.trim() || '—'}`)
    add(`负责人：${owner || '—'}`, small, 650, owner ? accent : theme.muted)
    const dateTop = offset
    content.push((x, y) => label(x + inset, y + dateTop, `计划 ${item.plannedDate}`, small)
      + label(x + cardWidth / 2 + 4 * u, y + dateTop, `实际 ${item.actualDate ?? '—'}`, small))
    offset += textLineHeight(small) + 2 * u
    add(`进度：${progress === undefined ? '未知' : `${progress}%`} · 偏差：${variance}`)
    if (progress !== undefined) {
      const barTop = offset + 2 * u, barWidth = cardWidth - inset * 2
      const bar = (x: number, y: number, w: number, fill: string) =>
        `<rect x="${x + inset}" y="${y + barTop}" width="${w}" height="${4 * u}" rx="${2 * u}" fill="${fill}"/>`
      content.push((x, y) => bar(x, y, barWidth, border) + (progress > 0 ? bar(x, y, barWidth * progress / 100, color) : ''))
      offset += 9 * u
    }
    if (item.phase) add(`阶段：${item.phase}`, small, 400, theme.muted)
    if (item.note) add(`备注：${item.note}`, small, 400, theme.muted)
    const height = offset + 10 * u
    const card: Card = {
      anchor: xAt(plannedDay),
      height,
      accent: owner ? color : muted,
      render: (x, y) => `<g class="uml-milestone-card" data-editor-key="${esc(`milestone:${item.id}`)}"><title>${esc(item.label)}</title>`
        + `<rect x="${x}" y="${y}" width="${cardWidth}" height="${height}" rx="${radius}" fill="${surface}" stroke="${border}" stroke-width="${stroke}" pointer-events="all"/>`
        + line(x + 3 * u, y + Math.max(8 * u, radius), x + 3 * u, y + height - Math.max(8 * u, radius), color, 2.6 * u)
        + content.map(render => render(x, y)).join('') + '</g>',
    }
    const side = index % 2 ? below : above
    side.push(card)
  }

  const report = [label(pad, pad, '项目里程碑 · 自然日时间轴', theme.fontSize, 700, theme.primary)]
  let top = pad + textLineHeight(theme.fontSize) + 5 * u
  if (spec.layout?.showTitle === true) {
    const size = 24 * u, title = wrap(spec.title, width - pad * 2, size)
    report.push(label(pad, top, title.join('\n'), size, 700))
    top += title.length * textLineHeight(size) + 4 * u
    if (spec.description) {
      const description = wrap(spec.description, width - pad * 2, theme.fontSize)
      report.push(label(pad, top, description.join('\n'), theme.fontSize, 400, theme.muted))
      top += description.length * textLineHeight(theme.fontSize) + 4 * u
    }
  }
  report.push(label(pad, top, `共 ${rows.length} 项  ·  已完成 ${completed}  ·  阻塞 ${blocked}  ·  逾期 ${asOfDay === undefined ? '—' : overdue}`, small, 650))
  top += textLineHeight(small) + 6 * u
  for (const [index, priority] of milestonePriorities.entries()) {
    const x = pad + index * 64 * u
    report.push(priorityMarker(priority, x + 6 * u, top + 7 * u, 6 * u, primary),
      label(x + 17 * u, top, priorityLabels[priority], small))
  }
  report.push(label(pad + 194 * u, top, data.asOfDate === undefined ? '未设置基准日 · 不判定逾期' : `基准日 ${data.asOfDate}`, small, 400, theme.muted))
  report.push(label(width - pad, top, '落点为计划日 · 同日共用落点', small, 400, theme.muted, 'end'))
  top += textLineHeight(small) + 18 * u

  const upper = placeCards(above, cardWidth, pad, width - pad, radius, u)
  const lower = placeCards(below, cardWidth, pad, width - pad, radius, u)
  const extent = (cards: Placement[]) => cards.reduce((depth, card) => Math.max(depth, card.depth + card.card.height), 46 * u)
  const axisY = top + extent(upper)
  const guides: string[] = [], leads: string[] = [], tiles: string[] = []
  for (const [layer, side] of [[upper, -1], [lower, 1]] as const) {
    for (const { card, x, depth, leadX, leadDepth } of layer) {
      leads.push(line(card.anchor, axisY, leadX, axisY + side * leadDepth, card.accent))
      tiles.push(card.render(x, side === -1 ? axisY - depth - card.height : axisY + depth))
    }
  }
  // Actual dates are deliberately absent from the axis domain and drawn only as card text.
  if (asOfDay !== undefined) {
    const x = xAt(asOfDay)
    guides.push(`<g class="uml-milestone-baseline">${line(x, axisY - 19 * u, x, axisY + 8 * u, muted, 1.5 * u, true)}`
      + axisLabel(x, axisY - 37 * u, `基准日 ${data.asOfDate}`, 650) + '</g>')
  }
  const start = axisMin - 22 * u, end = axisMax + 22 * u
  guides.push(`<g class="uml-milestone-axis">${line(start, axisY, end, axisY, primary, 1.8 * u)}`
    + `<path d="M ${end - 7 * u} ${axisY - 4 * u} L ${end} ${axisY} L ${end - 7 * u} ${axisY + 4 * u}" fill="none" stroke="${primary}" stroke-width="${1.8 * u}" stroke-linejoin="round"/></g>`)
  const tickSteps = Math.min(4, span)
  for (let i = 0; i <= tickSteps; i++) {
    const day = tickSteps ? minDay + Math.round(i * span / tickSteps) : minDay
    const x = xAt(day)
    guides.push(line(x, axisY + 3 * u, x, axisY + 9 * u, muted), axisLabel(x, axisY + 14 * u, formatDay(day)))
  }
  const anchors = [...days.entries()]
  for (const [index, [day, { priority, count }]] of anchors.entries()) {
    const x = xAt(day)
    const before = anchors[index - 1]?.[0], after = anchors[index + 1]?.[0]
    const spacing = Math.min(before === undefined ? Infinity : x - xAt(before), after === undefined ? Infinity : xAt(after) - x)
    const r = Math.max(1.2 * u, Math.min(7 * u, spacing * 0.44))
    // A shared anchor uses the highest priority on that date; each card also carries its own glyph.
    guides.push(`<g class="uml-milestone-planned"><title>${formatDay(day)} · ${count} 项</title>`
      + priorityMarker(priority, x, axisY, r, primary) + '</g>')
  }
  return frame(spec, theme, width, axisY + extent(lower) + pad, `<g data-layout-root="" class="uml-milestone-timeline">`
    + `${report.join('')}<g class="uml-milestone-leaders" pointer-events="none">${leads.join('')}</g>${guides.join('')}${tiles.join('')}</g>`)
}
