const $ = id => document.getElementById(id);
const themes = /*theme*/;
const workspace = JSON.parse($('ucd-demo').textContent);
const page = workspace.boards[linkedBoardIndex()];
function updateDemoMode() {
  const clean = new URLSearchParams(location.hash.slice(1)).get('clean') === '1';
  $('prototype').classList.toggle('clean', clean);
}
updateDemoMode();
window.addEventListener('hashchange', updateDemoMode);
function bind(id, action) {
  $(id).onclick = action;
}
// Escape may dismiss overlays, but must never dismiss the standalone player.
$('prototype').addEventListener('cancel', event => event.preventDefault());
