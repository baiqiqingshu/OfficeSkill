import { Icon } from './icons.js'
import { resultOf, rowsOf, colKey, colTitle } from './options.js'
import { fmtValue, statusOf, STATUS_COLORS } from './util.js'
import { state } from './store.js'
import './multiTable.css'

const ops = { contains: '包含', notContains: '不包含', eq: '等于', ne: '不等于', gt: '大于', gte: '不小于', lt: '小于', lte: '不大于', empty: '为空', notEmpty: '不为空' }
const list = a => Array.isArray(a) ? a : []
const text = v => String(v ?? '').trim()
const field = c => typeof c === 'string' ? c : c?.field || c?.key
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const needsValue = op => op !== 'empty' && op !== 'notEmpty'
const sessions = new Map() // 同页的放大窗口与原表共享当前视图

function compare(a, b) {
  if (Number.isFinite(+a) && Number.isFinite(+b)) return +a - +b
  return collator.compare(a, b)
}

function matches(row, { field, op, value }) {
  const a = text(row[field]).toLowerCase(), b = text(value).toLowerCase()
  switch (op) {
    case 'empty': return !a
    case 'notEmpty': return !!a
    case 'eq': return a === b
    case 'ne': return a !== b
    case 'contains': return a.includes(b)
    case 'notContains': return !a.includes(b)
  }
  if (!a) return false
  const d = compare(a, b)
  return { gt: d > 0, gte: d >= 0, lt: d < 0, lte: d <= 0 }[op]
}

// 先建父链，再断环；不依赖输入顺序，也不递归遍历深树。
function forest(rows, tree, filters, sort) {
  const nodes = rows.map((row, index) => ({
    row, index, children: [], match: filters.every(f => matches(row, f)),
    id: tree ? text(row[tree.idField]) : ''
  }))
  if (tree) {
    const ids = new Map()
    for (const n of nodes) if (n.id) ids.set(n.id, ids.has(n.id) ? null : n)
    for (const n of nodes) {
      const pid = text(n.row[tree.parentField])
      if (!n.id) n.issue = '缺少编号'
      else if (!ids.get(n.id)) n.issue = '编号重复'
      else if (pid === n.id) n.issue = '父级指向自身'
      else if (pid && !ids.get(pid)) n.issue = ids.has(pid) ? '父级编号重复' : '当前数据未找到父级'
      else n.parent = ids.get(pid)
    }
    for (const start of nodes) {
      let n = start
      while (n && !n.visited) { n.visited = start; n = n.parent }
      if (n && n.visited === start) {
        n.issue = '父级循环，已断开'
        n.parent = null
      }
    }
  }
  // 命中子项时保留其祖先；仅在兄弟节点之间应用排序。
  for (const node of nodes) {
    if (!node.match) continue
    for (let n = node; n && !n.keep; n = n.parent) n.keep = true
  }
  const kept = nodes.filter(n => n.keep)
  if (sort.length) kept.sort((a, b) => {
    for (const { field, dir } of sort) {
      const x = text(a.row[field]), y = text(b.row[field])
      if (Boolean(x) !== Boolean(y)) return x ? -1 : 1
      const d = compare(x, y)
      if (d) return dir === 'desc' ? -d : d
    }
    return a.index - b.index
  })
  const roots = [], branches = []
  for (const n of kept) {
    if (!n.parent) roots.push(n)
    else {
      if (!n.parent.children.length) branches.push(n.parent.id)
      n.parent.children.push(n)
    }
  }
  return { roots, branches, count: kept.filter(n => n.match).length, issues: kept.filter(n => n.issue).length }
}

function normalize(raw, columns, initial) {
  const valid = k => columns.has(k)
  const views = [], ids = new Set()
  for (const v of list(raw?.views)) {
    if (!v || typeof v !== 'object') continue
    const id = text(v.id) || 'view-' + (views.length + 1)
    if (ids.has(id)) continue
    ids.add(id)
    const visible = [...new Set(list(v.columns).map(field).filter(valid))]
    views.push({
      id, name: text(v.name) || '视图 ' + (views.length + 1),
      columns: visible.length ? visible : [...initial],
      filters: list(v.filters).filter(f => valid(f?.field) && Object.hasOwn(ops, f.op))
        .map(f => ({ field: f.field, op: f.op, value: text(f.value) })),
      sort: list(v.sort).filter(s => valid(s?.field || s?.by))
        .map(s => ({ field: s.field || s.by, dir: s.dir === 'desc' ? 'desc' : 'asc' })),
      collapsed: list(v.collapsed).map(text), filteredCollapsed: list(v.filteredCollapsed).map(text)
    })
  }
  if (!views.length) views.push({ id: 'all', name: '全部记录', columns: [...initial], filters: [], sort: [], collapsed: [], filteredCollapsed: [] })
  return { views, active: ids.has(text(raw?.active)) ? text(raw.active) : views[0].id }
}

