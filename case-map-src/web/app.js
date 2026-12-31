import { parse, serialize, createNode } from './model.js'
import { renderView } from './views.js'

const $ = id => document.getElementById(id)
const paths = {
  map: 'M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3m3-6h-1q-2 0-2 2v8q0 2 2 2h1',
  table: 'M3 4h18v16H3z M3 9h18M3 14h18M10 9v11',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  undo: 'M9 4 3 10l6 6M3 10h11q7 0 7 7v2',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  save: 'M4 3h12l5 5v13H3V3zM8 3v6h7V3M7 21v-8h10v8',
  group: 'M3 5h7l2 3h9v12H3zM12 11v6m-3-3h6',
  case: 'M4 4h16v16H4zM8 12l3 3 5-6',
  expand: 'M7 7l5-5 5 5M5 12h14M7 17l5 5 5-5',
  fold: 'M7 3l5 5 5-5M5 12h14M7 21l5-5 5 5',
  up: 'M12 20V4m-7 7 7-7 7 7',
  down: 'M12 4v16m-7-7 7 7 7-7',
  remove: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'
}
function icon(name) {
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`
}
document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))

let file, root, selected, mode = 'map', text = '', busy = false, conflict = false
let collapsed = new Set(), editing = null, draftError = ''
const history = []
const nodes = new Map(), parents = new Map()
const source = $('source')
const currentText = () => mode === 'source' ? source.value : text
const normalize = value => value.replace(/\r\n?/g, '\n')
const dirty = () => file && (draftError || currentText() !== normalize(file.text))

function notice(message = '') {
  $('notice').hidden = !message && !conflict
  $('error').textContent = message || (conflict ? '文件已被其他程序修改。请先下载当前副本，再重新读取磁盘文件。' : '')
  $('reload').hidden = Boolean(file) && !conflict
}

function status() {
  $('save').hidden = !file.name
  $('download').classList.toggle('primary', !file.name)
  $('save').disabled = busy || conflict
  $('download').disabled = busy
  $('undo').disabled = !history.length && !draftError && !(mode === 'source' && source.value !== text)
  $('status').textContent = busy ? '处理中…' : conflict ? '保存冲突' : dirty() ? '未保存' : file.name ? '已同步' : '示例沙盒'
  $('status').classList.toggle('changed', Boolean(dirty() || conflict))
}

function index(node, parent) {
  nodes.set(node.id, node)
  parents.set(node.id, parent)
  node.children.forEach(child => index(child, node))
}

function resetTree(parsed) {
  root = parsed
  selected = root.id
  collapsed.clear()
  let count = 0
  function visit(node, depth) {
    count++
    if (depth > 1 && node.type === 'group' && node.children.length) collapsed.add(node.id)
    node.children.forEach(child => visit(child, depth + 1))
  }
  visit(root, 0)
  if (count <= 60) collapsed.clear()
}

function isInside(node, ancestor) {
  for (let p = node; p; p = parents.get(p.id)) if (p === ancestor) return true
  return false
}

function drawView() {
  renderView($('view'), {
    mode, root, selected, collapsed,
    onSelect(id) {
      if (!draftError && nodes.has(id)) {
        selected = id
        render()
      }
    },
    onToggle(id) {
      collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id)
      drawView()
    },
    onMove: move, onCheck: check, onAdd: add
  })
}

function details() {
  const node = nodes.get(selected), parent = parents.get(selected)
  const isCase = node.type === 'case'
  $('kind').innerHTML = icon(node.type) + (isCase ? '用例' : parent ? '分组' : '根分组')
  $('title').value = node.title
  $('tags').value = node.tags.map(tag => '#' + tag).join(' ')
  $('description').value = node.description
  $('verification').hidden = !isCase
  $('checked').checked = node.checked
  $('position').hidden = !parent
  if (!parent) return
  const list = $('parent')
  list.replaceChildren()
  for (const group of nodes.values()) {
    if (group.type !== 'group' || isInside(group, node)) continue
    const path = []
    for (let p = group; p; p = parents.get(p.id)) path.unshift(p.title)
    list.add(new Option(path.join(' / '), group.id))
  }
  list.value = parent.id
  $('up').disabled = parent.children[0] === node
  $('down').disabled = parent.children.at(-1) === node
}

function render() {
  editing = null
  draftError = ''
  notice()
  status()
  const raw = mode === 'source'
  $('workspace').hidden = $('tools').hidden = false
  $('view').hidden = $('details').hidden = $('actions').hidden = $('summary').hidden = raw
  $('editor').hidden = !raw
  document.querySelectorAll('[data-mode]').forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.mode === mode))
  if (raw) {
    if (source.value !== text) source.value = text
    return
  }
  nodes.clear()
  parents.clear()
  index(root, null)
  const cases = [...nodes.values()].filter(n => n.type === 'case')
  $('summary').textContent = `通过 ${cases.filter(n => n.checked).length} / ${cases.length} 用例`
  details()
  drawView()
}

function remember() {
  history.push({ root: structuredClone(root), selected, collapsed: new Set(collapsed), text })
  if (history.length > 60) history.shift()
}

function restore() {
  ;({ root, selected, collapsed, text } = history.pop())
}

function change(action) {
  if (draftError) return notice(draftError)
  remember()
  try {
    action()
    text = normalize(serialize(root))
    parse(text)
  } catch (err) {
    restore()
    render()
    return notice(err.message)
  }
  render()
}

function add(parentId, type) {
  const parent = nodes.get(parentId)
  if (parent?.type !== 'group' || draftError) return
  change(() => {
    const node = createNode(type, type === 'group' ? '新分组' : '新用例')
    parent.children.push(node)
    collapsed.delete(parentId)
    selected = node.id
  })
  $('title').focus()
  $('title').select()
}

function move(id, targetId, position) {
  const node = nodes.get(id), target = nodes.get(targetId)
  const from = parents.get(id), to = position === 'inside' ? target : parents.get(targetId)
  if (!from || !target || node === target || to?.type !== 'group' || isInside(to, node)) {
    return notice('无法移动到这里。用例不能包含子项，分组不能移入自身或下级。')
  }
  change(() => {
    from.children.splice(from.children.indexOf(node), 1)
    const i = position === 'inside' ? to.children.length : to.children.indexOf(target) + Number(position === 'after')
    to.children.splice(i, 0, node)
    for (let p = to; p; p = parents.get(p.id)) collapsed.delete(p.id)
    selected = id
  })
}

function check(id) {
  const node = nodes.get(id)
  if (node?.type === 'case') change(() => { node.checked = !node.checked })
  $('checked').checked = nodes.get(selected).checked
}

function edit(event) {
  const node = nodes.get(selected)
  const patch = {
    title: $('title').value,
    tags: $('tags').value.trim().split(/\s+/).filter(Boolean).map(t => t.replace(/^#/, '')),
    description: $('description').value
  }
  const old = { title: node.title, tags: node.tags, description: node.description }
  const first = editing !== event.target
  if (first) remember()
  Object.assign(node, patch)
  try {
    if (!patch.title.trim()) throw new Error('请填写标题。')
    if (patch.tags.includes('')) throw new Error('请在 # 后填写标签名。')
    text = normalize(serialize(root))
    editing = event.target
    draftError = ''
  } catch (err) {
    Object.assign(node, old)
    if (first) history.pop()
    draftError = err.message
  }
  notice(draftError)
  status()
  if (!draftError) drawView()
}

function validate() {
  if (draftError) {
    notice(draftError)
    return false
  }
  try {
    const next = currentText(), parsed = parse(next)
    if (next !== text || !root) {
      if (root) remember()
      resetTree(parsed)
      text = next
    }
    notice()
    status()
    return true
  } catch (err) {
    notice(err.message)
    return false
  }
}

function undo() {
  if (!draftError && !(mode === 'source' && source.value !== text)) {
    if (!history.length) return
    restore()
  }
  render()
}

document.querySelectorAll('[data-mode]').forEach(btn => {
  btn.onclick = () => {
    if (btn.dataset.mode === mode || !validate()) return
    mode = btn.dataset.mode
    render()
  }
})
source.oninput = () => { notice(); status() }
for (const id of ['title', 'tags', 'description']) {
  $(id).oninput = edit
  $(id).onblur = () => { editing = null }
}
for (const type of ['group', 'case']) {
  $(type).onclick = () => add(nodes.get(selected).type === 'group' ? selected : parents.get(selected).id, type)
}
$('undo').onclick = undo
$('checked').onchange = () => check(selected)
$('parent').onchange = event => {
  if (draftError) event.target.value = parents.get(selected).id
  else move(selected, event.target.value, 'inside')
}
for (const [id, delta] of [['up', -1], ['down', 1]]) {
  $(id).onclick = () => {
    const siblings = parents.get(selected).children
    const target = siblings[siblings.indexOf(nodes.get(selected)) + delta]
    if (target) move(selected, target.id, delta < 0 ? 'before' : 'after')
  }
}
$('remove').onclick = () => {
  const node = nodes.get(selected), parent = parents.get(selected)
  if (!parent || (node.children.length && !confirm(`删除“${node.title}”及全部子项？`))) return
  change(() => {
    parent.children.splice(parent.children.indexOf(node), 1)
    selected = parent.id
  })
}
$('expand').onclick = () => { collapsed.clear(); drawView() }
$('collapse').onclick = () => {
  if (draftError) return
  collapsed = new Set([...nodes.values()].filter(n => n !== root && n.children.length).map(n => n.id))
  selected = root.id
  render()
}

async function request(options) {
  const response = await fetch('./api/document', { cache: 'no-store', ...options })
  if (response.status === 409) conflict = true
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || `请求失败 (${response.status})`)
  return result
}

async function load() {
  if (busy || (dirty() && !confirm('重新读取会丢弃本页未保存的修改，确定继续？'))) return
  busy = true
  $('workspace').inert = $('tools').inert = true
  if (file) status()
  try {
    file = await request()
    conflict = false
    history.length = 0
    text = normalize(file.text)
    $('filename').textContent = $('filename').title = file.name || '示例文档'
    document.title = `${$('filename').textContent} · 用例脑图`
    try {
      resetTree(parse(text))
    } catch (err) {
      root = null
      mode = 'source'
      render()
      notice(err.message)
      return
    }
    mode = 'map'
    render()
  } catch (err) {
    notice(`读取失败：${err.message}。请检查本地服务后重试。`)
    if (!file) $('status').textContent = '读取失败'
  } finally {
    busy = false
    $('workspace').inert = $('tools').inert = false
    if (file) status()
  }
}

function download() {
  if (busy || !validate()) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  a.download = file.name.split(/[\\/]/).pop() || '用例脑图.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

async function save() {
  if (busy || !file) return
  if (!file.name) return download()
  if (conflict || !validate()) return
  busy = true
  status()
  try {
    file = await request({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, revision: file.revision })
    })
  } catch (err) {
    notice(conflict ? '' : `保存失败：${err.message}。请重试或下载副本。`)
  } finally {
    busy = false
    status()
  }
}

$('reload').onclick = load
$('save').onclick = save
$('download').onclick = download
window.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.isComposing || event.shiftKey) return
  const key = event.key.toLowerCase()
  if (key === 's') {
    event.preventDefault()
    save()
  } else if (key === 'z' && file && !event.target.matches('input,textarea,[contenteditable]')) {
    event.preventDefault()
    undo()
  }
})
window.addEventListener('beforeunload', event => {
  if (!dirty()) return
  event.preventDefault()
  event.returnValue = true
})
load()
