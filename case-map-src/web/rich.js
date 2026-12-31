const emoji = {
  ok: "👌", ok_hand: "👌", white_check_mark: "✅", check: "✅", heavy_check_mark: "✔️",
  ballot_box_with_check: "☑️", x: "❌", cross: "❌", no_entry: "⛔", warning: "⚠️",
  bug: "🐛", fire: "🔥", rocket: "🚀", star: "⭐", star2: "🌟", sparkles: "✨",
  heart: "❤️", broken_heart: "💔", smile: "😄", grin: "😁", joy: "😂", wink: "😉",
  blush: "😊", cry: "😢", sob: "😭", angry: "😠", thinking: "🤔", eyes: "👀",
  thumbsup: "👍", "+1": "👍", thumbsdown: "👎", "-1": "👎", clap: "👏", tada: "🎉",
  wave: "👋", pray: "🙏", muscle: "💪", "100": "💯", zap: "⚡", boom: "💥",
  bulb: "💡", memo: "📝", pencil: "📝", pushpin: "📌", mag: "🔍", link: "🔗",
  lock: "🔒", key: "🔑", wrench: "🔧", gear: "⚙️", package: "📦", test_tube: "🧪",
  book: "📖", clipboard: "📋", hourglass: "⌛", alarm_clock: "⏰", clock: "🕒",
  question: "❓", exclamation: "❗", information_source: "ℹ️", bell: "🔔", dart: "🎯",
  red_circle: "🔴", yellow_circle: "🟡", green_circle: "🟢", large_blue_circle: "🔵",
};

// 只写入白名单中的单个 CSS 属性；不接受 URL、变量、转义或任意函数。
const color = /^(?:[a-z]+|#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?:rgb|hsl)a?\([\d.,% /+-]+\))$/i;
const styles = new Map([
  ["color", color], ["background-color", color],
  ["font-weight", /^(?:normal|bold|[1-9]00)$/i],
  ["font-style", /^(?:normal|italic)$/i],
  ["text-decoration", /^(?:none|underline|line-through)$/i],
]);

function applyStyle(element, source) {
  for (const declaration of source.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const key = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (styles.get(key)?.test(value)) element.style.setProperty(key, value);
  }
}

// DOM 和纯文本走同一解析路径。仅创建固定元素，链接和图片只显示标签。
function child(parent, tag, cls) {
  if (!parent) return null;
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  parent.append(element);
  return element;
}

const marks = new Map([
  ["**", "strong"], ["__", "strong"], ["*", "em"], ["_", "em"],
  ["~~", "del"], ["==", "mark"], ["`", "code"],
]);

function inline(parent, text, depth = 0) {
  let result = "";
  function literal(value) {
    if (!value) return;
    result += value;
    parent?.append(value);
  }
  if (depth >= 12) {
    literal(text);
    return result;
  }
  const tokens = /\\[\\`*_[\]~!#=<>:]|:[\w+-]{1,40}:|<span(?:[ \t]+style\s*=\s*(?:"([^"]*)"|'([^']*)'))?\s*>|!?\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)|\*{1,2}|_{1,2}|~~|==|`/gi;
  const spanEnd = /<\/span>/gi;
  let cursor = 0;
  for (let match; (match = tokens.exec(text));) {
    const [token, double, single, label] = match;
    const start = tokens.lastIndex;
    literal(text.slice(cursor, match.index));
    cursor = start;
    if (token.startsWith("\\")) {
      literal(token.slice(1));
    } else if (token.startsWith(":")) {
      const key = token.slice(1, -1).toLowerCase();
      literal(Object.hasOwn(emoji, key) ? emoji[key] : token);
    } else if (label !== undefined) {
      result += inline(child(parent, "span", "rich-link"), label, depth + 1);
    } else {
      const span = token.startsWith("<");
      const closing = span ? "</span>" : token;
      spanEnd.lastIndex = start;
      const end = span ? (spanEnd.exec(text)?.index ?? -1) : text.indexOf(closing, start);
      if (end < 0 || (!span && (end === start || (token.startsWith("_") &&
          /\w/.test(text[match.index - 1] || "") && /\w/.test(text[start] || ""))))) {
        literal(token);
        continue;
      }
      const element = child(parent, span ? "span" : marks.get(token));
      if (span && element) applyStyle(element, double ?? single ?? "");
      const body = text.slice(start, end);
      if (token === "`") {
        element?.append(body);
        result += body;
      } else {
        result += inline(element, body, depth + 1);
      }
      cursor = tokens.lastIndex = end + closing.length;
    }
  }
  literal(text.slice(cursor));
  return result;
}

function markdown(parent, text) {
  let fenced = false;
  const lines = [];
  for (const line of text.split(/\r\n?|\n/)) {
    if (/^ {0,3}```/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (lines.length) parent?.append("\n");
    if (fenced) {
      child(parent, "code", "rich-code")?.append(line);
      lines.push(line);
      continue;
    }
    const block = line.match(/^( {0,3})(#{1,6}|>|[-+*]|\d+\.)[ \t]+/);
    if (!block) {
      lines.push(inline(parent, line));
      continue;
    }
    const marker = block[2];
    const body = line.slice(block[0].length);
    if (marker.startsWith("#") || marker === ">") {
      const cls = marker === ">" ? "rich-quote" : "rich-heading";
      lines.push(inline(child(parent, "span", cls), body));
    } else {
      const prefix = block[1] + (marker.endsWith(".") ? marker : "•") + " ";
      parent?.append(prefix);
      lines.push(prefix + inline(parent, body));
    }
  }
  return lines.join("\n");
}

export function plainText(text) {
  return markdown(null, text);
}

export function renderMarkdown(element, text) {
  element.replaceChildren();
  element.classList.add("rich-text");
  markdown(element, text);
}

export function renderTags(element, tags) {
  element.replaceChildren();
  for (const tag of tags) {
    const chip = child(element, "span", "rich-tag");
    chip.append("#");
    inline(chip, tag);
  }
}
