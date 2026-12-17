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

/** Shape outline for a priority glyph: circle (normal), diamond (high), star (critical). */
function priorityShape(priority: MilestonePriority, x: number, y: number, r: number, attrs: string) {
  if (priority === 'normal') return `<circle cx="${x}" cy="${y}" r="${r * 0.8}" ${attrs}/>`
  if (priority === 'high') return `<path d="M ${x} ${y - r} L ${x + r} ${y} L ${x} ${y + r} L ${x - r} ${y} Z" stroke-linejoin="round" ${attrs}/>`
  const points = Array.from({ length: 10 }, (_, index) => {
    const angle = index * Math.PI / 5 - Math.PI / 2, radius = index % 2 ? r * 0.5 : r * 1.12
    return `${x + Math.cos(angle) * radius},${y + Math.sin(angle) * radius + r * 0.08}`
  })
  return `<polygon points="${points.join(' ')}" stroke-linejoin="round" ${attrs}/>`
}

const priorityMarker = (priority: MilestonePriority, x: number, y: number, r: number, fill: string) =>
  priorityShape(priority, x, y, r, `fill="${fill}"`)

/** Approximate rendered text width for horizontal packing (labels, pills, header). */
function measure(value: string, size: number) {
  return Array.from(value).reduce((sum, char) => sum + size
    * (/[^\x00-\xff]/.test(char) ? 1.02 : /[MW@%]/.test(char) ? 0.9 : /[\s.·:-]/.test(char) ? 0.34 : 0.6), 0)
}

/** Greedy row packing of horizontal spans sorted by left edge; returns a row index per span (staggering). */
function packRows(spans: Array<{ left: number; right: number }>, gap: number) {
  const ends: number[] = []
  return spans.map(({ left, right }) => {
    let row = ends.findIndex(end => left >= end + gap)
    if (row < 0) row = ends.length
    ends[row] = Math.max(ends[row] ?? -Infinity, right)
    return row
  })
}

type Card = { anchor: number; height: number; accent: string; render: (x: number, y: number) => string }
type Placement = { card: Card; x: number; depth: number; leadX: number; leadDepth: number }

