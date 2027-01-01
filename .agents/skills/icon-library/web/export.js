const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const SVG_TYPE = 'image/svg+xml'
const elements = new Set([
  'svg', 'g', 'defs', 'title', 'desc', 'path', 'rect', 'circle', 'ellipse',
  'line', 'polyline', 'polygon', 'linearGradient', 'radialGradient', 'stop',
  'clipPath', 'mask',
])
const attributes = new Set(`
  id version viewBox preserveAspectRatio width height x y x1 y1 x2 y2
  cx cy r rx ry fx fy fr d points pathLength transform opacity color
  fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin
  stroke-miterlimit stroke-opacity stroke-dasharray stroke-dashoffset
  clip-path clip-rule clipPathUnits mask maskUnits maskContentUnits
  offset stop-color stop-opacity gradientUnits gradientTransform spreadMethod
  vector-effect shape-rendering role aria-hidden aria-label aria-labelledby aria-describedby focusable
`.trim().split(/\s+/))

// 仅解析为独立 XML 文档，绝不将节点挂到页面。
function parseSVG(text) {
  if (typeof text !== 'string' || /<!DOCTYPE|<!ENTITY|<\?(?!xml\s)/i.test(text)) {
    throw new Error('SVG 内容无效或包含不允许的文档声明')
  }
  const doc = new DOMParser().parseFromString(text, SVG_TYPE)
  const root = doc.documentElement
  if (root?.nodeName !== 'svg' || root.namespaceURI !== SVG_NS ||
      doc.doctype || doc.getElementsByTagName('parsererror').length) {
    throw new Error('请提供格式正确且带 SVG 命名空间的文件')
  }
  return root
}

export function validateSVG(text) {
  const root = parseSVG(text)
  for (const node of root.ownerDocument.getElementsByTagName('*')) {
    if (node.namespaceURI !== SVG_NS || !elements.has(node.nodeName)) {
      throw new Error(`不支持的 SVG 元素：${node.nodeName}`)
    }
    for (const { name, value } of node.attributes) {
      if (name === 'xmlns' && value === SVG_NS) continue
      if (name === 'xmlns:xlink' && value === XLINK_NS) continue
      if (!attributes.has(name)) throw new Error(`不支持的 SVG 属性：${name}`)
      if (name.startsWith('aria-')) continue
      // 仅允许简单的本地片段引用；排除 CSS 转义、注释和任意协议。
      if (/^(fill|stroke|clip-path|mask)$/.test(name) &&
          /^url\(#[\w.-]+\)$/.test(value)) continue
      if (/url\s*\(|[\\:/@]|[^\x09\x0a\x0d\x20-\x7e]/i.test(value)) {
        throw new Error('SVG 不允许外链或复杂样式')
      }
    }
  }
  return new XMLSerializer().serializeToString(root)
}

function sizedSVG(root, size) {
  root.setAttribute('width', size)
  root.setAttribute('height', size)
  return new Blob([new XMLSerializer().serializeToString(root)], { type: SVG_TYPE })
}

async function png(root, size) {
  const url = URL.createObjectURL(sizedSVG(root, size))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d').drawImage(image, 0, 0, size, size)
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG 编码失败')), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function encode(svg, format, size) {
  if (!['svg', 'png', 'ico'].includes(format)) throw new Error('不支持的导出格式')
  if (!Number.isInteger(size) || size < 1 || size > 8192) {
    throw new Error('图标边长须为 1 至 8192 的整数')
  }
  const root = parseSVG(svg)
  if (!root.hasAttribute('viewBox')) {
    const dimensions = ['width', 'height'].map(key => parseFloat(root.getAttribute(key)))
    if (dimensions.every(n => Number.isFinite(n) && n > 0)) {
      root.setAttribute('viewBox', `0 0 ${dimensions.join(' ')}`)
    }
  }
  if (format === 'svg') return sizedSVG(root, size)
  if (format === 'png') return png(root, size)

  // ICO：最大边长 256，目录中用 0 表示 256；各帧均为完整 PNG。
  const max = Math.min(size, 256)
  const sizes = [16, 20, 24, 32, 48, 64, 128].filter(n => n < max).concat(max)
  const header = new DataView(new ArrayBuffer(6 + 16 * sizes.length))
  header.setUint16(2, 1, true)
  header.setUint16(4, sizes.length, true)
  const parts = [header]
  let offset = header.byteLength
  for (const [i, side] of sizes.entries()) {
    const frame = await png(root, side)
    const at = 6 + 16 * i
    header.setUint8(at, side % 256)
    header.setUint8(at + 1, side % 256)
    header.setUint16(at + 4, 1, true)
    header.setUint16(at + 6, 32, true)
    header.setUint32(at + 8, frame.size, true)
    header.setUint32(at + 12, offset, true)
    parts.push(frame)
    offset += frame.size
  }
  return new Blob(parts, { type: 'image/x-icon' })
}

export function download(blob, filename) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0)
  return value
})

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return crc ^ 0xffffffff
}

// ZIP32 STORE：本地文件头与中央目录共用版本、标志、时间、校验和及长度字段。
async function zip(files) {
  const encoder = new TextEncoder()
  const parts = []
  const directory = []
  let offset = 0
  let dirSize = 0
  for (const [filename, blob] of files) {
    const name = encoder.encode(filename)
    const local = new DataView(new ArrayBuffer(30))
    const central = new DataView(new ArrayBuffer(46))
    dirSize += central.byteLength + name.length
    const next = offset + local.byteLength + name.length + blob.size
    if (next + dirSize + 22 >= 0xffffffff) throw new Error('压缩包过大，请分批导出')
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x800, true) // UTF-8
    local.setUint16(12, 0x21, true) // 1980-01-01
    local.setUint32(14, crc32(new Uint8Array(await blob.arrayBuffer())), true)
    local.setUint32(18, blob.size, true)
    local.setUint32(22, blob.size, true)
    local.setUint16(26, name.length, true)
    central.setUint32(0, 0x02014b50, true)
    central.setUint16(4, 20, true)
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4))
    central.setUint32(42, offset, true)
    parts.push(local, name, blob)
    directory.push(central, name)
    offset = next
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, dirSize, true)
  end.setUint32(16, offset, true)
  return new Blob(parts.concat(directory, end), { type: 'application/zip' })
}

async function read(url) {
  const response = await fetch(url, { redirect: 'error' })
  if (!response.ok) throw new Error(`读取 ${url} 失败（${response.status}）`)
  return response
}

export async function batch(icons, format, size) {
  if (!icons.length) throw new Error('请先选择图标')
  if (icons.length >= 65534) throw new Error('图标过多，请分批导出')
  const notices = await (await read('/notices')).blob()
  if (!notices.size) throw new Error('缺少许可信息')
  const files = [['THIRD_PARTY_NOTICES.txt', notices]]
  for (const [i, { id, collection, name }] of icons.entries()) {
    const response = await read(`/api/svg?id=${encodeURIComponent(id)}`)
    const blob = await encode(await response.text(), format, size)
    const base = `${collection}-${name}`.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 75)
    files.push([`${i + 1}-${base}.${format}`, blob])
  }
  download(await zip(files), `icons-${format}.zip`)
}
