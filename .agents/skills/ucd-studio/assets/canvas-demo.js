const $ = id => document.getElementById(id);
const themes = /*theme*/;
const workspace = JSON.parse($('ucd-demo').textContent);
const page = workspace.boards[workspace.initialIndex];
document.title = page.title;
function bind(id, action) {
  $(id).onclick = action;
}
// Escape may dismiss overlays, but must never dismiss the standalone player.
$('prototype').addEventListener('cancel', event => event.preventDefault());
