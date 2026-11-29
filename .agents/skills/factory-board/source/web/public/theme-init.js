// 首屏主题：steel/light=浅色，graphite/dark=深色（兼容旧值），避免加载时闪烁。
// 必须是独立文件：页面 CSP 不允许内联脚本。
(function () {
  var t = 'steel'
  try { t = localStorage.getItem('fb-theme') || document.documentElement.getAttribute('data-fb-theme') || 'steel' } catch (e) {}
  document.documentElement.setAttribute('data-theme', (t === 'graphite' || t === 'dark') ? 'dark' : 'light')
})()
