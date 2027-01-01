import { validateSVG, download, projectPack } from '/export.js'
import { renderReview } from '/review.js'
import { mountBrands } from '/brands.js'

const $ = id => document.getElementById(id)
const drafts = []
const rubric = { 轮廓: 20, 构图: 15, 配色: 15, 小尺寸: 15, 创意: 15, 细节: 10, 工程: 10 }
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
    node(art, 'b', id)
    illustration(art, svg, `知屿 ${id}`)
    const strip = node(tile, 'div', null, 'task-strip')
    for (const size of [16, 24, 32, 48]) {
      const img = node(strip, 'img')
      Object.assign(img, { src: uri(svg), width: size, height: size, alt: `${size} px` })
      img.title = `${size} px`
    }
    const text = node(tile, 'div', null, 'direction-text')
    node(text, 'h2', name)
    node(text, 'p', idea)
    const tools = node(tile, 'div', null, 'direction-tools')
    const save = node(tools, 'a', '下载 SVG')
    save.href = uri(svg)
    save.download = `知屿-${id}.svg`
    action(tools, '加入评审', () => add({ name: `知屿 ${id}`, svg }))
  }
  $('save-sheet').disabled = false
}

$('save-sheet').onclick = async () => {
  try {
    // 只导出公开的六稿，不包含品牌库、当前改稿或评审意见。
    const sheet = $('directions').cloneNode(true)
    sheet.hidden = false
    sheet.querySelectorAll('button').forEach(button => button.remove())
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

async function loadGallery() {
  const response = await fetch('/styles.json')
  if (!response.ok) throw new Error('读取案例失败，请检查本机服务。')
  const styles = await response.json()
  const gallery = $('gallery')
  gallery.replaceChildren()
  for (const style of styles) {
    const svg = validateSVG(style.svg)
    const card = node(gallery, 'article', null, 'sample')
    const art = node(card, 'div', null, 'art')
    illustration(art, svg, style.title)
    const info = node(card, 'div', null, 'info')
    node(info, 'h2', style.name)
    node(info, 'p', `${style.title} · ${style.use}`, 'purpose')
    const swatches = node(info, 'div', null, 'swatches')
    for (const color of style.palette) {
      const chip = node(swatches, 'span')
      chip.style.backgroundColor = color
      chip.title = color
    }
    const details = node(info, 'details')
    node(details, 'summary', '构图与配色')
    node(details, 'p', style.idea)
    node(details, 'p', style.tip)
    node(details, 'code', style.palette.join('  '))
    const buttons = node(info, 'div', null, 'actions')
    action(buttons, '加入评审', () => add({ name: style.title, svg }), 'primary')
    action(buttons, 'SVG', () => download(new Blob([svg], { type: 'image/svg+xml' }), `${style.id}.svg`))
  }
  $('query').oninput = () => {
    const term = $('query').value.trim().toLowerCase()
    for (const card of gallery.children) card.hidden = !card.textContent.toLowerCase().includes(term)
    gallery.classList.toggle('empty', !gallery.querySelector('article:not([hidden])'))
  }
  $('query').oninput()
}

function revision(svg) {
  return { svg: validateSVG(svg), scores: {}, note: '' }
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

function total(version) {
  const values = Object.values(version.scores)
  return values.length === Object.keys(rubric).length
    ? `${values.reduce((sum, value) => sum + value, 0)} / 100` : '未评完'
}

function feedback(parent, version) {
  const details = node(parent, 'details', null, 'feedback')
  const summary = node(details, 'summary')
  const update = () => { summary.textContent = `人工评分 · ${total(version)}` }
  update()
  for (const [key, max] of Object.entries(rubric)) {
    const label = node(details, 'label', `${key} / ${max}`)
    const input = node(label, 'input')
    Object.assign(input, { type: 'number', min: 0, max, value: version.scores[key] ?? '' })
    input.oninput = () => {
      if (input.validity.valid && input.value !== '') version.scores[key] = input.valueAsNumber
      else delete version.scores[key]
      update()
    }
  }
  const note = node(parent, 'textarea')
  note.setAttribute('aria-label', '评审意见')
  note.placeholder = '记录发现、修改建议和复核结论'
  note.value = version.note
  note.oninput = () => { version.note = note.value }
}

async function record(draft, index) {
  const v = draft.versions[index]
  const scores = Object.entries(v.scores).map(([key, n]) => `${key} ${n}/${rubric[key]}`)
  return [
    `${draft.name} v${index + 1}${v.from ? `（基于 v${v.from}）` : ''}`,
    await v.report, `人工评分：${total(v)} ${scores.join('；')}`, `意见：${v.note || '未填写'}`,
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
    if ((versions.length > 1 || v.note || Object.keys(v.scores).length) &&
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
    action(empty, '从风格案例挑选', () => { location.hash = 'styles' })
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
loadGallery().catch(error => { $('gallery').textContent = error.message })
