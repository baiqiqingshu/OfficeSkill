if (window.go?.main?.Desktop) {
  const controls = document.getElementById('window-controls')
  const maximise = document.getElementById('window-max')
  controls.closest('.bar').classList.add('desktop')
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
