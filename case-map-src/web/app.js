import { parse, serialize, createNode } from './model.js'
import { renderView } from './views.js'

const $ = id => document.getElementById(id)
const paths = {
  map: 'M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3m3-6h-1q-2 0-2 2v8q0 2 2 2h1',
  table: 'M3 4h18v16H3z M3 9h18M3 14h18M10 9v11',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  undo: 'M9 4 3 10l6 6M3 10h11q7 0 7 7v2',
  open: 'M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z',
  close: 'M6 6l12 12M6 18 18 6',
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

const tabs = []
let active = null, editing = null
const nodes = new Map(), parents = new Map()
const source = $('source')
const fields = ['title', 'tags', 'description']
const currentText = tab => tab.sourceDraft ?? tab.text
const normalize = value => value.replace(/\r\n?/g, '\n')
const dirty = tab => Boolean(tab.draftError || currentText(tab) !== tab.baseline)
const label = tab => tab.file.name || '示例文档'
const writable = tab => !tab.imported && Boolean(tab.file.name)

function createTab(file, imported = false) {
  const text = normalize(file.text)
  const tab = {
    file, imported, text, baseline: text, mode: 'map', history: [], viewState: {},
    collapsed: new Set(), draftError: '', message: '', busy: false, conflict: false
  }
  try {
    resetTree(tab, parse(text))
  } catch (err) {
    tab.mode = 'source'
    tab.message = err.message
  }
  const item = document.createElement('div')
  item.className = 'tab'
  const select = document.createElement('button'), close = document.createElement('button')
  select.textContent = label(tab)
  select.onclick = () => activate(tab)
  close.innerHTML = icon('close')
  close.title = `关闭 ${label(tab)}`
  close.setAttribute('aria-label', close.title)
  close.onclick = () => closeTab(tab)
  item.append(select, close)
  tab.item = item
  return tab
}

function updateTab(tab) {
  const changed = dirty(tab)
  const select = tab.item.firstChild
  select.setAttribute('aria-pressed', tab === active)
  select.title = [label(tab), tab.imported ? '下载副本' : '', tab.conflict ? '保存冲突' : changed ? '未保存' : ''].filter(Boolean).join(' · ')
  select.setAttribute('aria-label', select.title)
  tab.item.classList.toggle('changed', changed || tab.conflict)
  tab.item.lastChild.disabled = tab.busy
}

function activate(tab) {
  if (active === tab) return
  const previous = active
  if (previous) {
    if (previous.mode === 'source') {
      previous.cursor = [source.selectionStart, source.selectionEnd]
      previous.scroll = [source.scrollLeft, source.scrollTop]
    } else {
      previous.form = fields.map(id => $(id).value)
      previous.detailsTop = $('details').scrollTop
    }
  }
  // 不让同名、同内容的文档复用输入框里的原生撤销记录。
  source.value = ''
  for (const id of fields) $(id).value = ''
  active = tab
  if (previous) updateTab(previous)
  $('empty').hidden = Boolean(tab)
  $('workspace').hidden = $('tools').hidden = !tab
  $('workspace').inert = $('tools').inert = Boolean(tab?.loading)
  document.title = tab ? `${label(tab)} · 用例脑图` : '用例脑图'
  if (!tab) {
    $('view').replaceChildren()
    nodes.clear()
    parents.clear()
    $('status').textContent = ''
    $('save').hidden = $('download').disabled = true
    return notice()
  }
  render(true)
  tab.item.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function closeTab(tab) {
  if (tab.busy || (dirty(tab) && !confirm(`“${label(tab)}”有未保存的修改。放弃修改并关闭？`))) return
  const index = tabs.indexOf(tab)
  tabs.splice(index, 1)
  tab.item.remove()
  if (!tab.imported) $('reopen').hidden = false
  if (active === tab) activate(tabs[index] || tabs.at(-1) || null)
}

function notice(message = '') {
  if (active) active.message = message
  const conflict = active?.conflict
  $('notice').hidden = !message && !conflict
  $('error').textContent = message || (conflict ? '文件已被其他程序修改。请先下载当前副本，再重新读取磁盘文件。' : '')
  $('reload').hidden = Boolean(active) && !conflict
}

function status() {
  const { busy, conflict, history, draftError, sourceDraft, text } = active
  updateTab(active)
  $('save').hidden = !writable(active)
  $('download').classList.toggle('primary', !writable(active))
  $('save').disabled = busy || conflict
  $('download').disabled = busy
  $('undo').disabled = !history.length && !draftError && (sourceDraft ?? text) === text
  $('status').textContent = busy ? '处理中…' : conflict ? '保存冲突' : dirty(active) ? '未保存' : active.imported ? '仅下载副本' : writable(active) ? '已同步' : '示例沙盒'
  $('status').classList.toggle('changed', dirty(active) || conflict)
}

function index(node, parent) {
  nodes.set(node.id, node)
  parents.set(node.id, parent)
  node.children.forEach(child => index(child, node))
}

function resetTree(tab, root) {
  tab.root = root
  tab.selected = root.id
  const { collapsed } = tab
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
  const { mode, root, selected, collapsed, viewState } = active
  renderView($('view'), {
    mode, root, selected, collapsed, viewState,
    onSelect(id) {
      if (!active.draftError && nodes.has(id)) {
        active.selected = id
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
  const { selected } = active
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

function render(resuming = false) {
  editing = null
  if (!resuming) {
    active.draftError = ''
    active.sourceDraft = null
    active.form = null
    active.message = ''
  }
  const { root, mode, form, cursor, scroll } = active
  notice(active.message)
  status()
  const raw = mode === 'source'
  $('view').hidden = $('details').hidden = $('actions').hidden = $('summary').hidden = raw
  $('editor').hidden = !raw
  document.querySelectorAll('[data-mode]').forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.mode === mode))
  if (raw) {
    const text = currentText(active)
    if (source.value !== text) source.value = text
    if (resuming) {
      source.setSelectionRange(...(cursor || [0, 0]))
      source.scrollTo(...(scroll || [0, 0]))
    }
    return
  }
  nodes.clear()
  parents.clear()
  index(root, null)
  const cases = [...nodes.values()].filter(n => n.type === 'case')
  $('summary').textContent = `通过 ${cases.filter(n => n.checked).length} / ${cases.length} 用例`
  details()
  if (resuming) {
    if (form) fields.forEach((id, i) => { $(id).value = form[i] })
    $('details').scrollTop = active.detailsTop || 0
  }
  drawView()
}

function remember() {
  const { history, root, selected, collapsed, text } = active
  history.push({ root: structuredClone(root), selected, collapsed: new Set(collapsed), text })
  if (history.length > 60) history.shift()
}

function restore() {
  Object.assign(active, active.history.pop())
}

function change(action) {
  if (active.draftError) return notice(active.draftError)
  remember()
  try {
    action()
    active.text = normalize(serialize(active.root))
    parse(active.text)
  } catch (err) {
    restore()
    render()
    return notice(err.message)
  }
  render()
}

function add(parentId, type) {
  const parent = nodes.get(parentId)
  if (parent?.type !== 'group' || active.draftError) return
  change(() => {
    const node = createNode(type, type === 'group' ? '新分组' : '新用例')
    parent.children.push(node)
    active.collapsed.delete(parentId)
    active.selected = node.id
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
    for (let p = to; p; p = parents.get(p.id)) active.collapsed.delete(p.id)
    active.selected = id
  })
}

function check(id) {
  const node = nodes.get(id)
  if (node?.type === 'case') change(() => { node.checked = !node.checked })
  $('checked').checked = nodes.get(active.selected).checked
}

function edit(event) {
  const node = nodes.get(active.selected)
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
    active.text = normalize(serialize(active.root))
    editing = event.target
    active.draftError = ''
  } catch (err) {
    Object.assign(node, old)
    if (first) active.history.pop()
    active.draftError = err.message
  }
  notice(active.draftError)
  status()
  if (!active.draftError) drawView()
}

function validate() {
  const { draftError, text, root } = active
  if (draftError) {
    notice(draftError)
    return false
  }
  try {
    const next = currentText(active), parsed = parse(next)
    if (next !== text || !root) {
      if (root) remember()
      resetTree(active, parsed)
      active.text = next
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
  if (!active.draftError && currentText(active) === active.text) {
    if (!active.history.length) return
    restore()
  }
  render()
}

document.querySelectorAll('[data-mode]').forEach(btn => {
  btn.onclick = () => {
    if (btn.dataset.mode === active.mode || !validate()) return
    active.mode = btn.dataset.mode
    render()
  }
})
source.oninput = () => { active.sourceDraft = source.value; notice(); status() }
for (const id of fields) {
  $(id).oninput = edit
  $(id).onblur = () => { editing = null }
}
for (const type of ['group', 'case']) {
  $(type).onclick = () => {
    const { selected } = active
    add(nodes.get(selected).type === 'group' ? selected : parents.get(selected).id, type)
  }
}
$('undo').onclick = undo
$('checked').onchange = () => check(active.selected)
$('parent').onchange = event => {
  const { selected, draftError } = active
  if (draftError) event.target.value = parents.get(selected).id
  else move(selected, event.target.value, 'inside')
}
for (const [id, delta] of [['up', -1], ['down', 1]]) {
  $(id).onclick = () => {
    const { selected } = active
    const siblings = parents.get(selected).children
    const target = siblings[siblings.indexOf(nodes.get(selected)) + delta]
    if (target) move(selected, target.id, delta < 0 ? 'before' : 'after')
  }
}
$('remove').onclick = () => {
  const { selected } = active
  const node = nodes.get(selected), parent = parents.get(selected)
  if (!parent || (node.children.length && !confirm(`删除“${node.title}”及全部子项？`))) return
  change(() => {
    parent.children.splice(parent.children.indexOf(node), 1)
    active.selected = parent.id
  })
}
$('expand').onclick = () => { active.collapsed.clear(); drawView() }
$('collapse').onclick = () => {
  if (active.draftError) return
  active.collapsed = new Set([...nodes.values()].filter(n => n !== active.root && n.children.length).map(n => n.id))
  active.selected = active.root.id
  render()
}

async function request(path = 'document', options) {
  const response = await fetch(`./api/${path}`, { cache: 'no-store', ...options })
  const result = await response.json()
  if (!response.ok || result.error) {
    const error = new Error(result.error || `请求失败 (${response.status})`)
    error.status = response.status
    throw error
  }
  return result
}

function append(tab) {
  tabs.push(tab)
  $('tabs').append(tab.item)
  updateTab(tab)
}

async function load() {
  const start = active
  const tab = tabs.find(t => !t.imported)
  if (tab && tab !== active) return activate(tab)
  if ($('reopen').disabled || tab?.busy || (tab && dirty(tab) && !confirm('重新读取会丢弃本图未保存的修改，确定继续？'))) return
  $('reopen').disabled = $('reload').disabled = true
  if (tab) {
    tab.busy = tab.loading = true
    $('workspace').inert = $('tools').inert = true
    status()
  }
  try {
    const next = createTab(await request())
    if (tab) {
      tabs[tabs.indexOf(tab)] = next
      tab.item.replaceWith(next.item)
      updateTab(next)
    } else append(next)
    if (active === start || !active) activate(next)
    $('reopen').hidden = true
  } catch (err) {
    const message = `读取失败：${err.message}。请检查本地服务后重试。`
    if (tab) tab.message = message
    if (!active || active === start) notice(message)
    if (!active) $('status').textContent = '读取失败'
    if (!tab) $('reopen').hidden = false
  } finally {
    $('reopen').disabled = $('reload').disabled = false
    if (tab) {
      tab.busy = tab.loading = false
      if (active === tab) {
        $('workspace').inert = $('tools').inert = false
        status()
      } else updateTab(tab)
    }
  }
}

function download() {
  if (!active || active.busy || !validate()) return
  const { text, file } = active
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  a.download = file.name.split(/[\\/]/).pop() || '用例脑图.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

async function save() {
  const tab = active
  if (!tab || tab.busy) return
  if (!writable(tab)) return download()
  if (tab.conflict || !validate()) return
  tab.busy = true
  status()
  try {
    tab.file = await request('document', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: tab.text, revision: tab.file.revision })
    })
    tab.baseline = normalize(tab.file.text)
  } catch (err) {
    tab.conflict = err.status === 409
    tab.message = tab.conflict ? '' : `保存失败：${err.message}。请重试或下载副本。`
    if (active === tab) notice(tab.message)
  } finally {
    tab.busy = false
    if (active === tab) status()
    else updateTab(tab)
  }
}

const pending = []
const hint = $('hint').textContent
async function importFiles(files) {
  if (!files.length) return
  const running = pending.length > 0
  pending.push(...files)
  if (running) return
  $('importNotice').hidden = true
  const failures = []
  while (pending.length) {
    const file = pending[0]
    $('hint').textContent = `正在打开 ${file.name}…`
    try {
      const result = await request(`import?name=${encodeURIComponent(file.name)}`, {
        method: 'POST', body: file
      })
      const tab = createTab(result, true)
      append(tab)
      activate(tab)
    } catch (err) {
      failures.push(`${file.name}：${err.message}`)
      $('importError').textContent = failures.join('\n')
      $('importNotice').hidden = false
    }
    pending.shift()
  }
  $('hint').textContent = hint
}

$('open').onclick = $('choose').onclick = () => $('files').click()
$('files').onchange = event => {
  importFiles(event.target.files)
  event.target.value = ''
}
$('dismiss').onclick = () => { $('importNotice').hidden = true }

// 只拦截外部文件，保留脑图和树表的节点拖放。
for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  window.addEventListener(type, event => {
    const transfer = event.dataTransfer
    if (!transfer?.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    if (type === 'dragleave') {
      if (!event.relatedTarget) $('drop').hidden = true
    } else if (type === 'drop') {
      $('drop').hidden = true
      importFiles(transfer.files)
    } else {
      transfer.dropEffect = 'copy'
      $('drop').hidden = false
    }
  }, true)
}

$('reopen').onclick = load
$('reload').onclick = load
$('save').onclick = save
$('download').onclick = download
window.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.isComposing || event.shiftKey) return
  const key = event.key.toLowerCase()
  if (key === 's') {
    event.preventDefault()
    save()
  } else if (key === 'z' && active && !active.loading && !event.target.matches('input,textarea,[contenteditable]')) {
    event.preventDefault()
    undo()
  }
})
window.addEventListener('beforeunload', event => {
  if (!tabs.some(dirty)) return
  event.preventDefault()
  event.returnValue = true
})
load()
