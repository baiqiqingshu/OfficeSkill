import { showDetail } from '/detail.js'
import { batch, validateSVG } from '/export.js'

const $ = id => document.getElementById(id)
const grid = $('grid')
const panel = $('detail')
const nav = $('categories')
const drawer = matchMedia('(max-width: 960px)')
const compact = matchMedia('(max-width: 700px)')
const svgURL = id => `/api/svg?id=${encodeURIComponent(id)}`
const number = new Intl.NumberFormat('zh-CN')
const favoriteKey = 'icon-library.favorites.v1'
const favorites = new Set()
const selection = new Map()
const pageSize = 72
let current, active, aliases, request, toastTimer
let results = []
let multi = false
let downloading = false

function notify(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3000)
}

try {
  const stored = JSON.parse(localStorage.getItem(favoriteKey))
  if (Array.isArray(stored)) stored.forEach(id => favorites.add(id))
} catch {
  notify('无法读取收藏，将仅在本次使用中保留')
}

const popular = `kubernetes docker nginx python java javascript typescript react
vuejs nodejs mysql postgresql redis mongodb linux ubuntu git github gitlab
vscode go rust php swift kotlin springboot fastapi dotnetcore cplusplus
html5 css3 angular vitejs tailwindcss flutter figma android apple windows11
azure googlecloud amazonwebservices cloudflare jenkins terraform helm
grafana prometheus elasticsearch apachekafka rabbitmq sqlite oracle`
  .split(/\s+/).map(name => `devicon:${name}`)
const ranks = new Map(popular.map((id, index) => [id, index]))
const rank = icon => ranks.get(icon.id) ??
  (icon.collection === 'devicon' ? (icon.name.includes('-') ? 300 : 100) : 200)

// 用途由词表和现有别名共同定义，一个图标可出现在多个用途里。
const star = 'M12 2l3.1 6.3 7 .99-5.1 4.95 1.2 7L12 18l-6.2 3.24 1.2-7-5.1-4.95 7-.99z'
const groups = [
  ['编程语言', 'M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
    '编程语言 dart scala clojure fsharp lua julia matlab ruby zig perl haskell r elixir bash powershell groovy solidity erlang fortran awk cobol ocaml prolog'],
  ['框架与组件', 'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
    '前端 后端 springboot nextjs nuxtjs flutter svelte flask djangorest express laravel dotnetcore bootstrap tailwindcss jquery sass redux vitejs webpack nestjs materialui astro electron'],
  ['数据库', 'M3 6a9 4 0 1 0 18 0A9 4 0 1 0 3 6v12a9 4 0 1 0 18 0V6M3 12a9 4 0 1 0 18 0',
    '数据库 缓存 存储 消息队列 oracle mariadb duckdb clickhouse cassandra couchdb neo4j dynamodb elasticsearch firebase apachehive influxdb cockroachdb supabase snowflake memcached dbeaver mysqlworkbench sql'],
  ['部署与运维', 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
    '部署 运维 容器 镜像 流水线 监控 日志 告警 云服务 服务器 helm rancher k3s containerd argocd terraform vagrant openshift nomad circle portainer openstack vercel netlify heroku sentry datadog zabbix'],
  ['网络与安全', 'M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M5 16v-4h14v4',
    '网络 防火墙 网关 负载均衡 反向代理 安全 证书 cloudflare apache haproxy ssh wireguard wireshark vpn tailscale envoy globe cable lock fingerprint shield key link satellite bluetooth radio signal'],
  ['操作系统', 'M2 4h20v13H2zM8 21h8M12 17v4',
    '操作系统 windows unix archlinux redhat debian centos fedora freebsd opensuse gentoo linuxmint nixos kalilinux rockylinux almaLinux chrome'],
  ['开发工具', 'M3 4h18v16H3zM7 8l4 4-4 4m6 0h4',
    '编辑器 软件 浏览器 版本控制 终端 cursor zed eclipse jetbrains pycharm webstorm xcode visualstudio androidstudio postman swagger insomnia jira npm yarn pnpm maven gradle uv babel eslint code bug'],
  ['人工智能', 'M5 7h14v12H5zM12 7V3h-2M2 11v4m20-4v4M9 12v2m6-2v2',
    'claude claudecode codex deepseek gemini ollama qwen xai cohere groq azureopenai huggingface tensorflow pytorch keras numpy scipy scikitlearn jupyter anaconda pandas opencv githubcopilot brain bot sparkles'],
  ['界面与交互', 'M3 3h18v18H3zM3 9h18M9 9v12',
    '设置 搜索 首页 用户 文件 下载 上传 arrow chevron menu panel layout mouse pointer square circle heart star mail plus minus check x calendar trash pencil eye image clipboard copy play pause send bookmark share']
]

