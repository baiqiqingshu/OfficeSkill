import { FloatPanel } from './ui.js'
import { Icon } from './icons.js'
import './columnMenu.css'

const needsValue = op => op !== 'empty' && op !== 'notEmpty'

export const ColumnMenu = {
  components: { FloatPanel, Icon },
  props: { anchor: Object, column: Object, view: Object, ops: Object },
  emits: ['close', 'sort', 'filter', 'clear-filters'],
  data: () => ({ rules: [], editing: null }),
  computed: {
    choices() {
      const values = this.column.rules?.enum
      return Array.isArray(values) ? values.map(String) : []
    },
    direction() { return this.view.sort.find(s => s.field === this.column.field)?.dir },
    current() { return this.view.filters.filter(f => f.field === this.column.field) }
  },
  watch: {
    'column.field': {
      immediate: true,
      handler() {
        this.editing = null
        this.rules = this.current.map(f => ({ ...f }))
        if (!this.rules.length) this.add()
      }
    }
  },
  methods: {
    needsValue,
    add() {
      this.editing = null
      const op = this.choices.length || this.column.type === 'enum' ? 'eq' : 'contains'
      this.rules.push({ field: this.column.field, op, value: '' })
    },
    apply() {
      const rules = this.rules.filter(r => !needsValue(r.op) || String(r.value ?? '').trim())
      this.$emit('filter', rules.map(r => ({ ...r, value: needsValue(r.op) ? String(r.value).trim() : '' })))
    }
  },
  template: `
  <FloatPanel :anchor="anchor" panel-class="mt-column-menu" @close="$emit('close')">
    <div class="cm-row">
      <strong :title="column.title">{{ column.title }}</strong>
      <button class="fb-iconbtn small" aria-label="关闭" @click="$emit('close')"><Icon name="close" :size="14"/></button>
    </div>
    <div class="cm-row cm-sort">
      <button v-for="(label,dir) in {asc:'↑ 升序',desc:'↓ 降序'}" :key="dir" class="fb-btn small"
        :aria-pressed="direction===dir" @click="$emit('sort',dir)">{{ label }}</button>
      <button v-if="direction" class="fb-btn small text" @click="$emit('sort','')">取消本列</button>
    </div>
    <button v-if="view.sort.length || view.manual.length" class="fb-btn small text"
      @click="$emit('sort','reset')">清除全部排序（含手动）</button>
    <div class="cm-row cm-divider">
      <strong>筛选</strong>
      <button v-if="current.length" class="fb-btn small text" @click="$emit('filter',[])">清除本列</button>
      <button v-if="view.filters.length" class="fb-btn small text" @click="$emit('clear-filters')">清空全部筛选</button>
    </div>
    <div v-for="(r,i) in rules" :key="i">
      <div class="cm-row">
        <span class="fb-muted">{{ i ? '且' : '当' }}</span>
        <button class="fb-btn small" :aria-expanded="editing===r" @click="editing=editing===r?null:r">
          {{ ops[r.op] }}<Icon name="chevron-down" :size="12"/>
        </button>
        <input v-if="needsValue(r.op)" class="fb-input small" aria-label="筛选值" placeholder="输入筛选值"
          v-model="r.value" @focus="editing=null" @keydown.enter="!$event.isComposing && apply()">
        <button class="fb-iconbtn small danger" aria-label="移除条件" @click="editing=null; rules.splice(i,1)">
          <Icon name="trash" :size="14"/>
        </button>
      </div>
      <div v-if="editing===r" class="cm-options">
        <button v-for="(label,op) in ops" :key="op" class="fb-btn small text" :aria-pressed="r.op===op"
          @click="r.op=op; editing=null">{{ label }}</button>
      </div>
      <div v-else-if="choices.length && needsValue(r.op)" class="cm-options mc-choice-menu">
        <button v-for="value in choices" :key="value" class="mt-choice" :title="value"
          :data-tone="column.choiceColor?.(value)" :aria-pressed="r.value===value" @click="r.value=value">{{ value }}</button>
      </div>
    </div>
    <button class="fb-btn small text" @click="add">＋ 添加条件</button>
    <div class="cm-row cm-divider cm-footer">
      <button class="fb-btn small" @click="$emit('close')">取消</button>
      <button class="fb-btn small primary" @click="apply">应用筛选</button>
    </div>
  </FloatPanel>`
}
