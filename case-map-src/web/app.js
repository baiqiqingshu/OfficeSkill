import { parse, serialize, createNode, parseTags } from './model.js'
import { renderView } from './views.js'
import { renderMarkdown, renderTags } from './rich.js'
import { copyMap } from './png.js'
import { newQuery, project, sortKeys, compare, toCSV } from './query.js'
import { statusChoices, progressSummary } from './dawn.js'

const $ = id => document.getElementById(id)
const updateChoices = statusChoices($('filterStatus'), $('view'))
const updateSummary = progressSummary($('summary'))
const totals = { total: 0, passed: 0 }
const paths = {
  map: 'M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3m3-6h-1q-2 0-2 2v8q0 2 2 2h1',
  table: 'M3 4h18v16H3z M3 9h18M3 14h18M10 9v11',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  undo: 'M9 4 3 10l6 6M3 10h11q7 0 7 7v2',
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
let quitting = false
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
  tab.item.lastChild.disabled = tab.busy || Boolean(tab.closing)
}

function activate(tab) {
  if (tab && active === tab) return
  $('manager').close()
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
  $('workspace').inert = $('tools').inert = $('query').inert = Boolean(tab?.loading)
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

async function closeTab(tab) {
  if (tab.busy || tab.closing || quitting) return
  if (desktop) {
    tab.closing = true
    updateTab(tab)
    await flush(tab)
    tab.closing = false
    refresh(tab)
  }
  const warning = desktop ? tab.message || (tab.conflict ? '保存冲突' : '') : ''
  if (dirty(tab) && !confirm(`${warning}\n“${label(tab)}”有未保存的修改。放弃修改并关闭？`.trim())) return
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
  $('error').textContent = message || (conflict ? `文件已被其他程序修改。请先${desktop ? '另存' : '下载'}当前副本，再重新读取磁盘文件。` : '')
  $('reload').hidden = Boolean(active) && !conflict
}

function status() {
  const { busy, conflict, history, draftError, sourceDraft, text } = active
  updateTab(active)
  $('save').hidden = !writable(active)
  $('download').classList.toggle('primary', !writable(active))
  $('save').disabled = busy || conflict || Boolean(active.saving || active.closing)
  $('download').disabled = busy || Boolean(active.closing)
  $('csv').disabled = busy || Boolean(active.closing)
  $('undo').disabled = !history.length && !draftError && (sourceDraft ?? text) === text
  $('status').textContent = busy ? '处理中…' : active.saving ? '保存中…' : conflict ? '保存冲突' : dirty(active) ? '未保存' : active.imported ? '仅下载副本' : writable(active) ? '已同步' : '示例沙盒'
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
      if (!active.draftError && nodes.has(id)) {
        active.selected = id
        render()
      }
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
  $('copy').hidden = mode !== 'map'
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

function add(parentId, type) {
  const parent = nodes.get(parentId)
  if (parent?.type !== 'group' || active.draftError) return
  change(() => {
    const node = createNode(type, type === 'group' ? '新分组' : '新用例')
    parent.children.push(node)
    for (let p = parent; p; p = parents.get(p.id)) {
      active.collapsed.delete(p.id)
      active.filteredCollapsed.delete(p.id)
    }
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
    if (btn.dataset.mode === active.mode || !validate()) return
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
  const { columns, mapColumns } = active.root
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
    const row = document.createElement('form')
    const input = document.createElement('input')
    input.value = name
    input.required = true
    input.setAttribute('aria-label', `列名：${name}`)
    const label = document.createElement('label')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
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
    label.append(checkbox, '脑图显示')
    const rename = document.createElement('button'), remove = document.createElement('button')
    rename.textContent = '改名'
    remove.textContent = '删除'
    remove.type = 'button'
    remove.onclick = () => updateColumn(name, null)
    row.onsubmit = event => {
      event.preventDefault()
      updateColumn(name, input.value.trim())
    }
    row.append(input, label, rename, remove)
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
  if (next) activate(next)
  else if (!active) activate(null)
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
    if (active === start || !active) activate(next)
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
  if (!active || active.busy || !validate()) return
  const tab = active
  const { text, file } = tab
  if (desktop) {
    tab.busy = true
    status()
    try {
      return await desktop.Export(file.name || '用例脑图.md', text)
    } catch (err) {
      tab.message = `另存副本失败：${errorText(err)}`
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
      }
      break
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

async function closeDesktop() {
  if (quitting) return
  if (tabs.some(tab => tab.busy || tab.closing)) return alert('正在处理文件，请稍后再关闭。')
  quitting = document.body.inert = true
  try {
    await Promise.all(tabs.map(flush))
    const unsaved = tabs.filter(dirty)
    if (unsaved.length) {
      const list = unsaved.map(tab => `${label(tab)}：${tab.conflict ? '保存冲突' : tab.message || '未保存'}`)
      if (!confirm(`${list.join('\n')}\n放弃以上未保存的修改并退出？`)) return
    }
    await desktop.FinishClose()
  } catch (err) {
    alert(`退出失败：${errorText(err)}`)
  } finally {
    quitting = document.body.inert = false
  }
}

async function save() {
  const tab = active
  if (!tab || tab.busy || tab.closing) return
  if (!writable(tab)) return download()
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

$('reopen').onclick = desktop ? () => openDesktop(true) : load
$('reload').onclick = load
$('save').onclick = save
$('download').onclick = download
window.addEventListener('keydown', event => {
  if ($('manager').open) return
  if (quitting || !(event.ctrlKey || event.metaKey) || event.isComposing || event.shiftKey) return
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
  $('download').innerHTML = icon('download') + '另存副本'
  activate(null)
  window.runtime.EventsOn('desktop:files', openDocuments)
  window.runtime.EventsOn('desktop:close', closeDesktop)
  openDesktop(true)
} else {
  window.addEventListener('beforeunload', event => {
    if (!tabs.some(dirty)) return
    event.preventDefault()
    event.returnValue = true
  })
  load()
}
