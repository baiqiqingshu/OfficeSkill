import * as zlib from 'node:zlib'
import { parseXml } from './diagram-xml.mjs'

const MiB = 1024 * 1024
const maxPage = 12 * MiB
const maxPages = 256

// Read only page streams. Never unpack attachments, write paths or allocate
// based solely on the untrusted uncompressed sizes in the ZIP directory.
function zipPages(data) {
  const u16 = i => data.readUInt16LE(i)
  const u32 = i => data.readUInt32LE(i)
  const invalid = () => { throw new Error('EDDX ZIP 目录无效或不支持分卷、ZIP64') }
  let end = data.length - 22
  const limit = Math.max(0, end - 65535)
  while (end >= limit && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length)) end--
  if (end < limit || u32(end + 4) || u16(end + 8) !== u16(end + 10)) invalid()
  const count = u16(end + 10)
  if (count > 4096) throw new Error('EDDX ZIP 条目数量超限')
  let pos = u32(end + 16)
  if (pos + u32(end + 12) !== end) invalid()
  const pages = [], names = new Set()
  let total = 0, compressed = 0
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) invalid()
    const nameLength = u16(pos + 28)
    const next = pos + 46 + nameLength + u16(pos + 30) + u16(pos + 32)
    if (next > end) invalid()
    const filename = data.subarray(pos + 46, pos + 46 + nameLength)
    const name = filename.toString().replaceAll('\\', '/').toLowerCase()
    const match = /^(?:pages\/)?page(\d{1,9})\.xml$/.exec(name)
    if (match) {
      const method = u16(pos + 10), crc = u32(pos + 16)
      const size = u32(pos + 24), packed = u32(pos + 20), offset = u32(pos + 42)
      total += size
      compressed += packed
      if (pages.length >= maxPages || size > maxPage || total > 64 * MiB || compressed > data.length) {
        throw new Error('EDDX 页面数量或解压大小超限')
      }
      if (names.has(name) || offset + 30 > u32(end + 16) || u32(offset) !== 0x04034b50) invalid()
      names.add(name)
      if ((u16(pos + 8) | u16(offset + 6)) & 1) throw new Error('不支持加密 EDDX')
      const start = offset + 30 + u16(offset + 26) + u16(offset + 28)
      if (start + packed > u32(end + 16) || u16(offset + 8) !== method ||
          !data.subarray(offset + 30, offset + 30 + u16(offset + 26)).equals(filename)) invalid()
      pages.push({ index: Number(match[1]), read() {
        const bytes = data.subarray(start, start + packed)
        if (method !== 0 && method !== 8) throw new Error('不支持此 ZIP 压缩方式')
        const xml = method === 0 ? bytes : zlib.inflateRawSync(bytes, { maxOutputLength: Math.max(1, size) })
        if (xml.length !== size || (zlib.crc32 && zlib.crc32(xml) !== crc)) throw new Error('页面长度或 CRC 校验失败')
        return xml
      } })
    }
    pos = next
  }
  if (pos !== end) invalid()
  if (!pages.length) throw new Error('EDDX 中没有找到 pages/pageN.xml')
  return pages.sort((a, b) => a.index - b.index)
}

const children = node => Array.from(node?.childNodes ?? []).filter(n => n.nodeType === 1)
const child = (node, name) => children(node).find(n => n.localName === name)
const attr = (node, name) => node?.getAttribute(name) ?? ''
const value = node => attr(node, 'V') || node?.textContent?.trim() || ''
const clamp = n => Math.min(1e6, Math.max(-1e6, n))
function number(node, key) {
  const raw = value(child(node, key)) || attr(node, key)
  return raw.trim() && Number.isFinite(Number(raw)) ? clamp(Number(raw)) : undefined
}

function readXml(bytes) {
  if (bytes.length > maxPage) throw new Error('EDDX XML 大小超限')
  const encoding = bytes[0] === 255 ? 'utf-16le' : bytes[0] === 254 ? 'utf-16be' : 'utf-8'
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
  // Bound DOM overhead as well as bytes (many tiny nodes / attributes).
  let count = 0, depth = 0, attributes = 0
  for (const token of text.matchAll(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<[^<>]*>/g)) {
    const tag = token[0]
    if (++count > 240000 || tag.length > 65536) throw new Error('EDDX XML 结构超限')
    if (/^<[!?]/.test(tag)) continue
    attributes += (tag.match(/=/g) ?? []).length
    if (attributes > 300000) throw new Error('EDDX XML 属性数量超限')
    if (tag.startsWith('</')) depth--
    else if (!tag.endsWith('/>') && ++depth > 96) throw new Error('EDDX XML 嵌套过深')
  }
  return parseXml(text).documentElement
}

