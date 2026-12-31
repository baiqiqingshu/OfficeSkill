import { renderMarkdown, renderTags } from './rich.js'
import { editable } from './table.js'
import { applyAppearance } from './appearance.js'
import { fieldValue, toggleLabels } from './toggle.js'

const stylesheet = document.createElement('link')
stylesheet.rel = 'stylesheet'
stylesheet.href = new URL('./views.css', import.meta.url).href
document.head.append(stylesheet)

const activeViews = new WeakMap()
const paths = {
  root: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3M15 6h-3v12h3',
  case: 'M14 3H5v18h14V8Zm0 0v5h5M9 12h6m-6 4h4',
  folder: 'M3 7V5a1 1 0 0 1 1-1h6l3 3h7a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 2h18',
  pending: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  passed: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
  expand: 'M9 5l7 7-7 7',
  collapse: 'M5 9l7 7 7-7',
  addGroup: 'M3 9V5h7l3 3h8v5M3 9v10h9m6-5v8m-4-4h8',
  addCase: 'M12 20H4V4h16v8M8 9h8m-8 4h4m6 1v8m-4-4h8',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  fit: 'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5',
  note: 'M5 3h14v12l-6 6H5ZM13 21v-6h6M9 8h6m-6 4h3',
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}

function el(tag, cls, text) {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  if (text != null) element.textContent = text
  return element
}

function control(name, label, handler) {
  const button = el('button', 'cv-control')
  button.type = 'button'
  button.title = label
  button.setAttribute('aria-label', label)
  button.dataset.action = name
  button.append(icon(name))
  button.onclick = handler
  return button
}

