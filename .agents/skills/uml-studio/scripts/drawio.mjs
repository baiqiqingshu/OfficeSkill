import { inflateRawSync } from 'node:zlib'
import { parseXml } from './diagram-xml.mjs'

const MiB = 1024 * 1024
const children = node => Array.from(node?.childNodes ?? []).filter(n => n.nodeType === 1)
const child = (node, name) => children(node).find(n => n.localName === name)
const attr = (node, key) => node?.getAttribute(key) ?? ''
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const coordinate = value => clamp(value, -1e6, 1e6)
const number = (node, key) => coordinate(Number(attr(node, key)) || 0)

function pageModel(page, budget) {
  if (page.localName === 'mxGraphModel') return page
  const nested = child(page, 'mxGraphModel')
  if (nested) return nested
  let xml = page.textContent.trim()
  if (!xml) throw new Error('页面为空')
  if (!/^(?:<|%3c)/i.test(xml)) {
    // diagrams.net: base64(raw DEFLATE(encodeURIComponent(xml))).
    const maxOutputLength = Math.min(16 * MiB, budget.remaining)
    if (!maxOutputLength) throw new Error('解压总大小超限')
    let data
    try {
      data = inflateRawSync(Buffer.from(xml, 'base64'), { maxOutputLength })
    } catch (error) {
      // A malformed stream may have produced output before failing.
      budget.remaining -= maxOutputLength
      if (error.code === 'ERR_BUFFER_TOO_LARGE') {
        throw new Error('页面解压大小超限')
      }
      throw new Error('无法解压 draw.io 页面')
    }
    budget.remaining -= data.length
    xml = data.toString('utf8').trim()
  }
  const model = parseXml(xml.startsWith('<') ? xml : decodeURIComponent(xml)).documentElement
  if (model.localName !== 'mxGraphModel') throw new Error('缺少 mxGraphModel')
  return model
}

const entities = new Map(Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»',
  ndash: '–', mdash: '—', bull: '•', rarr: '→', larr: '←',
}))

function plainText(value) {
  return value.replace(/\r\n?/g, '\n')
    .replace(/<\s*(?:br|\/?(?:div|p|li|tr|h[1-6]))\b[^>]*>/gi, '\n')
    .replace(/<\/?(?:b|i|u|s|em|strong|a|span|font|sub|sup|code|pre|table|tbody|td|th|ul|ol|img|strike)\b[^>]*>/gi, '')
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (match, key) => {
      if (!key.startsWith('#')) return entities.get(key) ?? match
      const n = Number(key.slice(1).replace(/^x/i, '0x'))
      return n <= 0x10ffff ? String.fromCodePoint(n) : match
    })
    .replace(/\u00a0/g, ' ').replace(/\n\s*/g, '\n').trim()
}

function readStyle(value) {
  const style = Object.create(null)
  for (const part of value.split(';')) {
    const i = part.indexOf('=')
    if (i >= 0) style[part.slice(0, i)] = part.slice(i + 1)
    else if (part) style.shape = part
  }
  return style
}

function nodeKind({ shape = '', aspect }) {
  switch (shape.split('.').at(-1).toLowerCase()) {
    case 'rhombus': case 'diamond': case 'decision': return 'decision'
    case 'ellipse': return aspect === 'fixed' ? 'circle' : 'usecase'
    case 'doubleellipse': case 'endstate': return 'end'
    case 'startstate': return 'start'
    case 'circle': return 'circle'
    case 'umlactor': case 'actor': return 'actor'
    case 'umlclass': case 'class': return 'class'
    case 'interface': case 'umlinterface': return 'interface'
    case 'component': case 'umlcomponent': return 'component'
    case 'package': case 'folder': return 'package'
    case 'datastore': case 'cylinder': case 'cylinder3': case 'database': return 'database'
    case 'server': case 'cube': return 'server'
    case 'note': return 'note'
    case 'terminator': case 'stadium': return 'terminal'
    case 'process': case 'predefined_process': return 'subroutine'
    case 'parallelogram': case 'data': return 'io'
    case 'hexagon': return 'hexagon'
    case 'trapezoid': return 'trapezoid'
    default: return 'action'
  }
}

function nodeStyle(style) {
  const result = style.shape === 'text' ? { surface: 'transparent', border: 'transparent' } : {}
  for (const [key, field] of [['fillColor', 'surface'], ['strokeColor', 'border'], ['fontColor', 'text']]) {
    const color = style[key]
    if (color === 'none' || color === 'transparent') result[field] = 'transparent'
    else if (/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(color)) result[field] = color
  }
  if (+style.fontSize) result.fontSize = clamp(+style.fontSize, 8, 48)
  if (+style.strokeWidth) result.lineWidth = clamp(+style.strokeWidth, 0.5, 8)
  if (style.fontStyle & 1) result.fontWeight = 700
  if (style.fontStyle & 2) result.fontStyle = 'italic'
  if (style.fontStyle & 4) result.textDecoration = 'underline'
  if (style.rounded === '1') result.radius = 10
  return result
}

