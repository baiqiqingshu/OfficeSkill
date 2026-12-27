'use strict';

const $ = selector => document.querySelector(selector);
const main = $('main'), side = $('aside'), dialog = $('dialog');
const paths = {
  library: 'M3 4h4v16H3zM10 4h3v16h-3zM15 5l3-1 4 15-3 1z',
  tree: 'M4 3v16h6M4 8h6M10 5h10v6H10zM10 16h10v6H10z',
  summary: 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h5',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  refresh: 'M20 10a8 8 0 1 0 0 5M20 4v6h-6',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  check: 'M4 12l5 5L20 6',
  note: 'M5 3h14v13l-5 5H5zM14 21v-5h5M9 8h6M9 12h4'
};
const pages = {summary: '总结文档', tree: '专题学习'};
const states = {new: '未学习', learning: '学习中', mastered: '已掌握'};
const labels = {topic: '专题', node: '节点', summary: '总结'};
let data, topic, nodes, node, page = 'summary', busy = false, timer;
let query = '', filter = '', collapsed = new Set(), treeOpen = false;
let view = 'graph', summaries, summaryId, datePreset = '', start = '', end = '', sort = 'updated';
let tocOpen = true, stopToc;
let kb = new URLSearchParams(location.search).get('kb');
let libraries = [], scans = [];

