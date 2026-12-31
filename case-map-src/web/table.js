import { parseTags } from './model.js'

// 原生窗口关闭和外部打开文件不一定触发 blur，只提交仍在当前视图中的编辑器。
const commits = new WeakMap()
export function commitInline(container) {
  const commit = commits.get(container.querySelector('.cv-editor'))
  return !commit || commit()
}

function read(node, key, label) {
  if (key === 'fields') return Object.hasOwn(node.fields, label) ? node.fields[label] : ''
  if (key === 'tags') return node.tags.map(tag => `#${tag}`).join(' ')
  return node[key]
}

function patch(node, key, label, value) {
  if (key === 'fields') return { fields: { ...node.fields, [label]: value } }
  if (key === 'tags') return { tags: parseTags(value) }
  if (key === 'title' && !value.trim()) throw new Error('请填写标题')
  if (key === 'level') {
    value = value.trim().toUpperCase()
    if (value && !/^L(?:\d+|X)$/.test(value)) throw new Error('请填 L 加数字、LX 或留空')
  }
  return { [key]: value }
}

function findButton(container, id, action) {
  const row = container.querySelector(`.cv-item[data-id="${CSS.escape(id)}"]`)
  return row?.querySelector(`button[data-action="${action}"]`)
}

export function editable(button, node, key, label, onEdit, container, { select, map = false } = {}) {
  button.type = 'button'
  if (!map) button.classList.add('cv-editable')
  button.dataset.action ??= `edit-${button.closest('td').cellIndex}`
  button.title = map || key === 'fields' ? `双击或按 F2 编辑${label}` :
    select ? '单击选中，再次单击或按 F2 编辑标题' : `编辑${label}（F2）`
  button.setAttribute('aria-label', `${label}：${read(node, key, label) || '空'}，按 F2 编辑`)
  button.onclick = event => {
    if (event.target.closest('a')) return
    if (map || (select && event.detail === 1)) select(node.id)
    else start()
  }
  button.ondblclick = event => {
    if (!event.target.closest('a')) start()
  }
  button.onkeydown = event => {
    if (event.key !== 'F2' || event.isComposing) return
    event.preventDefault()
    start()
  }
  return start

  function start() {
    if (!button.isConnected || (map && select(node.id) === false)) return
    const row = button.closest('.cv-item')
    const view = row.closest('.cm-view')
    const value = read(node, key, label)
    const multiline = key === 'description' || key === 'fields'
    const enterNewline = !map && (key === 'description' || (key === 'fields' && /[\r\n]/.test(value)))
    const box = document.createElement('div')
    box.className = 'cv-editor'
    const input = document.createElement(multiline ? 'textarea' : 'input')
    input.value = value
    // textarea 会将 CRLF 规范为 LF，以控件初值判断是否修改。
    const original = input.value
    input.setAttribute('aria-label', label)
    if (multiline) {
      input.cols = 1
      input.rows = Math.min(10, Math.max(3, original.split('\n').length))
      input.title = input.placeholder = enterNewline
        ? 'Enter 换行，Ctrl + Enter 提交' : 'Enter 提交，Shift + Enter 换行'
    } else input.size = 1
    if (key === 'level') input.placeholder = 'L0 / L1 / LX'
    if (key === 'tags') input.placeholder = '#标签 #标签'
    const error = document.createElement('small')
    error.setAttribute('role', 'alert')
    box.append(input, error)
    const draggable = row.draggable
    row.draggable = false
    button.replaceWith(box)
    input.focus()
    input.select()

    function validate() {
      try {
        const update = patch(node, key, label, input.value)
        error.textContent = ''
        input.removeAttribute('aria-invalid')
        return update
      } catch (err) {
        input.setAttribute('aria-invalid', 'true')
        error.textContent = err.message
      }
    }
    function finish(save, focus = false, explicit = false) {
      let update
      if (save && input.value !== original) {
        update = validate()
        if (!update && (focus || explicit)) return false
      }
      input.onblur = null
      view.removeEventListener('mousedown', keepFocus)
      view.removeEventListener('click', handoff, true)
      row.draggable = draggable
      box.replaceWith(button)
      if (focus) button.focus({ preventScroll: true })
      if (update && onEdit(node.id, update) === false && explicit) return false
      return true
    }

    // 失焦提交会同步重绘。先保留焦点，提交后按节点和操作定位新按钮。
    function keepFocus(event) {
      if (event.target.closest('.cv-item button')) event.preventDefault()
    }
    function handoff(event) {
      const next = event.target.closest('.cv-item button')
      if (!next) return
      const id = next.closest('.cv-item').dataset.id
      finish(true)
      if (!next.isConnected) {
        event.stopPropagation()
        const target = findButton(container, id, next.dataset.action)
        target?.focus({ preventScroll: true })
        target?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: event.detail }))
      } else {
        next.focus({ preventScroll: true })
      }
    }
    view.addEventListener('mousedown', keepFocus)
    view.addEventListener('click', handoff, true)
    commits.set(box, () => finish(true, false, true))
    input.oninput = validate
    input.onblur = () => finish(true)
    input.onkeydown = event => {
      if (event.isComposing) return
      const mod = event.ctrlKey || event.metaKey
      if (event.key === 'Escape') {
        event.preventDefault()
        finish(false, true)
      } else if (event.key === 'Enter' && (!multiline || mod || (!enterNewline && !event.shiftKey))) {
        event.preventDefault()
        finish(true, true)
      } else if (mod && event.key.toLowerCase() === 's') {
        if (!finish(true, true)) {
          event.preventDefault()
          event.stopPropagation()
        }
      } else if (event.key === 'Tab' && !map) {
        const cells = [...view.querySelectorAll('.cv-editable,.cv-editor')]
        const next = cells[cells.indexOf(box) + (event.shiftKey ? -1 : 1)]
        if (!next) return
        event.preventDefault()
        const id = next.closest('tr').dataset.id
        if (finish(true, true)) findButton(container, id, next.dataset.action)?.focus()
      }
    }
  }
}
