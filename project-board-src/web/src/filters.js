// 页面筛选器：枚举(单选/多选)、日期、日期区间、文本；供页面筛选栏与 filter-bar 控件共用
import { Select, MultiSelect, DatePicker, DateRangePicker } from './ui.js'
import { loadFilterOptions, state } from './store.js'
import { debounce } from './util.js'

export const FilterField = {
  name: 'FilterField',
  components: { Select, MultiSelect, DatePicker, DateRangePicker },
  props: { def: Object, modelValue: null },
  emits: ['change'],
  data() { return { loaded: null, loading: false, text: '' } },
  computed: {
    opts() { return (this.def.options && this.def.options.length) ? this.def.options.map(String) : (this.loaded || []) },
    kind() {
      const t = this.def.type
      if (t === 'date') return 'date'
      if (t === 'dateRange' || t === 'date-range') return 'range'
      if (t === 'text' || t === 'number') return 'text'
      if (!this.opts.length && !this.loading && !(this.def.dataset && this.def.field)) return 'text'
      return this.def.multiple ? 'multi' : (this.opts.length && this.opts.length <= 5 ? 'chips' : 'single')
    },
    arr() { const v = this.modelValue; return Array.isArray(v) ? v : (v ? [v] : []) },
    one() { const v = this.modelValue; return Array.isArray(v) ? (v[0] || '') : (v || '') }
  },
  watch: { modelValue: { immediate: true, handler(v) { if (this.kind === 'text') this.text = Array.isArray(v) ? v.join(',') : (v || '') } } },
  created() {
    this.emitText = debounce(v => this.$emit('change', v || undefined), 400)
    this.$watch(() => [
      state.optionVersion, state.datasetOptionVersions.get(this.def.dataset),
      this.def.dataset, this.def.field, this.def.options?.length
    ], async (_, __, onCleanup) => {
      let stale = false
      onCleanup(() => { stale = true })
      const def = this.def
      this.loading = !!(!def.options?.length && def.dataset && def.field)
      const list = this.loading ? await loadFilterOptions(def) : null
      if (!stale) {
        this.loaded = list
        this.loading = false
      }
    }, { immediate: true })
  },
  methods: {
    chip(o) { this.$emit('change', this.one === o ? undefined : o) },
    onRange(r) { this.$emit('change', r && r.length === 2 ? r : undefined) },
    onMulti(v) { this.$emit('change', v && v.length ? v : undefined) },
    onSingle(v) { this.$emit('change', v || undefined) },
    onText(e) { this.text = e.target.value; this.emitText(this.text) }
  },
  template: `
  <DatePicker v-if="kind==='date'" size="sm" :modelValue="one" @update:modelValue="v=>$emit('change', v||undefined)" />
  <DateRangePicker v-else-if="kind==='range'" size="sm" :modelValue="arr" @update:modelValue="onRange" />
  <MultiSelect v-else-if="kind==='multi'" size="sm" :options="opts" :modelValue="arr" placeholder="全部" @update:modelValue="onMulti" />
  <span v-else-if="kind==='chips'" class="fb-chip-row">
    <button class="fb-chip" :class="{on: !one}" @click="$emit('change', undefined)">全部</button>
    <button v-for="o in opts" :key="o" class="fb-chip" :class="{on: one===o}" @click="chip(o)">{{ o }}</button>
  </span>
  <Select v-else-if="kind==='single'" size="sm" :options="opts" empty-label="全部" :modelValue="one" @update:modelValue="onSingle" />
  <input v-else class="fb-input small" type="text" :value="text" placeholder="输入后自动筛选" @input="onText" />`
}