export function renderView(container, {
  mode, root, selected, collapsed, viewState, onSelect, onToggle, onMove, onCheck, onAdd, onEdit,
}) {
  const previous = activeViews.get(container)
  previous?.cleanup()
  // 视口跟随标签；监听器与当前挂载的 DOM 一起释放。
  const state = viewState ?? previous?.state ?? {}
  const active = previous?.state === state && container.contains(document.activeElement)
    ? document.activeElement : null
  const focusId = active?.closest('[data-id]')?.dataset.id
  const map = mode === 'map'
  const columns = root.columns ?? []
  const visibleColumns = new Set(root.mapColumns)
  const mapColumns = columns.filter(column => visibleColumns.has(column))
  const view = el('div', `cm-view cv-${mode}`)
  if (map) applyAppearance(view, root.appearance)
  const items = new Map()
  const table = map ? null : el('table')
  const body = map ? el('div', 'cv-world') : table.createTBody()
  if (map) {
    view.append(body)
  } else {
    const header = table.createTHead().insertRow()
    for (const title of ['分组与用例', '验核', '级别', '标签', '描述', ...columns, '添加']) {
      const th = el('th', '', title)
      th.scope = 'col'
      header.append(th)
    }
    view.append(table)
  }

  function visit(node, parent, depth, branch) {
    const { id, title, children, description, checked } = node
    const group = node.type === 'group'
    const folded = collapsed.has(id)
    const item = el(map ? 'div' : 'tr', 'cv-item')
    item.dataset.id = id
    item.dataset.kind = depth === 0 ? 'root' : node.type
    item.draggable = depth > 0
    if (selected === id) item.setAttribute('aria-current', 'true')
    items.set(id, { item, parent, group })

    const line = el('div', 'cv-line')
    if (!map) line.style.setProperty('--cv-depth', depth)
    if (children.length) {
      const symbol = map ? (folded ? 'plus' : 'minus') : (folded ? 'expand' : 'collapse')
      const toggle = control(symbol, folded ? '展开' : '折叠', () => {
        if (map) state.anchor = { id, y: item.getBoundingClientRect().top }
        onToggle(id)
      })
      toggle.setAttribute('aria-expanded', String(!folded))
      toggle.dataset.action = 'toggle'
      if (map) {
        if (folded) item.classList.add('cv-folded')
        item.append(toggle)
      } else {
        line.append(toggle)
      }
    } else if (!map) {
      line.append(el('span', 'cv-space'))
    }
    let result
    if (group) {
      line.append(icon(depth ? 'folder' : 'root'))
      result = el('span', 'cv-type', depth ? '分组' : '根分组')
    } else {
      if (!map || !node.level) line.append(icon('case'))
      result = control(checked ? 'passed' : 'pending', checked ? '改为待验' : '标记通过', () => onCheck(id))
      result.dataset.action = 'check'
      result.setAttribute('aria-pressed', String(checked))
      result.classList.add(checked ? 'cv-passed' : 'cv-pending')
      result.append(checked ? '通过' : '待验')
    }
    const name = el('button', 'cv-title')
    renderMarkdown(name, title || '未命名')
    name.dataset.action = 'select'
    const rename = editable(name, node, 'title', '标题', onEdit, container, {
      map, select: (map || selected !== id) && onSelect,
    })
    item.onclick = event => {
      if (event.target.closest('button,.cv-editor,a')) return
      if (map) name.focus({ preventScroll: true })
      else if (event.detail === 2) return editCell(event.target)
      onSelect(id)
    }
    item.ondblclick = event => {
      if (event.target.closest('button,.cv-editor,a')) return
      if (map) rename()
      else editCell(event.target)
    }
    function editCell(target) {
      target.closest('td')?.querySelector('.cv-editable:not(.cv-switch)')?.click()
    }
    function fieldButton(column, index) {
      const value = fieldValue(root, node, column)
      if (map && !value.trim()) return null
      const button = el('button', map ? 'cv-field' : 'cv-cell-fields')
      button.dataset.action = `field-${index}`
      if (map) button.append(el('b', '', `${column}：`))
      if (value) button.append(value)
      const labels = toggleLabels(root, column)
      if (!labels) {
        editable(button, node, 'fields', column, onEdit, container, { map, select: onSelect })
        return button
      }
      const [off, on] = labels
      const next = value === on ? off : on
      button.type = 'button'
      button.classList.add('cv-switch')
      if (!map) button.classList.add('cv-editable')
      button.title = `单击切换为${next}`
      button.setAttribute('aria-label', `${column}：${value || '空'}，${button.title}`)
      button.setAttribute('aria-pressed', value === on ? 'true' : value === off ? 'false' : 'mixed')
      button.onclick = event => {
        event.stopPropagation()
        if (event.detail > 1) return
        onEdit(id, { fields: { ...node.fields, [column]: next } })
      }
      button.ondblclick = event => event.stopPropagation()
      button.onkeydown = event => {
        // 原生按钮负责 Enter / 空格激活，不触发节点快捷键。
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
      }
      return button
    }
    line.append(name)
    if (map && description) {
      const note = el('span', 'cv-note')
      note.setAttribute('role', 'img')
      note.setAttribute('aria-label', '含描述，选中后可在详情查看')
      note.append(icon('note'))
      line.append(note)
    }
    if (group && folded && children.length) line.append(el('span', 'cv-count', children.length))

    const tags = el('div', 'cv-tags')
    renderTags(tags, node.tags)
    const level = el('span', 'cv-level', node.level)
    if (node.level) level.dataset.level = node.level
    const actions = el('div', 'cv-actions')
    if (group) {
      actions.append(
        control('addGroup', '添加分组', () => onAdd(id, 'group')),
        control('addCase', '添加用例', () => onAdd(id, 'case')),
      )
    }
    if (map) {
      if (node.level) line.insertBefore(level, name)
      if (!group) line.append(result)
      else line.append(actions)
      item.append(line)
      if (node.tags.length) item.append(tags)
      if (mapColumns.length) {
        const badges = el('div', 'cv-fields')
        for (const [index, column] of mapColumns.entries()) {
          const badge = fieldButton(column, index)
          if (badge) badges.append(badge)
        }
        if (badges.childElementCount) item.append(badges)
      }
      branch.append(item)
    } else {
      item.insertCell().append(line)
      item.insertCell().append(result)
      function cell(key, label) {
        const button = el('button', `cv-cell-${key}`)
        item.insertCell().append(button)
        editable(button, node, key, label, onEdit, container)
        return button
      }
      if (group) item.insertCell()
      else cell('level', '级别').append(level)
      cell('tags', '标签').append(tags)
      renderMarkdown(cell('description', '描述'), description)
      for (const [index, column] of columns.entries()) {
        item.insertCell().append(fieldButton(column, index))
      }
      item.insertCell().append(actions)
      body.append(item)
    }
    if (folded || !children.length) return
    const list = map ? el('div', 'cv-children') : null
    if (map) branch.append(list)
    for (const child of children) {
      const next = map ? el('div', 'cv-branch') : null
      if (map) list.append(next)
      visit(child, id, depth + 1, next)
    }
  }

  visit(root, null, 0, body)
  container.replaceChildren(view)
  let cleanup, panBy
  if (map) {
    const canvas = setupCanvas(view, body, state, items)
    cleanup = canvas.cleanup
    panBy = canvas.panBy
  } else {
    const restore = () => view.scrollTo(state.left ?? 0, state.top ?? 0)
    restore()
    if (!stylesheet.sheet) stylesheet.addEventListener('load', restore, { once: true })
    view.onscroll = () => {
      state.left = view.scrollLeft
      state.top = view.scrollTop
    }
    cleanup = () => {
      stylesheet.removeEventListener('load', restore)
      if (view.clientHeight) view.onscroll()
      view.onscroll = null
    }
  }
  activeViews.set(container, { state, cleanup })
  bindDrag(view, items, onMove, panBy)
  if (focusId) {
    const row = items.get(focusId)?.item
    row?.querySelector(`[data-action="${active.dataset.action}"]`)?.focus({ preventScroll: true })
  }
}

