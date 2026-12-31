import { plainText } from './rich.js'
import { fieldValue } from './toggle.js'

export function newQuery() {
  return { search: '', verification: '', level: '', filters: new Map(), sort: '', descending: false }
}

const tags = node => node.tags.map(t => '#' + plainText(t)).join(' ')
const verification = node => node.type !== 'case' ? '' : node.checked ? '通过' : '待验'
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const keys = new Map([
  ['标题', node => plainText(node.title)],
  ['状态', verification],
  ['级别', node => node.level],
  ['标签', tags],
  ['描述', node => plainText(node.description)]
])
export const sortKeys = [...keys.keys()]
export const compare = collator.compare

// 只投影显示树；筛选不依赖折叠状态，排序不移动源文档中的节点。
export function project(root, query, table) {
  const { level, sort, descending } = query
  const search = query.search.trim().toLowerCase()
  const toggles = Object.keys(root.columnToggles ?? {})
  const field = (node, name) => fieldValue(root, node, name)
  const filters = Array.from(query.filters, ([key, value]) => [key, value.trim().toLowerCase()])
  const filtering = Boolean(search || query.verification || level || filters.length)
  const key = table && sort && (sort.startsWith(':') ? node => field(node, sort.slice(1)) : keys.get(sort))
  let matches = 0
  const counts = filtering ? { total: 0, passed: 0 } : null

  function matchOtherFilters(node) {
    if (level && (node.type !== 'case' || (node.level || '未设置') !== level)) return false
    if (!filters.every(([name, value]) => field(node, name).toLowerCase().includes(value))) return false
    // 保留未声明的旧字段搜索，并补上未写入 fields 的开关默认值。
    return !search || toggles.some(name => field(node, name).toLowerCase().includes(search))
      || [node.title, node.description, tags(node), node.level, verification(node),
      ...Object.values(node.fields), plainText(node.title), plainText(node.description)]
      .some(value => value.toLowerCase().includes(search))
  }

  function visit(node) {
    const children = node.children.map(visit).filter(Boolean)
    const eligible = matchOtherFilters(node)
    // 同一次投影中先统计其他条件下的候选用例，再应用当前状态。
    if (counts && eligible && node.type === 'case') {
      counts.total++
      if (node.checked) counts.passed++
    }
    if (eligible && (!query.verification || verification(node) === query.verification)) matches++
    else if (node !== root && !children.length) return null
    if (key && children.length > 1) {
      const values = new Map(children.map(child => [child, key(child)]))
      children.sort((a, b) => compare(values.get(a), values.get(b)) * (descending ? -1 : 1))
    }
    return { ...node, children }
  }
  return { root: filtering || key ? visit(root) : root, matches, filtering, counts }
}

function cell(value) {
  // 引号只能隔离分隔符，不能阻止电子表格执行公式。列名也按不可信数据处理。
  if (/^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠\t\r\n]/u.test(value)) value = "'" + value
  return `"${value.replaceAll('"', '""')}"`
}

export function toCSV(root) {
  const rows = []
  const write = values => rows.push(values.map(cell).join(','))
  write(['分组路径', ...sortKeys, ...root.columns])
  function visit(node, path) {
    if (node.type === 'case') {
      write([path.join(' / '), ...Array.from(keys.values(), value => value(node)),
        ...root.columns.map(name => fieldValue(root, node, name))])
    } else {
      path.push(plainText(node.title))
      node.children.forEach(child => visit(child, path))
      path.pop()
    }
  }
  visit(root, [])
  return '\uFEFF' + rows.join('\r\n') + '\r\n'
}
