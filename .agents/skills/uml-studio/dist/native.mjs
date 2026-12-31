// src/native.ts
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { parse } from "parse5";
import { readFile } from "node:fs/promises";

// src/document.ts
import Ajv2 from "ajv";

// src/types.ts
var diagramTypes = ["activity", "sequence", "swimlane", "flowchart", "usecase", "class", "state", "component", "package", "architecture", "module", "deployment", "logical", "development", "process", "physical", "scenario", "fishbone", "milestone"];
var fishboneHeadStyles = ["classic", "fish", "slim", "shark", "roundfish", "carp", "sunfish", "triangle", "rounded", "label"];
var milestoneStatuses = ["not-started", "in-progress", "blocked", "completed"];
var milestonePriorities = ["normal", "high", "critical"];

// src/themes.ts
var base = {
  background: "#f1f7fb",
  surface: "#ffffff",
  text: "#193b56",
  muted: "#58758a",
  primary: "#2167a8",
  secondary: "#138e94",
  border: "#b4ccd9",
  fontFamily: "Microsoft YaHei, PingFang SC, Noto Sans CJK SC, Arial, sans-serif",
  fontSize: 16,
  fontWeight: 500,
  fontStyle: "normal",
  textDecoration: "none",
  lineWidth: 1.6,
  radius: 8,
  nodeWidth: 180,
  nodeHeight: 68,
  gap: 64
};
var themes = {
  yunlong: {
    ...base,
    background: "#ffffff",
    surface: "#fff3e6",
    text: "#333333",
    muted: "#555555",
    primary: "#262626",
    secondary: "#262626",
    border: "#808080",
    fontSize: 14,
    fontWeight: 400,
    radius: 3,
    lineWidth: 1,
    nodeWidth: 120,
    nodeHeight: 44,
    gap: 56,
    skin: "yunlong",
    swatches: ["#ffe8d0", "#f9d1cf", "#e7d0ff", "#afc8ec"]
  },
  mono: {
    ...base,
    background: "#ffffff",
    surface: "#ffffff",
    text: "#2d3142",
    muted: "#4f5d75",
    primary: "#4f5d75",
    secondary: "#8a94a6",
    border: "#2d3142",
    radius: 6,
    lineWidth: 1.2,
    palette: ["#2d3142", "#4f5d75", "#8a94a6", "#5a6580", "#b8bfca"],
    paletteMode: "tint",
    paletteBy: "auto"
  },
  industrial: { ...base, background: "#ffffff", surface: "#fff4e8", text: "#333333", muted: "#666666", primary: "#555555", secondary: "#d7a777", border: "#808080", radius: 2, lineWidth: 1.3 },
  business: {
    ...base,
    background: "#ffffff",
    surface: "#ffffff",
    text: "#0f172a",
    muted: "#475569",
    primary: "#1e40af",
    secondary: "#047857",
    border: "#cbd5e1",
    radius: 8,
    lineWidth: 1.7,
    palette: ["#1e40af", "#0e7490", "#047857", "#b45309", "#4338ca", "#be123c"],
    paletteMode: "tint",
    paletteBy: "auto"
  },
  slate: { ...base, background: "#f3f5f7", surface: "#ffffff", text: "#293544", muted: "#687687", primary: "#50647d", secondary: "#648a97", border: "#c4cdd7", radius: 4 },
  modern: {
    ...base,
    background: "#ffffff",
    surface: "#eff6ff",
    text: "#0f172a",
    muted: "#475569",
    primary: "#1d4ed8",
    secondary: "#059669",
    border: "#cbd5e1",
    radius: 10,
    lineWidth: 1.8,
    palette: ["#1d4ed8", "#0891b2", "#059669", "#d97706", "#4f46e5", "#e11d48", "#7c3aed", "#0d9488"],
    paletteMode: "tint",
    paletteBy: "auto"
  },
  ocean: { ...base },
  white: { ...base, background: "#ffffff", surface: "#ffffff", text: "#193b56", muted: "#526b7d", border: "#9bb7cc" },
  paper: { ...base, background: "#faf8f3", text: "#253248", muted: "#667286", primary: "#b35231", secondary: "#327781", border: "#cbd2d9" },
  forest: { ...base, background: "#f4f7ef", text: "#283b31", muted: "#67765d", primary: "#3b7153", secondary: "#99713b", border: "#c3d0bc" },
  blueprint: { ...base, background: "#edf3fc", surface: "#f9fbff", text: "#183f74", muted: "#567296", primary: "#245ba3", secondary: "#557ab4", border: "#9bb7d6", radius: 0, lineWidth: 1.3 },
  midnight: { ...base, background: "#17202c", surface: "#222f40", text: "#e5ebf2", muted: "#a5b4c8", primary: "#efa47b", secondary: "#80bec3", border: "#52627a" },
  lavender: { ...base, background: "#f6f2fc", surface: "#fefcff", text: "#42345f", muted: "#7b6c94", primary: "#7954ad", secondary: "#b075a4", border: "#d1c3e5", radius: 12 },
  rose: { ...base, background: "#fff4f5", surface: "#fffdfd", text: "#653c49", muted: "#987180", primary: "#b94868", secondary: "#b57a43", border: "#e8bdc9", radius: 10 },
  amber: { ...base, background: "#fff9eb", surface: "#fffef9", text: "#62451e", muted: "#927b56", primary: "#b87513", secondary: "#737f3c", border: "#e3c994", radius: 6 },
  mint: { ...base, background: "#eefbf6", surface: "#fbfffd", text: "#254e46", muted: "#60877b", primary: "#19866c", secondary: "#438fa6", border: "#b3ddcf", radius: 14 },
  vivid: {
    ...base,
    background: "#ffffff",
    surface: "#ffffff",
    text: "#0f172a",
    muted: "#475569",
    primary: "#1d4ed8",
    secondary: "#059669",
    border: "#cbd5e1",
    radius: 10,
    lineWidth: 1.8,
    palette: ["#2563eb", "#0891b2", "#059669", "#d97706", "#7c3aed", "#e11d48", "#4f46e5", "#0d9488"],
    paletteMode: "solid",
    paletteBy: "auto"
  },
  pastel: {
    ...base,
    background: "#ffffff",
    surface: "#ffffff",
    text: "#0f172a",
    muted: "#475569",
    primary: "#2563eb",
    secondary: "#10b981",
    border: "#cbd5e1",
    radius: 12,
    lineWidth: 1.7,
    palette: ["#3b82f6", "#06b6d4", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#6366f1", "#14b8a6"],
    paletteMode: "tint",
    paletteBy: "auto"
  },
  steel: {
    ...base,
    background: "#f8fafc",
    surface: "#ffffff",
    text: "#0f172a",
    muted: "#475569",
    primary: "#1e40af",
    secondary: "#0f766e",
    border: "#cbd5e1",
    radius: 8,
    lineWidth: 1.6,
    palette: ["#1d4ed8", "#0284c7", "#0d9488", "#475569", "#d97706", "#4f46e5"],
    paletteMode: "gradient",
    paletteBy: "auto"
  },
  aurora: {
    ...base,
    background: "#ffffff",
    surface: "#ffffff",
    text: "#0f172a",
    muted: "#475569",
    primary: "#4f46e5",
    secondary: "#0891b2",
    border: "#cbd5e1",
    radius: 10,
    lineWidth: 1.7,
    palette: ["#4f46e5", "#0284c7", "#059669", "#d97706", "#db2777", "#7c3aed"],
    paletteMode: "gradient",
    paletteBy: "auto"
  },
  neon: {
    ...base,
    background: "#111827",
    surface: "#1f2937",
    text: "#e5e7eb",
    muted: "#9ca3af",
    primary: "#38bdf8",
    secondary: "#34d399",
    border: "#334155",
    radius: 10,
    lineWidth: 1.7,
    palette: ["#22d3ee", "#34d399", "#f472b6", "#fbbf24", "#818cf8", "#a3e635"],
    paletteMode: "solid",
    paletteBy: "auto"
  }
};
var fontPresets = [
  { label: "\u4E2D\u6587\u65E0\u886C\u7EBF", value: base.fontFamily },
  { label: "\u7CFB\u7EDF\u65E0\u886C\u7EBF", value: "Segoe UI, Microsoft YaHei, PingFang SC, Arial, sans-serif" },
  { label: "\u601D\u6E90\u9ED1\u4F53", value: "Noto Sans CJK SC, Source Han Sans SC, Microsoft YaHei, sans-serif" },
  { label: "\u4E2D\u6587\u5B8B\u4F53", value: "Noto Serif CJK SC, Source Han Serif SC, SimSun, serif" },
  { label: "\u7ECF\u5178\u886C\u7EBF", value: "Georgia, Times New Roman, SimSun, serif" },
  { label: "\u7B49\u5BBD\u4EE3\u7801", value: "Cascadia Code, Consolas, Noto Sans Mono CJK SC, monospace" }
];
var colorPresets = [
  ["\u900F\u660E", "transparent"],
  ["\u7EAF\u767D", "#ffffff"],
  ["\u6696\u7EB8", "#faf8f3"],
  ["\u96FE\u84DD", "#f1f7fb"],
  ["\u8584\u8377\u767D", "#eefbf6"],
  ["\u85B0\u8863\u8349\u767D", "#f6f2fc"],
  ["\u73AB\u7470\u767D", "#fff4f5"],
  ["\u7425\u73C0\u767D", "#fff9eb"],
  ["\u58A8\u9ED1", "#202830"],
  ["\u5CA9\u7070", "#50647d"],
  ["\u94F6\u7070", "#c4cdd7"],
  ["\u5348\u591C", "#17202c"],
  ["\u6D77\u6D0B\u84DD", "#2167a8"],
  ["\u5B9D\u77F3\u84DD", "#245ba3"],
  ["\u5929\u7A7A\u84DD", "#438fa6"],
  ["\u9752\u7EFF", "#138e94"],
  ["\u8584\u8377\u7EFF", "#19866c"],
  ["\u68EE\u6797\u7EFF", "#3b7153"],
  ["\u6A44\u6984\u7EFF", "#737f3c"],
  ["\u7425\u73C0", "#b87513"],
  ["\u91D1\u9EC4", "#e5b641"],
  ["\u9676\u571F", "#b35231"],
  ["\u73CA\u745A", "#efa47b"],
  ["\u73AB\u7470", "#b94868"],
  ["\u8393\u7EA2", "#943c64"],
  ["\u85D5\u7D2B", "#b075a4"],
  ["\u85B0\u8863\u8349", "#7954ad"],
  ["\u6DF1\u7D2B", "#574287"],
  ["\u51B0\u9752", "#80bec3"],
  ["\u6D45\u7EFF", "#b3ddcf"],
  ["\u6D45\u84DD", "#b4ccd9"],
  ["\u6D45\u7D2B", "#d1c3e5"]
].map(([label2, value]) => ({ label: label2, value }));
var defaultTheme = "yunlong";
function resolveTheme(spec) {
  return { ...themes[spec.theme ?? defaultTheme], ...spec.style };
}
var layoutModes = [
  { label: "\u7D27\u51D1", value: "compact" },
  { label: "\u5747\u8861", value: "balanced" },
  { label: "\u5BBD\u677E", value: "spacious" },
  { label: "\u5206\u680F\u7F51\u683C", value: "grid" }
];
var layoutDefaults = {
  compact: { elementGap: 32, regionGap: 56, maxPerColumn: 0 },
  balanced: { elementGap: 56, regionGap: 96, maxPerColumn: 0 },
  spacious: { elementGap: 88, regionGap: 132, maxPerColumn: 0 },
  grid: { elementGap: 36, regionGap: 64, maxPerColumn: 3 }
};
function resolveLayout(spec) {
  const mode = spec.layout?.mode ?? "balanced";
  const defaults = layoutDefaults[mode];
  return {
    ...spec.layout,
    mode,
    elementGap: spec.layout?.elementGap ?? spec.style?.gap ?? defaults.elementGap,
    regionGap: spec.layout?.regionGap ?? spec.style?.gap ?? defaults.regionGap,
    maxPerColumn: spec.layout?.maxPerColumn ?? defaults.maxPerColumn
  };
}

// src/schema.ts
var str = { type: "string" };
var label = { type: "string", minLength: 1 };
var id = { type: "string", minLength: 1, pattern: "^[A-Za-z0-9_\\-:.]+$" };
var strings = { type: "array", items: str };
var object = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
var array = (items, minItems = 0) => ({ type: "array", items, minItems });
var num = (minimum, maximum) => ({ type: "number", minimum, maximum });
var integer = (minimum, maximum) => ({ type: "integer", minimum, maximum });
var en = (...values) => ({ type: "string", enum: values });
var color = { type: "string", pattern: "^(transparent|#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?)$" };
var style = object({
  ...Object.fromEntries(["background", "surface", "text", "muted", "primary", "secondary", "border"].map((key) => [key, color])),
  fontFamily: { type: "string", minLength: 1, pattern: "^[^<>;{}\\\\]+$" },
  fontSize: num(8, 48),
  fontWeight: integer(100, 900),
  fontStyle: en("normal", "italic"),
  textDecoration: en("none", "underline"),
  lineWidth: num(0.5, 8),
  radius: num(0, 32),
  nodeWidth: num(80, 600),
  nodeHeight: num(32, 300),
  gap: num(24, 240),
  palette: { type: "array", items: color, minItems: 1, maxItems: 16, description: "\u591A\u8272\u8C03\u8272\u677F\uFF1B\u5143\u7D20\u989C\u8272\u6309 paletteBy \u8F6E\u6362\u3002" },
  paletteMode: { ...en("mono", "tint", "solid", "gradient"), description: "mono \u5355\u8272\uFF1Btint \u6D45\u8272\u586B\u5145\u5F69\u8272\u63CF\u8FB9\uFF1Bsolid \u5B9E\u8272\u586B\u5145\uFF1Bgradient \u6E10\u53D8\u586B\u5145\u3002" },
  paletteBy: { ...en("auto", "group", "kind", "node"), description: "auto\uFF1A\u6709\u5206\u7EC4/\u6CF3\u9053\u6309\u5206\u7EC4\uFF0C\u5426\u5219\u6309\u8282\u70B9\u987A\u5E8F\u3002" },
  grid: { type: "boolean", description: "\u753B\u5E03\u7F51\u683C\u80CC\u666F\uFF1B\u9ED8\u8BA4\u5173\u95ED\u3002" }
});
var edgeArrow = en("none", "arrow", "open", "triangle", "circle", "cross");
var coordinate = num(-1e6, 1e6);
var point = object({ x: coordinate, y: coordinate }, ["x", "y"]);
var adjustmentAnchor = object({ x: num(0, 1), y: num(0, 1) }, ["x", "y"]);
var adjustmentMap = (values) => ({
  type: "object",
  propertyNames: { type: "string", minLength: 1, pattern: "^[A-Za-z0-9_./:-]+$" },
  additionalProperties: values
});
var adjustments = object({
  elements: {
    ...adjustmentMap({ oneOf: [
      { ...object({ cx: coordinate, cy: coordinate, width: num(8, 1e5), height: num(8, 1e5) }, ["cx", "cy"]), description: "\u63A8\u8350\uFF1A\u5143\u7D20\u89C6\u89C9\u4E2D\u5FC3\u7684\u7EDD\u5BF9\u5750\u6807\uFF08\u56FE\u5185\u903B\u8F91\u5750\u6807\uFF0C\u5373 [data-layout-root] \u5750\u6807\u7CFB\uFF09\uFF0C\u5143\u7D20\u88AB\u56FA\u5B9A\uFF1B\u5176\u4F59\u5143\u7D20\u81EA\u52A8\u5E03\u5C40\u5E76\u907F\u8BA9\u3002\u8282\u70B9 / \u5206\u7EC4\u53EF\u53E6\u8BBE width\u3001height \u624B\u52A8\u5C3A\u5BF8\uFF1A\u8282\u70B9\u4E0D\u5C0F\u4E8E\u81EA\u52A8\u5C3A\u5BF8\uFF0C\u5206\u7EC4\u4E0D\u5C0F\u4E8E\u5176\u6210\u5458\u8303\u56F4\u3002" },
      { ...object({ dx: coordinate, dy: coordinate }, ["dx", "dy"]), description: "\u517C\u5BB9\u65E7\u683C\u5F0F\uFF1A\u76F8\u5BF9\u81EA\u52A8\u5E03\u5C40\u4F4D\u7F6E\u7684\u504F\u79FB\uFF0C\u968F\u81EA\u52A8\u5E03\u5C40\u6F02\u79FB\u3002" },
      { ...point, description: "\u517C\u5BB9\u65E7\u683C\u5F0F\uFF1A\u5143\u7D20\u5DE6\u4E0A\u89D2\uFF08\u65F6\u5E8F/\u9C7C\u9AA8\u4E3A\u6E32\u67D3\u951A\u70B9\uFF09\u7684\u7EDD\u5BF9\u5750\u6807\uFF0C\u5143\u7D20\u88AB\u56FA\u5B9A\u3002" }
    ] }),
    description: "\u5143\u7D20\u4F4D\u7F6E\u8C03\u6574\uFF0C\u952E\u5982 nodes/<id>\u3001groups/<id>\u3001lanes/<id>\u3001edge-labels/<edgeKey>/<main|from|to>\u3001participants/<id>\u3001messages/<index>\u3001fragments/<index>\u3001fishbone/effect\u3001fishbone/categories/<id>\u3002"
  },
  edges: adjustmentMap(object({ waypoints: array(point), sourceAnchor: adjustmentAnchor, targetAnchor: adjustmentAnchor }, ["waypoints"]))
});
var layout = object({
  mode: { ...en(...layoutModes.map((mode) => mode.value)), default: "balanced" },
  edgeCrossing: { ...en("bridge", "plain"), default: "bridge", description: "\u8282\u70B9\u56FE\u8FDE\u7EBF\u4EA4\u53C9\u8868\u793A\uFF1Abridge \u4E3A\u62F1\u6865\u5F62\u8DF3\u7EBF\uFF0Cplain \u4E3A\u65E0\u5706\u70B9\u76F4\u63A5\u4EA4\u53C9\uFF1B\u4E24\u8005\u90FD\u8868\u793A\u4E0D\u76F8\u8FDE\u3002" },
  horizontalStagger: { type: "boolean", default: false, description: "\u6D41\u7A0B\u3001\u6D3B\u52A8\u3001\u6CF3\u9053\u56FE\u4E2D\uFF0C\u8DE8\u5217\u76F8\u8FDE\u5143\u7D20\u6CBF\u6D41\u7A0B\u65B9\u5411\u9519\u5F00\uFF1Bfalse \u4FDD\u6301\u6C34\u5E73\u5BF9\u9F50\u4F18\u5148\u3002" },
  regionArrangement: { ...en("auto", "row"), default: "auto", description: "\u540C\u7EA7\u5206\u7EC4\u533A\u57DF\u6392\u5217\uFF1Aauto \u6309\u533A\u57DF\u95F4\u5173\u7CFB\u5206\u884C / \u5206\u5217\u5E76\u63A7\u5236\u6574\u56FE\u5BBD\u9AD8\u6BD4\uFF1Brow \u6309\u58F0\u660E\u987A\u5E8F\u6392\u6210\u4E00\u884C\uFF08\u65E7\u7248\u884C\u4E3A\uFF09\u3002" },
  adjustments,
  showTitle: { type: "boolean", default: false },
  maxWidth: num(0, 1e5),
  maxHeight: num(0, 1e5),
  regionGap: num(0, 600),
  elementGap: num(8, 400),
  maxPerColumn: integer(0, 30),
  nodeMaxWidth: num(0, 1e5),
  nodeMaxHeight: num(0, 1e5),
  autonumber: { type: "boolean", default: true, description: "\u65F6\u5E8F\u56FE\u6D88\u606F\u7F16\u53F7\uFF1BMermaid \u5BFC\u5165\u9ED8\u8BA4\u5173\u95ED\u3002" }
});
var cause = object({ label, children: array({ $ref: "#/definitions/cause" }) }, ["label"]);
var nonzeroMultipleOfFour = "(?:0[48]|[2468][048]|[13579][26])";
var leapYear = `(?:[0-9]{2}${nonzeroMultipleOfFour}|${nonzeroMultipleOfFour}00)`;
var calendarDate = {
  type: "string",
  minLength: 10,
  maxLength: 10,
  pattern: `^(?!0000)(?:[0-9]{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12][0-9]|3[01])|(?:0[469]|11)-(?:0[1-9]|[12][0-9]|30)|02-(?:0[1-9]|1[0-9]|2[0-8]))|${leapYear}-02-29)$`,
  description: "\u6709\u6548\u7684 YYYY-MM-DD \u65E5\u5386\u65E5\u671F\uFF0C\u5E74\u4EFD\u4ECE 0001 \u8D77\u3002"
};
var milestoneItem = object({
  id,
  label,
  plannedDate: calendarDate,
  actualDate: calendarDate,
  progress: num(0, 100),
  status: en(...milestoneStatuses),
  owner: str,
  phase: str,
  note: str,
  deliverable: str,
  priority: en(...milestonePriorities)
}, ["id", "label", "plannedDate"]);
var milestoneKeyDate = object({ date: calendarDate, label, note: str }, ["date", "label"]);
var specSchema = {
  ...object({
    version: { const: 1 },
    id,
    type: { type: "string", enum: diagramTypes },
    title: label,
    description: str,
    theme: en(...Object.keys(themes)),
    style,
    layout,
    direction: en("TB", "LR"),
    nodes: array(object({ id, label, kind: en("action", "decision", "start", "end", "fork", "join", "actor", "usecase", "class", "interface", "component", "package", "database", "server", "queue", "state", "note", "image", "terminal", "subroutine", "io", "hexagon", "circle", "trapezoid"), src: { type: "string", pattern: "^data:image/", maxLength: 7340032, description: "kind 'image' \u7684\u56FE\u7247\u5185\u5BB9\uFF0C\u4EC5\u63A5\u53D7 data:image/ URL\uFF08\u7EA6 5MB \u4E0A\u9650\uFF09\u3002" }, width: num(8, 1e4), height: num(8, 1e4), detail: str, stereotype: str, attributes: strings, operations: strings, group: id, lane: id, style }, ["id", "label"])),
    edges: array(object({ id, from: id, to: id, label: str, kind: en("flow", "association", "dependency", "include", "extend", "inheritance", "realization", "aggregation", "composition"), dashed: { type: "boolean" }, fromLabel: str, toLabel: str, arrow: edgeArrow, startArrow: edgeArrow, thick: { type: "boolean" } }, ["from", "to"])),
    groups: array(object({ id, label, parent: id, kind: en("boundary", "package", "node") }, ["id", "label"])),
    lanes: array(object({ id, label }, ["id", "label"])),
    participants: array(object({ id, label, kind: en("actor", "participant", "database", "boundary", "control", "entity", "collections", "queue") }, ["id", "label"])),
    boxes: array(object({ label: str, participants: array(id, 1), color }, ["label", "participants"])),
    messages: array(object({ from: id, to: id, label: str, kind: en("sync", "async", "return", "create", "destroy", "note", "divider"), activate: { type: "boolean" }, deactivate: { type: "boolean" }, arrow: en("filled", "open", "none", "cross"), dashed: { type: "boolean" }, bidirectional: { type: "boolean" }, position: en("left", "right", "over") }, ["from", "to", "label"])),
    fragments: array(object({ kind: en("alt", "opt", "loop", "par", "critical", "break", "rect"), label: str, from: { type: "integer", minimum: 0 }, to: { type: "integer", minimum: 0 }, elseAt: { type: "integer", minimum: 0 }, elseLabel: str, elses: array(object({ at: { type: "integer", minimum: 0 }, label: str }, ["at"])), color }, ["kind", "label", "from", "to"])),
    fishbone: object({ effect: label, headStyle: { ...en(...fishboneHeadStyles), default: "classic", description: "\u9ED8\u8BA4\u4FDD\u7559\u539F\u7248\u9C7C\u5934\u4E0E\u6BD4\u4F8B\uFF1B\u5176\u4F59\u8F6E\u5ED3\u4EC5\u5728\u663E\u5F0F\u9009\u62E9\u65F6\u5E94\u7528\uFF0C\u4E0D\u6539\u53D8\u539F\u56E0\u7ED3\u6784\u3002" }, categories: array(object({ id, label, causes: array({ $ref: "#/definitions/cause" }, 1) }, ["id", "label", "causes"]), 1) }, ["effect", "categories"]),
    milestone: object({ asOfDate: calendarDate, keyDates: { ...array(milestoneKeyDate), description: "\u65F6\u95F4\u8F74\u4E0A\u7684\u547D\u540D\u5173\u952E\u65F6\u95F4\u70B9\uFF08\u5982 PI01\u3001\u5C01\u7248\u65E5\uFF09\uFF0C\u4EC5\u4F5C\u6807\u6CE8\uFF0C\u4E0D\u53C2\u4E0E\u7EDF\u8BA1\u4E0E\u903E\u671F\u5224\u5B9A\u3002" }, items: { ...array(milestoneItem, 1), description: "\u6BCF\u9879\u91CC\u7A0B\u7891\u7684 ID \u5FC5\u987B\u552F\u4E00\u3002" } }, ["items"])
  }, ["version", "type", "title"]),
  allOf: [
    { if: { properties: { type: { const: "sequence" } } }, then: { required: ["participants", "messages"], properties: { participants: { minItems: 1 }, messages: { minItems: 1 } } } },
    { if: { properties: { type: { const: "fishbone" } } }, then: { required: ["fishbone"] } },
    {
      if: { properties: { type: { const: "milestone" } } },
      then: { required: ["milestone"], properties: { nodes: false, edges: false, groups: false, lanes: false, participants: false, messages: false, boxes: false, fragments: false, fishbone: false } },
      else: { properties: { milestone: false } }
    },
    { if: { properties: { type: { not: { enum: ["sequence", "fishbone", "milestone"] } } } }, then: { required: ["nodes"], properties: { nodes: { minItems: 1 } } } },
    { if: { properties: { type: { const: "swimlane" } } }, then: { required: ["lanes"], properties: { lanes: { minItems: 1 } } } }
  ]
};
var diagramSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://office-skill.local/uml-studio/diagram.schema.json",
  ...specSchema,
  definitions: { cause }
};
var documentSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://office-skill.local/uml-studio/document.schema.json",
  ...object({ version: { const: 1 }, title: label, diagrams: array({ $ref: "#/definitions/diagram" }, 1) }, ["version", "title", "diagrams"]),
  definitions: { cause, diagram: specSchema }
};

// src/validate.ts
import Ajv from "ajv";
var check = new Ajv({ allErrors: true, strict: false }).compile(diagramSchema);
function unique(items, name) {
  const ids = /* @__PURE__ */ new Set();
  for (const item of items) {
    if (ids.has(item.id)) throw new Error(`${name}\u5B58\u5728\u91CD\u590D ID\uFF1A${item.id}`);
    ids.add(item.id);
  }
  return ids;
}
function validateSpec(value) {
  if (!check(value)) throw new Error(`JSON \u6570\u636E\u65E0\u6548\uFF1A${check.errors?.map((e) => `${e.instancePath || "/"} ${e.message}${e.keyword === "additionalProperties" ? ` (${e.params.additionalProperty})` : ""}`).join("\uFF1B")}`);
  const spec = value;
  const nodes = unique(spec.nodes ?? [], "\u8282\u70B9"), groups = unique(spec.groups ?? [], "\u5206\u7EC4"), lanes = unique(spec.lanes ?? [], "\u6CF3\u9053");
  unique((spec.edges ?? []).filter((edge) => !!edge.id), "\u8FDE\u7EBF");
  unique((spec.edges ?? []).map((edge, index) => ({ id: edge.id ?? `edge-${index}` })), "\u8FDE\u7EBF\u8C03\u6574\u952E");
  for (const [key, adjustment] of Object.entries(spec.layout?.adjustments?.elements ?? {})) {
    if (Object.values(adjustment).some((number2) => !Number.isFinite(number2))) throw new Error(`\u5143\u7D20\u8C03\u6574 ${key} \u5FC5\u987B\u4F7F\u7528\u6709\u9650\u5750\u6807`);
  }
  for (const [key, adjustment] of Object.entries(spec.layout?.adjustments?.edges ?? {})) {
    const points = [adjustment.sourceAnchor, adjustment.targetAnchor, ...adjustment.waypoints];
    if (points.some((point2) => point2 && (!Number.isFinite(point2.x) || !Number.isFinite(point2.y)))) throw new Error(`\u8FDE\u7EBF\u8C03\u6574 ${key} \u5FC5\u987B\u4F7F\u7528\u6709\u9650\u5750\u6807`);
  }
  for (const group of spec.groups ?? []) {
    if (nodes.has(group.id) || lanes.has(group.id)) throw new Error(`\u5206\u7EC4 ID \u4E0E\u8282\u70B9\u6216\u6CF3\u9053\u51B2\u7A81\uFF1A${group.id}`);
    const seen = /* @__PURE__ */ new Set([group.id]);
    let parent = group.parent;
    while (parent) {
      if (!groups.has(parent)) throw new Error(`\u5206\u7EC4 ${group.id} \u7684\u7236\u5206\u7EC4\u4E0D\u5B58\u5728\uFF1A${parent}`);
      if (seen.has(parent)) throw new Error(`\u5206\u7EC4\u5B58\u5728\u5FAA\u73AF\u5305\u542B\uFF1A${group.id}`);
      seen.add(parent);
      parent = spec.groups.find((g) => g.id === parent)?.parent;
    }
  }
  for (const lane of spec.lanes ?? []) if (nodes.has(lane.id)) throw new Error(`\u6CF3\u9053 ID \u4E0E\u8282\u70B9\u51B2\u7A81\uFF1A${lane.id}`);
  for (const node of spec.nodes ?? []) {
    if (node.src !== void 0) {
      if (!node.src.startsWith("data:image/")) throw new Error(`\u56FE\u7247\u8282\u70B9 ${node.id} \u7684 src \u53EA\u652F\u6301 data:image/ \u5F00\u5934\u7684\u5185\u5D4C\u56FE\u7247`);
      if (node.src.length > 7340032) throw new Error(`\u56FE\u7247\u8282\u70B9 ${node.id} \u7684\u56FE\u7247\u8D85\u8FC7\u7EA6 5MB \u4E0A\u9650\uFF0C\u8BF7\u538B\u7F29\u540E\u518D\u7C98\u8D34`);
    }
    if (node.kind === "image" && !node.src) throw new Error(`\u56FE\u7247\u8282\u70B9 ${node.id} \u7F3A\u5C11 src \u56FE\u7247\u5185\u5BB9`);
    if (node.group && !groups.has(node.group)) throw new Error(`\u8282\u70B9 ${node.id} \u7684\u5206\u7EC4\u4E0D\u5B58\u5728\uFF1A${node.group}`);
    if (node.lane && !lanes.has(node.lane)) throw new Error(`\u8282\u70B9 ${node.id} \u7684\u6CF3\u9053\u4E0D\u5B58\u5728\uFF1A${node.lane}`);
    if (node.group && node.lane) throw new Error(`\u8282\u70B9 ${node.id} \u4E0D\u80FD\u540C\u65F6\u8BBE\u7F6E group \u548C lane`);
    if (spec.type === "swimlane" && !node.lane) throw new Error(`\u6CF3\u9053\u56FE\u8282\u70B9 ${node.id} \u5FC5\u987B\u6307\u5B9A lane`);
  }
  for (const edge of spec.edges ?? []) if (!nodes.has(edge.from) || !nodes.has(edge.to)) throw new Error(`\u8FDE\u7EBF\u7AEF\u70B9\u4E0D\u5B58\u5728\uFF1A${edge.from} \u2192 ${edge.to}`);
  if (spec.type === "sequence") {
    const participants = unique(spec.participants, "\u53C2\u4E0E\u8005");
    for (const [i, m] of spec.messages.entries()) if (!participants.has(m.from) || !participants.has(m.to)) throw new Error(`\u7B2C ${i + 1} \u6761\u6D88\u606F\u5F15\u7528\u4E0D\u5B58\u5728\u7684\u53C2\u4E0E\u8005`);
    for (const f of spec.fragments ?? []) {
      if (f.from > f.to || f.to >= spec.messages.length) throw new Error(`\u7EC4\u5408\u7247\u6BB5 ${f.label} \u7684\u6D88\u606F\u8303\u56F4\u65E0\u6548`);
      const branches = [...f.elseAt !== void 0 ? [f.elseAt] : [], ...(f.elses ?? []).map((item) => item.at)];
      if (branches.length && (!["alt", "par", "critical"].includes(f.kind) || branches.some((at) => at <= f.from || at > f.to))) throw new Error(`\u7EC4\u5408\u7247\u6BB5 ${f.label} \u7684 elseAt \u65E0\u6548\uFF08\u542B elses \u5206\u652F\u4F4D\u7F6E\uFF09`);
    }
    for (const box of spec.boxes ?? []) for (const id2 of box.participants) if (!participants.has(id2)) throw new Error(`\u53C2\u4E0E\u8005\u5206\u7EC4 ${box.label} \u5F15\u7528\u4E0D\u5B58\u5728\u7684\u53C2\u4E0E\u8005\uFF1A${id2}`);
  }
  if (spec.fishbone) unique(spec.fishbone.categories, "\u9C7C\u9AA8\u5206\u7C7B");
  if (spec.type !== "sequence" && (spec.participants || spec.messages || spec.fragments || spec.boxes)) throw new Error("\u53EA\u6709 sequence \u53EF\u4EE5\u4F7F\u7528 participants/messages/fragments/boxes");
  if (spec.type !== "fishbone" && spec.fishbone) throw new Error("\u53EA\u6709 fishbone \u53EF\u4EE5\u4F7F\u7528 fishbone \u6570\u636E");
  if (spec.type === "sequence" || spec.type === "fishbone") {
    if (spec.nodes || spec.edges || spec.groups || spec.lanes) throw new Error(`${spec.type} \u4E0D\u80FD\u5305\u542B\u56FE\u8282\u70B9\u3001\u8FDE\u7EBF\u6216\u5206\u7EC4\u5B57\u6BB5`);
  }
  if (spec.type === "milestone") {
    const { items } = spec.milestone;
    unique(items, "\u91CC\u7A0B\u7891");
    for (const item of items) if (item.progress !== void 0 && !Number.isFinite(item.progress)) {
      throw new Error(`\u91CC\u7A0B\u7891 ${item.id} \u7684 progress \u5FC5\u987B\u662F 0\u2013100 \u7684\u6709\u9650\u6570\u503C`);
    }
  }
  return spec;
}

// src/document.ts
var checkDocument = new Ajv2({
  allErrors: true,
  strict: false
}).compile(documentSchema);
function validateDocument(input) {
  if (!checkDocument(input))
    throw new Error(
      `\u591A\u56FE\u6587\u6863\u65E0\u6548\uFF1A${checkDocument.errors?.map((error) => `${error.instancePath || "/"} ${error.message}`).join("\uFF1B")}`
    );
  const ids = /* @__PURE__ */ new Set();
  for (const [index, spec] of input.diagrams.entries()) {
    try {
      validateSpec(spec);
    } catch (error) {
      throw new Error(
        `\u7B2C ${index + 1} \u5F20\u56FE\uFF1A${error instanceof Error ? error.message : error}`
      );
    }
    if (spec.id) {
      if (ids.has(spec.id)) throw new Error(`\u56FE\u5F62\u5B58\u5728\u91CD\u590D ID\uFF1A${spec.id}`);
      ids.add(spec.id);
    }
  }
  return input;
}
function normalizeDocument(input) {
  if (input && typeof input === "object" && "diagrams" in input)
    return validateDocument(input);
  const spec = validateSpec(input);
  return { version: 1, title: spec.title, diagrams: [spec] };
}

// src/graph.ts
import ELK from "elkjs/lib/elk.bundled.js";

// src/svg.ts
var figureNumber = 0;
function esc(value) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\uFFFD").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function number(value) {
  return String(Math.round((Number.isFinite(value) ? value : 0) * 1e3) / 1e3);
}
function paint(value, fallback) {
  return /^(?:#[\da-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([\d\s.,%+\-/]+\)|[a-z]+)$/i.test(value.trim()) ? value.trim() : fallback;
}
function textLineHeight(size) {
  return size * 1.4;
}
function text(x, y, label2, theme, options = {}) {
  return positionedText(x, y, label2, theme, options, false);
}
function textBlock(x, top, label2, theme, options = {}) {
  return positionedText(x, top + (options.size ?? theme.fontSize) * 0.98, label2, theme, options, true);
}
function positionedText(x, baseline, label2, theme, options, absoluteLines) {
  const size = options.size ?? theme.fontSize;
  const anchor = options.anchor === "start" || options.anchor === "end" ? options.anchor : "middle";
  const fill = paint(options.fill ?? theme.text, "#202830");
  const lines = label2.replace(/\r\n?/g, "\n").split("\n");
  const weight = Math.max(100, Math.min(900, (options.weight ?? 400) + (theme.fontWeight - 400)));
  const spans = lines.map((line2, index) => {
    const position = absoluteLines ? `y="${number(baseline + index * textLineHeight(size))}"` : `dy="${index ? number(textLineHeight(size)) : "0"}"`;
    return `<tspan x="${number(x)}" ${position}>${esc(line2)}</tspan>`;
  }).join("");
  return `<text x="${number(x)}" y="${number(baseline)}" fill="${esc(fill)}" font-family="${esc(theme.fontFamily)}" font-size="${number(size)}" font-weight="${number(weight)}" font-style="${theme.fontStyle === "italic" ? "italic" : "normal"}" text-decoration="${theme.textDecoration === "underline" ? "underline" : "none"}" text-anchor="${anchor}" xml:space="preserve">${spans}</text>`;
}
function gridLayer(prefix, width, height) {
  const minor = `${prefix}-grid-minor`, major = `${prefix}-grid-major`;
  return `<defs><pattern id="${minor}" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0 V10 M0 10 H10" fill="none" stroke="#f4f4f4" stroke-width="1"/></pattern><pattern id="${major}" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="url(#${minor})"/><path d="M40 0 V40 M0 40 H40" fill="none" stroke="#e8e8e8" stroke-width="1"/></pattern></defs><rect class="uml-grid" width="${width}" height="${height}" fill="url(#${major})" pointer-events="none"/>`;
}
function frame(spec, theme, width, height, body) {
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  const scale = Math.min(1, spec.layout?.maxWidth ? spec.layout.maxWidth / w : 1, spec.layout?.maxHeight ? spec.layout.maxHeight / h : 1);
  const physicalWidth = w * scale, physicalHeight = h * scale;
  const prefix = `uml-figure-${++figureNumber}`;
  const summary = spec.type === "sequence" ? `${spec.title}\uFF0C\u5305\u542B ${(spec.participants ?? []).length} \u4F4D\u53C2\u4E0E\u8005\u3001${(spec.messages ?? []).length} \u6761\u6D88\u606F\u7684\u65F6\u5E8F\u56FE\u3002` : spec.type === "fishbone" ? `${spec.title}\uFF0C\u4EE5\u201C${spec.fishbone?.effect ?? spec.title}\u201D\u4E3A\u7ED3\u679C\uFF0C\u5305\u542B ${(spec.fishbone?.categories ?? []).length} \u4E2A\u539F\u56E0\u7C7B\u522B\u7684\u9C7C\u9AA8\u56FE\u3002` : spec.type === "milestone" ? `${spec.title}\uFF0C\u5305\u542B ${spec.milestone?.items.length ?? 0} \u4E2A\u91CC\u7A0B\u7891\u7684\u9879\u76EE\u91CC\u7A0B\u7891\u56FE\u3002` : `${spec.title}\uFF0C\u5305\u542B ${(spec.nodes ?? []).length} \u4E2A\u8282\u70B9\u3001${(spec.edges ?? []).length} \u6761\u5173\u7CFB\u7684 ${spec.type} \u56FE\u3002`;
  const description = spec.description || summary;
  const ids = /* @__PURE__ */ new Map();
  for (const element of body.matchAll(/<[^>]*>/g)) {
    for (const attribute of element[0].matchAll(/\sid=(["'])([^"']+)\1/g)) ids.set(attribute[2], `${prefix}-body-${attribute[2]}`);
  }
  const isolatedBody = body.replace(/<[^>]*>/g, (element) => element.replace(/(\s)id=(["'])([^"']+)\2/g, (_match, space, quote, id2) => `${space}id=${quote}${ids.get(id2)}${quote}`).replace(/(\s(?:fill|stroke|marker-start|marker-mid|marker-end|filter|clip-path|mask|style)=)(["'])([\s\S]*?)\2/g, (_match, attribute, quote, value) => {
    const references = value.replace(/url\(\s*(?:(["'])#([^"']+)\1|#([^\s)]+))\s*\)/g, (_url, _innerQuote, quotedId, bareId) => {
      const id2 = quotedId ?? bareId;
      return `url(#${ids.get(id2) ?? `${prefix}-body-${id2}`})`;
    });
    return `${attribute}${quote}${references}${quote}`;
  }).replace(/(\s(?:xlink:)?href=)(["'])#([^"']+)\2/g, (_match, attribute, quote, id2) => `${attribute}${quote}#${ids.get(id2) ?? `${prefix}-body-${id2}`}${quote}`).replace(/(\saria-(?:labelledby|describedby)=)(["'])([^"']+)\2/g, (_match, attribute, quote, references) => `${attribute}${quote}${references.split(/\s+/).map((id2) => ids.get(id2) ?? `${prefix}-body-${id2}`).join(" ")}${quote}`));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${physicalWidth}" height="${physicalHeight}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="${prefix}-title ${prefix}-desc"><title id="${prefix}-title">${esc(spec.title)}</title><desc id="${prefix}-desc">${esc(description)}</desc><rect width="${w}" height="${h}" fill="${esc(paint(theme.background, "#ffffff"))}"/>${theme.grid && theme.background !== "transparent" ? gridLayer(prefix, w, h) : ""}${isolatedBody}</svg>`;
  return { svg, width: physicalWidth, height: physicalHeight };
}

// src/crossings.ts
var n = (value) => String(Math.round(value * 1e3) / 1e3);
var xy = (point2) => `${n(point2.x)} ${n(point2.y)}`;
var cross = (ax, ay, bx, by) => ax * by - ay * bx;
function crossingPaths(paths, mode, lineWidth, obstacles = []) {
  const data = paths.map((path) => path.points.map((p, i) => `${i ? "L" : "M"}${xy(p)}`).join(" "));
  const masks = paths.map(() => []);
  if (mode === "plain") return { data, masks };
  const segments = [];
  paths.forEach((path, index) => {
    for (let i = 1; i < path.points.length; i++) {
      const a = path.points[i - 1], b = path.points[i], length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length > 1e-3) segments.push({ path: index, index: i, a, b, length, ux: (b.x - a.x) / length, uy: (b.y - a.y) / length });
    }
  });
  const hits = /* @__PURE__ */ new Map();
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const lower = segments[i], upper = segments[j];
    if (paths[lower.path].owner === paths[upper.path].owner) continue;
    const denominator = cross(upper.ux, upper.uy, lower.ux, lower.uy);
    if (Math.abs(denominator) < 1e-3) continue;
    const dx = lower.a.x - upper.a.x, dy = lower.a.y - upper.a.y;
    const t = cross(dx, dy, lower.ux, lower.uy) / denominator;
    const u = cross(dx, dy, upper.ux, upper.uy) / denominator;
    if (t <= 0.01 || t >= upper.length - 0.01 || u <= 0.01 || u >= lower.length - 0.01) continue;
    const list = hits.get(upper) ?? [];
    list.push({ distance: t, under: lower.path });
    hits.set(upper, list);
  }
  const pieces = paths.map((path) => path.points.length ? [`M${xy(path.points[0])}`] : []);
  for (const segment of segments) {
    const list = (hits.get(segment) ?? []).sort((a, b) => a.distance - b.distance);
    const at = (distance) => ({ x: segment.a.x + segment.ux * distance, y: segment.a.y + segment.uy * distance });
    const radius = Math.max(6, lineWidth + 2), clusters = [];
    for (const hit of list) {
      const last = clusters.at(-1);
      if (last && hit.distance - last.at(-1).distance < radius * 2 + 2) last.push(hit);
      else clusters.push([hit]);
    }
    for (const cluster of clusters) {
      const first = cluster[0].distance, last = cluster.at(-1).distance;
      const r = Math.min(radius, first - 1, segment.length - last - 1);
      if (r < lineWidth / 2 + 1) continue;
      const begin = at(first - r), end = at(last + r), rx = (last - first) / 2 + r;
      const rotation = Math.atan2(segment.uy, segment.ux) * 180 / Math.PI;
      let arc = "";
      for (const sweep of [1, 0]) {
        const sign = sweep ? -1 : 1;
        const points = Array.from({ length: 17 }, (_, i) => {
          const angle = Math.PI * i / 16;
          const base2 = at((first + last) / 2 - rx * Math.cos(angle));
          return { x: base2.x - segment.uy * sign * r * Math.sin(angle), y: base2.y + segment.ux * sign * r * Math.sin(angle) };
        });
        const pad = lineWidth / 2 + 1;
        if (points.some((p) => obstacles.some((box) => p.x > box.x - pad && p.x < box.x + box.width + pad && p.y > box.y - pad && p.y < box.y + box.height + pad))) continue;
        arc = `A${n(rx)} ${n(r)} ${n(rotation)} 0 ${sweep} ${xy(end)}`;
        break;
      }
      if (!arc) continue;
      pieces[segment.path].push(`L${xy(begin)} ${arc}`);
      for (const under of new Set(cluster.map((hit) => hit.under))) masks[under].push(`M${xy(begin)} ${arc}`);
    }
    pieces[segment.path].push(`L${xy(segment.b)}`);
  }
  return { data: pieces.map((parts) => parts.join(" ")), masks };
}

// src/palette.ts
var defaultPalette = ["#1d4ed8", "#0891b2", "#059669", "#d97706", "#4f46e5", "#e11d48", "#7c3aed", "#0d9488"];
var crispTints = {
  "#1d4ed8": "#eff6ff",
  "#2563eb": "#eff6ff",
  "#3b82f6": "#eff6ff",
  "#1e40af": "#eff6ff",
  "#0891b2": "#ecfeff",
  "#06b6d4": "#ecfeff",
  "#0284c7": "#f0f9ff",
  "#0e7490": "#ecfeff",
  "#059669": "#ecfdf5",
  "#10b981": "#ecfdf5",
  "#0d9488": "#f0fdfa",
  "#047857": "#ecfdf5",
  "#d97706": "#fffbeb",
  "#f59e0b": "#fffbeb",
  "#b45309": "#fffbeb",
  "#ea580c": "#fff7ed",
  "#4f46e5": "#eef2ff",
  "#6366f1": "#eef2ff",
  "#4338ca": "#eef2ff",
  "#7c3aed": "#f5f3ff",
  "#8b5cf6": "#f5f3ff",
  "#e11d48": "#fff1f2",
  "#be123c": "#fff1f2",
  "#ec4899": "#fdf2f8",
  "#dc2626": "#fef2f2"
};
function parseHex(value) {
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (!match) return;
  const hex = match[1].length === 3 ? match[1].split("").map((c) => c + c).join("") : match[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function toHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
}
function mix(color2, other, amount) {
  const a = parseHex(color2), b = parseHex(other);
  if (!a || !b) return color2;
  return toHex(a.map((v, i) => v + (b[i] - v) * amount));
}
function luminance(color2) {
  const rgb = parseHex(color2);
  if (!rgb) return 1;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastText(fill, dark = "#1f2937") {
  return luminance(fill) > 0.42 ? dark : "#ffffff";
}
function paletteOf(theme) {
  const mode = theme.paletteMode ?? (theme.palette?.length ? "tint" : "mono");
  if (mode === "mono") return;
  const colors = (theme.palette?.length ? theme.palette : defaultPalette).filter((color2) => parseHex(color2));
  if (!colors.length) return;
  return { mode, by: theme.paletteBy ?? "auto", colors };
}
function paintFor(theme, palette, index) {
  const slot = (index % palette.colors.length + palette.colors.length) % palette.colors.length;
  const color2 = palette.colors[slot];
  const darkBackground = luminance(theme.background === "transparent" ? theme.surface : theme.background) < 0.2;
  if (palette.mode === "tint") {
    const fill = darkBackground ? mix(color2, "#0f172a", 0.78) : crispTints[color2.toLowerCase()] ?? mix(color2, "#ffffff", 0.92);
    const stroke = darkBackground ? mix(color2, "#ffffff", 0.22) : color2;
    const text3 = darkBackground ? "#f8fafc" : "#0f172a";
    const muted = darkBackground ? "#94a3b8" : "#475569";
    return { fill, stroke, text: text3, muted, accent: darkBackground ? mix(color2, "#ffffff", 0.35) : color2 };
  }
  if (palette.mode === "solid") {
    const text3 = contrastText(color2, "#0f172a");
    return { fill: color2, stroke: mix(color2, "#0f172a", 0.24), text: text3, muted: mix(text3, color2, 0.24), accent: text3 };
  }
  const from = mix(color2, "#ffffff", 0.24), to = mix(color2, "#0f172a", 0.14);
  const text2 = contrastText(mix(from, to, 0.5), "#0f172a");
  return { fill: `url(#uml-palette-${slot})`, stroke: mix(color2, "#0f172a", 0.26), text: text2, muted: mix(text2, color2, 0.22), accent: text2, gradient: { id: `uml-palette-${slot}`, from, to } };
}
function notePaint(darkBackground) {
  return darkBackground ? { fill: "#3b2f16", stroke: "#d97706", text: "#fde68a", muted: "#fcd34d", accent: "#f59e0b" } : { fill: "#fef3c7", stroke: "#d97706", text: "#92400e", muted: "#b45309", accent: "#d97706" };
}
function gradientDefs(paints) {
  const seen = /* @__PURE__ */ new Map();
  for (const paint3 of paints) if (paint3.gradient) seen.set(paint3.gradient.id, paint3.gradient);
  if (!seen.size) return "";
  return `<defs>${[...seen.values()].map((g) => `<linearGradient id="${g.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${g.from}"/><stop offset="1" stop-color="${g.to}"/></linearGradient>`).join("")}</defs>`;
}
function regionPaint(theme, palette, index) {
  const color2 = palette.colors[(index % palette.colors.length + palette.colors.length) % palette.colors.length];
  const darkBackground = luminance(theme.background === "transparent" ? theme.surface : theme.background) < 0.2;
  return darkBackground ? { fill: mix(color2, "#0f172a", 0.84), stroke: mix(color2, "#0f172a", 0.35), text: mix(color2, "#ffffff", 0.65), header: mix(color2, "#0f172a", 0.65) } : { fill: mix(color2, "#ffffff", 0.96), stroke: mix(color2, "#ffffff", 0.42), text: mix(color2, "#0f172a", 0.35), header: mix(color2, "#ffffff", 0.88) };
}

// src/yunlong.ts
var fills = {
  orange: ["#ffe8d0", "#fff3e6", "#fffefe"],
  package: ["#ffcfa0", "#ffe7cf", "#ffffff"],
  purple: ["#e7d0ff", "#f2e6ff", "#fdfcff"],
  pink: ["#f9d1cf", "#fce7e6", "#fffdfd"],
  blue: ["#afc8ec", "#d6e3f5", "#f4f7fc"],
  store: ["#b9d4f7", "#dbe8fa", "#f7faff"],
  green: ["#bbe1a7", "#dbefd1", "#fdfffd"],
  decision: ["#97d077", "#b9e0a3", "#dff1d4"],
  yellow: ["#f6f3ae", "#fbfad2", "#fdfdee"],
  cyan: ["#b2e6e9", "#caeef0", "#f2fbfb"]
};
var yunlong = {
  border: "#808080",
  ink: "#4d4d4d",
  endRing: "#b3b3b3",
  endFill: "#67ab9f",
  decisionStroke: "#7f9a70",
  laneHeader: "#ffe8d0",
  seq: {
    participant: "url(#yl-seq-head)",
    headFrom: "#d9e6f8",
    headTo: "#fcfdfe",
    participantStroke: "#808080",
    lifeline: "#858585",
    activation: "#deebfc",
    activationStroke: "#202020",
    message: "#111111",
    returnStroke: "#444444",
    width: 141,
    height: 57
  },
  fragment: { stroke: "#ac7d49", tagFill: "#ffddb8", tagStroke: "#ac7d49", tagText: "#333333", guard: "#333333", divider: "#ffb570", rectFill: "#fff4e6" },
  note: { fill: "#fbfad2", stroke: "#808080", text: "#333333" },
  dash: "4 3"
};
function yunlongSequenceGradient() {
  return `<linearGradient id="yl-seq-head" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0" stop-color="${yunlong.seq.headFrom}"/><stop offset="1" stop-color="${yunlong.seq.headTo}"/></linearGradient>`;
}
function isYunlong(theme) {
  return theme.skin === "yunlong";
}
function yunlongFill(name) {
  return `url(#yl-${name})`;
}
function yunlongNodeFill(kind, type) {
  switch (kind) {
    case "start":
    case "end":
    case "fork":
    case "join":
    case "image":
      return void 0;
    case "actor":
      return "#ffffff";
    case "interface":
      return yunlongFill("purple");
    case "component":
      return yunlongFill("pink");
    case "package":
      return yunlongFill("package");
    case "usecase":
      return yunlongFill("blue");
    case "database":
    case "queue":
      return yunlongFill("store");
    case "server":
      return yunlongFill("node");
    case "decision":
      return yunlongFill("decision");
    case "note":
      return yunlongFill("yellow");
    case "circle":
      return yunlongFill("cyan");
    default:
      return type === "class" && kind !== "class" ? yunlongFill("yellow") : yunlongFill("orange");
  }
}
function yunlongDefs() {
  const gradients = Object.entries(fills).map(([name, [from, mid, to]]) => `<linearGradient id="yl-${name}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${from}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${to}"/></linearGradient>`).join("");
  return `<defs>${gradients}<linearGradient id="yl-node" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#dbe7f7"/><stop offset="1" stop-color="#aec8ec"/></linearGradient><filter id="yl-shadow" x="-10%" y="-10%" width="125%" height="135%" color-interpolation-filters="sRGB"><feDropShadow dx="2" dy="2" stdDeviation="0.25" flood-color="#000000" flood-opacity="0.18"/></filter></defs>`;
}
function stereotypeText(theme, value) {
  return isYunlong(theme) ? `<<${value}>>` : `\xAB${value}\xBB`;
}
function emphasis(theme, weight) {
  return isYunlong(theme) ? 400 : weight;
}

// src/regions.ts
var ratioBand = [1.25, 2.1];
function arrangeBlocks(sizes, links, direction, gap) {
  const count = sizes.length;
  const horizontal = direction === "LR";
  const along = (size) => horizontal ? size.height : size.width;
  const across = (size) => horizontal ? size.width : size.height;
  const directed = [], peers = [];
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
    const forward = links[a]?.[b] ?? 0, backward = links[b]?.[a] ?? 0;
    if (forward > backward) directed.push([a, b, forward + backward]);
    else if (backward > forward) directed.push([b, a, forward + backward]);
    else if (forward) peers.push([a, b, forward * 2]);
  }
  const layers = layer(count, directed, peers, sizes, along);
  const scale = Math.sqrt(sizes.reduce((sum, size) => sum + (size.width + gap) * (size.height + gap), 0) / Math.max(1, count));
  const place = (lines) => {
    const positions2 = sizes.map(() => ({ x: 0, y: 0 }));
    const extents = lines.map((line2) => line2.reduce((sum, index) => sum + along(sizes[index]), 0) + gap * Math.max(0, line2.length - 1));
    const depths = lines.map((line2) => Math.max(0, ...line2.map((index) => across(sizes[index]))));
    const length = Math.max(0, ...extents);
    let offset = 0;
    lines.forEach((line2, row) => {
      let cursor = (length - extents[row]) / 2;
      for (const index of line2) {
        const size = sizes[index];
        const shift = horizontal ? (depths[row] - size.width) / 2 : 0;
        positions2[index] = horizontal ? { x: offset + shift, y: cursor } : { x: cursor, y: offset };
        cursor += along(size) + gap;
      }
      offset += depths[row] + gap;
    });
    const depth = Math.max(0, offset - gap);
    return { positions: positions2, width: horizontal ? depth : length, height: horizontal ? length : depth };
  };
  const score = (lines) => {
    const { positions: positions2, width: width2, height: height2 } = place(lines);
    const line2 = /* @__PURE__ */ new Map();
    lines.forEach((members, index) => members.forEach((member) => line2.set(member, index)));
    const centre = (index) => ({ x: positions2[index].x + sizes[index].width / 2, y: positions2[index].y + sizes[index].height / 2 });
    const ratio = Math.max(1, width2) / Math.max(1, height2);
    let cost = Math.max(0, Math.log(ratioBand[0] / ratio), Math.log(ratio / ratioBand[1])) * 3;
    const used = sizes.reduce((sum, size) => sum + size.width * size.height, 0);
    cost += Math.log(Math.max(1, width2 * height2) / Math.max(1, used));
    const pairs = [...directed, ...peers];
    for (const [from, to] of pairs) {
      const a = centre(from), b = centre(to);
      cost += (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / scale * 0.6 / pairs.length;
    }
    for (const [from, to] of directed) {
      const step = line2.get(to) - line2.get(from);
      cost += step < 0 ? 2.4 : step === 0 ? 0.9 : (step - 1) * 0.3;
    }
    return cost;
  };
  const ordered = [...new Set(layers)].sort((a, b) => a - b).map((value) => sizes.map((_, index) => index).filter((index) => layers[index] === value));
  orderLines(ordered, directed, peers);
  const candidates = [ordered, [ordered.flat()]];
  for (let limit = 1; limit < count; limit++) {
    const wrapped = [];
    for (const members of ordered) for (let start = 0; start < members.length; start += limit) wrapped.push(members.slice(start, start + limit));
    candidates.push(wrapped);
    const flat = ordered.flat(), rows = [];
    for (let start = 0; start < flat.length; start += limit) rows.push(flat.slice(start, start + limit));
    candidates.push(rows);
  }
  let best = candidates[0], bestScore = score(best);
  for (const candidate of candidates.slice(1)) {
    const value = score(candidate);
    if (value < bestScore - 1e-9) {
      best = candidate;
      bestScore = value;
    }
  }
  const clone = (lines) => lines.map((line2) => [...line2]);
  for (let round = 0; round < 60; round++) {
    let improved, improvedScore = bestScore - 1e-6;
    const consider = (lines) => {
      const compact = lines.filter((line2) => line2.length);
      const value = score(compact);
      if (value < improvedScore) {
        improved = compact;
        improvedScore = value;
      }
    };
    for (let block = 0; block < count; block++) {
      const base2 = clone(best);
      const row = base2.findIndex((line2) => line2.includes(block));
      base2[row].splice(base2[row].indexOf(block), 1);
      for (let target = 0; target <= base2.length; target++) {
        if (target < base2.length) for (let slot = 0; slot <= base2[target].length; slot++) {
          const lines2 = clone(base2);
          lines2[target].splice(slot, 0, block);
          consider(lines2);
        }
        const lines = clone(base2);
        lines.splice(target, 0, [block]);
        consider(lines);
      }
      for (let other = block + 1; other < count; other++) {
        const lines = clone(best);
        const a = lines.findIndex((line2) => line2.includes(block)), b = lines.findIndex((line2) => line2.includes(other));
        const ia = lines[a].indexOf(block), ib = lines[b].indexOf(other);
        lines[a][ia] = other;
        lines[b][ib] = block;
        consider(lines);
      }
    }
    if (!improved) break;
    best = improved;
    bestScore = improvedScore;
  }
  const { positions, width, height } = place(best);
  const stacks = horizontal ? best.map((line2) => line2.map((index) => [index])) : [best];
  return { positions, width, height, stacks };
}
function layer(count, directed, peers, sizes, along) {
  const outgoing = sizes.map(() => []);
  const state = sizes.map(() => 0), kept = [];
  for (const [from, to] of directed) outgoing[from].push(to);
  const visit = (node) => {
    state[node] = 1;
    for (const next of outgoing[node]) {
      if (state[next] === 1) kept.push([next, node]);
      else {
        kept.push([node, next]);
        if (!state[next]) visit(next);
      }
    }
    state[node] = 2;
  };
  for (let node = 0; node < count; node++) if (!state[node]) visit(node);
  const preds = sizes.map(() => []), succs = sizes.map(() => []);
  for (const [from, to] of kept) {
    preds[to].push(from);
    succs[from].push(to);
  }
  const layers = sizes.map(() => -1);
  const depth = (node) => {
    if (layers[node] >= 0) return layers[node];
    layers[node] = 0;
    return layers[node] = Math.max(0, ...preds[node].map((pred) => depth(pred) + 1));
  };
  for (let node = 0; node < count; node++) depth(node);
  for (const node of [...layers.keys()].sort((a, b) => layers[b] - layers[a])) {
    if (!preds[node].length && succs[node].length) layers[node] = Math.min(...succs[node].map((next) => layers[next])) - 1;
  }
  const related = new Set(kept.flat());
  for (let pass = 0; pass < count; pass++) for (const [a, b] of peers) {
    if (related.has(a) && !related.has(b)) {
      layers[b] = layers[a];
      related.add(b);
    } else if (related.has(b) && !related.has(a)) {
      layers[a] = layers[b];
      related.add(a);
    }
  }
  if (related.size) {
    for (let node = 0; node < count; node++) if (!related.has(node)) {
      const totals = /* @__PURE__ */ new Map();
      for (const other of related) totals.set(layers[other], (totals.get(layers[other]) ?? 0) + along(sizes[other]));
      layers[node] = [...totals].sort((a, b) => a[1] - b[1] || a[0] - b[0])[0][0];
      related.add(node);
    }
  } else layers.fill(0);
  const minimum = Math.min(...layers);
  return layers.map((value) => value - minimum);
}
function orderLines(lines, directed, peers) {
  const neighbours = /* @__PURE__ */ new Map();
  for (const [a, b] of [...directed, ...peers]) {
    neighbours.set(a, [...neighbours.get(a) ?? [], b]);
    neighbours.set(b, [...neighbours.get(b) ?? [], a]);
  }
  const position = /* @__PURE__ */ new Map();
  const index = () => lines.forEach((line2) => line2.forEach((member, slot) => position.set(member, (slot + 0.5) / line2.length)));
  index();
  for (let sweep = 0; sweep < 4; sweep++) {
    const order = sweep % 2 ? [...lines.keys()].reverse() : [...lines.keys()];
    for (const row of order) {
      const adjacent = /* @__PURE__ */ new Set([...lines[row - 1] ?? [], ...lines[row + 1] ?? []]);
      const key = (member) => {
        const values = (neighbours.get(member) ?? []).filter((other) => adjacent.has(other)).map((other) => position.get(other));
        return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : position.get(member);
      };
      lines[row].sort((a, b) => key(a) - key(b));
      index();
    }
  }
}

// src/graph.ts
var graphNumber = 0;
var layoutEngine;
function numeric(value) {
  return String(Math.round(value * 1e3) / 1e3);
}
function paint2(value, fallback) {
  return /^(?:#[\da-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([\d\s.,%+\-/]+\)|[a-z]+)$/i.test(value.trim()) ? value.trim() : fallback;
}
function cleanTheme(theme) {
  return {
    ...theme,
    background: paint2(theme.background, "#ffffff"),
    surface: paint2(theme.surface, "#ffffff"),
    text: paint2(theme.text, "#202830"),
    muted: paint2(theme.muted, "#687580"),
    primary: paint2(theme.primary, "#416e87"),
    secondary: paint2(theme.secondary, "#a4b6c0"),
    border: paint2(theme.border, "#a4b6c0")
  };
}
function readableInk(color2, surface, foreground) {
  if (!parseHex(color2) || !parseHex(surface) || !parseHex(foreground)) return color2;
  const background = luminance(surface);
  for (const amount of [0, 0.25, 0.5, 0.75, 1]) {
    const ink = mix(color2, foreground, amount), lightness = luminance(ink);
    if ((Math.max(background, lightness) + 0.05) / (Math.min(background, lightness) + 0.05) >= 4.5) return ink;
  }
  return color2;
}
var wideCharacter = new RegExp("[\\u1100-\\u11ff\\u2e80-\\ua4cf\\uac00-\\ud7af\\uf900-\\ufaff\\ufe10-\\ufe6f\\uff01-\\uff60\\uffe0-\\uffe6]|\\p{Script=Han}|\\p{Extended_Pictographic}", "u");
function measure(label2, size) {
  const lines = label2.replace(/\r\n?/g, "\n").split("\n");
  let width = 0;
  for (const line2 of lines) {
    let units = 0;
    for (const character of line2) {
      if (new RegExp("\\p{Mark}", "u").test(character)) continue;
      if (wideCharacter.test(character)) units += 1;
      else if (/[MWmw@#%&]/.test(character)) units += 1.05;
      else if (character === "	") units += 2.88;
      else units += 0.72;
    }
    width = Math.max(width, units * size);
  }
  return { width: Math.ceil(width), height: lines.length * textLineHeight(size) };
}
var closingPunctuation = /^[)）\]】〕〉》」』｝”’，。、；：！？!?,.;:]/u;
function textTokens(paragraph) {
  const tokens = [];
  let word = "";
  const flush = () => {
    if (word) {
      tokens.push(word);
      word = "";
    }
  };
  for (const character of paragraph) {
    if (/\s/.test(character)) {
      flush();
      if (tokens.length) tokens[tokens.length - 1] += character;
      else tokens.push(character);
    } else if (wideCharacter.test(character)) {
      flush();
      tokens.push(character);
    } else word += character;
  }
  flush();
  return tokens;
}
function wrapNodeText(value, width, size) {
  return value.replace(/\r\n?/g, "\n").split("\n").flatMap((paragraph) => {
    const lines = [];
    let current = "";
    const breakOverlong = (token) => {
      for (const character of token) {
        if (current && measure(current + character, size).width > width && !closingPunctuation.test(character)) {
          lines.push(current);
          current = "";
        }
        current += character;
      }
    };
    for (const token of textTokens(paragraph)) {
      if (!current) {
        if (measure(token, size).width <= width) current = token;
        else breakOverlong(token);
        continue;
      }
      if (measure(current + token, size).width <= width) {
        current += token;
        continue;
      }
      if (closingPunctuation.test(token)) {
        current += token;
        continue;
      }
      lines.push(current);
      current = "";
      if (measure(token, size).width <= width) current = token;
      else breakOverlong(token);
    }
    lines.push(current);
    return lines;
  }).join("\n");
}
function createNode(node, index, spec, base2) {
  const theme = cleanTheme({ ...base2, ...node.style });
  const sourceNode = node;
  if (spec.layout?.nodeMaxWidth) {
    const contentWidth2 = Math.max(64, spec.layout.nodeMaxWidth - 44);
    const wrap3 = (value) => wrapNodeText(value, contentWidth2, theme.fontSize);
    node = {
      ...node,
      label: wrap3(node.label),
      detail: node.detail ? wrap3(node.detail) : void 0,
      stereotype: node.stereotype ? wrap3(node.stereotype) : void 0,
      attributes: node.attributes?.map(wrap3),
      operations: node.operations?.map(wrap3)
    };
  }
  const defaults = {
    class: "class",
    state: "state",
    usecase: "usecase",
    component: "component",
    package: "package",
    architecture: "component",
    module: "component",
    deployment: "server",
    logical: "component",
    development: "component",
    physical: "server"
  };
  const kind = node.kind ?? defaults[spec.type] ?? "action";
  const palette = paletteOf(theme);
  let paint3;
  if (palette && !sourceNode.style?.surface && !uncoloured.has(kind)) {
    const darkBackground = luminance(theme.background === "transparent" ? theme.surface : theme.background) < 0.2;
    paint3 = kind === "note" && palette.mode === "tint" ? notePaint(darkBackground) : paintFor(theme, palette, paletteSlot(sourceNode, kind, spec, palette));
    if (kind === "actor") theme.primary = paint3.stroke;
    else Object.assign(theme, { surface: paint3.fill, border: paint3.stroke, text: paint3.text, muted: paint3.muted, primary: paint3.accent, secondary: palette.mode === "tint" ? paint3.stroke : paint3.text });
  } else if (isYunlong(theme) && !sourceNode.style?.surface) {
    const fill = yunlongNodeFill(kind, spec.type);
    if (fill) theme.surface = fill;
  }
  const yl = isYunlong(theme);
  const size = theme.fontSize;
  const smaller = Math.max(10, size - 2);
  const label2 = measure(node.label, size);
  const detail = node.detail ? measure(node.detail, smaller) : { width: 0, height: 0 };
  const stereotype = node.stereotype || (kind === "interface" ? "interface" : "");
  const tag = stereotype ? measure(stereotypeText(theme, stereotype), smaller) : { width: 0, height: 0 };
  const contentWidth = Math.max(label2.width, detail.width, tag.width);
  const contentHeight = label2.height + (node.detail ? detail.height + 6 : 0) + (stereotype ? tag.height + 4 : 0);
  const attributes = (node.attributes ?? []).join("\n");
  const operations = (node.operations ?? []).join("\n");
  const attributeSize = attributes ? measure(attributes, smaller) : { width: 0, height: 0 };
  const operationSize = operations ? measure(operations, smaller) : { width: 0, height: 0 };
  let width = Math.max(theme.nodeWidth, contentWidth + 36);
  let height = Math.max(theme.nodeHeight, contentHeight + 28);
  let header = 0;
  let attributeHeight = 0;
  let operationHeight = 0;
  if (kind === "class" || kind === "interface") {
    header = label2.height + 20 + (stereotype ? tag.height + 4 : 0);
    attributeHeight = Math.max(24, attributeSize.height + 16);
    operationHeight = Math.max(24, operationSize.height + 16);
    width = Math.max(theme.nodeWidth, contentWidth + 32, attributeSize.width + 28, operationSize.width + 28);
    height = header + attributeHeight + operationHeight + (node.detail ? detail.height + 16 : 0);
  } else if (kind === "state" && node.detail) {
    header = label2.height + 20 + (stereotype ? tag.height + 4 : 0);
    height = Math.max(theme.nodeHeight, header + detail.height + 20);
  } else if (kind === "state" && yl) {
    header = label2.height + 16 + (stereotype ? tag.height + 4 : 0);
    height = header + 22;
  } else if (kind === "decision" && yl) {
    width = 32;
    height = 44;
  } else if (kind === "decision") {
    width = Math.max(theme.nodeWidth, contentWidth * 2 + 40);
    height = Math.max(theme.nodeHeight + 18, contentHeight * 2 + 28);
  } else if (kind === "actor") {
    width = Math.max(88, contentWidth + 24);
    height = 86 + contentHeight + 12;
  } else if (kind === "usecase") {
    width = Math.max(theme.nodeWidth, contentWidth * 1.35 + 32);
    height = Math.max(theme.nodeHeight, contentHeight * 1.6 + 24);
  } else if (kind === "start" || kind === "end") {
    width = height = yl ? 26 : 32;
  } else if (kind === "fork" || kind === "join") {
    width = spec.direction === "LR" ? 12 : Math.max(88, theme.nodeWidth * 0.6);
    height = spec.direction === "LR" ? Math.max(88, theme.nodeWidth * 0.6) : 12;
  } else if (kind === "component" || kind === "server") {
    width += 28;
    height += 14;
  } else if (kind === "database" || kind === "queue") {
    width += 16;
    height += 22;
  } else if (kind === "package") {
    height += 24;
  } else if (kind === "note") {
    width += 12;
    height += 8;
  } else if (kind === "terminal") {
    width += Math.max(16, height / 2);
  } else if (kind === "subroutine") {
    width += 24;
  } else if (kind === "io" || kind === "trapezoid") {
    width += 32;
  } else if (kind === "hexagon") {
    width += 36;
  } else if (kind === "circle") {
    width = height = Math.max(theme.nodeHeight, contentWidth + 28, contentHeight + 28);
  }
  let symbol, internalCaption;
  if (kind === "image") {
    const iw = Math.max(16, node.width ?? 240);
    const ih = Math.max(16, node.height ?? 160);
    width = Math.max(iw, contentWidth + 24);
    symbol = { x: (width - iw) / 2, y: 0, width: iw, height: ih };
    height = ih + label2.height + 16;
  }
  if ((spec.layout?.nodeMaxWidth || spec.layout?.nodeMaxHeight) && captioned(kind, theme)) {
    const value = [node.stereotype ? stereotypeText(theme, node.stereotype) : "", node.label, node.detail].filter(Boolean).join("\n");
    const captionSize = Math.max(10, theme.fontSize - 2), metrics = measure(value, captionSize);
    symbol = { x: 0, y: 0, width, height };
    internalCaption = { x: spec.direction === "LR" ? 0 : width + 10, y: spec.direction === "LR" ? height + 10 : 0, width: metrics.width + 4, height: metrics.height + 4, value, size: captionSize };
    if (kind === "decision") {
      width = Math.max(width / 2, 12 + internalCaption.width) * 2;
      height = Math.max(height / 2, 8 + internalCaption.height) * 2;
    } else {
      width = Math.max(width, internalCaption.x + internalCaption.width);
      height = Math.max(height, internalCaption.y + internalCaption.height);
    }
  }
  const renderWidth = Math.ceil(width / 4) * 4, renderHeight = Math.ceil(height / 4) * 4;
  if (symbol && internalCaption) {
    if (kind === "decision") {
      symbol.x = (renderWidth - symbol.width) / 2;
      symbol.y = (renderHeight - symbol.height) / 2;
      internalCaption.x = renderWidth / 2 + 12;
      internalCaption.y = renderHeight / 2 - 8 - internalCaption.height;
    } else if (spec.direction === "LR") {
      symbol.x = (renderWidth - symbol.width) / 2;
      internalCaption.x = (renderWidth - internalCaption.width) / 2;
    } else {
      symbol.y = (renderHeight - symbol.height) / 2;
      internalCaption.y = (renderHeight - internalCaption.height) / 2;
    }
  }
  const fit = Math.min(1, spec.layout?.nodeMaxWidth ? spec.layout.nodeMaxWidth / renderWidth : 1, spec.layout?.nodeMaxHeight ? spec.layout.nodeMaxHeight / renderHeight : 1);
  return { id: `n${index}`, node, sourceNode, kind, theme, width: renderWidth * fit, height: renderHeight * fit, renderWidth, renderHeight, symbol, internalCaption, header, attributes, operations, attributeHeight, operationHeight, paint: paint3 };
}
var uncoloured = /* @__PURE__ */ new Set(["start", "end", "fork", "join"]);
function captioned(kind, theme) {
  return uncoloured.has(kind) || kind === "decision" && isYunlong(theme);
}
function paletteSlot(node, kind, spec, palette) {
  const regions = [...(spec.groups ?? []).map((group) => group.id), ...(spec.lanes ?? []).map((lane) => lane.id)];
  const region = node.group ?? node.lane;
  if ((palette.by === "group" || palette.by === "auto") && region && regions.includes(region)) return regions.indexOf(region);
  const fallback = kind;
  if (palette.by === "kind" || palette.by === "group") return [...new Set((spec.nodes ?? []).map((item) => item.kind ?? fallback))].indexOf(node.kind ?? fallback);
  return (spec.nodes ?? []).filter((item) => !uncoloured.has(item.kind ?? "")).indexOf(node);
}
function edgeKind(edge, type) {
  return edge.kind ?? (type === "class" || type === "usecase" ? "association" : "flow");
}
function edgeEndMarker(edge, type) {
  const kind = edgeKind(edge, type);
  const fallback = kind === "flow" ? "arrow" : ["dependency", "include", "extend"].includes(kind) ? "open" : ["inheritance", "realization"].includes(kind) ? "triangle" : "";
  return edge.arrow ? edge.arrow === "none" ? "" : edge.arrow : fallback;
}
function createEdge(edge, index, theme, type) {
  const id2 = `e${index}`;
  const kind = edgeKind(edge, type);
  let label2 = edge.label ?? "";
  if (kind === "include" || kind === "extend") {
    const tag = stereotypeText(theme, kind);
    if (!label2.includes(tag) && !label2.includes(`<<${kind}>>`)) label2 = label2 ? `${tag}
${label2}` : tag;
  }
  const labels = [];
  for (const [role, value] of [["main", label2], ["from", edge.fromLabel], ["to", edge.toLabel]]) {
    if (!value) continue;
    const size = Math.max(10, theme.fontSize - (role === "main" ? 1 : 2));
    const metrics = measure(value, size);
    labels.push({ id: `${id2}-${role}`, value, role, size, width: metrics.width + 14, height: metrics.height + 10 });
  }
  return { id: id2, key: edge.id ?? `edge-${index}`, edge, labels };
}
function layoutOptions(direction, padding, spec) {
  const nodeGap = Math.max(24, spec.layout?.elementGap ?? 56);
  const layerGap = Math.max(nodeGap, Math.round(nodeGap * 1.15));
  const edgeNode = Math.max(22, Math.round(nodeGap * 0.42));
  const edgeEdge = Math.max(16, Math.round(nodeGap * 0.3));
  const edgeLabel = Math.max(12, Math.round(nodeGap * 0.22));
  return {
    "elk.algorithm": "layered",
    "elk.direction": direction === "LR" ? "RIGHT" : "DOWN",
    "elk.edgeRouting": "ORTHOGONAL",
    "elk.hierarchyHandling": "INCLUDE_CHILDREN",
    "elk.padding": padding,
    "elk.spacing.nodeNode": String(nodeGap),
    "elk.layered.spacing.nodeNodeBetweenLayers": String(layerGap),
    "elk.spacing.edgeNode": String(edgeNode),
    "elk.spacing.edgeEdge": String(edgeEdge),
    "elk.spacing.edgeLabel": String(edgeLabel),
    "elk.layered.spacing.edgeNodeBetweenLayers": String(Math.max(24, Math.round(nodeGap * 0.46))),
    "elk.layered.spacing.edgeEdgeBetweenLayers": String(edgeEdge),
    "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
    "elk.layered.nodePlacement.bk.edgeStraightening": "IMPROVE_STRAIGHTNESS",
    "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
    "elk.layered.nodePlacement.favorStraightEdges": "true",
    "elk.layered.mergeEdges": "false",
    "elk.separateConnectedComponents": "true",
    "elk.spacing.componentComponent": String(spec.layout?.regionGap ?? 84),
    "elk.edgeLabels.inline": "false",
    "elk.layered.edgeLabels.sideSelection": "SMART_DOWN"
  };
}
function containerPad(spec) {
  return Math.max(40, Math.min(56, Math.round((spec.layout?.regionGap ?? 96) * 0.45)));
}
var containerLabelInset = 16;
var deploymentTagTop = 12;
function deploymentLabelTop(size) {
  return Math.max(29, deploymentTagTop + textLineHeight(Math.max(10, size - 3)) + 2);
}
function groupHeaderHeight(group, size) {
  return measure(group.label, size).height + (group.kind === "node" ? deploymentLabelTop(size) + 11 : 22);
}
function groupTitleWidth(kind, label2, size) {
  return Math.max(measure(label2, size).width, kind === "node" ? measure("<<node>>", Math.max(10, size - 3)).width : 0);
}
function groupTitlePadding(kind) {
  return kind === "package" ? 48 : 36;
}
function containerLabelTop(box, direction, labelHeight, size) {
  if (box.ref.kind === "node") return box.y + deploymentLabelTop(size);
  if (box.ref.kind === "lane" && direction === "LR") return box.y + 12;
  return box.y + (box.ref.header - labelHeight) / 2;
}
function buildGraph(rootId, refs, groups, edges, spec, theme, containers, lane, additionalGroups) {
  const direction = spec.direction ?? "TB";
  const pad = containerPad(spec);
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const included = /* @__PURE__ */ new Set();
  const memberships = [...refs.map((ref) => ref.node.group), ...additionalGroups ?? []];
  for (const membership of memberships) {
    let group = membership;
    while (group && groupById.has(group) && !included.has(group)) {
      included.add(group);
      group = groupById.get(group)?.parent;
    }
  }
  if (!lane) for (const group of groups) included.add(group.id);
  const root = { id: rootId, children: [], edges: [] };
  const laneLabel = lane && measure(lane.label, theme.fontSize);
  const header = laneLabel ? direction === "TB" ? laneLabel.height + 24 : laneLabel.width + 32 : 0;
  const padding = lane ? direction === "TB" ? `[top=${header + 28},left=28,bottom=30,right=28]` : `[top=28,left=${header + 28},bottom=28,right=30]` : "[top=28,left=28,bottom=28,right=28]";
  root.layoutOptions = layoutOptions(direction, padding, spec);
  if (lane && laneLabel) {
    root.width = direction === "TB" ? Math.max(240, laneLabel.width + 36) : 260 + header;
    root.height = direction === "TB" ? 180 + header : Math.max(180, laneLabel.height + 28);
    root.layoutOptions["elk.nodeSize.constraints"] = "[MINIMUM_SIZE]";
    root.layoutOptions["elk.nodeSize.minimum"] = `(${root.width},${root.height})`;
    containers.set(rootId, { id: rootId, label: lane.label, originalId: lane.id, kind: "lane", header, lane: lane.id });
  }
  const groupNodes = /* @__PURE__ */ new Map();
  groups.forEach((group, index) => {
    if (!included.has(group.id)) return;
    const id2 = `${rootId}-g${index}`;
    const groupHeader = groupHeaderHeight(group, theme.fontSize);
    const width = Math.max(180, groupTitleWidth(group.kind, group.label, theme.fontSize) + 48);
    const height = groupHeader + 64;
    const options = layoutOptions(direction, `[top=${groupHeader + Math.round(pad * 0.85)},left=${pad},bottom=${pad},right=${pad}]`, spec);
    options["elk.nodeSize.constraints"] = "[MINIMUM_SIZE]";
    options["elk.nodeSize.minimum"] = `(${width},${height})`;
    groupNodes.set(group.id, { id: id2, width, height, layoutOptions: options, children: [] });
    containers.set(id2, { id: id2, label: group.label, kind: group.kind ?? "boundary", originalId: group.id, header: groupHeader, lane: lane?.id });
  });
  for (const group of groups) {
    const child = groupNodes.get(group.id);
    if (!child) continue;
    const parent = group.parent ? groupNodes.get(group.parent) : void 0;
    (parent?.children ?? root.children).push(child);
  }
  const nodeIds = /* @__PURE__ */ new Map();
  for (const ref of refs) {
    nodeIds.set(ref.node.id, ref.id);
    const child = { id: ref.id, width: ref.width, height: ref.height };
    if (!ref.internalCaption && captioned(ref.kind, ref.theme)) {
      const caption = [ref.node.stereotype ? stereotypeText(ref.theme, ref.node.stereotype) : "", ref.node.label, ref.node.detail].filter(Boolean).join("\n");
      const size = Math.max(10, ref.theme.fontSize - 2);
      const metrics = measure(caption, size);
      const width = metrics.width + 4, height = metrics.height + 4;
      if (ref.kind === "decision") {
        child.layoutOptions = { "elk.layered.nodePlacement.favorStraightEdges": "true" };
        child.labels = [{ id: `${ref.id}-caption`, text: caption, width, height, x: ref.width / 2 + 12, y: ref.height / 2 - 8 - height }];
      } else {
        const placement = direction === "TB" ? "[H_RIGHT,V_CENTER,OUTSIDE]" : "[H_CENTER,V_BOTTOM,OUTSIDE]";
        child.layoutOptions = { "elk.layered.nodePlacement.favorStraightEdges": "true", "elk.spacing.labelNode": "10", "elk.nodeLabels.placement": placement };
        child.labels = [{
          id: `${ref.id}-caption`,
          text: caption,
          width,
          height,
          x: direction === "LR" ? (ref.width - width) / 2 : ref.width + 10,
          y: direction === "LR" ? ref.height + 10 : (ref.height - height) / 2
        }];
      }
    }
    const parent = ref.node.group ? groupNodes.get(ref.node.group) : void 0;
    (parent?.children ?? root.children).push(child);
  }
  for (const ref of edges) {
    const source = nodeIds.get(ref.edge.from);
    const target = nodeIds.get(ref.edge.to);
    if (!source || !target) continue;
    const labels = ref.labels.map((label2) => ({
      id: label2.id,
      text: label2.value,
      width: label2.width,
      height: label2.height,
      layoutOptions: { "elk.edgeLabels.placement": label2.role === "from" ? "TAIL" : label2.role === "to" ? "HEAD" : "CENTER" }
    }));
    root.edges.push({ id: ref.id, sources: [source], targets: [target], labels });
  }
  return root;
}
async function layoutRegions(root, spec, elk, refs, columns, automaticColumns, stacking) {
  const elementGap = spec.layout?.elementGap ?? 24, regionGap = spec.layout?.regionGap ?? 40;
  const arranged = !!stacking && !spec.lanes?.length && spec.layout?.regionArrangement !== "row";
  const edges = root.edges ?? [];
  const outgoing = /* @__PURE__ */ new Map();
  const incoming = /* @__PURE__ */ new Set();
  for (const edge of edges) {
    const list = outgoing.get(edge.sources[0]) ?? [];
    list.push(edge);
    outgoing.set(edge.sources[0], list);
    for (const id2 of edge.targets) incoming.add(id2);
  }
  const feedback = /* @__PURE__ */ new Set(), active = /* @__PURE__ */ new Set(), visited = /* @__PURE__ */ new Set();
  function visit(id2) {
    if (visited.has(id2)) return;
    visited.add(id2);
    active.add(id2);
    for (const edge of outgoing.get(id2) ?? []) {
      if (edge.targets.some((target) => active.has(target))) feedback.add(edge.id);
      else for (const target of edge.targets) visit(target);
    }
    active.delete(id2);
  }
  const localIds = /* @__PURE__ */ new Set();
  function collect(region) {
    if (!region.children) localIds.add(region.id);
    else for (const child of region.children) collect(child);
  }
  collect(root);
  for (const id2 of localIds) if (refs.get(id2)?.kind === "start" || !incoming.has(id2)) visit(id2);
  for (const id2 of localIds) visit(id2);
  const terminal = (node) => ["start", "end"].includes(refs.get(node.id)?.kind ?? "");
  const natural = /* @__PURE__ */ new Map();
  const minimumSizes = /* @__PURE__ */ new Map();
  const leafIds = (node) => node.children ? node.children.flatMap(leafIds) : terminal(node) ? [] : [node.id];
  const containerIds = (node) => node.children ? [node.id, ...node.children.flatMap(containerIds)] : [];
  async function place(region, columnLimit = spec.layout?.maxPerColumn ?? 0, depth = 0) {
    if (!minimumSizes.has(region.id)) minimumSizes.set(region.id, { width: region.width ?? 0, height: region.height ?? 0 });
    const inset = { top: 24, left: 24, bottom: 24, right: 24 };
    for (const side of ["top", "left", "bottom", "right"]) {
      const match = region.layoutOptions?.["elk.padding"]?.match(new RegExp(`${side}=([\\d.]+)`));
      if (match) inset[side] = Number(match[1]);
    }
    const leaves = (region.children ?? []).filter((child) => !child.children && !terminal(child));
    const nested = (region.children ?? []).filter((child) => child.children);
    let content = natural.get(region.id);
    const ids = new Set(leaves.map((child) => child.id));
    const internal = edges.filter((edge) => !feedback.has(edge.id) && edge.sources.every((id2) => ids.has(id2)) && edge.targets.every((id2) => ids.has(id2)));
    const spine = /* @__PURE__ */ new Set();
    if ((spec.type === "activity" || spec.type === "flowchart") && leaves.length) {
      const preds = /* @__PURE__ */ new Map();
      for (const edge of internal) for (const source of edge.sources) for (const target of edge.targets) {
        if (source === target) continue;
        const list = preds.get(target) ?? [];
        list.push(source);
        preds.set(target, list);
      }
      const dist = /* @__PURE__ */ new Map(), parent = /* @__PURE__ */ new Map();
      const depth2 = (id2, seen) => {
        if (dist.has(id2)) return dist.get(id2);
        if (seen.has(id2)) return 1;
        seen.add(id2);
        let best = 0, via;
        for (const pred of preds.get(id2) ?? []) {
          const value = depth2(pred, seen);
          if (value > best) {
            best = value;
            via = pred;
          }
        }
        seen.delete(id2);
        if (via) parent.set(id2, via);
        const result = best + 1;
        dist.set(id2, result);
        return result;
      };
      let tip, length = 0;
      for (const child of leaves) {
        const value = depth2(child.id, /* @__PURE__ */ new Set());
        if (value > length) {
          length = value;
          tip = child.id;
        }
      }
      for (let id2 = tip; id2; id2 = parent.get(id2)) spine.add(id2);
    }
    if (!content) {
      const input = {
        id: `${region.id}-content`,
        children: leaves,
        edges: internal,
        layoutOptions: layoutOptions(spec.direction ?? "TB", "[top=0,left=0,bottom=0,right=0]", spec)
      };
      const output = leaves.length ? await elk.layout(input) : void 0;
      if (output?.children && spine.size > 1 && spec.direction === "LR") {
        const horizontal = true;
        const members = output.children.filter((child) => spine.has(child.id));
        const centre = (child) => horizontal ? (child.y ?? 0) + (child.height ?? 0) / 2 : (child.x ?? 0) + (child.width ?? 0) / 2;
        const axis = members.map(centre).sort((a, b) => a - b)[Math.floor(members.length / 2)];
        const branch = output.children.filter((child) => !spine.has(child.id));
        const sides = new Map(branch.map((child) => [child.id, Math.sign(centre(child) - axis)]));
        for (const child of members) {
          if (horizontal) child.y = axis - (child.height ?? 0) / 2;
          else child.x = axis - (child.width ?? 0) / 2;
        }
        const settle = [...branch].sort((a, b) => Math.abs(centre(a) - axis) - Math.abs(centre(b) - axis));
        const fixed = [...members];
        for (const child of settle) {
          const side = sides.get(child.id);
          for (let pass = 0; pass < 32; pass++) {
            const box = { x: child.x ?? 0, y: child.y ?? 0, width: child.width ?? 0, height: child.height ?? 0 };
            const hit = fixed.find((other) => box.x < (other.x ?? 0) + (other.width ?? 0) + elementGap / 2 && box.x + box.width > (other.x ?? 0) - elementGap / 2 && box.y < (other.y ?? 0) + (other.height ?? 0) + elementGap / 2 && box.y + box.height > (other.y ?? 0) - elementGap / 2);
            if (!hit) break;
            const margin = elementGap / 2 + 1;
            const push = horizontal ? side >= 0 ? hit.y + hit.height + margin - box.y : hit.y - margin - (box.y + box.height) : side >= 0 ? hit.x + hit.width + margin - box.x : hit.x - margin - (box.x + box.width);
            if (horizontal) child.y = (child.y ?? 0) + push;
            else child.x = (child.x ?? 0) + push;
          }
          fixed.push(child);
        }
        const minX = Math.min(0, ...output.children.map((child) => child.x ?? 0));
        const minY = Math.min(0, ...output.children.map((child) => child.y ?? 0));
        for (const child of output.children) {
          child.x = (child.x ?? 0) - minX;
          child.y = (child.y ?? 0) - minY;
        }
        output.width = Math.max(...output.children.map((child) => (child.x ?? 0) + (child.width ?? 0)));
        output.height = Math.max(...output.children.map((child) => (child.y ?? 0) + (child.height ?? 0)));
      }
      content = { children: output?.children ?? [], width: output?.width ?? 0, height: output?.height ?? 0 };
      natural.set(region.id, content);
    }
    const placed = content.children.map((child) => ({ ...child }));
    let width = content.width, height = content.height;
    if (columnLimit > 0 && placed.length > columnLimit) {
      const horizontal = spec.direction === "LR";
      placed.sort((a, b) => (horizontal ? (a.x ?? 0) - (b.x ?? 0) : (a.y ?? 0) - (b.y ?? 0)) || (horizontal ? (a.y ?? 0) - (b.y ?? 0) : (a.x ?? 0) - (b.x ?? 0)));
      const columnCount = Math.ceil(placed.length / columnLimit);
      const before = { x: Array(columnCount).fill(0), y: Array(columnLimit).fill(0) };
      const after = { x: Array(columnCount).fill(0), y: Array(columnLimit).fill(0) };
      const extents = (child, axis) => {
        const half = ((axis === "x" ? child.width : child.height) ?? 0) / 2;
        let low = half, high = half;
        for (const label2 of child.labels ?? []) {
          const start = axis === "x" ? label2.x ?? (child.width ?? 0) + 10 : label2.y ?? 0;
          const size = (axis === "x" ? label2.width : label2.height) ?? 0;
          low = Math.max(low, half - start);
          high = Math.max(high, start + size - half);
        }
        return [low, high];
      };
      const slot = (index) => {
        const column = Math.floor(index / columnLimit), offset = index % columnLimit;
        return { column, row: column % 2 ? columnLimit - 1 - offset : offset };
      };
      placed.forEach((child, index) => {
        const { column, row } = slot(index);
        const [left, right2] = extents(child, "x"), [top, bottom2] = extents(child, "y");
        before.x[column] = Math.max(before.x[column], left);
        after.x[column] = Math.max(after.x[column], right2);
        before.y[row] = Math.max(before.y[row], top);
        after.y[row] = Math.max(after.y[row], bottom2);
      });
      const xs = [], ys = [];
      width = height = 0;
      const columnGap = Math.max(elementGap, ...edges.flatMap((edge) => (edge.labels ?? []).map((label2) => (label2.width ?? 0) + 16)));
      for (let column = 0; column < columnCount; column++) {
        xs.push(width + before.x[column]);
        width += before.x[column] + after.x[column] + columnGap;
      }
      for (let row = 0; row < columnLimit; row++) {
        ys.push(height + before.y[row]);
        height += before.y[row] + after.y[row] + elementGap;
      }
      width -= columnGap;
      height -= elementGap;
      placed.forEach((child, index) => {
        const { column, row } = slot(index);
        child.x = xs[column] - (child.width ?? 0) / 2;
        child.y = ys[row] - (child.height ?? 0) / 2;
        columns.set(child.id, `${region.id}-column${column}`);
      });
    } else for (const child of placed) columns.set(child.id, region.id);
    const folded = columnLimit > 0 && placed.length > columnLimit;
    for (const child of nested) await place(child, void 0, depth + 1);
    if (automaticColumns && !columnLimit && nested.length > 1) {
      for (const child of nested) {
        const count = (child.children ?? []).filter((node) => !node.children && !terminal(node)).length;
        const peers = nested.filter((peer) => peer !== child).map((peer) => peer.height ?? 0).sort((a, b) => a - b);
        const typical = peers[Math.floor((peers.length - 1) / 2)] ?? 0;
        if (count > 6 && typical > 0 && (child.height ?? 0) > typical * 2) {
          await place(child, Math.max(3, Math.ceil(count / Math.ceil((child.height ?? 0) / typical))), depth + 1);
        }
      }
    }
    const blocks = [];
    if (placed.length && arranged && nested.length && !folded) {
      const parent = new Map(placed.map((child) => [child.id, child.id]));
      const root2 = (id2) => parent.get(id2) === id2 ? id2 : root2(parent.get(id2));
      for (const edge of edges) {
        const source = edge.sources[0], target = edge.targets[0];
        if (parent.has(source) && parent.has(target)) parent.set(root2(source), root2(target));
      }
      const clusters = /* @__PURE__ */ new Map();
      for (const child of placed) {
        const key = root2(child.id);
        clusters.set(key, [...clusters.get(key) ?? [], child]);
      }
      [...clusters.values()].forEach((leaves2, index) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const child of leaves2) {
          const x = child.x ?? 0, y = child.y ?? 0;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x + (child.width ?? 0));
          maxY = Math.max(maxY, y + (child.height ?? 0));
          for (const label2 of child.labels ?? []) {
            minX = Math.min(minX, x + (label2.x ?? 0));
            minY = Math.min(minY, y + (label2.y ?? 0));
            maxX = Math.max(maxX, x + (label2.x ?? 0) + (label2.width ?? 0));
            maxY = Math.max(maxY, y + (label2.y ?? 0) + (label2.height ?? 0));
          }
          if (clusters.size > 1) columns.set(child.id, `${region.id}-part${index}`);
        }
        blocks.push({ leaves: leaves2, x: minX, y: minY, width: maxX - minX, height: maxY - minY, ids: leaves2.map((child) => child.id) });
      });
    } else if (placed.length) blocks.push({ leaves: placed, x: 0, y: 0, width, height, ids: placed.map((child) => child.id) });
    for (const child of nested) blocks.push({ leaves: [], region: child, x: 0, y: 0, width: child.width ?? 0, height: child.height ?? 0, ids: leafIds(child) });
    let positions, stacks, contentWidth = 0, contentHeight = 0;
    if (arranged && blocks.length > 1) {
      const owner = new Map(blocks.flatMap((block, index) => block.ids.map((id2) => [id2, index])));
      const links = blocks.map(() => blocks.map(() => 0));
      for (const edge of edges) {
        const from = owner.get(edge.sources[0]), to = owner.get(edge.targets[0]);
        if (from !== void 0 && to !== void 0 && from !== to) links[from][to]++;
      }
      const arrangement = arrangeBlocks(blocks, links, spec.direction ?? "TB", regionGap);
      ({ positions, stacks } = arrangement);
      contentWidth = arrangement.width;
      contentHeight = arrangement.height;
    } else {
      let cursor = 0;
      positions = blocks.map((block) => {
        const position = { x: cursor, y: 0 };
        contentWidth = cursor + block.width;
        contentHeight = Math.max(contentHeight, block.height);
        cursor = contentWidth + (contentWidth > 0 ? regionGap : 0);
        return position;
      });
      stacks = [[blocks.map((_, index) => index)]];
    }
    blocks.forEach((block, index) => {
      const x = inset.left + positions[index].x, y = inset.top + positions[index].y;
      if (block.region) {
        block.region.x = x;
        block.region.y = y;
      }
      for (const child of block.leaves) {
        child.x = (child.x ?? 0) - block.x + x;
        child.y = (child.y ?? 0) - block.y + y;
      }
      if (!stacking) return;
      const key = `${region.id}#${index}`;
      for (const id2 of block.ids) {
        const membership = stacking.memberships.get(id2) ?? /* @__PURE__ */ new Map();
        membership.set(region.id, index);
        stacking.memberships.set(id2, membership);
      }
      stacking.rects.set(key, { x, y, width: block.width, height: block.height });
      stacking.blocks.set(key, { nodes: block.ids, containers: block.region ? containerIds(block.region) : [] });
    });
    if (stacking) stacking.regions.set(region.id, { depth, stacks: stacks.map((stack) => stack.map((tier) => tier.map((index) => `${region.id}#${index}`))) });
    const right = inset.left + contentWidth, bottom = inset.top + contentHeight;
    const terminals = (region.children ?? []).filter(terminal);
    region.children = [...placed, ...nested, ...terminals];
    region.width = Math.max(minimumSizes.get(region.id).width, right + inset.right);
    region.height = Math.max(minimumSizes.get(region.id).height, bottom + inset.bottom);
    region.edges = [];
  }
  await place(root);
  return root;
}
function collectLayout(root, refs, containerRefs) {
  const nodes = [], containers = [];
  function visit(node, parent, depth) {
    const position = { x: parent.x + (node.x ?? 0), y: parent.y + (node.y ?? 0) };
    const ref = refs.get(node.id), container = containerRefs.get(node.id);
    if (ref) {
      const label2 = node.labels?.find((candidate) => candidate.id === `${ref.id}-caption`);
      const caption = label2 ? {
        x: label2.x ?? ref.width + 10,
        y: label2.y ?? 0,
        width: label2.width ?? 0,
        height: label2.height ?? 0,
        value: label2.text ?? ref.node.label,
        size: Math.max(10, ref.theme.fontSize - 2)
      } : void 0;
      nodes.push({ ...position, width: node.width ?? ref.width, height: node.height ?? ref.height, ref, caption });
    }
    if (container) containers.push({ ...position, width: node.width ?? 200, height: node.height ?? 140, ref: container, depth });
    for (const child of node.children ?? []) visit(child, position, depth + 1);
  }
  visit(root, { x: -(root.x ?? 0), y: -(root.y ?? 0) }, 0);
  return { nodes, containers, routes: [], width: root.width ?? 240, height: root.height ?? 160 };
}
function intersects(a, b, margin = 0) {
  return a.x < b.x + b.width + margin && a.x + a.width + margin > b.x && a.y < b.y + b.height + margin && a.y + a.height + margin > b.y;
}
function outward(side) {
  return side === "right" ? { x: 1, y: 0 } : side === "left" ? { x: -1, y: 0 } : side === "bottom" ? { x: 0, y: 1 } : { x: 0, y: -1 };
}
function compactCoords(values, keep) {
  const sorted = [...values].sort((a, b) => a - b);
  const pinned = new Set(keep);
  const result = [];
  for (const v of sorted) {
    const prev = result[result.length - 1];
    if (prev !== void 0 && Math.abs(v - prev) < 0.75) {
      if (pinned.has(v) && !pinned.has(prev)) result[result.length - 1] = v;
      continue;
    }
    result.push(v);
  }
  for (const k of keep) if (!result.includes(k)) {
    result.push(k);
    result.sort((a, b) => a - b);
  }
  return result;
}
function borderHugPenalty(a, b, containers) {
  if (!containers.length) return 0;
  const zone = 18;
  const horizontal = Math.abs(a.y - b.y) < 0.01;
  let penalty = 0;
  if (horizontal) {
    const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
    if (hi - lo < 1) return 0;
    for (const box of containers) {
      const overlap = Math.min(hi, box.x + box.width + zone) - Math.max(lo, box.x - zone);
      if (overlap <= 2) continue;
      let dist = Math.min(Math.abs(a.y - box.y), Math.abs(a.y - (box.y + box.height)));
      if (box.ref.kind === "node") dist = Math.min(dist, Math.abs(a.y - (box.y + 10)));
      if (dist < zone) penalty += (zone - dist) * overlap * 0.6 + (zone - dist) * 8 + 70;
    }
  } else {
    const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
    if (hi - lo < 1) return 0;
    for (const box of containers) {
      const overlap = Math.min(hi, box.y + box.height + zone) - Math.max(lo, box.y - zone);
      if (overlap <= 2) continue;
      let dist = Math.min(Math.abs(a.x - box.x), Math.abs(a.x - (box.x + box.width)));
      if (box.ref.kind === "node") dist = Math.min(dist, Math.abs(a.x - (box.x + box.width - 12)));
      if (dist < zone) penalty += (zone - dist) * overlap * 0.6 + (zone - dist) * 8 + 70;
    }
  }
  return penalty;
}
var routerScratch = {
  size: 0,
  epoch: 0,
  valid: new Uint8Array(0),
  edgeStamp: new Uint32Array(0),
  edgeOk: new Uint8Array(0),
  edgeValues: new Float64Array(0),
  costStamp: new Uint32Array(0),
  costs: new Float64Array(0),
  previous: new Int32Array(0)
};
function routerBuffers(vertexCount) {
  const scratch = routerScratch;
  if (scratch.size < vertexCount) {
    const size = Math.max(vertexCount, scratch.size * 2);
    scratch.valid = new Uint8Array(size);
    scratch.edgeStamp = new Uint32Array(size * 2);
    scratch.edgeOk = new Uint8Array(size * 2);
    scratch.edgeValues = new Float64Array(size * 12);
    scratch.costStamp = new Uint32Array(size * 3);
    scratch.costs = new Float64Array(size * 3);
    scratch.previous = new Int32Array(size * 3);
    scratch.size = size;
    scratch.epoch = 0;
  }
  if (++scratch.epoch >= 4294967295) {
    scratch.edgeStamp.fill(0);
    scratch.costStamp.fill(0);
    scratch.epoch = 1;
  }
  return scratch;
}
function routerLines(count) {
  const lines = [];
  for (let i = 0; i < count; i++) lines.push({ interior: [], wall: [], parallel: [], crossing: [], border: [], ride: [] });
  return lines;
}
function obstacleRouter(start, end, obstacles, used, guards, containers = [], shared = [], arms = []) {
  const xs = /* @__PURE__ */ new Set([start.x, end.x]);
  const ys = /* @__PURE__ */ new Set([start.y, end.y]);
  const obsXs = /* @__PURE__ */ new Set(), obsYs = /* @__PURE__ */ new Set();
  let left = Math.min(start.x, end.x), right = Math.max(start.x, end.x);
  let top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y);
  for (const box of obstacles) {
    xs.add(box.x);
    xs.add(box.x + box.width);
    ys.add(box.y);
    ys.add(box.y + box.height);
    obsXs.add(box.x);
    obsXs.add(box.x + box.width);
    obsYs.add(box.y);
    obsYs.add(box.y + box.height);
    left = Math.min(left, box.x);
    right = Math.max(right, box.x + box.width);
    top = Math.min(top, box.y);
    bottom = Math.max(bottom, box.y + box.height);
  }
  for (const box of containers) {
    obsXs.add(box.x);
    obsXs.add(box.x + box.width);
    obsYs.add(box.y);
    obsYs.add(box.y + box.height);
    xs.add(box.x - 24);
    xs.add(box.x + 22);
    xs.add(box.x + box.width - 22);
    xs.add(box.x + box.width + 24);
    ys.add(box.y - 24);
    ys.add(box.y + box.height - 22);
    ys.add(box.y + box.height + 24);
    left = Math.min(left, box.x);
    right = Math.max(right, box.x + box.width);
    top = Math.min(top, box.y);
    bottom = Math.max(bottom, box.y + box.height);
  }
  const addCorridors = (raw, target) => {
    const sorted = [...raw].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      const span = sorted[i] - sorted[i - 1];
      if (span >= 12) target.add(sorted[i - 1] + span / 2);
      if (span >= 44) {
        target.add(sorted[i - 1] + span / 3);
        target.add(sorted[i - 1] + span * 2 / 3);
      }
    }
  };
  addCorridors(obsXs, xs);
  addCorridors(obsYs, ys);
  for (const path of used) for (let index = 1; index < path.length; index++) {
    const a = path[index - 1], b = path[index];
    if (Math.abs(a.x - b.x) < 0.01) {
      xs.add(a.x - 16);
      xs.add(a.x + 16);
    } else {
      ys.add(a.y - 16);
      ys.add(a.y + 16);
    }
  }
  for (const path of shared) for (const point2 of path) {
    xs.add(point2.x);
    ys.add(point2.y);
  }
  xs.add(left - 24);
  xs.add(left - 44);
  xs.add(right + 24);
  xs.add(right + 44);
  ys.add(top - 24);
  ys.add(top - 44);
  ys.add(bottom + 24);
  ys.add(bottom + 44);
  const columns = compactCoords(xs, [start.x, end.x]);
  const rows = compactCoords(ys, [start.y, end.y]);
  const columnsCount = columns.length, rowsCount = rows.length;
  const vertexCount = columnsCount * rowsCount;
  const obstacleCount = obstacles.length;
  const innerX0 = new Float64Array(obstacleCount), innerX1 = new Float64Array(obstacleCount);
  const innerY0 = new Float64Array(obstacleCount), innerY1 = new Float64Array(obstacleCount);
  const wallX0 = new Float64Array(obstacleCount), wallX1 = new Float64Array(obstacleCount);
  const wallY0 = new Float64Array(obstacleCount), wallY1 = new Float64Array(obstacleCount);
  for (let i = 0; i < obstacleCount; i++) {
    const box = obstacles[i];
    innerX0[i] = box.x + 0.01;
    innerX1[i] = box.x + box.width - 0.01;
    innerY0[i] = box.y + 0.01;
    innerY1[i] = box.y + box.height - 0.01;
    wallX0[i] = box.x + 1;
    wallX1[i] = box.x + box.width - 1;
    wallY0[i] = box.y + 1;
    wallY1[i] = box.y + box.height - 1;
  }
  const segCX = [], segCY = [], segDX = [], segDY = [], segShared = [];
  for (const [paths, isShared] of [[used, false], [shared, true]]) for (const path of paths) for (let index = 1; index < path.length; index++) {
    const c = path[index - 1], d = path[index];
    segCX.push(c.x);
    segCY.push(c.y);
    segDX.push(d.x);
    segDY.push(d.y);
    segShared.push(isShared);
  }
  const segmentCount = segCX.length;
  const zone = 18;
  const rowLines = routerLines(rowsCount);
  for (let row = 0; row < rowsCount; row++) {
    const y = rows[row], line2 = rowLines[row];
    for (let i = 0; i < obstacleCount; i++) {
      const box = obstacles[i];
      if (y > innerY0[i] && y < innerY1[i]) line2.interior.push(i);
      if (Math.abs(y - box.y) < 1.5 || Math.abs(y - (box.y + box.height)) < 1.5) line2.wall.push(i);
    }
    for (let i = 0; i < segmentCount; i++) {
      const cx = segCX[i], cy = segCY[i], dx = segDX[i], dy = segDY[i];
      if (cy === dy) {
        const dist = Math.abs(y - cy);
        if (dist < 16 && !(segShared[i] && dist < 0.1)) line2.parallel.push(Math.min(cx, dx), Math.max(cx, dx), dist);
        else if (segShared[i] && dist < 0.1) line2.ride.push(Math.min(cx, dx), Math.max(cx, dx));
      }
      if (!(Math.abs(cy - dy) < 0.01) && y > Math.min(y, y, cy, dy) + 0.01 && y < Math.max(y, y, cy, dy) - 0.01) line2.crossing.push(cx, Math.min(cx, dx), Math.max(cx, dx));
    }
    for (let i = 0; i < containers.length; i++) {
      const box = containers[i];
      let dist = Math.min(Math.abs(y - box.y), Math.abs(y - (box.y + box.height)));
      if (box.ref.kind === "node") dist = Math.min(dist, Math.abs(y - (box.y + 10)));
      if (dist < zone) line2.border.push(box.x - zone, box.x + box.width + zone, dist);
    }
  }
  const columnLines = routerLines(columnsCount);
  for (let column = 0; column < columnsCount; column++) {
    const x = columns[column], line2 = columnLines[column];
    for (let i = 0; i < obstacleCount; i++) {
      const box = obstacles[i];
      if (x > innerX0[i] && x < innerX1[i]) line2.interior.push(i);
      if (Math.abs(x - box.x) < 1.5 || Math.abs(x - (box.x + box.width)) < 1.5) line2.wall.push(i);
    }
    for (let i = 0; i < segmentCount; i++) {
      const cx = segCX[i], cy = segCY[i], dx = segDX[i], dy = segDY[i];
      if (cx === dx) {
        const dist = Math.abs(x - cx);
        if (dist < 16 && !(segShared[i] && dist < 0.1)) line2.parallel.push(Math.min(cy, dy), Math.max(cy, dy), dist);
        else if (segShared[i] && dist < 0.1) line2.ride.push(Math.min(cy, dy), Math.max(cy, dy));
      }
      if (Math.abs(cy - dy) < 0.01 && x > Math.min(x, x, cx, dx) + 0.01 && x < Math.max(x, x, cx, dx) - 0.01) line2.crossing.push(cy, Math.min(cy, dy), Math.max(cy, dy));
    }
    for (let i = 0; i < containers.length; i++) {
      const box = containers[i];
      let dist = Math.min(Math.abs(x - box.x), Math.abs(x - (box.x + box.width)));
      if (box.ref.kind === "node") dist = Math.min(dist, Math.abs(x - (box.x + box.width - 12)));
      if (dist < zone) line2.border.push(box.y - zone, box.y + box.height + zone, dist);
    }
  }
  const scratch = routerBuffers(vertexCount), epoch = scratch.epoch;
  const { valid, edgeStamp, edgeOk, edgeValues, costStamp, costs, previous } = scratch;
  for (let row = 0; row < rowsCount; row++) {
    const interior = rowLines[row].interior;
    for (let column = 0; column < columnsCount; column++) {
      const x = columns[column];
      let inside = false;
      for (let k = 0; k < interior.length; k++) {
        const i = interior[k];
        if (x > innerX0[i] && x < innerX1[i]) {
          inside = true;
          break;
        }
      }
      valid[row * columnsCount + column] = inside ? 0 : 1;
    }
  }
  const armMask = /* @__PURE__ */ new Map();
  for (const arm of arms) {
    const column = columns.indexOf(arm.x), row = rows.indexOf(arm.y);
    if (column < 0 || row < 0) continue;
    const vertex = row * columnsCount + column;
    armMask.set(vertex, (armMask.get(vertex) ?? 0) | 1 << (arm.dx < 0 ? 0 : arm.dx > 0 ? 1 : arm.dy < 0 ? 2 : 3));
  }
  const startVertex = rows.indexOf(start.y) * columnsCount + columns.indexOf(start.x);
  const endVertex = rows.indexOf(end.y) * columnsCount + columns.indexOf(end.x);
  if (!valid[startVertex] || !valid[endVertex]) return void 0;
  const evaluate = (line2, lo, hi, wallLo, wallHi, innerLo, innerHi, out, at) => {
    const interior = line2.interior;
    for (let k = 0; k < interior.length; k++) {
      const i = interior[k];
      if (hi > innerLo[i] && lo < innerHi[i]) return false;
    }
    let overlap = 0, crossings = 0, nearParallel = 0;
    const parallel = line2.parallel;
    for (let k = 0; k < parallel.length; k += 3) {
      const span = Math.max(0, Math.min(hi, parallel[k + 1]) - Math.max(lo, parallel[k]));
      if (span > 0) {
        const dist = parallel[k + 2];
        if (dist < 0.1) overlap += span;
        else nearParallel += span * (16 - dist) * 0.9 + 18;
      }
    }
    const crossing = line2.crossing;
    for (let k = 0; k < crossing.length; k += 3) {
      const value = crossing[k];
      if (value > Math.min(lo, crossing[k + 1]) + 0.01 && value < Math.max(hi, crossing[k + 2]) - 0.01) crossings++;
    }
    let ridden = 0;
    const ride = line2.ride;
    for (let k = 0; k < ride.length; k += 2) ridden = Math.max(ridden, Math.min(hi, ride[k + 1]) - Math.max(lo, ride[k]));
    const segLen = hi - lo - Math.max(0, ridden) * 0.02;
    let hug = false;
    const wall = line2.wall;
    for (let k = 0; k < wall.length; k++) {
      const i = wall[k];
      if (hi > wallLo[i] && lo < wallHi[i]) {
        hug = true;
        break;
      }
    }
    let borderHug = 0;
    if (containers.length && !(hi - lo < 1)) {
      const border = line2.border;
      for (let k = 0; k < border.length; k += 3) {
        const overlapSpan = Math.min(hi, border[k + 1]) - Math.max(lo, border[k]);
        if (overlapSpan <= 2) continue;
        const dist = border[k + 2];
        borderHug += (zone - dist) * overlapSpan * 0.6 + (zone - dist) * 8 + 70;
      }
    }
    out[at] = segLen;
    out[at + 1] = overlap * 8;
    out[at + 2] = nearParallel;
    out[at + 3] = crossings * 80;
    out[at + 4] = hug ? Math.min(44, segLen * 0.55 + 22) : 0;
    out[at + 5] = borderHug;
    return true;
  };
  const heapState = [], heapCost = [], heapScore = [];
  const push = (state, cost, score) => {
    let index = heapState.length;
    heapState.push(state);
    heapCost.push(cost);
    heapScore.push(score);
    while (index > 0) {
      const parent = index - 1 >> 1;
      if (heapScore[parent] <= score) break;
      heapState[index] = heapState[parent];
      heapCost[index] = heapCost[parent];
      heapScore[index] = heapScore[parent];
      index = parent;
    }
    heapState[index] = state;
    heapCost[index] = cost;
    heapScore[index] = score;
  };
  const startOut = guards?.startSide ? outward(guards.startSide) : void 0;
  const endOut = guards?.endSide ? outward(guards.endSide) : void 0;
  const startAlignedHorizontal = guards?.startSide ? guards.startSide === "left" || guards.startSide === "right" : false;
  const turnBias = guards?.startSide ? guards.turnBias : void 0;
  const endAxis = !guards?.endSide ? 0 : guards.endSide === "left" || guards.endSide === "right" ? 1 : 2;
  costs[startVertex * 3] = 0;
  costStamp[startVertex * 3] = epoch;
  previous[startVertex * 3] = -1;
  push(startVertex * 3, 0, Math.abs(start.x - end.x) + Math.abs(start.y - end.y));
  let finish = -1;
  while (heapState.length) {
    const currentState = heapState[0], currentCost = heapCost[0];
    const lastState = heapState.pop(), lastCost = heapCost.pop(), lastScore = heapScore.pop();
    const size = heapState.length;
    if (size) {
      let index = 0;
      while (index * 2 + 1 < size) {
        let child = index * 2 + 1;
        if (child + 1 < size && heapScore[child + 1] < heapScore[child]) child++;
        if (lastScore <= heapScore[child]) break;
        heapState[index] = heapState[child];
        heapCost[index] = heapCost[child];
        heapScore[index] = heapScore[child];
        index = child;
      }
      heapState[index] = lastState;
      heapCost[index] = lastCost;
      heapScore[index] = lastScore;
    }
    if (currentCost !== costs[currentState]) continue;
    const vertex = currentState / 3 | 0;
    if (vertex === endVertex) {
      finish = currentState;
      break;
    }
    const currentDirection = currentState % 3;
    const column = vertex % columnsCount, row = vertex / columnsCount | 0;
    const ax = columns[column], ay = rows[row];
    for (let n2 = 0; n2 < 4; n2++) {
      let neighbor, edge, bx, by;
      const horizontal = n2 < 2;
      if (n2 === 0) {
        if (column === 0) continue;
        neighbor = vertex - 1;
        edge = neighbor;
        bx = columns[column - 1];
        by = ay;
      } else if (n2 === 1) {
        if (column + 1 >= columnsCount) continue;
        neighbor = vertex + 1;
        edge = vertex;
        bx = columns[column + 1];
        by = ay;
      } else if (n2 === 2) {
        if (row === 0) continue;
        neighbor = vertex - columnsCount;
        edge = neighbor;
        bx = ax;
        by = rows[row - 1];
      } else {
        if (row + 1 >= rowsCount) continue;
        neighbor = vertex + columnsCount;
        edge = vertex;
        bx = ax;
        by = rows[row + 1];
      }
      if (!valid[neighbor]) continue;
      if (startOut && vertex === startVertex && (bx - ax) * startOut.x + (by - ay) * startOut.y < -0.01) continue;
      if (endOut && neighbor === endVertex && (bx - ax) * endOut.x + (by - ay) * endOut.y > 0.01) continue;
      const edgeIndex = horizontal ? edge : edge + vertexCount, at = edgeIndex * 6, values = edgeValues;
      if (edgeStamp[edgeIndex] !== epoch) {
        edgeStamp[edgeIndex] = epoch;
        edgeOk[edgeIndex] = (horizontal ? evaluate(rowLines[row], Math.min(ax, bx), Math.max(ax, bx), wallX0, wallX1, innerX0, innerX1, values, at) : evaluate(columnLines[column], Math.min(ay, by), Math.max(ay, by), wallY0, wallY1, innerY0, innerY1, values, at)) ? 1 : 0;
      }
      if (!edgeOk[edgeIndex]) continue;
      const direction = horizontal ? 1 : 2;
      const state = neighbor * 3 + direction;
      const bias = turnBias && vertex === startVertex && (turnBias === "early" && horizontal === startAlignedHorizontal || turnBias === "late" && horizontal !== startAlignedHorizontal) ? 0.5 : 0;
      const kink = armMask.size && ((armMask.get(vertex) ?? 0) >> n2 & 1 || (armMask.get(neighbor) ?? 0) >> (n2 ^ 1) & 1) ? 36 : 0;
      const cost = currentCost + values[at] + (currentDirection && currentDirection !== direction ? 28 : 0) + (neighbor === endVertex && endAxis && endAxis !== direction ? 1 : 0) + kink + values[at + 1] + values[at + 2] + values[at + 3] + values[at + 4] + values[at + 5] + bias;
      if (costStamp[state] === epoch && cost >= costs[state]) continue;
      costs[state] = cost;
      costStamp[state] = epoch;
      previous[state] = currentState;
      push(state, cost, cost + Math.abs(bx - end.x) + Math.abs(by - end.y));
    }
  }
  if (finish < 0) return void 0;
  const result = [];
  for (let state = finish; state >= 0; state = previous[state]) {
    const vertex = state / 3 | 0;
    result.push({ x: columns[vertex % columnsCount], y: rows[vertex / columnsCount | 0] });
  }
  result.reverse();
  return simplify(result);
}
function simplify(points) {
  const result = [];
  for (const point2 of points) {
    const last = result[result.length - 1];
    if (last && Math.abs(last.x - point2.x) < 1e-3 && Math.abs(last.y - point2.y) < 1e-3) continue;
    const before = result[result.length - 2];
    if (before && last && (Math.abs(before.x - last.x) < 1e-3 && Math.abs(last.x - point2.x) < 1e-3 || Math.abs(before.y - last.y) < 1e-3 && Math.abs(last.y - point2.y) < 1e-3)) result.pop();
    result.push({ ...point2 });
  }
  return result;
}
function anchorPoint(box, anchor) {
  return { x: box.x + box.width * anchor.x, y: box.y + box.height * anchor.y };
}
function attachmentSides(preferred, anchor) {
  const sides = [preferred, ...["left", "right", "top", "bottom"].filter((side) => side !== preferred)];
  if (!anchor) return sides;
  const distances = { left: anchor.x, right: 1 - anchor.x, top: anchor.y, bottom: 1 - anchor.y };
  const closest = Math.min(...Object.values(distances));
  return sides.filter((side) => distances[side] <= closest + Number.EPSILON);
}
function directEndpoint(box, other, toward) {
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  if (box.ref.kind === "actor") {
    const dx2 = (toward?.x ?? other.x + other.width / 2) - cx, dy2 = (toward?.y ?? other.y + other.height / 2) - cy;
    if (Math.abs(dx2) < box.width / 2 && Math.abs(dy2) > box.height / 2)
      return { x: cx, y: dy2 > 0 ? box.y + box.height : box.y };
    return { x: cx + (dx2 >= 0 ? 25 : -25) * box.width / box.ref.renderWidth, y: box.y + 35 * box.height / box.ref.renderHeight };
  }
  const destination = toward ?? (other.ref.kind === "actor" ? directEndpoint(other, box) : { x: other.x + other.width / 2, y: other.y + other.height / 2 });
  const dx = destination.x - cx, dy = destination.y - cy;
  if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) return { x: cx, y: cy };
  if (box.ref.kind === "decision") {
    const rx = box.width / 2, ry = box.height / 2;
    const scale2 = 1 / (Math.abs(dx) / rx + Math.abs(dy) / ry);
    return { x: cx + dx * scale2, y: cy + dy * scale2 };
  }
  if (box.ref.kind === "usecase" || box.ref.kind === "start" || box.ref.kind === "end") {
    const rx = box.width / 2, ry = box.height / 2;
    const scale2 = 1 / Math.sqrt(dx * dx / (rx * rx) + dy * dy / (ry * ry));
    return { x: cx + dx * scale2, y: cy + dy * scale2 };
  }
  const scaleX = Math.abs(dx) < 1e-3 ? Infinity : box.width / 2 / Math.abs(dx);
  const scaleY = Math.abs(dy) < 1e-3 ? Infinity : box.height / 2 / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: cx + dx * scale, y: cy + dy * scale };
}
function layoutUsecases(refs, edges, spec, theme) {
  const horizontal = spec.direction !== "TB";
  const axis = horizontal ? "y" : "x", size = horizontal ? "height" : "width";
  const gap = spec.layout?.elementGap ?? 48, regionGap = spec.layout?.regionGap ?? 72;
  const nodes = refs.map((ref) => ({ x: 0, y: 0, width: ref.width, height: ref.height, ref }));
  const actors = nodes.filter((box) => box.ref.kind === "actor" && !box.ref.node.group);
  const cases = nodes.filter((box) => !actors.includes(box));
  const byId = new Map(nodes.map((box) => [box.ref.node.id, box]));
  const caseIds = new Set(cases.map((box) => box.ref.node.id));
  const relations = edges.filter((ref) => caseIds.has(ref.edge.from) && caseIds.has(ref.edge.to) && ref.edge.from !== ref.edge.to).map((ref) => edgeKind(ref.edge, "usecase") === "extend" ? [ref.edge.to, ref.edge.from] : [ref.edge.from, ref.edge.to]);
  const outgoing = new Map(cases.map((box) => [box.ref.node.id, []]));
  for (const [source, target] of relations) outgoing.get(source).push(target);
  const active = /* @__PURE__ */ new Set(), visited = /* @__PURE__ */ new Set(), ordered = [];
  const forward = [];
  function visit(id2) {
    if (visited.has(id2)) return;
    visited.add(id2);
    active.add(id2);
    for (const target of outgoing.get(id2) ?? []) if (!active.has(target)) {
      forward.push([id2, target]);
      visit(target);
    }
    active.delete(id2);
    ordered.push(id2);
  }
  for (const box of cases) visit(box.ref.node.id);
  const ranks = new Map(cases.map((box) => [box.ref.node.id, 0]));
  for (const source of ordered.reverse()) for (const [from, target] of forward)
    if (from === source) ranks.set(target, Math.max(ranks.get(target), ranks.get(source) + 1));
  const owner = /* @__PURE__ */ new Map();
  for (const [index, actor] of actors.entries()) {
    const queue = edges.flatMap((ref) => ref.edge.from === actor.ref.node.id && caseIds.has(ref.edge.to) ? [ref.edge.to] : ref.edge.to === actor.ref.node.id && caseIds.has(ref.edge.from) ? [ref.edge.from] : []);
    const distances = new Map(queue.map((id2) => [id2, 0]));
    for (let offset = 0; offset < queue.length; offset++) {
      const id2 = queue[offset], distance = distances.get(id2);
      const priority = distance * actors.length + index;
      if (priority < (owner.get(id2) ?? Infinity)) owner.set(id2, priority);
      for (const [source, target] of relations) {
        const neighbor = source === id2 ? target : target === id2 ? source : void 0;
        if (neighbor && !distances.has(neighbor)) {
          distances.set(neighbor, distance + 1);
          queue.push(neighbor);
        }
      }
    }
  }
  const buckets = [];
  const containers = [];
  const groups = spec.groups ?? [];
  function region(id2, depth) {
    const group = groups.find((candidate) => candidate.id === id2);
    const header = group ? groupHeaderHeight(group, theme.fontSize) : 0;
    const padding = group ? 28 : 0, top = group ? header + 24 : 0;
    const leaves = cases.filter((box) => box.ref.node.group === id2);
    const layers = [...new Set(leaves.map((box) => ranks.get(box.ref.node.id)))].sort((first, second) => first - second).map((rank) => leaves.filter((box) => ranks.get(box.ref.node.id) === rank).sort((first, second) => {
      const firstOwner = owner.get(first.ref.node.id), secondOwner = owner.get(second.ref.node.id);
      return (firstOwner === void 0 ? actors.length : firstOwner % Math.max(1, actors.length)) - (secondOwner === void 0 ? actors.length : secondOwner % Math.max(1, actors.length));
    })).flatMap((layer2) => {
      const limit = spec.layout?.maxPerColumn ?? 0;
      return limit > 0 ? Array.from({ length: Math.ceil(layer2.length / limit) }, (_, index) => layer2.slice(index * limit, (index + 1) * limit)) : [layer2];
    });
    const rows = Math.max(0, ...layers.map((layer2) => layer2.length));
    const rowSize = Math.max(1, ...leaves.map((box) => box[size]));
    const rowGap = Math.max(gap, ...edges.flatMap((ref) => ref.labels.map((label2) => (horizontal ? label2.height : label2.width) + 16)));
    const fan = Math.max(1, ...leaves.map((box) => relations.filter(([source, target]) => source === box.ref.node.id || target === box.ref.node.id).length));
    const layerGap = Math.max(regionGap, ...edges.flatMap((ref) => ref.labels.map((label2) => (horizontal ? label2.width : label2.height) + 24 + Math.max(0, fan - 2) * 32)));
    const grids = [];
    let extent = 0;
    for (const layer2 of layers) {
      const alongSize = Math.max(...layer2.map((box) => horizontal ? box.width : box.height));
      const slots = Array.from({ length: rows }, (_, index) => (horizontal ? top : padding) + rowSize / 2 + index * (rowSize + rowGap));
      for (const [index, box] of layer2.entries()) {
        box[axis] = slots[index + Math.floor((rows - layer2.length) / 2)] - box[size] / 2;
        if (horizontal) box.x = padding + extent + (alongSize - box.width) / 2;
        else box.y = top + extent + (alongSize - box.height) / 2;
      }
      grids.push({ boxes: layer2, slots });
      extent += alongSize + layerGap;
    }
    const across = rows ? rows * rowSize + (rows - 1) * rowGap : 0;
    let width = padding * 2 + (horizontal ? Math.max(0, extent - layerGap) : across);
    let height = top + padding + (horizontal ? across : Math.max(0, extent - layerGap));
    const members = [...leaves], regions = [];
    for (const child of groups.filter((candidate) => candidate.parent === id2)) {
      const placed2 = region(child.id, depth + 1);
      const dx = Math.max(padding, width - padding + (members.length || regions.length ? regionGap : 0)), dy = top;
      for (const box of placed2.members) {
        box.x += dx;
        box.y += dy;
      }
      for (const box of placed2.regions) {
        box.x += dx;
        box.y += dy;
      }
      for (const grid of placed2.grids) grid.slots = grid.slots.map((slot) => slot + (horizontal ? dy : dx));
      members.push(...placed2.members);
      regions.push(...placed2.regions);
      grids.push(...placed2.grids);
      width = dx + placed2.width + padding;
      height = Math.max(height, dy + placed2.height + padding);
    }
    if (group) {
      width = Math.max(width, groupTitleWidth(group.kind, group.label, theme.fontSize) + 56, 180);
      height = Math.max(height, header + 88);
      regions.push({ x: 0, y: 0, width, height, depth, ref: { id: `usecase-${group.id}`, originalId: group.id, label: group.label, kind: group.kind ?? "boundary", header } });
    }
    return { width, height, members, regions, grids };
  }
  const placed = region(void 0, 0);
  containers.push(...placed.regions);
  buckets.push(...placed.grids);
  const minAlong = Math.min(0, ...cases.map((box) => horizontal ? box.x : box.y), ...containers.map((box) => horizontal ? box.x : box.y));
  const maxAlong = Math.max(180, ...cases.map((box) => horizontal ? box.x + box.width : box.y + box.height), ...containers.map((box) => horizontal ? box.x + box.width : box.y + box.height));
  const related = (actor) => edges.flatMap((ref) => ref.edge.from === actor.ref.node.id ? [byId.get(ref.edge.to)] : ref.edge.to === actor.ref.node.id ? [byId.get(ref.edge.from)] : []).filter((box) => box !== actor);
  const arm = (box) => horizontal ? 35 * box.height / box.ref.renderHeight : box.width / 2;
  const center = (box) => box[axis] + box[size] / 2;
  const positionActor = (actor, cross2, far) => {
    actor[axis] = cross2 - arm(actor);
    if (horizontal) actor.x = far ? maxAlong + regionGap : minAlong - regionGap - actor.width;
    else actor.y = far ? maxAlong + regionGap : minAlong - regionGap - actor.height;
  };
  const positioned = [];
  for (const [index, actor] of actors.entries()) {
    const targets = related(actor).filter((box) => caseIds.has(box.ref.node.id));
    const mean = targets.length ? targets.reduce((sum, box) => sum + center(box), 0) / targets.length : index * (actor[size] + gap);
    positionActor(actor, mean, false);
    while (positioned.some((box) => intersects(box, actor, 16))) actor[axis] += actor[size] + gap;
    positioned.push(actor);
  }
  const segments = edges.filter((ref) => ref.edge.from !== ref.edge.to).map((ref) => ({ ref, source: byId.get(ref.edge.from), target: byId.get(ref.edge.to) }));
  function score() {
    let cost = 0;
    const lines = segments.map((segment) => ({ ...segment, start: directEndpoint(segment.source, segment.target), end: directEndpoint(segment.target, segment.source) }));
    for (const line2 of lines) {
      const dx = line2.end.x - line2.start.x, dy = line2.end.y - line2.start.y;
      cost += Math.hypot(dx, dy) / 40 * (edgeKind(line2.ref.edge, "usecase") === "include" ? 1.25 : 1);
      for (const box of nodes) {
        if (box === line2.source || box === line2.target) continue;
        let hit;
        if (box.ref.kind === "usecase") {
          const rx = box.width / 2 + 5, ry = box.height / 2 + 5;
          const startX = (line2.start.x - box.x - box.width / 2) / rx, startY = (line2.start.y - box.y - box.height / 2) / ry;
          const unitX = dx / rx, unitY = dy / ry, squared = unitX * unitX + unitY * unitY;
          const fraction = squared ? Math.max(0, Math.min(1, -(startX * unitX + startY * unitY) / squared)) : 0;
          hit = Math.hypot(startX + unitX * fraction, startY + unitY * fraction) < 1;
        } else hit = segmentIntersectsRect(line2.start, line2.end, box, 4);
        if (hit) cost += 1e6;
      }
    }
    for (let index = 0; index < lines.length; index++) for (const other of lines.slice(index + 1)) {
      const line2 = lines[index];
      const turn = (first, last, point2) => (last.x - first.x) * (point2.y - first.y) - (last.y - first.y) * (point2.x - first.x);
      if (turn(line2.start, line2.end, other.start) * turn(line2.start, line2.end, other.end) < -0.01 && turn(other.start, other.end, line2.start) * turn(other.start, other.end, line2.end) < -0.01) cost += 1e4;
    }
    return cost;
  }
  let best = score();
  for (let pass = 0; pass < 6; pass++) {
    const before = best;
    for (const grid of buckets) for (const box of grid.boxes) {
      const previous = box[axis];
      let chosen = previous, swapped;
      for (const slot of grid.slots) {
        const other = grid.boxes.find((candidate2) => candidate2 !== box && Math.abs(center(candidate2) - slot) < 0.01);
        const otherPosition = other?.[axis];
        box[axis] = slot - box[size] / 2;
        if (other) other[axis] = previous + box[size] / 2 - other[size] / 2;
        const candidate = score();
        if (candidate < best - 0.01) {
          best = candidate;
          chosen = box[axis];
          swapped = other;
        }
        box[axis] = previous;
        if (other) other[axis] = otherPosition;
      }
      box[axis] = chosen;
      if (swapped) swapped[axis] = previous + box[size] / 2 - swapped[size] / 2;
    }
    for (const actor of actors) {
      const previous = { x: actor.x, y: actor.y };
      let chosen = previous;
      const targets = related(actor), positions = targets.map((box) => box.ref.kind === "actor" ? box[axis] + arm(box) : center(box));
      if (positions.length) positions.push(positions.reduce((sum, value) => sum + value, 0) / positions.length);
      const lower = Math.min(0, ...cases.map(center)), upper = Math.max(placed.height, placed.width, ...cases.map(center));
      const step = Math.max(actor[size] / 2 + 8, gap);
      for (let value = lower; value <= upper && positions.length < 80; value += step) positions.push(value);
      for (const cross2 of positions) for (const far of [false, true]) {
        positionActor(actor, cross2, far);
        if (actors.some((other) => other !== actor && intersects(actor, other, 16))) continue;
        const candidate = score();
        if (candidate < best - 0.01) {
          best = candidate;
          chosen = { x: actor.x, y: actor.y };
        }
      }
      Object.assign(actor, chosen);
    }
    if (before - best < 0.01) break;
  }
  return { nodes, containers, routes: [], width: placed.width, height: placed.height };
}
function uncoveredOverlap(lo, hi, allowed) {
  if (hi <= lo) return 0;
  if (!allowed.length) return hi - lo;
  const clipped = allowed.map(([a, b]) => [Math.max(lo, a), Math.min(hi, b)]).filter(([a, b]) => b > a).sort((first, second) => first[0] - second[0]);
  let covered = 0, cursor = lo;
  for (const [a, b] of clipped) {
    const start = Math.max(cursor, a);
    if (b > start) {
      covered += b - start;
      cursor = b;
    }
  }
  return Math.max(0, hi - lo - covered);
}
function opposite(side) {
  return side === "right" ? "left" : side === "left" ? "right" : side === "bottom" ? "top" : "bottom";
}
function routeEdges(edges, result, direction, theme, type, adjustments2) {
  const byId = new Map(result.nodes.map((box) => [box.ref.node.id, box]));
  const baseClearance = Math.max(14, Math.min(20, Math.round(theme.gap * 0.34)));
  const nodeClearance = /* @__PURE__ */ new Map();
  const nodeObstacleIndex = /* @__PURE__ */ new Map();
  for (const box of result.nodes) {
    let c = baseClearance;
    for (const other of result.nodes) {
      if (other === box) continue;
      if (box.y < other.y + other.height && box.y + box.height > other.y) {
        const gx = Math.max(other.x - (box.x + box.width), box.x - (other.x + other.width));
        if (gx > 0) c = Math.min(c, Math.max(4, Math.floor(gx / 2) - 2));
      }
      if (box.x < other.x + other.width && box.x + box.width > other.x) {
        const gy = Math.max(other.y - (box.y + box.height), box.y - (other.y + other.height));
        if (gy > 0) c = Math.min(c, Math.max(4, Math.floor(gy / 2) - 2));
      }
    }
    nodeClearance.set(box, c);
  }
  const obstacles = result.nodes.map((box, index) => {
    nodeObstacleIndex.set(box, index);
    const c = nodeClearance.get(box);
    return { x: box.x - c, y: box.y - c, width: box.width + c * 2, height: box.height + c * 2 };
  });
  for (const box of result.nodes) if (box.caption) obstacles.push({ x: box.x + box.caption.x - 2, y: box.y + box.caption.y - 2, width: box.caption.width + 4, height: box.caption.height + 4 });
  for (const box of result.containers) {
    if (box.ref.kind === "lane") {
      const label2 = measure(box.ref.label, theme.fontSize);
      const top = containerLabelTop(box, direction, label2.height, theme.fontSize);
      obstacles.push({ x: box.x + containerLabelInset - 4, y: top - 4, width: label2.width + 8, height: label2.height + 8 });
    } else obstacles.push({ x: box.x + 3, y: box.y + 3, width: box.width - 6, height: box.ref.header - 3 });
  }
  const assignments = edges.map((ref) => {
    const source = byId.get(ref.edge.from);
    const target = byId.get(ref.edge.to);
    const sourceX = source.x + source.width / 2, sourceY = source.y + source.height / 2;
    const targetX = target.x + target.width / 2, targetY = target.y + target.height / 2;
    const gapX = target.x >= source.x + source.width ? target.x - (source.x + source.width) : source.x >= target.x + target.width ? -(source.x - (target.x + target.width)) : 0;
    const gapY = target.y >= source.y + source.height ? target.y - (source.y + source.height) : source.y >= target.y + target.height ? -(source.y - (target.y + target.height)) : 0;
    const forward = direction === "TB" ? targetY > sourceY : targetX > sourceX;
    const forwardFlow = source !== target && (direction === "TB" ? gapY > 0 : gapX > 0);
    let side;
    if (source === target) side = "right";
    else if (forward && target.ref.kind === "end") side = direction === "TB" ? "bottom" : "right";
    else if (gapX === 0 && gapY !== 0) side = gapY > 0 ? "bottom" : "top";
    else if (gapY === 0 && gapX !== 0) side = gapX > 0 ? "right" : "left";
    else if (gapX !== 0 && gapY !== 0) side = forwardFlow ? direction === "TB" ? "bottom" : "right" : Math.abs(gapX) > Math.abs(gapY) ? gapX > 0 ? "right" : "left" : gapY > 0 ? "bottom" : "top";
    else side = Math.abs(targetX - sourceX) > Math.abs(targetY - sourceY) ? sourceX < targetX ? "right" : "left" : sourceY < targetY ? "bottom" : "top";
    const targetSide = source === target ? "top" : target.ref.kind === "end" ? direction === "TB" ? "top" : "left" : opposite(side);
    const { sourceAnchor, targetAnchor, waypoints = [] } = adjustments2?.edges?.[ref.key] ?? {};
    return { ref, source, target, side, targetSide, forwardFlow, sourceAnchor, targetAnchor, waypoints };
  });
  const used = result.routes.flatMap((route) => route.paths);
  const routed = used.map((path) => ({ path, exitKey: "", entryKey: "", sourceStem: [path[0], path[0]], targetStem: [path[path.length - 1], path[path.length - 1]] }));
  const lineStyle = (edge) => [edgeKind(edge, type), edge.dashed ? 1 : 0, edge.thick ? 1 : 0].join("|");
  const guard = (edge) => byId.get(edge.from)?.ref.kind === "decision";
  const quietTail = (edge) => !edge.toLabel && (!edge.label || guard(edge));
  const quietHead = (edge) => !edge.fromLabel && !edge.label;
  const siblings = (a, b) => !!b && a !== b && a.from !== a.to && b.from !== b.to && lineStyle(a) === lineStyle(b) && (a.from === b.from && quietHead(a) && quietHead(b) || a.to === b.to && quietTail(a) && quietTail(b));
  const usedExits = /* @__PURE__ */ new Set();
  const usedEntries = /* @__PURE__ */ new Set();
  const portOf = (box, attach, anchor) => {
    if (anchor) return anchorPoint(box, anchor);
    const symbol = box.ref.symbol;
    const bounds = symbol ? {
      x: box.x + symbol.x * box.width / box.ref.renderWidth,
      y: box.y + symbol.y * box.height / box.ref.renderHeight,
      width: symbol.width * box.width / box.ref.renderWidth,
      height: symbol.height * box.height / box.ref.renderHeight
    } : box;
    return {
      x: attach === "left" ? bounds.x : attach === "right" ? bounds.x + bounds.width : bounds.x + bounds.width * 0.5,
      y: attach === "top" ? bounds.y : attach === "bottom" ? bounds.y + bounds.height : bounds.y + bounds.height * 0.5
    };
  };
  const rawStub = (box, attach, port = portOf(box, attach)) => {
    const { x, y } = port;
    const c = nodeClearance.get(box) ?? baseClearance;
    let cap = Infinity;
    for (const container of result.containers) {
      if (box.x < container.x || box.x + box.width > container.x + container.width || box.y < container.y || box.y + box.height > container.y + container.height) continue;
      const toEdge = attach === "right" ? container.x + container.width - (box.x + box.width) : attach === "left" ? box.x - container.x : attach === "bottom" ? container.y + container.height - (box.y + box.height) : box.y - container.y;
      if (toEdge >= c + 18) cap = Math.min(cap, Math.floor(toEdge - 18));
    }
    for (const other of result.nodes) {
      if (other === box) continue;
      if (attach === "right" && other.x > box.x + box.width && y > other.y - c && y < other.y + other.height + c) cap = Math.min(cap, Math.max(c + 1, Math.floor((other.x - (box.x + box.width)) / 2)));
      else if (attach === "left" && box.x > other.x + other.width && y > other.y - c && y < other.y + other.height + c) cap = Math.min(cap, Math.max(c + 1, Math.floor((box.x - (other.x + other.width)) / 2)));
      else if (attach === "bottom" && other.y > box.y + box.height && x > other.x - c && x < other.x + other.width + c) cap = Math.min(cap, Math.max(c + 1, Math.floor((other.y - (box.y + box.height)) / 2)));
      else if (attach === "top" && box.y > other.y + other.height && x > other.x - c && x < other.x + other.width + c) cap = Math.min(cap, Math.max(c + 1, Math.floor((box.y - (other.y + other.height)) / 2)));
    }
    return [Math.min(cap, Math.max(c + 2, Math.min(24, Math.round(theme.gap * 0.5)))), cap];
  };
  const stubClear = (box, port, stub) => {
    const ownIndex = nodeObstacleIndex.get(box);
    return !obstacles.some((obstacle, obsIndex) => {
      if (obsIndex === ownIndex) return false;
      return port.y === stub.y ? port.y > obstacle.y && port.y < obstacle.y + obstacle.height && Math.max(port.x, stub.x) > obstacle.x && Math.min(port.x, stub.x) < obstacle.x + obstacle.width : port.x > obstacle.x && port.x < obstacle.x + obstacle.width && Math.max(port.y, stub.y) > obstacle.y && Math.min(port.y, stub.y) < obstacle.y + obstacle.height;
    });
  };
  const stubPoint = (box, attach, distance, port = portOf(box, attach)) => {
    const { x, y } = port;
    return {
      x: attach === "right" ? box.x + box.width + distance : attach === "left" ? box.x - distance : x,
      y: attach === "bottom" ? box.y + box.height + distance : attach === "top" ? box.y - distance : y
    };
  };
  const stubLevels = /* @__PURE__ */ new Map();
  const stubLength = (box, attach) => {
    let level = stubLevels.get(attach);
    if (!level) {
      stubLevels.set(attach, level = /* @__PURE__ */ new Map());
      const sign = attach === "right" || attach === "bottom" ? 1 : -1;
      const entries = result.nodes.map((node) => {
        const [raw, cap] = rawStub(node, attach), point2 = stubPoint(node, attach, raw);
        return { node, raw, cap, coord: attach === "left" || attach === "right" ? point2.x : point2.y };
      }).sort((first, second) => (second.coord - first.coord) * sign);
      let head;
      for (const entry of entries) {
        const longer = head === void 0 ? Infinity : entry.raw + (head - entry.coord) * sign;
        if (head !== void 0 && longer - entry.raw <= 16 && entry.cap === Infinity && stubClear(entry.node, portOf(entry.node, attach), stubPoint(entry.node, attach, longer))) level.set(entry.node, longer);
        else {
          level.set(entry.node, entry.raw);
          if (entry.cap === Infinity) head = entry.coord;
        }
      }
    }
    return level.get(box);
  };
  const straight = (item) => {
    if (item.source === item.target || item.targetSide !== opposite(item.side) || item.waypoints.length) return false;
    if (!attachmentSides(item.side, item.sourceAnchor).includes(item.side) || !attachmentSides(item.targetSide, item.targetAnchor).includes(item.targetSide)) return false;
    const a = portOf(item.source, item.side, item.sourceAnchor), b = portOf(item.target, item.targetSide, item.targetAnchor);
    const horizontal = item.side === "left" || item.side === "right";
    if (Math.abs(horizontal ? a.y - b.y : a.x - b.x) > 0.5) return false;
    const out = outward(item.side);
    if ((b.x - a.x) * out.x + (b.y - a.y) * out.y <= 0) return false;
    const own = [nodeObstacleIndex.get(item.source), nodeObstacleIndex.get(item.target)];
    return !obstacles.some((box, index) => !own.includes(index) && segmentIntersectsRect(a, b, box));
  };
  const routingOrder = [...assignments.filter(straight), ...assignments.filter((item) => !straight(item))];
  const firstRouted = result.routes.length;
  for (const item of routingOrder) {
    const { waypoints, sourceAnchor, targetAnchor } = item;
    if (type === "usecase" && item.source !== item.target && !waypoints.length) {
      const start = sourceAnchor && anchorPoint(item.source, sourceAnchor);
      const end = targetAnchor && anchorPoint(item.target, targetAnchor);
      const route = [start ?? directEndpoint(item.source, item.target, end), end ?? directEndpoint(item.target, item.source, start)];
      result.routes.push({ ref: item.ref, paths: [route] });
      used.push(route);
      routed.push({ path: route, exitKey: "", entryKey: "", sourceStem: [route[0], route[0]], targetStem: [route[1], route[1]] });
      continue;
    }
    const sourceFanout = assignments.filter((candidate) => candidate.source === item.source && candidate.side === item.side).length;
    const targetFanin = assignments.filter((candidate) => candidate.target === item.target && candidate.targetSide === item.targetSide).length;
    const sideSwitch = item.source.ref.kind === "decision" ? 80 : 240;
    const sides = attachmentSides(item.side, sourceAnchor);
    const targetSides = attachmentSides(item.targetSide, targetAnchor);
    let best;
    let bestScore = Infinity;
    const combos = [];
    for (const side of sides) {
      for (const targetSide of targetSides) {
        const sameSideLoop = item.source === item.target && side === targetSide;
        if (sameSideLoop && !sourceAnchor && !targetAnchor) continue;
        const endpoints = [[item.source, side, sourceAnchor], [item.target, targetSide, targetAnchor]];
        const anchors = endpoints.map(([box, attach, anchor]) => {
          const port = portOf(box, attach, anchor);
          const distance = anchor ? rawStub(box, attach, port)[0] : stubLength(box, attach);
          return { port, stub: stubPoint(box, attach, distance, port) };
        });
        if (sameSideLoop && !waypoints.length && anchors[0].stub.x === anchors[1].stub.x && anchors[0].stub.y === anchors[1].stub.y) continue;
        const clear = anchors.every((anchor, index) => stubClear(index ? item.target : item.source, anchor.port, anchor.stub));
        if (!clear) continue;
        const portDx = Math.abs(anchors[0].port.x - anchors[1].port.x), portDy = Math.abs(anchors[0].port.y - anchors[1].port.y);
        const exitKey = `${item.source.ref.id}:${side}` + (sourceAnchor ? `@${sourceAnchor.x},${sourceAnchor.y}` : "");
        const entryKey = `${item.target.ref.id}:${targetSide}` + (targetAnchor ? `@${targetAnchor.x},${targetAnchor.y}` : "");
        const bound = portDx + portDy + (portDx > 1 && portDy > 1 ? 28 : 0) + (usedEntries.has(exitKey) ? 220 : 0) + (usedExits.has(entryKey) ? 220 : 0) + (side === item.side ? 0 : sourceFanout > 1 ? sideSwitch : 32) + (targetSide === item.targetSide ? 0 : targetFanin > 1 ? 240 : item.forwardFlow ? 96 : 32) + (item.target.ref.kind === "end" && targetSide !== item.targetSide ? 200 : 0);
        combos.push({ side, targetSide, anchors, exitKey, entryKey, bound, order: combos.length });
      }
    }
    combos.sort((first, second) => first.bound - second.bound);
    let bestOrder = Infinity;
    for (const { side, targetSide, anchors, exitKey, entryKey, bound, order } of combos) {
      if (bound - 0.05 > bestScore) break;
      const stops = [anchors[0].stub, ...waypoints, anchors[1].stub];
      const middle = [];
      let reachable = true;
      const sharesWith = (prev) => siblings(item.ref.edge, prev.edge) && (prev.edge.from === item.ref.edge.from && prev.exitKey === exitKey || prev.edge.to === item.ref.edge.to && prev.entryKey === entryKey);
      const trunks = routed.filter(sharesWith).map((prev) => prev.path);
      const arms = routed.filter(sharesWith).flatMap((prev) => {
        const fanIn = prev.edge.to === item.ref.edge.to && prev.entryKey === entryKey;
        return prev.path.flatMap((corner, index) => {
          if (index < 1 || index > prev.path.length - 2 || index === (fanIn ? prev.path.length - 2 : 1)) return [];
          const before = prev.path[index - 1], after = prev.path[index + 1];
          return [fanIn ? { x: corner.x, y: corner.y, dx: Math.sign(corner.x - before.x), dy: Math.sign(corner.y - before.y) } : { x: corner.x, y: corner.y, dx: Math.sign(corner.x - after.x), dy: Math.sign(corner.y - after.y) }];
        });
      });
      const others = trunks.length ? routed.filter((prev) => !sharesWith(prev)).map((prev) => prev.path) : used;
      const turnBias = side !== opposite(targetSide) ? void 0 : sourceFanout > 1 && side === item.side ? "early" : targetFanin > 1 && targetSide === item.targetSide ? "late" : void 0;
      for (let index = 1; index < stops.length; index++) {
        const guards = {
          startSide: index === 1 ? side : void 0,
          endSide: index === stops.length - 1 ? targetSide : void 0,
          turnBias: stops.length === 2 ? turnBias : void 0
        };
        const section = obstacleRouter(stops[index - 1], stops[index], obstacles, others, guards, result.containers, trunks, arms) ?? obstacleRouter(stops[index - 1], stops[index], obstacles, others, void 0, result.containers, trunks, arms);
        if (!section) {
          reachable = false;
          break;
        }
        middle.push(...index === 1 ? section : section.slice(1));
      }
      if (!reachable) continue;
      const candidate = simplify([anchors[0].port, ...middle, anchors[1].port]);
      const sourceStem = [anchors[0].port, anchors[0].stub];
      const targetStem = [anchors[1].stub, anchors[1].port];
      let length = 0, overlaps = 0, crossings = 0, borderHug = 0;
      for (let i = 1; i < candidate.length; i++) {
        const a = candidate[i - 1], b = candidate[i], horizontal = Math.abs(a.y - b.y) < 0.01;
        length += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        borderHug += borderHugPenalty(a, b, result.containers);
        for (const prev of routed) for (let j = 1; j < prev.path.length; j++) {
          const c = prev.path[j - 1], d = prev.path[j], otherHorizontal = Math.abs(c.y - d.y) < 0.01;
          if (horizontal === otherHorizontal && sharesWith(prev)) continue;
          if (horizontal && otherHorizontal && Math.abs(a.y - c.y) < 0.01) {
            const lo = Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)), hi = Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x));
            if (hi > lo) {
              const allowed = [];
              if (prev.exitKey === exitKey && Math.abs(sourceStem[0].y - sourceStem[1].y) < 0.01 && Math.abs(sourceStem[0].y - a.y) < 0.01)
                allowed.push([Math.min(sourceStem[0].x, sourceStem[1].x), Math.max(sourceStem[0].x, sourceStem[1].x)]);
              if (prev.entryKey === entryKey && Math.abs(targetStem[0].y - targetStem[1].y) < 0.01 && Math.abs(targetStem[0].y - a.y) < 0.01)
                allowed.push([Math.min(targetStem[0].x, targetStem[1].x), Math.max(targetStem[0].x, targetStem[1].x)]);
              overlaps += uncoveredOverlap(lo, hi, allowed);
            }
          } else if (!horizontal && !otherHorizontal && Math.abs(a.x - c.x) < 0.01) {
            const lo = Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)), hi = Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y));
            if (hi > lo) {
              const allowed = [];
              if (prev.exitKey === exitKey && Math.abs(sourceStem[0].x - sourceStem[1].x) < 0.01 && Math.abs(sourceStem[0].x - a.x) < 0.01)
                allowed.push([Math.min(sourceStem[0].y, sourceStem[1].y), Math.max(sourceStem[0].y, sourceStem[1].y)]);
              if (prev.entryKey === entryKey && Math.abs(targetStem[0].x - targetStem[1].x) < 0.01 && Math.abs(targetStem[0].x - a.x) < 0.01)
                allowed.push([Math.min(targetStem[0].y, targetStem[1].y), Math.max(targetStem[0].y, targetStem[1].y)]);
              overlaps += uncoveredOverlap(lo, hi, allowed);
            }
          } else if (horizontal !== otherHorizontal) {
            const x = horizontal ? c.x : a.x, y = horizontal ? a.y : c.y;
            if (x > Math.min(a.x, b.x, c.x, d.x) + 0.01 && x < Math.max(a.x, b.x, c.x, d.x) - 0.01 && y > Math.min(a.y, b.y, c.y, d.y) + 0.01 && y < Math.max(a.y, b.y, c.y, d.y) - 0.01) crossings++;
          }
        }
      }
      const score = length + Math.max(0, candidate.length - 2) * 28 + overlaps * 8 + crossings * 80 + borderHug * 0.5 + (usedEntries.has(exitKey) ? 220 : 0) + (usedExits.has(entryKey) ? 220 : 0) + (side === item.side ? 0 : sourceFanout > 1 ? sideSwitch : 32) + (targetSide === item.targetSide ? 0 : targetFanin > 1 ? 240 : item.forwardFlow ? 96 : 32) + (item.target.ref.kind === "end" && targetSide !== item.targetSide ? 200 : 0);
      if (score < bestScore || score === bestScore && order < bestOrder) {
        bestScore = score;
        bestOrder = order;
        best = { route: candidate, exitKey, entryKey, sourceStem, targetStem };
      }
    }
    if (!best) throw new Error(waypoints.length ? `\u8FDE\u7EBF ${item.ref.edge.from} \u2192 ${item.ref.edge.to} \u65E0\u6CD5\u7ECF\u8FC7\u6307\u5B9A\u9014\u7ECF\u70B9\uFF1B\u8BF7\u5C06\u70B9\u79FB\u51FA\u8282\u70B9\u3001\u6807\u9898\u6216\u8FC7\u7A84\u7684\u95F4\u9699\u3002` : `Unable to route relationship ${item.ref.edge.from} \u2192 ${item.ref.edge.to}.`);
    used.push(best.route);
    routed.push({ path: best.route, exitKey: best.exitKey, entryKey: best.entryKey, sourceStem: best.sourceStem, targetStem: best.targetStem, edge: item.ref.edge });
    usedExits.add(best.exitKey);
    usedEntries.add(best.entryKey);
    result.routes.push({ ref: item.ref, paths: [best.route] });
  }
  const edgeOrder = new Map(edges.map((ref, index) => [ref, index]));
  const sequence = result.routes.slice(firstRouted).map((route, index) => ({ route, entry: routed[firstRouted + index] })).sort((first, second) => edgeOrder.get(first.route.ref) - edgeOrder.get(second.route.ref));
  sequence.forEach(({ route, entry }, index) => {
    result.routes[firstRouted + index] = route;
    routed[firstRouted + index] = entry;
  });
  const faninGroups = /* @__PURE__ */ new Map();
  routed.forEach((item, index) => {
    const adjustment = adjustments2?.edges?.[result.routes[index].ref.key];
    if (!item.entryKey || adjustment?.sourceAnchor || adjustment?.targetAnchor) return;
    const edge = result.routes[index].ref.edge;
    if (!edgeEndMarker(edge, type)) return;
    const key = [item.entryKey, edgeKind(edge, type), edge.dashed ? 1 : 0, edge.arrow ?? "", edge.thick ? 1 : 0].join("|");
    const list = faninGroups.get(key) ?? [];
    list.push(index);
    faninGroups.set(key, list);
  });
  const mergeClear = Math.max(16, baseClearance);
  const mergeDistance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const segMetrics = (a, b) => {
    const horizontal = Math.abs(a.y - b.y) < 0.01;
    return {
      horizontal,
      fixed: horizontal ? a.y : a.x,
      lo: horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
      hi: horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
      dir: horizontal ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y),
      coord: (p) => horizontal ? p.x : p.y
    };
  };
  const jogClear = (a, b) => {
    const horizontal = Math.abs(a.y - b.y) < 0.01;
    return !obstacles.some((obstacle) => {
      const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
      const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
      const fixed = horizontal ? a.y : a.x;
      const oLo = horizontal ? obstacle.x : obstacle.y;
      const oHi = horizontal ? obstacle.x + obstacle.width : obstacle.y + obstacle.height;
      const oFixedLo = horizontal ? obstacle.y : obstacle.x;
      const oFixedHi = horizontal ? obstacle.y + obstacle.height : obstacle.x + obstacle.width;
      return fixed > oFixedLo + 0.5 && fixed < oFixedHi - 0.5 && hi > oLo + 0.5 && lo < oHi - 0.5;
    });
  };
  const touchesOtherRoute = (a, b, own, trunkRoute) => {
    const horizontal = Math.abs(a.y - b.y) < 0.01;
    const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y), hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const fixed = horizontal ? a.y : a.x;
    return result.routes.some((route) => route !== own && route !== trunkRoute && route.ref.edge.to !== own.ref.edge.to && route.paths.some((path) => path.some((q, i) => {
      if (!i) return false;
      const p = path[i - 1], segHorizontal = Math.abs(p.y - q.y) < 0.01;
      const segFixed = segHorizontal ? p.y : p.x;
      const segLo = segHorizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y), segHi = segHorizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y);
      if (segHorizontal === horizontal) return Math.abs(segFixed - fixed) < 0.5 && segHi > lo - 0.5 && segLo < hi + 0.5;
      return segFixed >= lo - 0.5 && segFixed <= hi + 0.5 && fixed >= segLo - 0.5 && fixed <= segHi + 0.5;
    })));
  };
  const stemClear = Math.max(mergeClear, 32);
  const joinsCleanly = (point2, ti, trunk, sameDirection) => {
    if (trunk.length > 2 && mergeDistance(point2, trunk[trunk.length - 2]) < 0.01) return true;
    const fromStart = mergeDistance(point2, trunk[ti - 1]), toEnd = mergeDistance(point2, trunk[ti]);
    if (fromStart < (ti === 1 ? stemClear : mergeClear)) return ti > 1 && sameDirection && fromStart < 0.01;
    return toEnd >= mergeClear;
  };
  for (const indexes of faninGroups.values()) {
    if (indexes.length < 2) continue;
    const lengthOf = (index) => {
      const path = result.routes[index].paths[0];
      let total = 0;
      for (let i = 1; i < path.length; i++) total += Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y);
      return total;
    };
    const trunkIndex = indexes.reduce((bestIndex, index) => lengthOf(index) < lengthOf(bestIndex) ? index : bestIndex);
    const trunkRoute = result.routes[trunkIndex];
    if (trunkRoute.paths.length !== 1) continue;
    const trunk = trunkRoute.paths[0];
    for (const index of indexes) {
      if (index === trunkIndex) continue;
      const branchRoute = result.routes[index];
      if (branchRoute.paths.length !== 1 || branchRoute.ref.edge.toLabel) continue;
      if ((adjustments2?.edges?.[branchRoute.ref.key]?.waypoints ?? []).length) continue;
      const branch = branchRoute.paths[0];
      let mergedPath;
      for (let bi = 1; bi < branch.length && !mergedPath; bi++) {
        const ba = branch[bi - 1], bb = branch[bi];
        const bInfo = segMetrics(ba, bb);
        if (!bInfo.dir) continue;
        let best;
        for (let ti = 1; ti < trunk.length; ti++) {
          const ta = trunk[ti - 1], tb = trunk[ti];
          const tInfo = segMetrics(ta, tb);
          if (!tInfo.dir) continue;
          let junction;
          let branchEnd;
          if (bInfo.horizontal !== tInfo.horizontal) {
            const x = bInfo.horizontal ? tInfo.fixed : bInfo.fixed;
            const y = bInfo.horizontal ? bInfo.fixed : tInfo.fixed;
            const onB = bInfo.coord({ x, y }) >= bInfo.lo - 0.01 && bInfo.coord({ x, y }) <= bInfo.hi + 0.01;
            const onT = tInfo.coord({ x, y }) >= tInfo.lo - 0.01 && tInfo.coord({ x, y }) <= tInfo.hi + 0.01;
            if (!onB || !onT) continue;
            if (Math.abs(x - branch[branch.length - 1].x) < 0.01 && Math.abs(y - branch[branch.length - 1].y) < 0.01) continue;
            if (!joinsCleanly({ x, y }, ti, trunk, false) || touchesOtherRoute({ x, y }, { x, y }, branchRoute, trunkRoute)) continue;
            branchEnd = { x, y };
          } else if (Math.abs(bInfo.fixed - tInfo.fixed) < 0.01) {
            const lo = Math.max(bInfo.lo, tInfo.lo), hi = Math.min(bInfo.hi, tInfo.hi);
            if (hi - lo < 0.01) continue;
            const at = bInfo.dir > 0 ? lo : hi;
            branchEnd = bInfo.horizontal ? { x: at, y: bInfo.fixed } : { x: bInfo.fixed, y: at };
            const riding = bInfo.dir === tInfo.dir && mergeDistance(branchEnd, bInfo.horizontal ? { x: bInfo.dir > 0 ? bInfo.lo : bInfo.hi, y: bInfo.fixed } : { x: bInfo.fixed, y: bInfo.dir > 0 ? bInfo.lo : bInfo.hi }) < 0.01 && mergeDistance(ba, branchEnd) < 0.01 && bi > 1;
            if (!riding && (!joinsCleanly(branchEnd, ti, trunk, bInfo.dir === tInfo.dir) || touchesOtherRoute(branchEnd, branchEnd, branchRoute, trunkRoute))) continue;
          } else {
            const distanceApart = Math.abs(bInfo.fixed - tInfo.fixed);
            if (distanceApart < 2 || distanceApart > 72 || bInfo.dir !== tInfo.dir) continue;
            const endClear = mergeClear + 8, startClear = ti === 1 ? stemClear + 8 : endClear;
            const [clearLo, clearHi] = tInfo.dir > 0 ? [startClear, endClear] : [endClear, startClear];
            const from = Math.max(bInfo.lo, tInfo.lo + clearLo), to = Math.min(bInfo.hi, tInfo.hi - clearHi);
            if (to - from < 0) continue;
            for (let offset = 0; offset <= to - from + 0.01; offset += 8) {
              const at = bInfo.dir > 0 ? from + offset : to - offset;
              const end = bInfo.horizontal ? { x: at, y: bInfo.fixed } : { x: bInfo.fixed, y: at };
              const join = bInfo.horizontal ? { x: at, y: tInfo.fixed } : { x: tInfo.fixed, y: at };
              if (jogClear(end, join) && !touchesOtherRoute(end, join, branchRoute, trunkRoute)) {
                branchEnd = end;
                junction = join;
                break;
              }
            }
            if (!branchEnd) continue;
          }
          const along = bInfo.coord(branchEnd);
          const alongFlow = bInfo.dir > 0 ? along - bInfo.coord(ba) : bInfo.coord(ba) - along;
          if (alongFlow < -0.01) continue;
          const clamped = bInfo.dir > 0 ? Math.min(along, bInfo.hi) : Math.max(along, bInfo.lo);
          if (clamped !== along) continue;
          if (!best || alongFlow < best.alongFlow) best = { alongFlow, branchEnd, junction };
        }
        if (!best) continue;
        mergedPath = [...branch.slice(0, bi - 1), ba];
        if (Math.abs(ba.x - best.branchEnd.x) > 0.01 || Math.abs(ba.y - best.branchEnd.y) > 0.01) mergedPath.push(best.branchEnd);
        if (best.junction) mergedPath.push(best.junction);
        mergedPath = simplify(mergedPath);
        if (mergedPath.length < 2) mergedPath = void 0;
      }
      if (mergedPath) {
        branchRoute.paths = [mergedPath];
        branchRoute.merged = true;
      }
    }
  }
}
function clipEndpoint(point2, neighbor, box) {
  if (box.width !== box.ref.renderWidth || box.height !== box.ref.renderHeight) {
    const scaleX = box.width / box.ref.renderWidth, scaleY = box.height / box.ref.renderHeight;
    const local = { x: (point2.x - box.x) / scaleX, y: (point2.y - box.y) / scaleY };
    const localNeighbor = { x: (neighbor.x - box.x) / scaleX, y: (neighbor.y - box.y) / scaleY };
    clipEndpoint(local, localNeighbor, { ...box, x: 0, y: 0, width: box.ref.renderWidth, height: box.ref.renderHeight });
    point2.x = box.x + local.x * scaleX;
    point2.y = box.y + local.y * scaleY;
    neighbor.x = box.x + localNeighbor.x * scaleX;
    neighbor.y = box.y + localNeighbor.y * scaleY;
    return;
  }
  if (box.ref.symbol) {
    const symbol = box.ref.symbol;
    if (Math.abs(point2.y - neighbor.y) < 0.01) point2.y = neighbor.y = box.y + symbol.y + symbol.height / 2;
    else point2.x = neighbor.x = box.x + symbol.x + symbol.width / 2;
    clipEndpoint(point2, neighbor, { ...box, x: box.x + symbol.x, y: box.y + symbol.y, width: symbol.width, height: symbol.height, ref: { ...box.ref, symbol: void 0, renderWidth: symbol.width, renderHeight: symbol.height } });
    return;
  }
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const rx = box.width / 2, ry = box.height / 2;
  const horizontal = Math.abs(point2.y - neighbor.y) < 0.01;
  const kind = box.ref.kind;
  if (kind === "usecase" || kind === "start" || kind === "end" || kind === "circle") {
    if (horizontal) point2.x = cx + (neighbor.x < cx ? -1 : 1) * rx * Math.sqrt(Math.max(0, 1 - ((point2.y - cy) / ry) ** 2));
    else point2.y = cy + (neighbor.y < cy ? -1 : 1) * ry * Math.sqrt(Math.max(0, 1 - ((point2.x - cx) / rx) ** 2));
  } else if (kind === "decision") {
    if (horizontal) point2.x = cx + (neighbor.x < cx ? -1 : 1) * rx * Math.max(0, 1 - Math.abs(point2.y - cy) / ry);
    else point2.y = cy + (neighbor.y < cy ? -1 : 1) * ry * Math.max(0, 1 - Math.abs(point2.x - cx) / rx);
  } else if (kind === "terminal" && horizontal) {
    point2.x = cx + (neighbor.x < cx ? -1 : 1) * (rx - ry + Math.sqrt(Math.max(0, ry * ry - (point2.y - cy) ** 2)));
  } else if (kind === "hexagon" && horizontal) {
    const full = Math.min(18, box.width / 4), inset = full * (1 - Math.abs(point2.y - cy) / ry);
    point2.x = neighbor.x < cx ? box.x + full - inset : box.x + box.width - full + inset;
  } else if ((kind === "io" || kind === "trapezoid") && horizontal) {
    const t = (point2.y - box.y) / box.height, skew = Math.min(16, box.width / 5);
    point2.x = neighbor.x < cx ? box.x + skew * (1 - t) : box.x + box.width - skew * (kind === "io" ? t : 1 - t);
  } else if (kind === "actor" && horizontal) {
    const localY = point2.y - box.y;
    let halfWidth = box.width / 2 - 12;
    if (localY <= 24) halfWidth = 11 * Math.sqrt(Math.max(0, 1 - ((localY - 13) / 11) ** 2));
    else if (Math.abs(localY - 35) < 1) halfWidth = 25;
    else if (localY <= 54) halfWidth = 0;
    else if (localY <= 78) halfWidth = (localY - 54) * 21 / 24;
    point2.x = cx + (neighbor.x < cx ? -1 : 1) * halfWidth;
  } else if (kind === "actor" && neighbor.y < box.y && Math.abs(point2.x - cx) <= 11) {
    point2.y = box.y + 13 - 11 * Math.sqrt(Math.max(0, 1 - ((point2.x - cx) / 11) ** 2));
  } else if (kind === "database" && !horizontal) {
    point2.y = neighbor.y < cy ? box.y + 10 - 10 * Math.sqrt(Math.max(0, 1 - ((point2.x - cx) / rx) ** 2)) : box.y + box.height - 10 + 10 * Math.sqrt(Math.max(0, 1 - ((point2.x - cx) / rx) ** 2));
  } else if (kind === "queue" && horizontal) {
    point2.x = neighbor.x < cx ? box.x + 10 - 10 * Math.sqrt(Math.max(0, 1 - ((point2.y - cy) / ry) ** 2)) : box.x + box.width - 10 + 10 * Math.sqrt(Math.max(0, 1 - ((point2.y - cy) / ry) ** 2));
  } else if (kind === "package") {
    const tab = Math.min(box.width - 28, Math.max(56, box.width * 0.4));
    if (!horizontal && neighbor.y < cy && point2.x > box.x + tab) point2.y = box.y + 20;
    else if (horizontal && neighbor.x > cx && point2.y < box.y + 20) point2.x = box.x + tab;
  } else if (kind === "note") {
    if (!horizontal && neighbor.y < cy && point2.x > box.x + box.width - 18) point2.y = box.y + point2.x - (box.x + box.width - 18);
    else if (horizontal && neighbor.x > cx && point2.y < box.y + 18) point2.x = box.x + box.width - 18 + (point2.y - box.y);
  } else if (kind === "server") {
    if (!horizontal && neighbor.y < cy && point2.x < box.x + 14) point2.y = box.y + 12 * (1 - (point2.x - box.x) / 14);
    else if (horizontal && neighbor.x < cx && point2.y < box.y + 12) point2.x = box.x + 14 * (1 - (point2.y - box.y) / 12);
    else if (!horizontal && neighbor.y > cy && point2.x > box.x + box.width - 14) point2.y = box.y + box.height - 12 * ((point2.x - (box.x + box.width - 14)) / 14);
    else if (horizontal && neighbor.x > cx && point2.y > box.y + box.height - 12) point2.x = box.x + box.width - 14 * ((point2.y - (box.y + box.height - 12)) / 12);
  }
}
function markerSet(prefix, suffix, stroke, background, openArrow = false) {
  const arrow = openArrow ? `<path d="M1 1.8 L11 6 L1 10.2" fill="none" stroke="${stroke}" stroke-width="1.2"/>` : `<path d="M1 1.2 L11 6 L1 10.8 Z" fill="${stroke}"/>`;
  return `<marker id="${prefix}-arrow${suffix}" viewBox="-1 -1 14 14" refX="11" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto">${arrow}</marker><marker id="${prefix}-open${suffix}" viewBox="-1 -1 14 14" refX="11" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1.2 L11 6 L1 10.8" fill="none" stroke="${stroke}" stroke-width="1.6"/></marker><marker id="${prefix}-triangle${suffix}" viewBox="-2 -2 18 16" refX="13" refY="6" markerWidth="18" markerHeight="16" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 0 L13 6 L1 12 Z" fill="${background}" stroke="${stroke}" stroke-width="1.5"/></marker><marker id="${prefix}-aggregation${suffix}" viewBox="-2 -2 24 16" refX="0" refY="6" markerWidth="24" markerHeight="16" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 6 L10 0 L20 6 L10 12 Z" fill="${background}" stroke="${stroke}" stroke-width="1.5"/></marker><marker id="${prefix}-composition${suffix}" viewBox="-2 -2 24 16" refX="0" refY="6" markerWidth="24" markerHeight="16" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 6 L10 0 L20 6 L10 12 Z" fill="${stroke}" stroke="${stroke}" stroke-width="1.5"/></marker><marker id="${prefix}-arrow-start${suffix}" viewBox="-1 -1 14 14" refX="1" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M11 1.2 L1 6 L11 10.8 Z" fill="${stroke}"/></marker><marker id="${prefix}-open-start${suffix}" viewBox="-1 -1 14 14" refX="1" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M11 1.2 L1 6 L11 10.8" fill="none" stroke="${stroke}" stroke-width="1.6"/></marker><marker id="${prefix}-triangle-start${suffix}" viewBox="-2 -2 18 16" refX="1" refY="6" markerWidth="18" markerHeight="16" markerUnits="userSpaceOnUse" orient="auto"><path d="M13 0 L1 6 L13 12 Z" fill="${background}" stroke="${stroke}" stroke-width="1.5"/></marker><marker id="${prefix}-circle${suffix}" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><circle cx="6" cy="6" r="4.5" fill="${background}" stroke="${stroke}" stroke-width="1.5"/></marker><marker id="${prefix}-circle-start${suffix}" viewBox="0 0 12 12" refX="1.5" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><circle cx="6" cy="6" r="4.5" fill="${background}" stroke="${stroke}" stroke-width="1.5"/></marker><marker id="${prefix}-cross${suffix}" viewBox="0 0 12 12" refX="8" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M2 2 L10 10 M10 2 L2 10" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/></marker><marker id="${prefix}-cross-start${suffix}" viewBox="0 0 12 12" refX="4" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M2 2 L10 10 M10 2 L2 10" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/></marker>`;
}
function markerDefinitions(prefix, theme) {
  const stroke = esc(theme.primary), secondary = esc(theme.secondary), background = esc(theme.background === "transparent" ? theme.surface : theme.background);
  const open = isYunlong(theme);
  return `<defs>${markerSet(prefix, "", stroke, background, open)}${secondary !== stroke ? markerSet(prefix, "-sec", secondary, background, open) : ""}</defs>${open ? yunlongDefs() : ""}`;
}
function renderContainer(box, theme, direction, spec, region) {
  const { x, y, width: w, height: h, ref } = box;
  const yl = isYunlong(theme) && !region;
  const ylSurface = ref.kind === "lane" ? "none" : ref.kind === "package" ? yunlongFill("orange") : ref.kind === "node" ? yunlongFill("node") : spec.type === "usecase" ? "none" : yunlongFill("green");
  const border = esc(region?.stroke ?? theme.border), surface = esc(yl ? ylSurface : region?.fill ?? theme.surface);
  const headerFill = esc(yl ? yunlong.laneHeader : region?.header ?? theme.primary);
  const headerOpacity = region || yl ? "1" : "0.08";
  const strokeW = numeric(yl ? theme.lineWidth : Math.max(1.2, theme.lineWidth * 0.8));
  const shadow = yl && ref.kind !== "lane" && spec.type !== "usecase" ? ' filter="url(#yl-shadow)"' : "";
  const label2 = measure(ref.label, theme.fontSize);
  const labelX = x + containerLabelInset, labelTop = containerLabelTop(box, direction, label2.height, theme.fontSize);
  let shape = "";
  if (ref.kind === "lane") {
    shape = `<rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(w)}" height="${numeric(h)}" fill="${surface}" stroke="${border}" stroke-width="${strokeW}"/>`;
    if (direction === "TB") shape += `<rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(w)}" height="${numeric(ref.header)}" fill="${headerFill}" fill-opacity="${headerOpacity}"/><path d="M${numeric(x)} ${numeric(y + ref.header)} H${numeric(x + w)}" stroke="${border}" stroke-width="${strokeW}"/>`;
    else shape += `<rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(ref.header)}" height="${numeric(h)}" fill="${headerFill}" fill-opacity="${headerOpacity}"/><path d="M${numeric(x + ref.header)} ${numeric(y)} V${numeric(y + h)}" stroke="${border}" stroke-width="${strokeW}"/>`;
  } else if (ref.kind === "package") {
    const tabWidth = Math.min(w - 24, Math.max(80, label2.width + containerLabelInset * 2));
    const tabHeight = ref.header;
    const tabFill = yl ? yunlongFill("package") : headerFill;
    const outline = `M${numeric(x)} ${numeric(y + h)} V${numeric(y)} H${numeric(x + tabWidth)} V${numeric(y + tabHeight)} H${numeric(x + w)} V${numeric(y + h)} Z`;
    shape = `<path d="${outline}" fill="${surface}"${shadow}/><rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(tabWidth)}" height="${numeric(tabHeight)}" fill="${tabFill}" fill-opacity="${headerOpacity}"/><path d="${outline} M${numeric(x)} ${numeric(y + tabHeight)} H${numeric(x + tabWidth)}" fill="none" stroke="${border}" stroke-width="${strokeW}"/>`;
  } else if (ref.kind === "node") {
    shape = `<path d="M${numeric(x)} ${numeric(y + 10)} L${numeric(x + 12)} ${numeric(y)} H${numeric(x + w)} V${numeric(y + h - 10)} L${numeric(x + w - 12)} ${numeric(y + h)} H${numeric(x)} Z" fill="${surface}" stroke="${border}" stroke-width="${strokeW}"${shadow}/><path d="M${numeric(x)} ${numeric(y + 10)} H${numeric(x + w - 12)} L${numeric(x + w)} ${numeric(y)} M${numeric(x + w - 12)} ${numeric(y + 10)} V${numeric(y + h)}" fill="none" stroke="${border}" stroke-width="${strokeW}"/>`;
    const ink2 = region ? readableInk(theme.muted, region.fill, theme.text) : theme.muted;
    shape += textBlock(labelX, y + deploymentTagTop, stereotypeText(theme, "node"), theme, { size: Math.max(10, theme.fontSize - 3), anchor: "start", fill: ink2 });
  } else if (yl) {
    shape = `<rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(w)}" height="${numeric(h)}" fill="${surface}" stroke="${border}" stroke-width="${strokeW}"${shadow}/>`;
  } else {
    shape = `<rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(w)}" height="${numeric(h)}" rx="${numeric(theme.radius)}" fill="${surface}" stroke="${border}" stroke-width="${strokeW}" stroke-dasharray="7 5"/>`;
  }
  const field = ref.kind === "lane" ? "lanes" : "groups";
  const editorIndex = (spec[field] ?? []).findIndex((item) => item.id === ref.originalId);
  const editorKey = editorIndex >= 0 ? ` data-editor-key="${field}/${editorIndex}"` : "";
  const ink = region && readableInk(region.text, ["lane", "package"].includes(ref.kind) ? region.header : region.fill, theme.text);
  return `<g class="uml-container uml-${ref.kind}"${editorKey} data-adjustment-key="${field}/${esc(ref.originalId)}" data-layout-x="${numeric(x)}" data-layout-y="${numeric(y)}"${layoutCenterMetadata(spec, `${field}/${ref.originalId}`, box)} data-${ref.kind === "lane" ? "lane" : "group"}-id="${esc(ref.originalId)}"${ref.lane && ref.kind !== "lane" ? ` data-lane-id="${esc(ref.lane)}"` : ""}><title>${esc(ref.label)}</title>${shape}${textBlock(labelX, labelTop, ref.label, theme, { anchor: "start", weight: emphasis(theme, 650), fill: ink })}</g>`;
}
function centeredContent(ref, x, y, width, height) {
  const { node, theme, kind } = ref;
  const small = Math.max(10, theme.fontSize - 2);
  const stereotype = node.stereotype || (kind === "interface" ? "interface" : "");
  const tag = stereotype ? stereotypeText(theme, stereotype) : "";
  const tagHeight = tag ? measure(tag, small).height + 4 : 0;
  const labelHeight = measure(node.label, theme.fontSize).height;
  const detailHeight = node.detail ? measure(node.detail, small).height + 6 : 0;
  let top = y + (height - tagHeight - labelHeight - detailHeight) / 2;
  let value = "";
  if (tag) {
    const ink = isYunlong(theme) ? theme.muted : readableInk(theme.primary, theme.surface, theme.text);
    value += textBlock(x + width / 2, top, tag, theme, { size: small, fill: ink });
    top += tagHeight;
  }
  value += textBlock(x + width / 2, top, node.label, theme, { weight: emphasis(theme, 600) });
  if (node.detail) value += textBlock(x + width / 2, top + labelHeight + 6, node.detail, theme, { size: small, fill: theme.muted });
  return value;
}
function renderNode(box, spec, adjustmentMetadata = true) {
  const { x, y, width: w, height: h, ref } = box;
  const { theme, kind, node } = ref;
  const metadata = adjustmentMetadata ? ` data-adjustment-key="nodes/${esc(node.id)}" data-layout-x="${numeric(x)}" data-layout-y="${numeric(y)}"${layoutCenterMetadata(spec, `nodes/${node.id}`, box)}` : "";
  if ((w !== ref.renderWidth || h !== ref.renderHeight) && !(box.resized && w >= ref.renderWidth && h >= ref.renderHeight)) {
    const scaleX = w / ref.renderWidth, scaleY = h / ref.renderHeight;
    const virtual = { ...box, x: 0, y: 0, width: ref.renderWidth, height: ref.renderHeight, caption: void 0 };
    const caption = box.caption ? textBlock(x + box.caption.x + box.caption.width / 2, y + box.caption.y + 2, box.caption.value, theme, { size: box.caption.size, fill: theme.muted }) : "";
    return `<g${metadata}><g transform="translate(${numeric(x)} ${numeric(y)}) scale(${scaleX} ${scaleY})">${renderNode(virtual, spec, false)}</g>${caption}</g>`;
  }
  const yl = isYunlong(theme);
  const stroke = esc(node.style?.primary && !node.style.border ? theme.primary : theme.border), surface = theme.surface.startsWith("url(") ? theme.surface : esc(theme.surface), ink = esc(theme.primary);
  const shadow = yl && !["actor", "image", "decision"].includes(kind) ? ' filter="url(#yl-shadow)"' : "";
  const common = `fill="${surface}" stroke="${stroke}" stroke-width="${numeric(theme.lineWidth)}"${shadow}`;
  const rect = `<rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(w)}" height="${numeric(h)}"`;
  let shape = "", content = "";
  const symbol = ref.symbol ?? { x: 0, y: 0, width: w, height: h };
  const symbolX = x + symbol.x, symbolY = y + symbol.y;
  const ylCx = symbolX + symbol.width / 2, ylCy = symbolY + symbol.height / 2;
  if (yl && (kind === "start" || kind === "end")) {
    const r = symbol.width / 2;
    shape = kind === "start" ? `<circle cx="${numeric(ylCx)}" cy="${numeric(ylCy)}" r="${numeric(r - 1)}" fill="${yunlong.ink}"/>` : `<circle cx="${numeric(ylCx)}" cy="${numeric(ylCy)}" r="${numeric(r - 1)}" fill="#ffffff" stroke="${yunlong.endRing}" stroke-width="1.5"/><circle cx="${numeric(ylCx)}" cy="${numeric(ylCy)}" r="${numeric(r - 5)}" fill="${yunlong.endFill}"/>`;
  } else if (yl && (kind === "fork" || kind === "join")) {
    shape = `<rect x="${numeric(symbolX)}" y="${numeric(symbolY)}" width="${numeric(symbol.width)}" height="${numeric(symbol.height)}" fill="${yunlong.ink}" filter="url(#yl-shadow)"/>`;
  } else if (yl && kind === "decision") {
    shape = `<path d="M${numeric(ylCx)} ${numeric(symbolY)} L${numeric(symbolX + symbol.width)} ${numeric(ylCy)} L${numeric(ylCx)} ${numeric(symbolY + symbol.height)} L${numeric(symbolX)} ${numeric(ylCy)} Z" fill="${surface}" stroke="${yunlong.decisionStroke}" stroke-width="1" filter="url(#yl-shadow)"/>`;
  } else if (kind === "start" || kind === "end") {
    shape = `<circle cx="${numeric(symbolX + symbol.width / 2)}" cy="${numeric(symbolY + symbol.height / 2)}" r="${numeric(symbol.width / 2 - theme.lineWidth / 2)}" fill="${kind === "start" ? ink : surface}" stroke="${ink}" stroke-width="${numeric(theme.lineWidth)}"/>`;
    if (kind === "end") shape += `<circle cx="${numeric(symbolX + symbol.width / 2)}" cy="${numeric(symbolY + symbol.height / 2)}" r="${numeric(symbol.width / 2 - 6)}" fill="${ink}"/>`;
  } else if (kind === "fork" || kind === "join") {
    shape = `<rect x="${numeric(symbolX)}" y="${numeric(symbolY)}" width="${numeric(symbol.width)}" height="${numeric(symbol.height)}" rx="2" fill="${ink}"/>`;
  } else if (kind === "decision") {
    shape = `<path d="M${numeric(x + w / 2)} ${numeric(y)} L${numeric(x + w)} ${numeric(y + h / 2)} L${numeric(x + w / 2)} ${numeric(y + h)} L${numeric(x)} ${numeric(y + h / 2)} Z" ${common}/>`;
    content = centeredContent(ref, x + w * 0.16, y + h * 0.16, w * 0.68, h * 0.68);
  } else if (kind === "usecase") {
    shape = `<ellipse cx="${numeric(x + w / 2)}" cy="${numeric(y + h / 2)}" rx="${numeric(w / 2)}" ry="${numeric(h / 2)}" ${common}/>`;
    content = centeredContent(ref, x, y, w, h);
  } else if (kind === "actor") {
    const cx = x + w / 2;
    const actorStroke = yl ? yunlong.border : ink;
    const actorWidth = yl ? 1.2 : Math.max(1.5, theme.lineWidth);
    const actorHead = yl ? "#ffe6cc" : surface;
    shape = `<g fill="none" stroke="${actorStroke}" stroke-width="${numeric(actorWidth)}" stroke-linecap="round"><circle cx="${numeric(cx)}" cy="${numeric(y + 13)}" r="11" fill="${actorHead}"/><path d="M${numeric(cx)} ${numeric(y + 24)} V${numeric(y + 54)} M${numeric(cx - 25)} ${numeric(y + 35)} H${numeric(cx + 25)} M${numeric(cx)} ${numeric(y + 54)} L${numeric(cx - 21)} ${numeric(y + 78)} M${numeric(cx)} ${numeric(y + 54)} L${numeric(cx + 21)} ${numeric(y + 78)}"/></g>`;
    content = centeredContent(ref, x, y + 88, w, h - 88);
  } else if (kind === "class" || kind === "interface") {
    shape = yl ? `${rect} rx="${numeric(theme.radius)}" ${common}/>` : `${rect} ${common}/>`;
    if (!yl && (!ref.paint || (theme.paletteMode ?? "tint") === "tint")) shape += `<rect x="${numeric(x + theme.lineWidth / 2)}" y="${numeric(y + theme.lineWidth / 2)}" width="${numeric(w - theme.lineWidth)}" height="${numeric(ref.header - theme.lineWidth / 2)}" fill="${esc(theme.secondary)}" fill-opacity="0.08"/>`;
    const second = y + ref.header + ref.attributeHeight;
    shape += `<path d="M${numeric(x)} ${numeric(y + ref.header)} H${numeric(x + w)}" stroke="${stroke}" stroke-width="${numeric(theme.lineWidth)}"/>`;
    shape += `<path d="M${numeric(x)} ${numeric(second)} H${numeric(x + w)}${node.detail ? ` M${numeric(x)} ${numeric(second + ref.operationHeight)} H${numeric(x + w)}` : ""}" stroke="${stroke}" stroke-width="${numeric(yl ? theme.lineWidth : Math.min(1, theme.lineWidth))}"/>`;
    const titleRef = { ...ref, node: { ...node, detail: void 0 } };
    content = centeredContent(titleRef, x, y, w, ref.header);
    const size = Math.max(10, theme.fontSize - 2);
    if (ref.attributes) content += textBlock(x + 12, y + ref.header + 8, ref.attributes, theme, { anchor: "start", size });
    if (ref.operations) content += textBlock(x + 12, second + 8, ref.operations, theme, { anchor: "start", size });
    if (node.detail) content += textBlock(x + 12, second + ref.operationHeight + 8, node.detail, theme, { anchor: "start", size, fill: theme.muted });
  } else if (kind === "database") {
    shape = `<path d="M${numeric(x)} ${numeric(y + 10)} A${numeric(w / 2)} 10 0 0 1 ${numeric(x + w)} ${numeric(y + 10)} V${numeric(y + h - 10)} A${numeric(w / 2)} 10 0 0 1 ${numeric(x)} ${numeric(y + h - 10)} Z" ${common}/><ellipse cx="${numeric(x + w / 2)}" cy="${numeric(y + 10)}" rx="${numeric(w / 2)}" ry="10" ${common}/>`;
    content = centeredContent(ref, x + 8, y + 22, w - 16, h - 34);
  } else if (kind === "queue") {
    shape = `<path d="M${numeric(x + 10)} ${numeric(y)} H${numeric(x + w - 10)} A10 ${numeric(h / 2)} 0 0 1 ${numeric(x + w - 10)} ${numeric(y + h)} H${numeric(x + 10)} A10 ${numeric(h / 2)} 0 0 1 ${numeric(x + 10)} ${numeric(y)} Z" ${common}/><ellipse cx="${numeric(x + w - 10)}" cy="${numeric(y + h / 2)}" rx="10" ry="${numeric(h / 2)}" ${common}/>`;
    content = centeredContent(ref, x + 12, y, w - 34, h);
  } else if (kind === "server") {
    shape = `<path d="M${numeric(x)} ${numeric(y + 12)} L${numeric(x + 14)} ${numeric(y)} H${numeric(x + w)} V${numeric(y + h - 12)} L${numeric(x + w - 14)} ${numeric(y + h)} H${numeric(x)} Z" ${common}/><path d="M${numeric(x)} ${numeric(y + 12)} H${numeric(x + w - 14)} L${numeric(x + w)} ${numeric(y)} M${numeric(x + w - 14)} ${numeric(y + 12)} V${numeric(y + h)}" fill="none" stroke="${stroke}" stroke-width="${numeric(theme.lineWidth)}"/>`;
    content = centeredContent(ref, x, y + 12, w - 14, h - 12);
  } else if (kind === "package") {
    const tab = Math.min(w - 28, Math.max(56, w * 0.4));
    shape = `<path d="M${numeric(x)} ${numeric(y + h)} V${numeric(y)} H${numeric(x + tab)} V${numeric(y + 20)} H${numeric(x + w)} V${numeric(y + h)} Z" ${common}/><path d="M${numeric(x)} ${numeric(y + 20)} H${numeric(x + tab)}" stroke="${stroke}"/>`;
    content = centeredContent(ref, x, y + 22, w, h - 22);
  } else if (kind === "terminal") {
    shape = `${rect} rx="${numeric(h / 2)}" ${common}/>`;
    content = centeredContent(ref, x, y, w, h);
  } else if (kind === "circle") {
    shape = `<ellipse cx="${numeric(x + w / 2)}" cy="${numeric(y + h / 2)}" rx="${numeric(w / 2)}" ry="${numeric(h / 2)}" ${common}/>`;
    content = centeredContent(ref, x, y, w, h);
  } else if (kind === "subroutine") {
    shape = `${rect} rx="${numeric(Math.min(4, theme.radius))}" ${common}/><path d="M${numeric(x + 10)} ${numeric(y)} V${numeric(y + h)} M${numeric(x + w - 10)} ${numeric(y)} V${numeric(y + h)}" stroke="${stroke}" stroke-width="${numeric(theme.lineWidth)}"/>`;
    content = centeredContent(ref, x + 10, y, w - 20, h);
  } else if (kind === "hexagon") {
    const inset = Math.min(18, w / 4);
    shape = `<path d="M${numeric(x + inset)} ${numeric(y)} H${numeric(x + w - inset)} L${numeric(x + w)} ${numeric(y + h / 2)} L${numeric(x + w - inset)} ${numeric(y + h)} H${numeric(x + inset)} L${numeric(x)} ${numeric(y + h / 2)} Z" ${common}/>`;
    content = centeredContent(ref, x + inset, y, w - inset * 2, h);
  } else if (kind === "io" || kind === "trapezoid") {
    const skew = Math.min(16, w / 5);
    shape = kind === "io" ? `<path d="M${numeric(x + skew)} ${numeric(y)} H${numeric(x + w)} L${numeric(x + w - skew)} ${numeric(y + h)} H${numeric(x)} Z" ${common}/>` : `<path d="M${numeric(x + skew)} ${numeric(y)} H${numeric(x + w - skew)} L${numeric(x + w)} ${numeric(y + h)} H${numeric(x)} Z" ${common}/>`;
    content = centeredContent(ref, x + skew, y, w - skew * 2, h);
  } else if (kind === "note") {
    shape = `<path d="M${numeric(x)} ${numeric(y)} H${numeric(x + w - 18)} L${numeric(x + w)} ${numeric(y + 18)} V${numeric(y + h)} H${numeric(x)} Z" ${common}/><path d="M${numeric(x + w - 18)} ${numeric(y)} V${numeric(y + 18)} H${numeric(x + w)}" fill="none" stroke="${stroke}"/>`;
    content = centeredContent(ref, x + 6, y + 10, w - 18, h - 16);
  } else if (kind === "image") {
    const ix = symbolX, iy = symbolY, iw = symbol.width, ih = symbol.height;
    const radius = Math.min(10, theme.radius + 2);
    const clip = `uml-image-clip-${esc(node.id)}`;
    const frameRect = `<rect x="${numeric(ix)}" y="${numeric(iy)}" width="${numeric(iw)}" height="${numeric(ih)}" rx="${numeric(radius)}"`;
    shape = `<defs><clipPath id="${clip}">${frameRect}/></clipPath></defs>${frameRect} fill="${surface}"/>` + (node.src ? `<image href="${esc(node.src)}" x="${numeric(ix)}" y="${numeric(iy)}" width="${numeric(iw)}" height="${numeric(ih)}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clip})"/>` : "") + `${frameRect} fill="none" stroke="${stroke}" stroke-width="${numeric(Math.max(1, theme.lineWidth * 0.9))}"/>`;
    content = textBlock(x + w / 2, iy + ih + 10, node.label, theme, { weight: 550 });
  } else {
    const flowAction = kind === "action" && ["activity", "swimlane", "process", "scenario"].includes(spec.type);
    const radius = yl ? flowAction ? 10 : kind === "state" ? 4 : theme.radius : kind === "state" ? Math.max(12, theme.radius) : flowAction ? Math.max(14, theme.radius) : theme.radius;
    shape = `${rect} rx="${numeric(radius)}" ${common}/>`;
    if (kind === "component" && yl) {
      const right = x + w - 18;
      shape += `<rect x="${numeric(right)}" y="${numeric(y + 6)}" width="10" height="13" fill="#ffffff" stroke="${stroke}" stroke-width="0.8"/><path d="M${numeric(right - 3)} ${numeric(y + 8.5)} h6 v3 h-6 Z M${numeric(right - 3)} ${numeric(y + 13.5)} h6 v3 h-6 Z" fill="#ffffff" stroke="${stroke}" stroke-width="0.8"/>`;
    } else if (kind === "component") {
      const right = x + w - 28;
      shape += `<rect x="${numeric(right)}" y="${numeric(y + 10)}" width="16" height="20" fill="${surface}" stroke="${stroke}"/><path d="M${numeric(right - 4)} ${numeric(y + 14)} h8 v5 h-8 Z M${numeric(right - 4)} ${numeric(y + 22)} h8 v5 h-8 Z" fill="${surface}" stroke="${stroke}"/>`;
    }
    if (kind === "state" && yl && !node.detail) {
      shape += `<path d="M${numeric(x)} ${numeric(y + ref.header)} H${numeric(x + w)}" stroke="${yunlong.border}" stroke-width="${numeric(theme.lineWidth)}"/>`;
      content = centeredContent(ref, x, y, w, ref.header);
    } else if (kind === "state" && node.detail) {
      shape += `<path d="M${numeric(x)} ${numeric(y + ref.header)} H${numeric(x + w)}" stroke="${stroke}" stroke-width="${numeric(theme.lineWidth)}"/>`;
      content = centeredContent({ ...ref, node: { ...node, detail: void 0 } }, x, y, w, ref.header);
      const size = Math.max(10, theme.fontSize - 2);
      content += textBlock(x + 12, y + ref.header + 10, node.detail, theme, { anchor: "start", size, fill: theme.muted });
    } else content = centeredContent(ref, x + (kind === "component" ? -8 : 0), y, w, h);
  }
  if (ref.internalCaption) {
    const caption = ref.internalCaption;
    content += textBlock(x + caption.x + caption.width / 2, y + caption.y + 2, caption.value, theme, { size: caption.size, fill: theme.muted });
  }
  if (box.caption) content += textBlock(x + box.caption.x + box.caption.width / 2, y + box.caption.y + 2, box.caption.value, theme, { size: box.caption.size, fill: theme.muted });
  return `<g class="uml-node uml-node-${kind}"${metadata} data-editor-key="nodes/${spec.nodes.indexOf(ref.sourceNode)}" data-node-id="${esc(node.id)}"${node.lane ? ` data-lane-id="${esc(node.lane)}"` : ""}${node.group ? ` data-group-id="${esc(node.group)}"` : ""}><title>${esc([ref.sourceNode.label, ref.sourceNode.detail, ...ref.sourceNode.attributes ?? [], ...ref.sourceNode.operations ?? []].filter(Boolean).join("\n"))}</title>${shape}${content}</g>`;
}
function segmentIntersectsRect(a, b, box, margin = 0) {
  let low = 0, high = 1;
  const deltaX = b.x - a.x, minX = box.x - margin, maxX = box.x + box.width + margin;
  if (Math.abs(deltaX) < 1e-3) {
    if (a.x < minX || a.x > maxX) return false;
  } else {
    const first = (minX - a.x) / deltaX, last = (maxX - a.x) / deltaX;
    low = Math.max(low, Math.min(first, last));
    high = Math.min(high, Math.max(first, last));
    if (low > high) return false;
  }
  const deltaY = b.y - a.y, minY = box.y - margin, maxY = box.y + box.height + margin;
  if (Math.abs(deltaY) < 1e-3) {
    if (a.y < minY || a.y > maxY) return false;
  } else {
    const first = (minY - a.y) / deltaY, last = (maxY - a.y) / deltaY;
    low = Math.max(low, Math.min(first, last));
    high = Math.min(high, Math.max(first, last));
    if (low > high) return false;
  }
  return true;
}
function cornerDistance(px, py, ax, ay, dx, dy, squared, best) {
  const fraction = squared ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / squared)) : 0;
  const ex = px - ax - dx * fraction, ey = py - ay - dy * fraction;
  if (Math.abs(ex) >= best || Math.abs(ey) >= best) return best;
  const distance = Math.hypot(ex, ey);
  return distance < best ? distance : best;
}
function segmentRectDistance(a, b, box) {
  if (segmentIntersectsRect(a, b, box)) return 0;
  const ax = a.x, ay = a.y, dx = b.x - ax, dy = b.y - ay, squared = dx * dx + dy * dy;
  const x0 = box.x, y0 = box.y, x1 = box.x + box.width, y1 = box.y + box.height;
  let best = cornerDistance(x0, y0, ax, ay, dx, dy, squared, Infinity);
  best = cornerDistance(x1, y0, ax, ay, dx, dy, squared, best);
  best = cornerDistance(x0, y1, ax, ay, dx, dy, squared, best);
  best = cornerDistance(x1, y1, ax, ay, dx, dy, squared, best);
  for (let index = 0; index < 2; index++) {
    const point2 = index ? b : a;
    const gx = Math.max(box.x - point2.x, 0, point2.x - box.x - box.width), gy = Math.max(box.y - point2.y, 0, point2.y - box.y - box.height);
    if (gx >= best || gy >= best) continue;
    const distance = Math.hypot(gx, gy);
    if (distance < best) best = distance;
  }
  return best;
}
function segmentRectGap(a, b, box) {
  const gx = Math.max(box.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - (box.x + box.width), 0);
  const gy = Math.max(box.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - (box.y + box.height), 0);
  return gx > gy ? gx : gy;
}
function labelIntersectsNode(label2, node) {
  if (!intersects(label2, node, 5)) return false;
  const dx = Math.max(label2.x - 5 - node.x - node.width / 2, 0, node.x + node.width / 2 - label2.x - label2.width - 5) / (node.width / 2);
  const dy = Math.max(label2.y - 5 - node.y - node.height / 2, 0, node.y + node.height / 2 - label2.y - label2.height - 5) / (node.height / 2);
  if (node.ref.kind === "decision") return dx + dy < 1;
  if (["usecase", "start", "end"].includes(node.ref.kind)) return dx * dx + dy * dy < 1;
  return true;
}
function placeLabels(routes, nodes, containers, direction, finalPass = false) {
  const occupied = [];
  for (const box of nodes) if (box.caption) occupied.push({ x: box.x + box.caption.x, y: box.y + box.caption.y, width: box.caption.width, height: box.caption.height });
  for (const box of containers) occupied.push(box.ref.kind === "lane" && direction === "LR" ? { x: box.x, y: box.y, width: box.ref.header, height: box.height } : { x: box.x, y: box.y, width: box.width, height: box.ref.header });
  const allSegments = [];
  for (const route of routes) {
    let offset = 0;
    for (const path of route.paths) for (let index = 1; index < path.length; index++) {
      const a = path[index - 1], b = path[index], length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length > 0.01) allSegments.push({ a, b, route, length, offset });
      offset += length;
    }
  }
  const placed = [];
  for (const route of routes) for (const label2 of route.ref.labels) {
    const candidateX = [], candidateY = [], anchorXs = [], anchorYs = [];
    const scoreHead = [], scoreTail = [], sharedFlags = [];
    const segments = allSegments.filter((segment) => segment.route === route);
    const others = allSegments.filter((segment) => segment.route !== route);
    const total = segments.reduce((sum, segment) => sum + segment.length, 0);
    const branch = label2.role === "main" && nodes.find((node) => node.ref.node.id === route.ref.edge.from)?.ref.kind === "decision";
    let fork = 0;
    if (branch || label2.role === "from") for (const segment of segments) {
      const sharedRun = others.some((other) => Math.abs((other.b.x - other.a.x) * (segment.b.y - segment.a.y) - (other.b.y - other.a.y) * (segment.b.x - segment.a.x)) < 0.01 && Math.abs((other.a.x - segment.a.x) * (segment.b.y - segment.a.y) - (other.a.y - segment.a.y) * (segment.b.x - segment.a.x)) < 0.01 * segment.length && Math.abs(other.a.x - segment.a.x) + Math.abs(other.a.y - segment.a.y) < 0.01);
      if (!sharedRun) break;
      fork = segment.offset + segment.length;
    }
    const desired = label2.role === "from" || branch ? Math.min(fork + 36, fork + (total - fork) / 2) : label2.role === "to" ? total - Math.min(36, total / 2) : total / 2;
    for (const segment of segments) {
      const { a, b, length, offset } = segment;
      const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
      const overlaps = others.flatMap((other) => {
        const cross2 = (point2) => Math.abs((point2.x - a.x) * uy - (point2.y - a.y) * ux);
        if (cross2(other.a) > 0.01 || cross2(other.b) > 0.01) return [];
        const first = (other.a.x - a.x) * ux + (other.a.y - a.y) * uy;
        const last = (other.b.x - a.x) * ux + (other.b.y - a.y) * uy;
        const start = Math.max(0, Math.min(first, last)), end = Math.min(length, Math.max(first, last));
        return end > start + 0.01 ? [{ start, end }] : [];
      });
      const cuts = [.../* @__PURE__ */ new Set([0, length, ...overlaps.flatMap((overlap) => [overlap.start, overlap.end])])].sort((first, second) => first - second);
      for (let index = 1; index < cuts.length; index++) {
        const start = cuts[index - 1], end = cuts[index], middle = (start + end) / 2;
        const shared = overlaps.some((overlap) => middle > overlap.start && middle < overlap.end);
        const positions = /* @__PURE__ */ new Set([
          middle,
          start + (end - start) / 4,
          end - (end - start) / 4,
          Math.max(start, Math.min(end, desired - offset)),
          start + Math.min(1, (end - start) / 2),
          end - Math.min(1, (end - start) / 2)
        ]);
        const half = (Math.abs(ux) * label2.width + Math.abs(uy) * label2.height) / 2;
        for (const box of [...nodes, ...occupied]) {
          const projections = [
            (box.x - a.x) * ux + (box.y - a.y) * uy,
            (box.x + box.width - a.x) * ux + (box.y - a.y) * uy,
            (box.x - a.x) * ux + (box.y + box.height - a.y) * uy,
            (box.x + box.width - a.x) * ux + (box.y + box.height - a.y) * uy
          ];
          for (const position of [Math.min(...projections) - half - 6, Math.max(...projections) + half + 6]) {
            if (position > start && position < end) positions.add(position);
          }
        }
        const steps = Math.min(60, Math.ceil((end - start) / 12));
        for (let step = 0; step <= steps; step++) positions.add(start + (end - start) * step / Math.max(1, steps));
        const shifts = end - start < Math.abs(ux) * label2.width + Math.abs(uy) * label2.height + 16 ? [0, -12, 12, -24, 24] : [0];
        for (const position of positions) for (const gap of finalPass ? [8, 5, 12, 18, 28, 44, 68, 100, 160, 256, 512] : [8, 5, 12, 18, 28, 44]) for (const sign of [1, -1]) for (const shift of shifts) {
          const anchorX = a.x + ux * position, anchorY = a.y + uy * position;
          const normalX = -uy * sign, normalY = ux * sign;
          const distance = gap + Math.abs(normalX) * label2.width / 2 + Math.abs(normalY) * label2.height / 2;
          candidateX.push(anchorX + normalX * distance + ux * shift - label2.width / 2);
          candidateY.push(anchorY + normalY * distance + uy * shift - label2.height / 2);
          anchorXs.push(anchorX);
          anchorYs.push(anchorY);
          scoreHead.push(Math.abs(offset + position - desired) * (branch || label2.role !== "main" ? 0.3 : 0.1) + gap * 2 + (gap < 8 ? 20 : 0) + Math.abs(shift));
          scoreTail.push(gap > 18 ? 500 : 0);
          sharedFlags.push(shared);
        }
      }
    }
    const sharedAnchor = (anchor) => others.some((other) => segmentRectDistance(other.a, other.b, { ...anchor, width: 0, height: 0 }) < 0.01);
    const count = candidateX.length;
    const keys = new Float64Array(count);
    const boxes = new Array(count);
    for (let i = 0; i < count; i++) keys[i] = sharedFlags[i] ? scoreHead[i] + 4e3 + scoreTail[i] : scoreHead[i] + scoreTail[i];
    const heap = new Int32Array(count);
    for (let i = 0; i < count; i++) heap[i] = i;
    let heapSize = count;
    const before = (first, second) => keys[first] < keys[second] || keys[first] === keys[second] && first < second;
    const siftDown = (index) => {
      const item = heap[index];
      while (index * 2 + 1 < heapSize) {
        let child = index * 2 + 1;
        if (child + 1 < heapSize && before(heap[child + 1], heap[child])) child++;
        if (!before(heap[child], item)) break;
        heap[index] = heap[child];
        index = child;
      }
      heap[index] = item;
    };
    for (let index = (heapSize >> 1) - 1; index >= 0; index--) siftDown(index);
    const popTop = () => {
      heap[0] = heap[--heapSize];
      if (heapSize) siftDown(0);
    };
    const probe = { x: 0, y: 0, width: label2.width, height: label2.height };
    let chosen;
    while (heapSize) {
      const i = heap[0];
      let box = boxes[i];
      if (!box) {
        box = boxes[i] = {
          x: candidateX[i],
          y: candidateY[i],
          width: label2.width,
          height: label2.height,
          value: label2.value,
          size: label2.size,
          ref: route.ref,
          role: label2.role,
          anchor: { x: anchorXs[i], y: anchorYs[i] }
        };
        const candidate = box;
        if (nodes.some((node) => labelIntersectsNode(candidate, node)) || occupied.some((other) => intersects(candidate, other, 5)) || allSegments.some(({ a, b }) => segmentIntersectsRect(a, b, candidate, 4))) {
          popTop();
          continue;
        }
        let ambiguous = sharedFlags[i], own = Infinity;
        if (!ambiguous) {
          probe.x = candidateX[i];
          probe.y = candidateY[i];
          for (const segment of segments) {
            if (segmentRectGap(segment.a, segment.b, probe) > own + 1e-6) continue;
            const distance = segmentRectDistance(segment.a, segment.b, probe);
            if (distance < own) own = distance;
          }
          const threshold = own + 3;
          for (const other of others) {
            if (segmentRectGap(other.a, other.b, probe) >= threshold + 1e-6) continue;
            if (segmentRectDistance(other.a, other.b, probe) < threshold) {
              ambiguous = true;
              break;
            }
          }
          if (ambiguous) {
            keys[i] = scoreHead[i] + 1e3 + scoreTail[i];
            siftDown(0);
          }
        }
        box.leader = ambiguous || own > 18;
        if (heap[0] !== i) continue;
      }
      popTop();
      if (box.leader) {
        const anchor = box.anchor;
        const end = {
          x: Math.max(box.x, Math.min(box.x + box.width, anchor.x)),
          y: Math.max(box.y, Math.min(box.y + box.height, anchor.y))
        };
        if (!finalPass && (sharedAnchor(anchor) || Math.hypot(end.x - anchor.x, end.y - anchor.y) > 48)) continue;
        if (nodes.some((node) => segmentIntersectsRect(anchor, end, node, 1)) || occupied.some((other) => segmentIntersectsRect(anchor, end, other, 2))) continue;
      }
      chosen = box;
      break;
    }
    if (!chosen) {
      if (!finalPass) return void 0;
      throw new Error(`Unable to place annotation beside relationship ${route.ref.edge.from} \u2192 ${route.ref.edge.to}.`);
    }
    placed.push(chosen);
    occupied.push(chosen);
  }
  return placed;
}
function occupiedNode(box) {
  const caption = box.caption;
  const left = Math.min(0, caption?.x ?? 0), top = Math.min(0, caption?.y ?? 0);
  return {
    x: box.x + left,
    y: box.y + top,
    width: Math.max(box.width, caption ? caption.x + caption.width : 0) - left,
    height: Math.max(box.height, caption ? caption.y + caption.height : 0) - top
  };
}
function staggerConnections(spec) {
  return spec.layout?.horizontalStagger === true && ["activity", "flowchart", "swimlane"].includes(spec.type);
}
function alignLaneFlow(result, edges, spec, theme) {
  if (!spec.lanes?.length || result.containers.some((box) => box.ref.kind !== "lane") || (spec.layout?.maxPerColumn ?? 0) > 0) return false;
  const horizontal = spec.direction === "LR", axis = horizontal ? "x" : "y", cross2 = horizontal ? "y" : "x";
  const size = horizontal ? "width" : "height", crossSize = horizontal ? "height" : "width";
  const nodes = result.nodes.filter((box) => !["start", "end"].includes(box.ref.kind));
  const byId = new Map(nodes.map((box) => [box.ref.node.id, box]));
  const outgoing = /* @__PURE__ */ new Map(), incoming = /* @__PURE__ */ new Set();
  for (const edge of edges) {
    const list = outgoing.get(edge.edge.from) ?? [];
    list.push(edge);
    outgoing.set(edge.edge.from, list);
    incoming.add(edge.edge.to);
  }
  const feedback = /* @__PURE__ */ new Set(), active = /* @__PURE__ */ new Set(), visited = /* @__PURE__ */ new Set();
  const visit = (id2) => {
    if (visited.has(id2)) return;
    visited.add(id2);
    active.add(id2);
    for (const edge of outgoing.get(id2) ?? []) {
      if (active.has(edge.edge.to)) feedback.add(edge);
      else visit(edge.edge.to);
    }
    active.delete(id2);
  };
  for (const node of spec.nodes ?? []) if (node.kind === "start" || !incoming.has(node.id)) visit(node.id);
  for (const node of spec.nodes ?? []) visit(node.id);
  const forward = edges.filter((edge) => !feedback.has(edge) && byId.has(edge.edge.from) && byId.has(edge.edge.to));
  const indegrees = new Map(nodes.map((box) => [box.ref.node.id, 0]));
  for (const edge of forward) indegrees.set(edge.edge.to, indegrees.get(edge.edge.to) + 1);
  const inputOrder = new Map((spec.nodes ?? []).map((node, index) => [node.id, index]));
  const pending = nodes.filter((box) => !indegrees.get(box.ref.node.id)).map((box) => box.ref.node.id);
  const ordered = [];
  while (pending.length) {
    pending.sort((a, b) => inputOrder.get(a) - inputOrder.get(b));
    const id2 = pending.shift();
    ordered.push(byId.get(id2));
    for (const edge of outgoing.get(id2) ?? []) {
      if (!indegrees.has(edge.edge.to) || feedback.has(edge)) continue;
      const degree = indegrees.get(edge.edge.to) - 1;
      indegrees.set(edge.edge.to, degree);
      if (!degree) pending.push(edge.edge.to);
    }
  }
  const lanes = result.containers;
  const laneOf = (box) => box.ref.node.lane ?? lanes.find((lane) => lane.ref.originalId.startsWith("__uml_unassigned_lane__"))?.ref.originalId;
  const header = Math.max(0, ...lanes.map((lane) => lane.ref.header));
  const start = header + 24, gap = spec.layout?.elementGap ?? 48;
  const centers = new Map(nodes.map((box) => [box.ref.node.id, start + box[size] / 2]));
  const constraints = /* @__PURE__ */ new Map();
  const constrain = (from, target, distance) => {
    const list = constraints.get(from.ref.node.id) ?? [];
    list.push({ target, distance });
    constraints.set(from.ref.node.id, list);
  };
  const separation = (from, to, labelGap = 0) => {
    const a = occupiedNode(from), b = occupiedNode(to);
    return a[axis] + a[size] - from[axis] - from[size] / 2 + to[axis] + to[size] / 2 - b[axis] + Math.max(gap, labelGap);
  };
  for (const edge of forward) {
    const from = byId.get(edge.edge.from), to = byId.get(edge.edge.to);
    constrain(from, to, laneOf(from) === laneOf(to) ? separation(from, to, Math.max(0, ...edge.labels.map((label2) => label2[size] + 16))) : staggerConnections(spec) ? Math.max(24, gap) : 0);
  }
  const previous = /* @__PURE__ */ new Map();
  for (const node of ordered) {
    const lane = laneOf(node);
    if (previous.has(lane)) constrain(previous.get(lane), node, separation(previous.get(lane), node));
    previous.set(lane, node);
  }
  const propagate = () => {
    for (const node of ordered) for (const constraint of constraints.get(node.ref.node.id) ?? []) {
      centers.set(constraint.target.ref.node.id, Math.max(centers.get(constraint.target.ref.node.id), centers.get(node.ref.node.id) + constraint.distance));
    }
  };
  propagate();
  if (!staggerConnections(spec)) for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const edge of edges) {
      const from = byId.get(edge.edge.from), to = byId.get(edge.edge.to);
      if (!from || !to || from === to || laneOf(from) === laneOf(to)) continue;
      const a = centers.get(from.ref.node.id), b = centers.get(to.ref.node.id);
      if (Math.abs(a - b) < 0.01 || Math.abs(a - b) >= (from[size] + to[size]) / 2) continue;
      centers.set((a < b ? from : to).ref.node.id, Math.max(a, b));
      changed = true;
    }
    if (!changed) break;
    propagate();
  }
  let offset = 0;
  for (const lane of lanes) {
    const members = nodes.filter((node) => laneOf(node) === lane.ref.originalId);
    const halfSpan = (node) => {
      const bounds = occupiedNode(node), middle = node[cross2] + node[crossSize] / 2;
      return Math.max(middle - bounds[cross2], bounds[cross2] + bounds[crossSize] - middle);
    };
    const span = Math.max(
      horizontal ? 180 : 240,
      horizontal ? 0 : measure(lane.ref.label, theme.fontSize).width + 36,
      ...members.map((node) => halfSpan(node) * 2 + 48)
    );
    lane[cross2] = offset;
    lane[crossSize] = span;
    lane[axis] = 0;
    lane.ref.header = header;
    for (const node of members) {
      node[cross2] = offset + span / 2 - node[crossSize] / 2;
      node[axis] = centers.get(node.ref.node.id) - node[size] / 2;
    }
    offset += span;
  }
  return true;
}
function equalizeLaneExtents(result, direction) {
  const size = direction === "LR" ? "width" : "height", axis = direction === "LR" ? "x" : "y";
  const lanes = result.containers.filter((box) => box.ref.kind === "lane");
  const end = Math.max(
    0,
    ...lanes.map((box) => box[axis] + box[size]),
    ...result.nodes.filter((box) => !["start", "end"].includes(box.ref.kind)).map((box) => {
      const bounds = occupiedNode(box);
      return bounds[axis] + bounds[size] + 24;
    })
  );
  for (const lane of lanes) lane[size] = end - lane[axis];
}
function sideBySide(stacking, first, second) {
  const a = stacking?.memberships.get(first), b = stacking?.memberships.get(second);
  if (!a || !b) return true;
  for (const [region, block] of a) {
    const other = b.get(region);
    if (other === void 0 || other === block) continue;
    const one = stacking.rects.get(`${region}#${block}`), two = stacking.rects.get(`${region}#${other}`);
    return Math.min(one.y + one.height, two.y + two.height) > Math.max(one.y, two.y);
  }
  return true;
}
function restackRegions(result, stacking, spec) {
  const nodes = new Map(result.nodes.map((box) => [box.ref.id, box]));
  const containers = new Map(result.containers.map((box) => [box.ref.id, box]));
  const pad = containerPad(spec);
  const members = (key) => {
    const block = stacking.blocks.get(key);
    return { nodes: block.nodes.flatMap((id2) => nodes.get(id2) ?? []), containers: block.containers.flatMap((id2) => containers.get(id2) ?? []) };
  };
  const extent = (keys) => {
    let top = Infinity, bottom = -Infinity;
    for (const key of keys) {
      const { nodes: boxes, containers: regions } = members(key);
      for (const rect of [...boxes.map(occupiedNode), ...regions]) {
        top = Math.min(top, rect.y);
        bottom = Math.max(bottom, rect.y + rect.height);
      }
    }
    return { top, bottom };
  };
  const original = (keys) => ({
    top: Math.min(...keys.map((key) => stacking.rects.get(key).y)),
    bottom: Math.max(...keys.map((key) => {
      const rect = stacking.rects.get(key);
      return rect.y + rect.height;
    }))
  });
  let dirty = false;
  for (const [region, info] of [...stacking.regions].sort((a, b) => b[1].depth - a[1].depth)) {
    let moved = false;
    for (const stack of info.stacks) {
      for (let tier = 1; tier < stack.length; tier++) {
        const above = extent(stack[tier - 1]), current = extent(stack[tier]);
        if (!Number.isFinite(above.bottom) || !Number.isFinite(current.top)) continue;
        const delta = above.bottom + original(stack[tier]).top - original(stack[tier - 1]).bottom - current.top;
        if (Math.abs(delta) < 0.5) continue;
        moved = true;
        for (const key of stack[tier]) {
          const { nodes: boxes, containers: regions } = members(key);
          for (const box of [...boxes, ...regions]) box.y += delta;
        }
      }
    }
    const container = containers.get(region);
    dirty ||= moved;
    if (!dirty || !container) continue;
    let bottom = container.y + container.ref.header + 64 - pad;
    for (const key of info.stacks.flat(2)) bottom = Math.max(bottom, extent([key]).bottom);
    container.height = bottom + pad - container.y;
  }
}
function alignConnectedNodes(result, edges, columns, spec, fontSize, stacking) {
  const stagger = staggerConnections(spec);
  const horizontal = Boolean(spec.lanes?.length) && spec.direction === "LR";
  const axis = horizontal ? "x" : "y", cross2 = horizontal ? "y" : "x";
  const size = horizontal ? "width" : "height", crossSize = horizontal ? "height" : "width";
  const nodes = result.nodes.filter((box) => !["start", "end"].includes(box.ref.kind));
  const index = new Map(nodes.map((box, i) => [box.ref.node.id, i]));
  const parents = nodes.map((_, i) => i);
  const find = (i) => parents[i] === i ? i : parents[i] = find(parents[i]);
  const bounds = nodes.map(occupiedNode), gap = spec.layout?.elementGap ?? 24;
  const labelGaps = /* @__PURE__ */ new Map();
  for (const ref of edges) {
    const from = index.get(ref.edge.from), to = index.get(ref.edge.to);
    if (from === void 0 || to === void 0) continue;
    const key = [from, to].sort((first, second) => first - second).join(":");
    labelGaps.set(key, Math.max(labelGaps.get(key) ?? gap, ...ref.labels.map((label2) => label2[size] + 16)));
  }
  const separation = (from, to) => Math.max(gap, labelGaps.get([from, to].sort((first, second) => first - second).join(":")) ?? gap);
  const center = (i) => nodes[i][axis] + nodes[i][size] / 2;
  const constraints = [];
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
    if (bounds[a][cross2] >= bounds[b][cross2] + bounds[b][crossSize] + gap / 2 || bounds[b][cross2] >= bounds[a][cross2] + bounds[a][crossSize] + gap / 2) continue;
    const [from, to] = center(a) <= center(b) ? [a, b] : [b, a];
    const distance = bounds[from][axis] + bounds[from][size] - center(from) + center(to) - bounds[to][axis] + separation(from, to);
    constraints.push({ from, to, distance });
  }
  for (const edge of edges) {
    const a = index.get(edge.edge.from), b = index.get(edge.edge.to);
    if (a === void 0 || b === void 0 || columns.get(nodes[a].ref.id) !== columns.get(nodes[b].ref.id) || Math.abs(center(a) - center(b)) < 0.01) continue;
    if (!horizontal && spec.direction === "LR" && !/-column\d+$/.test(columns.get(nodes[a].ref.id))) continue;
    const [from, to] = center(a) < center(b) ? [a, b] : [b, a];
    constraints.push({ from, to, distance: bounds[from][axis] + bounds[from][size] - center(from) + center(to) - bounds[to][axis] + separation(from, to) });
  }
  const adjacency = () => {
    const graph = /* @__PURE__ */ new Map();
    for (const constraint of constraints) {
      const from = find(constraint.from), to = find(constraint.to);
      if (from !== to) {
        const next = graph.get(from) ?? [];
        next.push(to);
        graph.set(from, next);
      }
    }
    return graph;
  };
  const reachable = (graph, from, to) => {
    const pending2 = [from], visited = /* @__PURE__ */ new Set();
    while (pending2.length) {
      const current = pending2.pop();
      if (current === to) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      pending2.push(...graph.get(current) ?? []);
    }
    return false;
  };
  const candidates = edges.flatMap((ref) => {
    const from = index.get(ref.edge.from), to = index.get(ref.edge.to);
    return from === void 0 || to === void 0 || columns.get(nodes[from].ref.id) === columns.get(nodes[to].ref.id) && Math.abs(center(from) - center(to)) >= 0.01 ? [] : [{ from, to, difference: Math.abs(center(from) - center(to)) }];
  }).sort((a, b) => a.difference - b.difference);
  const related = /* @__PURE__ */ new Map();
  for (const edge of edges) {
    const from = index.get(edge.edge.from), to = index.get(edge.edge.to);
    if (from === void 0 || to === void 0) continue;
    for (const [key, node] of [[`from:${from}`, to], [`to:${to}`, from]]) {
      const peers = related.get(key) ?? /* @__PURE__ */ new Set();
      peers.add(node);
      related.set(key, peers);
    }
  }
  for (const peers of related.values()) {
    const values2 = [...peers];
    for (let first = 0; first < values2.length; first++) for (let second = first + 1; second < values2.length; second++) {
      const a = values2[first], b = values2[second];
      if (columns.get(nodes[a].ref.id) === columns.get(nodes[b].ref.id)) continue;
      candidates.push({ from: a, to: b, difference: Math.abs(center(a) - center(b)) });
    }
  }
  candidates.sort((a, b) => a.difference - b.difference);
  if (stagger) {
    for (const edge of edges) {
      const from = index.get(edge.edge.from), to = index.get(edge.edge.to);
      if (from === void 0 || to === void 0 || from === to) continue;
      if (columns.get(nodes[from].ref.id) === columns.get(nodes[to].ref.id) && Math.abs(center(from) - center(to)) >= 0.01) continue;
      if (!sideBySide(stacking, nodes[from].ref.id, nodes[to].ref.id) || reachable(adjacency(), to, from)) continue;
      constraints.push({ from, to, distance: Math.max(24, gap) });
    }
  } else {
    for (const candidate of candidates) {
      const from = find(candidate.from), to = find(candidate.to);
      if (from === to || !sideBySide(stacking, nodes[candidate.from].ref.id, nodes[candidate.to].ref.id)) continue;
      const graph = adjacency();
      if (!reachable(graph, from, to) && !reachable(graph, to, from)) parents[to] = from;
    }
  }
  const values = /* @__PURE__ */ new Map(), indegrees = /* @__PURE__ */ new Map();
  const outgoing = /* @__PURE__ */ new Map();
  const columnTops = /* @__PURE__ */ new Map();
  nodes.forEach((box, i) => {
    const region = columns.get(box.ref.id).replace(/-column\d+$/, "");
    columnTops.set(region, Math.min(columnTops.get(region) ?? Infinity, bounds[i][axis]));
  });
  nodes.forEach((box, i) => {
    const row = find(i), top = columnTops.get(columns.get(box.ref.id).replace(/-column\d+$/, ""));
    values.set(row, Math.max(values.get(row) ?? -Infinity, top + center(i) - bounds[i][axis]));
    indegrees.set(row, 0);
  });
  for (const constraint of constraints) {
    const from = find(constraint.from), to = find(constraint.to);
    if (from === to) continue;
    const list = outgoing.get(from) ?? [];
    list.push({ ...constraint, from, to });
    outgoing.set(from, list);
    indegrees.set(to, (indegrees.get(to) ?? 0) + 1);
  }
  const pending = [...indegrees].filter(([, degree]) => !degree).map(([row]) => row);
  for (let i = 0; i < pending.length; i++) for (const constraint of outgoing.get(pending[i]) ?? []) {
    values.set(constraint.to, Math.max(values.get(constraint.to), values.get(constraint.from) + constraint.distance));
    const degree = indegrees.get(constraint.to) - 1;
    indegrees.set(constraint.to, degree);
    if (!degree) pending.push(constraint.to);
  }
  nodes.forEach((box, i) => {
    box[axis] = values.get(find(i)) - box[size] / 2;
  });
  const groups = new Map((spec.groups ?? []).map((group) => [group.id, group.parent]));
  const pad = containerPad(spec);
  for (const container of [...result.containers].sort((a, b) => b.depth - a.depth)) {
    const cPad = container.ref.kind === "lane" ? 28 : pad;
    const members = nodes.filter((box) => {
      if (container.ref.kind === "lane") return box.ref.node.lane === container.ref.originalId || !box.ref.node.lane && container.ref.originalId.startsWith("__uml_unassigned_lane__");
      let group = box.ref.node.group;
      while (group) {
        if (group === container.ref.originalId) return true;
        group = groups.get(group);
      }
      return false;
    });
    if (container.ref.kind !== "lane" && members.length) {
      const titleWidth = horizontal ? groupTitleWidth(container.ref.kind, container.ref.label, fontSize) + groupTitlePadding(container.ref.kind) : 0;
      container[size] = Math.max(container.ref.header + 64, titleWidth);
    }
    for (const box of members) {
      const occupied = occupiedNode(box);
      container[size] = Math.max(container[size], occupied[axis] + occupied[size] + cPad - container[axis]);
    }
    for (const child of result.containers) if (child.depth > container.depth && child.ref.lane === container.ref.lane && (container.ref.kind === "lane" || groups.get(child.ref.originalId) === container.ref.originalId)) {
      container[size] = Math.max(container[size], child[axis] + child[size] + cPad - container[axis]);
    }
  }
}
function snapNearAligned(result, edges, spec) {
  const byId = new Map(result.nodes.map((box) => [box.ref.node.id, box]));
  const port = (box, axis) => {
    const symbol = box.ref.symbol, size = axis === "x" ? "width" : "height";
    const scale = box[size] / (axis === "x" ? box.ref.renderWidth : box.ref.renderHeight);
    return box[axis] + (symbol ? (symbol[axis] + symbol[size] / 2) * scale : box[size] / 2);
  };
  const fanouts = /* @__PURE__ */ new Map();
  for (const edge of edges) fanouts.set(edge.edge.from, (fanouts.get(edge.edge.from) ?? 0) + 1);
  const links = edges.filter((edge) => !(byId.get(edge.edge.from)?.ref.kind === "decision" && (fanouts.get(edge.edge.from) ?? 0) > 1)).map((edge) => [byId.get(edge.edge.from), byId.get(edge.edge.to)]).filter((pair) => !!pair[0] && !!pair[1] && pair[0] !== pair[1]);
  const aligned = () => links.reduce((count, [a, b]) => count + (Math.abs(port(a, "x") - port(b, "x")) < 0.01 || Math.abs(port(a, "y") - port(b, "y")) < 0.01 ? 1 : 0), 0);
  const degree = /* @__PURE__ */ new Map();
  for (const [a, b] of links) {
    degree.set(a, (degree.get(a) ?? 0) + 1);
    degree.set(b, (degree.get(b) ?? 0) + 1);
  }
  const inside = (box, container, pad) => box.x >= container.x + pad && box.y >= container.y + pad && box.x + box.width <= container.x + container.width - pad && box.y + box.height <= container.y + container.height - pad;
  const memberships = (box) => result.containers.filter((container) => inside(occupiedNode(box), container, 0)).map((container) => container.ref.id).join("|");
  const fits = (box, before) => {
    const occupied = occupiedNode(box);
    if (memberships(box) !== before) return false;
    for (const container of result.containers) if (inside(occupied, container, 0) && !inside(occupied, container, 12)) {
      if (!(container.ref.kind === "lane")) return false;
    }
    for (const container of result.containers) {
      if (container.ref.kind === "lane" || inside(occupied, container, 0)) continue;
      if (intersects(occupied, { x: container.x, y: container.y, width: container.width, height: container.height }, 12)) return false;
    }
    return !result.nodes.some((other) => other !== box && intersects(occupied, occupiedNode(other), 12));
  };
  const laneAxis = spec.lanes?.length ? spec.direction === "LR" ? "y" : "x" : void 0;
  let current = aligned();
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (const [a, b] of links) for (const axis of ["x", "y"]) {
      if (axis === laneAxis) continue;
      const delta = port(a, axis) - port(b, axis), size = axis === "x" ? "width" : "height";
      if (Math.abs(delta) < 0.01 || Math.abs(delta) >= Math.min(a[size], b[size]) / 2) continue;
      const order = (degree.get(a) ?? 0) < (degree.get(b) ?? 0) ? [[a, -delta], [b, delta]] : [[b, delta], [a, -delta]];
      for (const [box, shift] of order) {
        const before = memberships(box);
        box[axis] += shift;
        const score = fits(box, before) ? aligned() : -1;
        if (score > current) {
          current = score;
          improved = true;
          break;
        }
        box[axis] -= shift;
      }
    }
    if (!improved) break;
  }
}
function placeFlowTerminals(result, edges, direction, gap) {
  const starts = result.nodes.filter((box) => box.ref.kind === "start"), ends = result.nodes.filter((box) => box.ref.kind === "end");
  if (!starts.length && !ends.length) return;
  const horizontal = direction === "LR", axis = horizontal ? "x" : "y", cross2 = horizontal ? "y" : "x";
  const size = horizontal ? "width" : "height", crossSize = horizontal ? "height" : "width";
  const body = result.nodes.filter((box) => !["start", "end"].includes(box.ref.kind));
  const bounds = [...body.map(occupiedNode), ...result.containers];
  const first = Math.min(24, ...bounds.map((box) => box[axis]));
  const crossMin = Math.min(24, ...bounds.map((box) => box[cross2]));
  const crossMax = Math.max(crossMin + 32, ...bounds.map((box) => box[cross2] + box[crossSize]));
  const successor = edges.find((edge) => edge.edge.from === starts[0]?.ref.node.id);
  const anchor = body.find((box) => box.ref.node.id === successor?.edge.to);
  const center = anchor ? anchor[cross2] + anchor[crossSize] / 2 : (crossMin + crossMax) / 2;
  const reserve = starts.length ? Math.max(...starts.map((box) => occupiedNode(box)[size])) + gap : 0;
  for (const box of [...body, ...result.containers]) box[axis] += reserve;
  const last = Math.max(first + reserve, ...body.map((box) => {
    const occupied = occupiedNode(box);
    return occupied[axis] + occupied[size];
  }), ...result.containers.map((box) => box[axis] + box[size]));
  for (const [terminals, position] of [[starts, first], [ends, last + gap]]) {
    const span = terminals.reduce((total, box) => total + occupiedNode(box)[crossSize] + gap, -gap);
    let cursor = center - span / 2;
    for (const box of terminals) {
      const occupied = occupiedNode(box), offset = occupied[cross2] - box[cross2];
      box[axis] = position;
      const renderCross = horizontal ? box.ref.renderHeight : box.ref.renderWidth;
      const symbolCenter = box.ref.symbol ? (box.ref.symbol[cross2] + box.ref.symbol[crossSize] / 2) * box[crossSize] / renderCross : box[crossSize] / 2;
      box[cross2] = terminals.length === 1 ? center - symbolCenter : cursor - offset;
      cursor += occupied[crossSize] + gap;
    }
  }
}
function adjustmentDelta(box, adjustment) {
  if (!adjustment) return { x: 0, y: 0 };
  if ("cx" in adjustment) return { x: adjustment.cx - (box.x + box.width / 2), y: adjustment.cy - (box.y + box.height / 2) };
  return "dx" in adjustment ? { x: adjustment.dx, y: adjustment.dy } : { x: adjustment.x - box.x, y: adjustment.y - box.y };
}
function manualSize(adjustment) {
  return adjustment && "cx" in adjustment && (adjustment.width || adjustment.height) ? { width: adjustment.width, height: adjustment.height } : void 0;
}
function resizable(ref) {
  return !ref.symbol && !ref.internalCaption && !captioned(ref.kind, ref.theme) && !["actor", "image", "decision"].includes(ref.kind);
}
function isPinned(adjustment) {
  return !!adjustment && ("cx" in adjustment || "x" in adjustment);
}
function hasAdjustments(spec) {
  const manual = spec.layout?.adjustments;
  return !!(Object.keys(manual?.elements ?? {}).length || Object.keys(manual?.edges ?? {}).length);
}
function layoutCenterMetadata(spec, key, box) {
  if (!hasAdjustments(spec)) return "";
  const pinned = isPinned(spec.layout?.adjustments?.elements?.[key]);
  return ` data-layout-cx="${numeric(box.x + box.width / 2)}" data-layout-cy="${numeric(box.y + box.height / 2)}"${pinned ? ' data-pinned="true"' : ""}`;
}
function applyManualElements(result, spec, direction, edges = [], fontSize = 14) {
  const adjustments2 = spec.layout?.adjustments?.elements;
  if (!adjustments2 || !Object.keys(adjustments2).length) return;
  const flowAxis = direction === "LR" ? "x" : "y";
  const pinnedNodes = /* @__PURE__ */ new Set(), pinnedContainers = /* @__PURE__ */ new Set(), sizedContainers = /* @__PURE__ */ new Set();
  const parents = new Map((spec.groups ?? []).map((group) => [group.id, group.parent]));
  const withinGroup = (id2, ancestor) => {
    while (id2) {
      if (id2 === ancestor) return true;
      id2 = parents.get(id2);
    }
    return false;
  };
  const nodeWithin = (node, container) => {
    if (container.ref.kind !== "lane") return withinGroup(node.ref.node.group, container.ref.originalId);
    const lane = node.ref.node.lane ?? result.containers.find((box) => box.ref.kind !== "lane" && box.ref.originalId === node.ref.node.group)?.ref.lane;
    return lane === container.ref.originalId || !lane && container.ref.originalId.startsWith("__uml_unassigned_lane__");
  };
  const containerWithin = (child, container) => child !== container && (container.ref.kind === "lane" ? child.ref.lane === container.ref.originalId : withinGroup(parents.get(child.ref.originalId), container.ref.originalId));
  let moved = false;
  for (const container of [...result.containers].sort((a, b) => a.depth - b.depth)) {
    const key = `${container.ref.kind === "lane" ? "lanes" : "groups"}/${container.ref.originalId}`;
    const adjustment = adjustments2[key];
    const delta = adjustmentDelta(container, adjustment);
    if (isPinned(adjustment)) {
      pinnedContainers.add(container);
      if (container.ref.kind === "lane") delta[flowAxis] = 0;
    }
    const size = container.ref.kind === "lane" ? void 0 : manualSize(adjustment);
    if (size) {
      moved = true;
      sizedContainers.add(container);
      const cx = container.x + delta.x + container.width / 2, cy = container.y + delta.y + container.height / 2;
      const titleWidth = groupTitleWidth(container.ref.kind, container.ref.label, fontSize) + groupTitlePadding(container.ref.kind);
      container.width = Math.max(titleWidth, size.width ?? container.width);
      container.height = Math.max(container.ref.header + 12, size.height ?? container.height);
      container.x = cx - container.width / 2 - delta.x;
      container.y = cy - container.height / 2 - delta.y;
    }
    if (!delta.x && !delta.y) continue;
    moved = true;
    container.x += delta.x;
    container.y += delta.y;
    for (const child of result.containers) if (containerWithin(child, container)) {
      child.x += delta.x;
      child.y += delta.y;
    }
    for (const node of result.nodes) if (nodeWithin(node, container)) {
      node.x += delta.x;
      node.y += delta.y;
    }
  }
  for (const node of result.nodes) {
    const adjustment = adjustments2[`nodes/${node.ref.node.id}`];
    if (isPinned(adjustment)) pinnedNodes.add(node);
    const delta = adjustmentDelta(node, adjustment);
    if (delta.x || delta.y) moved = true;
    node.x += delta.x;
    node.y += delta.y;
    const size = manualSize(adjustment);
    if (size && resizable(node.ref)) {
      const width = Math.max(node.width, size.width ?? 0), height = Math.max(node.height, size.height ?? 0);
      if (width !== node.width || height !== node.height) {
        moved = true;
        node.resized = true;
        node.x -= (width - node.width) / 2;
        node.y -= (height - node.height) / 2;
        node.width = width;
        node.height = height;
      }
    }
  }
  const labelPins = [];
  for (const edge of edges) for (const label2 of edge.labels) {
    const adjustment = adjustments2[`edge-labels/${edge.key}/${label2.role}`];
    if (adjustment && "cx" in adjustment) labelPins.push({ x: adjustment.cx - label2.width / 2, y: adjustment.cy - label2.height / 2, width: label2.width, height: label2.height });
    else if (adjustment && "x" in adjustment) labelPins.push({ x: adjustment.x, y: adjustment.y, width: label2.width, height: label2.height });
  }
  const pinning = pinnedNodes.size > 0 || pinnedContainers.size > 0 || labelPins.length > 0;
  if (!moved && !pinning) return;
  const isNode = (item) => "node" in item.ref;
  const nodeAncestors = new Map(result.nodes.map((node) => [node, result.containers.filter((box) => nodeWithin(node, box)).sort((a, b) => b.depth - a.depth)]));
  const containerAncestors = new Map(result.containers.map((child) => [child, result.containers.filter((box) => containerWithin(child, box)).sort((a, b) => b.depth - a.depth)]));
  const ancestors = (item) => (isNode(item) ? nodeAncestors.get(item) : containerAncestors.get(item)) ?? [];
  const pinnedItem = (item) => isNode(item) ? pinnedNodes.has(item) : pinnedContainers.has(item);
  const fixedNode = (node) => pinnedNodes.has(node) || ancestors(node).some((box) => pinnedContainers.has(box));
  const rectOf = (item) => isNode(item) ? occupiedNode(item) : item;
  const shift = (item, dx, dy) => {
    item.x += dx;
    item.y += dy;
    if (isNode(item)) return;
    const anchored = (descendant) => pinnedItem(descendant) || ancestors(descendant).some((box) => box !== item && pinnedContainers.has(box) && ancestors(box).includes(item));
    for (const child of result.containers) if (containerWithin(child, item) && !anchored(child)) {
      child.x += dx;
      child.y += dy;
    }
    for (const node of result.nodes) if (nodeWithin(node, item) && !anchored(node)) {
      node.x += dx;
      node.y += dy;
    }
  };
  const pad = containerPad(spec);
  const fit = (container) => {
    const cPad = container.ref.kind === "lane" ? 28 : pad;
    const memberNodes = result.nodes.filter((node) => !["start", "end"].includes(node.ref.kind) && nodeWithin(node, container));
    const members = memberNodes.map(occupiedNode);
    members.push(...result.containers.filter((child) => containerWithin(child, container)));
    if (!members.length) return;
    const headerX = container.ref.kind === "lane" && direction === "LR" ? container.ref.header : 0;
    const headerY = container.ref.kind === "lane" && direction === "LR" ? 0 : container.ref.header;
    const bounds = {
      x: [Math.min(...members.map((box) => box.x - cPad - headerX)), Math.max(...members.map((box) => box.x + box.width + cPad))],
      y: [Math.min(...members.map((box) => box.y - cPad - headerY)), Math.max(...members.map((box) => box.y + box.height + cPad))]
    };
    const pinnedBox = pinnedContainers.has(container);
    const tight = pinning && !pinnedBox && memberNodes.length > 0 && memberNodes.every(fixedNode);
    for (const [axis, size] of [["x", "width"], ["y", "height"]]) {
      const [low, high] = bounds[axis];
      const band = container.ref.kind === "lane" && axis === flowAxis;
      if (pinnedBox && !band && !sizedContainers.has(container)) {
        const center = container[axis] + container[size] / 2, half = Math.max(container[size] / 2, center - low, high - center);
        container[axis] = center - half;
        container[size] = half * 2;
      } else if (tight && !band) {
        const titleRoom = container.ref.kind === "lane" && direction === "LR" ? axis === "y" ? measure(container.ref.label, fontSize).height + 28 : 0 : axis === "x" ? groupTitleWidth(container.ref.kind, container.ref.label, fontSize) + groupTitlePadding(container.ref.kind) : 0;
        container[axis] = low;
        container[size] = Math.max(high - low, titleRoom);
      } else {
        const end = Math.max(container[axis] + container[size], high);
        container[axis] = Math.min(container[axis], low);
        container[size] = end - container[axis];
      }
    }
  };
  const fitAll = () => {
    for (const container of [...result.containers].sort((a, b) => b.depth - a.depth)) fit(container);
  };
  fitAll();
  if (!pinning) return;
  const crossAxis = flowAxis === "x" ? "y" : "x", crossSize = crossAxis === "x" ? "width" : "height";
  const lanes = result.containers.filter((box) => box.ref.kind === "lane");
  const separateLanes = () => {
    if (lanes.length < 2) return;
    const ordered = [...lanes].sort((a, b) => a[crossAxis] + a[crossSize] / 2 - (b[crossAxis] + b[crossSize] / 2));
    const overlap = (first, second) => first[crossAxis] + first[crossSize] - second[crossAxis];
    const slide = (lane, amount) => {
      shift(lane, crossAxis === "x" ? amount : 0, crossAxis === "y" ? amount : 0);
      fitAll();
    };
    for (let index = 1; index < ordered.length; index++) {
      const amount = overlap(ordered[index - 1], ordered[index]);
      if (amount > 0.01 && !pinnedContainers.has(ordered[index])) slide(ordered[index], amount);
    }
    for (let index = ordered.length - 2; index >= 0; index--) {
      const amount = overlap(ordered[index], ordered[index + 1]);
      if (amount > 0.01 && !pinnedContainers.has(ordered[index])) slide(ordered[index], -amount);
    }
  };
  separateLanes();
  const gap = spec.layout?.elementGap ?? 24;
  const trigger = Math.min(gap, 12);
  const obstacles = [
    ...result.containers.filter((box) => pinnedContainers.has(box) && box.ref.kind !== "lane").map((item) => ({ rect: () => rectOf(item), item })),
    ...result.nodes.filter((box) => pinnedNodes.has(box)).map((item) => ({ rect: () => rectOf(item), item })),
    ...labelPins.map((rect) => ({ rect: () => rect }))
  ];
  const related = (item, other) => !!other && (item === other || ancestors(item).includes(other) || ancestors(other).includes(item));
  const blockOf = (item, obstacle) => {
    const shared = new Set(obstacle.item ? ancestors(obstacle.item) : []);
    let block = item;
    for (const ancestor of ancestors(item)) {
      if (shared.has(ancestor) || ancestor.ref.kind === "lane" || pinnedContainers.has(ancestor)) break;
      block = ancestor;
    }
    return block;
  };
  const clearance = (box, other, dir) => dir === "right" ? other.x + other.width + gap - box.x : dir === "left" ? box.x + box.width + gap - other.x : dir === "down" ? other.y + other.height + gap - box.y : box.y + box.height + gap - other.y;
  const move = (item, dir, amount) => shift(item, dir === "right" ? amount : dir === "left" ? -amount : 0, dir === "down" ? amount : dir === "up" ? -amount : 0);
  const preference = direction === "LR" ? ["right", "down", "up", "left"] : ["down", "right", "left", "up"];
  const movables = [
    ...result.containers.filter((box) => !pinnedContainers.has(box) && box.ref.kind !== "lane"),
    ...result.nodes.filter((box) => !pinnedNodes.has(box))
  ].sort((a, b) => a[flowAxis] - b[flowAxis] || a[crossAxis] - b[crossAxis]);
  const pushed = /* @__PURE__ */ new Map();
  let budget = Math.max(64, movables.length * 4);
  for (let round = 0; round < 4 && budget > 0; round++) {
    let changed = false;
    for (let index = 0; index < obstacles.length && budget > 0; index++) {
      const obstacle = obstacles[index];
      for (const candidate of movables) {
        if (budget <= 0) break;
        if (related(candidate, obstacle.item) || !intersects(rectOf(candidate), obstacle.rect(), trigger)) continue;
        const block = blockOf(candidate, obstacle);
        const box = rectOf(block), target = obstacle.rect();
        if (related(block, obstacle.item) || !intersects(box, target, trigger)) continue;
        const dir = obstacle.dir ?? preference.reduce((best, option) => clearance(box, target, option) < clearance(box, target, best) - 0.5 ? option : best, preference[0]);
        move(block, dir, clearance(box, target, dir));
        for (let guard = 0; guard < 64; guard++) {
          const current = rectOf(block);
          const hit = obstacles.find((other) => !related(block, other.item) && intersects(current, other.rect(), trigger));
          if (!hit) break;
          move(block, dir, Math.max(1, clearance(current, hit.rect(), dir)));
        }
        if (!isNode(block)) fit(block);
        for (const ancestor of ancestors(block)) fit(ancestor);
        budget--;
        changed = true;
        const existing = pushed.get(block);
        if (existing) existing.dir = dir;
        else {
          const entry = { rect: () => rectOf(block), item: block, dir };
          pushed.set(block, entry);
          obstacles.push(entry);
        }
      }
    }
    if (!changed) break;
  }
  fitAll();
  separateLanes();
  if (lanes.length) {
    const flowSize = flowAxis === "x" ? "width" : "height";
    const start = Math.min(...lanes.map((lane) => lane[flowAxis]));
    for (const lane of lanes) {
      lane[flowSize] += lane[flowAxis] - start;
      lane[flowAxis] = start;
    }
    equalizeLaneExtents(result, direction);
  }
}
function preserveWaypoints(path, pins) {
  const points = simplify(path);
  if (!pins.length) return points;
  const result = points.length ? [{ ...points[0] }] : [];
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const along = pins.filter((point2) => {
      const distance = Math.hypot(point2.x - a.x, point2.y - a.y) + Math.hypot(b.x - point2.x, b.y - point2.y);
      return Math.abs(distance - length) < 1e-3 && Math.hypot(point2.x - a.x, point2.y - a.y) > 1e-3 && Math.hypot(point2.x - b.x, point2.y - b.y) > 1e-3;
    }).sort((first, second) => Math.hypot(first.x - a.x, first.y - a.y) - Math.hypot(second.x - a.x, second.y - a.y));
    result.push(...along.map((point2) => ({ ...point2 })), { ...b });
  }
  return result;
}
function hasCrowdedRoutes(result, elementGap) {
  const minNodeDist = Math.min(13, Math.max(9, Math.round(elementGap * 0.24)));
  const minParallelDist = 11;
  const segments = [];
  for (const route of result.routes) {
    for (const path of route.paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length < 0.1) continue;
        const horizontal = Math.abs(a.y - b.y) < 0.01;
        segments.push({ a, b, route, horizontal });
        for (const box of result.nodes) {
          if (box.ref.node.id === route.ref.edge.from || box.ref.node.id === route.ref.edge.to) continue;
          if (segmentRectDistance(a, b, box) < minNodeDist) return true;
        }
        for (const container of result.containers) {
          if (horizontal) {
            const overlap = Math.min(Math.max(a.x, b.x), container.x + container.width) - Math.max(Math.min(a.x, b.x), container.x);
            if (overlap > 18 && Math.min(Math.abs(a.y - container.y), Math.abs(a.y - (container.y + container.height))) < 10) return true;
          } else {
            const overlap = Math.min(Math.max(a.y, b.y), container.y + container.height) - Math.max(Math.min(a.y, b.y), container.y);
            if (overlap > 18 && Math.min(Math.abs(a.x - container.x), Math.abs(a.x - (container.x + container.width))) < 10) return true;
          }
        }
      }
    }
  }
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const first = segments[i], second = segments[j];
    if (first.route === second.route || first.horizontal !== second.horizontal) continue;
    if (first.horizontal) {
      const dist = Math.abs(first.a.y - second.a.y);
      if (dist <= 0.5 || dist >= minParallelDist) continue;
      const overlap = Math.min(Math.max(first.a.x, first.b.x), Math.max(second.a.x, second.b.x)) - Math.max(Math.min(first.a.x, first.b.x), Math.min(second.a.x, second.b.x));
      if (overlap > 18) return true;
    } else {
      const dist = Math.abs(first.a.x - second.a.x);
      if (dist <= 0.5 || dist >= minParallelDist) continue;
      const overlap = Math.min(Math.max(first.a.y, first.b.y), Math.max(second.a.y, second.b.y)) - Math.max(Math.min(first.a.y, first.b.y), Math.min(second.a.y, second.b.y));
      if (overlap > 18) return true;
    }
  }
  return false;
}
var baselineCache = /* @__PURE__ */ new Map();
var baselineCacheLimit = 16;
function stableJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((item) => item === void 0 ? "null" : stableJson(item)).join(",")}]`;
  const record = value;
  return `{${Object.keys(record).filter((key) => record[key] !== void 0).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}
function hashText(value) {
  let first = 3735928559 ^ value.length, second = 1103547991 ^ value.length;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 2654435761);
    second = Math.imul(second ^ code, 1597334677);
  }
  first = Math.imul(first ^ first >>> 16, 2246822507) ^ Math.imul(second ^ second >>> 13, 3266489909);
  second = Math.imul(second ^ second >>> 16, 2246822507) ^ Math.imul(first ^ first >>> 13, 3266489909);
  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}
var geometryThemeFields = ["fontSize", "nodeWidth", "nodeHeight", "gap"];
function geometryStyle(style2) {
  if (!style2) return void 0;
  const picked = Object.fromEntries(geometryThemeFields.filter((field) => style2[field] !== void 0).map((field) => [field, style2[field]]));
  return Object.keys(picked).length ? picked : void 0;
}
function baselineKey(spec, theme) {
  const { adjustments: _adjustments, ...layout2 } = spec.layout ?? {};
  const { theme: _name, style: style2, nodes, ...rest } = spec;
  const value = stableJson({
    spec: { ...rest, layout: layout2, style: geometryStyle(style2), nodes: nodes?.map((node) => ({ ...node, style: geometryStyle(node.style) })) },
    theme: geometryStyle(theme)
  });
  return value.length > 8192 ? `#${value.length}:${hashText(value)}` : value;
}
function readBaseline(key) {
  const entry = baselineCache.get(key);
  if (entry) {
    baselineCache.delete(key);
    baselineCache.set(key, entry);
  }
  return entry;
}
function storeBaseline(key, entry) {
  baselineCache.delete(key);
  baselineCache.set(key, entry);
  while (baselineCache.size > baselineCacheLimit) baselineCache.delete(baselineCache.keys().next().value);
}
function clonePaths(paths) {
  return paths.map((path) => path.map((point2) => ({ ...point2 })));
}
function snapshotBaseline(result, edges, labels, spacing) {
  return {
    spacing,
    nodes: result.nodes.map(({ ref, caption, ...box }) => ({ ...box, id: ref.id, caption: caption ? { ...caption } : void 0 })),
    containers: result.containers.map((box) => ({ ...box, ref: { ...box.ref } })),
    width: result.width,
    height: result.height,
    routes: result.routes.map((route) => ({ edge: edges.indexOf(route.ref), paths: clonePaths(route.paths), merged: route.merged })),
    labels: labels.map(({ ref, anchor, ...label2 }) => ({ ...label2, anchor: { ...anchor }, edge: edges.indexOf(ref) }))
  };
}
function restoreBaseline(entry, refs) {
  if (entry.nodes.some((box) => !refs.has(box.id))) return void 0;
  return {
    nodes: entry.nodes.map(({ id: id2, caption, ...box }) => ({ ...box, ref: refs.get(id2), caption: caption ? { ...caption } : void 0 })),
    containers: entry.containers.map((box) => ({ ...box, ref: { ...box.ref } })),
    routes: [],
    width: entry.width,
    height: entry.height
  };
}
function graphHeading(spec, theme, graphWidth) {
  if (spec.layout?.showTitle !== true) return { svg: "", width: 0, contentTop: 24 };
  const titleSize = Math.max(20, theme.fontSize + 10);
  const descriptionSize = Math.max(11, Math.min(theme.fontSize - 1, Math.round(titleSize * 0.64)));
  const measureWidth = Math.max(340, Math.min(graphWidth, 960));
  const fit = (value, size) => measure(value, size).width > measureWidth ? wrapNodeText(value, measureWidth, size) : value;
  const title = fit(spec.title, titleSize), titleTop = 24;
  const titleMetrics = measure(title, titleSize);
  const titleSvg = textBlock(32, titleTop, title, theme, { size: titleSize, anchor: "start", weight: 650 });
  const titleBottom = titleTop + titleMetrics.height;
  if (!spec.description) return { svg: titleSvg, width: titleMetrics.width, contentTop: titleBottom + 26 };
  const description = fit(spec.description, descriptionSize), descriptionTop = titleBottom + 6;
  const descriptionMetrics = measure(description, descriptionSize);
  const surface = theme.background === "transparent" ? theme.surface : theme.background;
  const ink = spec.style?.muted ? theme.muted : readableInk(theme.muted, surface, theme.text);
  return {
    svg: titleSvg + textBlock(32, descriptionTop, description, theme, { size: descriptionSize, anchor: "start", fill: ink }),
    width: Math.max(titleMetrics.width, descriptionMetrics.width),
    contentTop: descriptionTop + descriptionMetrics.height + 26
  };
}
async function renderGraph(spec, suppliedTheme) {
  const key = baselineKey(spec, suppliedTheme);
  return renderGraphWithSpacing(spec, suppliedTheme, 0, 0, { key, entry: readBaseline(key) });
}
async function renderGraphWithSpacing(spec, suppliedTheme, labelPass, crowdingPass = 0, baseline) {
  const cachedSpacing = baseline?.entry?.spacing;
  if (cachedSpacing) spec = { ...spec, layout: { ...spec.layout, ...cachedSpacing } };
  const requestedSpec = spec;
  const automaticColumns = spec.layout?.maxPerColumn === void 0;
  spec = { ...spec, layout: resolveLayout(spec) };
  const theme = cleanTheme(suppliedTheme);
  const direction = spec.direction ?? (spec.type === "usecase" ? "LR" : "TB");
  const nodes = (spec.nodes ?? []).map((node, index) => createNode(node, index, spec, theme));
  const edges = (spec.edges ?? []).map((edge, index) => createEdge(edge, index, theme, spec.type));
  const refs = new Map(nodes.map((node) => [node.id, node]));
  const containers = /* @__PURE__ */ new Map();
  const columns = /* @__PURE__ */ new Map();
  const elk = layoutEngine ??= new ELK();
  const stacking = { memberships: /* @__PURE__ */ new Map(), rects: /* @__PURE__ */ new Map(), blocks: /* @__PURE__ */ new Map(), regions: /* @__PURE__ */ new Map() };
  let result;
  const restored = baseline?.entry ? restoreBaseline(baseline.entry, refs) : void 0;
  const cached = restored ? baseline.entry : void 0;
  if (restored) {
    result = restored;
  } else if (spec.type === "usecase" && !spec.lanes?.length) {
    result = layoutUsecases(nodes, edges, spec, theme);
  } else if (spec.lanes?.length) {
    const lanes = [...spec.lanes];
    const unassigned = nodes.filter((node) => !node.node.lane);
    const occupiedGroups = /* @__PURE__ */ new Set();
    for (const node of nodes) {
      let id2 = node.node.group;
      while (id2 && !occupiedGroups.has(id2)) {
        occupiedGroups.add(id2);
        id2 = spec.groups?.find((group) => group.id === id2)?.parent;
      }
    }
    const emptyGroups = (spec.groups ?? []).filter((group) => !occupiedGroups.has(group.id));
    let unassignedId = "__uml_unassigned_lane__";
    while (lanes.some((lane) => lane.id === unassignedId)) unassignedId += "_";
    if (unassigned.length || emptyGroups.length) lanes.push({ id: unassignedId, label: "\u672A\u5206\u914D" });
    const layouts = [];
    for (let index = 0; index < lanes.length; index++) {
      const lane = lanes[index];
      const laneNodes = nodes.filter((node) => lane.id === unassignedId ? !node.node.lane : node.node.lane === lane.id);
      const laneNodeIds = new Set(laneNodes.map((node) => node.node.id));
      const localEdges = edges.filter((edge) => laneNodeIds.has(edge.edge.from) && laneNodeIds.has(edge.edge.to));
      const input = buildGraph(
        `lane${index}`,
        laneNodes,
        spec.groups ?? [],
        localEdges,
        spec,
        theme,
        containers,
        lane,
        lane.id === unassignedId ? emptyGroups.map((group) => group.id) : void 0
      );
      const minimumWidth = input.width ?? 240, minimumHeight = input.height ?? 180;
      const output = await layoutRegions(input, spec, elk, refs, columns, automaticColumns);
      output.width = Math.max(minimumWidth, output.width ?? 0);
      output.height = Math.max(minimumHeight, output.height ?? 0);
      layouts.push(collectLayout(output, refs, containers));
    }
    const crossSize = Math.max(180, ...layouts.map((layout2) => direction === "TB" ? layout2.height : layout2.width));
    let offset = 0;
    result = { nodes: [], containers: [], routes: [], width: 0, height: 0 };
    for (const layout2 of layouts) {
      const dx = direction === "TB" ? offset : 0, dy = direction === "LR" ? offset : 0;
      for (const box of layout2.nodes) result.nodes.push({ ...box, x: box.x + dx, y: box.y + dy });
      for (const box of layout2.containers) result.containers.push({ ...box, x: box.x + dx, y: box.y + dy, width: box.ref.kind === "lane" && direction === "LR" ? crossSize : box.width, height: box.ref.kind === "lane" && direction === "TB" ? crossSize : box.height });
      offset += direction === "TB" ? layout2.width : layout2.height;
    }
    result.width = direction === "TB" ? offset : crossSize;
    result.height = direction === "TB" ? crossSize : offset;
  } else {
    const input = buildGraph("root", nodes, spec.groups ?? [], edges, spec, theme, containers);
    const output = await layoutRegions(input, spec, elk, refs, columns, automaticColumns, stacking);
    result = collectLayout(output, refs, containers);
  }
  if (!cached) {
    if (spec.type !== "usecase" && !alignLaneFlow(result, edges, spec, theme)) {
      alignConnectedNodes(result, edges, columns, spec, theme.fontSize, stacking);
      restackRegions(result, stacking, spec);
    }
    if (spec.lanes?.length) equalizeLaneExtents(result, direction);
    placeFlowTerminals(result, edges, direction, spec.layout?.elementGap ?? 24);
    if (spec.type !== "usecase") snapNearAligned(result, edges, spec);
  }
  const routeResult = (adjustments2) => {
    result.routes = [];
    routeEdges(edges, result, direction, { ...theme, gap: spec.layout?.elementGap ?? 24 }, spec.type, adjustments2);
    const nodeById = new Map(result.nodes.map((box) => [box.ref.node.id, box]));
    for (const route of result.routes) {
      const first = route.paths[0], last = route.paths[route.paths.length - 1];
      const source = nodeById.get(route.ref.edge.from), target = nodeById.get(route.ref.edge.to);
      const adjustment = adjustments2?.edges?.[route.ref.key];
      const direct = spec.type === "usecase" && route.ref.edge.from !== route.ref.edge.to && !adjustment?.waypoints.length;
      if (!direct) {
        if (source && first.length > 1 && !adjustment?.sourceAnchor) clipEndpoint(first[0], first[1], source);
        if (target && last.length > 1 && !route.merged && !adjustment?.targetAnchor) clipEndpoint(last[last.length - 1], last[last.length - 2], target);
      }
    }
  };
  const manual = spec.layout?.adjustments;
  const hasManualPositions = !!(Object.keys(manual?.elements ?? {}).length || Object.keys(manual?.edges ?? {}).length);
  let labels = [];
  if (cached) {
    if (!hasManualPositions) {
      result.routes = cached.routes.map((route) => ({ ref: edges[route.edge], paths: clonePaths(route.paths), merged: route.merged }));
      labels = cached.labels.map(({ edge, anchor, ...label2 }) => ({ ...label2, anchor: { ...anchor }, ref: edges[edge] }));
    }
  } else {
    const retry = baseline && { key: baseline.key };
    routeResult();
    const currentGap = spec.layout?.elementGap ?? 56;
    if (spec.type !== "usecase" && crowdingPass < 2 && currentGap < 110 && hasCrowdedRoutes(result, currentGap)) {
      return renderGraphWithSpacing({ ...requestedSpec, layout: {
        ...requestedSpec.layout,
        elementGap: Math.ceil(currentGap * 1.35),
        regionGap: Math.ceil((spec.layout?.regionGap ?? 84) * 1.3)
      } }, suppliedTheme, labelPass, crowdingPass + 1, retry);
    }
    const baselineLabels = placeLabels(result.routes, result.nodes, result.containers, direction, labelPass >= 4);
    if (!baselineLabels) {
      return renderGraphWithSpacing({ ...requestedSpec, layout: {
        ...requestedSpec.layout,
        elementGap: Math.ceil((spec.layout?.elementGap ?? 56) * 1.45),
        regionGap: Math.ceil((spec.layout?.regionGap ?? 84) * 1.45)
      } }, suppliedTheme, labelPass + 1, crowdingPass, retry);
    }
    if (baseline) storeBaseline(baseline.key, snapshotBaseline(result, edges, baselineLabels, labelPass || crowdingPass ? { elementGap: requestedSpec.layout?.elementGap, regionGap: requestedSpec.layout?.regionGap } : void 0));
    labels = baselineLabels;
  }
  if (hasManualPositions) {
    applyManualElements(result, spec, direction, edges, theme.fontSize);
    routeResult(manual);
    labels = placeLabels(result.routes, result.nodes, result.containers, direction, true);
  }
  result.width = Math.max(0, ...result.nodes.map((box) => {
    const occupied = occupiedNode(box);
    return occupied.x + occupied.width;
  }), ...result.containers.map((box) => box.x + box.width));
  result.height = Math.max(0, ...result.nodes.map((box) => {
    const occupied = occupiedNode(box);
    return occupied.y + occupied.height;
  }), ...result.containers.map((box) => box.y + box.height));
  for (const label2 of labels) {
    const adjustment = manual?.elements?.[`edge-labels/${label2.ref.key}/${label2.role}`];
    const delta = adjustmentDelta(label2, adjustment);
    label2.x += delta.x;
    label2.y += delta.y;
    if (adjustment) label2.leader = true;
  }
  const prefix = `uml-graph-${++graphNumber}`;
  const displayed = result.routes.flatMap((route, owner) => route.paths.map((points) => ({ points: preserveWaypoints(points, manual?.edges?.[route.ref.key]?.waypoints ?? []), owner })));
  const crossings = crossingPaths(
    displayed,
    spec.layout?.edgeCrossing ?? "bridge",
    theme.lineWidth,
    [...result.nodes.map(occupiedNode), ...labels]
  );
  const maskDefinitions = crossings.masks.map((arcs, index) => {
    if (!arcs.length) return "";
    const points = displayed[index].points;
    const x = Math.min(...points.map((p) => p.x)) - 24, y = Math.min(...points.map((p) => p.y)) - 24;
    const width2 = Math.max(...points.map((p) => p.x)) - x + 24, height2 = Math.max(...points.map((p) => p.y)) - y + 24;
    return `<mask id="${prefix}-crossing-${index}" maskUnits="userSpaceOnUse" x="${numeric(x)}" y="${numeric(y)}" width="${numeric(width2)}" height="${numeric(height2)}"><rect x="${numeric(x)}" y="${numeric(y)}" width="${numeric(width2)}" height="${numeric(height2)}" fill="white"/>${arcs.map((d) => `<path d="${d}" fill="none" stroke="black" stroke-width="${numeric(theme.lineWidth + 3)}"/>`).join("")}</mask>`;
  }).join("");
  const palette = paletteOf(theme);
  const darkBackground = luminance(theme.background === "transparent" ? theme.surface : theme.background) < 0.2;
  const secondaryEdgeColor = theme.secondary !== theme.primary;
  let displayIndex = 0;
  let paths = "";
  for (const route of result.routes) {
    const kind = edgeKind(route.ref.edge, spec.type);
    const dashed = route.ref.edge.dashed || ["dependency", "include", "extend", "realization"].includes(kind);
    const useSecondary = Boolean(dashed && palette && secondaryEdgeColor);
    const edgeStroke = useSecondary ? theme.secondary : theme.primary;
    const markerSuffix = useSecondary ? "-sec" : "";
    const edge = route.ref.edge;
    const end = route.merged ? "" : edgeEndMarker(edge, spec.type);
    const start = edge.startArrow ? edge.startArrow === "none" ? "" : `${edge.startArrow}-start` : kind === "aggregation" || kind === "composition" ? kind : "";
    const strokeWidth = theme.lineWidth * (edge.thick ? 2 : 1);
    paths += `<g class="uml-edge uml-edge-${kind}" data-waypoint-key="${esc(route.ref.key)}" data-waypoints="${esc(JSON.stringify(manual?.edges?.[route.ref.key]?.waypoints ?? []))}" data-editor-key="edges/${spec.edges.indexOf(route.ref.edge)}" data-edge-id="${esc(route.ref.edge.id ?? route.ref.id)}" data-from="${esc(route.ref.edge.from)}" data-to="${esc(route.ref.edge.to)}"${route.merged ? ' data-merged="true"' : ""}><title>${esc([route.ref.edge.from, route.ref.edge.label, route.ref.edge.to].filter(Boolean).join(" \u2192 "))}</title>`;
    for (let index = 0; index < route.paths.length; index++) {
      const current = displayIndex++, data = crossings.data[current];
      const mask = crossings.masks[current].length ? ` mask="url(#${prefix}-crossing-${current})"` : "";
      paths += `<path d="${data}"${mask} fill="none" stroke="${esc(edgeStroke)}" stroke-width="${numeric(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${dashed ? ` stroke-dasharray="${isYunlong(theme) ? yunlong.dash : "7 5"}"` : ""}${start && index === 0 ? ` marker-start="url(#${prefix}-${start}${markerSuffix})"` : ""}${end && index === route.paths.length - 1 ? ` marker-end="url(#${prefix}-${end}${markerSuffix})"` : ""}/>`;
    }
    paths += "</g>";
  }
  const regionIds = [...(spec.groups ?? []).map((group) => group.id), ...(spec.lanes ?? []).map((lane) => lane.id)];
  const groupShapes = result.containers.sort((a, b) => a.depth - b.depth).map((box) => renderContainer(
    box,
    theme,
    direction,
    spec,
    palette && regionIds.includes(box.ref.originalId) ? regionPaint(theme, palette, regionIds.indexOf(box.ref.originalId)) : void 0
  )).join("");
  const paletteDefs = gradientDefs(nodes.flatMap((node) => node.paint ? [node.paint] : []));
  const nodeShapes = result.nodes.map((box) => renderNode(box, spec)).join("");
  const labelShapes = labels.map((label2) => {
    const kind = edgeKind(label2.ref.edge, spec.type);
    const dashed = label2.ref.edge.dashed || ["dependency", "include", "extend", "realization"].includes(kind);
    const labelColor = dashed && palette && secondaryEdgeColor ? darkBackground ? mix(theme.secondary, "#ffffff", 0.35) : mix(theme.secondary, "#0f172a", 0.24) : theme.text;
    const leader = label2.leader ? `<path class="uml-label-leader" d="M${numeric(label2.anchor.x)} ${numeric(label2.anchor.y)} L${numeric(Math.max(label2.x, Math.min(label2.x + label2.width, label2.anchor.x)))} ${numeric(Math.max(label2.y, Math.min(label2.y + label2.height, label2.anchor.y)))}" fill="none" stroke="${esc(theme.muted)}" stroke-width="1" stroke-dasharray="3 3"/>` : "";
    return `<g class="uml-edge-label" data-adjustment-key="edge-labels/${esc(label2.ref.key)}/${label2.role}" data-layout-x="${numeric(label2.x)}" data-layout-y="${numeric(label2.y)}"${layoutCenterMetadata(spec, `edge-labels/${label2.ref.key}/${label2.role}`, label2)} data-editor-key="edges/${spec.edges.indexOf(label2.ref.edge)}" data-edge-id="${esc(label2.ref.edge.id ?? label2.ref.id)}" data-from="${esc(label2.ref.edge.from)}" data-to="${esc(label2.ref.edge.to)}" data-label-role="${label2.role}">${leader}<rect x="${numeric(label2.x)}" y="${numeric(label2.y)}" width="${numeric(label2.width)}" height="${numeric(label2.height)}" rx="4" fill="${esc(theme.background === "transparent" ? theme.surface : theme.background)}"/>${textBlock(label2.x + label2.width / 2, label2.y + 5, label2.value, theme, { size: label2.size, fill: labelColor, weight: emphasis(theme, 550) })}</g>`;
  }).join("");
  let minX = 0, minY = 0, maxX = result.width, maxY = result.height;
  for (const box of [...result.nodes, ...result.containers, ...labels]) {
    minX = Math.min(minX, box.x - theme.lineWidth);
    minY = Math.min(minY, box.y - theme.lineWidth);
    maxX = Math.max(maxX, box.x + box.width + theme.lineWidth);
    maxY = Math.max(maxY, box.y + box.height + theme.lineWidth);
  }
  for (const box of result.nodes) if (box.caption) {
    minX = Math.min(minX, box.x + box.caption.x);
    minY = Math.min(minY, box.y + box.caption.y);
    maxX = Math.max(maxX, box.x + box.caption.x + box.caption.width);
    maxY = Math.max(maxY, box.y + box.caption.y + box.caption.height);
  }
  for (const route of result.routes) for (const path of route.paths) for (const point2 of path) {
    minX = Math.min(minX, point2.x - 14);
    minY = Math.min(minY, point2.y - 14);
    maxX = Math.max(maxX, point2.x + 14);
    maxY = Math.max(maxY, point2.y + 14);
  }
  const graphWidth = maxX - minX, heading2 = graphHeading(spec, theme, graphWidth);
  const width = Math.max(1, graphWidth + 64, heading2.width + 64);
  const height = Math.max(1, maxY - minY + heading2.contentTop + 24);
  const body = `${markerDefinitions(prefix, theme)}${paletteDefs}<defs>${maskDefinitions}</defs>${heading2.svg}<g data-layout-root="" transform="translate(${numeric(32 - minX)} ${numeric(heading2.contentTop - minY)})">${groupShapes}${paths}${labelShapes}${nodeShapes}</g>`;
  return frame(spec, theme, width, height, body);
}

// src/milestone.ts
var dayMs = 864e5;
var utcDay = (date) => Date.parse(`${date}T00:00:00Z`) / dayMs;
var formatDay = (day) => new Date(day * dayMs).toISOString().slice(0, 10);
var statusLabels = {
  "not-started": "\u672A\u5F00\u59CB",
  "in-progress": "\u8FDB\u884C\u4E2D",
  blocked: "\u963B\u585E",
  completed: "\u5DF2\u5B8C\u6210"
};
var priorityLabels = { normal: "\u666E\u901A", high: "\u9AD8\u4F18", critical: "\u5173\u952E" };
function resolveItem(item, asOfDay) {
  const plannedDay = utcDay(item.plannedDate);
  const actualDay = item.actualDate === void 0 ? void 0 : utcDay(item.actualDate);
  const status = actualDay !== void 0 || item.progress === 100 ? "completed" : item.status ?? ((item.progress ?? 0) > 0 ? "in-progress" : "not-started");
  const progress = status === "completed" ? 100 : item.progress;
  const overdue = status !== "completed" && asOfDay !== void 0 && plannedDay < asOfDay;
  const delta = actualDay === void 0 ? void 0 : actualDay - plannedDay;
  const variance = delta === void 0 ? status === "completed" ? "\u65E0\u5B9E\u9645\u65E5\u671F" : "\u2014" : delta === 0 ? "\u51C6\u65F6" : delta < 0 ? `\u63D0\u524D ${-delta} \u5929` : `\u5EF6\u8FDF ${delta} \u5929`;
  return { item, plannedDay, status, progress, overdue, variance, priority: item.priority ?? "normal" };
}
function wrap(value, width, size) {
  const charWidth = (char) => size * (/[^\x00-\xff]/.test(char) ? 1.1 : /[MW@%]/.test(char) ? 1 : 0.68);
  const lines = [];
  for (const paragraph of value.replace(/\r\n?/g, "\n").split("\n")) {
    let line2 = "", used = 0, space = false;
    const flush = () => {
      lines.push(line2);
      line2 = "";
      used = 0;
    };
    for (const token of paragraph.match(/[^\S\n]+|[!-~]+|./gu) ?? []) {
      if (/^\s/.test(token)) {
        space = !!line2;
        continue;
      }
      const chars = Array.from(token);
      const advance = chars.reduce((sum, char) => sum + charWidth(char), 0);
      const gap = space ? charWidth(" ") : 0;
      if (line2 && used + gap + advance > width) flush();
      if (space && line2) {
        line2 += " ";
        used += gap;
      }
      space = false;
      if (advance <= width) {
        line2 += token;
        used += advance;
        continue;
      }
      for (const char of chars) {
        const step = charWidth(char);
        if (line2 && used + step > width) flush();
        line2 += char;
        used += step;
      }
    }
    flush();
  }
  return lines;
}
function gray(color2) {
  const rgb = parseHex(color2);
  if (!rgb) return color2;
  const ink = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return toHex([ink, ink, ink]);
}
function statusIcon(status, x, y, u, ink) {
  const symbol = {
    completed: '<path d="M-2.7 0l1.8 1.9L2.8-2"/>',
    "in-progress": `<path d="M0-3a3 3 0 0 1 0 6Z" fill="${esc(ink)}" stroke="none"/>`,
    blocked: '<path d="M0-2.8V.4M0 2.7v.1"/>',
    "not-started": ""
  }[status];
  return `<g transform="translate(${x} ${y}) scale(${u})" fill="none" stroke="${esc(ink)}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><circle r="5.5"/>${symbol}</g>`;
}
function readableAccent(color2, surface) {
  const against = luminance(surface);
  const contrast = (ink) => (Math.max(against, luminance(ink)) + 0.05) / (Math.min(against, luminance(ink)) + 0.05);
  const target = against > 0.179 ? "#000000" : "#ffffff";
  for (let step = 0; step < 10; step++) {
    const ink = mix(color2, target, step / 10);
    if (contrast(ink) >= 4.5) return ink;
  }
  return target;
}
function priorityShape(priority, x, y, r, attrs) {
  if (priority === "normal") return `<circle cx="${x}" cy="${y}" r="${r * 0.8}" ${attrs}/>`;
  if (priority === "high") return `<path d="M ${x} ${y - r} L ${x + r} ${y} L ${x} ${y + r} L ${x - r} ${y} Z" stroke-linejoin="round" ${attrs}/>`;
  const points = Array.from({ length: 10 }, (_, index) => {
    const angle = index * Math.PI / 5 - Math.PI / 2, radius = index % 2 ? r * 0.5 : r * 1.12;
    return `${x + Math.cos(angle) * radius},${y + Math.sin(angle) * radius + r * 0.08}`;
  });
  return `<polygon points="${points.join(" ")}" stroke-linejoin="round" ${attrs}/>`;
}
var priorityMarker = (priority, x, y, r, fill) => priorityShape(priority, x, y, r, `fill="${fill}"`);
function measure2(value, size) {
  return Array.from(value).reduce((sum, char) => sum + size * (/[^\x00-\xff]/.test(char) ? 1.02 : /[MW@%]/.test(char) ? 0.9 : /[\s.·:-]/.test(char) ? 0.34 : 0.6), 0);
}
function packRows(spans, gap) {
  const ends = [];
  return spans.map(({ left, right }) => {
    let row = ends.findIndex((end) => left >= end + gap);
    if (row < 0) row = ends.length;
    ends[row] = Math.max(ends[row] ?? -Infinity, right);
    return row;
  });
}
function placeCards(cards, width, left, right, radius, u, firstDepth, leadStart = 0) {
  const placed = [];
  const gap = 18 * u, layerGap = 24 * u, half = width / 2;
  const pitch = width + gap, last = right - width - (cards.length - 1) * pitch;
  if (last >= left) {
    const groups = [];
    for (const [i, card] of cards.entries()) {
      const group = { sum: card.anchor - half - i * pitch, n: 1 };
      while (groups.length) {
        const prev = groups[groups.length - 1];
        if (prev.sum / prev.n <= group.sum / group.n) break;
        group.sum += prev.sum;
        group.n += prev.n;
        groups.pop();
      }
      groups.push(group);
    }
    const row = groups.flatMap(({ sum, n: n2 }) => Array(n2).fill(Math.max(left, Math.min(last, sum / n2))));
    if (cards.every((card, i) => Math.abs(row[i] + i * pitch + half - card.anchor) <= width * 0.9)) {
      return cards.map((card, i) => {
        const x = row[i] + i * pitch, safe = Math.max(radius, 30 * u);
        const leadX = Math.max(x + safe, Math.min(x + width - safe, card.anchor));
        return { card, x, depth: firstDepth, leadX, leadDepth: firstDepth };
      });
    }
  }
  const through = (lead, box) => {
    const end = Math.min(lead.leadDepth, box.depth + box.card.height);
    if (end <= box.depth) return false;
    const xAt = (d) => lead.card.anchor + (lead.leadX - lead.card.anchor) * (d - leadStart) / (lead.leadDepth - leadStart);
    const a = xAt(box.depth), b = xAt(end);
    return Math.max(a, b) > box.x + 1e-3 && Math.min(a, b) < box.x + width - 1e-3;
  };
  for (const [index, card] of cards.entries()) {
    const { anchor, height } = card;
    const crowded = [cards[index - 1], cards[index + 1]].some((neighbor) => neighbor && Math.abs(neighbor.anchor - anchor) < width * 0.64);
    const towardRoom = anchor <= (left + right) / 2 ? 1 : -1;
    const preferred = crowded ? towardRoom * (half + 14 * u) : 0;
    const shifts = [preferred, 0, 28 * u, 56 * u, 94 * u, half + 14 * u, half + 34 * u];
    const positions = [...new Set(shifts.flatMap((shift) => [shift, -shift]).map((shift) => Math.max(left, Math.min(right - width, anchor - half + shift))))];
    const depths = [.../* @__PURE__ */ new Set([firstDepth, ...placed.map((other) => other.depth + other.card.height + layerGap)])].sort((a, b) => a - b);
    let best, bestObstructions = Infinity;
    candidates: for (const depth of depths) {
      for (const x of positions) {
        if (placed.some((other) => x < other.x + width + gap && x + width + gap > other.x && depth < other.depth + other.card.height + layerGap - 1e-3 && depth + height + layerGap > other.depth + 1e-3)) continue;
        const edgeX = Math.max(x + radius, Math.min(x + width - radius, anchor));
        const ends = [[x + half, depth], [edgeX, depth], [x, depth + radius], [x + width, depth + radius]];
        if (crowded) ends.sort((a, b) => Math.abs(a[0] - anchor) - Math.abs(b[0] - anchor));
        for (const [leadX, leadDepth] of ends) {
          const attempt = { card, x, depth, leadX, leadDepth };
          const obstructions = placed.reduce((count, other) => count + Number(through(attempt, other)) + Number(through(other, attempt)), 0);
          if (obstructions < bestObstructions) {
            best = attempt;
            bestObstructions = obstructions;
          }
          if (!obstructions) break candidates;
        }
      }
    }
    placed.push(best);
  }
  return placed;
}
function renderMilestone(spec, theme) {
  const data = spec.milestone;
  const mono = spec.theme === "mono";
  const cool = !spec.theme || spec.theme === "yunlong" || spec.theme === "paper";
  if (cool) theme = {
    ...theme,
    background: "#f6f9fd",
    surface: "#ffffff",
    text: "#142941",
    muted: "#536880",
    primary: "#316bdd",
    secondary: "#079683",
    border: "#d4dfec",
    radius: 13,
    lineWidth: 1,
    ...spec.style
  };
  if (mono) theme = {
    ...theme,
    background: gray(theme.background),
    surface: gray(theme.surface),
    border: gray(theme.border),
    primary: gray(theme.primary),
    secondary: gray(theme.secondary),
    text: gray(theme.text),
    muted: gray(theme.muted)
  };
  const asOfDay = data.asOfDate === void 0 ? void 0 : utcDay(data.asOfDate);
  const keyDates = (data.keyDates ?? []).map((keyDate) => ({ ...keyDate, day: utcDay(keyDate.date) }));
  const rows = data.items.map((item) => resolveItem(item, asOfDay)).sort((a, b) => a.plannedDay - b.plannedDay);
  const domain = [...rows.map((row) => row.plannedDay), ...keyDates.map((keyDate) => keyDate.day), ...asOfDay === void 0 ? [] : [asOfDay]];
  const minDay = Math.min(...domain), maxDay = Math.max(...domain);
  const span = maxDay - minDay;
  const u = theme.fontSize / 14;
  const pad = 28 * u, inset = 16 * u, cardPadY = 14 * u, cardWidth = 228 * u;
  const small = 11.5 * u, dateSize = 14 * u, yearSize = 10.5 * u;
  const radius = Math.min(24 * u, theme.radius), stroke = theme.lineWidth;
  const axisSpan = Math.max(600, Math.min(1500, 132 * rows.length)) * u;
  const axisMin = pad + cardWidth / 2, axisMax = axisMin + axisSpan, width = axisMax + axisMin;
  const xAt = (day) => span ? axisMin + (day - minDay) / span * axisSpan : width / 2;
  const surface = esc(theme.surface), border = esc(theme.border);
  const surfaceColor = theme.surface !== "transparent" ? theme.surface : theme.background;
  const dark = luminance(surfaceColor) < 0.18;
  const doneColor = theme.secondary, activeColor = theme.primary;
  const riskColor = mono ? theme.text : dark ? "#ff8b83" : "#e15350";
  const pendingColor = cool && !spec.style?.muted ? "#8294aa" : theme.muted;
  const track = mix(theme.border, surfaceColor, 0.4);
  const ring = theme.background !== "transparent" ? theme.background : surfaceColor !== "transparent" ? surfaceColor : void 0;
  const hollow = esc(surfaceColor !== "transparent" ? surfaceColor : "none");
  const line2 = (x1, y1, x2, y2, color2, lineWidth = stroke, dash = false, extra = "") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color2}" stroke-width="${lineWidth}" stroke-linecap="round"${dash ? ` stroke-dasharray="${4 * u} ${4 * u}"` : ""}${extra}/>`;
  const label2 = (x, y, value, size, weight = 400, fill = theme.text, anchor = "start") => textBlock(x, y, value, theme, { anchor, size, weight, fill });
  const mmdd = (day) => formatDay(day).slice(5);
  const above = [], below = [];
  const days = /* @__PURE__ */ new Map();
  let completed = 0, overdue = 0, blocked = 0;
  for (const [index, row] of rows.entries()) {
    const { item, plannedDay, status, progress, variance, priority } = row;
    if (status === "completed") completed++;
    if (row.overdue) overdue++;
    if (status === "blocked") blocked++;
    const warn = row.overdue || status === "blocked";
    const shared = days.get(plannedDay) ?? { priority, count: 0, done: 0, warn: false, active: false, labels: [] };
    shared.count++;
    if (status === "completed") shared.done++;
    shared.warn ||= warn;
    shared.active ||= status === "in-progress";
    shared.labels.push(item.label);
    if (milestonePriorities.indexOf(priority) > milestonePriorities.indexOf(shared.priority)) shared.priority = priority;
    days.set(plannedDay, shared);
    const owner = item.owner?.trim() ?? "";
    const accent = warn ? riskColor : status === "completed" ? doneColor : status === "in-progress" ? activeColor : pendingColor;
    const content = [];
    const textWidth = cardWidth - inset * 2;
    let offset = cardPadY;
    const statusText = `${statusLabels[status]}${row.overdue ? " \xB7 \u5DF2\u903E\u671F" : ""}`;
    const badgeHeight = 22 * u, badgeWidth = measure2(statusText, small) + 34 * u;
    const tint = mix(surfaceColor, accent, dark ? 0.19 : 0.1), ink = readableAccent(accent, tint);
    content.push((x, y) => {
      const bx = x + cardWidth - inset - badgeWidth, cy = y + cardPadY + badgeHeight / 2;
      return priorityMarker(priority, x + inset + 6 * u, cy, 6 * u, esc(accent)) + label2(x + inset + 18 * u, cy - textLineHeight(13 * u) / 2, mmdd(plannedDay), 13 * u, 600, theme.muted) + `<rect x="${bx}" y="${y + cardPadY}" width="${badgeWidth}" height="${badgeHeight}" rx="${badgeHeight / 2}" fill="${esc(tint)}"/>` + statusIcon(status, bx + 14 * u, cy, u, ink) + label2(bx + 25 * u, cy - textLineHeight(small) / 2, statusText, small, 600, ink);
    });
    offset += badgeHeight + 10 * u;
    const titleSize = 15 * u, title = wrap(item.label, textWidth, titleSize), titleTop = offset;
    content.push((x, y) => label2(x + inset, y + titleTop, title.join("\n"), titleSize, 700));
    offset += title.length * textLineHeight(titleSize);
    const add = (value, gap, size) => {
      const lines = wrap(value, textWidth, size), top2 = offset + gap;
      content.push((x, y) => label2(x + inset, y + top2, lines.join("\n"), size, 400, theme.muted));
      offset = top2 + lines.length * textLineHeight(size);
    };
    const deliverable = item.deliverable?.trim();
    if (deliverable) add(deliverable, 3 * u, 12.5 * u);
    const facts = [];
    if (item.actualDate !== void 0) facts.push(`\u5B9E\u9645 ${item.actualDate.slice(5)}`, variance);
    else if (status !== "completed" && progress !== void 0) facts.push(`\u8FDB\u5EA6 ${progress}%`);
    if (owner || facts.length) {
      const lines = [];
      for (const segment of [owner, ...facts].filter(Boolean)) {
        const joined = lines.length ? `${lines[lines.length - 1]} \xB7 ${segment}` : segment;
        if (lines.length && measure2(joined, small) <= textWidth) lines[lines.length - 1] = joined;
        else lines.push(...wrap(segment, textWidth, small));
      }
      const top2 = offset + 13 * u;
      content.push((x, y) => label2(x + inset, y + top2, lines.join("\n"), small, 500, theme.muted));
      offset = top2 + lines.length * textLineHeight(small);
    }
    if (status !== "completed" && progress !== void 0) {
      const barTop = offset + 6 * u, barHeight = 4 * u, barWidth2 = textWidth;
      const bar = (x, y, w, fill) => `<rect x="${x + inset}" y="${y + barTop}" width="${w}" height="${barHeight}" rx="${barHeight / 2}" fill="${fill}"/>`;
      content.push((x, y) => bar(x, y, barWidth2, esc(track)) + (progress > 0 ? bar(x, y, barWidth2 * progress / 100, esc(accent)) : ""));
      offset = barTop + barHeight;
    }
    if (item.note) add(item.note, 8 * u, small);
    const height = offset + cardPadY;
    const tooltip = [
      item.label,
      item.phase && `\u9636\u6BB5\uFF1A${item.phase}`,
      deliverable && `\u4EA4\u4ED8\uFF1A${deliverable}`,
      owner && `\u8D1F\u8D23\u4EBA\uFF1A${owner}`,
      `\u8BA1\u5212 ${item.plannedDate} \xB7 \u5B9E\u9645 ${item.actualDate ?? "\u2014"}`,
      `${statusText} \xB7 \u8FDB\u5EA6 ${progress === void 0 ? "\u672A\u77E5" : `${progress}%`} \xB7 \u504F\u5DEE ${variance}`,
      item.note && `\u5907\u6CE8\uFF1A${item.note}`
    ].filter(Boolean).join("\n");
    const card = {
      anchor: xAt(plannedDay),
      height,
      accent: esc(accent),
      render: (x, y) => `<g class="uml-milestone-card" data-editor-key="${esc(`milestone:${item.id}`)}"><title>${esc(tooltip)}</title><rect x="${x}" y="${y}" width="${cardWidth}" height="${height}" rx="${radius}" fill="${surface}" stroke="${border}" stroke-width="${stroke}" pointer-events="all"/>` + content.map((render) => render(x, y)).join("") + "</g>"
    };
    const side = index % 2 ? below : above;
    side.push(card);
  }
  const report = [];
  let top = pad;
  if (spec.layout?.showTitle === true) {
    const size = 24 * u, title = wrap(spec.title, width - pad * 2, size);
    report.push(label2(pad, top, title.join("\n"), size, 700));
    top += title.length * textLineHeight(size) + 4 * u;
    if (spec.description) {
      const description = wrap(spec.description, width - pad * 2, theme.fontSize);
      report.push(label2(pad, top, description.join("\n"), theme.fontSize, 400, theme.muted));
      top += description.length * textLineHeight(theme.fontSize) + 6 * u;
    }
  }
  const headSize = 12.5 * u, headerHeight = textLineHeight(headSize);
  const base2 = theme.background === "transparent" ? surfaceColor : theme.background;
  const ratio = rows.length ? completed / rows.length : 0;
  const summary = `\u5171 ${rows.length} \u9879   \xB7   \u5DF2\u5B8C\u6210 ${completed}`;
  const barX = pad + measure2(summary, headSize) + 14 * u, barWidth = 108 * u;
  const percent = `${Math.round(ratio * 100)}%`;
  const progressBar = (fraction, fill) => `<rect x="${barX}" y="${top + headerHeight / 2 - 3 * u}" width="${barWidth * fraction}" height="${6 * u}" rx="${3 * u}" fill="${esc(fill)}"/>`;
  report.push(
    label2(pad, top, summary, headSize, 600),
    progressBar(1, track),
    progressBar(ratio, doneColor),
    label2(barX + barWidth + 10 * u, top, percent, headSize, 700, readableAccent(doneColor, base2))
  );
  let cursor = barX + barWidth + measure2(percent, headSize) + 32 * u;
  for (const [name, count] of [["\u963B\u585E", blocked], ["\u903E\u671F", asOfDay === void 0 ? void 0 : overdue]]) {
    const value = `${name} ${count ?? "\u2014"}`;
    report.push(label2(cursor, top, value, headSize, 600, count ? readableAccent(riskColor, base2) : theme.muted));
    cursor += measure2(value, headSize) + 18 * u;
  }
  const baseline = data.asOfDate === void 0 ? "" : `\u57FA\u51C6\u65E5 ${data.asOfDate}`;
  const legendWidth = milestonePriorities.reduce((sum, p) => sum + measure2(priorityLabels[p], headSize) + 28 * u, 0);
  if (cursor + legendWidth + measure2(baseline, headSize) + 24 * u > width - pad) top += headerHeight + 10 * u;
  let right = width - pad;
  if (baseline) {
    report.push(label2(right, top, baseline, headSize, 600, theme.muted, "end"));
    right -= measure2(baseline, headSize) + 24 * u;
  }
  for (const priority of [...milestonePriorities].reverse()) {
    const x = right - measure2(priorityLabels[priority], headSize);
    report.push(
      priorityMarker(priority, x - 10 * u, top + headerHeight / 2, 6 * u, esc(theme.muted)),
      label2(x, top, priorityLabels[priority], headSize, 400, theme.muted)
    );
    right = x - 28 * u;
  }
  top += headerHeight + 15 * u;
  report.push(line2(pad, top, width - pad, top, border, u));
  top += 22 * u;
  const anchors = [...days.entries()];
  const markerRadius = anchors.map(([day], index) => {
    const x = xAt(day), before = anchors[index - 1]?.[0], after = anchors[index + 1]?.[0];
    const spacing = Math.min(before === void 0 ? Infinity : x - xAt(before), after === void 0 ? Infinity : xAt(after) - x);
    return Math.max(8 * u, Math.min(10 * u, spacing * 0.42));
  });
  const maxRadius = Math.max(8 * u, ...markerRadius);
  const dateRowHeight = textLineHeight(dateSize) - 2 * u;
  const dateLabels = anchors.map(([day], index) => {
    const x = xAt(day), text2 = mmdd(day), w = measure2(text2, dateSize);
    const year = formatDay(day).slice(0, 4);
    const showYear = index === 0 || formatDay(anchors[index - 1][0]).slice(0, 4) !== year;
    return { x, text: text2, year: showYear ? year : void 0, left: x - w / 2, right: x + w / 2 };
  });
  const dateRows = packRows(dateLabels, 8 * u);
  const dateLaneHeights = Array(Math.max(-1, ...dateRows) + 1).fill(dateRowHeight);
  for (const [index, dateLabel] of dateLabels.entries()) {
    if (dateLabel.year) dateLaneHeights[dateRows[index]] = dateRowHeight + textLineHeight(yearSize);
  }
  let dateBandEnd = maxRadius + 7 * u;
  const dateLaneTops = dateLaneHeights.map((height) => {
    const laneTop = dateBandEnd;
    dateBandEnd += height + 5 * u;
    return laneTop;
  });
  const dateEnds = new Map(dateLabels.map(({ x, year }) => [x, year || dateLaneTops.length > 1 ? dateBandEnd : dateLaneTops[0] + dateRowHeight + 5 * u]));
  const pillHeight = 24 * u, pillLabel = 11.5 * u, pillDate = 11 * u, pillGap = 5 * u;
  const pills = [
    ...keyDates.map((keyDate) => ({ day: keyDate.day, name: keyDate.label, note: keyDate.note, baseline: false })),
    ...asOfDay === void 0 ? [] : [{ day: asOfDay, name: "\u57FA\u51C6\u65E5", note: void 0, baseline: true }]
  ].sort((a, b) => a.day - b.day || Number(a.baseline) - Number(b.baseline)).map((pill) => {
    const w = measure2(pill.name, pillLabel) + 6 * u + measure2(mmdd(pill.day), pillDate) + 20 * u;
    const x = xAt(pill.day), clamp = (left2) => Math.max(pad, Math.min(width - pad - w, left2));
    const blocked2 = (left2) => above.some((card) => Math.abs(card.anchor - x) > 1 && card.anchor > left2 - maxRadius && card.anchor < left2 + w + maxRadius);
    const left = [x - w / 2, x - 12 * u, x + 12 * u - w].map(clamp).find((candidate) => !blocked2(candidate)) ?? clamp(x - w / 2);
    return { ...pill, w, left, right: left + w };
  }).sort((a, b) => a.left - b.left);
  const pillRows = packRows(pills, 6 * u);
  const pillBottom = maxRadius + 16 * u;
  const pillExtent = pills.length ? pillBottom + (Math.max(...pillRows) + 1) * (pillHeight + pillGap) - pillGap : maxRadius;
  const cardClearance = 36 * u;
  const upperFirst = Math.max(56 * u, pillExtent + cardClearance), lowerFirst = dateBandEnd + cardClearance;
  const upper = placeCards(above, cardWidth, pad, width - pad, radius, u, upperFirst, pillExtent);
  const lower = placeCards(below, cardWidth, pad, width - pad, radius, u, lowerFirst, dateBandEnd);
  const extent = (cards, minimum) => cards.reduce((depth, card) => Math.max(depth, card.depth + card.card.height), minimum);
  const axisY = top + extent(upper, upperFirst);
  const bottom = axisY + extent(lower, lowerFirst);
  const backdrop = [], guides = [], stems = [], flags = [], leads = [], tiles = [];
  for (const [layer2, side] of [[upper, -1], [lower, 1]]) {
    for (const { card, x, depth, leadX, leadDepth } of layer2) {
      const from = side === 1 ? dateBandEnd : pillExtent;
      const bendY = axisY + side * from;
      const startY = side === -1 ? axisY : axisY + dateEnds.get(card.anchor);
      if (startY !== bendY) leads.push(line2(card.anchor, startY, card.anchor, bendY, card.accent, 1.3 * u, false, ' stroke-opacity="0.55"'));
      leads.push(line2(card.anchor, bendY, leadX, axisY + side * leadDepth, card.accent, 1.3 * u, false, ' stroke-opacity="0.65"'));
      tiles.push(card.render(x, side === -1 ? axisY - depth - card.height : axisY + depth));
    }
  }
  const start = axisMin - 22 * u, end = axisMax + 34 * u, axisWidth = 2 * u;
  const split = asOfDay === void 0 ? end : xAt(asOfDay);
  const elapsed = esc(mix(activeColor, base2, 0.35));
  const tail = asOfDay === void 0 ? elapsed : esc(mix(pendingColor, base2, 0.48));
  guides.push(`<g class="uml-milestone-axis">${split > start ? line2(start, axisY, split, axisY, elapsed, axisWidth) : ""}` + (split < end ? line2(split, axisY, end, axisY, tail, axisWidth) : "") + `<path d="M ${end - 9 * u} ${axisY - 5.5 * u} L ${end} ${axisY} L ${end - 9 * u} ${axisY + 5.5 * u}" fill="none" stroke="${tail}" stroke-width="${axisWidth}" stroke-linecap="round" stroke-linejoin="round"/></g>`);
  for (const [index, pill] of pills.entries()) {
    const x = xAt(pill.day), y = axisY - pillBottom - pillRows[index] * (pillHeight + pillGap) - pillHeight;
    const kind = pill.baseline ? "uml-milestone-baseline" : "uml-milestone-keydate";
    const hue = pill.baseline ? activeColor : theme.muted, color2 = esc(hue);
    const guide = (from, to) => line2(x, from, x, to, color2, u, true, ` stroke-opacity="${pill.baseline ? 0.22 : 0.13}"`);
    backdrop.push(`<g class="${kind}" pointer-events="none">${guide(top, y)}${guide(axisY + dateBandEnd, bottom)}</g>`);
    const textTop = y + (pillHeight - textLineHeight(pillLabel)) / 2, left = pill.left + 10 * u;
    const tint = mix(base2, hue, pill.baseline ? 0.12 : 0.08), ink = readableAccent(hue, tint);
    const tip = [`${pill.name} ${formatDay(pill.day)}`, pill.note].filter(Boolean).join("\n");
    stems.push(line2(x, y + pillHeight, x, axisY, color2, 1.2 * u));
    flags.push(`<g class="${kind}"><title>${esc(tip)}</title><rect x="${pill.left}" y="${y}" width="${pill.w}" height="${pillHeight}" rx="${7 * u}" fill="${esc(tint)}" stroke="${color2}" stroke-opacity="0.23" stroke-width="${u}"/>` + label2(left, textTop, pill.name, pillLabel, 600, ink) + label2(left + measure2(pill.name, pillLabel) + 6 * u, textTop + (pillLabel - pillDate) * 0.9, mmdd(pill.day), pillDate, 500, ink) + `<circle cx="${x}" cy="${axisY}" r="${3.6 * u}" fill="${color2}"${ring === void 0 ? "" : ` stroke="${esc(ring)}" stroke-width="${1.5 * u}"`}/></g>`);
  }
  guides.push(`<g class="uml-milestone-keydate-stems" pointer-events="none">${stems.join("")}</g>`, ...flags);
  for (const [index, [day, { priority, count, done, warn, active, labels }]] of anchors.entries()) {
    const x = xAt(day), r = markerRadius[index], complete = done === count;
    const hue = warn ? riskColor : complete ? doneColor : active ? activeColor : pendingColor;
    const color2 = esc(hue);
    const backing = ring === void 0 ? "" : priorityShape(priority, x, axisY, r, `fill="${esc(ring)}" stroke="${esc(ring)}" stroke-width="${6 * u}"`);
    const body = priorityShape(priority, x, axisY, r, `fill="${complete ? color2 : hollow}" stroke="${color2}" stroke-width="${warn ? 2.7 * u : 2 * u}"`);
    const dot = warn && !complete ? `<circle cx="${x}" cy="${axisY + (priority === "critical" ? r * 0.1 : 0)}" r="${r * 0.22}" fill="${color2}"/>` : "";
    guides.push(`<g class="uml-milestone-planned"><title>${esc(`${formatDay(day)} \xB7 ${count} \u9879
${labels.join("\n")}`)}</title>${backing}${body}${dot}</g>`);
    const dateLabel = dateLabels[index], labelTop = axisY + dateLaneTops[dateRows[index]];
    guides.push(`<g class="uml-milestone-date">${label2(x, labelTop, dateLabel.text, dateSize, 650, readableAccent(hue, base2), "middle")}` + (dateLabel.year ? label2(x, labelTop + dateRowHeight, dateLabel.year, yearSize, 500, theme.muted, "middle") : "") + "</g>");
  }
  return frame(spec, theme, width, bottom + pad, `<g data-layout-root="" class="uml-milestone-timeline" style="font-variant-numeric:tabular-nums">${report.join("")}${backdrop.join("")}<g class="uml-milestone-leaders" pointer-events="none">${leads.join("")}</g>${guides.join("")}${tiles.join("")}</g>`);
}

// src/special.ts
var SpecialPositions = class {
  constructor(spec) {
    this.spec = spec;
    const adjustments2 = spec.layout?.adjustments;
    this.adjusted = !!(Object.keys(adjustments2?.elements ?? {}).length || Object.keys(adjustments2?.edges ?? {}).length);
  }
  minX = 0;
  minY = 0;
  maxX = 0;
  maxY = 0;
  /** Offset from each element's anchor (x, y) to its visual centre. */
  centers = /* @__PURE__ */ new Map();
  adjusted;
  /** `ox/oy` lead from the anchor to the element's visual centre, which `{cx, cy}` pins. */
  at(key, x, y, ox = 0, oy = 0) {
    this.centers.set(key, { ox, oy });
    const adjustment = this.spec.layout?.adjustments?.elements?.[key];
    let nx = x, ny = y;
    if (adjustment && "cx" in adjustment) {
      nx = adjustment.cx - ox;
      ny = adjustment.cy - oy;
    } else if (adjustment && "x" in adjustment) {
      nx = adjustment.x;
      ny = adjustment.y;
    } else if (adjustment) {
      nx = x + adjustment.dx;
      ny = y + adjustment.dy;
    }
    return { x: nx, y: ny, dx: nx - x, dy: ny - y };
  }
  attrs(key, x, y) {
    const base2 = `data-adjustment-key="${esc(key)}" data-layout-x="${x}" data-layout-y="${y}"`;
    if (!this.adjusted) return base2;
    const center = this.centers.get(key) ?? { ox: 0, oy: 0 };
    const adjustment = this.spec.layout?.adjustments?.elements?.[key];
    const pinned = !!adjustment && ("cx" in adjustment || "x" in adjustment);
    const round = (value) => String(Math.round(value * 1e3) / 1e3);
    return `${base2} data-layout-cx="${round(x + center.ox)}" data-layout-cy="${round(y + center.oy)}"${pinned ? ' data-pinned="true"' : ""}`;
  }
  include(x, y, width, height) {
    this.minX = Math.min(this.minX, x - 16);
    this.minY = Math.min(this.minY, y - 16);
    this.maxX = Math.max(this.maxX, x + width + 16);
    this.maxY = Math.max(this.maxY, y + height + 16);
  }
  finish(theme, width, height, body) {
    return frame(
      this.spec,
      theme,
      Math.max(width, this.maxX) - this.minX,
      Math.max(height, this.maxY) - this.minY,
      `<g data-layout-root="" transform="translate(${-this.minX} ${-this.minY})">${body}</g>`
    );
  }
};
function measure3(value, size) {
  return Array.from(value).reduce(
    (width, char) => width + (/[^\u0000-\u00ff]/.test(char) ? 1 : /[MW@%]/.test(char) ? 0.9 : 0.58) * size,
    0
  );
}
var wrapClosing = new Set(Array.from(")\uFF09]\u3011}\uFF5D>\u300B\u300D\u300F,\uFF0C.\u3002\u3001;\uFF1B:\uFF1A!\uFF01?\uFF1F"));
function wrapTokens(paragraph) {
  const tokens = [];
  let word = "";
  for (const char of paragraph) {
    if (/\s/.test(char)) {
      if (word) {
        tokens.push(word);
        word = "";
      }
      if (tokens.length && /^\s+$/.test(tokens[tokens.length - 1])) tokens[tokens.length - 1] += char;
      else tokens.push(char);
    } else if (/[\u0021-\u007e]/.test(char)) {
      word += char;
    } else {
      if (word) {
        tokens.push(word);
        word = "";
      }
      tokens.push(char);
    }
  }
  if (word) tokens.push(word);
  return tokens;
}
function wrap2(value, width, size) {
  const result = [];
  for (const paragraph of value.split("\n")) {
    let line2 = "";
    let pending = "";
    const push = () => {
      result.push(line2);
      line2 = "";
    };
    for (const token of wrapTokens(paragraph)) {
      if (/^\s+$/.test(token)) {
        if (line2) pending = token;
        continue;
      }
      if (measure3(line2 + pending + token, size) <= width) {
        line2 += pending + token;
        pending = "";
        continue;
      }
      if (line2 && wrapClosing.has(token)) {
        line2 += pending + token;
        pending = "";
        continue;
      }
      if (line2) push();
      pending = "";
      if (measure3(token, size) <= width) {
        line2 = token;
        continue;
      }
      for (const char of token) {
        if (line2 && measure3(line2 + char, size) > width && !wrapClosing.has(char)) push();
        line2 += char;
      }
    }
    push();
  }
  return result;
}
function line(x1, y1, x2, y2, color2, width, dashed = false, dash = "6 5") {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${esc(color2)}" stroke-width="${width}"${dashed ? ` stroke-dasharray="${dash}"` : ""}/>`;
}
function heading(spec, theme, width, eyebrow) {
  if (spec.layout?.showTitle !== true) return { svg: "", bottom: 24 };
  const titleSize = theme.fontSize + 10;
  const title = wrap2(spec.title, width - 80, titleSize);
  const subtitle = spec.description ? wrap2(spec.description, width - 80, theme.fontSize) : [];
  const titleY = 66;
  const descriptionY = titleY + title.length * titleSize * 1.4 + 5;
  return {
    svg: text(40, 30, eyebrow, theme, {
      anchor: "start",
      size: 11,
      fill: theme.muted,
      weight: 700
    }) + text(40, titleY, title.join("\n"), theme, {
      anchor: "start",
      size: titleSize,
      weight: 700
    }) + (subtitle.length ? text(40, descriptionY, subtitle.join("\n"), theme, {
      anchor: "start",
      fill: theme.muted
    }) : ""),
    bottom: (subtitle.length ? descriptionY + subtitle.length * theme.fontSize * 1.4 : titleY + title.length * titleSize * 1.4) + 30
  };
}
function renderSequence(spec, theme) {
  const explicitRegionGap = spec.layout?.regionGap ?? spec.style?.gap;
  spec = { ...spec, layout: resolveLayout(spec) };
  const positions = new SpecialPositions(spec);
  const participants = spec.participants ?? [];
  const messages = spec.messages ?? [];
  const fragments = spec.fragments ?? [];
  const boxes = spec.boxes ?? [];
  const palette = paletteOf(theme);
  const yl = isYunlong(theme) && !palette;
  const autonumber = spec.layout?.autonumber !== false;
  const numbered = (value) => yl ? `${value}: ` : `${value}. `;
  const isEvent = (m) => m.kind === "note" || m.kind === "divider";
  const size = theme.fontSize;
  const leading = size * 1.4;
  const darkBackground = luminance(theme.background === "transparent" ? theme.surface : theme.background) < 0.2;
  const symbolic = /* @__PURE__ */ new Set(["actor", "boundary", "control", "entity"]);
  const maxLineWidth = (label2, fontSize = size) => Math.max(...label2.split("\n").map((value) => measure3(value, fontSize)));
  const participantWidth = Math.max(
    136,
    theme.nodeWidth,
    ...participants.map((p) => Math.min(280, measure3(p.label, size) + 36))
  );
  const legacyBoxHeight = Math.max(54, size * 2.8, ...participants.map((p) => wrap2(p.label, participantWidth - 24, size).length * leading + (symbolic.has(p.kind ?? "") ? 76 : 26)));
  const heads = new Map(participants.map((p) => {
    const symbol = symbolic.has(p.kind ?? "");
    const stackOffset = p.kind === "collections" && yl ? 6 : 0;
    const cap = p.kind === "database" && yl ? 7 : 8;
    const minWidth = symbol ? 76 : p.kind === "database" ? 120 : yunlong.seq.width;
    const inset = p.kind === "queue" ? 40 : 26;
    const width2 = yl ? Math.max(minWidth, Math.min(280, Math.ceil(maxLineWidth(p.label) + inset))) : participantWidth;
    const lines = wrap2(p.label, width2 - (yl ? inset : 20), size);
    const extraLines = (lines.length - 1) * leading;
    const baseline = (p.kind === "database" ? Math.max(24, Math.ceil(cap * 2 + size * 0.9 + 3)) : Math.max(24, Math.ceil(size * 0.9 + 11))) + stackOffset;
    const iconTop = baseline + extraLines + Math.max(6, size * 0.4);
    const iconHeight = p.kind === "actor" ? 42 : p.kind === "entity" ? 32 : 28;
    const height2 = !yl ? legacyBoxHeight : symbol ? iconTop + iconHeight + 3 : Math.max(yunlong.seq.height + stackOffset, baseline + size * 0.32 + 14) + extraLines;
    const portY = yl && symbol ? iconTop + (p.kind === "actor" ? 7 : 14) : height2 / 2;
    const halfPort = !yl || !symbol ? width2 / 2 : p.kind === "actor" ? 7 : 14;
    return [p.id, { width: width2, height: height2, lines, baseline, iconTop, portY, halfPort, stackOffset, cap }];
  }));
  const baseGap = spec.layout?.regionGap ?? 84;
  const messageGap = yl ? Math.max(12, Math.round((spec.layout?.elementGap ?? 56) * 0.34)) : Math.max(24, Math.round((spec.layout?.elementGap ?? 56) * 0.72));
  const labelGap = yl ? 7 : 12;
  const dashPattern = yl ? "4 3" : "6 4";
  const selfLoop = 20;
  const participantIndex = new Map(participants.map((p, i) => [p.id, i]));
  const createAt = /* @__PURE__ */ new Map();
  const destroyAt = /* @__PURE__ */ new Map();
  let number2 = 0;
  const labels = messages.map((m, i) => {
    if (m.kind === "create" && !createAt.has(m.to)) createAt.set(m.to, i);
    if (m.kind === "destroy" && !destroyAt.has(m.to)) destroyAt.set(m.to, i);
    if (isEvent(m)) return m.label;
    number2++;
    return `${autonumber ? numbered(number2) : ""}${m.label}${m.kind === "create" ? " \xABcreate\xBB" : m.kind === "destroy" ? " \xABdestroy\xBB" : ""}`;
  });
  let minColumn = participantWidth + baseGap;
  if (!yl) {
    for (const m of messages) {
      if (isEvent(m) || m.from === m.to) continue;
      const fi = participantIndex.get(m.from), ti = participantIndex.get(m.to);
      if (fi === void 0 || ti === void 0) continue;
      const span = Math.abs(ti - fi);
      const labelLen = measure3(`${autonumber ? "88. " : ""}${m.label}`, size) + 64;
      if (span === 1) minColumn = Math.max(minColumn, Math.min(340, labelLen));
      else if (span > 1) minColumn = Math.max(minColumn, Math.min(320, Math.ceil(labelLen / span)));
    }
  }
  const column = Math.ceil(minColumn);
  const labelWidth = Math.max(column - 32, 220);
  const last = participants.at(-1);
  const lastId = last?.id;
  const hasLastSelf = messages.some((m) => !isEvent(m) && m.from === m.to && m.from === lastId);
  const selfCap = Math.max(160, Math.min(280, 14 * size));
  const headGap = explicitRegionGap ?? Math.max(24, baseGap - 54);
  const gaps = participants.slice(1).map((p, i) => {
    const a = heads.get(participants[i].id), b = heads.get(p.id);
    return Math.ceil(a.width / 2 + a.stackOffset + b.width / 2 + headGap);
  });
  let lastSelfWidth = 0;
  if (yl) {
    messages.forEach((m, i) => {
      if (isEvent(m)) return;
      const fi = participantIndex.get(m.from), ti = participantIndex.get(m.to);
      if (fi === void 0 || ti === void 0) return;
      const textWidth = maxLineWidth(labels[i]);
      if (fi === ti) {
        const needed = Math.min(selfCap, textWidth) + 32;
        if (fi < gaps.length) gaps[fi] = Math.ceil(Math.max(gaps[fi], needed));
        else lastSelfWidth = Math.max(lastSelfWidth, needed);
      } else if (Math.abs(fi - ti) === 1) {
        const g = Math.min(fi, ti);
        const targetInset = m.kind === "create" ? heads.get(m.to).halfPort : 0;
        gaps[g] = Math.ceil(Math.max(gaps[g], Math.min(16 * size, textWidth) + targetInset + 28));
      }
    });
  }
  const autoX = [];
  participants.forEach((p, i) => {
    autoX[i] = !yl ? 70 + participantWidth / 2 + i * column : i === 0 ? 30 + heads.get(p.id).width / 2 : autoX[i - 1] + gaps[i - 1];
  });
  const lastCenter = autoX.at(-1) ?? 70;
  const lastHead = last && heads.get(last.id);
  const width = yl ? Math.max(220, lastCenter + Math.max(lastHead ? lastHead.width / 2 + lastHead.stackOffset : 0, lastSelfWidth) + 30) : Math.max(720, lastCenter + Math.max(
    participantWidth / 2 + 24,
    hasLastSelf ? labelWidth - 38 : 0
  ) + 46);
  const header = heading(spec, theme, width, "UML / SEQUENCE \xB7 \u65F6\u95F4\u5411\u4E0B");
  const boxOf = /* @__PURE__ */ new Map();
  boxes.forEach((box, index) => box.participants.forEach((id2) => boxOf.set(id2, index)));
  const boxHeader = boxes.length ? size * 1.4 + 18 : 0;
  const top = header.bottom + boxHeader;
  const boxHeight = yl ? Math.max(yunlong.seq.height, ...participants.filter((p) => !createAt.has(p.id)).map((p) => heads.get(p.id).height)) : legacyBoxHeight;
  const paints = participants.map((p, i) => palette ? paintFor(theme, palette, boxes.length && palette.by !== "node" && boxOf.has(p.id) ? boxOf.get(p.id) : i) : void 0);
  const x = new Map(
    participants.map((p, i) => {
      const head = heads.get(p.id);
      return [p.id, positions.at(`participants/${p.id}`, autoX[i], top, head.stackOffset / 2, head.height / 2).x];
    })
  );
  const ys = [];
  const rowLines = [], labelTops = [];
  const events = [];
  const noteSpan = (m) => {
    const sx = x.get(m.from) ?? 70, tx = x.get(m.to) ?? sx;
    const textWidth = Math.min(360, maxLineWidth(m.label) + 36);
    if (m.position === "left") {
      const w2 = Math.max(120, textWidth);
      return { left: sx - 16 - w2, width: w2 };
    }
    if (m.position === "right") {
      const w2 = Math.max(120, textWidth);
      return { left: sx + 16, width: w2 };
    }
    const lo = Math.min(sx, tx), hi = Math.max(sx, tx);
    const w = Math.max(hi - lo + (yl ? 84 : participantWidth * 0.7), textWidth, 140);
    return { left: (lo + hi) / 2 - w / 2, width: w };
  };
  const selfAvailable = /* @__PURE__ */ new Map();
  if (yl) {
    const byX = [...x].sort((a, b) => a[1] - b[1]);
    byX.forEach(([id2, cx], i) => {
      selfAvailable.set(id2, byX[i + 1] ? Math.max(48, byX[i + 1][1] - cx - 32) : selfCap);
    });
  }
  const wrappedLabels = messages.map((m, i) => {
    if (isEvent(m) || !labels[i].trim()) return [];
    const targetInset = m.kind === "create" ? heads.get(m.to)?.halfPort ?? 0 : 0;
    const wrapWidth = m.from === m.to ? yl ? Math.min(selfCap, selfAvailable.get(m.from) ?? selfCap) : Math.max(48, labelWidth - 56) : Math.max(48, Math.abs(x.get(m.to) - x.get(m.from)) - targetInset - (yl ? 28 : 40));
    return wrap2(labels[i], wrapWidth, size);
  });
  const guardSize = Math.max(12, size - 1), guardLeading = guardSize * 1.4;
  const tagSize = Math.max(12, size - 3);
  const tagHeight = yl ? Math.max(24, Math.ceil(tagSize * 1.4 + 7)) : 26;
  const yunlongTagWidth = (kind) => Math.max(44, measure3(kind, tagSize) + 18);
  const orderedFragments = [...fragments].sort(
    (a, b) => b.to - b.from - (a.to - a.from)
  );
  const frameBounds = (fragment, nested) => {
    const fullLeft = 36 + nested * 12, fullRight = width - 36 - nested * 12;
    const centers = [];
    let leftLifeline = Infinity;
    const from = Math.max(0, fragment.from), to = Math.min(messages.length - 1, fragment.to);
    for (let i = from; i <= to; i++) {
      const m = messages[i];
      for (const id2 of [m.from, m.to]) {
        const px = x.get(id2);
        if (px !== void 0) {
          centers.push(px);
          leftLifeline = Math.min(leftLifeline, px);
        }
      }
      if (!isEvent(m) && m.from === m.to) {
        const px = x.get(m.from);
        if (px !== void 0) centers.push(px + (yl ? Math.max(30, ...wrappedLabels[i].map((l) => measure3(l, size) + 22)) : -2 + measure3(`${autonumber ? numbered(0) : ""}${m.label}`, size) + 14));
      }
      if (yl && m.kind === "note") {
        const note = noteSpan(m);
        centers.push(note.left, note.left + note.width);
      }
      if (yl && m.kind === "create") {
        const px = x.get(m.to), head = heads.get(m.to);
        if (px !== void 0 && head) centers.push(px - head.width / 2, px + head.width / 2 + head.stackOffset);
      }
    }
    if (yl && centers.length) {
      const lo = Math.min(...centers) - 20, hi = Math.max(...centers) + 20;
      const extra = Math.max(0, (164 - (hi - lo)) / 2);
      const labelLeft = fragment.kind === "rect" ? lo : leftLifeline - yunlongTagWidth(fragment.kind) - 18;
      return { left: Math.min(lo - extra, labelLeft), right: hi + extra };
    }
    if (!centers.length || fullRight - fullLeft <= 0) return { left: fullLeft, right: fullRight };
    const pad = 32;
    let left = Math.max(fullLeft, Math.min(...centers) - pad + nested * 12);
    let right = Math.min(fullRight, Math.max(...centers) + pad - nested * 12);
    const minWidth = 180;
    if (right - left < minWidth) {
      const center = (left + right) / 2;
      left = Math.max(fullLeft, center - minWidth / 2);
      right = Math.min(fullRight, left + minWidth);
      left = Math.max(fullLeft, right - minWidth);
    }
    return { left, right };
  };
  const parents = orderedFragments.map((fragment, index) => {
    for (let i = index - 1; i >= 0; i--) {
      const other = orderedFragments[i];
      if (other.from <= fragment.from && other.to >= fragment.to) return i;
    }
    return -1;
  });
  const bounds = orderedFragments.map((fragment, index) => frameBounds(fragment, yl ? 0 : orderedFragments.slice(0, index).filter((other) => other.from <= fragment.from && other.to >= fragment.to).length));
  if (yl) {
    for (let i = bounds.length - 1; i >= 0; i--) {
      const parent = bounds[parents[i]];
      if (!parent) continue;
      parent.left = Math.min(parent.left, bounds[i].left - 10);
      parent.right = Math.max(parent.right, bounds[i].right + 10);
    }
  }
  const frames = orderedFragments.map((fragment, index) => {
    const { left, right } = bounds[index];
    const highlight = fragment.kind === "rect";
    const guardLines = highlight || !fragment.label ? [] : wrap2(`[${fragment.label}]`, Math.max(48, right - left - (yl ? 28 : 96)), guardSize);
    const branchList = [
      ...fragment.elseAt !== void 0 ? [{ at: fragment.elseAt, label: fragment.elseLabel }] : [],
      ...fragment.elses ?? []
    ].sort((a, b) => a.at - b.at);
    const fallback = fragment.kind === "par" ? "\u5E76\u884C\u5206\u652F" : fragment.kind === "critical" ? "option" : "else";
    const branches = branchList.map((branch) => {
      const lines = wrap2(`[${branch.label ?? fallback}]`, Math.max(48, right - left - 32), guardSize);
      return { at: branch.at, lines, height: lines.length * guardLeading + (yl ? 16 : 36), y: 0 };
    });
    return {
      fragment,
      left,
      right,
      guardLines,
      branches,
      headerHeight: highlight ? 14 : yl ? tagHeight + (guardLines.length ? guardLines.length * guardLeading + 7 : 3) : Math.max(44, guardLines.length * guardLeading + 20) + 12,
      top: 0,
      bottom: 0
    };
  });
  const starts = /* @__PURE__ */ new Map(), alternatives = /* @__PURE__ */ new Map(), ends = /* @__PURE__ */ new Map();
  const addEvent = (map, index, item) => {
    const list = map.get(index);
    if (list) list.push(item);
    else map.set(index, [item]);
  };
  for (const box of frames) {
    addEvent(starts, box.fragment.from, box);
    addEvent(ends, box.fragment.to, box);
    for (const branch of box.branches) addEvent(alternatives, branch.at, { box, branch });
  }
  for (const list of ends.values()) list.reverse();
  let cursor = top + boxHeight + (yl ? 22 : 42);
  for (let i = 0; i < messages.length; i++) {
    for (const { branch } of alternatives.get(i) ?? []) {
      branch.y = cursor;
      cursor += branch.height;
    }
    for (const box of starts.get(i) ?? []) {
      box.top = cursor;
      cursor += box.headerHeight;
    }
    const msg = messages[i];
    if (msg.kind === "divider") {
      const lines = msg.label ? wrap2(msg.label, Math.max(120, width / 2), size) : [];
      const height2 = Math.max(36, lines.length * size * 1.4 + 18);
      events[i] = { left: 36, top: cursor, width: width - 72, height: height2, lines };
      ys.push(cursor + height2 / 2);
      rowLines.push(lines);
      labelTops.push(cursor);
      cursor += height2 + messageGap / 2;
    } else if (msg.kind === "note") {
      const span = noteSpan(msg);
      const lines = wrap2(msg.label, span.width - (yl ? 40 : 24), size);
      const height2 = lines.length * size * 1.4 + 22;
      events[i] = { ...span, top: cursor + 6, height: height2, lines };
      ys.push(cursor + 6);
      rowLines.push(lines);
      labelTops.push(cursor + 6);
      cursor += height2 + (yl ? 12 : 16) + Math.round(messageGap * 0.35);
    } else {
      const target = msg.kind === "create" ? heads.get(msg.to) : void 0;
      const above = target?.portY ?? boxHeight / 2;
      const below = target ? target.height - above : boxHeight / 2;
      const lines = wrappedLabels[i];
      const labelHeight = lines.length * leading;
      const before = msg.kind === "create" ? Math.max(labelHeight + labelGap, above + (yl ? 6 : 16)) : labelHeight + labelGap;
      const y = cursor + before;
      ys.push(y);
      rowLines.push(lines);
      labelTops.push(y - labelHeight - labelGap);
      cursor = y + (msg.from === msg.to ? yl ? selfLoop : 30 : 0) + (msg.kind === "create" ? Math.max(messageGap, below + (yl ? 9 : 20)) : yl && msg.kind === "destroy" ? Math.max(messageGap, 18) : messageGap);
    }
    const endBoxes = ends.get(i);
    if (endBoxes) {
      const arrowBottom = ys[i] + (!isEvent(msg) && msg.from === msg.to ? selfLoop : 0) + 9;
      let boundary = yl && !isEvent(msg) ? Math.max(cursor - 10, arrowBottom) : cursor - 10;
      for (const box of endBoxes) {
        box.bottom = boundary;
        boundary += 14;
      }
      cursor = boundary + 4;
    }
  }
  const messagePositions = messages.map((message, index) => {
    const sx = x.get(message.from) ?? 70, tx = x.get(message.to) ?? sx;
    const anchor = isEvent(message) ? events[index].left : message.from === message.to ? sx + 18 : (sx + tx) / 2;
    const event = isEvent(message) ? events[index] : void 0;
    const position = positions.at(
      `messages/${index}`,
      anchor,
      ys[index],
      event ? event.width / 2 : 0,
      event ? event.top + event.height / 2 - ys[index] : 0
    );
    ys[index] = position.y;
    labelTops[index] = labelTops[index] + position.dy;
    return position;
  });
  const bottomMargin = yl ? 18 : 36;
  const bottom = Math.max(cursor + bottomMargin, ...ys.map((y) => y + messageGap + bottomMargin));
  const height = bottom + (boxes.length ? 40 : yl ? 16 : 24);
  const headY = new Map(participants.map((p) => {
    const head = heads.get(p.id);
    const original = createAt.has(p.id) ? ys[createAt.get(p.id)] - head.portY : top;
    return [p.id, positions.at(
      `participants/${p.id}`,
      autoX[participantIndex.get(p.id)],
      original,
      head.stackOffset / 2,
      head.height / 2
    ).y];
  }));
  const destroyY = (i) => ys[i] + (yl && messages[i].from === messages[i].to ? selfLoop : 0);
  const stroke = esc(yl ? spec.style?.primary ?? yunlong.seq.message : theme.primary);
  const secondaryStroke = esc(yl ? spec.style?.secondary ?? yunlong.seq.returnStroke : theme.secondary);
  const seqMarkers = (suffix, color2) => yl ? `<marker id="seq-filled${suffix}" viewBox="0 0 14 14" markerWidth="14" markerHeight="14" refX="13" refY="7" orient="auto"><path d="M 0 0 L 13 7 L 0 14 Z" fill="${color2}"/></marker><marker id="seq-open${suffix}" viewBox="0 0 12 12" markerWidth="10" markerHeight="10" refX="10" refY="6" orient="auto"><path d="M 1 1 L 10 6 L 1 11" fill="none" stroke="${color2}" stroke-width="1.4"/></marker><marker id="seq-filled${suffix}-start" viewBox="0 0 14 14" markerWidth="14" markerHeight="14" refX="1" refY="7" orient="auto"><path d="M 14 0 L 1 7 L 14 14 Z" fill="${color2}"/></marker><marker id="seq-open${suffix}-start" viewBox="0 0 12 12" markerWidth="10" markerHeight="10" refX="2" refY="6" orient="auto"><path d="M 11 1 L 2 6 L 11 11" fill="none" stroke="${color2}" stroke-width="1.4"/></marker>` : `<marker id="seq-filled${suffix}" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="10" refY="5" orient="auto"><path d="M 0 0.8 L 11 5 L 0 9.2 Z" fill="${color2}"/></marker><marker id="seq-open${suffix}" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="10" refY="5" orient="auto"><path d="M 0 0.8 L 10 5 L 0 9.2" fill="none" stroke="${color2}" stroke-width="1.6"/></marker><marker id="seq-filled${suffix}-start" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="2" refY="5" orient="auto"><path d="M 11 0.8 L 0 5 L 11 9.2 Z" fill="${color2}"/></marker><marker id="seq-open${suffix}-start" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="2" refY="5" orient="auto"><path d="M 11 0.8 L 1 5 L 11 9.2" fill="none" stroke="${color2}" stroke-width="1.6"/></marker>`;
  let body = header.svg + `<defs>${seqMarkers("", stroke)}${secondaryStroke !== stroke ? seqMarkers("-sec", secondaryStroke) : ""}${yl ? yunlongSequenceGradient() : ""}</defs>` + gradientDefs(paints.filter((paint3) => !!paint3));
  const canvasFill = esc(theme.background === "transparent" ? theme.surface : theme.background);
  boxes.forEach((box, index) => {
    const members = box.participants.filter((id2) => x.has(id2));
    if (!members.length) return;
    const left = Math.min(...members.map((id2) => x.get(id2) - heads.get(id2).width / 2)) - 14;
    const right = Math.max(...members.map((id2) => x.get(id2) + heads.get(id2).width / 2 + heads.get(id2).stackOffset)) + 14;
    const region = palette ? regionPaint(theme, palette, index) : void 0;
    const fill = box.color && box.color !== "transparent" ? box.color : region?.fill ?? mix(theme.secondary, theme.background === "transparent" ? "#ffffff" : theme.background, darkBackground ? 0.82 : 0.92);
    const boxTop = top - boxHeader - 4;
    positions.include(left, boxTop, right - left, bottom + 20 - boxTop);
    body += `<g class="uml-seq-box" data-editor-key="boxes/${index}"><rect x="${left}" y="${boxTop}" width="${right - left}" height="${bottom + 20 - boxTop}" rx="${Math.min(10, theme.radius + 2)}" fill="${esc(box.color === "transparent" ? "none" : fill)}"${box.color && box.color !== "transparent" ? ' fill-opacity="0.35"' : ""} stroke="${esc(region?.stroke ?? theme.border)}" stroke-width="${theme.lineWidth}"/>`;
    if (box.label) body += text((left + right) / 2, boxTop + 10 + size, box.label, theme, { anchor: "middle", weight: 700, fill: region?.text ?? (box.color && box.color !== "transparent" ? contrastText(mix(fill, "#ffffff", 0.65)) : theme.text) });
    body += `</g>`;
  });
  let fragmentAnnotations = "";
  const guard = (left, top2, lines) => {
    const width2 = Math.max(...lines.map((value) => measure3(value, guardSize))) + 8;
    return `<rect x="${left - 4}" y="${top2}" width="${width2}" height="${lines.length * guardLeading}" fill="${canvasFill}"/>` + text(left, top2 + guardSize * 1.1, lines.join("\n"), theme, {
      anchor: "start",
      size: guardSize,
      fill: yl ? yunlong.fragment.guard : theme.muted
    });
  };
  for (const box of frames) {
    const { fragment, left, right, top: frameTop, bottom: frameBottom } = box;
    const index = spec.fragments.indexOf(fragment), key = `fragments/${index}`;
    const position = positions.at(key, left, frameTop, (right - left) / 2, (frameBottom - frameTop) / 2);
    const attrs = `${positions.attrs(key, position.x, position.y)} transform="translate(${position.dx} ${position.dy})"`;
    positions.include(position.x, position.y, right - left, frameBottom - frameTop);
    if (fragment.kind === "rect") {
      const fill = fragment.color && fragment.color !== "transparent" ? fragment.color : yl ? yunlong.fragment.rectFill : mix(theme.secondary, theme.background === "transparent" ? "#ffffff" : theme.background, darkBackground ? 0.78 : 0.88);
      body += `<g data-editor-key="${key}" ${attrs}><rect x="${left}" y="${frameTop}" width="${right - left}" height="${frameBottom - frameTop}" rx="${Math.min(6, theme.radius)}" fill="${esc(fill)}" fill-opacity="0.7"/></g>`;
      continue;
    }
    body += `<g data-editor-key="${key}" ${attrs}><rect x="${left}" y="${frameTop}" width="${right - left}" height="${frameBottom - frameTop}" rx="${yl ? 0 : Math.min(4, theme.radius)}" fill="none" stroke="${esc(yl ? yunlong.fragment.stroke : theme.border)}" stroke-width="${yl ? 1 : theme.lineWidth}"/>`;
    const tagWidth = yl ? yunlongTagWidth(fragment.kind) : Math.max(54, measure3(fragment.kind, tagSize) + 20);
    const tagSlant = yl ? 9 : 10;
    fragmentAnnotations += `<g data-editor-key="${key}" ${attrs}><path d="M ${left} ${frameTop + tagHeight} H ${left + tagWidth} L ${left + tagWidth + tagSlant} ${frameTop + tagHeight - tagSlant} V ${frameTop} H ${left}" fill="${esc(yl ? yunlong.fragment.tagFill : theme.surface)}" stroke="${esc(yl ? yunlong.fragment.tagStroke : theme.border)}"/>`;
    fragmentAnnotations += text(left + 10, frameTop + (yl ? Math.round(tagHeight / 2 + tagSize * 0.4) : 18), fragment.kind, theme, { anchor: "start", size: tagSize, weight: yl ? 400 : 700, fill: yl ? yunlong.fragment.tagText : void 0 });
    if (box.guardLines.length) fragmentAnnotations += guard(yl ? left + 10 : left + tagWidth + 22, yl ? frameTop + tagHeight + 2 : frameTop + 8, box.guardLines);
    for (const branch of box.branches) {
      body += line(left, branch.y, right, branch.y, yl ? yunlong.fragment.divider : theme.border, yl ? 1 : theme.lineWidth, true, yl ? "4 3" : "6 5");
      fragmentAnnotations += guard(yl ? left + 10 : left + 12, yl ? branch.y + 8 : branch.y + 10, branch.lines);
    }
    body += `</g>`;
    fragmentAnnotations += `</g>`;
  }
  for (const p of participants) {
    const cx = x.get(p.id);
    const head = heads.get(p.id), py = headY.get(p.id);
    body += `<g data-editor-key="participants/${participantIndex.get(p.id)}" ${positions.attrs(`participants/${p.id}`, cx, py)}>`;
    const start = py + head.height;
    const end = destroyAt.has(p.id) ? destroyY(destroyAt.get(p.id)) : bottom;
    positions.include(cx - head.width / 2, py, head.width + head.stackOffset, Math.max(head.height, end - py));
    body += line(cx, start, cx, Math.max(start, end), yl ? yunlong.seq.lifeline : theme.border, yl ? 1 : Math.max(1.2, theme.lineWidth * 0.85), true, yl ? "4 4" : "6 5");
    body += `</g>`;
  }
  const stacks = /* @__PURE__ */ new Map();
  const activationShapes = [];
  const activationWidth = yl ? 14 : 12;
  const activationOffset = (stack, side) => stack.length ? activationWidth / 2 + (stack.length - 1) * 5 * (yl ? side : 1) : 0;
  const drawActivation = (id2, activation, end) => {
    const ax = x.get(id2) - activationWidth / 2 + activation.depth * 5;
    const paint3 = paints[participants.findIndex((p) => p.id === id2)];
    const fill = yl ? yunlong.seq.activation : paint3 ? paint3.gradient ? mix(paint3.stroke, "#ffffff", 0.7) : palette?.mode === "tint" ? paint3.fill : mix(paint3.fill, "#ffffff", 0.55) : theme.surface;
    activationShapes.push({
      depth: activation.depth,
      svg: `<rect x="${ax}" y="${activation.start}" width="${activationWidth}" height="${Math.max(yl ? 14 : 16, end - activation.start)}" fill="${esc(fill)}" stroke="${esc(yl ? yunlong.seq.activationStroke : paint3?.stroke ?? theme.secondary)}" stroke-width="${theme.lineWidth}"/>`
    });
  };
  const sourceOffsets = [], targetOffsets = [];
  messages.forEach((m, i) => {
    if (isEvent(m)) return;
    const side = x.get(m.from) <= x.get(m.to) ? 1 : -1;
    const source = stacks.get(m.from) ?? [];
    sourceOffsets[i] = activationOffset(source, side);
    const target = stacks.get(m.to) ?? [];
    if (m.activate) {
      const start = yl && createAt.get(m.to) === i ? headY.get(m.to) + heads.get(m.to).height : ys[i] + (yl && m.from === m.to ? selfLoop : 0);
      target.push({ start, depth: target.length });
      stacks.set(m.to, target);
    }
    targetOffsets[i] = activationOffset(target, m.from === m.to ? 1 : -side);
    const closeId = m.kind === "return" ? m.from : m.to;
    if (m.deactivate) {
      const stack = stacks.get(closeId);
      const active = stack?.pop();
      if (active)
        drawActivation(closeId, active, ys[i] + (m.from === m.to ? yl ? selfLoop : 30 : 0));
    }
    if (m.kind === "destroy") {
      const stack = stacks.get(m.to) ?? [];
      while (stack.length) drawActivation(m.to, stack.pop(), destroyY(i));
    }
  });
  for (const [id2, stack] of stacks)
    while (stack.length) drawActivation(id2, stack.pop(), bottom);
  if (yl) activationShapes.sort((a, b) => a.depth - b.depth);
  body += activationShapes.map((shape) => shape.svg).join("");
  participants.forEach((p, index) => {
    const cx = x.get(p.id), py = headY.get(p.id);
    const paint3 = paints[index];
    const fill = esc(yl ? yunlong.seq.participant : paint3?.fill ?? theme.surface);
    const edge = esc(yl ? yunlong.seq.participantStroke : paint3?.stroke ?? theme.primary);
    const ink = paint3 && !symbolic.has(p.kind ?? "") ? paint3.text : theme.text;
    const sw = yl ? 1 : theme.lineWidth;
    body += `<g data-editor-key="participants/${index}" ${positions.attrs(`participants/${p.id}`, cx, py)}>`;
    const { width: headWidth, height: head, lines: labelLines, baseline, iconTop, stackOffset, cap } = heads.get(p.id);
    if (symbolic.has(p.kind ?? "")) {
      if (yl) {
        const iconY = py + iconTop;
        const cy = iconY + 14;
        if (p.kind === "actor") {
          const hy = iconY + 7;
          body += `<circle cx="${cx}" cy="${hy}" r="7" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
          body += `<path d="M ${cx} ${hy + 7} v 13 m -12 -7 h 24 M ${cx} ${hy + 20} l -10 15 M ${cx} ${hy + 20} l 10 15" fill="none" stroke="${edge}" stroke-width="${sw}"/>`;
        } else if (p.kind === "boundary") {
          body += `<path d="M ${cx - 23} ${cy - 10} V ${cy + 10} M ${cx - 23} ${cy} H ${cx - 14}" fill="none" stroke="${edge}" stroke-width="${sw}"/><circle cx="${cx}" cy="${cy}" r="14" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
        } else if (p.kind === "control") {
          body += `<circle cx="${cx}" cy="${cy}" r="14" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/><path d="M ${cx + 6} ${cy - 14} L ${cx} ${cy - 10} L ${cx + 6} ${cy - 6}" fill="none" stroke="${edge}" stroke-width="${sw}"/>`;
        } else {
          body += `<circle cx="${cx}" cy="${cy}" r="14" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/><path d="M ${cx - 14} ${cy + 18} H ${cx + 14}" fill="none" stroke="${edge}" stroke-width="${sw}"/>`;
        }
        body += text(cx, py + baseline, labelLines.join("\n"), theme, { anchor: "middle", weight: 400, fill: ink });
      } else {
        if (p.kind === "actor") {
          const cy = py + 13;
          body += `<circle cx="${cx}" cy="${cy}" r="9" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
          body += `<path d="M ${cx} ${cy + 9} v 18 m -16 -11 h 32 M ${cx} ${cy + 27} l -13 15 M ${cx} ${cy + 27} l 13 15" fill="none" stroke="${edge}" stroke-width="${sw}"/>`;
        } else {
          const cy = py + 28;
          if (p.kind === "boundary") body += `<path d="M ${cx - 20} ${cy - 13} V ${cy + 13} M ${cx - 20} ${cy} H ${cx - 9}" fill="none" stroke="${edge}" stroke-width="${sw}"/><circle cx="${cx + 4}" cy="${cy}" r="13" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
          else if (p.kind === "control") body += `<circle cx="${cx}" cy="${cy}" r="13" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/><path d="M ${cx + 5} ${cy - 18} L ${cx - 1} ${cy - 13} L ${cx + 5} ${cy - 8}" fill="none" stroke="${edge}" stroke-width="${sw}"/>`;
          else body += `<circle cx="${cx}" cy="${cy}" r="13" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/><path d="M ${cx - 14} ${cy + 17} H ${cx + 14}" stroke="${edge}" stroke-width="${sw}"/>`;
        }
        body += text(cx, py + 64 + size, labelLines.join("\n"), theme, { anchor: "middle", weight: emphasis(theme, 600), fill: ink });
      }
    } else {
      const left = cx - headWidth / 2, right = cx + headWidth / 2;
      const radius = yl ? 0 : theme.radius;
      if (p.kind === "database") {
        const top2 = py + cap;
        const bottom2 = py + head - cap;
        body += `<path d="M ${left} ${top2} A ${headWidth / 2} ${cap} 0 0 1 ${right} ${top2} V ${bottom2} A ${headWidth / 2} ${cap} 0 0 1 ${left} ${bottom2} Z" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
        body += `<ellipse cx="${cx}" cy="${top2}" rx="${headWidth / 2}" ry="${cap}" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
        if (!yl) body += `<path d="M ${left} ${bottom2} A ${headWidth / 2} 8 0 0 0 ${right} ${bottom2}" fill="none" stroke="${edge}" stroke-width="${sw}"/>`;
      } else if (p.kind === "queue") {
        const r = 10;
        body += `<path d="M ${left + r} ${py} H ${right - r} A ${r} ${head / 2} 0 0 1 ${right - r} ${py + head} H ${left + r} A ${r} ${head / 2} 0 0 1 ${left + r} ${py} Z" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/><ellipse cx="${right - r}" cy="${py + head / 2}" rx="${r}" ry="${head / 2}" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
      } else if (p.kind === "collections") {
        body += `<rect x="${left + 6}" y="${py - (yl ? 0 : 6)}" width="${headWidth}" height="${head - stackOffset}" rx="${radius}" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
        body += `<rect x="${left}" y="${py + stackOffset}" width="${headWidth}" height="${head - stackOffset}" rx="${radius}" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
      } else {
        body += `<rect x="${left}" y="${py}" width="${headWidth}" height="${head}" rx="${radius}" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
      }
      body += text(
        p.kind === "queue" && yl ? cx - 5 : cx,
        py + (yl ? baseline : head / 2 + size / 3 - (labelLines.length - 1) * size * 0.7),
        labelLines.join("\n"),
        theme,
        { anchor: "middle", weight: emphasis(theme, 650), fill: ink }
      );
    }
    body += `</g>`;
  });
  body += fragmentAnnotations;
  const np = yl ? yunlong.note : notePaint(darkBackground);
  const noteFill = np.fill, noteInk = np.text, noteEdge = np.stroke;
  messages.forEach((m, i) => {
    const position = messagePositions[i];
    if (isEvent(m)) {
      const event = events[i];
      const attrs = `${positions.attrs(`messages/${i}`, position.x, position.y)} transform="translate(${position.dx} ${position.dy})"`;
      positions.include(event.left + position.dx, event.top + position.dy, event.width, event.height);
      if (m.kind === "note") {
        const { left, top: top2, width: w, height: h } = event;
        if (yl) {
          const fold = 13;
          body += `<g class="uml-seq-note" data-editor-key="messages/${i}" ${attrs}><path d="M ${left} ${top2} H ${left + w - fold} L ${left + w} ${top2 + fold} V ${top2 + h} H ${left} Z" fill="${noteFill}" stroke="${noteEdge}" stroke-width="${theme.lineWidth}"/><path d="M ${left + w - fold} ${top2} V ${top2 + fold} H ${left + w}" fill="none" stroke="${noteEdge}" stroke-width="${theme.lineWidth}"/>`;
          body += text(left + 10, top2 + 10 + size, event.lines.join("\n"), theme, { anchor: "start", weight: 400, fill: noteInk });
        } else {
          const noteRx = Math.min(10, Math.max(6, theme.radius - 2));
          body += `<g class="uml-seq-note" data-editor-key="messages/${i}" ${attrs}><rect x="${left}" y="${top2}" width="${w}" height="${h}" rx="${noteRx}" fill="${noteFill}" stroke="${noteEdge}" stroke-width="${Math.max(1.4, theme.lineWidth * 0.9)}"/>`;
          body += text(left + w / 2, top2 + 11 + size, event.lines.join("\n"), theme, { anchor: "middle", weight: 550, fill: noteInk });
        }
      } else {
        const cy = event.top + event.height / 2;
        body += `<g class="uml-seq-divider" data-editor-key="messages/${i}" ${attrs}>${line(event.left, cy - 2, event.left + event.width, cy - 2, theme.border, theme.lineWidth)}${line(event.left, cy + 2, event.left + event.width, cy + 2, theme.border, theme.lineWidth)}`;
        if (event.lines.length) {
          const lw = Math.max(...event.lines.map((value) => measure3(value, size))) + 28, lh = event.lines.length * size * 1.4 + 10;
          const cx = event.left + event.width / 2;
          body += `<rect x="${cx - lw / 2}" y="${cy - lh / 2}" width="${lw}" height="${lh}" rx="${Math.min(6, theme.radius)}" fill="${esc(theme.surface)}" stroke="${esc(theme.border)}" stroke-width="${theme.lineWidth}"/>`;
          body += text(cx, cy - lh / 2 + 5 + size, event.lines.join("\n"), theme, { anchor: "middle", weight: 700 });
        }
      }
      body += `</g>`;
      return;
    }
    body += `<g data-editor-key="messages/${i}" ${positions.attrs(`messages/${i}`, position.x, ys[i])}>`;
    const sx = x.get(m.from), tx = x.get(m.to), y = ys[i];
    const self = m.from === m.to;
    const sign = tx >= sx ? 1 : -1;
    const start = sx + (self ? sourceOffsets[i] : sign * sourceOffsets[i]);
    const kind = m.kind ?? "sync";
    const dashed = m.dashed ?? (kind === "return" || kind === "create");
    const head = m.arrow ?? (kind === "async" || kind === "create" || yl && kind === "return" ? "open" : "filled");
    const target = heads.get(m.to);
    const port = yl && sign > 0 && participants[participantIndex.get(m.to)]?.kind === "boundary" ? 23 : target.halfPort + (sign < 0 ? target.stackOffset : 0);
    const end = kind === "create" ? tx - sign * port : yl && kind === "destroy" ? tx - (head === "filled" || head === "open" ? sign * 7 : 0) : tx - sign * targetOffsets[i];
    const portY = yl && createAt.get(m.to) === i && !self ? headY.get(m.to) + target.portY : y;
    const endY = Math.abs(portY - y) < 0.01 ? y : portY;
    const isSecondary = (kind === "return" || dashed && kind !== "create") && secondaryStroke !== stroke;
    const msgStroke = isSecondary ? secondaryStroke : stroke;
    const markerSuffix = isSecondary ? "-sec" : "";
    const msgTextFill = !yl && isSecondary ? darkBackground ? mix(theme.secondary, "#ffffff", 0.35) : mix(theme.secondary, "#0f172a", 0.24) : theme.text;
    const loopX = sx + Math.min(80, column / 3);
    const selfEnd = yl && kind === "destroy" ? sx + (head === "filled" || head === "open" ? 7 : 0) : sx + targetOffsets[i];
    const path = self ? yl ? `M ${start} ${y} H ${Math.max(start, selfEnd) + 24} V ${y + selfLoop} H ${selfEnd}` : `M ${start} ${y} H ${loopX} Q ${loopX + 8} ${y} ${loopX + 8} ${y + 8} V ${y + 22} Q ${loopX + 8} ${y + 30} ${loopX} ${y + 30} H ${sx + targetOffsets[i]}` : `M ${start} ${y} ${endY === y ? `H ${end}` : `L ${end} ${endY}`}`;
    const markerEnd = head === "filled" || head === "open" ? ` marker-end="url(#seq-${head}${markerSuffix})"` : "";
    const markerStart = m.bidirectional && (head === "filled" || head === "open") ? ` marker-start="url(#seq-${head}${markerSuffix}-start)"` : "";
    body += `<path d="${path}" fill="none" stroke="${msgStroke}" stroke-width="${theme.lineWidth}"${dashed ? ` stroke-dasharray="${dashPattern}"` : ""}${markerEnd}${markerStart}/>`;
    if (head === "cross" && !(yl && kind === "destroy")) {
      const ex = self ? sx + targetOffsets[i] : end, ey = self ? y + (yl ? selfLoop : 30) : y;
      body += `<path d="M ${ex - 6} ${ey - 6} l 12 12 M ${ex - 6} ${ey + 6} l 12 -12" stroke="${msgStroke}" stroke-width="${theme.lineWidth + 0.6}"/>`;
    }
    const labelLines = rowLines[i];
    if (labelLines.length) {
      const lx = (self ? yl ? start + 2 : sx + 18 : (start + end) / 2) + position.dx;
      const lw = Math.max(...labelLines.map((l) => measure3(l, size))) + 14;
      const labelLeft = self ? lx - 4 : lx - lw / 2;
      const slopeClearance = endY === y ? 0 : Math.abs(endY - y) * Math.min(0.5, lw / (2 * Math.abs(end - start)));
      const labelTop = labelTops[i] + (endY - y) / 2 - slopeClearance;
      const ly = labelTop + size * 1.1;
      if (yl) positions.include(labelLeft, labelTop, lw, labelLines.length * leading);
      else {
        const messageLeft = Math.min(start, end, labelLeft);
        positions.include(messageLeft, labelTop, Math.max(start, end, labelLeft + lw, self ? sx + 100 : end) - messageLeft + 16, labelLines.length * leading + 50);
      }
      body += `<rect x="${labelLeft}" y="${labelTop}" width="${lw}" height="${labelLines.length * leading}" rx="3" fill="${canvasFill}"/>`;
      body += text(lx, ly, labelLines.join("\n"), theme, { anchor: self ? "start" : "middle", weight: emphasis(theme, 600), fill: msgTextFill });
    }
    if (yl && self) positions.include(Math.min(start, selfEnd), y - 7, Math.abs(start - selfEnd) + 24, selfLoop + 14);
    if (kind === "destroy") {
      const dy = destroyY(i);
      body += yl ? `<path d="M ${tx - 7} ${dy - 7} l 14 14 M ${tx - 7} ${dy + 7} l 14 -14" stroke="${msgStroke}" stroke-width="${Math.max(1.2, theme.lineWidth)}"/>` : `<path d="M ${tx - 10} ${y - 10} l 20 20 M ${tx - 10} ${y + 10} l 20 -20" stroke="${msgStroke}" stroke-width="${theme.lineWidth + 1}"/>`;
    }
    body += `</g>`;
  });
  return positions.finish(theme, width, height, body);
}
function fishHeadMetrics(style2) {
  const tall = ["roundfish", "carp", "sunfish", "triangle"].includes(style2);
  const eye = ["fish", "shark", "sunfish"].includes(style2);
  const notch = style2 === "shark" || style2 === "sunfish";
  return {
    width: tall ? 340 : 300,
    minHeight: style2 === "sunfish" ? 260 : style2 === "carp" ? 230 : tall ? 240 : style2 === "fish" ? 160 : style2 === "shark" ? 184 : 108,
    textWidth: style2 === "slim" ? 158 : style2 === "fish" ? 144 : notch ? 132 : style2 === "triangle" ? 144 : tall ? 158 : 184,
    textCenter: style2 === "fish" ? 0.465 : style2 === "slim" ? 0.445 : notch ? 0.4 : style2 === "roundfish" || style2 === "triangle" ? 0.36 : style2 === "carp" ? 0.43 : 0.5,
    textY: style2 === "fish" ? 0.57 : eye ? 0.6 : 0.5,
    textHeightRatio: style2 === "fish" ? 0.3 : style2 === "triangle" ? 0.4 : eye ? 0.36 : 0.52
  };
}
function fishHeadSvg(style2, x, y, w, h, theme) {
  const p = (a, b) => `${x + w * a} ${y + h * b}`;
  const anatomical = style2 !== "rounded" && style2 !== "label";
  const notch = style2 === "shark" || style2 === "sunfish";
  let silhouette;
  switch (style2) {
    case "fish":
      silhouette = `M${p(0.11, 0.12)} C${p(0.23, 0.035)} ${p(0.65, 0.12)} ${p(0.9, 0.36)} Q${p(0.975, 0.44)} ${p(0.985, 0.52)} C${p(0.76, 0.72)} ${p(0.38, 0.955)} ${p(0.13, 0.92)} Q${p(0.045, 0.91)} ${p(0.065, 0.8)} C${p(0.13, 0.61)} ${p(0.13, 0.4)} ${p(0.065, 0.23)} Q${p(0.045, 0.16)} ${p(0.11, 0.12)} Z`;
      break;
    case "slim":
      silhouette = `M${p(0.075, 0.5)} C${p(0.075, 0.25)} ${p(0.29, 0.12)} ${p(0.56, 0.13)} C${p(0.8, 0.14)} ${p(0.965, 0.32)} ${p(0.98, 0.5)} C${p(0.965, 0.68)} ${p(0.8, 0.86)} ${p(0.56, 0.87)} C${p(0.29, 0.88)} ${p(0.075, 0.75)} ${p(0.075, 0.5)} Z`;
      break;
    case "shark":
      silhouette = `M${p(0.085, 0.085)} C${p(0.31, 0.025)} ${p(0.76, 0.12)} ${p(0.98, 0.43)} L${p(0.74, 0.5)} Q${p(0.83, 0.58)} ${p(0.935, 0.61)} C${p(0.745, 0.845)} ${p(0.43, 0.96)} ${p(0.095, 0.935)} Q${p(0.17, 0.5)} ${p(0.085, 0.085)} Z`;
      break;
    case "roundfish":
      silhouette = `M${p(0.13, 0.045)} C${p(0.37, 0.065)} ${p(0.745, 0.21)} ${p(0.955, 0.42)} Q${p(1, 0.5)} ${p(0.955, 0.58)} C${p(0.745, 0.79)} ${p(0.37, 0.935)} ${p(0.13, 0.955)} Q${p(0.055, 0.96)} ${p(0.055, 0.865)} L${p(0.055, 0.135)} Q${p(0.055, 0.04)} ${p(0.13, 0.045)} Z`;
      break;
    case "carp":
      silhouette = `M${p(0.075, 0.5)} C${p(0.075, 0.225)} ${p(0.225, 0.055)} ${p(0.44, 0.055)} C${p(0.67, 0.055)} ${p(0.88, 0.29)} ${p(0.975, 0.455)} Q${p(1, 0.5)} ${p(0.975, 0.545)} C${p(0.88, 0.71)} ${p(0.67, 0.945)} ${p(0.44, 0.945)} C${p(0.225, 0.945)} ${p(0.075, 0.775)} ${p(0.075, 0.5)} Z`;
      break;
    case "sunfish":
      silhouette = `M${p(0.1, 0.055)} C${p(0.43, 0.015)} ${p(0.76, 0.16)} ${p(0.98, 0.395)} L${p(0.65, 0.505)} Q${p(0.76, 0.6)} ${p(0.915, 0.65)} C${p(0.73, 0.865)} ${p(0.45, 0.98)} ${p(0.105, 0.945)} Q${p(0.2, 0.5)} ${p(0.1, 0.055)} Z`;
      break;
    case "triangle":
      silhouette = `M${p(0.12, 0.06)} L${p(0.965, 0.465)} Q${p(1, 0.5)} ${p(0.965, 0.535)} L${p(0.12, 0.94)} Q${p(0.075, 0.965)} ${p(0.075, 0.91)} L${p(0.075, 0.09)} Q${p(0.075, 0.035)} ${p(0.12, 0.06)} Z`;
      break;
    default:
      silhouette = "";
  }
  let shape = anatomical ? `<path data-feature="silhouette"${notch ? ' data-mouth="notch"' : ""} d="${silhouette}"/>` : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${style2 === "rounded" ? Math.min(h / 2, 38) : theme.radius}"/>`;
  if (["fish", "slim", "shark", "sunfish", "carp"].includes(style2)) {
    const eyeX = x + w * (notch ? 0.4 : style2 === "slim" ? 0.84 : 0.67);
    const eyeY = y + h * (style2 === "slim" ? 0.32 : 0.25);
    shape += `<circle data-feature="eye" cx="${eyeX}" cy="${eyeY}" r="${style2 === "slim" ? 3.2 : 4}" fill="${esc(theme.text)}" stroke="none" opacity=".75"/>`;
  }
  if (anatomical && !["triangle", "roundfish"].includes(style2))
    shape += `<path data-feature="gill" d="M${p(0.15, 0.3)} C${p(0.12, 0.41)} ${p(0.12, 0.59)} ${p(0.15, 0.7)}" fill="none" stroke="${esc(theme.text)}" stroke-width="1.2" stroke-opacity=".27" stroke-linecap="round"/>`;
  if (style2 === "slim")
    shape += `<path data-feature="mouth" d="M${p(0.915, 0.58)} Q${p(0.946, 0.59)} ${p(0.97, 0.55)}" fill="none" stroke="${esc(theme.text)}" stroke-width="1" stroke-opacity=".5" stroke-linecap="round"/>`;
  return `<g data-part="head" data-style="${style2}" fill="${esc(theme.surface)}" stroke="${esc(theme.primary)}" stroke-width="${Math.max(1, theme.lineWidth * (anatomical ? 0.8 : 1))}" stroke-linejoin="round">${shape}</g>`;
}
function renderFishbone(spec, theme) {
  spec = { ...spec, layout: resolveLayout(spec) };
  const positions = new SpecialPositions(spec);
  const data = spec.fishbone;
  const palette = paletteOf(theme);
  const categoryPaints = [];
  const size = theme.fontSize;
  const leading = size * 1.4;
  const elementGap = spec.layout?.elementGap ?? 24;
  const regionGap = spec.layout?.regionGap ?? 40;
  const categories = data.categories.map((category, index) => {
    const rows = [];
    let offset = 0, maxDepth = 0;
    const visit = (cause2, depth, parent, path) => {
      const lines = wrap2(cause2.label, 205, size);
      const rowIndex = rows.length;
      const height2 = Math.max(
        18 + elementGap,
        lines.length * leading + elementGap
      );
      rows.push({ cause: cause2, depth, parent, lines, offset, height: height2, path });
      offset += height2;
      maxDepth = Math.max(maxDepth, depth);
      cause2.children?.forEach((child, i) => visit(child, depth + 1, rowIndex, `${path}/children/${i}`));
    };
    category.causes.forEach((cause2, i) => visit(cause2, 0, -1, `categories/${index}/causes/${i}`));
    return {
      category,
      index,
      rows,
      span: Math.max(180, offset + 64),
      width: Math.max(
        400 + maxDepth * 26,
        measure3(category.label, size + 1) + 50
      )
    };
  });
  const columns = [];
  for (let i = 0; i < categories.length; i += 2)
    columns.push(Math.max(categories[i].width, categories[i + 1]?.width ?? 0));
  const headStyle = data.headStyle ?? "classic";
  const classicHead = headStyle === "classic";
  const headMetrics = fishHeadMetrics(classicHead ? "fish" : headStyle);
  const headWidth = Math.max(classicHead ? 300 : headMetrics.width, theme.nodeWidth + 120);
  const effectSize = size + 3;
  const effectLines = wrap2(data.effect, classicHead ? headWidth * 0.47 : headMetrics.textWidth * headWidth / headMetrics.width, effectSize);
  const effectHeight = effectLines.length * effectSize * 1.4;
  const headHeight = classicHead ? Math.max(160, effectHeight * 1.8 + 48) : Math.max(headMetrics.minHeight, (effectHeight + 12) / headMetrics.textHeightRatio);
  const width = Math.max(
    920,
    150 + columns.reduce((sum, w) => sum + w, 0) + Math.max(0, columns.length - 1) * regionGap + headWidth + 80
  );
  const header = heading(
    spec,
    theme,
    width,
    "ROOT CAUSE / FISHBONE \xB7 \u539F\u56E0\u5206\u6790"
  );
  const topSpan = Math.max(
    180,
    headHeight / 2 + 24,
    ...categories.filter((c) => c.index % 2 === 0).map((c) => c.span)
  );
  const bottomSpan = Math.max(
    180,
    headHeight / 2 + 24,
    ...categories.filter((c) => c.index % 2 === 1).map((c) => c.span)
  );
  const categoryMargin = Math.max(
    62,
    ...categories.map(
      (c) => wrap2(
        c.category.label,
        Math.min(
          c.width - 36,
          Math.max(130, measure3(c.category.label, size + 1) + 34)
        ) - 24,
        size + 1
      ).length * (size + 1) * 1.4 + 28
    )
  );
  const spineY = header.bottom + topSpan + categoryMargin;
  const height = spineY + bottomSpan + categoryMargin + 24;
  const headX = width - headWidth - 48;
  let body = header.svg;
  body += `<path d="M 96 ${spineY} L 42 ${spineY - 40} Q 52 ${spineY} 42 ${spineY + 40} Z" fill="${esc(theme.surface)}" stroke="${esc(theme.secondary)}" stroke-width="${theme.lineWidth + 1}"/>`;
  body += line(
    96,
    spineY,
    classicHead ? headX + 28 : headX + headWidth * 0.15,
    spineY,
    theme.primary,
    theme.lineWidth + 2
  );
  const finX = headX - 65;
  body += `<path d="M ${finX - 42} ${spineY} l 18 -30 l 28 30 M ${finX - 42} ${spineY} l 18 30 l 28 -30" fill="${esc(theme.surface)}" stroke="${esc(theme.secondary)}" stroke-width="${theme.lineWidth}"/>`;
  let left = 125;
  for (let ci = 0; ci < columns.length; ci++) {
    const colWidth = columns[ci];
    for (const item of categories.filter(
      (c) => Math.floor(c.index / 2) === ci
    )) {
      const upper = item.index % 2 === 0;
      const direction = upper ? -1 : 1;
      const span = upper ? topSpan : bottomSpan;
      const baseOuterY = spineY + direction * span;
      const categoryWidth = Math.min(
        colWidth - 36,
        Math.max(130, measure3(item.category.label, size + 1) + 34)
      );
      const baseTipX = left + colWidth - categoryWidth / 2 - 18;
      const categoryLines = wrap2(
        item.category.label,
        categoryWidth - 24,
        size + 1
      );
      const categoryHeight = categoryLines.length * (size + 1) * 1.4 + 20;
      const baseCategoryY = upper ? baseOuterY - categoryHeight : baseOuterY;
      const categoryKey = `fishbone/categories/${item.category.id}`;
      const categoryPosition = positions.at(categoryKey, baseTipX - categoryWidth / 2, baseCategoryY, categoryWidth / 2, categoryHeight / 2);
      const tipX = baseTipX + categoryPosition.dx;
      const categoryY = baseCategoryY + categoryPosition.dy;
      const outerY = baseOuterY + categoryPosition.dy;
      const attachX = left + colWidth - 20 + categoryPosition.dx;
      positions.include(categoryPosition.x, categoryPosition.y, categoryWidth, categoryHeight);
      positions.include(attachX - 8, Math.min(spineY, outerY), 16, Math.abs(outerY - spineY));
      const categoryPaint = palette ? paintFor(theme, palette, item.index) : void 0;
      if (categoryPaint) categoryPaints.push(categoryPaint);
      const categoryStroke = categoryPaint?.stroke ?? theme.secondary;
      body += `<g data-editor-key="categories/${item.index}" ${positions.attrs(categoryKey, categoryPosition.x, categoryPosition.y)}>`;
      body += line(
        attachX,
        spineY,
        tipX,
        outerY,
        categoryStroke,
        theme.lineWidth + 0.5
      );
      const rowPositions = item.rows.map((row) => positions.at(
        `fishbone/categories/${item.category.id}/${row.path.slice(row.path.indexOf("/causes/") + 1)}`,
        left + 12 + row.depth * 26 + categoryPosition.dx,
        (upper ? baseOuterY : spineY) + 35 + row.offset + row.height / 2 + categoryPosition.dy,
        Math.max(0, ...row.lines.map((value) => measure3(value, size))) / 2,
        0
      ));
      item.rows.forEach((row, ri) => {
        const causeKey = `fishbone/categories/${item.category.id}/${row.path.slice(row.path.indexOf("/causes/") + 1)}`;
        const rowPosition = rowPositions[ri];
        body += `<g data-editor-key="${row.path}" ${positions.attrs(causeKey, rowPosition.x, rowPosition.y)}>`;
        const ry = rowPosition.y;
        const labelX = rowPosition.x;
        const lineY = ry + row.lines.length * leading / 2 + 6;
        positions.include(labelX - 6, ry - row.lines.length * leading / 2, Math.max(...row.lines.map((value) => measure3(value, size))) + 20, row.lines.length * leading + 20);
        if (row.parent < 0) {
          const ratio = Math.max(0, Math.min(1, (lineY - spineY) / (outerY - spineY || 1)));
          const boneX = attachX + (tipX - attachX) * ratio;
          const boneY = spineY + (outerY - spineY) * ratio;
          positions.include(Math.min(labelX, boneX), Math.min(lineY, boneY), Math.abs(labelX - boneX), Math.abs(lineY - boneY));
          body += line(
            labelX,
            lineY,
            boneX,
            boneY,
            theme.border,
            theme.lineWidth
          );
        } else {
          const parentRow = item.rows[row.parent];
          const parentX = rowPositions[row.parent].x;
          const parentY = rowPositions[row.parent].y + parentRow.lines.length * leading / 2 + 6;
          body += `<path d="M ${parentX + 8} ${parentY} V ${lineY} H ${labelX}" fill="none" stroke="${esc(theme.border)}" stroke-width="${theme.lineWidth}"/>`;
        }
        body += `<circle cx="${labelX}" cy="${lineY}" r="${row.depth === 0 ? 3 : 2}" fill="${esc(row.depth === 0 ? categoryStroke : theme.muted)}"/>`;
        body += text(
          labelX + 5,
          ry - (row.lines.length - 1) * leading / 2,
          row.lines.join("\n"),
          theme,
          {
            anchor: "start",
            size,
            fill: row.depth === 0 ? theme.text : theme.muted,
            weight: row.depth === 0 ? 600 : 400
          }
        );
        body += `</g>`;
      });
      body += `<rect x="${tipX - categoryWidth / 2}" y="${categoryY}" width="${categoryWidth}" height="${categoryHeight}" rx="${Math.min(theme.radius, 6)}" fill="${esc(categoryPaint?.fill ?? theme.surface)}" stroke="${esc(categoryStroke)}" stroke-width="${theme.lineWidth}"/>`;
      body += text(
        tipX,
        categoryY + 12 + size + 1,
        categoryLines.join("\n"),
        theme,
        { size: size + 1, anchor: "middle", weight: 700, fill: categoryPaint?.text }
      );
      body += `</g>`;
    }
    left += colWidth + regionGap;
  }
  const headY = spineY - headHeight / 2;
  const headPosition = positions.at("fishbone/effect", headX, headY, headWidth / 2, headHeight / 2);
  positions.include(headPosition.x, headPosition.y - headHeight * 0.15, headWidth, headHeight * 1.3);
  if (headPosition.dx || headPosition.dy) body += line(
    classicHead ? headX + 28 : headX + headWidth * 0.15,
    spineY,
    (classicHead ? headX + 28 : headX + headWidth * 0.15) + headPosition.dx,
    spineY + headPosition.dy,
    theme.primary,
    theme.lineWidth + 2
  );
  body += `<g data-editor-key="effect" ${positions.attrs("fishbone/effect", headPosition.x, headPosition.y)} transform="translate(${headPosition.dx} ${headPosition.dy})">`;
  if (classicHead) {
    body += `<path d="M ${headX + 25} ${spineY} Q ${headX + 2} ${spineY - headHeight * 0.46} ${headX + 55} ${spineY - headHeight / 2} Q ${headX + headWidth * 0.76} ${spineY - headHeight * 0.63} ${headX + headWidth} ${spineY} Q ${headX + headWidth * 0.76} ${spineY + headHeight * 0.63} ${headX + 55} ${spineY + headHeight / 2} Q ${headX + 2} ${spineY + headHeight * 0.46} ${headX + 25} ${spineY} Z" fill="${esc(theme.surface)}" stroke="${esc(theme.primary)}" stroke-width="${theme.lineWidth + 1}"/>`;
    body += `<path d="M ${headX + 43} ${spineY - headHeight * 0.3} Q ${headX + 61} ${spineY} ${headX + 43} ${spineY + headHeight * 0.3}" fill="none" stroke="${esc(theme.secondary)}" stroke-width="${theme.lineWidth}"/>`;
    body += `<circle cx="${headX + headWidth - 49}" cy="${spineY - headHeight * 0.25}" r="5" fill="${esc(theme.primary)}"/>`;
  } else {
    body += fishHeadSvg(headStyle, headX, headY, headWidth, headHeight, theme);
  }
  body += text(
    classicHead ? headX + headWidth / 2 + 8 : headX + headWidth * headMetrics.textCenter,
    classicHead ? spineY + 5 - (effectLines.length - 1) * effectSize * 0.7 : headY + headHeight * headMetrics.textY + effectSize * 0.35 - (effectLines.length - 1) * effectSize * 0.7,
    effectLines.join("\n"),
    theme,
    { size: effectSize, anchor: "middle", weight: 700 }
  );
  body += `</g>`;
  body += gradientDefs(categoryPaints);
  return positions.finish(theme, width, height, body);
}

// src/render.ts
async function renderDiagram(input) {
  const spec = validateSpec(input), theme = resolveTheme(spec);
  if (spec.type === "sequence") return renderSequence(spec, theme);
  if (spec.type === "fishbone") return renderFishbone(spec, theme);
  if (spec.type === "milestone") return renderMilestone(spec, theme);
  return renderGraph(spec, theme);
}

// src/native.ts
function documentFromHtml(html) {
  const tree = parse(html);
  const blocks = [];
  function visit(node) {
    if ("attrs" in node && node.attrs.some(
      (attribute) => attribute.name === "id" && attribute.value === "diagram-data"
    )) {
      if (node.tagName !== "script" || !node.attrs.some(
        (attribute) => attribute.name === "type" && attribute.value.toLowerCase() === "application/json"
      ))
        throw new Error("#diagram-data \u5FC5\u987B\u662F application/json script \u6570\u636E\u5757");
      blocks.push(
        node.childNodes.map((child) => "value" in child ? child.value : "").join("")
      );
    }
    if ("childNodes" in node) for (const child of node.childNodes) visit(child);
  }
  visit(tree);
  if (blocks.length !== 1)
    throw new Error(
      blocks.length ? "HTML \u542B\u6709\u591A\u4E2A #diagram-data\uFF0C\u65E0\u6CD5\u786E\u5B9A\u5BFC\u51FA\u6570\u636E" : "HTML \u7F3A\u5C11 #diagram-data\uFF1B\u53EA\u80FD\u8BFB\u53D6 UML Studio \u5185\u5D4C\u7684\u7ED3\u6784\u5316\u6570\u636E"
    );
  return normalizeDocument(JSON.parse(blocks[0].replace(/^\uFEFF/, "")));
}
async function readDiagramFile(path) {
  const source = (await readFile(path, "utf8")).replace(/^\uFEFF/, "");
  return source.trimStart().startsWith("<") ? documentFromHtml(source) : normalizeDocument(JSON.parse(source));
}
var MAX_PIXELS = 4e7;
var MAX_DIMENSION = 32767;
async function renderNativeImage(spec, options = {}) {
  const format = options.format ?? "png", scale = options.scale ?? (format === "svg" ? 1 : 2), quality = options.quality ?? 0.92;
  if (!["svg", "png", "jpeg", "webp"].includes(format))
    throw new Error(`\u4E0D\u652F\u6301\u7684\u56FE\u7247\u683C\u5F0F\uFF1A${format}`);
  if (!Number.isFinite(scale) || scale < 0.1 || scale > 4)
    throw new Error("\u5BFC\u51FA\u500D\u7387\u5FC5\u987B\u5728 0.1\u20134 \u4E4B\u95F4");
  if (!Number.isFinite(quality) || quality < 0 || quality > 1)
    throw new Error("\u56FE\u7247\u8D28\u91CF\u5FC5\u987B\u5728 0\u20131 \u4E4B\u95F4");
  const diagram = await renderDiagram(spec);
  if (format === "svg" && scale === 1)
    return { data: Buffer.from(diagram.svg), width: diagram.width, height: diagram.height, format };
  const width = Math.max(1, Math.ceil(diagram.width * scale)), height = Math.max(1, Math.ceil(diagram.height * scale));
  const svg = diagram.svg.replace(/^(<svg\b[^>]*\bwidth=")[^"]+/, `$1${width}`).replace(/^(<svg\b[^>]*\bheight=")[^"]+/, `$1${height}`);
  if (format === "svg")
    return { data: Buffer.from(svg), width, height, format };
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS)
    throw new Error(
      `\u5BFC\u51FA\u5C3A\u5BF8 ${width} \xD7 ${height} \u8D85\u8FC7\u9650\u5236\uFF0C\u8BF7\u964D\u4F4E\u500D\u7387\u6216\u4F7F\u7528 SVG`
    );
  const rendered = new Resvg(svg, {
    font: {
      loadSystemFonts: true,
      fontFiles: options.fontFiles,
      defaultFontFamily: process.platform === "win32" ? "Microsoft YaHei" : "Noto Sans CJK SC",
      sansSerifFamily: process.platform === "win32" ? "Microsoft YaHei" : "Noto Sans CJK SC"
    },
    languages: ["zh-CN", "en"],
    textRendering: 1,
    ...options.background ? { background: options.background } : {}
  }).render();
  const png = rendered.asPng();
  if (format === "png")
    return {
      data: png,
      width: rendered.width,
      height: rendered.height,
      format
    };
  let encoder = sharp(png, { limitInputPixels: MAX_PIXELS });
  if (format === "jpeg")
    encoder = encoder.flatten({
      background: options.background && options.background !== "transparent" ? options.background : "#ffffff"
    });
  const encoded = await (format === "jpeg" ? encoder.jpeg({ quality: Math.max(1, Math.round(quality * 100)) }) : encoder.webp({ quality: Math.max(1, Math.round(quality * 100)) })).toBuffer({ resolveWithObject: true });
  return {
    data: encoded.data,
    width: encoded.info.width,
    height: encoded.info.height,
    format
  };
}
export {
  documentFromHtml,
  readDiagramFile,
  renderNativeImage
};
/**
 * @license Fish-head silhouettes adapted from Fishbone Studio, MIT.
 * Copyright (c) 2026 Fishbone Studio contributors. Full terms in LICENSE.
 * Standalone SVG keeps browser and native image exports on the same geometry.
 */

/*
UML Studio third-party notices. Dependency licenses and adapted source notices follow.
ELK.js source: https://github.com/kieler/elkjs

@resvg/resvg-js@2.6.2 — MPL-2.0
Source: https://www.npmjs.com/package/@resvg/resvg-js/v/2.6.2
Mozilla Public License Version 2.0
==================================

1. Definitions
--------------

1.1. "Contributor"
    means each individual or legal entity that creates, contributes to
    the creation of, or owns Covered Software.

1.2. "Contributor Version"
    means the combination of the Contributions of others (if any) used
    by a Contributor and that particular Contributor's Contribution.

1.3. "Contribution"
    means Covered Software of a particular Contributor.

1.4. "Covered Software"
    means Source Code Form to which the initial Contributor has attached
    the notice in Exhibit A, the Executable Form of such Source Code
    Form, and Modifications of such Source Code Form, in each case
    including portions thereof.

1.5. "Incompatible With Secondary Licenses"
    means

    (a) that the initial Contributor has attached the notice described
        in Exhibit B to the Covered Software; or

    (b) that the Covered Software was made available under the terms of
        version 1.1 or earlier of the License, but not also under the
        terms of a Secondary License.

1.6. "Executable Form"
    means any form of the work other than Source Code Form.

1.7. "Larger Work"
    means a work that combines Covered Software with other material, in
    a separate file or files, that is not Covered Software.

1.8. "License"
    means this document.

1.9. "Licensable"
    means having the right to grant, to the maximum extent possible,
    whether at the time of the initial grant or subsequently, any and
    all of the rights conveyed by this License.

1.10. "Modifications"
    means any of the following:

    (a) any file in Source Code Form that results from an addition to,
        deletion from, or modification of the contents of Covered
        Software; or

    (b) any new file in Source Code Form that contains any Covered
        Software.

1.11. "Patent Claims" of a Contributor
    means any patent claim(s), including without limitation, method,
    process, and apparatus claims, in any patent Licensable by such
    Contributor that would be infringed, but for the grant of the
    License, by the making, using, selling, offering for sale, having
    made, import, or transfer of either its Contributions or its
    Contributor Version.

1.12. "Secondary License"
    means either the GNU General Public License, Version 2.0, the GNU
    Lesser General Public License, Version 2.1, the GNU Affero General
    Public License, Version 3.0, or any later versions of those
    licenses.

1.13. "Source Code Form"
    means the form of the work preferred for making modifications.

1.14. "You" (or "Your")
    means an individual or a legal entity exercising rights under this
    License. For legal entities, "You" includes any entity that
    controls, is controlled by, or is under common control with You. For
    purposes of this definition, "control" means (a) the power, direct
    or indirect, to cause the direction or management of such entity,
    whether by contract or otherwise, or (b) ownership of more than
    fifty percent (50%) of the outstanding shares or beneficial
    ownership of such entity.

2. License Grants and Conditions
--------------------------------

2.1. Grants

Each Contributor hereby grants You a world-wide, royalty-free,
non-exclusive license:

(a) under intellectual property rights (other than patent or trademark)
    Licensable by such Contributor to use, reproduce, make available,
    modify, display, perform, distribute, and otherwise exploit its
    Contributions, either on an unmodified basis, with Modifications, or
    as part of a Larger Work; and

(b) under Patent Claims of such Contributor to make, use, sell, offer
    for sale, have made, import, and otherwise transfer either its
    Contributions or its Contributor Version.

2.2. Effective Date

The licenses granted in Section 2.1 with respect to any Contribution
become effective for each Contribution on the date the Contributor first
distributes such Contribution.

2.3. Limitations on Grant Scope

The licenses granted in this Section 2 are the only rights granted under
this License. No additional rights or licenses will be implied from the
distribution or licensing of Covered Software under this License.
Notwithstanding Section 2.1(b) above, no patent license is granted by a
Contributor:

(a) for any code that a Contributor has removed from Covered Software;
    or

(b) for infringements caused by: (i) Your and any other third party's
    modifications of Covered Software, or (ii) the combination of its
    Contributions with other software (except as part of its Contributor
    Version); or

(c) under Patent Claims infringed by Covered Software in the absence of
    its Contributions.

This License does not grant any rights in the trademarks, service marks,
or logos of any Contributor (except as may be necessary to comply with
the notice requirements in Section 3.4).

2.4. Subsequent Licenses

No Contributor makes additional grants as a result of Your choice to
distribute the Covered Software under a subsequent version of this
License (see Section 10.2) or under the terms of a Secondary License (if
permitted under the terms of Section 3.3).

2.5. Representation

Each Contributor represents that the Contributor believes its
Contributions are its original creation(s) or it has sufficient rights
to grant the rights to its Contributions conveyed by this License.

2.6. Fair Use

This License is not intended to limit any rights You have under
applicable copyright doctrines of fair use, fair dealing, or other
equivalents.

2.7. Conditions

Sections 3.1, 3.2, 3.3, and 3.4 are conditions of the licenses granted
in Section 2.1.

3. Responsibilities
-------------------

3.1. Distribution of Source Form

All distribution of Covered Software in Source Code Form, including any
Modifications that You create or to which You contribute, must be under
the terms of this License. You must inform recipients that the Source
Code Form of the Covered Software is governed by the terms of this
License, and how they can obtain a copy of this License. You may not
attempt to alter or restrict the recipients' rights in the Source Code
Form.

3.2. Distribution of Executable Form

If You distribute Covered Software in Executable Form then:

(a) such Covered Software must also be made available in Source Code
    Form, as described in Section 3.1, and You must inform recipients of
    the Executable Form how they can obtain a copy of such Source Code
    Form by reasonable means in a timely manner, at a charge no more
    than the cost of distribution to the recipient; and

(b) You may distribute such Executable Form under the terms of this
    License, or sublicense it under different terms, provided that the
    license for the Executable Form does not attempt to limit or alter
    the recipients' rights in the Source Code Form under this License.

3.3. Distribution of a Larger Work

You may create and distribute a Larger Work under terms of Your choice,
provided that You also comply with the requirements of this License for
the Covered Software. If the Larger Work is a combination of Covered
Software with a work governed by one or more Secondary Licenses, and the
Covered Software is not Incompatible With Secondary Licenses, this
License permits You to additionally distribute such Covered Software
under the terms of such Secondary License(s), so that the recipient of
the Larger Work may, at their option, further distribute the Covered
Software under the terms of either this License or such Secondary
License(s).

3.4. Notices

You may not remove or alter the substance of any license notices
(including copyright notices, patent notices, disclaimers of warranty,
or limitations of liability) contained within the Source Code Form of
the Covered Software, except that You may alter any license notices to
the extent required to remedy known factual inaccuracies.

3.5. Application of Additional Terms

You may choose to offer, and to charge a fee for, warranty, support,
indemnity or liability obligations to one or more recipients of Covered
Software. However, You may do so only on Your own behalf, and not on
behalf of any Contributor. You must make it absolutely clear that any
such warranty, support, indemnity, or liability obligation is offered by
You alone, and You hereby agree to indemnify every Contributor for any
liability incurred by such Contributor as a result of warranty, support,
indemnity or liability terms You offer. You may include additional
disclaimers of warranty and limitations of liability specific to any
jurisdiction.

4. Inability to Comply Due to Statute or Regulation
---------------------------------------------------

If it is impossible for You to comply with any of the terms of this
License with respect to some or all of the Covered Software due to
statute, judicial order, or regulation then You must: (a) comply with
the terms of this License to the maximum extent possible; and (b)
describe the limitations and the code they affect. Such description must
be placed in a text file included with all distributions of the Covered
Software under this License. Except to the extent prohibited by statute
or regulation, such description must be sufficiently detailed for a
recipient of ordinary skill to be able to understand it.

5. Termination
--------------

5.1. The rights granted under this License will terminate automatically
if You fail to comply with any of its terms. However, if You become
compliant, then the rights granted under this License from a particular
Contributor are reinstated (a) provisionally, unless and until such
Contributor explicitly and finally terminates Your grants, and (b) on an
ongoing basis, if such Contributor fails to notify You of the
non-compliance by some reasonable means prior to 60 days after You have
come back into compliance. Moreover, Your grants from a particular
Contributor are reinstated on an ongoing basis if such Contributor
notifies You of the non-compliance by some reasonable means, this is the
first time You have received notice of non-compliance with this License
from such Contributor, and You become compliant prior to 30 days after
Your receipt of the notice.

5.2. If You initiate litigation against any entity by asserting a patent
infringement claim (excluding declaratory judgment actions,
counter-claims, and cross-claims) alleging that a Contributor Version
directly or indirectly infringes any patent, then the rights granted to
You by any and all Contributors for the Covered Software under Section
2.1 of this License shall terminate.

5.3. In the event of termination under Sections 5.1 or 5.2 above, all
end user license agreements (excluding distributors and resellers) which
have been validly granted by You or Your distributors under this License
prior to termination shall survive termination.

************************************************************************
*                                                                      *
*  6. Disclaimer of Warranty                                           *
*  -------------------------                                           *
*                                                                      *
*  Covered Software is provided under this License on an "as is"       *
*  basis, without warranty of any kind, either expressed, implied, or  *
*  statutory, including, without limitation, warranties that the       *
*  Covered Software is free of defects, merchantable, fit for a        *
*  particular purpose or non-infringing. The entire risk as to the     *
*  quality and performance of the Covered Software is with You.        *
*  Should any Covered Software prove defective in any respect, You     *
*  (not any Contributor) assume the cost of any necessary servicing,   *
*  repair, or correction. This disclaimer of warranty constitutes an   *
*  essential part of this License. No use of any Covered Software is   *
*  authorized under this License except under this disclaimer.         *
*                                                                      *
************************************************************************

************************************************************************
*                                                                      *
*  7. Limitation of Liability                                          *
*  --------------------------                                          *
*                                                                      *
*  Under no circumstances and under no legal theory, whether tort      *
*  (including negligence), contract, or otherwise, shall any           *
*  Contributor, or anyone who distributes Covered Software as          *
*  permitted above, be liable to You for any direct, indirect,         *
*  special, incidental, or consequential damages of any character      *
*  including, without limitation, damages for lost profits, loss of    *
*  goodwill, work stoppage, computer failure or malfunction, or any    *
*  and all other commercial damages or losses, even if such party      *
*  shall have been informed of the possibility of such damages. This   *
*  limitation of liability shall not apply to liability for death or   *
*  personal injury resulting from such party's negligence to the       *
*  extent applicable law prohibits such limitation. Some               *
*  jurisdictions do not allow the exclusion or limitation of           *
*  incidental or consequential damages, so this exclusion and          *
*  limitation may not apply to You.                                    *
*                                                                      *
************************************************************************

8. Litigation
-------------

Any litigation relating to this License may be brought only in the
courts of a jurisdiction where the defendant maintains its principal
place of business and such litigation shall be governed by laws of that
jurisdiction, without reference to its conflict-of-law provisions.
Nothing in this Section shall prevent a party's ability to bring
cross-claims or counter-claims.

9. Miscellaneous
----------------

This License represents the complete agreement concerning the subject
matter hereof. If any provision of this License is held to be
unenforceable, such provision shall be reformed only to the extent
necessary to make it enforceable. Any law or regulation which provides
that the language of a contract shall be construed against the drafter
shall not be used to construe this License against a Contributor.

10. Versions of the License
---------------------------

10.1. New Versions

Mozilla Foundation is the license steward. Except as provided in Section
10.3, no one other than the license steward has the right to modify or
publish new versions of this License. Each version will be given a
distinguishing version number.

10.2. Effect of New Versions

You may distribute the Covered Software under the terms of the version
of the License under which You originally received the Covered Software,
or under the terms of any subsequent version published by the license
steward.

10.3. Modified Versions

If you create software not governed by this License, and you want to
create a new license for such software, you may create and use a
modified version of this License if you rename the license and remove
any references to the name of the license steward (except to note that
such modified license differs from this License).

10.4. Distributing Source Code Form that is Incompatible With Secondary
Licenses

If You choose to distribute Source Code Form that is Incompatible With
Secondary Licenses under the terms of this version of the License, the
notice described in Exhibit B of this License must be attached.

Exhibit A - Source Code Form License Notice
-------------------------------------------

  This Source Code Form is subject to the terms of the Mozilla Public
  License, v. 2.0. If a copy of the MPL was not distributed with this
  file, You can obtain one at http://mozilla.org/MPL/2.0/.

If it is not possible or desirable to put the notice in a particular
file, then You may include the notice in a location (such as a LICENSE
file in a relevant directory) where a recipient would be likely to look
for such a notice.

You may add additional accurate notices of copyright ownership.

Exhibit B - "Incompatible With Secondary Licenses" Notice
---------------------------------------------------------

  This Source Code Form is "Incompatible With Secondary Licenses", as
  defined by the Mozilla Public License, v. 2.0.

========================================================================

@xmldom/xmldom@0.9.12 — MIT
Source: https://www.npmjs.com/package/@xmldom/xmldom/v/0.9.12
Copyright 2019 - present Christopher J. Brody and other contributors, as listed in: https://github.com/xmldom/xmldom/graphs/contributors
Copyright 2012 - 2017 @jindw <jindw@xidea.org> and other contributors, as listed in: https://github.com/jindw/xmldom/graphs/contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

ajv@8.20.0 — MIT
Source: https://www.npmjs.com/package/ajv/v/8.20.0
The MIT License (MIT)

Copyright (c) 2015-2021 Evgeny Poberezkin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.



========================================================================

fast-deep-equal@3.1.3 — MIT
Source: https://www.npmjs.com/package/fast-deep-equal/v/3.1.3
MIT License

Copyright (c) 2017 Evgeny Poberezkin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


========================================================================

fast-uri@3.1.8 — BSD-3-Clause
Source: https://www.npmjs.com/package/fast-uri/v/3.1.8
Copyright (c) 2011-2021, Gary Court until https://github.com/garycourt/uri-js/commit/a1acf730b4bba3f1097c9f52e7d9d3aba8cdcaae
Copyright (c) 2021-present The Fastify team <https://github.com/fastify/fastify#team>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:
    * Redistributions of source code must retain the above copyright
      notice, this list of conditions and the following disclaimer.
    * Redistributions in binary form must reproduce the above copyright
      notice, this list of conditions and the following disclaimer in the
      documentation and/or other materials provided with the distribution.
    * The names of any contributors may not be used to endorse or promote
      products derived from this software without specific prior written
      permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDERS AND CONTRIBUTORS BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

                                  *   *   *

The complete list of contributors can be found at:
- https://github.com/garycourt/uri-js/graphs/contributors

========================================================================

json-schema-traverse@1.0.0 — MIT
Source: https://www.npmjs.com/package/json-schema-traverse/v/1.0.0
MIT License

Copyright (c) 2017 Evgeny Poberezkin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


========================================================================

require-from-string@2.0.2 — MIT
Source: https://www.npmjs.com/package/require-from-string/v/2.0.2
The MIT License (MIT)

Copyright (c) Vsevolod Strukchinsky <floatdrop@gmail.com> (github.com/floatdrop)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

elkjs@0.10.2 — EPL-2.0
Source: https://www.npmjs.com/package/elkjs/v/0.10.2
# Eclipse Public License - v 2.0

THE ACCOMPANYING PROGRAM IS PROVIDED UNDER THE TERMS OF THIS ECLIPSE
PUBLIC LICENSE (“AGREEMENT”). ANY USE, REPRODUCTION OR DISTRIBUTION OF
THE PROGRAM CONSTITUTES RECIPIENT'S ACCEPTANCE OF THIS AGREEMENT.

## 1. DEFINITIONS

“Contribution” means:

-   a\) in the case of the initial Contributor, the initial content
    Distributed under this Agreement, and
-   b\) in the case of each subsequent Contributor:
    -   i\) changes to the Program, and
    -   ii\) additions to the Program;

    where such changes and/or additions to the Program originate from
    and are Distributed by that particular Contributor. A Contribution
    “originates” from a Contributor if it was added to the Program by
    such Contributor itself or anyone acting on such Contributor's
    behalf. Contributions do not include changes or additions to the
    Program that are not Modified Works.

“Contributor” means any person or entity that Distributes the Program.

“Licensed Patents” mean patent claims licensable by a Contributor which
are necessarily infringed by the use or sale of its Contribution alone
or when combined with the Program.

“Program” means the Contributions Distributed in accordance with this
Agreement.

“Recipient” means anyone who receives the Program under this Agreement
or any Secondary License (as applicable), including Contributors.

“Derivative Works” shall mean any work, whether in Source Code or other
form, that is based on (or derived from) the Program and for which the
editorial revisions, annotations, elaborations, or other modifications
represent, as a whole, an original work of authorship.

“Modified Works” shall mean any work in Source Code or other form that
results from an addition to, deletion from, or modification of the
contents of the Program, including, for purposes of clarity any new file
in Source Code form that contains any contents of the Program. Modified
Works shall not include works that contain only declarations,
interfaces, types, classes, structures, or files of the Program solely
in each case in order to link to, bind by name, or subclass the Program
or Modified Works thereof.

“Distribute” means the acts of a) distributing or b) making available in
any manner that enables the transfer of a copy.

“Source Code” means the form of a Program preferred for making
modifications, including but not limited to software source code,
documentation source, and configuration files.

“Secondary License” means either the GNU General Public License, Version
2.0, or any later versions of that license, including any exceptions or
additional permissions as identified by the initial Contributor.

## 2. GRANT OF RIGHTS

-   a\) Subject to the terms of this Agreement, each Contributor hereby
    grants Recipient a non-exclusive, worldwide, royalty-free copyright
    license to reproduce, prepare Derivative Works of, publicly display,
    publicly perform, Distribute and sublicense the Contribution of such
    Contributor, if any, and such Derivative Works.
-   b\) Subject to the terms of this Agreement, each Contributor hereby
    grants Recipient a non-exclusive, worldwide, royalty-free patent license
    under Licensed Patents to make, use, sell, offer to sell, import and
    otherwise transfer the Contribution of such Contributor, if any, in
    Source Code or other form. This patent license shall apply to the
    combination of the Contribution and the Program if, at the time the
    Contribution is added by the Contributor, such addition of the
    Contribution causes such combination to be covered by the
    Licensed Patents. The patent license shall not apply to any other
    combinations which include the Contribution. No hardware per se is
    licensed hereunder.
-   c\) Recipient understands that although each Contributor grants the
    licenses to its Contributions set forth herein, no assurances are
    provided by any Contributor that the Program does not infringe the
    patent or other intellectual property rights of any other entity. Each
    Contributor disclaims any liability to Recipient for claims brought by
    any other entity based on infringement of intellectual property rights
    or otherwise. As a condition to exercising the rights and licenses
    granted hereunder, each Recipient hereby assumes sole responsibility to
    secure any other intellectual property rights needed, if any. For
    example, if a third party patent license is required to allow Recipient
    to Distribute the Program, it is Recipient's responsibility to acquire
    that license before distributing the Program.
-   d\) Each Contributor represents that to its knowledge it has sufficient
    copyright rights in its Contribution, if any, to grant the copyright
    license set forth in this Agreement.
-   e\) Notwithstanding the terms of any Secondary License, no Contributor
    makes additional grants to any Recipient (other than those set forth in
    this Agreement) as a result of such Recipient's receipt of the Program
    under the terms of a Secondary License (if permitted under the terms of
    Section 3).

## 3. REQUIREMENTS

3.1 If a Contributor Distributes the Program in any form, then:

-   a\) the Program must also be made available as Source Code, in accordance
    with section 3.2, and the Contributor must accompany the Program with a
    statement that the Source Code for the Program is available under this
    Agreement, and informs Recipients how to obtain it in a reasonable
    manner on or through a medium customarily used for software exchange;
    and
-   b\) the Contributor may Distribute the Program under a license different
    than this Agreement, provided that such license:
    -   i\) effectively disclaims on behalf of all other Contributors all
        warranties and conditions, express and implied, including warranties or
        conditions of title and non-infringement, and implied warranties or
        conditions of merchantability and fitness for a particular purpose;
    -   ii\) effectively excludes on behalf of all other Contributors all
        liability for damages, including direct, indirect, special, incidental
        and consequential damages, such as lost profits;
    -   iii\) does not attempt to limit or alter the recipients' rights in the
        Source Code under section 3.2; and
    -   iv\) requires any subsequent distribution of the Program by any party to
        be under a license that satisfies the requirements of this section 3.

3.2 When the Program is Distributed as Source Code:

-   a\) it must be made available under this Agreement, or if the Program (i)
    is combined with other material in a separate file or files made
    available under a Secondary License, and (ii) the initial Contributor
    attached to the Source Code the notice described in Exhibit A of this
    Agreement, then the Program may be made available under the terms of
    such Secondary Licenses, and
-   b\) a copy of this Agreement must be included with each copy of
    the Program.

3.3 Contributors may not remove or alter any copyright, patent,
trademark, attribution notices, disclaimers of warranty, or limitations
of liability (‘notices’) contained within the Program from any copy of
the Program which they Distribute, provided that Contributors may add
their own appropriate notices.

## 4. COMMERCIAL DISTRIBUTION

Commercial distributors of software may accept certain responsibilities
with respect to end users, business partners and the like. While this
license is intended to facilitate the commercial use of the Program, the
Contributor who includes the Program in a commercial product offering
should do so in a manner which does not create potential liability for
other Contributors. Therefore, if a Contributor includes the Program in
a commercial product offering, such Contributor (“Commercial
Contributor”) hereby agrees to defend and indemnify every other
Contributor (“Indemnified Contributor”) against any losses, damages and
costs (collectively “Losses”) arising from claims, lawsuits and other
legal actions brought by a third party against the Indemnified
Contributor to the extent caused by the acts or omissions of such
Commercial Contributor in connection with its distribution of the
Program in a commercial product offering. The obligations in this
section do not apply to any claims or Losses relating to any actual or
alleged intellectual property infringement. In order to qualify, an
Indemnified Contributor must: a) promptly notify the Commercial
Contributor in writing of such claim, and b) allow the Commercial
Contributor to control, and cooperate with the Commercial Contributor
in, the defense and any related settlement negotiations. The Indemnified
Contributor may participate in any such claim at its own expense.

For example, a Contributor might include the Program in a commercial
product offering, Product X. That Contributor is then a Commercial
Contributor. If that Commercial Contributor then makes performance
claims, or offers warranties related to Product X, those performance
claims and warranties are such Commercial Contributor's responsibility
alone. Under this section, the Commercial Contributor would have to
defend claims against the other Contributors related to those
performance claims and warranties, and if a court requires any other
Contributor to pay any damages as a result, the Commercial Contributor
must pay those damages.

## 5. NO WARRANTY {#warranty}

EXCEPT AS EXPRESSLY SET FORTH IN THIS AGREEMENT, AND TO THE EXTENT
PERMITTED BY APPLICABLE LAW, THE PROGRAM IS PROVIDED ON AN “AS IS”
BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, EITHER EXPRESS OR
IMPLIED INCLUDING, WITHOUT LIMITATION, ANY WARRANTIES OR CONDITIONS OF
TITLE, NON-INFRINGEMENT, MERCHANTABILITY OR FITNESS FOR A PARTICULAR
PURPOSE. Each Recipient is solely responsible for determining the
appropriateness of using and distributing the Program and assumes all
risks associated with its exercise of rights under this Agreement,
including but not limited to the risks and costs of program errors,
compliance with applicable laws, damage to or loss of data, programs or
equipment, and unavailability or interruption of operations.

## 6. DISCLAIMER OF LIABILITY {#disclaimer}

EXCEPT AS EXPRESSLY SET FORTH IN THIS AGREEMENT, AND TO THE EXTENT
PERMITTED BY APPLICABLE LAW, NEITHER RECIPIENT NOR ANY CONTRIBUTORS
SHALL HAVE ANY LIABILITY FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING WITHOUT LIMITATION LOST
PROFITS), HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OR DISTRIBUTION OF THE PROGRAM OR THE
EXERCISE OF ANY RIGHTS GRANTED HEREUNDER, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGES.

## 7. GENERAL

If any provision of this Agreement is invalid or unenforceable under
applicable law, it shall not affect the validity or enforceability of
the remainder of the terms of this Agreement, and without further action
by the parties hereto, such provision shall be reformed to the minimum
extent necessary to make such provision valid and enforceable.

If Recipient institutes patent litigation against any entity (including
a cross-claim or counterclaim in a lawsuit) alleging that the Program
itself (excluding combinations of the Program with other software or
hardware) infringes such Recipient's patent(s), then such Recipient's
rights granted under Section 2(b) shall terminate as of the date such
litigation is filed.

All Recipient's rights under this Agreement shall terminate if it fails
to comply with any of the material terms or conditions of this Agreement
and does not cure such failure in a reasonable period of time after
becoming aware of such noncompliance. If all Recipient's rights under
this Agreement terminate, Recipient agrees to cease use and distribution
of the Program as soon as reasonably practicable. However, Recipient's
obligations under this Agreement and any licenses granted by Recipient
relating to the Program shall continue and survive.

Everyone is permitted to copy and distribute copies of this Agreement,
but in order to avoid inconsistency the Agreement is copyrighted and may
only be modified in the following manner. The Agreement Steward reserves
the right to publish new versions (including revisions) of this
Agreement from time to time. No one other than the Agreement Steward has
the right to modify this Agreement. The Eclipse Foundation is the
initial Agreement Steward. The Eclipse Foundation may assign the
responsibility to serve as the Agreement Steward to a suitable separate
entity. Each new version of the Agreement will be given a distinguishing
version number. The Program (including Contributions) may always be
Distributed subject to the version of the Agreement under which it was
received. In addition, after a new version of the Agreement is
published, Contributor may elect to Distribute the Program (including
its Contributions) under the new version.

Except as expressly stated in Sections 2(a) and 2(b) above, Recipient
receives no rights or licenses to the intellectual property of any
Contributor under this Agreement, whether expressly, by implication,
estoppel or otherwise. All rights in the Program not expressly granted
under this Agreement are reserved. Nothing in this Agreement is intended
to be enforceable by any entity that is not a Contributor or Recipient.
No third-party beneficiary rights are created under this Agreement.

## Exhibit A – Form of Secondary Licenses Notice {#exhibit-a}

“This Source Code may also be made available under the following
Secondary Licenses when the conditions for such availability set forth
in the Eclipse Public License, v. 2.0 are satisfied: {name license(s),
version(s), and exceptions or additional permissions here}.”

> Simply including a copy of this Agreement, including this Exhibit A is
> not sufficient to license the Source Code under Secondary Licenses.
>
> If it is not possible or desirable to put the notice in a particular
> file, then You may include the notice in a location (such as a LICENSE
> file in a relevant directory) where a recipient would be likely to
> look for such a notice.
>
> You may add additional accurate notices of copyright ownership.


========================================================================

parse5@8.0.1 — MIT
Source: https://www.npmjs.com/package/parse5/v/8.0.1
Copyright (c) 2013-2019 Ivan Nikulin (ifaaan@gmail.com, https://github.com/inikulin)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

entities@8.1.0 — BSD-2-Clause
Source: https://www.npmjs.com/package/entities/v/8.1.0
Copyright (c) Felix Böhm
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

THIS IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS,
EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.


========================================================================

sharp@0.35.5 — Apache-2.0
Source: https://www.npmjs.com/package/sharp/v/0.35.5
Apache License
Version 2.0, January 2004
http://www.apache.org/licenses/

TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

1. Definitions.

"License" shall mean the terms and conditions for use, reproduction, and
distribution as defined by Sections 1 through 9 of this document.

"Licensor" shall mean the copyright owner or entity authorized by the copyright
owner that is granting the License.

"Legal Entity" shall mean the union of the acting entity and all other entities
that control, are controlled by, or are under common control with that entity.
For the purposes of this definition, "control" means (i) the power, direct or
indirect, to cause the direction or management of such entity, whether by
contract or otherwise, or (ii) ownership of fifty percent (50%) or more of the
outstanding shares, or (iii) beneficial ownership of such entity.

"You" (or "Your") shall mean an individual or Legal Entity exercising
permissions granted by this License.

"Source" form shall mean the preferred form for making modifications, including
but not limited to software source code, documentation source, and configuration
files.

"Object" form shall mean any form resulting from mechanical transformation or
translation of a Source form, including but not limited to compiled object code,
generated documentation, and conversions to other media types.

"Work" shall mean the work of authorship, whether in Source or Object form, made
available under the License, as indicated by a copyright notice that is included
in or attached to the work (an example is provided in the Appendix below).

"Derivative Works" shall mean any work, whether in Source or Object form, that
is based on (or derived from) the Work and for which the editorial revisions,
annotations, elaborations, or other modifications represent, as a whole, an
original work of authorship. For the purposes of this License, Derivative Works
shall not include works that remain separable from, or merely link (or bind by
name) to the interfaces of, the Work and Derivative Works thereof.

"Contribution" shall mean any work of authorship, including the original version
of the Work and any modifications or additions to that Work or Derivative Works
thereof, that is intentionally submitted to Licensor for inclusion in the Work
by the copyright owner or by an individual or Legal Entity authorized to submit
on behalf of the copyright owner. For the purposes of this definition,
"submitted" means any form of electronic, verbal, or written communication sent
to the Licensor or its representatives, including but not limited to
communication on electronic mailing lists, source code control systems, and
issue tracking systems that are managed by, or on behalf of, the Licensor for
the purpose of discussing and improving the Work, but excluding communication
that is conspicuously marked or otherwise designated in writing by the copyright
owner as "Not a Contribution."

"Contributor" shall mean Licensor and any individual or Legal Entity on behalf
of whom a Contribution has been received by Licensor and subsequently
incorporated within the Work.

2. Grant of Copyright License.

Subject to the terms and conditions of this License, each Contributor hereby
grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free,
irrevocable copyright license to reproduce, prepare Derivative Works of,
publicly display, publicly perform, sublicense, and distribute the Work and such
Derivative Works in Source or Object form.

3. Grant of Patent License.

Subject to the terms and conditions of this License, each Contributor hereby
grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free,
irrevocable (except as stated in this section) patent license to make, have
made, use, offer to sell, sell, import, and otherwise transfer the Work, where
such license applies only to those patent claims licensable by such Contributor
that are necessarily infringed by their Contribution(s) alone or by combination
of their Contribution(s) with the Work to which such Contribution(s) was
submitted. If You institute patent litigation against any entity (including a
cross-claim or counterclaim in a lawsuit) alleging that the Work or a
Contribution incorporated within the Work constitutes direct or contributory
patent infringement, then any patent licenses granted to You under this License
for that Work shall terminate as of the date such litigation is filed.

4. Redistribution.

You may reproduce and distribute copies of the Work or Derivative Works thereof
in any medium, with or without modifications, and in Source or Object form,
provided that You meet the following conditions:

You must give any other recipients of the Work or Derivative Works a copy of
this License; and
You must cause any modified files to carry prominent notices stating that You
changed the files; and
You must retain, in the Source form of any Derivative Works that You distribute,
all copyright, patent, trademark, and attribution notices from the Source form
of the Work, excluding those notices that do not pertain to any part of the
Derivative Works; and
If the Work includes a "NOTICE" text file as part of its distribution, then any
Derivative Works that You distribute must include a readable copy of the
attribution notices contained within such NOTICE file, excluding those notices
that do not pertain to any part of the Derivative Works, in at least one of the
following places: within a NOTICE text file distributed as part of the
Derivative Works; within the Source form or documentation, if provided along
with the Derivative Works; or, within a display generated by the Derivative
Works, if and wherever such third-party notices normally appear. The contents of
the NOTICE file are for informational purposes only and do not modify the
License. You may add Your own attribution notices within Derivative Works that
You distribute, alongside or as an addendum to the NOTICE text from the Work,
provided that such additional attribution notices cannot be construed as
modifying the License.
You may add Your own copyright statement to Your modifications and may provide
additional or different license terms and conditions for use, reproduction, or
distribution of Your modifications, or for any such Derivative Works as a whole,
provided Your use, reproduction, and distribution of the Work otherwise complies
with the conditions stated in this License.

5. Submission of Contributions.

Unless You explicitly state otherwise, any Contribution intentionally submitted
for inclusion in the Work by You to the Licensor shall be under the terms and
conditions of this License, without any additional terms or conditions.
Notwithstanding the above, nothing herein shall supersede or modify the terms of
any separate license agreement you may have executed with Licensor regarding
such Contributions.

6. Trademarks.

This License does not grant permission to use the trade names, trademarks,
service marks, or product names of the Licensor, except as required for
reasonable and customary use in describing the origin of the Work and
reproducing the content of the NOTICE file.

7. Disclaimer of Warranty.

Unless required by applicable law or agreed to in writing, Licensor provides the
Work (and each Contributor provides its Contributions) on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied,
including, without limitation, any warranties or conditions of TITLE,
NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A PARTICULAR PURPOSE. You are
solely responsible for determining the appropriateness of using or
redistributing the Work and assume any risks associated with Your exercise of
permissions under this License.

8. Limitation of Liability.

In no event and under no legal theory, whether in tort (including negligence),
contract, or otherwise, unless required by applicable law (such as deliberate
and grossly negligent acts) or agreed to in writing, shall any Contributor be
liable to You for damages, including any direct, indirect, special, incidental,
or consequential damages of any character arising as a result of this License or
out of the use or inability to use the Work (including but not limited to
damages for loss of goodwill, work stoppage, computer failure or malfunction, or
any and all other commercial damages or losses), even if such Contributor has
been advised of the possibility of such damages.

9. Accepting Warranty or Additional Liability.

While redistributing the Work or Derivative Works thereof, You may choose to
offer, and charge a fee for, acceptance of support, warranty, indemnity, or
other liability obligations and/or rights consistent with this License. However,
in accepting such obligations, You may act only on Your own behalf and on Your
sole responsibility, not on behalf of any other Contributor, and only if You
agree to indemnify, defend, and hold each Contributor harmless for any liability
incurred by, or claims asserted against, such Contributor by reason of your
accepting any such warranty or additional liability.

END OF TERMS AND CONDITIONS

APPENDIX: How to apply the Apache License to your work

To apply the Apache License to your work, attach the following boilerplate
notice, with the fields enclosed by brackets "[]" replaced with your own
identifying information. (Don't include the brackets!) The text should be
enclosed in the appropriate comment syntax for the file format. We also
recommend that a file or class name and description of purpose be included on
the same "printed page" as the copyright notice for easier identification within
third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

     http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.


========================================================================

@img/colour@1.1.0 — MIT
Source: https://www.npmjs.com/package/@img/colour/v/1.1.0
# Licensing

## color

Copyright (c) 2012 Heather Arthur

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## color-convert

Copyright (c) 2011-2016 Heather Arthur <fayearthur@gmail.com>.
Copyright (c) 2016-2021 Josh Junon <josh@junon.me>.

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## color-string

Copyright (c) 2011 Heather Arthur <fayearthur@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## color-name

The MIT License (MIT)
Copyright (c) 2015 Dmitry Ivanov

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

detect-libc@2.1.2 — Apache-2.0
Source: https://www.npmjs.com/package/detect-libc/v/2.1.2
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "{}"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright {yyyy} {name of copyright owner}

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.


========================================================================

semver@7.8.5 — ISC
Source: https://www.npmjs.com/package/semver/v/7.8.5
The ISC License

Copyright (c) Isaac Z. Schlueter and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR
IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.


========================================================================

vue@3.5.44 — MIT
Source: https://www.npmjs.com/package/vue/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

@vue/compiler-dom@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/compiler-dom/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

@vue/compiler-core@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/compiler-core/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

@babel/parser@7.29.9 — MIT
Source: https://www.npmjs.com/package/@babel/parser/v/7.29.9
Copyright (C) 2012-2014 by various contributors (see AUTHORS)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

@babel/types@7.29.8 — MIT
Source: https://www.npmjs.com/package/@babel/types/v/7.29.8
MIT License

Copyright (c) 2014-present Sebastian McKenzie and other contributors

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

@babel/helper-string-parser@7.29.7 — MIT
Source: https://www.npmjs.com/package/@babel/helper-string-parser/v/7.29.7
MIT License

Copyright (c) 2014-present Sebastian McKenzie and other contributors

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

@babel/helper-validator-identifier@7.29.7 — MIT
Source: https://www.npmjs.com/package/@babel/helper-validator-identifier/v/7.29.7
MIT License

Copyright (c) 2014-present Sebastian McKenzie and other contributors

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

@vue/shared@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/shared/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

entities@7.0.1 — BSD-2-Clause
Source: https://www.npmjs.com/package/entities/v/7.0.1
Copyright (c) Felix Böhm
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

THIS IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS,
EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.


========================================================================

estree-walker@2.0.2 — MIT
Source: https://www.npmjs.com/package/estree-walker/v/2.0.2
Copyright (c) 2015-20 [these people](https://github.com/Rich-Harris/estree-walker/graphs/contributors)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

========================================================================

source-map-js@1.2.2 — BSD-3-Clause
Source: https://www.npmjs.com/package/source-map-js/v/1.2.2

Copyright (c) 2009-2011, Mozilla Foundation and contributors
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the names of the Mozilla Foundation nor the names of project
  contributors may be used to endorse or promote products derived from this
  software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.


========================================================================

@vue/compiler-sfc@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/compiler-sfc/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

@vue/compiler-ssr@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/compiler-ssr/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

magic-string@0.30.21 — MIT
Source: https://www.npmjs.com/package/magic-string/v/0.30.21
Copyright 2018 Rich Harris

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

@jridgewell/sourcemap-codec@1.6.0 — MIT
Source: https://www.npmjs.com/package/@jridgewell/sourcemap-codec/v/1.6.0
Copyright 2024 Justin Ridgewell <justin@ridgewell.name>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


========================================================================

postcss@8.5.30 — MIT
Source: https://www.npmjs.com/package/postcss/v/8.5.30
The MIT License (MIT)

Copyright 2013 Andrey Sitnik <andrey@sitnik.es>

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

nanoid@3.3.20 — MIT
Source: https://www.npmjs.com/package/nanoid/v/3.3.20
The MIT License (MIT)

Copyright 2017 Andrey Sitnik <andrey@sitnik.ru>

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


========================================================================

picocolors@1.1.1 — ISC
Source: https://www.npmjs.com/package/picocolors/v/1.1.1
ISC License

Copyright (c) 2021-2024 Oleksii Raspopov, Kostiantyn Denysov, Anton Verinov

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.


========================================================================

@vue/runtime-dom@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/runtime-dom/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

@vue/reactivity@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/reactivity/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

@vue/runtime-core@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/runtime-core/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

csstype@3.2.3 — MIT
Source: https://www.npmjs.com/package/csstype/v/3.2.3
Copyright (c) 2017-2018 Fredrik Nicol

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


========================================================================

@vue/server-renderer@3.5.44 — MIT
Source: https://www.npmjs.com/package/@vue/server-renderer/v/3.5.44
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


========================================================================

Fish-head silhouettes and proportions adapted from Fishbone Studio.
Source files: packages/vue/src/appearance.ts and packages/vue/src/paint.ts

MIT License

Copyright (c) 2026 Fishbone Studio contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
