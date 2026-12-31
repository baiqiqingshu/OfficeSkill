// 用视图自身的样式表保留伪元素连线和内联 SVG 图标，不依赖外部资源。
async function renderPNG(world) {
  const href = new URL('./views.css', import.meta.url).href
  const rich = new URL('./rich.css', import.meta.url).href
  const appearance = new URL('./appearance.css', import.meta.url).href
  const sheets = [...document.styleSheets].filter(item => [href, rich, appearance].includes(item.href))
  if (!sheets.some(item => item.href === href) || !world.offsetWidth || !world.offsetHeight) {
    throw new Error('脑图尚未完成渲染，请稍后重试')
  }

  // offset 尺寸不受视口平移、缩放或裁剪影响。限制画布边长及总像素数。
  const margin = 24
  const width = world.offsetWidth + margin * 2
  const height = world.offsetHeight + margin * 2
  const scale = Math.min(2, 16384 / Math.max(width, height), Math.sqrt(24e6 / (width * height)))
  if (scale < 0.25) throw new Error('脑图过大，请折叠部分分支后再复制')

  // 浅克隆保留主题、图案和画布色，不复制浮动工具栏。
  const view = world.closest('.cv-map').cloneNode(false)
  view.className = 'cm-view cv-map'
  view.lang = 'zh-CN'
  const style = document.createElement('style')
  style.textContent = sheets.flatMap(sheet => [...sheet.cssRules].map(rule => rule.cssText)).join('\n')
  const tree = world.cloneNode(true)
  tree.style.transform = `translate(${margin}px, ${margin}px)`
  view.append(style, tree)

  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const xml = new XMLSerializer().serializeToString(view)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}"
    viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
    <foreignObject width="${width}" height="${height}">${xml}</foreignObject></svg>`
  const image = new Image()
  // Chromium/WebView2 中含 foreignObject 的 blob URL 会污染画布，改用自包含 data URL。
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建脑图画布')
  ctx.drawImage(image, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('生成脑图 PNG 失败')), 'image/png')
  })
}

export async function copyMap(container) {
  const world = container.querySelector('.cv-world')
  if (!world) throw new Error('请切换到脑图视图后再复制')
  if (!navigator.clipboard?.write || !window.ClipboardItem) {
    throw new Error('当前环境不支持复制图片，请使用新版 Edge 或 Chrome')
  }
  // 在点击事件内立即申请写入权限，避免等待 PNG 编码后失去用户激活状态。
  const png = renderPNG(world)
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
  } catch {
    await png
    throw new Error('复制脑图失败，请检查剪贴板写入权限后重试')
  }
  return '脑图已复制到剪贴板'
}