function glyph(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const shape = document.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  shape.setAttribute('d', path)
  svg.append(shape)
  return svg
}

function setupNav(icons) {
  function section(label) {
    const title = document.createElement('h2')
    title.textContent = label
    nav.append(title)
  }
  function category(label, path, items) {
    const button = document.createElement('button')
    const count = document.createElement('small')
    count.textContent = number.format(items.length)
    button.append(glyph(path), label, count)
    nav.append(button)
    button.onclick = () => {
      current?.button.removeAttribute('aria-current')
      current = { button, items, label }
      button.setAttribute('aria-current', 'page')
      $('heading').textContent = label
      $('search').value = ''
      hideOverlay()
      filter()
    }
    return { button, count }
  }
  const all = category('全部图标', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z', icons)
  const saved = category('我的收藏', star, icons)
  saved.count.id = 'favorite-count'
  saved.count.textContent = number.format(favorites.size)
  section('按用途')
  for (const [label, path, words] of groups) {
    const terms = new Set(words.toLowerCase().split(' ').flatMap(word => aliases.get(word) ?? [word]))
    category(label, path, icons.filter(({ name }) => terms.has(name) || terms.has(name.split('-')[0])))
  }
  section('图标集')
  category('Devicon', 'M12 2 3 5v7q1 6 9 10 8-4 9-10V5zM10 9l-3 3 3 3m4-6 3 3-3 3', icons.filter(i => i.collection === 'devicon'))
  category('Lucide', 'M21 12a9 9 0 1 1-9-9m3 1 5 5m-8 3 8-8', icons.filter(i => i.collection === 'lucide'))
  all.button.click()
}

function filter() {
  if (!current) return
  const query = $('search').value.trim().toLowerCase()
  const terms = !query ? [] : aliases.has(query) ? [query] : query.split(/\s+/)
  const saved = current.label === '我的收藏'
  results = current.items.filter(icon => {
    if (saved && !favorites.has(icon.id)) return false
    return terms.every(term => icon.id.includes(term) ||
      aliases.get(term)?.some(name => icon.name === name || icon.name.startsWith(`${name}-`)))
  })
  const exact = new Set([query, ...(aliases.get(query) ?? [])])
  const byName = $('sort').value === 'alpha'
  results.sort((a, b) =>
    (byName ? 0 : exact.has(b.name) - exact.has(a.name) || rank(a) - rank(b)) ||
    a.name.localeCompare(b.name))
  $('count').textContent = number.format(results.length)
  $('status').hidden = results.length > 0
  $('status').textContent = saved && !query ? '点击图标右上角的星标，添加到我的收藏' : '没有匹配的图标，请尝试其他关键词'
  $('results').scrollTop = 0
  grid.replaceChildren()
  loadMore()
}

function favoriteButton(button, icon) {
  const saved = favorites.has(icon.id)
  button.setAttribute('aria-pressed', saved)
  button.title = `${saved ? '取消收藏' : '收藏'} ${icon.name}`
  button.setAttribute('aria-label', button.title)
}

function card(icon) {
  const tile = document.createElement('div')
  tile.className = 'studio-card'
  tile.dataset.id = icon.id
  const button = document.createElement('button')
  button.className = 'studio-icon'
  button.title = icon.id
  const image = new Image()
  image.alt = ''
  image.loading = 'lazy'
  image.src = svgURL(icon.id)
  const name = document.createElement('span')
  name.textContent = icon.name
  const check = glyph('M5 12l5 5 9-10')
  check.classList.add('studio-check')
  button.append(image, name, check)
  button.onclick = () => {
    if (!multi) return inspect(icon)
    if (selection.has(icon.id)) selection.delete(icon.id)
    else selection.set(icon.id, icon)
    refreshSelection()
  }
  const save = document.createElement('button')
  save.className = 'studio-star'
  save.append(glyph(star))
  favoriteButton(save, icon)
  save.onclick = () => {
    if (favorites.has(icon.id)) favorites.delete(icon.id)
    else favorites.add(icon.id)
    try {
      localStorage.setItem(favoriteKey, JSON.stringify([...favorites]))
    } catch {
      notify('收藏仅在本次使用中保留')
    }
    $('favorite-count').textContent = number.format(favorites.size)
    favoriteButton(save, icon)
    if (current.label === '我的收藏') filter()
  }
  tile.append(button, save)
  return tile
}

function loadMore() {
  const offset = grid.childElementCount
  grid.append(...results.slice(offset, offset + pageSize).map(card))
  $('more').hidden = grid.childElementCount >= results.length
  refreshSelection()
}

function refreshSelection() {
  for (const tile of grid.children) {
    const id = tile.dataset.id
    const selected = multi ? selection.has(id) : active === id
    tile.classList.toggle('active', selected)
    tile.firstElementChild.setAttribute('aria-pressed', selected)
  }
  grid.classList.toggle('multi', multi)
  $('batch').hidden = !multi
  $('multi').setAttribute('aria-pressed', multi)
  $('multi').title = multi ? '取消批选' : '批量选择'
  $('multi').setAttribute('aria-label', $('multi').title)
  $('multi').querySelector('span').textContent = $('multi').title
  $('selected').textContent = `已选 ${selection.size}`
  $('download').disabled = downloading || !selection.size
  $('download').textContent = downloading ? '打包中…' : '下载 ZIP'
}

function hideOverlay() {
  panel.classList.remove('open')
  nav.classList.remove('open')
  $('shade').hidden = true
  $('library').inert = false
  document.querySelector('.studio-bar').inert = false
  nav.inert = false
}

function openOverlay(target) {
  hideOverlay()
  target.classList.add('open')
  $('shade').hidden = false
  $('library').inert = true
  document.querySelector('.studio-bar').inert = true
  nav.inert = target !== nav
  if (target === nav) nav.querySelector('[aria-current]')?.focus()
  else panel.focus()
}

async function inspect(icon, file) {
  request?.abort()
  const next = new AbortController()
  request = next
  try {
    let svg
    if (file) {
      svg = validateSVG(await file.text())
    } else {
      const response = await fetch(svgURL(icon.id), { signal: next.signal })
      if (!response.ok) throw new Error()
      svg = await response.text()
    }
    if (next.signal.aborted) return
    showDetail(icon, svg, hideOverlay, notify)
    panel.scrollTop = 0
    active = icon.id
    refreshSelection()
    if (drawer.matches) openOverlay(panel)
  } catch (error) {
    if (!next.signal.aborted) notify(file ? `导入失败：${error.message}` : '无法加载图标详情，请重试')
  }
}

$('menu').onclick = () => openOverlay(nav)
$('shade').onclick = hideOverlay
drawer.onchange = () => {
  hideOverlay()
  if (!drawer.matches && !active && results.length) inspect(results[0])
}
compact.onchange = hideOverlay
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('shade').hidden) hideOverlay()
  if (event.key === '/' && $('shade').hidden && !event.ctrlKey && !event.metaKey &&
      !event.target.closest('input,textarea,select,[contenteditable]')) {
    event.preventDefault()
    $('search').select()
  }
})
$('more').onclick = loadMore
$('search').oninput = filter
$('sort').onchange = filter
$('import').onclick = () => $('source').click()
$('source').onchange = event => {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  if (file.size > 5 * 1024 * 1024) return notify('请导入不超过 5 MB 的 SVG 文件')
  inspect({ id: `local:${file.name}`, name: file.name, collection: 'local' }, file)
}
$('multi').onclick = () => {
  multi = !multi
  selection.clear()
  refreshSelection()
}
$('clear').onclick = () => {
  selection.clear()
  refreshSelection()
}
$('format').onchange = () => {
  const ico = $('format').value === 'ico'
  const sizes = ico ? [32, 64, 128, 256] : [16, 24, 32, 48, 64, 128, 256, 512, 1024]
  $('size').replaceChildren(...sizes.map(n => new Option(`${n} px`, n)))
  $('size').value = ico ? '256' : '512'
}
$('format').onchange()
$('download').onclick = async () => {
  downloading = true
  refreshSelection()
  try {
    await batch([...selection.values()], $('format').value, Number($('size').value))
    notify('ZIP 已生成，正在下载')
  } catch (error) {
    notify(`打包失败：${error.message}`)
  } finally {
    downloading = false
    refreshSelection()
  }
}

async function init() {
  try {
    const response = await fetch('/api/catalog')
    if (!response.ok) throw new Error()
    const data = await response.json()
    aliases = new Map(Object.entries(data.aliases))
    setupNav(data.icons)
    if (!drawer.matches && results.length) inspect(results[0])
  } catch {
    $('status').hidden = false
    $('status').textContent = '无法读取图标库，请检查本机服务后刷新页面'
  }
}
init()
