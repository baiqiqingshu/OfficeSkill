// 用线性 sRGB 相对亮度比较黑、白与底色的对比度。
function contrast(color) {
  const [r, g, b] = color.slice(1).match(/../g).map(hex => {
    const c = parseInt(hex, 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? 'black' : 'white'
}

export function applyAppearance(view, { theme = 'teal', pattern = 'dots', color } = {}) {
  if (theme === 'teal') delete view.dataset.cvTheme
  else view.dataset.cvTheme = theme
  if (pattern === 'dots') delete view.dataset.cvPattern
  else view.dataset.cvPattern = pattern

  if (color) {
    view.style.setProperty('--cv-canvas', color)
    view.dataset.cvContrast = contrast(color)
  } else {
    view.style.removeProperty('--cv-canvas')
    delete view.dataset.cvContrast
  }
}
