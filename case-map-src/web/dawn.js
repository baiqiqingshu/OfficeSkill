/*
Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
DawnUI · Rapport / Filter Counts (2bfa5fd)，原生 DOM 适配
PolyForm Noncommercial 1.0.0: https://polyformproject.org/licenses/noncommercial/1.0.0
*/

export function statusChoices(select, view) {
  const group = document.createElement('div')
  group.id = 'statusChoices'
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', select.getAttribute('aria-label'))

  // 只标记当前视图，不修改查询或重建脑图；键盘与鼠标由最后一次操作接管。
  function preview(value) {
    if (value) view.dataset.statusPreview = value
    else delete view.dataset.statusPreview
  }

  const choices = Array.from(select.options, ({ value }, index) => {
    const button = document.createElement('button')
    const count = document.createElement('span')
    button.type = 'button'
    button.value = value
    button.append(value || '全部', count)
    button.onpointerenter = event => {
      if (event.pointerType !== 'touch') preview(value)
    }
    button.onpointerleave = button.onblur = () => preview('')
    button.onfocus = () => preview(value)
    button.onkeydown = event => {
      const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: choices.length - 1 }[event.key]
      if (next === undefined) return
      event.preventDefault()
      choices[(next + choices.length) % choices.length].button.focus()
    }
    button.onclick = () => {
      preview('')
      if (select.value === value) return
      select.value = value
      select.dispatchEvent(new Event('input', { bubbles: true }))
    }
    group.append(button)
    return { button, count }
  })
  select.hidden = true
  select.after(group)

  return ({ total, passed }) => {
    const counts = { '': total, 待验: total - passed, 通过: passed }
    for (const { button, count } of choices) {
      const value = String(counts[button.value])
      if (count.textContent !== value) count.textContent = value
      button.setAttribute('aria-pressed', String(button.value === select.value))
    }
  }
}

export function progressSummary(summary) {
  const bar = document.createElement('progress')
  bar.setAttribute('aria-hidden', 'true')
  const text = document.createTextNode('')
  summary.replaceChildren(bar, text)
  return ({ total, passed }) => {
    bar.max = total || 1
    bar.value = passed
    text.data = `通过 ${passed} / ${total} 用例 · ${Math.round(bar.position * 100)}%`
  }
}