// Texts/Text/TextBlock/Text/pp/tp: concatenate formatting runs, not the
// indentation between them. Keep distinct paragraphs and text blocks.
function labelOf(shape) {
  const labels = []
  for (const block of children(child(shape, 'Texts') ?? shape)) {
    if (block.localName !== 'Text' && block.localName !== 'TextBlock') continue
    const body = child(block, 'TextBlock') ?? block
    const text = child(body, 'Text') ?? body
    const paragraphs = children(text).filter(el => el.localName === 'pp')
    const label = (paragraphs.length ? paragraphs : [text]).map(p => {
      const runs = children(p).filter(el => el.localName === 'tp')
      return runs.length ? runs.map(run => attr(run, 'V') || run.textContent).join('') : value(p)
    }).join('\n').trim()
    if (label) labels.push(label)
  }
  return labels.join('\n') || attr(shape, 'Text').trim()
}

function kindOf(name) {
  if (/decision|diamond|判断|判定|菱形/i.test(name)) return 'decision'
  if (/start|end\b|terminat|开始|结束|终止/i.test(name)) return 'terminal'
  if (/database|cylinder|数据库/i.test(name)) return 'database'
  if (/subprocess|predefined|子流程|预定义/i.test(name)) return 'subroutine'
  if (/input|output|parallelogram|输入|输出/i.test(name)) return 'io'
  if (/actor|参与者/i.test(name)) return 'actor'
  if (/ellipse|use\s*case|椭圆|用例/i.test(name)) return 'usecase'
  if (/note|annotation|text|注释|文本/i.test(name)) return 'note'
  if (/hexagon|六边形/i.test(name)) return 'hexagon'
  return 'action'
}

function boxOf(transform, origin) {
  const x = number(transform, 'GPinX') ?? number(transform, 'PinX')
  const y = number(transform, 'GPinY') ?? number(transform, 'PinY')
  if (x == null || y == null) return
  const w = number(transform, 'Width'), h = number(transform, 'Height')
  const box = {
    cx: clamp(origin.x + x + (w == null ? 0 : w / 2 - (number(transform, 'LocPinX') ?? w / 2))),
    cy: clamp(origin.y + y + (h == null ? 0 : h / 2 - (number(transform, 'LocPinY') ?? h / 2))),
  }
  if (w) box.width = Math.min(100000, Math.max(8, Math.abs(w)))
  if (h) box.height = Math.min(100000, Math.max(8, Math.abs(h)))
  return box
}

function endpoint(item, prefix) {
  const points = child(item.shape, 'ConPoints') ?? item.transform
  const x = number(points, `${prefix}X`), y = number(points, `${prefix}Y`)
  const formula = attr(child(item.transform, `${prefix}Tag`), 'F') || attr(child(points, `${prefix}X`), 'F')
  return {
    ref: /Shape\.?(\d+)\./i.exec(formula)?.[1],
    point: x == null || y == null ? null : { x: clamp(item.origin.x + x), y: clamp(item.origin.y + y) },
  }
}

function anchor(point, box) {
  if (!point || !box?.width || !box.height) return
  const x = (point.x - box.cx) / box.width, y = (point.y - box.cy) / box.height
  if (Math.abs(Math.max(Math.abs(x), Math.abs(y)) - 0.5) > 0.04) return
  const unit = n => Math.max(0, Math.min(1, n + 0.5))
  return Math.abs(x) > Math.abs(y) ? { x: Number(x > 0), y: unit(y) } : { x: unit(x), y: Number(y > 0) }
}

function bends(shape, begin, end) {
  if (!begin || !end) return []
  const geometry = child(child(shape, 'Geometries'), 'Geometry')
  const path = children(geometry).filter(el => /To$/.test(el.localName))
  if (path.length < 3 || path.length > 66 || path[0].localName !== 'MoveTo') return []
  const points = []
  for (const step of path) {
    const x = number(step, 'X'), y = number(step, 'Y')
    if (x == null || y == null || (points.length && step.localName !== 'LineTo')) return []
    points.push({ x: clamp(begin.x + x), y: clamp(begin.y + y) })
  }
  const last = points.at(-1)
  if (Math.hypot(last.x - end.x, last.y - end.y) > 1) return []
  return points.slice(1, -1)
}