function bindDrag(view, items, onMove, panBy) {
  let source, target, position
  function clearTarget() {
    if (target) delete target.dataset.drop
    target = null
  }
  function reset() {
    clearTarget()
    source?.classList.remove('cv-moving')
    source = null
  }
  function canDrop(item) {
    for (let key = item.dataset.id; key !== null; key = items.get(key).parent) {
      if (key === source.dataset.id) return false
    }
    return true
  }
  function findTarget({ target: hit, clientX: x, clientY: y }) {
    if (panBy) {
      // 边缘平移后，事件原先命中的元素可能已经移开。
      hit = view.ownerDocument.elementFromPoint(x, y)
      if (!view.contains(hit) || hit.closest('.cv-tools')) return
    }
    let item = hit.closest('[data-id]')
    let rect
    if (item) {
      if (!canDrop(item)) return
      rect = item.getBoundingClientRect()
    } else if (panBy) {
      // 用视口 CSS 像素量到卡片边缘的距离，不随脑图缩放改变吸附半径。
      let best = 50 ** 2
      for (const { item: candidate } of items.values()) {
        const box = candidate.getBoundingClientRect()
        const dx = Math.max(box.left - x, 0, x - box.right)
        const dy = Math.max(box.top - y, 0, y - box.bottom)
        const distance = dx * dx + dy * dy
        if (distance > best || !canDrop(candidate)) continue
        best = distance
        item = candidate
        rect = box
      }
    }
    if (!item) return
    const { group, parent } = items.get(item.dataset.id)
    const ratio = (y - rect.top) / rect.height
    const right = panBy && x >= rect.right && y >= rect.top && y <= rect.bottom
    const inside = parent === null || (group && (right || (ratio > .25 && ratio < .75)))
    return { item, position: inside ? 'inside' : ratio < .5 ? 'before' : 'after' }
  }
  view.ondragstart = event => {
    const item = event.target.closest('[data-id]')
    if (!item?.draggable) return event.preventDefault()
    source = item
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', source.dataset.id)
    source.classList.add('cv-moving')
  }
  view.ondragover = event => {
    if (!source || event.dataTransfer.types.includes('Files')) return
    clearTarget()
    if (panBy) {
      if (event.target.closest('.cv-tools')) return
      const bounds = view.getBoundingClientRect()
      const step = distance => Math.max(0, 32 - distance)
      panBy(step(event.clientX - bounds.left) - step(bounds.right - event.clientX),
        step(event.clientY - bounds.top) - step(bounds.bottom - event.clientY))
    }
    const drop = findTarget(event)
    if (!drop) return
    target = drop.item
    position = drop.position
    target.dataset.drop = position
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }
  view.ondragleave = event => {
    if (!view.contains(event.relatedTarget)) clearTarget()
  }
  view.ondragend = reset
  view.ondrop = event => {
    if (!source || event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    if (!target) return reset()
    if (panBy) {
      const drop = findTarget(event)
      if (drop?.item !== target || drop.position !== position) return reset()
    } else if (!target.contains(event.target)) return reset()
    const args = [source.dataset.id, target.dataset.id, position]
    reset()
    onMove(...args)
  }
}

function setupCanvas(view, world, state, items) {
  const tools = el('div', 'cv-tools')
  tools.setAttribute('role', 'group')
  tools.setAttribute('aria-label', '脑图缩放')
  const percent = el('button', 'cv-percent')
  percent.type = 'button'
  percent.title = '恢复原始大小'
  const less = control('minus', '缩小', () => zoom(state.camera.scale / 1.2))
  const more = control('plus', '放大', () => zoom(state.camera.scale * 1.2))
  percent.onclick = () => zoom(1)
  tools.append(less, percent, more, control('fit', '适应画布', () => fit(true)))
  view.append(tools)
  const min = .05, max = 2.5
  function draw() {
    const { x, y, scale } = state.camera
    world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
    percent.textContent = `${Math.round(scale * 100)}%`
    less.disabled = scale <= min
    more.disabled = scale >= max
  }
  function fit(all) {
    const w = view.clientWidth, h = view.clientHeight - 48
    const width = world.offsetWidth, height = world.offsetHeight
    if (!w || !width || !height || h <= 0) return
    // 窄屏首次展示优先可读性，显式适应画布仍按全图宽高缩放。
    const narrow = !all && w < 600
    const heightScale = Math.max(all ? min : .75, (h - 56) / height)
    const gutter = w < 600 ? 14 : 32
    const scale = Math.max(narrow ? .75 : min, Math.min(1, (w - gutter * 2) / width, heightScale))
    state.camera = {
      scale, x: Math.max(gutter, (w - width * scale) / 2),
      y: (h - height * scale) / 2,
    }
    if (narrow) {
      const root = world.firstElementChild
      const first = world.querySelector(':scope > .cv-children > .cv-branch > .cv-item')
      if (first) {
        // 首分支可能高于视口，向下移时给根节点下方的缩放工具留空。
        const rootLimit = h - gutter - (root.offsetTop + root.offsetHeight) * scale
        const firstTop = first.offsetParent.offsetTop + first.offsetTop
        state.camera.y = Math.max(state.camera.y, Math.min(rootLimit, gutter - firstTop * scale))
      }
    }
    draw()
  }
  function zoom(value, cx = view.clientWidth / 2, cy = view.clientHeight / 2) {
    const camera = state.camera
    const scale = Math.min(max, Math.max(min, value))
    camera.x = cx + (camera.x - cx) * scale / camera.scale
    camera.y = cy + (camera.y - cy) * scale / camera.scale
    camera.scale = scale
    draw()
  }
  function hasVisibleNode() {
    // 大树的外接矩形可能只在空白区域与视口相交，按实际节点判断。
    const bounds = view.getBoundingClientRect()
    for (const { item } of items.values()) {
      const rect = item.getBoundingClientRect()
      if (rect.right > bounds.left + 8 && rect.left < bounds.right - 8 &&
          rect.bottom > bounds.top + 8 && rect.top < bounds.bottom - 48) return true
    }
    return false
  }
  let contentWidth, contentHeight
  function initialize() {
    const width = view.clientWidth, height = view.clientHeight
    if (!stylesheet.sheet || !width || height <= 48 || !world.offsetWidth || !world.offsetHeight) return
    // 视口尺寸跨视图保存，内容尺寸仅用于跳过本次渲染重复的观察回调。
    const resized = width !== state.viewport?.width || height !== state.viewport?.height
    if (!resized && contentWidth === world.offsetWidth && contentHeight === world.offsetHeight) return
    contentWidth = world.offsetWidth
    contentHeight = world.offsetHeight
    if (resized || !state.camera) {
      state.viewport = { width, height }
      state.anchor = null
      fit(false)
      return
    }
    draw()
    if (state.anchor) {
      const anchor = items.get(state.anchor.id)
      if (anchor) state.camera.y += state.anchor.y - anchor.item.getBoundingClientRect().top
      state.anchor = null
      draw()
    }
    if (!hasVisibleNode()) fit(false)
  }
  initialize()
  function panBy(dx, dy) {
    if (!state.camera || (!dx && !dy)) return
    state.camera.x += dx
    state.camera.y += dy
    draw()
  }
  const observer = new ResizeObserver(initialize)
  observer.observe(view)
  observer.observe(world)
  stylesheet.addEventListener('load', initialize)
  function cleanup() {
    observer.disconnect()
    stylesheet.removeEventListener('load', initialize)
  }

  view.onwheel = event => {
    if (!state.camera || event.target.closest('.cv-editor')) return
    event.preventDefault()
    const bounds = view.getBoundingClientRect()
    const delta = event.deltaY * (event.deltaMode ? 16 : 1)
    zoom(state.camera.scale * Math.exp(-delta * .0015),
      event.clientX - bounds.left, event.clientY - bounds.top)
  }
  let pan, moved
  view.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return
    moved = false
    if (!state.camera || event.target.closest('.cv-tools,.cv-control,.cv-editor,.cv-field,a')) return
    const item = event.target.closest('.cv-item')
    if (item && item.dataset.kind !== 'root') return
    // 保留标题或根节点作为点击目标，超过抖动阈值才开始平移。
    const handle = event.target.closest('.cv-title') || item || view
    handle.setPointerCapture(event.pointerId)
    pan = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  view.onpointermove = event => {
    if (pan?.id !== event.pointerId) return
    const dx = event.clientX - pan.x, dy = event.clientY - pan.y
    if (!moved && Math.hypot(dx, dy) < 4) return
    moved = true
    view.classList.add('cv-panning')
    panBy(dx, dy)
    pan.x = event.clientX
    pan.y = event.clientY
  }
  view.onlostpointercapture = event => {
    if (pan?.id !== event.pointerId) return
    view.classList.remove('cv-panning')
    pan = null
  }
  view.addEventListener('click', event => {
    if (moved && event.detail) event.stopPropagation()
  }, true)
  view.addEventListener('dblclick', event => {
    if (moved) event.stopPropagation()
  }, true)
  return { cleanup, panBy }
}
