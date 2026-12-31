const MAX_DEPTH = 128;
let nextId = 1;

export function createNode(type, title) {
  if (type !== "group" && type !== "case") throw new Error("未知节点类型");
  return {
    id: String(nextId++), type, title, tags: [],
    description: "", checked: false, children: [], level: "", fields: {},
  };
}

function fail(line, message) {
  throw new Error(`第 ${line} 行：${message}`);
}

function checkDepth(depth, line) {
  if (depth > MAX_DEPTH) fail(line, `节点深度不能超过 ${MAX_DEPTH}（根为 0）`);
}

// 输入框可省略 #。完整 span 是一个标签，样式和正文中的空格不分词。
const spanTag = /<span(?:[ \t]+style[ \t]*=[ \t]*(?:"[^"\r\n]*"|'[^'\r\n]*'))?[ \t]*>[^\r\n]*?<\/span>/iy;

function tagEnd(text, start) {
  spanTag.lastIndex = start;
  if (spanTag.test(text) && (spanTag.lastIndex === text.length || /\s/.test(text[spanTag.lastIndex]))) {
    return spanTag.lastIndex;
  }
  while (start < text.length && !/\s/.test(text[start])) start++;
  return start;
}

export function parseTags(text) {
  const tags = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) { i++; continue; }
    if (text[i] === "#") i++;
    const end = tagEnd(text, i);
    if (end === i) throw new Error("请在 # 后填写标签名");
    tags.push(text.slice(i, end));
    i = end;
  }
  return tags;
}