function readCells(root, warn) {
  const cells = new Map()
  const used = new Set()
  let nextId = 1
  for (const wrapper of children(root)) {
    const cell = wrapper.localName === 'mxCell' ? wrapper : child(wrapper, 'mxCell')
    if (!cell) continue
    const raw = attr(wrapper, 'id') || attr(cell, 'id')
    if (raw && cells.has(raw)) { warn(`忽略重复单元格 ${raw}`); continue }
    let id = raw.replace(/[^A-Za-z0-9_:.-]/g, '_')
    if (!id || id in Object.prototype || used.has(id)) {
      do { id = `cell-${nextId++}` } while (used.has(id))
    }
    used.add(id)
    const label = plainText(attr(wrapper, 'label') || attr(cell, 'value') || attr(wrapper, 'value'))
    cells.set(raw || Symbol(), {
      id, label, style: readStyle(attr(cell, 'style')), geometry: child(cell, 'mxGeometry'),
      parentId: attr(cell, 'parent'), vertex: attr(cell, 'vertex') === '1',
      edge: attr(cell, 'edge') === '1', hidden: attr(cell, 'visible') === '0',
      source: attr(cell, 'source'), target: attr(cell, 'target'), members: [],
    })
  }
  for (const item of cells.values()) {
    item.parent = cells.get(item.parentId)
    item.parent?.members.push(item)
  }
  return cells
}

// Resolve parents before children, independent of the order of mxCell records.
function position(item, depth = 0) {
  if (item.box) return item.box
  if (item.visiting || depth > 256) throw new Error('分组循环或嵌套过深')
  item.visiting = true
  const parent = item.parent ? position(item.parent, depth + 1) : { x: 0, y: 0 }
  item.depth = (item.parent?.depth ?? 0) + 1
  if (item.depth > 256) throw new Error('分组嵌套过深')
  item.hidden ||= !!item.parent?.hidden
  const g = item.geometry
  const relative = attr(g, 'relative') === '1' && item.vertex
  const offset = relative && children(g).find(p => attr(p, 'as') === 'offset')
  const axis = (key, size) => coordinate(parent[key] + number(g, key) * (relative ? parent[size] ?? 1 : 1)
    + (offset ? number(offset, key) : 0))
  item.box = {
    x: axis('x', 'width'), y: axis('y', 'height'),
    width: Math.max(0, number(g, 'width')), height: Math.max(0, number(g, 'height')),
  }
  return item.box
}

function center({ x, y, width, height }) {
  const result = { cx: coordinate(x + width / 2), cy: coordinate(y + height / 2) }
  if (width) result.width = clamp(width, 8, 1e5)
  if (height) result.height = clamp(height, 8, 1e5)
  return result
}

function anchor(style, prefix) {
  const x = Number(style[prefix + 'X']), y = Number(style[prefix + 'Y'])
  if (Number.isFinite(x) && Number.isFinite(y)) return { x: clamp(x, 0, 1), y: clamp(y, 0, 1) }
}

function arrow(name, fill) {
  if (name === 'none') return 'none'
  if (name.startsWith('open')) return 'open'
  if (name === 'oval') return 'circle'
  if (name === 'cross') return 'cross'
  if (name.startsWith('block') && fill === '0') return 'triangle'
  return 'arrow'
}

