const bar = document.querySelector('.bar')
const desktop = window.go?.main?.Desktop

function isBlank(event) {
  if (event.target === bar) return true
  // #hint 由 flex 撑满剩余空间，只把文字以外的部分当作空白。
  if (event.target !== document.getElementById('hint')) return false
  const text = document.createRange()
  text.selectNodeContents(event.target)
  return [...text.getClientRects()].every(rect =>
    event.clientX < rect.left || event.clientX > rect.right ||
    event.clientY < rect.top || event.clientY > rect.bottom)
}

async function changeFullscreen(exitOnly = false) {
  try {
    if (desktop) {
      if (await window.runtime.WindowIsFullscreen()) window.runtime.WindowUnfullscreen()
      else if (!exitOnly) window.runtime.WindowFullscreen()
    } else if (document.fullscreenElement === document.documentElement) {
      await document.exitFullscreen()
    } else if (!exitOnly && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.()
    }
  } catch (error) {
    console.warn('无法切换全屏', error)
  }
}

// Wails 2.16 仅在首次按下后移动时开始拖动，第二次按下不会触发原生拖动。
bar.addEventListener('dblclick', event => {
  if (event.button !== 0 || event.defaultPrevented || !isBlank(event)) return
  event.preventDefault()
  changeFullscreen()
})

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.repeat || event.isComposing || event.defaultPrevented) return
  if (document.querySelector('dialog[open]') || event.target.isContentEditable ||
      event.target.closest?.('input, textarea, select, [role="textbox"]')) return
  changeFullscreen(true)
})

if (desktop) {
  const controls = document.getElementById('window-controls')
  const maximise = document.getElementById('window-max')
  bar.classList.add('desktop')
  controls.hidden = false

  document.getElementById('window-min').onclick = () => window.runtime.WindowMinimise()
  maximise.onclick = () => window.runtime.WindowToggleMaximise()
  document.getElementById('window-close').onclick = () => window.runtime.Quit()

  // 系统快捷键和窗口边缘贴靠也会改变窗口状态。
  async function syncMaximise() {
    const maximised = await window.runtime.WindowIsMaximised()
    maximise.title = maximised ? '还原' : '最大化'
    maximise.setAttribute('aria-label', maximise.title)
    maximise.querySelector('path').setAttribute('d', maximised
      ? 'M2.5 5.5h8v8h-8z M5.5 5.5v-3h8v8h-3'
      : 'M3 3h10v10H3z')
  }
  window.addEventListener('resize', syncMaximise)
  syncMaximise()
}
