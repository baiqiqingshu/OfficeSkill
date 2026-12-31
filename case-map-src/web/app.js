import { parse, serialize, createNode, parseTags } from './model.js'
import { renderView } from './views.js'
import { commitInline } from './table.js'
import { applyAppearance } from './appearance.js'
import { renderMarkdown, renderTags } from './rich.js'
import { copyMap } from './png.js'
import { newQuery, project, sortKeys, compare, toCSV } from './query.js'
import { statusChoices, progressSummary } from './dawn.js'
import { toggleLabels, fieldValue } from './toggle.js'

const $ = id => document.getElementById(id)
const updateChoices = statusChoices($('filterStatus'), $('view'))
const updateSummary = progressSummary($('summary'))
const totals = { total: 0, passed: 0 }
const paths = {
  map: 'M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3m3-6h-1q-2 0-2 2v8q0 2 2 2h1',
  table: 'M3 4h18v16H3z M3 9h18M3 14h18M10 9v11',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  undo: 'M9 4 3 10l6 6M3 10h11q7 0 7 7v2',
  palette: 'M12 3a9 9 0 1 0 0 18c4 0-2-6 3-6h2a4 4 0 0 0 4-4c0-4-4-8-9-8ZM7 12h.5M10 8h.5M15 8h.5',
  open: 'M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z',
  close: 'M6 6l12 12M6 18 18 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  copy: 'M9 9h12v12H9zM15 6V3H3v12h3',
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
const desktop = window.go?.main?.Desktop
let closing = false
let active = null, editing = null
const nodes = new Map(), parents = new Map()
const source = $('source')
const fields = ['title', 'tags', 'description', 'level']
const customInputs = () => $('customFields').querySelectorAll('textarea')
const detailInputs = () => [...fields.map($), ...customInputs()]
const currentText = tab => tab.sourceDraft ?? tab.text
const normalize = value => value.replace(/\r\n?/g, '\n')
const dirty = tab => Boolean(tab.draftError || currentText(tab) !== tab.baseline)
const label = tab => tab.file.name || '示例文档'
const writable = tab => desktop ? Boolean(tab.file.id) : !tab.imported && Boolean(tab.file.name)
const errorText = err => err?.message || String(err)

function createTab(file, imported = false) {
  const text = normalize(file.text)
  const tab = {
    file, imported, text, baseline: text, mode: 'map', history: [], viewState: {},
    query: newQuery(), filteredCollapsed: new Set(),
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
  close.onmousedown = event => event.preventDefault()
  close.onclick = () => requestClose(tab)
  item.append(select, close)
  tab.item = item
  return tab
}

function updateTab(tab) {
  const changed = dirty(tab)
  const select = tab.item.firstChild
  select.setAttribute('aria-pressed', tab === active)
  select.title = [(desktop && tab.file.path) || label(tab), tab.imported ? '下载副本' : '', tab.conflict ? '保存冲突' : changed ? '未保存' : ''].filter(Boolean).join(' · ')
  select.setAttribute('aria-label', select.title)
  tab.item.classList.toggle('changed', changed || tab.conflict)
  tab.item.lastChild.disabled = tab.busy || Boolean(tab.closing)
}

function activate(tab) {
  if (tab && active === tab) return
  if (desktop && active && !commitInline($('view'))) return
  $('manager').close()
  $('appearancePanel').close()
  $('feedback').hidden = true
  $('query').hidden = true
  const previous = active
  if (previous) {
    if (desktop && tabs.includes(previous)) flush(previous)
    if (previous.mode === 'source') {
      previous.cursor = [source.selectionStart, source.selectionEnd]
      previous.scroll = [source.scrollLeft, source.scrollTop]
    } else {
      previous.form = detailInputs().map(input => input.value)
      previous.detailsTop = $('details').scrollTop
    }
  }
  // 不让同名、同内容的文档复用输入框里的原生撤销记录。
  source.value = ''
  for (const id of fields) $(id).value = ''
  $('customFields').replaceChildren()
  active = tab
  if (previous) updateTab(previous)
  $('empty').hidden = Boolean(tab)
  $('workspace').hidden = $('tools').hidden = !tab
  $('workspace').inert = $('tools').inert = $('query').inert = Boolean(tab?.loading || tab?.closing)
  document.title = tab ? `${label(tab)} · 用例脑图` : '用例脑图'
  if (!tab) {
    $('view').replaceChildren()
    nodes.clear()
    parents.clear()
    $('status').textContent = ''
    if (desktop) $('status').title = ''
    $('save').hidden = $('download').disabled = true
    return notice()
  }
  render(true)
  tab.item.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

async function removeTab(tab) {
  const index = tabs.indexOf(tab)
  if (index < 0) return
  tabs.splice(index, 1)
  tab.item.remove()
  if (desktop ? !tabs.length : !tab.imported) $('reopen').hidden = false
  if (active === tab) activate(tabs[index] || tabs.at(-1) || null)
  // 先完成当前标签的移除和切换，释放返回后不再修改活动标签。
  if (desktop && tab.file.id) {
    try {
      await desktop.Release(tab.file.id)
    } catch (err) {
      const message = `释放“${label(tab)}”失败：${errorText(err)}`
      $('importError').textContent = $('importNotice').hidden ? message : `${$('importError').textContent}\n${message}`
      $('importNotice').hidden = false
    }
  }
}

function notice(message = '') {
  if (active) active.message = message
  const conflict = active?.conflict
  $('notice').hidden = !message && !conflict
  const conflictMessage = desktop
    ? '磁盘文件已被修改，已暂停自动保存，未覆盖磁盘内容。重新读取将放弃本地修改；如需保留，可先导出 Markdown。'
    : '文件已被其他程序修改。请先下载当前副本，再重新读取磁盘文件。'
  $('error').textContent = message || (conflict ? conflictMessage : '')
  $('reload').hidden = Boolean(active) && !conflict
}

function status() {
  const { busy, conflict, history, draftError, sourceDraft, text } = active
  updateTab(active)
  $('save').hidden = !writable(active)
  $('download').classList.toggle('primary', !desktop && !writable(active))
  $('save').disabled = busy || conflict || Boolean(active.saving || active.closing)
  $('download').disabled = busy || Boolean(active.closing)
  $('csv').disabled = busy || Boolean(active.closing)
  $('undo').disabled = !history.length && !draftError && (sourceDraft ?? text) === text
  const synced = desktop ? '已开启自动保存' : '已同步'
  const pendingSave = desktop && writable(active) && !draftError && !active.message
  $('status').textContent = busy ? '处理中…' : active.saving ? '保存中…' : conflict ? '保存冲突'
    : dirty(active) ? (pendingSave ? '等待自动保存' : '未保存')
    : active.imported ? '仅下载副本' : writable(active) ? synced : '示例沙盒'
  if (desktop) $('status').title = active.file.path || label(active)
  $('status').classList.toggle('changed', dirty(active) || conflict)
}

function index(node, parent) {
  if (node.type === 'case') {
    totals.total++
    if (node.checked) totals.passed++
  }
  nodes.set(node.id, node)
  parents.set(node.id, parent)
  node.children.forEach(child => index(child, node))
}

function resetTree(tab, root) {
  tab.root = root
  tab.filteredCollapsed.clear()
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

function projection() {
  return project(active.root, active.query, active.mode === 'table')
}

function drawView() {
  const { mode, selected, viewState } = active
  const { root, matches, filtering, counts } = projection()
  updateChoices(counts ?? totals)
  const collapsed = filtering ? active.filteredCollapsed : active.collapsed
  $('results').textContent = filtering ? `匹配 ${matches} 项` : ''
  const containsSelection = node => node.id === selected || node.children.some(containsSelection)
  $('outsideFilter').hidden = !filtering || containsSelection(root)
  renderView($('view'), {
    mode, root, selected, collapsed, viewState,
    onSelect(id) {
      if (active.draftError || !nodes.has(id)) return false
      if (mode !== 'map') {
        active.selected = id
        render()
        selectedTitle()?.focus({ preventScroll: true })
        return true
      }
      // 保留两次点击之间的节点和焦点，避免打断双击编辑。
      if (active.selected === id) return true
      const item = $('view').querySelector(`.cv-item[data-id="${CSS.escape(id)}"]`)
      if (!item) return false
      $('view').querySelector('.cv-item[aria-current]')?.removeAttribute('aria-current')
      item.setAttribute('aria-current', 'true')
      active.selected = id
      active.form = null
      editing = null
      $('outsideFilter').hidden = true
      details()
      preview(nodes.get(id).tags)
      return true
    },
    onToggle(id) {
      collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id)
      drawView()
    },
    onMove: move, onCheck: check, onAdd: add,
    onEdit(id, patch) {
      const node = nodes.get(id)
      if (node) return change(() => Object.assign(node, patch))
    }
  })
}

function preview(tags) {
  for (const id of ['title', 'description']) {
    const target = $(id + 'Preview'), text = $(id).value
    renderMarkdown(target, text)
    if (!target.childElementCount && target.textContent === text) target.replaceChildren()
  }
  renderTags($('tagPreview'), tags)
}

function details() {
  const { selected } = active
  const node = nodes.get(selected), parent = parents.get(selected)
  const isCase = node.type === 'case'
  $('kind').innerHTML = icon(node.type) + (isCase ? '用例' : parent ? '分组' : '根分组')
  $('title').value = node.title
  $('tags').value = node.tags.map(tag => '#' + tag).join(' ')
  $('description').value = node.description
  $('customFields').replaceChildren(...active.root.columns.map(name => {
    const label = document.createElement('label')
    const labels = toggleLabels(active.root, name)
    if (labels) {
      const value = fieldValue(active.root, node, name)
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.dataset.column = name
      checkbox.checked = value === labels[1]
      checkbox.onchange = edit
      const state = document.createElement('span')
      state.textContent = value
      label.className = 'toggle-field'
      label.title = `${labels[0]} ⇄ ${labels[1]}`
      label.append(checkbox, name, state)
      return label
    }
    const input = document.createElement('textarea')
    input.rows = 1
    input.dataset.column = name
    input.value = Object.hasOwn(node.fields, name) ? node.fields[name] : ''
    bindEdit(input)
    label.append(name, input)
    return label
  }))
  $('level').value = node.level
  $('levelLabel').hidden = !isCase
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
  $('view').hidden = $('details').hidden = $('actions').hidden = $('summary').hidden = $('query').hidden = raw
  $('appearance').hidden = $('copy').hidden = mode !== 'map'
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
  totals.total = totals.passed = 0
  index(root, null)
  updateSummary(totals)
  renderQuery()
  details()
  if (resuming) {
    if (form) detailInputs().forEach((input, i) => { input.value = form[i] })
    $('details').scrollTop = active.detailsTop || 0
  }
  preview(nodes.get(active.selected).tags)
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
  if (active.draftError) {
    notice(active.draftError)
    return false
  }
  remember()
  try {
    action()
    active.text = normalize(serialize(active.root))
    parse(active.text)
  } catch (err) {
    restore()
    render()
    notice(err.message)
    return false
  }
  render()
  scheduleSave()
  return true
}

function selectedTitle() {
  return $('view').querySelector('.cv-item[aria-current="true"] .cv-title')
}

function add(parentId, type, { after, inline = false } = {}) {
  const parent = nodes.get(parentId)
  if (parent?.type !== 'group' || active.draftError) return
  const added = change(() => {
    const node = createNode(type, type === 'group' ? '新分组' : '新用例')
    if (after) parent.children.splice(parent.children.indexOf(after) + 1, 0, node)
    else parent.children.push(node)
    for (let p = parent; p; p = parents.get(p.id)) {
      active.collapsed.delete(p.id)
      active.filteredCollapsed.delete(p.id)
    }
    active.selected = node.id
  })
  if (!added) return
  const title = inline && selectedTitle()
  if (title) {
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', cancelable: true }))
    return
  }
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
    for (let p = to; p; p = parents.get(p.id)) {
      active.collapsed.delete(p.id)
      active.filteredCollapsed.delete(p.id)
    }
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
  const target = event.target
  if (target.type === 'checkbox') {
    const name = target.dataset.column
    const labels = toggleLabels(active.root, name)
    if (!change(() => {
      node.fields = { ...node.fields, [name]: labels[Number(target.checked)] }
    })) target.checked = fieldValue(active.root, node, name) === labels[1]
    return
  }
  const old = Object.fromEntries([...fields, 'fields'].map(key => [key, node[key]]))
  const first = editing !== event.target
  if (first) remember()
  try {
    node.title = $('title').value
    node.tags = parseTags($('tags').value)
    node.description = $('description').value
    node.level = $('level').value.trim().toUpperCase()
    if (!node.title.trim()) throw new Error('请填写标题。')
    if (node.level && !/^L(?:\d+|X)$/.test(node.level)) throw new Error('级别请填写 L 加数字、LX 或留空。')
    // 只合并有改动的值，保留源码中的未声明字段、空值和原始换行。
    const changes = []
    for (const input of customInputs()) {
      const name = input.dataset.column
      const value = Object.hasOwn(node.fields, name) ? node.fields[name] : ''
      if (input.value !== normalize(value)) changes.push([name, input.value])
    }
    if (changes.length) node.fields = { ...node.fields, ...Object.fromEntries(changes) }
    active.text = normalize(serialize(active.root))
    editing = event.target
    active.draftError = ''
  } catch (err) {
    Object.assign(node, old)
    if (first) active.history.pop()
    active.draftError = err.message
  }
  preview(node.tags)
  notice(active.draftError)
  status()
  scheduleSave()
  if (!active.draftError) {
    if (old.level !== node.level) renderLevels()
    drawView()
  }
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
  scheduleSave()
}

document.querySelectorAll('[data-mode]').forEach(btn => {
  btn.onclick = () => {
    if (btn.dataset.mode === active.mode || (desktop && !commitInline($('view'))) || !validate()) return
    if (desktop) flush(active)
    active.mode = btn.dataset.mode
    render()
  }
})
source.oninput = () => { active.sourceDraft = source.value; notice(); status(); scheduleSave() }
function bindEdit(input) {
  input.oninput = edit
  input.onblur = () => { editing = null }
}
for (const id of fields) bindEdit($(id))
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
$('expand').onclick = () => {
  const collapsed = projection().filtering ? active.filteredCollapsed : active.collapsed
  collapsed.clear()
  drawView()
}
$('collapse').onclick = () => {
  if (active.draftError) return
  const key = projection().filtering ? 'filteredCollapsed' : 'collapsed'
  active[key] = new Set([...nodes.values()].filter(n => n !== active.root && n.children.length).map(n => n.id))
  active.selected = active.root.id
  render()
}

function renderLevels() {
  const levels = new Set(['L0', 'L1', 'L2', 'L3', 'LX', active.query.level])
  for (const node of nodes.values()) levels.add(node.level)
  levels.delete('')
  levels.delete('未设置')
  $('filterLevel').replaceChildren(new Option('全部级别', ''), new Option('未设置'),
    ...[...levels].sort(compare).map(level => new Option(level)))
  $('filterLevel').value = active.query.level
}

function renderQuery() {
  const { query, mode, root: { columns } } = active
  $('search').value = query.search
  $('filterStatus').value = query.verification
  renderLevels()
  $('sort').hidden = $('direction').hidden = mode !== 'table'
  $('sort').replaceChildren(new Option('原始顺序', ''),
    ...sortKeys.map(key => new Option(`按${key}`, key)),
    ...columns.map(name => new Option(`按列：${name}`, ':' + name)))
  $('sort').value = query.sort
  query.sort = $('sort').value
  $('direction').disabled = !query.sort
  $('direction').textContent = query.descending ? '↓ 降序' : '↑ 升序'
  for (const name of query.filters.keys()) if (!columns.includes(name)) query.filters.delete(name)
  const inputs = [...$('columnFilters').children]
  const next = columns.map((name, i) => {
    if (inputs[i]?.dataset.column === name) {
      inputs[i].value = query.filters.get(name) || ''
      return inputs[i]
    }
    const input = document.createElement('input')
    input.dataset.column = name
    input.type = 'search'
    input.placeholder = `筛选：${name}`
    input.title = input.placeholder
    input.setAttribute('aria-label', input.title)
    input.value = query.filters.get(name) || ''
    input.oninput = () => {
      const { filters } = active.query
      if (input.value.trim()) filters.set(name, input.value)
      else filters.delete(name)
      filterChanged()
    }
    return input
  })
  if (inputs.length !== next.length || next.some((input, i) => inputs[i] !== input)) {
    $('columnFilters').replaceChildren(...next)
  }
}

function filterChanged() {
  active.filteredCollapsed.clear()
  drawView()
}

for (const [id, key] of [['search', 'search'], ['filterStatus', 'verification'], ['filterLevel', 'level']]) {
  $(id).oninput = () => {
    active.query[key] = $(id).value
    filterChanged()
  }
}
$('sort').onchange = () => {
  active.query.sort = $('sort').value
  active.query.descending = false
  renderQuery()
  drawView()
}
$('direction').onclick = () => {
  active.query.descending = !active.query.descending
  renderQuery()
  drawView()
}
$('clear').onclick = () => {
  active.query = newQuery()
  renderQuery()
  filterChanged()
}

function updateColumn(oldName, name) {
  const { columns, mapColumns, columnToggles } = active.root
  const { filters, sort } = active.query
  const value = filters.get(oldName)
  if (oldName === name) return
  if (name !== null && (!name || columns.includes(name))) {
    $('columnError').textContent = '列名不能为空或重复。'
    return
  }
  if (oldName !== null && name !== null && [...nodes.values()].some(node => Object.hasOwn(node.fields, name))) {
    $('columnError').textContent = '已有节点包含该字段，请使用其他列名。'
    return
  }
  if (name === null && !confirm(`删除列“${oldName}”及其在全部节点上的值？`)) return
  const changed = change(() => {
    if (oldName === null) {
      columns.push(name)
      return
    }
    columns.splice(columns.indexOf(oldName), 1, ...(name === null ? [] : [name]))
    const index = mapColumns.indexOf(oldName)
    if (index !== -1) mapColumns.splice(index, 1, ...(name === null ? [] : [name]))
    const labels = toggleLabels(active.root, oldName)
    if (labels) {
      delete columnToggles[oldName]
      if (name !== null) active.root.columnToggles = { ...columnToggles, [name]: labels }
    }
    for (const node of nodes.values()) {
      if (!Object.hasOwn(node.fields, oldName)) continue
      if (name !== null) node.fields = { ...node.fields, [name]: node.fields[oldName] }
      delete node.fields[oldName]
    }
  })
  if (!changed) {
    $('columnError').textContent = active.message
    return
  }
  if (oldName !== null && name !== null) {
    if (value) filters.set(name, value)
    if (sort === ':' + oldName) active.query.sort = ':' + name
    renderQuery()
    drawView()
  }
  if (oldName === null) $('columnName').value = ''
  renderColumns()
}

function renderColumns() {
  $('columnError').textContent = ''
  $('columnRows').replaceChildren(...active.root.columns.map(name => {
    const row = $('columnRow').content.firstElementChild.cloneNode(true)
    const input = row.querySelector('.column-name')
    input.value = name
    input.setAttribute('aria-label', `列名：${name}`)
    const checkbox = row.querySelector('.map-column')
    checkbox.checked = active.root.mapColumns.includes(name)
    checkbox.setAttribute('aria-label', `脑图显示：${name}`)
    checkbox.onchange = () => {
      const changed = change(() => {
        const { mapColumns } = active.root
        active.root.mapColumns = checkbox.checked
          ? [...mapColumns, name]
          : mapColumns.filter(column => column !== name)
      })
      if (!changed) checkbox.checked = active.root.mapColumns.includes(name)
      $('columnError').textContent = changed ? '' : active.message
    }
    const toggle = row.querySelector('.toggle-column')
    const settings = row.querySelector('.toggle-settings')
    const [off, on] = settings.querySelectorAll('input')
    toggle.setAttribute('aria-label', `开关列：${name}`)
    off.setAttribute('aria-label', `关文字：${name}`)
    on.setAttribute('aria-label', `开文字：${name}`)
    function syncToggle() {
      const labels = toggleLabels(active.root, name)
      toggle.checked = Boolean(labels)
      settings.hidden = !labels
      if (labels) [off.value, on.value] = labels
      checkbox.checked = active.root.mapColumns.includes(name)
    }
    syncToggle()
    toggle.onchange = () => {
      const changed = change(() => {
        const root = active.root
        if (toggle.checked) {
          root.columnToggles = { ...root.columnToggles, [name]: ['未完成', '已完成'] }
          if (!root.mapColumns.includes(name)) root.mapColumns.push(name)
        } else {
          delete root.columnToggles[name]
        }
      })
      syncToggle()
      $('columnError').textContent = changed ? '' : active.message
    }
    settings.querySelector('button').onclick = () => {
      const labels = [off.value.trim(), on.value.trim()]
      if (!labels[0] || !labels[1] || labels[0] === labels[1]) {
        $('columnError').textContent = '关、开文字不能为空或相同。'
        return
      }
      const current = toggleLabels(active.root, name)
      const unchanged = labels.every((value, i) => current[i] === value)
      const changed = unchanged || change(() => {
        active.root.columnToggles = { ...active.root.columnToggles, [name]: labels }
      })
      if (changed) syncToggle()
      $('columnError').textContent = changed ? '' : active.message
    }
    row.querySelector('.delete-column').onclick = () => updateColumn(name, null)
    row.onsubmit = event => {
      event.preventDefault()
      if (settings.contains(document.activeElement)) return settings.querySelector('button').click()
      updateColumn(name, input.value.trim())
    }
    return row
  }))
}

$('columns').onclick = () => {
  if (active.draftError) return notice(active.draftError)
  $('columnName').value = ''
  renderColumns()
  $('manager').showModal()
  $('columnName').focus()
}
$('newColumn').onsubmit = event => {
  event.preventDefault()
  updateColumn(null, $('columnName').value.trim())
}
$('closeManager').onclick = () => $('manager').close()

const appearancePanel = $('appearancePanel')
const appearanceForm = $('appearanceForm')
const canvasColor = $('canvasColor')
let customColor

function setAppearanceForm({ theme = 'teal', pattern = 'dots', color } = {}) {
  appearanceForm.elements.theme.value = theme
  appearanceForm.elements.pattern.value = pattern
  customColor = color
  if (color) canvasColor.value = color
  previewAppearance()
}

function appearanceSettings() {
  const { theme, pattern } = appearanceForm.elements
  const settings = {}
  if (theme.value !== 'teal') settings.theme = theme.value
  if (pattern.value !== 'dots') settings.pattern = pattern.value
  if (customColor) settings.color = customColor
  return settings
}

function previewAppearance() {
  const map = document.querySelector('.cv-map')
  applyAppearance(map, appearanceSettings())
  if (!customColor) canvasColor.value = getComputedStyle(map).getPropertyValue('--cv-paper').trim() || '#f5f8f7'
  $('colorValue').value = customColor || '跟随主题'
  $('clearColor').disabled = !customColor
}

$('appearance').onclick = () => {
  if (active.draftError) return notice(active.draftError)
  setAppearanceForm(active.root.appearance)
  appearancePanel.showModal()
  appearanceForm.querySelector('input:checked').focus()
}
appearanceForm.oninput = event => {
  if (event.target === canvasColor) customColor = canvasColor.value
  previewAppearance()
}
$('clearColor').onclick = () => {
  customColor = undefined
  canvasColor.focus()
  previewAppearance()
}
$('resetAppearance').onclick = () => setAppearanceForm()
$('cancelAppearance').onclick = $('closeAppearance').onclick = () => appearancePanel.close()
appearancePanel.onclose = () => {
  if (!appearancePanel.open && active?.mode === 'map') {
    applyAppearance(document.querySelector('.cv-map'), active.root.appearance || {})
  }
}
appearanceForm.onsubmit = event => {
  event.preventDefault()
  const settings = appearanceSettings()
  const previous = active.root.appearance
  appearancePanel.close()
  const customized = Object.keys(settings).length > 0
  if (customized === Boolean(previous) &&
      ['theme', 'pattern', 'color'].every(key => settings[key] === previous?.[key])) return
  change(() => {
    if (customized) active.root.appearance = settings
    else delete active.root.appearance
  })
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

function openDocuments(files) {
  const failures = []
  let next
  for (const file of files || []) {
    if (file.error) {
      failures.push(`${file.name}：${file.error}`)
      continue
    }
    next = tabs.find(t => t.file.id === file.id)
    if (!next) {
      next = createTab(file)
      append(next)
    }
  }
  // 拖入的文件仍加入标签栏，但不要在等待关闭时切换编辑器或关掉已有对话框。
  if (!closing) {
    if (next) activate(next)
    else if (!active) activate(null)
  }
  $('reopen').hidden = Boolean(active)
  $('importError').textContent = failures.join('\n')
  $('importNotice').hidden = !failures.length
}

async function openDesktop(initial = false) {
  try {
    openDocuments(await (initial ? desktop.Initial() : desktop.Open()))
  } catch (err) {
    openDocuments([{ name: '打开失败', error: errorText(err) }])
  }
}

async function load() {
  const start = active
  const tab = desktop ? active : tabs.find(t => !t.imported)
  if (desktop && !tab) return openDesktop(true)
  if (tab && tab !== active) return activate(tab)
  if ($('reopen').disabled || tab?.busy || tab?.saving || tab?.closing || (tab && dirty(tab) && !confirm('重新读取会丢弃本图未保存的修改，确定继续？'))) return
  $('reopen').disabled = $('reload').disabled = true
  if (tab) {
    clearTimeout(tab.timer)
    tab.busy = tab.loading = true
    $('workspace').inert = $('tools').inert = $('query').inert = true
    status()
  }
  try {
    const file = desktop ? await desktop.Read(tab.file.id) : await request()
    if (file.error) throw new Error(file.error)
    const next = createTab(file)
    if (tab) {
      tabs[tabs.indexOf(tab)] = next
      tab.item.replaceWith(next.item)
      updateTab(next)
    } else append(next)
    if ((!closing || tab) && (active === start || !active)) activate(next)
    if (!desktop) $('reopen').hidden = true
  } catch (err) {
    const message = `读取失败：${errorText(err)}` + (desktop ? '' : '。请检查本地服务后重试。')
    if (tab) tab.message = message
    if (!active || active === start) notice(message)
    if (!active) $('status').textContent = '读取失败'
    if (!tab) $('reopen').hidden = false
  } finally {
    $('reopen').disabled = $('reload').disabled = false
    if (tab) {
      tab.busy = tab.loading = false
      if (active === tab) {
        $('workspace').inert = $('tools').inert = $('query').inert = false
        status()
      } else updateTab(tab)
    }
  }
}

async function download() {
  if (!active || active.busy || (desktop && !commitInline($('view'))) || !validate()) return
  const tab = active
  const { text, file } = tab
  if (desktop) {
    tab.busy = true
    status()
    try {
      return await desktop.Export(file.name || '用例脑图.md', text)
    } catch (err) {
      tab.message = `导出 Markdown 失败：${errorText(err)}`
      if (active === tab) notice(tab.message)
    } finally {
      tab.busy = false
      if (active === tab) status()
      else updateTab(tab)
    }
    return
  }
  downloadText(file.name.split(/[\\/]/).pop() || '用例脑图.md', text, 'text/markdown')
}

function downloadText(filename, text, mime) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

let feedbackTimer
function feedback(tab, message) {
  if (tab !== active) return
  clearTimeout(feedbackTimer)
  $('feedback').textContent = message
  $('feedback').hidden = false
  feedbackTimer = setTimeout(() => { $('feedback').hidden = true }, 4000)
}

$('copy').onclick = async () => {
  const tab = active
  if (tab.draftError) return notice(tab.draftError)
  $('copy').disabled = true
  try {
    feedback(tab, await copyMap($('view')))
  } catch (err) {
    feedback(tab, `复制失败：${errorText(err)}`)
  } finally {
    $('copy').disabled = false
  }
}

$('csv').onclick = async () => {
  const tab = active
  if (tab.busy || !validate()) return
  tab.busy = true
  status()
  try {
    const filename = label(tab).split(/[\\/]/).pop().replace(/\.md$/i, '') + '.csv'
    const text = toCSV(projection().root)
    if (desktop) {
      if (!await desktop.ExportCSV(filename, text)) return
    } else downloadText(filename, text, 'text/csv')
    feedback(tab, '已导出 CSV')
  } catch (err) {
    feedback(tab, `导出 CSV 失败：${errorText(err)}`)
  } finally {
    tab.busy = false
    refresh(tab)
  }
}

function scheduleSave() {
  const tab = active
  if (!desktop || !writable(tab)) return
  clearTimeout(tab.timer)
  if (!tab.draftError && !tab.conflict && dirty(tab)) {
    tab.timer = setTimeout(() => flush(tab), 600)
  }
}

function refresh(tab) {
  if (tab !== active) return updateTab(tab)
  notice(tab.message)
  status()
}

// 每个标签只允许一笔在途写入。响应只推进磁盘基线，不能覆盖后续编辑或光标。
async function writeChanges(tab) {
  while (dirty(tab) && !tab.draftError) {
    clearTimeout(tab.timer)
    const text = currentText(tab)
    try {
      parse(text)
      const file = await desktop.Save(tab.file.id, text, tab.file.revision)
      if (file.error) throw new Error(file.error)
      tab.file = file
      tab.baseline = normalize(file.text)
      if (currentText(tab) === text) break
    } catch (err) {
      const message = errorText(err)
      tab.conflict = message.includes('冲突')
      if (tab.conflict || currentText(tab) === text) {
        tab.message = tab.conflict ? '' : `未保存：${message}`
        break
      }
      // 在途写入失败时，关闭流程已取消定时器，仍需尝试保存后续编辑。
      if (!closing) break
    }
  }
}

function flush(tab) {
  clearTimeout(tab.timer)
  if (tab.saving) return tab.saving
  if (!writable(tab) || tab.loading || tab.conflict || tab.draftError || !dirty(tab)) return
  tab.message = ''
  tab.saving = writeChanges(tab).finally(() => {
    tab.saving = null
    refresh(tab)
  })
  refresh(tab)
  return tab.saving
}

function unsavedReason(tab) {
  if (tab.draftError) return tab.draftError
  if (tab.conflict) return '保存冲突：磁盘文件已被修改。'
  if (!writable(tab)) return desktop ? '当前文件不可写。' : '请下载副本以保留更改。'
  return tab.message || '更改尚未保存。'
}

function promptClose(title, message, unsaved = [], exiting = false) {
  const dialog = $('closePrompt'), keep = $('keepEditing'), discard = $('discardEdits')
  $('closeTitle').textContent = title
  $('closeMessage').textContent = message
  $('closeFiles').replaceChildren(...unsaved.map(tab => {
    const item = document.createElement('li'), name = document.createElement('strong'), reason = document.createElement('span')
    name.textContent = label(tab)
    reason.textContent = unsavedReason(tab)
    item.append(name, reason)
    return item
  }))
  discard.hidden = !unsaved.length
  discard.textContent = exiting ? '放弃更改并退出' : '放弃更改并关闭'
  return new Promise(resolve => {
    // 仅显式点击放弃才确认；Esc、返回及其他关闭方式都取消。
    let confirmed = false
    function finish(event) {
      event.preventDefault()
      confirmed = event.currentTarget === discard && !discard.hidden
      document.body.inert = true
      dialog.close()
    }
    keep.onclick = discard.onclick = dialog.oncancel = finish
    dialog.onclose = () => {
      keep.onclick = discard.onclick = dialog.oncancel = dialog.onclose = null
      resolve(confirmed)
    }
    document.body.inert = false
    dialog.showModal()
    $('closeFiles').scrollTop = 0
    keep.focus({ preventScroll: true })
  })
}

// 原生窗口关闭、标签关闭共用一把锁，直到取消恢复、释放标签或退出完成。
async function requestClose(tab = null) {
  if (closing || $('closePrompt').open || (tab && !tabs.includes(tab))) return
  const targets = tab ? [tab] : [...tabs]
  const focus = document.activeElement
  const panel = document.querySelector('dialog[open]:not([inert])')
  const preventBlurCommit = event => event.stopImmediatePropagation()
  const inline = $('view').querySelector('.cv-editor :is(input,textarea)')
  closing = true
  let exiting = false
  try {
    // 忙碌提示或关闭后台标签时，失焦也不能让未通过校验的行内输入消失。
    inline?.addEventListener('blur', preventBlurCommit, true)
    if (targets.some(target => target.busy)) {
      await promptClose('正在处理文件', '请稍后再关闭。')
      return
    }
    if (targets.includes(active) && !commitInline($('view'))) return
    // 已打开的模态框不继承 body 的 inert，写入期间需单独冻结。
    if (panel) panel.inert = true
    document.body.inert = true
    if (tab) {
      tab.closing = true
      updateTab(tab)
    }
    if (desktop) await Promise.all(targets.map(flush))
    const unsaved = targets.filter(dirty)
    if (unsaved.length) {
      const message = tab ? '关闭此标签后，未保存的更改将丢失。' : '退出后，以下文件中未保存的更改将丢失。'
      if (!await promptClose('有未保存的更改', message, unsaved, !tab)) return
    }
    if (tab) return await removeTab(tab)
    await desktop.FinishClose()
    exiting = true
  } catch (err) {
    await promptClose(tab ? '关闭失败' : '退出失败', errorText(err))
  } finally {
    inline?.removeEventListener('blur', preventBlurCommit, true)
    if (!exiting) {
      closing = document.body.inert = false
      if (panel) panel.inert = false
      if (tab?.closing && tabs.includes(tab)) {
        tab.closing = false
        refresh(tab)
      }
      if (!active && tabs.length) activate(tabs[0])
      if (focus?.isConnected && focus !== document.body) focus.focus({ preventScroll: true })
      if (document.activeElement === document.body) {
        const editor = active?.mode === 'source' ? source : selectedTitle()
        const fallback = editor || active?.item.firstChild || $('open')
        fallback.focus({ preventScroll: true })
      }
    }
  }
}

async function save() {
  const tab = active
  if (!tab || tab.busy || tab.closing) return
  if (desktop && !commitInline($('view'))) return
  if (!writable(tab)) return desktop ? notice('当前文件不可写，无法自动保存。') : download()
  if (tab.conflict || !validate()) return
  if (desktop) return flush(tab)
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
      if (!closing) activate(tab)
    } catch (err) {
      failures.push(`${file.name}：${err.message}`)
      $('importError').textContent = failures.join('\n')
      $('importNotice').hidden = false
    }
    pending.shift()
  }
  $('hint').textContent = hint
}

$('open').onclick = $('choose').onclick = () => desktop ? openDesktop() : $('files').click()
$('files').onchange = event => {
  importFiles(event.target.files)
  event.target.value = ''
}
$('dismiss').onclick = () => { $('importNotice').hidden = true }

// 只拦截外部文件，保留脑图和树表的节点拖放。
if (!desktop) for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  window.addEventListener(type, event => {
    const transfer = event.dataTransfer
    if (!transfer?.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    if (closing) {
      $('drop').hidden = true
      transfer.dropEffect = 'none'
    } else if (type === 'dragleave') {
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

$('reopen').onclick = desktop ? () => openDesktop(true) : load
$('reload').onclick = load
$('save').onclick = save
$('download').onclick = download

function addByKey(event) {
  if (event.key !== 'Tab' && event.key !== 'Enter') return
  if (!active || active.loading || active.closing || active.draftError || active.mode === 'source') return
  if (event.defaultPrevented || event.altKey || event.repeat || event.keyCode === 229) return
  // 编辑提交可能已重绘并将焦点移回标题，只认按键最初的目标。
  const target = event.target
  if (!$('view').contains(target) || target.isContentEditable || !target.matches('.cv-title,.cv-item')) return
  const id = target.closest('.cv-item').dataset.id
  const node = nodes.get(id)
  if (!node) return
  if (event.key === 'Tab') {
    if (node.type !== 'group') return
    event.preventDefault()
    add(id, 'group', { inline: true })
  } else {
    const parent = parents.get(id)
    if (!parent) return
    event.preventDefault()
    add(parent.id, node.type, { after: node, inline: true })
  }
}

// 写入时也拦住窗口级快捷键（包括 Esc 退出全屏），弹框内保留原生键盘操作。
window.addEventListener('keydown', event => {
  if (!closing) return
  if (document.body.inert || ((event.ctrlKey || event.metaKey) && /^[sz]$/i.test(event.key))) {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
}, true)

window.addEventListener('keydown', event => {
  if (closing || document.querySelector('dialog[open]') || event.isComposing || event.shiftKey) return
  if (!(event.ctrlKey || event.metaKey)) return addByKey(event)
  const key = event.key.toLowerCase()
  if (key === 's') {
    event.preventDefault()
    save()
  } else if (key === 'z' && active && !active.loading && !event.target.matches('input,textarea,[contenteditable]')) {
    event.preventDefault()
    undo()
  }
})
if (desktop) {
  $('download').innerHTML = icon('download') + '导出 Markdown'
  $('download').title = '导出 Markdown'
  $('save').title = '立即保存到当前文件（Ctrl+S）'
  $('window-close').addEventListener('mousedown', event => event.preventDefault())
  activate(null)
  window.runtime.EventsOn('desktop:files', openDocuments)
  window.runtime.EventsOn('desktop:close', () => requestClose())
  openDesktop(true)
} else {
  window.addEventListener('beforeunload', event => {
    if (!tabs.some(dirty)) return
    event.preventDefault()
    event.returnValue = true
  })
  load()
}
