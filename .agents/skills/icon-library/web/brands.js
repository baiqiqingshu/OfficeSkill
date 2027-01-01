import { validateSVG, download } from '/export.js'

const format = 'icon-library-brands/1'
const svgBlob = svg => new Blob([svg], { type: 'image/svg+xml' })

function asset({ id, name, group, color, note = '', svg }) {
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id) ||
      typeof name !== 'string' || !name.trim() || name.length > 80 ||
      typeof group !== 'string' || !group.trim() || group.length > 60 ||
      typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) ||
      typeof note !== 'string' || note.length > 500) {
    throw new Error('请检查名称、分组、品牌色和授权备注')
  }
  return { id, name: name.trim(), group: group.trim(), color, note: note.trim(), svg: validateSVG(svg) }
}

// 所有写入和结果读取放在同一事务，提交成功后才更新页面。
function transact(write) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('icon-library-brands', 1)
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('assets', { keyPath: 'id' })
      store.createIndex('groupName', ['group', 'name'], { unique: true })
    }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('assets', write ? 'readwrite' : 'readonly')
      db.close()
      const store = tx.objectStore('assets')
      tx.onabort = () => reject(tx.error)
      try {
        write?.(store)
        const all = store.index('groupName').getAll()
        tx.oncomplete = () => resolve(all.result)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    }
  })
}

function preview(svg) {
  const image = new Image()
  image.alt = ''
  const url = URL.createObjectURL(svgBlob(svg))
  image.onload = image.onerror = () => URL.revokeObjectURL(url)
  image.src = url
  return image
}

function button(text, click, style = '') {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = style
  el.textContent = text
  el.onclick = click
  return el
}