// Distances are measured out from the axis, so the same packing logic works on both sides.
function placeCards(cards: Card[], width: number, left: number, right: number, radius: number, u: number, firstDepth: number, leadStart = 0): Placement[] {
  const placed: Placement[] = []
  const gap = 18 * u, layerGap = 24 * u, half = width / 2
  const through = (lead: Placement, box: Placement) => {
    const end = Math.min(lead.leadDepth, box.depth + box.card.height)
    if (end <= box.depth) return false
    const xAt = (d: number) => lead.card.anchor + (lead.leadX - lead.card.anchor) * (d - leadStart) / (lead.leadDepth - leadStart)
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
  const keyDates = (data.keyDates ?? []).map(keyDate => ({ ...keyDate, day: utcDay(keyDate.date) }))
  // Stable sorting preserves declaration order at a shared planned-day anchor.
  const rows = data.items.map(item => resolveItem(item, asOfDay)).sort((a, b) => a.plannedDay - b.plannedDay)
  // Key dates and the baseline widen the axis domain; actual dates stay card-only.
  const domain = [...rows.map(row => row.plannedDay), ...keyDates.map(keyDate => keyDate.day), ...(asOfDay === undefined ? [] : [asOfDay])]
  const minDay = Math.min(...domain), maxDay = Math.max(...domain)
  const span = maxDay - minDay
  const u = theme.fontSize / 14
  const pad = 32 * u, inset = 18 * u, cardPadY = 14 * u, cardWidth = 220 * u
  const small = 11 * u, dateSize = theme.fontSize * 1.15, yearSize = 10 * u
  const radius = Math.min(10 * u, theme.radius), stroke = Math.min(1.3 * u, theme.lineWidth)
  const axisSpan = Math.max(560, Math.min(1420, 120 * rows.length)) * u
  const axisMin = pad + cardWidth / 2, axisMax = axisMin + axisSpan, width = axisMax + axisMin
  const xAt = (day: number) => span ? axisMin + (day - minDay) / span * axisSpan : width / 2
  const surface = esc(theme.surface), border = esc(theme.border), primary = esc(theme.primary), muted = esc(theme.muted)
  const palette = mono ? ['#474747', '#646464', '#737373', '#535353', '#343434']
    : paletteOf(theme)?.colors ?? defaultPalette
  const surfaceColor = theme.surface !== 'transparent' ? theme.surface : theme.background
  // The ring separates axis glyphs from lines behind them; skipped on fully transparent output.
  const ring = theme.background !== 'transparent' ? theme.background : surfaceColor !== 'transparent' ? surfaceColor : undefined
  const hollow = esc(surfaceColor !== 'transparent' ? surfaceColor : 'none')
  const accentFor = (owner: string) => owner
    ? readableAccent(palette[ownerSlot(owner) % palette.length]!, surfaceColor)
    : theme.primary
  const onPrimary = luminance(theme.primary) > 0.36 ? '#000000' : '#ffffff'
  const weightOf = (weight: number) => Math.max(100, Math.min(900, weight + theme.fontWeight - 400))
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, lineWidth = stroke, dash = false, extra = '') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${lineWidth}" stroke-linecap="round"${dash ? ` stroke-dasharray="${4 * u} ${4 * u}"` : ''}${extra}/>`
  const label = (x: number, y: number, value: string, size: number, weight = 400, fill = theme.text, anchor = 'start') =>
    textBlock(x, y, value, theme, { anchor, size, weight, fill })
  const mmdd = (day: number) => formatDay(day).slice(5)

  const above: Card[] = [], below: Card[] = []
  const days = new Map<number, { priority: MilestonePriority; count: number; done: number; warn: boolean; labels: string[] }>()
  let completed = 0, overdue = 0, blocked = 0
  for (const [index, row] of rows.entries()) {
    const { item, plannedDay, status, progress, variance, priority } = row
    if (status === 'completed') completed++
    if (row.overdue) overdue++
    if (status === 'blocked') blocked++
    const warn = row.overdue || status === 'blocked'
    const shared = days.get(plannedDay) ?? { priority, count: 0, done: 0, warn: false, labels: [] }
    shared.count++
    if (status === 'completed') shared.done++
    shared.warn ||= warn
    shared.labels.push(item.label)
    if (milestonePriorities.indexOf(priority) > milestonePriorities.indexOf(shared.priority)) shared.priority = priority
    days.set(plannedDay, shared)

    const owner = item.owner?.trim() ?? '', accent = accentFor(owner), color = esc(accent)
    const content: Array<(x: number, y: number) => string> = []
    const textWidth = cardWidth - inset * 2
    let offset = cardPadY
    // Row 1: planned-date badge and status.
    const badgeHeight = 18 * u, badgeText = mmdd(plannedDay), badgeWidth = measure(badgeText, small) + 14 * u
    const statusText = `${statusLabels[status]}${row.overdue ? ' · 已逾期' : ''}`
    const statusFill = warn ? theme.primary : status === 'completed' ? theme.muted : theme.text
    const badgeTop = offset, badgeTextTop = offset + (badgeHeight - small * 1.16) / 2
    content.push((x, y) => `<rect x="${x + inset}" y="${y + badgeTop}" width="${badgeWidth}" height="${badgeHeight}" rx="${badgeHeight / 2}" fill="${color}" fill-opacity="0.13"/>`
      + label(x + inset + badgeWidth / 2, y + badgeTextTop, badgeText, small, 700, accent, 'middle')
      + label(x + cardWidth - inset, y + badgeTextTop, statusText, small, warn ? 700 : 600, statusFill, 'end'))
    offset += badgeHeight + 10 * u
    // Row 2: title led by the card's own priority glyph.
    const glyph = 14 * u, title = wrap(item.label, textWidth - glyph, theme.fontSize), titleTop = offset
    content.push((x, y) => priorityMarker(priority, x + inset + 5 * u, y + titleTop + textLineHeight(theme.fontSize) / 2, 5 * u, primary)
      + label(x + inset + glyph, y + titleTop, title.join('\n'), theme.fontSize, 700))
    offset += title.length * textLineHeight(theme.fontSize)
    const add = (value: string, gap: number, fill: string) => {
      const lines = wrap(value, textWidth, small), top = offset + gap
      content.push((x, y) => label(x + inset, y + top, lines.join('\n'), small, 400, fill))
      offset = top + lines.length * textLineHeight(small)
    }
    // Row 3: deliverable, muted and without prefix.
    const deliverable = item.deliverable?.trim()
    if (deliverable) add(deliverable, 2 * u, theme.muted)
    // Row 4: owner · actual date · variance, or owner · progress for open items.
    const facts: string[] = []
    if (item.actualDate !== undefined) facts.push(`实际 ${item.actualDate.slice(5)}`, variance)
    else if (status !== 'completed' && progress !== undefined) facts.push(`进度 ${progress}%`)
    if (owner || facts.length) {
      // Wrap by whole segments so a date or variance never splits across lines.
      const lines: string[] = []
      for (const segment of [owner, ...facts].filter(Boolean)) {
        const joined = lines.length ? `${lines[lines.length - 1]} · ${segment}` : segment
        if (lines.length && measure(joined, small) <= textWidth) lines[lines.length - 1] = joined
        else lines.push(...wrap(segment, textWidth, small))
      }
      const top = offset + 8 * u
      content.push((x, y) => {
        const svg = label(x + inset, y + top, lines.join('\n'), small, 400, theme.text)
        // The owner keeps its accent inside the same text run, so the remaining facts follow its real width.
        const first = esc(lines[0]!), lead = esc(owner)
        return owner && first.startsWith(lead)
          ? svg.replace(`>${first}</tspan>`, `><tspan fill="${color}" font-weight="${weightOf(650)}">${lead}</tspan>${first.slice(lead.length)}</tspan>`)
          : svg
      })
      offset = top + lines.length * textLineHeight(small)
    }
    if (status !== 'completed' && progress !== undefined) {
      const barTop = offset + 6 * u, barHeight = 4 * u, barWidth = textWidth
      const bar = (x: number, y: number, w: number, fill: string) =>
        `<rect x="${x + inset}" y="${y + barTop}" width="${w}" height="${barHeight}" rx="${barHeight / 2}" fill="${fill}"/>`
      content.push((x, y) => bar(x, y, barWidth, border) + (progress > 0 ? bar(x, y, barWidth * progress / 100, color) : ''))
      offset = barTop + barHeight
    }
    if (item.note) add(item.note, 8 * u, theme.muted)
    const height = offset + cardPadY
    // Phase and the full record stay available as a hover tooltip.
    const tooltip = [item.label, item.phase && `阶段：${item.phase}`, deliverable && `交付：${deliverable}`, owner && `负责人：${owner}`,
      `计划 ${item.plannedDate} · 实际 ${item.actualDate ?? '—'}`,
      `${statusText} · 进度 ${progress === undefined ? '未知' : `${progress}%`} · 偏差 ${variance}`,
      item.note && `备注：${item.note}`].filter(Boolean).join('\n')
    const card: Card = {
      anchor: xAt(plannedDay),
      height,
      accent: owner ? color : muted,
      render: (x, y) => `<g class="uml-milestone-card" data-editor-key="${esc(`milestone:${item.id}`)}"><title>${esc(tooltip)}</title>`
        + `<rect x="${x}" y="${y}" width="${cardWidth}" height="${height}" rx="${radius}" fill="${surface}" stroke="${border}" stroke-width="${stroke}" pointer-events="all"/>`
        + line(x + 3 * u, y + Math.max(8 * u, radius), x + 3 * u, y + height - Math.max(8 * u, radius), color, 2.6 * u)
        + content.map(render => render(x, y)).join('') + '</g>',
    }
    const side = index % 2 ? below : above
    side.push(card)
  }

  // Header: optional title block, then one compact line of statistics (left) and legend (right).
  const report: string[] = []
  let top = pad
  if (spec.layout?.showTitle === true) {
    const size = 24 * u, title = wrap(spec.title, width - pad * 2, size)
    report.push(label(pad, top, title.join('\n'), size, 700))
    top += title.length * textLineHeight(size) + 4 * u
    if (spec.description) {
      const description = wrap(spec.description, width - pad * 2, theme.fontSize)
      report.push(label(pad, top, description.join('\n'), theme.fontSize, 400, theme.muted))
      top += description.length * textLineHeight(theme.fontSize) + 6 * u
    }
  }
  const headSize = 12 * u
  report.push(label(pad, top, `共 ${rows.length} 项  ·  已完成 ${completed}  ·  阻塞 ${blocked}  ·  逾期 ${asOfDay === undefined ? '—' : overdue}`, headSize, 650))
  let right = width - pad
  if (data.asOfDate !== undefined) {
    report.push(label(right, top, `基准日 ${data.asOfDate}`, headSize, 600, theme.muted, 'end'))
    right -= measure(`基准日 ${data.asOfDate}`, headSize) + 24 * u
  }
  for (const priority of [...milestonePriorities].reverse()) {
    const x = right - measure(priorityLabels[priority], headSize)
    report.push(priorityMarker(priority, x - 9 * u, top + textLineHeight(headSize) / 2, 6 * u, primary),
      label(x, top, priorityLabels[priority], headSize, 400, theme.muted))
    right = x - 28 * u
  }
  top += textLineHeight(headSize) + 20 * u

  // Axis glyphs stay legible: about 12u, never below 8u even in dense clusters.
  const anchors = [...days.entries()]
  const markerRadius = anchors.map(([day], index) => {
    const x = xAt(day), before = anchors[index - 1]?.[0], after = anchors[index + 1]?.[0]
    const spacing = Math.min(before === undefined ? Infinity : x - xAt(before), after === undefined ? Infinity : xAt(after) - x)
    return Math.max(8 * u, Math.min(12 * u, spacing * 0.42))
  })
  const maxRadius = Math.max(8 * u, ...markerRadius)

  // A bold MM-DD under each planned-day anchor; the year appears on the first anchor and whenever it changes.
  const dateRowHeight = textLineHeight(dateSize) - 2 * u
  const dateLabels = anchors.map(([day], index) => {
    const x = xAt(day), text = mmdd(day), w = measure(text, dateSize)
    const year = formatDay(day).slice(0, 4)
    const showYear = index === 0 || formatDay(anchors[index - 1]![0]).slice(0, 4) !== year
    return { x, text, year: showYear ? year : undefined, left: x - w / 2, right: x + w / 2 }
  })
  const dateRows = packRows(dateLabels, 8 * u)
  const dateLaneHeights = Array<number>(Math.max(-1, ...dateRows) + 1).fill(dateRowHeight)
  for (const [index, dateLabel] of dateLabels.entries()) {
    if (dateLabel.year) dateLaneHeights[dateRows[index]!] = dateRowHeight + textLineHeight(yearSize)
  }
  let dateBandEnd = maxRadius + 10 * u
  const dateLaneTops = dateLaneHeights.map(height => {
    const laneTop = dateBandEnd
    dateBandEnd += height + 5 * u
    return laneTop
  })

  // Key-date and baseline pills share one or more rows just above the axis.
  const pillHeight = 22 * u, pillLabel = 12 * u, pillDate = 10.5 * u, pillGap = 5 * u
  const pills = [
    ...keyDates.map(keyDate => ({ day: keyDate.day, name: keyDate.label, note: keyDate.note, baseline: false })),
    ...(asOfDay === undefined ? [] : [{ day: asOfDay, name: '基准日', note: undefined as string | undefined, baseline: true }]),
  ].sort((a, b) => a.day - b.day || Number(a.baseline) - Number(b.baseline)).map(pill => {
    const w = measure(pill.name, pillLabel) + 5 * u + measure(mmdd(pill.day), pillDate) + 20 * u
    const x = xAt(pill.day), clamp = (left: number) => Math.max(pad, Math.min(width - pad - w, left))
    // Prefer a centered pill, else extend it to one side so it does not cover an upper leader near the axis.
    const blocked = (left: number) => above.some(card => Math.abs(card.anchor - x) > 1 && card.anchor > left - maxRadius && card.anchor < left + w + maxRadius)
    const left = [x - w / 2, x - 12 * u, x + 12 * u - w].map(clamp).find(candidate => !blocked(candidate)) ?? clamp(x - w / 2)
    return { ...pill, w, left, right: left + w }
  }).sort((a, b) => a.left - b.left)
  const pillRows = packRows(pills, 6 * u)
  const pillBottom = maxRadius + 16 * u
  const pillExtent = pills.length ? pillBottom + (Math.max(...pillRows) + 1) * (pillHeight + pillGap) - pillGap : maxRadius

  const cardClearance = 28 * u
  const upperFirst = Math.max(56 * u, pillExtent + cardClearance), lowerFirst = dateBandEnd + cardClearance
  const upper = placeCards(above, cardWidth, pad, width - pad, radius, u, upperFirst)
  const lower = placeCards(below, cardWidth, pad, width - pad, radius, u, lowerFirst, dateBandEnd)
  const extent = (cards: Placement[], minimum: number) => cards.reduce((depth, card) => Math.max(depth, card.depth + card.card.height), minimum)
  const axisY = top + extent(upper, upperFirst)
  const bottom = axisY + extent(lower, lowerFirst)
  const backdrop: string[] = [], guides: string[] = [], stems: string[] = [], flags: string[] = [], leads: string[] = [], tiles: string[] = []
  for (const [layer, side] of [[upper, -1], [lower, 1]] as const) {
    for (const { card, x, depth, leadX, leadDepth } of layer) {
      // All lower leaders start beneath the date band, including any staggered labels.
      const from = side === 1 ? dateBandEnd : 0
      leads.push(line(card.anchor, axisY + side * from, leadX, axisY + side * leadDepth, card.accent))
      tiles.push(card.render(x, side === -1 ? axisY - depth - card.height : axisY + depth))
    }
  }

  // Axis: the elapsed part up to the baseline in primary, the remainder muted.
  const start = axisMin - 22 * u, end = axisMax + 34 * u, axisWidth = 3 * u
  const split = asOfDay === undefined ? end : xAt(asOfDay)
  const tail = asOfDay === undefined ? primary : muted
  guides.push(`<g class="uml-milestone-axis">${split > start ? line(start, axisY, split, axisY, primary, axisWidth) : ''}`
    + (split < end ? line(split, axisY, end, axisY, tail, axisWidth) : '')
    + `<path d="M ${end - 9 * u} ${axisY - 5.5 * u} L ${end} ${axisY} L ${end - 9 * u} ${axisY + 5.5 * u}" fill="none" stroke="${tail}" stroke-width="${axisWidth}" stroke-linecap="round" stroke-linejoin="round"/></g>`)

  // Split guides at the date band; no background paint is needed to protect the text.
  for (const [index, pill] of pills.entries()) {
    const x = xAt(pill.day), y = axisY - pillBottom - pillRows[index]! * (pillHeight + pillGap) - pillHeight
    const kind = pill.baseline ? 'uml-milestone-baseline' : 'uml-milestone-keydate', color = pill.baseline ? muted : primary
    const guide = (from: number, to: number) => line(x, from, x, to, color, u, true, ` stroke-opacity="${pill.baseline ? 0.5 : 0.32}"`)
    backdrop.push(`<g class="${kind}" pointer-events="none">${guide(top - 4 * u, axisY)}${guide(axisY + dateBandEnd, bottom)}</g>`)
    const textTop = y + (pillHeight - pillLabel * 1.16) / 2, left = pill.left + 10 * u
    const ink = pill.baseline ? theme.muted : onPrimary
    const tip = [`${pill.name} ${formatDay(pill.day)}`, pill.note].filter(Boolean).join('\n')
    // Stems go first so pills in lower rows sit on top of stems from higher rows.
    stems.push(line(x, y + pillHeight, x, axisY, color, 1.6 * u))
    flags.push(`<g class="${kind}"><title>${esc(tip)}</title>`
      + `<rect x="${pill.left}" y="${y}" width="${pill.w}" height="${pillHeight}" rx="${pillHeight / 2}"`
      + (pill.baseline ? ` fill="${hollow}" stroke="${muted}" stroke-width="${1.3 * u}"/>` : ` fill="${primary}"/>`)
      + label(left, textTop, pill.name, pillLabel, 700, ink)
      + label(left + measure(pill.name, pillLabel) + 5 * u, textTop + (pillLabel - pillDate) * 0.9, mmdd(pill.day), pillDate, 500, ink)
      + `<circle cx="${x}" cy="${axisY}" r="${3.6 * u}" fill="${color}"${ring === undefined ? '' : ` stroke="${esc(ring)}" stroke-width="${1.5 * u}"`}/></g>`)
  }

  guides.push(`<g class="uml-milestone-keydate-stems" pointer-events="none">${stems.join('')}</g>`, ...flags)
  for (const [index, [day, { priority, count, done, warn, labels }]] of anchors.entries()) {
    const x = xAt(day), r = markerRadius[index]!, complete = done === count
    // A shared anchor uses the highest priority on that date; each card also carries its own glyph.
    const backing = ring === undefined ? '' : priorityShape(priority, x, axisY, r, `fill="${esc(ring)}" stroke="${esc(ring)}" stroke-width="${6 * u}"`)
    const body = priorityShape(priority, x, axisY, r, `fill="${complete ? primary : hollow}" stroke="${primary}" stroke-width="${warn ? 3.6 * u : 2.2 * u}"`)
    // Blocked or overdue: heavier outline plus a solid center dot, recognisable without color.
    const dot = warn && !complete ? `<circle cx="${x}" cy="${axisY + (priority === 'critical' ? r * 0.1 : 0)}" r="${Math.max(2.4 * u, r * 0.28)}" fill="${primary}"/>` : ''
    guides.push(`<g class="uml-milestone-planned"><title>${esc(`${formatDay(day)} · ${count} 项\n${labels.join('\n')}`)}</title>${backing}${body}${dot}</g>`)
    const dateLabel = dateLabels[index]!, labelTop = axisY + dateLaneTops[dateRows[index]!]!
    guides.push(`<g class="uml-milestone-date">${label(x, labelTop, dateLabel.text, dateSize, 800, theme.primary, 'middle')}`
      + (dateLabel.year ? label(x, labelTop + dateRowHeight, dateLabel.year, yearSize, 500, theme.muted, 'middle') : '') + '</g>')
  }
  return frame(spec, theme, width, bottom + pad, `<g data-layout-root="" class="uml-milestone-timeline">`
    + `${report.join('')}${backdrop.join('')}<g class="uml-milestone-leaders" pointer-events="none">${leads.join('')}</g>${guides.join('')}${tiles.join('')}</g>`)
}