export function MultiTable(pillStatus) {
  return {
    name: 'MultiTable', components: { Icon },
    props: { widget: Object, data: Object, theme: String },
    data: () => ({ session: null, pane: '', draft: '', limit: 100, ops }),
    computed: {
      p() { return this.widget.props || {} },
      res() { return resultOf(this.data, 'main') },
      rows() { return rowsOf(this.res) },
      columns() {
        const defs = new Map(list(this.p.columns).map(c => [field(c), typeof c === 'object' ? c : {}]))
        const result = new Map()
        for (const c of list(this.res?.columns)) {
          const k = colKey(c), def = defs.get(k)
          if (!k || (k === '_rid' && !def)) continue
          result.set(k, { ...def, field: k, title: def?.title || colTitle(c), numeric: typeof this.rows[0]?.[k] === 'number' })
        }
        return result
      },
      initial() {
        const keys = list(this.p.columns).filter(c => !c?.hidden).map(field).filter(k => this.columns.has(k))
        return keys.length ? [...new Set(keys)] : [...this.columns.keys()]
      },
      tree() {
        const t = this.p.tree
        const keys = new Set(list(this.res?.columns).map(colKey))
        return t && t.idField !== t.parentField && keys.has(t.idField) && keys.has(t.parentField) ? t : null
      },
      scope() {
        if (!this.columns.size) return ''
        const q = this.widget.query || this.widget.queries?.main
        return 'fb:multiTable:1:' + JSON.stringify([state.board?.boardId, state.page?.id, this.widget.id, q?.dataset])
      },
      schema() { return JSON.stringify([this.scope, [...this.columns.keys()], this.p]) },
      model() { return this.session?.model },
      view() { return this.model?.views.find(v => v.id === this.model.active) },
      visible() { return this.view.columns.map(k => this.columns.get(k)).filter(Boolean) },
      label() { return this.tree && (this.view.columns.includes(this.tree.labelField) ? this.tree.labelField : this.view.columns[0]) },
      filters() { return (this.view?.filters || []).filter(f => !needsValue(f.op) || text(f.value)) },
      forest() { return forest(this.rows, this.tree, this.filters, this.view.sort) },
      foldKey() { return this.filters.length ? 'filteredCollapsed' : 'collapsed' },
      folded() { return new Set(this.view[this.foldKey]) },
      lines() {
        const out = [], stack = this.forest.roots.map(n => [n, 0]).reverse()
        while (stack.length) {
          const [n, depth] = stack.pop()
          out.push({ ...n, depth })
          if (!this.folded.has(n.id)) {
            for (let i = n.children.length - 1; i >= 0; i--) stack.push([n.children[i], depth + 1])
          }
        }
        return out
      },
      nameTaken() { return this.model.views.some(v => v.name === this.draft.trim() && (this.pane !== '重命名' || v !== this.view)) },
      sortMap() { return new Map(this.view.sort.map(s => [s.field, s.dir])) }
    },
    watch: {
      schema: { immediate: true, handler() {
        this.release()
        if (!this.scope) return
        const key = this.scope, signature = JSON.stringify(this.p)
        let session = sessions.get(this.schema)
        if (!session) {
          let saved, failed = false
          try { saved = JSON.parse(localStorage.getItem(key)) } catch { failed = true }
          const raw = saved?.signature === signature ? saved : { views: this.p.views, active: this.p.defaultView }
          session = { key, signature, schema: this.schema, model: normalize(raw, this.columns, this.initial), failed, refs: 0 }
          sessions.set(this.schema, session)
        }
        session.refs++
        this.session = session
        this.pane = ''
      } },
      model: { deep: true, handler(model, old) {
        if (!model || model !== old) return
        try {
          localStorage.setItem(this.session.key, JSON.stringify({ ...model, signature: this.session.signature }))
          this.session.failed = false
        } catch { this.session.failed = true }
      } },
      'model.active'() { this.pane = ''; this.top() },
      filters: { deep: true, handler() { if (this.view) this.top() } }
    },
    beforeUnmount() { this.release() },
    methods: {
      needsValue, pillStatus, textValue: text,
      release() {
        if (this.session && !--this.session.refs) sessions.delete(this.session.schema)
        this.session = null
      },
      top() { this.limit = 100; if (this.$refs.body) this.$refs.body.scrollTop = 0 },
      open(name) {
        this.pane = this.pane === name ? '' : name
        this.draft = name === '重命名' ? this.view.name : ''
        this.$nextTick(() => this.$refs.name?.focus())
      },
      saveName() {
        const name = this.draft.trim()
        if (!name || this.nameTaken) return
        if (this.pane === '重命名') this.view.name = name
        else {
          const id = 'local-' + Date.now()
          this.model.views.push({ ...JSON.parse(JSON.stringify(this.view)), name, id })
          this.model.active = id
        }
        this.pane = ''
      },
      remove() {
        this.model.views = this.model.views.filter(v => v !== this.view)
        this.model.active = this.model.views[0].id
        this.pane = ''
      },
      move(i, delta) {
        const a = this.view.columns
        a.splice(i + delta, 0, a.splice(i, 1)[0])
      },
      order(k) {
        const dir = this.sortMap.get(k)
        this.view.sort = dir === 'desc' ? [] : [{ field: k, dir: dir ? 'desc' : 'asc' }]
        this.top()
      },
      toggle(id) {
        if (this.folded.has(id)) this.view[this.foldKey] = this.view[this.foldKey].filter(k => k !== id)
        else this.view[this.foldKey].push(id)
      },
      display(c, v) {
        if (v == null || v === '') return '—'
        return c.format === 'string' ? String(v) : fmtValue(v, c.format, { decimals: c.decimals })
      },
      color(c, v) { return STATUS_COLORS[statusOf(v, c.thresholds)] }
    },
    template: `
    <section v-if="view" class="fb-inline-edit mt-board fb-scroll" @keydown.esc="pane=''">
      <div class="mt-tools fb-scroll">
        <select class="fb-select small" aria-label="切换视图" v-model="model.active">
          <option v-for="v in model.views" :key="v.id" :value="v.id">{{ v.name }}</option>
        </select>
        <button class="fb-btn small" @click="open('新建视图')"><Icon name="plus" :size="13"/>新建视图</button>
        <button class="fb-btn small" @click="open('重命名')">管理</button>
        <button class="fb-btn small" v-for="(n,k) in {列设置:view.columns.length,筛选:filters.length,排序:view.sort.length}" :key="k"
          :aria-pressed="pane===k" @click="open(k)">{{ k }} <b v-if="n">{{ n }}</b></button>
        <template v-if="tree && forest.branches.length">
          <button class="fb-btn small" @click="view[foldKey]=[]" :disabled="!folded.size">全部展开</button>
          <button class="fb-btn small" @click="view[foldKey]=[...forest.branches]">全部折叠</button>
        </template>
        <span class="mt-count">{{ forest.count }} / {{ rows.length }} 条</span>
      </div>
      <div v-if="pane" class="mt-pane fb-scroll">
        <template v-if="pane==='列设置'">
          <div class="mt-line" v-for="(k,i) in [...view.columns,...[...columns.keys()].filter(k=>!view.columns.includes(k))]" :key="k">
            <label><input type="checkbox" v-model="view.columns" :value="k" :disabled="view.columns.length===1 && i===0"> {{ columns.get(k).title }}</label>
            <template v-if="i<view.columns.length">
              <button class="fb-iconbtn small" :disabled="!i" @click="move(i,-1)" aria-label="上移列"><Icon name="arrow-up" :size="14"/></button>
              <button class="fb-iconbtn small" :disabled="i===view.columns.length-1" @click="move(i,1)" aria-label="下移列"><Icon name="arrow-down" :size="14"/></button>
            </template>
          </div>
        </template>
        <template v-else-if="pane==='筛选' || pane==='排序'">
          <div class="mt-line" v-for="(r,i) in (pane==='筛选'?view.filters:view.sort)" :key="i" @input="pane==='筛选' && (view.filteredCollapsed=[])">
            <span>{{ pane==='筛选'?(i?'且':'当'):i+1 }}</span>
            <select class="fb-select small" aria-label="字段" v-model="r.field">
              <option v-for="c in columns.values()" :key="c.field" :value="c.field" :disabled="pane==='排序' && r.field!==c.field && sortMap.has(c.field)">{{ c.title }}</option>
            </select>
            <template v-if="pane==='筛选'">
              <select class="fb-select small" aria-label="条件" v-model="r.op"><option v-for="(v,k) in ops" :value="k">{{ v }}</option></select>
              <input v-if="needsValue(r.op)" class="fb-input small" aria-label="筛选值" placeholder="输入筛选值" v-model="r.value">
            </template>
            <select v-else class="fb-select small" aria-label="方向" v-model="r.dir"><option value="asc">升序</option><option value="desc">降序</option></select>
            <button class="fb-iconbtn small danger" aria-label="移除规则" @click="(pane==='筛选'?view.filters:view.sort).splice(i,1)"><Icon name="trash" :size="14"/></button>
          </div>
          <button class="fb-btn small" v-if="pane==='筛选'" @click="view.filters.push({field:view.columns[0],op:'contains',value:''})">添加条件</button>
          <button class="fb-btn small" v-else :disabled="sortMap.size>=columns.size" @click="view.sort.push({field:[...columns.keys()].find(k=>!sortMap.has(k)),dir:'asc'})">添加排序</button>
        </template>
        <div class="mt-line" v-else-if="pane==='删除'">删除「{{ view.name }}」视图？
          <button class="fb-btn small" @click="remove">确认删除</button><button class="fb-btn small" @click="pane=''">取消</button>
        </div>
        <form v-else class="mt-line" @submit.prevent="saveName">
          <span>{{ pane==='重命名'?'视图名称':'复制当前视图为' }}</span>
          <input ref="name" class="fb-input small" aria-label="视图名称" v-model="draft" maxlength="40" placeholder="输入名称">
          <button class="fb-btn small primary" :disabled="!draft.trim()||nameTaken">{{ pane==='重命名'?'保存':'新建' }}</button>
          <span v-if="nameTaken">名称已使用</span>
          <button type="button" v-if="pane==='重命名'" class="fb-btn small" :disabled="model.views.length===1" @click="pane='删除'">删除视图</button>
        </form>
      </div>
      <div class="mt-note" role="status" v-if="session.failed || forest.issues || (p.tree && !tree) || res.meta?.total>rows.length">
        <span v-if="session.failed">浏览器存储不可用，视图仅在本次查看时有效。</span>
        <span v-if="p.tree && !tree">请检查编号列和父级列，当前按平铺显示。</span>
        <span v-if="forest.issues">{{ forest.issues }} 条层级异常，已置于顶层。</span>
        <span v-if="res.meta?.total>rows.length">共 {{ res.meta.total }} 条，仅对本次读取的 {{ rows.length }} 条应用视图。</span>
      </div>
      <div class="fb-table-wrap" ref="body">
        <table class="fb-table compact">
          <thead><tr><th v-for="c in visible" :key="c.field" :style="{minWidth:(Number(c.width)||90)+'px'}" :class="{num:c.numeric&&label!==c.field}">
            <button class="mt-head" @click="order(c.field)">{{ c.title }}<Icon v-if="sortMap.has(c.field)" :name="sortMap.get(c.field)==='asc'?'arrow-up':'arrow-down'" :size="13"/></button>
          </th></tr></thead>
          <tbody><tr v-for="n in lines.slice(0,limit)" :key="n.index" :class="{'mt-context':!n.match}">
            <td v-for="c in visible" :key="c.field" :class="{num:c.numeric&&label!==c.field}" :title="textValue(n.row[c.field])">
              <span class="mt-indent" v-if="c.field===label" :style="{paddingLeft:Math.min(18,n.depth)*16+'px'}">
                <button v-if="n.children.length" class="fb-iconbtn small" :aria-expanded="!folded.has(n.id)" :aria-label="folded.has(n.id)?'展开子项':'折叠子项'" @click="toggle(n.id)">
                  <Icon :name="folded.has(n.id)?'chevron-right':'chevron-down'" :size="14"/>
                </button><span v-else style="width:24px"></span>
                <span v-if="n.issue" class="fb-tag warn">{{ n.issue }}</span>
              </span>
              <span v-if="(c.pill||c.statusMap)&&textValue(n.row[c.field])" class="fb-tag dot" :class="pillStatus(n.row[c.field],c.statusMap)">{{ n.row[c.field] }}</span>
              <span v-else :style="{color:color(c,n.row[c.field])}">{{ display(c,n.row[c.field]) }}</span>
            </td>
          </tr></tbody>
        </table>
        <div v-if="!lines.length" class="mt-empty">{{ rows.length?'没有符合筛选条件的记录':'暂无数据' }}
          <button v-if="filters.length" class="fb-btn small" @click="view.filters=[]">清空筛选</button>
        </div>
        <button v-if="lines.length>limit" class="fb-btn small" @click="limit+=100">加载更多（还剩 {{ lines.length-limit }} 行）</button>
      </div>
    </section>
    <div v-else class="fb-widget-state">{{ res?'没有可用列，请检查查询字段':'请绑定明细查询' }}</div>`
  }
}