function relation(item, source, target) {
  const { style, geometry, id } = item
  const edge = { id, from: source.id, to: target.id, kind: 'flow' }
  if (item.label) edge.label = item.label
  for (const member of item.members) {
    if (member.hidden || !member.label || !member.vertex) continue
    const x = number(member.geometry, 'x')
    const field = x < -0.5 ? 'fromLabel' : x > 0.5 ? 'toLabel' : 'label'
    edge[field] = [edge[field], member.label].filter(Boolean).join('\n')
  }
  if (style.dashed === '1') edge.dashed = true
  if (+style.strokeWidth >= 3) edge.thick = true
  let { startArrow = 'none', endArrow = 'classic', startFill, endFill } = style
  const array = children(geometry).find(n => attr(n, 'as') === 'points')
  const origin = item.parent?.box ?? { x: 0, y: 0 }
  const waypoints = children(array).filter(p => p.localName === 'mxPoint').map(p => ({
    x: coordinate(origin.x + number(p, 'x')), y: coordinate(origin.y + number(p, 'y')),
  }))
  let exit = anchor(style, 'exit'), entry = anchor(style, 'entry')
  // Studio draws ownership diamonds at the source and generalization triangles at the target.
  if (endArrow.startsWith('diamond') || (arrow(startArrow, startFill) === 'triangle' && endArrow === 'none')) {
    ;[edge.from, edge.to] = [edge.to, edge.from]
    ;[edge.fromLabel, edge.toLabel] = [edge.toLabel, edge.fromLabel]
    if (!edge.fromLabel) delete edge.fromLabel
    if (!edge.toLabel) delete edge.toLabel
    ;[startArrow, endArrow, startFill, endFill] = [endArrow, startArrow, endFill, startFill]
    ;[exit, entry] = [entry, exit]
    waypoints.reverse()
  }
  edge.arrow = arrow(endArrow, endFill)
  if (startArrow.startsWith('diamond')) edge.kind = startFill === '0' ? 'aggregation' : 'composition'
  else {
    if (startArrow !== 'none') edge.startArrow = arrow(startArrow, startFill)
    if (edge.arrow === 'triangle') edge.kind = edge.dashed ? 'realization' : 'inheritance'
    else if (edge.arrow === 'none') edge.kind = 'association'
    else if (edge.dashed) edge.kind = /include/i.test(edge.label) ? 'include' : /extend/i.test(edge.label) ? 'extend' : 'dependency'
  }
  const adjustment = { waypoints }
  if (exit) adjustment.sourceAnchor = exit
  if (entry) adjustment.targetAnchor = entry
  return { edge, adjustment }
}

function convert(model, title, warn) {
  const cells = readCells(child(model, 'root'), warn)
  const endpoints = new Set()
  for (const item of cells.values()) {
    position(item)
    if (item.edge && !item.hidden) { endpoints.add(item.source); endpoints.add(item.target) }
  }
  const nodes = [], groups = [], edges = []
  const adjustments = { elements: {}, edges: {} }
  // A Studio group cannot be an edge endpoint. Keep connected containers as
  // nodes, while still using their local coordinate system for descendants.
  for (const [raw, item] of cells) {
    if (!item.vertex || item.hidden || item.parent?.edge) continue
    item.group = !endpoints.has(raw) && item.members.some(m => m.vertex && !m.hidden)
    item.node = !item.group
  }
  for (const item of cells.values()) {
    if (!item.group && !item.node) continue
    const { id, label, style } = item
    let parent = item.parent
    while (parent && !parent.group) parent = parent.parent
    const kind = nodeKind(style)
    if (item.group) {
      const group = { id, label: label || ' ', kind: kind === 'package' ? 'package' : 'boundary' }
      if (parent) group.parent = parent.id
      groups.push(group)
    } else {
      const node = { id, label: label || ' ', kind, style: nodeStyle(style) }
      if (parent) node.group = parent.id
      if (style.image || style.shape === 'image') warn(`图片 ${id} 已转为普通节点，未加载外部资源`)
      nodes.push(node)
    }
    if (item.geometry) adjustments.elements[`${item.group ? 'groups' : 'nodes'}/${id}`] = center(item.box)
  }
  if (!nodes.length) throw new Error('没有可编辑节点')
  for (const item of cells.values()) {
    if (!item.edge || item.hidden) continue
    const source = cells.get(item.source), target = cells.get(item.target)
    if (!source?.node || !target?.node) { warn(`忽略缺少有效端点的连线 ${item.id}`); continue }
    const { edge, adjustment } = relation(item, source, target)
    edges.push(edge)
    if (adjustment.waypoints.length || adjustment.sourceAnchor || adjustment.targetAnchor) adjustments.edges[edge.id] = adjustment
  }
  return {
    version: 1, type: 'flowchart', title, nodes, groups, edges,
    style: { nodeWidth: 80, nodeHeight: 32, fontSize: 12, radius: 0 },
    layout: { showTitle: false, adjustments },
  }
}

export function parseDrawio(buffer) {
  const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (input.length > 32 * MiB) throw new Error('draw.io 文件超过 32 MiB')
  const root = parseXml(input.toString('utf8').trim()).documentElement
  const pages = root.localName === 'mxfile' ? children(root).filter(n => n.localName === 'diagram')
    : ['mxGraphModel', 'diagram'].includes(root.localName) ? [root] : []
  if (!pages.length) throw new Error('没有找到 draw.io 页面或 mxGraphModel')
  const diagrams = [], warnings = []
  const budget = { remaining: 64 * MiB }
  for (const [index, page] of pages.entries()) {
    const title = attr(page, 'name').trim() || `Page-${index + 1}`
    const warn = message => warnings.push(`${title}：${message}`)
    try {
      diagrams.push(convert(pageModel(page, budget), title, warn))
    } catch (error) {
      warn(`跳过页面：${error.message}`)
    }
  }
  if (!diagrams.length) throw new Error(warnings.join('；'))
  return { diagrams, warnings }
}