// Record fields remain plain text; only markdown() renders sanitized fragments.
function el(tag, cls, ...children) {
  const element = document.createElement(tag);
  element.className = cls;
  element.append(...children.filter(child => child != null && child !== false));
  return element;
}
const div = (cls, ...children) => el('div', cls, ...children);
const row = (...children) => div('row', ...children);
const muted = text => el('p', 'muted', text);
function markdown(id, text) {
  if (!text?.trim()) return div('prose', text);
  try {
    const html = data.rendered?.[id];
    if (typeof html === 'string' && html.trim()) {
      const content = window.studyMarkdown(html);
      if (content.hasChildNodes()) return div('prose markdown', content);
    }
  } catch {
    // Use the same plain-text fallback as for missing rendered content.
  }
  return div('prose', muted('Markdown 渲染失败，以下显示原文：'), text);
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
function btn(label, fn, glyph, cls = '') {
  const b = el('button', cls, glyph && icon(glyph), !cls.includes('square') && label);
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.onclick = fn;
  return b;
}
function select(label, options, current, change) {
  const field = el('select', '');
  for (const [value, title] of options) field.add(new Option(title, value));
  field.value = current;
  field.setAttribute('aria-label', label);
  if (change) field.onchange = () => change(field.value);
  return field;
}
function notify(message) {
  const box = $('#notice');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => box.hidden = true, 3500);
}
function studyApiPath(path, params = {}) {
  if (!kb) throw Error('请先选择知识库。');
  return '/api/' + path + '?' + new URLSearchParams({...params, kb});
}
async function requestJSON(url, body) {
  let response;
  try {
    const options = body ? {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
    } : {};
    response = await fetch(url, {cache: 'no-store', ...options});
  } catch {
    throw Error('无法连接本地服务，请确认伴学程序正在运行。');
  }
  const result = await response.json().catch(() => { throw Error('服务返回异常，请重试。'); });
  if (!response.ok || result.error) throw Error(result.error || '操作失败，请重试。');
  return result;
}
function change(kind, item, op = 'save') {
  return requestJSON(studyApiPath('apply'), {kind, item, op});
}
function choose(topicId, nodeId) {
  const previousId = topic?.id;
  topic = data.topics.find(t => t.id === topicId) || data.topics[0];
  if (previousId !== topic?.id) {
    collapsed.clear();
    if (page === 'tree') {
      treeOpen = false;
      side.scrollTop = main.scrollTop = 0;
    }
    $('#notice').hidden = true;
  }
  nodes = data.nodes.filter(n => n.topicId === topic?.id);
  summaries = data.summaries.filter(s => s.topicId === topic?.id);
  node = nodes.find(n => n.id === nodeId) || nodes.find(n => n.status === 'learning') || nodes[0];
  for (const ancestor of ancestry(node).slice(0, -1)) collapsed.delete(ancestor.id);
}
function ancestry(n, group = nodes) {
  const list = [];
  while (n && !list.includes(n)) {
    list.unshift(n);
    n = group.find(x => x.id === n.parentId);
  }
  return list;
}
function selectNode(id) {
  openPage('tree', topic.id, id, true);
}
function openPage(next, topicId = topic?.id, nodeId = node?.id, reveal = false, documentId) {
  if (page !== next) side.scrollTop = 0;
  page = next;
  query = filter = datePreset = start = end = '';
  choose(topicId, nodeId);
  summaryId = page === 'summary' ? documentId : undefined;
  treeOpen = reveal;
  render();
  if (page === 'tree' && side.scrollHeight > side.clientHeight) {
    side.querySelector('.branch.active')?.scrollIntoView({block: 'nearest'});
  }
  main.scrollTop = 0;
  window.scrollTo(0, 0);
}
async function update(request, message, openKind, destinationId = topic?.id, movedId) {
  if (busy) return;
  busy = true;
  $('#workspace').inert = $('header').inert = true;
  const submit = dialog.open && dialog.querySelector('[type=submit]');
  if (submit) {
    submit.disabled = true;
    submit.textContent = '处理中…';
  }
  try {
    const result = await request();
    if (!result) return;
    const previous = data;
    data = result;
    for (const key of ['topics', 'nodes', 'summaries']) data[key] ??= [];
    if (dialog.open) dialog.close();
    if (openKind) {
      const key = openKind === 'summary' ? 'summaries' : openKind + 's';
      const fresh = movedId ? data.summaries.find(s => s.id === movedId) :
        data[key].find(x => (openKind === 'topic' || x.topicId === destinationId) &&
          !previous[key].some(old => old.id === x.id && old.topicId === x.topicId));
      if (openKind === 'summary') {
        side.scrollTop = 0;
        openPage('summary', destinationId, fresh?.nodeId, false, fresh?.id);
        window.studySidebar?.showContent();
      } else if (openKind === 'topic') openPage(page, fresh?.id, '');
      else openPage('tree', topic.id, fresh?.id);
    } else {
      const active = page === 'summary' && data.summaries.find(s => s.id === summaryId);
      if (active) choose(active.topicId, active.nodeId);
      else choose(topic?.id, node?.id);
      if (filter && filter !== '-' && !data.nodes.some(n => n.id === filter)) filter = '';
      render();
    }
    if (message) notify(message);
  } catch (error) {
    if (dialog.open) dialog.querySelector('.error').textContent = error.message;
    else if (data) notify(error.message);
    else unavailable(error.message);
  } finally {
    busy = false;
    $('#workspace').inert = $('header').inert = false;
    if (submit) {
      submit.disabled = false;
      submit.textContent = submit.title;
    }
  }
}
function libraryURL(id) {
  return '/?' + new URLSearchParams({kb: id});
}
async function libraryRequest(action, body) {
  const result = await requestJSON('/api/libraries' + (action ? '/' + action : ''), body);
  libraries = result.libraries || [];
  scans = result.scans || [];
  return result.selected;
}
function currentLibrary() {
  return libraries.find(item => item.id && item.id === kb);
}
function renderLibraryControls() {
  const current = currentLibrary();
  document.title = current ? `${current.name} · AI 伴学` : 'AI 伴学';
  const manage = btn('切换或管理知识库', manageLibraries, 'library', 'library-switch');
  manage.replaceChildren(icon('library'), el('span', '', current?.name || '管理知识库'), icon('down'));
  manage.setAttribute('aria-haspopup', 'dialog');
  if (current) {
    manage.title += `\n${current.path}`;
    manage.setAttribute('aria-label', `切换或管理知识库，当前：${current.name}`);
  }
  const reload = btn('刷新本地记录', () => refresh(), 'refresh', 'library-refresh');
  reload.title = '刷新知识库列表和本地记录';
  $('#sync').replaceChildren(manage, reload);
}
function unavailable(error) {
  data = topic = node = nodes = summaries = summaryId = undefined;
  collapsed.clear();
  side.hidden = true;
  side.replaceChildren();
  $('nav').replaceChildren();
  renderLibraryControls();
  const title = error ? '读取知识库失败' : kb === null ? '还没有加载知识库' : '当前知识库不可用';
  const help = libraries.length ? '请选择其他知识库，或重新加载原目录。' : '加载已有知识库，或添加扫描路径查找本地知识库。';
  replaceMain(div('reader-empty library-empty', el('h1', '', title), muted(error || help),
    row(btn('管理知识库', manageLibraries, 'library', 'primary'), btn('刷新', () => refresh(), 'refresh'))));
}
function manageLibraries() {
  if (busy || dialog.open) return;
  const input = el('input', '');
  input.required = true;
  input.spellcheck = false;
  input.placeholder = '例如 D:\\学习资料\\知识库';
  const scan = submitButton('添加扫描路径', 'outline');
  const form = el('form', 'library-path',
    el('label', '', '本地目录的绝对路径', input),
    muted('加载已有知识库时填写库根目录。扫描会查找该目录及其直接子目录。'),
    row(submitButton('加载已有库'), scan));
  const status = div('muted');
  status.setAttribute('role', 'status');
  const list = el('ul', 'library-list');
  const sources = div('library-scans');
  const reload = btn('刷新列表和内容', () => {
    closeEditor();
    refresh();
  }, 'refresh');
  const panel = div('library-panel', form, status,
    div('spread', el('strong', '', '知识库列表'), reload), list, sources);

  function populate() {
    list.replaceChildren();
    for (const item of libraries) {
      const active = item.id === kb && data;
      const open = btn(active ? '当前' : '切换', () => location.assign(libraryURL(item.id)),
        active ? 'check' : null, 'library-open');
      open.disabled = !!active;
      open.setAttribute('aria-label', `${open.title}知识库：${item.name}`);
      const unload = btn('卸载', () => {
        if (confirm(`确认卸载「${item.name}」？\n${item.path}\n\n只从列表移除，不会删除本地文件或知识库数据。`)) {
          run('unload', {id: item.id});
        }
      }, null, 'danger');
      unload.setAttribute('aria-label', `卸载知识库：${item.name}`);
      const info = div('', el('strong', '', item.name), muted(item.path));
      list.append(el('li', active ? 'current' : '', info, row(open, unload)));
    }
    if (!libraries.length) list.append(el('li', 'muted', '暂无可用知识库'));
    sources.replaceChildren(el('strong', '', '扫描路径'));
    for (const path of scans) {
      const remove = btn('移除', () => {
        if (confirm(`确认移除扫描路径？\n${path}\n\n仅通过此路径发现的知识库将从列表移除，不会删除本地文件或知识库数据。`)) {
          run('unscan', {path});
        }
      }, null, 'danger');
      remove.setAttribute('aria-label', `移除扫描路径：${path}`);
      sources.append(div('spread', muted(path), remove));
    }
    if (!scans.length) sources.append(muted('尚未添加扫描路径'));
  }
  async function run(action, body) {
    if (busy) return;
    busy = true;
    panel.inert = true;
    status.className = 'muted';
    status.textContent = '处理中…';
    try {
      const selected = await libraryRequest(action, body);
      if (action === 'load') {
        const loaded = libraries.find(item => item.id === selected) ||
          libraries.find(item => item.path === body.path);
        if (loaded) return location.assign(libraryURL(loaded.id));
      }
      if (!currentLibrary()) unavailable();
      else renderLibraryControls();
      populate();
      status.textContent = action === 'unload' ? '已卸载，本地数据已保留。' :
        action === 'unscan' ? '已移除扫描路径，本地文件和知识库数据已保留。' :
        action === 'scan' ? `扫描完成，列表中共有 ${libraries.length} 个知识库。` : '已加载，请从列表中选择知识库。';
      if (action === 'load' || action === 'scan') input.value = '';
    } catch (error) {
      status.className = 'error';
      status.textContent = error.message;
    } finally {
      busy = false;
      panel.inert = false;
      status.scrollIntoView({block: 'nearest'});
      input.focus({preventScroll: true});
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    const path = input.value.trim();
    if (!/^(?:[a-z]:[\\/]|\/(?!\/))/i.test(path)) {
      status.className = 'error';
      status.textContent = '请填写本地目录的绝对路径。';
      return input.focus();
    }
    run(event.submitter === scan ? 'scan' : 'load', {path});
  };
  populate();
  editor('切换与管理知识库', panel);
}
function refresh(initial = false) {
  if (busy || dialog.open) return;
  const reload = $('.library-refresh');
  if (reload) reload.replaceChildren(icon('refresh'), '正在刷新…');
  return update(async () => {
    try {
      if (initial) await libraryRequest();
      else await libraryRequest('refresh', {});
      // Pin the default once. A stale or empty explicit id must never select another library.
      if (kb === null && libraries[0]?.id) {
        kb = libraries[0].id;
        history.replaceState(null, '', libraryURL(kb));
      }
      if (!currentLibrary()) return unavailable();
      return await requestJSON(studyApiPath('state'));
    } catch (error) {
      unavailable(error.message);
    }
  }, !initial && '已刷新知识库列表和本地记录');
}
function render() {
  $('#workspace').dataset.page = page;
  side.setAttribute('aria-label', page === 'summary' ? '专题与总结文档' : '专题与知识目录');
  $('nav').replaceChildren(...Object.entries(pages).map(([key, label]) => {
    const b = btn(label, () => openPage(key), key);
    if (key === page) b.setAttribute('aria-current', 'page');
    return b;
  }));
  renderLibraryControls();
  renderSide();
  replaceMain();
  if (!topic) {
    main.append(el('h1', '', '新建第一个专题'), muted('一个项目可以有多个学习专题。每个专题都有独立的知识图谱和总结文档。'),
      btn('新建专题', () => edit('topic'), 'plus', 'primary'));
  } else if (page === 'tree') reading();
  else archive();
}
function renderSide() {
  side.replaceChildren();
  side.hidden = !topic;
  if (!topic || page === 'summary') return;
  const picks = select('切换专题', data.topics.map(t => [t.id, t.title]), topic.id, id => openPage(page, id, ''));
  picks.title = '切换专题：' + topic.title;
  side.append(div('spread', row(el('strong', '', '项目专题'), el('span', 'count', data.topics.length)),
    btn('新建专题', () => edit('topic'), 'plus', 'outline new-topic')),
    div('topic-picker', picks, btn('编辑专题', () => edit('topic', topic), 'edit', 'square')));
  if (topic.description) side.append(markdown(topic.id, topic.description));
  const mastered = nodes.filter(n => n.status === 'mastered').length;
  const progress = el('progress', '');
  progress.max = nodes.length || 1;
  progress.value = mastered;
  progress.setAttribute('aria-label', '已掌握节点');
  side.append(div('spread stats', '已掌握', `${mastered} / ${nodes.length} 个节点`), progress);
  const toggle = btn('知识目录', () => { treeOpen = !treeOpen; renderSide(); }, treeOpen ? 'down' : 'right', 'mobile');
  toggle.setAttribute('aria-expanded', treeOpen);
  side.append(div('spread tree-title', el('strong', '', '知识目录'), toggle,
    btn('根节点', () => edit('node'), 'plus')));
  const tree = div(treeOpen ? 'branches open' : 'branches');
  const search = el('input', 'node-search');
  search.type = 'search';
  search.placeholder = '搜索节点或笔记';
  search.setAttribute('aria-label', search.placeholder);
  const counts = new Map();
  for (const s of summaries) counts.set(s.nodeId, (counts.get(s.nodeId) || 0) + 1);
  const results = div('node-results');
  const searchFolded = new Set();
  let matches;
  search.oninput = () => {
    const term = search.value.trim().toLowerCase();
    searchFolded.clear();
    matches = term ? new Set() : null;
    if (term) {
      for (const n of nodes) {
        if (`${n.title}\n${n.notes || ''}`.toLowerCase().includes(term)) {
          for (const ancestor of ancestry(n)) matches.add(ancestor);
        }
      }
    }
    results.replaceChildren(matches?.size === 0 ? muted('没有匹配节点。') : branch(''));
  };
  function branch(parentId) {
    const list = el('ul', '');
    for (const n of nodes.filter(x => !x.parentId ? !parentId : x.parentId === parentId)) {
      if (matches && !matches.has(n)) continue;
      const hasKids = nodes.some(x => x.parentId === n.id && (!matches || matches.has(x)));
      const folds = matches ? searchFolded : collapsed;
      const folded = folds.has(n.id);
      const toggle = hasKids && btn((folded ? '展开' : '收起') + n.title, () => {
        if (folded) folds.delete(n.id); else folds.add(n.id);
        results.replaceChildren(branch(''));
      }, folded ? 'right' : 'down', 'square');
      if (toggle) toggle.setAttribute('aria-expanded', !folded);
      const pick = btn(n.title, () => openPage('tree', topic.id, n.id), null, 'pick');
      pick.prepend(el('span', 'mark ' + n.status, n.status === 'mastered' && icon('check')));
      const count = counts.get(n.id) || 0;
      pick.append(el('span', 'count', count));
      pick.title = `${n.title} · ${states[n.status]} · ${count} 篇总结`;
      pick.setAttribute('aria-label', pick.title);
      const active = page === 'tree' && node === n;
      if (active) pick.setAttribute('aria-current', 'true');
      list.append(el('li', '', div(active ? 'branch active' : 'branch', toggle || div('indent'), pick,
        commandButton(n.id, n.title)),
        hasKids && !folded && branch(n.id)));
    }
    return list;
  }
  if (nodes.length) {
    results.append(branch(''));
    tree.append(search, results);
  } else tree.append(muted('从一个根节点开始。'));
  side.append(tree);
}
const related = id => summaries.filter(s => s.nodeId === id);
const newest = (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
function reading() {
  const metrics = div('metrics');
  for (const [label, value] of [
    ['知识节点', nodes.length],
    ...Object.entries(states).map(([status, label]) => [label, nodes.filter(n => n.status === status).length]),
    ['知识总结', summaries.length]
  ]) {
    metrics.append(div('metric', el('span', '', label), el('strong', '', value)));
  }
  const views = div('view-switch segments');
  for (const [mode, label] of [['graph', '知识图谱'], ['list', '目录阅读']]) {
    const button = btn(label, () => {
      if (view === mode) return;
      view = mode;
      openPage('tree');
    });
    button.setAttribute('aria-pressed', mode === view);
    views.append(button);
  }
  main.append(div('spread', el('strong', '', topic.title), views), metrics);
  if (!node) {
    main.append(muted('还没有知识节点。可先创建节点，也可直接在总结文档中新增总结。'),
      btn('新建根节点', () => edit('node'), 'plus', 'primary'));
    return;
  }
  if (view === 'graph' && window.studyGraph) {
    main.append(window.studyGraph({topic, nodes, selectedId: node.id, summaries, onSelect: selectNode}));
  }
  const status = div('segments');
  for (const [value, name] of Object.entries(states)) {
    const b = btn(name, () => {
      if (value !== node.status) update(() => change('node', {...node, status: value}), '进度已更新');
    }, value === 'mastered' ? 'check' : null);
    b.setAttribute('aria-pressed', node.status === value);
    status.append(b);
  }
  main.append(div('spread heading', el('h1', '', node.title),
    btn('复制伴学命令', () => copyCommand(node.id), 'copy', 'primary')));
  const parents = ancestry(node).slice(0, -1);
  if (parents.length) main.append(muted('所属路径：' + parents.map(n => n.title).join(' / ')));
  main.append(div('spread tools', status, row(
    btn('子节点', () => edit('node', {}, node.id), 'plus'),
    btn('编辑节点', () => edit('node', node), 'edit'))));
  const links = nodes.filter(n => n !== node &&
    (node.relatedIds?.includes(n.id) || n.relatedIds?.includes(node.id)));
  if (links.length) {
    main.append(row(el('strong', '', '相关节点'),
      ...links.map(n => btn(n.title, () => selectNode(n.id), 'tree'))));
  }
  main.append(div('spread section', row(icon('note'), el('h2', '', '节点笔记')),
    btn('编辑笔记', () => edit('node', node, '', true), 'edit')),
    node.notes ? markdown(node.id, node.notes) : muted('记录你的理解、疑问和下一步计划。'));
  const items = related(node.id).sort(newest);
  main.append(div('spread section', row(icon('summary'), el('h2', '', '相关总结'), div('count', items.length)),
    btn('新增总结', () => edit('summary', {}, node.id), 'plus')));
  if (!items.length) main.append(muted('这个节点还没有总结。'));
  else main.append(...items.map(entry));
}
function displayTime(value) {
  return value ? new Date(value).toLocaleString('zh-CN', {hour12: false}) : '暂无记录';
}
function entry(item) {
  const meta = div('meta', `更新：${displayTime(item.updatedAt)}`,
    `创建：${displayTime(item.createdAt)}`);
  const details = el('details', '', el('summary', '', icon('right'), item.title), markdown(item.id, item.content));
  details.open = true;
  for (const tag of item.tags || []) meta.append(el('span', 'tag', '#' + tag));
  return el('article', 'node-summary', details, div('spread', meta, row(
    btn('复制伴学命令', () => copyCommand(item.id), 'copy'),
    btn('编辑总结', () => edit('summary', item), 'edit', 'square'),
    btn('删除总结', () => remove('summary', item), 'delete', 'square danger'))));
}
function nodeOptions(group = nodes) {
  return group.map(n => [n.id, ancestry(n, group).map(x => x.title).join(' / ')]);
}
function replaceMain(...children) {
  stopToc?.();
  stopToc = null;
  main.replaceChildren(...children);
}
function showReader(article) {
  const headings = [...article.querySelectorAll('.prose.markdown :is(h1,h2,h3,h4,h5,h6)')]
    .filter(h => h.textContent.trim());
  if (!headings.length) return replaceMain(article);

  const list = div('toc-list');
  list.id = 'reader-toc-list';
  const toggle = btn('正文目录', () => {
    tocOpen = !tocOpen;
    updateToggle();
    sync();
  }, null, 'toc-toggle');
  toggle.setAttribute('aria-controls', list.id);
  function updateToggle() {
    list.hidden = !tocOpen;
    toggle.title = tocOpen ? '收起正文目录' : '展开正文目录';
    toggle.setAttribute('aria-label', toggle.title);
    toggle.setAttribute('aria-expanded', String(tocOpen));
    toggle.replaceChildren(el('span', '', '正文目录'), icon(tocOpen ? 'down' : 'right'));
  }
  updateToggle();
  const toc = div('reader-toc', toggle, list);
  toc.setAttribute('role', 'navigation');
  toc.setAttribute('aria-label', '正文目录');

  const narrow = matchMedia('(max-width: 800px)');
  const scroller = () => narrow.matches ? document.scrollingElement : main;
  const top = () => (narrow.matches ? $('header').getBoundingClientRect().bottom : main.getBoundingClientRect().top) + 16;
  const base = Math.min(...headings.map(h => Number(h.tagName[1])));
  let current, clicked, clickedAt;
  const links = headings.map((h, index) => {
    const link = btn(h.textContent.trim(), () => {
      const root = scroller();
      root.scrollTop += h.getBoundingClientRect().top - top();
      // 多个末尾标题可能只能滚到同一位置，保留用户点选的那一项。
      clicked = index;
      clickedAt = root.scrollTop;
      sync();
    }, null, 'toc-link');
    link.style.setProperty('--depth', Number(h.tagName[1]) - base);
    return link;
  });
  list.append(...links);
  replaceMain(div('reader-layout', toc, article));

  function sync() {
    const root = scroller();
    if (root.scrollTop !== clickedAt) clicked = undefined;
    const bottom = root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 1;
    const line = top() + 1;
    const index = clicked ?? (bottom ? headings.length - 1 :
      Math.max(0, headings.findLastIndex(h => h.getBoundingClientRect().top <= line)));
    const link = links[index];
    if (current !== link) {
      current?.removeAttribute('aria-current');
      current = link;
      current.setAttribute('aria-current', 'location');
    }
    if (list.hidden) return;
    const box = list.getBoundingClientRect(), item = current.getBoundingClientRect();
    if (item.top < box.top) list.scrollTop += item.top - box.top;
    else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
  }
  const observer = new ResizeObserver(sync);
  observer.observe(article);
  observer.observe(list);
  main.addEventListener('scroll', sync);
  window.addEventListener('scroll', sync);
  window.addEventListener('resize', sync);
  stopToc = () => {
    observer.disconnect();
    main.removeEventListener('scroll', sync);
    window.removeEventListener('scroll', sync);
    window.removeEventListener('resize', sync);
  };
  sync();
}
function readSummary(item) {
  const linked = nodes.find(n => n.id === item.nodeId);
  const heading = el('h1', '', item.title);
  heading.id = 'reader-title';
  const others = linked ? related(linked.id).filter(s => s.id !== item.id).sort(newest) : [];
  const path = div('reader-links', el('span', '', topic.title));
  for (const part of ancestry(linked)) {
    path.append(icon('right'), btn(part.title, () => openPage('tree', item.topicId, part.id, true)));
  }
  if (!linked) path.append(icon('right'), '未关联节点');
  const article = el('article', 'reader',
    div('reader-top',
      path,
      div('reader-actions',
        btn('复制伴学命令', () => copyCommand(item.id), 'copy', 'outline'),
        btn('编辑总结', () => edit('summary', item), 'edit', 'square'),
        btn('删除总结', () => remove('summary', item), 'delete', 'square danger'))),
    heading,
    div('meta reader-meta',
      el('span', '', `更新于 ${displayTime(item.updatedAt)}`),
      item.createdAt !== item.updatedAt && el('span', '', `创建于 ${displayTime(item.createdAt)}`),
      ...(item.tags || []).map(tag => el('span', 'tag', '#' + tag))),
    markdown(item.id, item.content));
  if (others.length) {
    article.append(el('section', 'reader-related', el('h2', '', '同一知识节点的其他总结'),
      ...others.map(target => {
        const pick = btn(target.title, () => {
          openPage('summary', target.topicId, target.nodeId, false, target.id);
          window.studySidebar?.showContent();
        }, 'summary');
        pick.append(el('time', '', localTime(target.updatedAt).slice(0, 10)));
        return pick;
      })));
  }
  article.setAttribute('aria-labelledby', heading.id);
  main.scrollTop = 0;
  showReader(article);
}
function archive() {
  const roots = new Map();
  const options = new Map();
  for (const t of data.topics) {
    const group = data.nodes.filter(n => n.topicId === t.id);
    const root = {topic: t, title: t.title, children: [], byId: new Map()};
    roots.set(t.id, root);
    for (const n of group) {
      const path = ancestry(n, group);
      const title = [t.title, ...path.map(x => x.title)].join(' / ');
      const branch = {topic: t, node: n, title, path, children: []};
      root.byId.set(n.id, branch);
      options.set(n.id, branch);
    }
    for (const branch of root.byId.values()) {
      const parent = root.byId.get(branch.node.parentId) || root;
      parent.children.push(branch);
      branch.parent = parent;
    }
    root.other = {topic: t, title: `${t.title} / 未归类`, children: [], parent: root};
    root.children.push(root.other);
  }
  if (filter !== '-' && !options.has(filter)) filter = '';
  const input = el('input', '');
  input.type = 'search';
  input.placeholder = '搜索专题、路径、标题、正文或标签';
  input.setAttribute('aria-label', input.placeholder);
  input.value = query;
  const results = div('doc-list');
  const count = el('span', 'doc-count');
  count.setAttribute('role', 'status');
  const picks = select('按节点筛选', [['', '全部节点'], ['-', '未归类'],
    ...Array.from(options, ([key, branch]) => [key, branch.title])], filter, value => {
    filter = value;
    load();
  });
  const sorts = {
    updated: ['最近更新', newest],
    oldest: ['最早更新', (a, b) => newest(b, a)],
    created: ['最近创建', (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)],
    first: ['最早创建', (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)],
    title: ['标题升序', (a, b) => a.title.localeCompare(b.title, 'zh-CN', {numeric: true})]
  };
  const order = select('总结排序', Object.entries(sorts).map(([key, [label]]) => [key, label]),
    sort, value => { sort = value; load(); });
  const from = el('input', ''), to = el('input', '');
  from.type = to.type = 'date';
  from.value = start;
  to.value = end;
  const dates = div('doc-dates', el('label', '', '更新起始日期', from), el('label', '', '更新结束日期', to));
  const presets = div('doc-presets');
  presets.setAttribute('role', 'group');
  presets.setAttribute('aria-label', '更新日期');
  for (const [value, label] of [['', '全部'], ['1', '今天'], ['3', '近3天'], ['7', '近7天'], ['custom', '自定义']]) {
    const option = btn(label, () => {
      datePreset = value;
      load();
    });
    option.value = value;
    presets.append(option);
  }
  input.oninput = from.onchange = to.onchange = () => load();
  const reset = btn('清空筛选', () => {
    input.value = from.value = to.value = picks.value = filter = datePreset = '';
    order.value = sort = 'updated';
    picks.dispatchEvent(new Event('change', {bubbles: true}));
    input.focus();
  });
  function createSummary(target) {
    edit('summary', {topicId: target?.topic.id || topic.id}, target?.node?.id || '');
  }
  side.append(div('spread doc-heading', el('strong', '', pages.summary),
    row(btn('新建专题', () => edit('topic'), 'plus'),
      btn('新增总结', () => createSummary(options.get(filter)), 'plus', 'primary'))),
    div('doc-filters', input, div('doc-period', '更新日期', presets), dates, div('doc-options', picks, order)),
    div('spread doc-status', count, reset), results);
  function empty(title, hint) {
    summaryId = undefined;
    count.textContent = '0 篇总结';
    results.replaceChildren(muted(title));
    replaceMain(div('reader-empty', el('h1', '', title), muted(hint)));
  }
  function show(item) {
    choose(item.topicId, item.nodeId);
    summaryId = item.id;
    readSummary(item);
  }
  function line(depth, pick, id, title) {
    const element = div('doc-row', pick, commandButton(id, title));
    element.style.setProperty('--depth', depth);
    return element;
  }
  function documentRow(item, depth, selected) {
    const pick = btn(item.title, () => {
      results.querySelector('[aria-current]')?.removeAttribute('aria-current');
      pick.setAttribute('aria-current', 'true');
      show(item);
      window.studySidebar?.showContent();
    }, null, 'doc-pick');
    const updated = localTime(item.updatedAt).slice(0, 16).replace('T', ' ');
    const tags = item.tags || [];
    const meta = el('small', '', `更新 ${updated}`,
      ...tags.slice(0, 2).map(tag => el('span', 'doc-tag', `#${tag}`)),
      tags.length > 2 && `+${tags.length - 2}`);
    meta.title = [`更新 ${updated}`, ...tags].join(' · ');
    pick.replaceChildren(icon('summary'), div('doc-caption', el('span', '', item.title), meta));
    if (selected === item) pick.setAttribute('aria-current', 'true');
    return line(depth, pick, item.id, item.title);
  }
  // 复用全局排序名次，同值时也让首篇及其祖先排在最前。
  const ranks = new Map();
  const rank = entry => ranks.get(entry.items ? entry.items[0] : entry) ?? ranks.size;
  const byFirst = (a, b) => rank(a) - rank(b);
  function directory(branch, depth, selected, filtering) {
    const {topic: t, node: n, title, items} = branch;
    const label = n ? n.title : depth ? '未归类' : t.title;
    const body = div('doc-children');
    const toggle = btn(title, () => {
      body.hidden = !body.hidden;
      toggle.setAttribute('aria-expanded', String(!body.hidden));
    }, null, 'doc-toggle');
    toggle.replaceChildren(icon('right'), el('span', 'doc-label', label),
      el('span', 'doc-count', `${items.length} 篇`));
    toggle.setAttribute('aria-label', `${title}，${items.length} 篇`);
    body.hidden = filtering ? !items.length : !(selected && items.includes(selected));
    toggle.setAttribute('aria-expanded', String(!body.hidden));
    const children = branch.children.filter(child => child.items.length || (!filtering && child.node));
    for (const entry of children.concat(branch.direct).sort(byFirst)) {
      body.append(entry.items ? directory(entry, depth + 1, selected, filtering)
        : documentRow(entry, depth + 1, selected));
    }
    if (!items.length) {
      const add = btn('新增总结', () => createSummary(branch), 'plus', 'doc-add');
      add.style.setProperty('--depth', depth + 1);
      body.append(add);
    }
    const id = n ? n.id : depth ? `other:${t.id}` : t.id;
    return div('doc-group', line(depth, toggle, id, title), body);
  }
  function load(initial = false) {
    query = input.value.trim();
    dates.hidden = datePreset !== 'custom';
    for (const option of presets.children) {
      option.setAttribute('aria-pressed', String(option.value === datePreset));
    }
    if (!datePreset) {
      from.value = to.value = '';
    } else if (datePreset !== 'custom') {
      const day = new Date();
      to.value = localTime(day).slice(0, 10);
      day.setDate(day.getDate() - Number(datePreset) + 1);
      from.value = localTime(day).slice(0, 10);
    }
    start = from.value;
    end = to.value;
    if (start && end && start > end) {
      return empty('起始日期不能晚于结束日期', '请调整更新日期范围。');
    }
    const term = query.toLowerCase();
    const filtering = !!(term || filter || start || end);
    const target = s => {
      const root = roots.get(s.topicId);
      return root?.byId.get(s.nodeId) || root?.other;
    };
    const selectedNode = options.get(filter)?.node;
    const items = data.summaries.filter(s => {
      const branch = target(s);
      if (!branch || (filter === '-' && branch.node)) return false;
      if (selectedNode && !branch.path?.includes(selectedNode)) return false;
      if (start || end) {
        const day = localTime(s.updatedAt).slice(0, 10);
        if ((start && day < start) || (end && day > end)) return false;
      }
      return !term || [branch.title, s.title, s.content, ...(s.tags || [])]
        .some(value => value.toLowerCase().includes(term));
    }).sort(sorts[sort][1]);
    if (!items.length && filtering) return empty('没有匹配的总结', '请更换搜索词或清空筛选。');
    for (const root of roots.values()) {
      for (const branch of [root, ...root.byId.values(), root.other]) {
        branch.items = [];
        branch.direct = [];
      }
    }
    ranks.clear();
    for (const [index, item] of items.entries()) {
      ranks.set(item, index);
      const leaf = target(item);
      leaf.direct.push(item);
      for (let branch = leaf; branch; branch = branch.parent) branch.items.push(item);
    }
    const visible = [...roots.values()].filter(root => !filtering || root.items.length).sort(byFirst);
    count.textContent = `${visible.length} 个专题 · ${items.length} 篇总结`;
    const selected = (initial && items.find(item => item.topicId === topic.id && item.id === summaryId)) || items[0];
    results.replaceChildren();
    for (const root of visible) results.append(directory(root, 0, selected, filtering));
    if (!selected) {
      summaryId = undefined;
      replaceMain(div('reader-empty', el('h1', '', '还没有总结'),
        muted('在文档目录中点击「新增总结」，记录第一次学习。')));
      return;
    }
    show(selected);
    if (initial && selected !== items[0]) {
      results.querySelector('[aria-current]')?.scrollIntoView({block: 'nearest'});
    }
  }
  load(true);
}

function closeEditor() {
  if (!busy && (!dirtyEditor || confirm('放弃未保存的修改？'))) dialog.close();
}
let dirtyEditor = false;
dialog.oncancel = e => {
  e.preventDefault();
  closeEditor();
};
window.addEventListener('beforeunload', event => {
  if (!dialog.open || !dirtyEditor) return;
  event.preventDefault();
  event.returnValue = true;
});
function editor(title, body, wide = false) {
  dirtyEditor = false;
  const heading = el('h2', '', title);
  heading.id = 'editor-title';
  dialog.className = wide ? 'wide' : '';
  dialog.replaceChildren(div('spread dialog-head', heading, btn('关闭', closeEditor, 'close', 'square')), body);
  dialog.showModal();
  dialog.scrollTop = 0;
}
function submitButton(label, cls = 'primary') {
  const submit = btn(label, null, null, cls);
  submit.type = 'submit';
  return submit;
}
function remove(kind, item) {
  if (dirtyEditor && dialog.open && !confirm('放弃未保存的修改并继续删除？')) return;
  const warning = kind === 'topic' || kind === 'node' ? '请先移走或删除下属节点和关联记录。' : '';
  const form = el('form', 'editor', el('p', '', `确定删除“${item.title}”吗？此操作无法撤销。${warning}`),
    div('error'), row(btn('取消', closeEditor), submitButton('确认删除', 'destructive')));
  form.onsubmit = e => {
    e.preventDefault();
    update(() => change(kind, {id: item.id}, 'delete'), '已删除' + labels[kind]);
  };
  editor('删除' + labels[kind], form);
}
function localTime(value) {
  const d = new Date(value || Date.now());
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
function edit(kind, item = {}, link = '', notesOnly = false) {
  const form = el('form', 'editor');
  form.oninput = () => { dirtyEditor = true; };
  const title = notesOnly ? '编辑笔记' : (item.id ? '编辑' : '新建') + labels[kind];
  function field(name, label, type = 'text', value = item[name] || '', required = false) {
    const input = type instanceof HTMLElement ? type : el(type === 'textarea' ? type : 'input', '');
    if (typeof type === 'string') {
      if (type !== 'textarea') input.type = type;
      input.value = value;
    }
    input.name = name;
    input.required = required;
    form.append(el('label', '', label, input));
    return input;
  }
  if (kind === 'topic' && !item.id) form.append(muted('新专题将拥有独立的知识图谱和总结文档。'));
  if (!notesOnly) field('title', '标题', 'text', item.title || '', true);
  if (kind === 'topic') field('description', '专题说明', 'textarea');
  if (kind === 'node') {
    if (!notesOnly) {
      const options = nodeOptions().filter(([id]) => id !== item.id);
      const eligible = options.filter(([id]) => !item.id || !ancestry(nodes.find(n => n.id === id)).includes(item));
      field('parentId', '上级节点', select('上级节点', [['', '根节点'], ...eligible], item.parentId || link));
      field('status', '学习进度', select('学习进度', Object.entries(states), item.status || 'new'));
      if (options.length) {
        const relations = el('fieldset', 'relations', el('legend', '', '关联节点（可多选）'));
        for (const [id, path] of options) {
          const box = el('input', '');
          box.type = 'checkbox';
          box.name = 'relatedIds';
          box.value = id;
          box.defaultChecked = item.relatedIds?.includes(id) || false;
          relations.append(el('label', '', box, path));
        }
        form.append(relations);
      }
    }
    field('notes', '节点笔记', 'textarea').rows = notesOnly ? 13 : 6;
  }
  if (kind === 'summary') {
    field('content', '总结正文', 'textarea', item.content || '', true).rows = 9;
    field('tags', '标签（逗号分隔）', 'text', (item.tags || []).join('，'));
    const nodeId = item.id ? item.nodeId || '' : link;
    const topicId = item.topicId || data.nodes.find(n => n.id === nodeId)?.topicId || topic.id;
    const blank = ['', '不关联节点'];
    const options = id => [blank, ...nodeOptions(data.nodes.filter(n => n.topicId === id))];
    const linked = select('关联节点', options(topicId), nodeId);
    const topics = data.topics.map(t => [t.id, t.title]);
    field('topicId', '关联专题', select('关联专题', topics, topicId, id => {
      linked.replaceChildren(...options(id).map(([value, label]) => new Option(label, value)));
      linked.value = id === topicId ? nodeId : '';
    }));
    field('nodeId', '关联节点', linked);
    if (item.id) form.append(muted(`最后更新时间（本地）：${displayTime(item.updatedAt)}，保存时自动更新。`));
  }
  const footer = div('spread', item.id && !notesOnly ?
    btn('删除' + labels[kind], () => remove(kind, item), 'delete', 'danger') : div(''),
    row(btn('取消', closeEditor), submitButton('保存')));
  form.append(div('error'), footer);
  form.onsubmit = event => {
    event.preventDefault();
    const fields = new FormData(form);
    const record = {...item, ...Object.fromEntries(fields)};
    if (kind === 'node') {
      record.topicId = topic.id;
      if (!notesOnly) {
        const ids = fields.getAll('relatedIds');
        const previous = item.relatedIds || [];
        if (ids.length || previous.length) {
          record.relatedIds = ids.length === previous.length && ids.every(id => previous.includes(id))
            ? previous : ids;
        }
      }
    }
    if (kind === 'summary') {
      record.tags = [...new Set(record.tags.split(/[,，]/).map(s => s.trim()).filter(Boolean))];
    }
    const destination = data.topics.find(t => t.id === record.topicId);
    const message = kind === 'summary' && destination !== topic ? `总结已保存至「${destination.title}」` : '已保存' + labels[kind];
    const moved = kind === 'summary' && item.id &&
      (record.topicId !== item.topicId || record.nodeId !== (item.nodeId || ''));
    update(() => change(kind, record), message, !item.id || moved ? kind : null, record.topicId, item.id);
  };
  editor(title, form, kind === 'summary');
  form.elements[0].focus();
}
function commandButton(id, title) {
  return btn(`复制「${title}」的伴学命令`, event => {
    event.preventDefault();
    event.stopPropagation();
    return copyCommand(id);
  }, 'copy', 'square prompt-copy');
}
async function copyCommand(id) {
  const origin = topic;
  const path = data.paths?.[id];
  if (!path) return notify('未获取到路径，请刷新后重试。');
  const command = `/ai-study ${path}`;
  try {
    await navigator.clipboard.writeText(command);
    if (origin !== topic) return;
    notify('伴学命令已复制，请粘贴给当前 Agent。');
  } catch {
    if (origin !== topic || dialog.open) return;
    const input = el('textarea', '');
    input.rows = 4;
    input.readOnly = true;
    input.value = command;
    editor('请手动复制伴学命令', el('label', 'editor', '自动复制失败。', input));
    input.select();
  }
}
refresh(true);
