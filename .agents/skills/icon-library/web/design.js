import { validateSVG, download, projectPack } from '/export.js'
import { renderReview } from '/review.js'
import { mountBrands } from '/brands.js'

const $ = id => document.getElementById(id)
const drafts = []
const viewer = $('viewer')
let toastTimer

function notify(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3600)
}

function node(parent, tag, text, className) {
  const item = document.createElement(tag)
  if (text != null) item.textContent = text
  if (className) item.className = className
  parent.append(item)
  return item
}

function action(parent, label, fn, className) {
  const b = node(parent, 'button', label, className)
  b.onclick = async () => {
    b.disabled = true
    try { await fn() } catch (error) { notify(error.message) }
    finally { b.disabled = false }
  }
}

const uri = svg => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
const fileName = name => name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 90)
function illustration(parent, svg, title) {
  const image = node(parent, 'img')
  image.src = uri(svg)
  image.alt = title
}

function switchTab() {
  const tab = ['#brands', '#compare', '#directions'].includes(location.hash) ? location.hash.slice(1) : 'styles'
  if (viewer.open && tab !== 'styles') viewer.close()
  for (const link of document.querySelectorAll('.top nav a')) {
    const id = link.hash.slice(1)
    $(id).hidden = id !== tab
    if (id === tab) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  if (tab === 'brands' && !$('brands').childElementCount) mountBrands($('brands'), add, notify)
  if (tab === 'directions' && !$('proposals').childElementCount) {
    loadDirections().catch(error => { $('proposals').textContent = error.message })
  }
  window.scrollTo(0, 0)
}

async function loadDirections() {
  const response = await fetch('/directions.json')
  if (!response.ok) throw new Error('无法读取选型稿，请重启本机图标工坊。')
  const proposals = await response.json()
  const grid = $('proposals')
  grid.replaceChildren()
  for (const { id, name, idea, svg: source } of proposals) {
    const svg = validateSVG(source)
    const tile = node(grid, 'article')
    const art = node(tile, 'div', null, 'direction-art')
    illustration(art, svg, `知屿 ${id} ${name}`)
    const text = node(tile, 'div', null, 'direction-text')
    node(text, 'h2', `${id} · ${name}`)
    node(text, 'p', idea)
    const tools = node(tile, 'div', null, 'direction-tools')
    const save = node(tools, 'a', '下载 SVG')
    save.href = uri(svg)
    save.download = `知屿-${id}.svg`
    action(tools, '加入评审', () => add({ name: `知屿 ${id} · ${name}`, svg }))
  }
  $('save-sheet').disabled = false
}

$('save-sheet').onclick = async () => {
  try {
    // 只导出公开的六稿，不包含品牌库、当前改稿或评审意见。
    const sheet = $('directions').cloneNode(true)
    sheet.hidden = false
    sheet.querySelectorAll('button').forEach(button => button.remove())
    sheet.querySelectorAll('input').forEach(input => input.toggleAttribute('checked', input.checked))
    const css = await fetch('/design.css')
    if (!css.ok) throw new Error('无法读取对照页样式')
    const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
      <title>知屿 · 程序图标六稿选型</title><style>${await css.text()}</style>
      <main>${sheet.outerHTML}</main></html>`
    download(new Blob([html], { type: 'text/html;charset=utf-8' }), '知屿-六稿选型.html')
  } catch (error) { notify(error.message) }
}

const tone = $('wall-tone')
tone.onclick = () => tone.setAttribute('aria-pressed', tone.getAttribute('aria-pressed') !== 'true')

function showIcon(items, index, icon = items[index]) {
  const { title, name, scene, group, use, idea, tip, palette, svg, id, variant } = icon
  $('icon-title').textContent = title
  const outside = icon !== items[index]
  $('position').textContent = outside ? '对照稿' : `${index + 1} / ${items.length}`
  $('position').title = outside ? `前后切换从「${items[index].title}」继续` : ''
  $('icon-meta').textContent = name
  $('scene-fact').hidden = !scene
  $('icon-scene').textContent = scene
  $('icon-group').textContent = group
  $('icon-use').textContent = use
  const swap = $('variant')
  swap.hidden = !variant
  if (variant) {
    swap.querySelector('img').src = uri(variant.svg)
    swap.querySelector('span').textContent = `看${variant.group}版`
    swap.title = `${variant.title} · ${variant.name}`
    swap.onclick = () => {
      // 另一稿在结果中时按它的位置浏览，否则保留原稿的前后邻居。
      const target = items.indexOf(variant)
      showIcon(items, target < 0 ? index : target, variant)
    }
  }
  $('idea').textContent = idea
  $('tip').textContent = tip
  $('large-icon').src = uri(svg)
  $('actual-sizes').replaceChildren()
  for (const size of [16, 24, 32, 48]) {
    const sample = node($('actual-sizes'), 'span')
    const img = node(sample, 'img')
    Object.assign(img, { src: $('large-icon').src, width: size, height: size, alt: '' })
    sample.append(`${size} px`)
  }
  $('swatches').replaceChildren()
  for (const color of palette) {
    const chip = node($('swatches'), 'span')
    node(chip, 'i').style.backgroundColor = color
    chip.append(color)
  }
  const step = delta => showIcon(items, (index + delta + items.length) % items.length)
  $('previous').disabled = $('next').disabled = items.length === 1
  $('previous').onclick = () => step(-1)
  $('next').onclick = () => step(1)
  $('join').onclick = () => {
    viewer.close()
    add({ name: variant ? `${title} · ${group}` : title, svg })
  }
  $('save-icon').onclick = () => download(new Blob([svg], { type: 'image/svg+xml' }), `${fileName(id)}.svg`)
  if (!viewer.open) viewer.showModal()
}

$('close-viewer').onclick = () => viewer.close()
viewer.onkeydown = event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'ArrowLeft') $('previous').click()
  else if (event.key === 'ArrowRight') $('next').click()
  else return
  event.preventDefault()
}

async function loadGallery() {
  const response = await fetch('/styles.json')
  if (!response.ok) throw new Error('读取图标失败，请检查本机服务。')
  const styles = await response.json()
  if (!styles.length) throw new Error('图标墙暂无图标。')
  const icons = styles.map(({ svg, ...meta }) => ({
    ...meta, svg: validateSVG(svg),
    search: Object.values(meta).flat().join(' ').toLowerCase(),
  }))
  const pairedGroups = ['线性', '扁平']
  const pairs = new Map()
  for (const icon of icons) {
    if (!icon.use || !pairedGroups.includes(icon.group)) continue
    const key = `${icon.scene}:${icon.use}`
    const other = pairs.get(key)
    if (other && other.group !== icon.group) {
      icon.variant = other
      other.variant = icon
    } else pairs.set(key, icon)
  }
  const selected = { scene: '', group: '' }
  let visible = []
  function choices(row, field, priority) {
    const options = new Set(icons.map(icon => icon[field]).filter(Boolean))
    row.hidden = $(`${field}-label`).hidden = !options.size
    const ordered = [...new Set([...priority, ...options])].filter(value => options.has(value))
    for (const value of ['', ...ordered]) {
      const button = node(row, 'button', value || '全部')
      node(button, 'span')
      button.value = value
      button.onclick = () => {
        selected[field] = value
        filter()
        button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
  }
  choices($('scenes'), 'scene', ['效率工具', '开发工具', '实用工具', '社交沟通', '影音创作', '生活健康'])
  choices($('groups'), 'group', pairedGroups)

  function updateCounts(row, field, candidates) {
    const counts = new Map()
    for (const icon of candidates) counts.set(icon[field], (counts.get(icon[field]) || 0) + 1)
    for (const button of row.children) {
      button.setAttribute('aria-pressed', button.value === selected[field])
      button.lastElementChild.textContent = button.value ? counts.get(button.value) || 0 : candidates.length
    }
  }
  function filter() {
    const terms = $('query').value.trim().toLowerCase().split(/\s+/)
    const scenes = [], groups = []
    visible = []
    for (const icon of icons) {
      const match = terms.every(term => icon.search.includes(term))
      const inScene = !selected.scene || selected.scene === icon.scene
      const inGroup = !selected.group || selected.group === icon.group
      // 每行数量只受关键词和另一行限制，显示改选后的结果数。
      if (match && inGroup) scenes.push(icon)
      if (match && inScene) groups.push(icon)
      icon.button.hidden = !(match && inScene && inGroup)
      if (!icon.button.hidden) visible.push(icon)
    }
    updateCounts($('scenes'), 'scene', scenes)
    updateCounts($('groups'), 'group', groups)
    $('wall-message').textContent = visible.length ? '' : '没有匹配的图标，试试其他场景、画法或关键词。'
    $('wall-reset').hidden = Boolean(visible.length)
  }
  for (const icon of icons) {
    const button = node($('gallery'), 'button')
    button.setAttribute('aria-haspopup', 'dialog')
    button.setAttribute('aria-label', [icon.title, icon.scene, icon.group, icon.use].filter(Boolean).join('，'))
    illustration(button, icon.svg, '')
    node(button, 'span', icon.title)
    button.onclick = () => showIcon(visible, visible.indexOf(icon))
    icon.button = button
  }
  $('query').oninput = filter
  $('wall-reset').onclick = () => {
    $('query').value = selected.scene = selected.group = ''
    $('scenes').scrollLeft = $('groups').scrollLeft = 0
    filter()
    $('query').focus()
  }
  filter()
}

function revision(svg) {
  return { svg: validateSVG(svg), note: '' }
}

function add({ name, svg }) {
  if (drafts.length >= 3) {
    location.hash = 'compare'
    return notify('最多三份方案，请先移除一份或用改稿替换。')
  }
  const draft = { name, versions: [revision(svg)], index: 0 }
  drafts.push(draft)
  drawBoard()
  location.hash = 'compare'
}

function revise(draft, svg) {
  const next = revision(svg)
  if (next.svg === draft.versions[draft.index].svg) throw new Error('与当前稿相同，请先修改。')
  next.from = draft.index + 1
  draft.index = draft.versions.push(next) - 1
  drawBoard()
}

async function readFile(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error('每份 SVG 请控制在 5 MB 以内。')
  return file.text()
}

$('upload').onclick = () => $('files').click()
$('files').onchange = async () => {
  const files = [...$('files').files]
  $('files').value = ''
  if (files.length + drafts.length > 3) return notify(`本次还可导入 ${3 - drafts.length} 份方案。`)
  for (const file of files) {
    try { add({ name: file.name.replace(/\.svg$/i, ''), svg: await readFile(file) }) }
    catch (error) { notify(`${file.name}：${error.message}`) }
  }
}

function edit(draft) {
  const code = $('code')
  const preview = $('edit-preview').querySelector('img')
  code.value = draft.versions[draft.index].svg
  function refresh() {
    try {
      preview.src = uri(validateSVG(code.value))
      $('issue').textContent = ''
    } catch (error) {
      preview.removeAttribute('src')
      $('issue').textContent = error.message
    }
  }
  function palette() {
    $('colors').replaceChildren()
    const colors = new Set(code.value.match(/#[\da-f]{6}\b/gi))
    for (const color of [...colors].slice(0, 12)) {
      const input = node($('colors'), 'input')
      input.type = 'color'
      input.value = color
      input.title = `替换 ${color}`
      input.setAttribute('aria-label', input.title)
      input.onchange = () => {
        code.value = code.value.replace(new RegExp(`${color}\\b`, 'g'), input.value)
        refresh()
        palette()
      }
    }
  }
  code.oninput = () => { refresh(); palette() }
  code.oninput()
  $('edit-form').onsubmit = event => {
    event.preventDefault()
    try {
      revise(draft, code.value)
      $('editor').close()
    } catch (error) { $('issue').textContent = error.message }
  }
  $('editor').showModal()
}
$('cancel').onclick = () => $('editor').close()

function feedback(parent, version) {
  const note = node(parent, 'textarea')
  note.setAttribute('aria-label', '评审意见')
  note.placeholder = '评审意见（可选）'
  note.value = version.note
  note.oninput = () => { version.note = note.value }
}

async function record(draft, index) {
  const v = draft.versions[index]
  return [
    `${draft.name} v${index + 1}${v.from ? `（基于 v${v.from}）` : ''}`,
    await v.report, `意见：${v.note || '未填写'}`,
  ].join('\n')
}

function drawDraft(draft) {
  const { name, versions, index } = draft
  const v = versions[index]
  const column = node($('board'), 'article', null, 'draft')
  const head = node(column, 'div', null, 'head')
  node(head, 'h2', name)
  const select = node(head, 'select')
  select.setAttribute('aria-label', '切换版本')
  versions.forEach((_, i) => select.add(new Option(`v${i + 1}`, i)))
  select.value = index
  select.onchange = () => { draft.index = Number(select.value); drawBoard() }
  action(head, '移除', () => {
    if ((versions.length > 1 || v.note) &&
        !confirm('移除后本页的版本和评语将丢失。确认移除？')) return
    drafts.splice(drafts.indexOf(draft), 1)
    drawBoard()
  })
  const art = node(column, 'div', null, 'proof')
  illustration(art, v.svg, name)
  const edits = node(column, 'div', null, 'actions')
  action(edits, '编辑 SVG', () => edit(draft))
  const input = node(column, 'input')
  Object.assign(input, { type: 'file', accept: '.svg,image/svg+xml', hidden: true })
  input.onchange = async () => {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    try { revise(draft, await readFile(file)) } catch (error) { notify(error.message) }
  }
  action(edits, '导入改稿', () => input.click())
  action(edits, '保存 SVG', () => download(new Blob([v.svg], { type: 'image/svg+xml' }), `${fileName(name)}-v${index + 1}.svg`))
  const output = node(column, 'div', '正在渲染…')
  v.report = renderReview(output, v.svg, name).catch(error => {
    output.textContent = `像素渲染失败：${error.message}`
    return output.textContent
  })
  feedback(column, v)
  const include = node(column, 'label', null, 'include')
  const report = node(include, 'input')
  report.type = 'checkbox'
  include.append('在资源包中附带本版评语和检测记录')
  action(column, '下载 Windows / Wails 资源包', async () => {
    const pack = await projectPack(v.svg, name, report.checked ? await record(draft, index) : '')
    download(pack, `${fileName(name)}-v${index + 1}.zip`)
  }, 'primary pack')
}

function drawBoard() {
  $('board').replaceChildren()
  drafts.forEach(drawDraft)
  $('count').textContent = `${drafts.length}/3`
  $('report').disabled = !drafts.length
  if (drafts.length < 3) {
    const empty = node($('board'), 'div', null, 'slot')
    action(empty, '从图标墙挑选', () => { location.hash = 'styles' })
    action(empty, '导入 SVG 方案', () => $('files').click())
  }
}

$('report').onclick = async () => {
  const entries = await Promise.all(drafts.flatMap(d => d.versions.map((_, i) => record(d, i))))
  download(new Blob([entries.join('\n\n')], { type: 'text/plain;charset=utf-8' }), '图标评审.txt')
}
window.addEventListener('hashchange', switchTab)
drawBoard()
switchTab()
loadGallery().catch(error => { $('wall-message').textContent = error.message })