// 只取末尾连续的标签，保留旧版标题空格及转义规则。
function readHeading(node, text, line) {
  let end = text.length;
  for (let i = 0; i < text.length;) {
    if (text[i] === " ") { i++; continue; }
    if (text[i] === "#") {
      const next = tagEnd(text, i + 1);
      if (next > i + 1 && (next === text.length || text[next] === " ")) {
        if (!node.tags.length) end = i - 1;
        node.tags.push(text.slice(i + 1, next));
        i = next;
        continue;
      }
    }
    node.tags.length = 0;
    end = text.length;
    while (i < text.length && text[i] !== " ") i++;
  }
  if (end <= 0 || !text.slice(0, end).trim()) fail(line, "标题不能为空");
  node.title = text.slice(0, end).replace(/\\([\\#\[])/g, "$1");
}

function isRecord(value) {
  return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

function isToggleLabel(label) {
  return typeof label === "string" && label.trim() !== "" && !/[\r\n\u2028\u2029]/.test(label);
}

function metadata(node, depth, line) {
  const { level = "", fields = {}, columns = [], mapColumns = [] } = node;
  if (typeof level !== "string" || (level && (node.type !== "case" || !/^L(?:\d+|X)$/.test(level)))) {
    fail(line, "仅用例可设置级别，格式为 L数字 或 LX");
  }
  if (!isRecord(fields) || Object.entries(fields).some(([name, value]) => !name.trim() || typeof value !== "string")) {
    fail(line, "fields 须为非空列名到字符串的对象");
  }
  const names = Array.isArray(columns) && new Set(columns);
  if (!names || (depth && columns.length) || names.size !== columns.length) {
    fail(line, "columns 仅可在根设置，须为不重复的列名数组");
  }
  for (const name of columns) {
    if (typeof name !== "string" || !name.trim()) fail(line, "列名须为非空字符串");
  }
  if ((depth && Object.hasOwn(node, "mapColumns")) || !Array.isArray(mapColumns)
      || new Set(mapColumns).size !== mapColumns.length || mapColumns.some(name => !names.has(name))) {
    fail(line, "mapColumns 仅可在根设置，须为 columns 中不重复的列名数组");
  }
  const data = {};
  if (columns.length) data.columns = columns;
  if (mapColumns.length) data.mapColumns = mapColumns;
  if (Object.hasOwn(node, "columnToggles")) {
    const { columnToggles } = node;
    if (depth || !isRecord(columnToggles)) fail(line, "columnToggles 仅可在根设置，须为对象");
    for (const [name, labels] of Object.entries(columnToggles)) {
      if (!names.has(name)) fail(line, "columnToggles 的列名须在 columns 中声明");
      if (!Array.isArray(labels) || labels.length !== 2 || labels[0] === labels[1]
          || !isToggleLabel(labels[0]) || !isToggleLabel(labels[1])) {
        fail(line, "columnToggles 的关、开文字须为两个不重复的非空单行字符串");
      }
    }
    if (Object.keys(columnToggles).length) data.columnToggles = columnToggles;
  }
  if (Object.hasOwn(node, "appearance")) {
    const { appearance } = node;
    if (depth || !isRecord(appearance)) fail(line, "appearance 仅可在根设置，须为对象");
    for (const [key, value] of Object.entries(appearance)) {
      if (key === "theme" && ["teal", "blue", "violet", "amber"].includes(value)) continue;
      if (key === "pattern" && ["dots", "grid", "plain", "lines"].includes(value)) continue;
      if (key === "color" && typeof value === "string" && /^#[\da-f]{6}$/i.test(value)) continue;
      fail(line, `appearance.${key} 无效`);
    }
    data.appearance = appearance;
  }
  if (level) data.level = level;
  if (Object.keys(fields).length) data.fields = fields;
  return data;
}

export function parse(text) {
  const path = [];
  let hasMetadata = false;
  let descriptionLines = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    if (!raw.trim()) continue;
    const spaces = raw.match(/^ */)[0].length;
    const body = raw.slice(spaces);
    if (spaces % 2 || body.startsWith("\t")) fail(line, "每层缩进两个空格");

    if (body.startsWith("<!--")) {
      if (!path.length || spaces !== (path.length - 1) * 2 || hasMetadata) {
        fail(line, "元数据须与所属节点描述同级，每节点限一行");
      }
      const match = body.match(/^<!--\s*case-map:\s*(.*?)\s*-->\s*$/);
      if (!match) fail(line, "元数据格式应为 <!-- case-map: {...} -->");
      let data;
      try { data = JSON.parse(match[1]); }
      catch { fail(line, "元数据不是有效 JSON"); }
      if (!isRecord(data) || Object.keys(data).some(key => !["level", "fields", "columns", "mapColumns", "columnToggles", "appearance"].includes(key))
          || (path.length > 1 && Object.hasOwn(data, "columns"))) fail(line, "元数据字段无效");
      const node = path.at(-1);
      Object.assign(node, data);
      metadata(node, path.length - 1, line);
      hasMetadata = true;
      continue;
    }
    if (body.startsWith("> ")) {
      if (!path.length || spaces !== (path.length - 1) * 2) {
        fail(line, "描述须紧随所属节点，根描述顶格，其他描述多缩进一级");
      }
      descriptionLines.push(body.slice(2));
      continue;
    }
    if (path.length) path.at(-1).description = descriptionLines.join("\n");
    hasMetadata = false;
    descriptionLines = [];
    if (!path.length) {
      if (spaces || !body.startsWith("# ")) fail(line, "首行应为 # 标题");
      const root = createNode("group", "");
      root.columns = [];
      root.mapColumns = [];
      root.columnToggles = {};
      readHeading(root, body.slice(2), line);
      path.push(root);
      continue;
    }

    if (!body.startsWith("- ")) fail(line, "应为分组、用例或描述，且只能有一个根标题");
    const depth = spaces / 2 + 1;
    checkDepth(depth, line);
    if (depth > path.length) fail(line, "缩进跳级，缺少父分组");
    path.length = depth;
    const parent = path.at(-1);
    if (parent.type === "case") fail(line, "用例不能包含子节点");

    const content = body.slice(2);
    const box = content.match(/^\[([ x])\] /);
    if (!box && /^\s*\[[\sxX-]*\]/.test(content)) {
      fail(line, "用例应以 [ ] 或 [x] 加空格开头；普通标题可用 \\[ 转义");
    }
    const node = createNode(box ? "case" : "group", "");
    node.checked = box?.[1] === "x";
    readHeading(node, box ? content.slice(box[0].length) : content, line);
    parent.children.push(node);
    path.push(node);
  }
  if (!path.length) fail(1, "缺少 # 标题");
  path.at(-1).description = descriptionLines.join("\n");
  return path[0];
}

export function serialize(root) {
  const lines = [];
  const seen = new Set();
  function write(node, depth) {
    const line = lines.length + 1;
    checkDepth(depth, line);
    if (!node || seen.has(node)) fail(line, "节点无效或重复引用");
    seen.add(node);
    const { type, title, tags, description, checked, children } = node;
    if (type !== "group" && !(depth && type === "case")) fail(line, "节点类型错误，根须为分组");
    if (typeof title !== "string" || !title.trim() || /[\r\n]/.test(title)) {
      fail(line, "标题须为非空单行文本");
    }
    if (!Array.isArray(tags)) fail(line, "标签须为数组");
    for (const tag of tags) {
      if (typeof tag !== "string" || !tag || tagEnd(tag, 0) !== tag.length) {
        fail(line, "标签不能为空；含空白时请使用完整 span");
      }
    }
    if (typeof description !== "string" || description.includes("\r")) fail(line, "描述请用换行符 LF 分行");
    if (typeof checked !== "boolean" || (type === "group" && checked)) fail(line, "只有用例可标记通过");
    if (!Array.isArray(children) || (type === "case" && children.length)) fail(line, "子节点无效，用例必须是叶子");

    const indent = "  ".repeat(Math.max(0, depth - 1));
    const prefix = !depth ? "# " : type === "group" ? "- " : checked ? "- [x] " : "- [ ] ";
    const escaped = title.replaceAll("\\", "\\\\").replace(/(^| )#/g, "$1\\#").replace(/^(\s*)\[/, "$1\\[");
    lines.push(indent + prefix + escaped + tags.map(tag => ` #${tag}`).join(""));
    const data = metadata(node, depth, line);
    if (Object.keys(data).length) {
      const json = JSON.stringify(data).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
      lines.push("  ".repeat(depth) + `<!-- case-map: ${json} -->`);
    }
    if (description) {
      for (const part of description.split("\n")) lines.push("  ".repeat(depth) + "> " + part);
    }
    for (const child of children) write(child, depth + 1);
  }
  write(root, 0);
  return lines.join("\n") + "\n";
}