function convert(page, title, warnings) {
  const nodes = [], edges = [], lines = [], byId = new Map(), links = new Map()
  const adjustments = { elements: {}, edges: {} }
  let serial = 0, grouped = false, skipped = 0, inferred = 0
  function visit(parent, origin) {
    for (const shape of children(parent)) {
      if (shape.localName === 'Shapes') { visit(shape, origin); continue }
      if (shape.localName !== 'Shape') continue
      if (++serial > 4000) throw new Error('单页图形数量超限')
      const key = attr(shape, 'ID')
      const id = `s${/^\d{1,16}$/.test(key) ? key : `_${serial}`}`
      if (key && byId.has(key)) throw new Error('图形 ID 重复')
      const type = attr(shape, 'Type')
      const name = attr(shape, 'NameU') || attr(shape, 'Name')
      const transform = child(shape, 'Transform') ?? shape
      const label = labelOf(shape)
      const item = { id, key, shape, transform, origin, label }
      if (key) byId.set(key, item)
      if (/^(?:ConnectLine|Connector|Line|DynamicConnector)$/i.test(type) || child(shape, 'ConPoints') || child(transform, 'BeginTag')) {
        lines.push(item)
        continue
      }
      const box = boxOf(transform, origin)
      if (child(shape, 'Shapes') || child(shape, 'Shape')) {
        grouped = true
        const first = nodes.length
        visit(shape, box ? { x: box.cx - (box.width ?? 0) / 2, y: box.cy - (box.height ?? 0) / 2 } : origin)
        if (first < nodes.length && !label) {
          item.node = nodes[first]
          continue
        }
      }
      item.node = { id, label: label || name || type || `图形 ${serial}`, kind: kindOf(`${name} ${type}`) }
      nodes.push(item.node)
      if (box) adjustments.elements[`nodes/${id}`] = box
    }
  }
  visit(page, { x: 0, y: 0 })
  if (!nodes.length) throw new Error('没有可编辑节点')
  // Connect.FromShape is the connector, not the source node. In Edraw 13
  // FromPart 9 = Begin and 12 = End; XML order is not significant.
  for (const link of children(child(page, 'Connects') ?? page)) {
    if (link.localName !== 'Connect') continue
    const key = attr(link, 'FromShape')
    const pair = links.get(key) ?? {}
    const part = attr(link, 'FromPart')
    if (part === '9' || /^begin/i.test(attr(link, 'FromCell'))) pair.from = attr(link, 'ToShape')
    if (part === '12' || /^end/i.test(attr(link, 'FromCell'))) pair.to = attr(link, 'ToShape')
    links.set(key, pair)
  }
  const box = node => adjustments.elements[`nodes/${node.id}`]
  function resolve(ref, endpoint) {
    const node = byId.get(ref)?.node ?? byId.get(endpoint.ref)?.node
    if (node || ref || endpoint.ref || !endpoint.point) return node
    let closest, best = 6
    for (const candidate of nodes) {
      const b = box(candidate)
      if (!b?.width || !b.height) continue
      const dx = Math.abs(endpoint.point.x - b.cx) - b.width / 2
      const dy = Math.abs(endpoint.point.y - b.cy) - b.height / 2
      const gap = Math.abs(Math.max(dx, dy))
      if (gap < best) { closest = candidate; best = gap }
    }
    if (closest) inferred++
    return closest
  }
  for (const item of lines) {
    const pair = links.get(item.key)
    const begin = endpoint(item, 'Begin'), end = endpoint(item, 'End')
    const source = resolve(pair?.from, begin), target = resolve(pair?.to, end)
    if (!source || !target) { skipped++; continue }
    const line = child(child(item.shape, 'ShapeFormat'), 'LineFormat')
    const edge = { id: item.id, from: source.id, to: target.id }
    if (item.label) edge.label = item.label
    if (attr(child(line, 'EndArrow'), 'ID') === '0') edge.arrow = 'none'
    if (Number(attr(child(line, 'BeginArrow'), 'ID')) > 0) edge.startArrow = 'arrow'
    if (Number(attr(child(line, 'LinePattern'), 'ID')) > 1) edge.dashed = true
    const adjustment = { waypoints: bends(item.shape, begin.point, end.point) }
    const start = anchor(begin.point, box(source)), finish = anchor(end.point, box(target))
    if (start) adjustment.sourceAnchor = start
    if (finish) adjustment.targetAnchor = finish
    if (start || finish || adjustment.waypoints.length) adjustments.edges[edge.id] = adjustment
    edges.push(edge)
  }
  if (grouped) warnings.push(`${title}：组合图形已展开，组合端点和位置为近似值`)
  if (inferred) warnings.push(`${title}：按位置推断了 ${inferred} 个连线端点`)
  if (skipped) warnings.push(`${title}：跳过 ${skipped} 条缺少有效端点的连线`)
  return {
    version: 1, type: 'flowchart', title, nodes, edges,
    style: { nodeWidth: 80, nodeHeight: 32, fontSize: 12, radius: 0 },
    layout: { showTitle: false, adjustments },
  }
}

export function parseEddx(buffer) {
  const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (input.length > 32 * MiB) throw new Error('EDDX 文件超过 32 MiB')
  const diagrams = [], warnings = []
  function add(page, index) {
    const title = attr(page, 'Name').trim() || attr(page, 'NameU').trim() || `Page-${index}`
    try {
      if (page.localName !== 'Page') throw new Error('缺少 Page 根元素')
      diagrams.push(convert(page, title, warnings))
    } catch (error) {
      warnings.push(`${title}：跳过页面：${error.message}`)
    }
  }
  if (input[0] === 0x50 && input[1] === 0x4b) {
    for (const entry of zipPages(input)) {
      try { add(readXml(entry.read()), entry.index) }
      catch (error) { warnings.push(`page${entry.index}.xml：跳过页面：${error.message}`) }
    }
  } else {
    const root = readXml(input)
    const pages = root.localName === 'Page' ? [root] : children(child(root, 'Pages') ?? root).filter(el => el.localName === 'Page')
    if (pages.length > maxPages) throw new Error('EDDX 页面数量超限')
    pages.forEach((page, i) => add(page, i + 1))
  }
  if (!diagrams.length) throw new Error(warnings.join('；') || '没有找到 EDDX 页面')
  return { diagrams, warnings }
}
