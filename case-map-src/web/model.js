const MAX_DEPTH = 128;
let nextId = 1;

export function createNode(type, title) {
  if (type !== "group" && type !== "case") throw new Error("未知节点类型");
  return {
    id: String(nextId++), type, title, tags: [],
    description: "", checked: false, children: [],
  };
}

function fail(line, message) {
  throw new Error(`第 ${line} 行：${message}`);
}

function checkDepth(depth, line) {
  if (depth > MAX_DEPTH) fail(line, `节点深度不能超过 ${MAX_DEPTH}（根为 0）`);
}

// 先识别结构，再还原标题。只解释约定的转义，保留路径等文本中的其他反斜杠。
function readHeading(node, text, line) {
  let end = text.length;
  while (end > 0) {
    let cursor = end;
    while (cursor && text[cursor - 1] === " ") cursor--;
    if (!cursor) break;
    const start = text.lastIndexOf(" ", cursor - 1) + 1;
    const token = text.slice(start, cursor);
    if (!/^#\S+$/.test(token)) break;
    node.tags.push(token.slice(1));
    end = start - 1;
  }
  node.tags.reverse();
  if (end <= 0 || !text.slice(0, end).trim()) fail(line, "标题不能为空");
  node.title = text.slice(0, end).replace(/\\([\\#\[])/g, "$1");
}

export function parse(text) {
  const path = [];
  let descriptionLines = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    if (!raw.trim()) continue;
    const spaces = raw.match(/^ */)[0].length;
    const body = raw.slice(spaces);
    if (spaces % 2 || body.startsWith("\t")) fail(line, "每层缩进两个空格");

    if (body.startsWith("> ")) {
      if (!path.length || spaces !== (path.length - 1) * 2) {
        fail(line, "描述须紧随所属节点，根描述顶格，其他描述多缩进一级");
      }
      descriptionLines.push(body.slice(2));
      continue;
    }
    if (path.length) path.at(-1).description = descriptionLines.join("\n");
    descriptionLines = [];
    if (!path.length) {
      if (spaces || !body.startsWith("# ")) fail(line, "首行应为 # 标题");
      const root = createNode("group", "");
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
      if (typeof tag !== "string" || !tag || /\s/.test(tag)) fail(line, "标签不能为空或含空白");
    }
    if (typeof description !== "string" || description.includes("\r")) fail(line, "描述请用换行符 LF 分行");
    if (typeof checked !== "boolean" || (type === "group" && checked)) fail(line, "只有用例可标记通过");
    if (!Array.isArray(children) || (type === "case" && children.length)) fail(line, "子节点无效，用例必须是叶子");

    const indent = "  ".repeat(Math.max(0, depth - 1));
    const prefix = !depth ? "# " : type === "group" ? "- " : checked ? "- [x] " : "- [ ] ";
    const escaped = title.replaceAll("\\", "\\\\").replace(/(^| )#/g, "$1\\#").replace(/^(\s*)\[/, "$1\\[");
    lines.push(indent + prefix + escaped + tags.map(tag => ` #${tag}`).join(""));
    if (description) {
      for (const part of description.split("\n")) lines.push("  ".repeat(depth) + "> " + part);
    }
    for (const child of children) write(child, depth + 1);
  }
  write(root, 0);
  return lines.join("\n") + "\n";
}