export function mountBrands(host, add, notify) {
  const root = document.createElement('section')
  root.className = 'br-panel'
  root.innerHTML = `
    <div class="br-bar">
      <h2>品牌资产</h2>
      <button type="button" class="br-backup">备份 JSON</button>
      <button type="button" class="br-restore">恢复 JSON</button>
      <button type="button" class="br-import primary">导入 SVG</button>
      <input type="file" hidden accept=".svg,image/svg+xml" class="br-svg">
      <input type="file" hidden accept=".json,application/json" class="br-json">
    </div>
    <p class="br-hint">仅保存在当前浏览器、当前站点（含端口）的 IndexedDB，不上传。清除站点数据或退出无痕模式可能丢失资产，请定期备份。恢复时跳过相同 ID 或同组同名的资产。</p>
    <form hidden class="br-editor" autocomplete="off">
      <div class="br-preview"></div>
      <label>资产名称<input name="title" required maxlength="80"></label>
      <label>品牌分组<input name="group" required maxlength="60" placeholder="例如：企业标识"></label>
      <label>品牌色<input name="color" type="color" value="#2358df"></label>
      <label class="br-note">授权备注（选填）<input name="note" maxlength="500" placeholder="例如：仅限内部使用"></label>
      <div class="br-actions">
        <button type="button" class="br-cancel">取消</button>
        <button class="primary" type="submit">保存</button>
      </div>
    </form>
    <div class="br-bar">
      <input type="search" placeholder="搜索名称、分组、色值或备注" aria-label="搜索品牌资产">
      <span class="br-count" aria-live="polite"></span>
    </div>
    <div class="br-list"></div>`
  host.replaceChildren(root)
  const find = selector => root.querySelector(selector)
  const form = find('form')
  const fields = form.elements
  const list = find('.br-list')
  const search = find('[type=search]')
  const file = find('.br-svg')
  const json = find('.br-json')
  let items = []
  let draft
  let busy = false

  async function run(action) {
    if (busy) return
    busy = true
    root.inert = true
    try {
      await action()
    } catch (error) {
      if (error.name === 'ConstraintError') notify('该分组已有同名资产，请更换名称')
      else if (error instanceof DOMException || error instanceof ReferenceError) notify('本机读写失败，请检查浏览器存储权限和剩余空间')
      else if (error instanceof TypeError) notify('操作失败，请使用支持本机存储的新版浏览器并通过 localhost 访问')
      else notify(error.message)
    } finally {
      root.inert = false
      busy = false
    }
  }

  function edit(item) {
    draft = item
    form.hidden = !draft
    find('.br-preview').replaceChildren()
    if (!item) return
    find('.br-preview').append(preview(item.svg))
    fields.title.value = item.name
    fields.group.value = item.group
    fields.color.value = item.color
    fields.note.value = item.note
    form.scrollIntoView({ block: 'nearest' })
  }

  function remove(item) {
    if (!confirm(`确定从本机移除「${item.group} / ${item.name}」？`)) return
    run(async () => {
      items = await transact(store => store.delete(item.id))
      if (draft?.id === item.id) edit(null)
      render()
      notify('已移除资产')
    })
  }

  function card(item) {
    const row = document.createElement('article')
    row.className = 'br-row'
    row.innerHTML = `
      <div class="br-preview"></div>
      <div class="br-info"><strong></strong><div></div><small></small></div>
      <span class="br-color"><input type="color" disabled aria-label="品牌色"></span>
      <div class="br-actions"></div>`
    row.querySelector('.br-preview').append(preview(item.svg))
    row.querySelector('strong').textContent = item.name
    row.querySelector('.br-info div').textContent = item.group
    row.querySelector('small').textContent = item.note
    row.querySelector('input').value = item.color
    row.querySelector('.br-color').append(item.color.toUpperCase())
    const filename = item.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')
    row.querySelector('.br-actions').append(
      button('编辑', () => edit(item)),
      button('下载', () => download(svgBlob(item.svg), `${filename}.svg`)),
      button('移除', () => remove(item), 'br-remove'),
      button('加入对比', () => add({ name: item.name, svg: item.svg }), 'primary')
    )
    return row
  }

  function render() {
    const query = search.value.trim().toLowerCase()
    const matches = items.filter(({ name, group, note, color }) =>
      [name, group, note, color].some(value => value.toLowerCase().includes(query)))
    find('.br-count').textContent = `${matches.length} / ${items.length} 项`
    find('.br-backup').disabled = !items.length
    list.replaceChildren(...matches.map(card))
    if (!matches.length) {
      list.textContent = items.length ? '未找到匹配资产' : '导入已获授权的 SVG，建立本机品牌库'
    }
  }

  search.oninput = render
  find('.br-import').onclick = () => file.click()
  find('.br-cancel').onclick = () => edit(null)
  file.onchange = () => run(async () => {
    const source = file.files[0]
    file.value = ''
    if (!source) return
    if (source.size > 5 * 1024 * 1024) throw new Error('请导入不超过 5 MB 的 SVG 文件')
    const svg = validateSVG(await source.text())
    edit({ svg, name: source.name.replace(/\.svg$/i, '').slice(0, 80), group: '', color: '#2358df', note: '' })
  })

  form.onsubmit = event => {
    event.preventDefault()
    run(async () => {
      const item = asset({
        id: draft.id ?? crypto.randomUUID(), svg: draft.svg,
        name: fields.title.value, group: fields.group.value,
        color: fields.color.value, note: fields.note.value,
      })
      items = await transact(store => draft.id ? store.put(item) : store.add(item))
      edit(null)
      search.value = ''
      render()
      notify('品牌资产已保存')
    })
  }

  find('.br-backup').onclick = () => run(async () => {
    items = await transact()
    const backup = JSON.stringify({ format, items })
    download(new Blob([backup], { type: 'application/json' }), '品牌资产.json')
    render()
  })
  find('.br-restore').onclick = () => json.click()
  json.onchange = () => run(async () => {
    const source = json.files[0]
    json.value = ''
    if (!source) return
    let incoming
    try {
      const data = JSON.parse(await source.text())
      if (data.format !== format || !Array.isArray(data.items)) throw new Error()
      incoming = data.items.map(asset)
    } catch {
      throw new Error('备份格式或资产校验失败，未恢复任何记录')
    }
    let skipped = 0
    items = await transact(store => {
      for (const item of incoming) {
        store.add(item).onerror = event => {
          if (event.target.error.name !== 'ConstraintError') return
          event.preventDefault()
          skipped++
        }
      }
    })
    search.value = ''
    render()
    notify(`已恢复 ${incoming.length - skipped} 项，跳过冲突 ${skipped} 项`)
  })

  list.textContent = '正在读取本机资产…'
  run(async () => {
    try {
      items = await transact()
      render()
    } catch (error) {
      list.textContent = '无法读取本机资产，请允许浏览器使用 IndexedDB 后刷新页面'
      throw error
    }
  })
}
