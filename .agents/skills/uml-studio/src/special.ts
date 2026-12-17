import type {
  DiagramSpec,
  Theme,
  RenderedDiagram,
  Message,
  FishboneCause,
  FishboneHeadStyle,
} from "./types";
import { esc, text, frame } from "./svg";
import { resolveLayout } from "./themes";
import { contrastText, gradientDefs, luminance, mix, notePaint, paintFor, paletteOf, regionPaint } from "./palette";
import { emphasis, isYunlong, yunlong, yunlongSequenceGradient } from "./yunlong";

/** Positions stay in renderer coordinates; the outer frame only expands to keep edits visible. */
class SpecialPositions {
  minX = 0; minY = 0; maxX = 0; maxY = 0;
  /** Offset from each element's anchor (x, y) to its visual centre. */
  private centers = new Map<string, { ox: number; oy: number }>();
  private readonly adjusted: boolean;
  constructor(private spec: DiagramSpec) {
    const adjustments = spec.layout?.adjustments;
    this.adjusted = !!(Object.keys(adjustments?.elements ?? {}).length || Object.keys(adjustments?.edges ?? {}).length);
  }
  /** `ox/oy` lead from the anchor to the element's visual centre, which `{cx, cy}` pins. */
  at(key: string, x: number, y: number, ox = 0, oy = 0) {
    this.centers.set(key, { ox, oy });
    const adjustment = this.spec.layout?.adjustments?.elements?.[key];
    let nx = x, ny = y;
    if (adjustment && 'cx' in adjustment) { nx = adjustment.cx - ox; ny = adjustment.cy - oy; }
    else if (adjustment && 'x' in adjustment) { nx = adjustment.x; ny = adjustment.y; }
    else if (adjustment) { nx = x + adjustment.dx; ny = y + adjustment.dy; }
    return { x: nx, y: ny, dx: nx - x, dy: ny - y };
  }
  attrs(key: string, x: number, y: number): string {
    const base = `data-adjustment-key="${esc(key)}" data-layout-x="${x}" data-layout-y="${y}"`;
    // Unadjusted diagrams keep their historical byte-for-byte output.
    if (!this.adjusted) return base;
    const center = this.centers.get(key) ?? { ox: 0, oy: 0 };
    const adjustment = this.spec.layout?.adjustments?.elements?.[key];
    const pinned = !!adjustment && ('cx' in adjustment || 'x' in adjustment);
    const round = (value: number) => String(Math.round(value * 1000) / 1000);
    return `${base} data-layout-cx="${round(x + center.ox)}" data-layout-cy="${round(y + center.oy)}"${pinned ? ' data-pinned="true"' : ''}`;
  }
  include(x: number, y: number, width: number, height: number): void {
    this.minX = Math.min(this.minX, x - 16); this.minY = Math.min(this.minY, y - 16);
    this.maxX = Math.max(this.maxX, x + width + 16); this.maxY = Math.max(this.maxY, y + height + 16);
  }
  finish(theme: Theme, width: number, height: number, body: string): RenderedDiagram {
    return frame(this.spec, theme, Math.max(width, this.maxX) - this.minX, Math.max(height, this.maxY) - this.minY,
      `<g data-layout-root="" transform="translate(${-this.minX} ${-this.minY})">${body}</g>`);
  }
}

// Character-aware sizing keeps CJK labels legible without requiring browser font metrics.
function measure(value: string, size: number): number {
  return Array.from(value).reduce(
    (width, char) =>
      width +
      (/[^\u0000-\u00ff]/.test(char) ? 1 : /[MW@%]/.test(char) ? 0.9 : 0.58) *
        size,
    0,
  );
}
/** Punctuation that must never begin a wrapped line; it hangs on the previous one instead. */
const wrapClosing = new Set(Array.from(")）]】}｝>》」』,，.。、;；:：!！?？"));
/** Latin / digit / symbol runs stay whole; CJK and full-width punctuation break per character. */
function wrapTokens(paragraph: string): string[] {
  const tokens: string[] = [];
  let word = "";
  for (const char of paragraph) {
    if (/\s/.test(char)) {
      if (word) {
        tokens.push(word);
        word = "";
      }
      if (tokens.length && /^\s+$/.test(tokens[tokens.length - 1]!)) tokens[tokens.length - 1] += char;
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
function wrap(value: string, width: number, size: number): string[] {
  const result: string[] = [];
  for (const paragraph of value.split("\n")) {
    let line = "";
    let pending = "";
    const push = (): void => {
      result.push(line);
      line = "";
    };
    for (const token of wrapTokens(paragraph)) {
      if (/^\s+$/.test(token)) {
        if (line) pending = token;
        continue;
      }
      if (measure(line + pending + token, size) <= width) {
        line += pending + token;
        pending = "";
        continue;
      }
      if (line && wrapClosing.has(token)) {
        line += pending + token;
        pending = "";
        continue;
      }
      if (line) push();
      pending = "";
      if (measure(token, size) <= width) {
        line = token;
        continue;
      }
      // A single token wider than the line breaks per character; closing punctuation still hangs.
      for (const char of token) {
        if (line && measure(line + char, size) > width && !wrapClosing.has(char)) push();
        line += char;
      }
    }
    push();
  }
  return result;
}
function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width: number,
  dashed = false,
  dash = "6 5",
): string {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${esc(color)}" stroke-width="${width}"${dashed ? ` stroke-dasharray="${dash}"` : ""}/>`;
}
function heading(
  spec: DiagramSpec,
  theme: Theme,
  width: number,
  eyebrow: string,
): { svg: string; bottom: number } {
  if (spec.layout?.showTitle !== true) return { svg: "", bottom: 24 };
  const titleSize = theme.fontSize + 10;
  const title = wrap(spec.title, width - 80, titleSize);
  const subtitle = spec.description
    ? wrap(spec.description, width - 80, theme.fontSize)
    : [];
  const titleY = 66;
  const descriptionY = titleY + title.length * titleSize * 1.4 + 5;
  return {
    svg:
      text(40, 30, eyebrow, theme, {
        anchor: "start",
        size: 11,
        fill: theme.muted,
        weight: 700,
      }) +
      text(40, titleY, title.join("\n"), theme, {
        anchor: "start",
        size: titleSize,
        weight: 700,
      }) +
      (subtitle.length
        ? text(40, descriptionY, subtitle.join("\n"), theme, {
            anchor: "start",
            fill: theme.muted,
          })
        : ""),
    bottom:
      (subtitle.length
        ? descriptionY + subtitle.length * theme.fontSize * 1.4
        : titleY + title.length * titleSize * 1.4) + 30,
  };
}

/** Time-ordered UML interactions, including lifetime and nested activation semantics. */
export function renderSequence(
  spec: DiagramSpec,
  theme: Theme,
): RenderedDiagram {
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
  const numbered = (value: number): string => (yl ? `${value}: ` : `${value}. `);
  const isEvent = (m: Message): boolean => m.kind === "note" || m.kind === "divider";
  const size = theme.fontSize;
  const leading = size * 1.4;
  const darkBackground = luminance(theme.background === "transparent" ? theme.surface : theme.background) < 0.2;
  const symbolic = new Set(["actor", "boundary", "control", "entity"]);
  const maxLineWidth = (label: string, fontSize = size): number =>
    Math.max(...label.split("\n").map((value) => measure(value, fontSize)));
  const participantWidth = Math.max(136, theme.nodeWidth,
    ...participants.map((p) => Math.min(280, measure(p.label, size) + 36)));
  const legacyBoxHeight = Math.max(54, size * 2.8, ...participants.map((p) =>
    wrap(p.label, participantWidth - 24, size).length * leading + (symbolic.has(p.kind ?? "") ? 76 : 26)));
  const heads = new Map(participants.map((p) => {
    const symbol = symbolic.has(p.kind ?? "");
    const stackOffset = p.kind === "collections" && yl ? 6 : 0;
    const cap = p.kind === "database" && yl ? 7 : 8;
    const minWidth = symbol ? 76 : p.kind === "database" ? 120 : yunlong.seq.width;
    const inset = p.kind === "queue" ? 40 : 26;
    const width = yl ? Math.max(minWidth, Math.min(280, Math.ceil(maxLineWidth(p.label) + inset))) : participantWidth;
    const lines = wrap(p.label, width - (yl ? inset : 20), size);
    const extraLines = (lines.length - 1) * leading;
    // `text` takes an alphabetic baseline, not a box center. Keep a visible top inset and
    // clear the cylinder's upper rim; symbolic names use the same baseline as rectangles.
    const baseline = (p.kind === "database" ? Math.max(24, Math.ceil(cap * 2 + size * 0.9 + 3))
      : Math.max(24, Math.ceil(size * 0.9 + 11))) + stackOffset;
    const iconTop = baseline + extraLines + Math.max(6, size * 0.4);
    const iconHeight = p.kind === "actor" ? 42 : p.kind === "entity" ? 32 : 28;
    const height = !yl ? legacyBoxHeight : symbol ? iconTop + iconHeight + 3
      : Math.max(yunlong.seq.height + stackOffset, baseline + size * 0.32 + 14) + extraLines;
    const portY = yl && symbol ? iconTop + (p.kind === "actor" ? 7 : 14) : height / 2;
    const halfPort = !yl || !symbol ? width / 2 : p.kind === "actor" ? 7 : 14;
    return [p.id, { width, height, lines, baseline, iconTop, portY, halfPort, stackOffset, cap }] as const;
  }));
  const baseGap = spec.layout?.regionGap ?? 84;
  const messageGap = yl ? Math.max(12, Math.round((spec.layout?.elementGap ?? 56) * 0.34))
    : Math.max(24, Math.round((spec.layout?.elementGap ?? 56) * 0.72));
  const labelGap = yl ? 7 : 12;
  const dashPattern = yl ? "4 3" : "6 4";
  const selfLoop = 20;
  const participantIndex = new Map(participants.map((p, i) => [p.id, i]));
  const createAt = new Map<string, number>();
  const destroyAt = new Map<string, number>();
  let number = 0;
  const labels = messages.map((m, i) => {
    if (m.kind === "create" && !createAt.has(m.to)) createAt.set(m.to, i);
    if (m.kind === "destroy" && !destroyAt.has(m.to)) destroyAt.set(m.to, i);
    if (isEvent(m)) return m.label;
    number++;
    return `${autonumber ? numbered(number) : ""}${m.label}${m.kind === "create" ? " «create»" : m.kind === "destroy" ? " «destroy»" : ""}`;
  });
  let minColumn = participantWidth + baseGap;
  if (!yl) {
    for (const m of messages) {
      if (isEvent(m) || m.from === m.to) continue;
      const fi = participantIndex.get(m.from), ti = participantIndex.get(m.to);
      if (fi === undefined || ti === undefined) continue;
      const span = Math.abs(ti - fi);
      const labelLen = measure(`${autonumber ? "88. " : ""}${m.label}`, size) + 64;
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
    const a = heads.get(participants[i]!.id)!, b = heads.get(p.id)!;
    return Math.ceil(a.width / 2 + a.stackOffset + b.width / 2 + headGap);
  });
  let lastSelfWidth = 0;
  if (yl) {
    // Size each adjacent corridor independently. Long runs wrap instead of
    // imposing their width on every column, including unused ones.
    messages.forEach((m, i) => {
      if (isEvent(m)) return;
      const fi = participantIndex.get(m.from), ti = participantIndex.get(m.to);
      if (fi === undefined || ti === undefined) return;
      const textWidth = maxLineWidth(labels[i]!);
      if (fi === ti) {
        const needed = Math.min(selfCap, textWidth) + 32;
        if (fi < gaps.length) gaps[fi] = Math.ceil(Math.max(gaps[fi]!, needed));
        else lastSelfWidth = Math.max(lastSelfWidth, needed);
      } else if (Math.abs(fi - ti) === 1) {
        const g = Math.min(fi, ti);
        const targetInset = m.kind === "create" ? heads.get(m.to)!.halfPort : 0;
        gaps[g] = Math.ceil(Math.max(gaps[g]!, Math.min(16 * size, textWidth) + targetInset + 28));
      }
    });
  }
  const autoX: number[] = [];
  participants.forEach((p, i) => {
    autoX[i] = !yl ? 70 + participantWidth / 2 + i * column
      : i === 0 ? 30 + heads.get(p.id)!.width / 2 : autoX[i - 1]! + gaps[i - 1]!;
  });
  const lastCenter = autoX.at(-1) ?? 70;
  const lastHead = last && heads.get(last.id);
  const width = yl
    ? Math.max(220, lastCenter + Math.max(lastHead ? lastHead.width / 2 + lastHead.stackOffset : 0, lastSelfWidth) + 30)
    : Math.max(720, lastCenter +
      Math.max(
        participantWidth / 2 + 24,
        hasLastSelf ? labelWidth - 38 : 0,
      ) + 46);
  const header = heading(spec, theme, width, "UML / SEQUENCE · 时间向下");
  const boxOf = new Map<string, number>();
  boxes.forEach((box, index) => box.participants.forEach((id) => boxOf.set(id, index)));
  const boxHeader = boxes.length ? size * 1.4 + 18 : 0;
  const top = header.bottom + boxHeader;
  const boxHeight = yl ? Math.max(yunlong.seq.height, ...participants
    .filter(p => !createAt.has(p.id)).map(p => heads.get(p.id)!.height)) : legacyBoxHeight;
  const paints = participants.map((p, i) =>
    palette ? paintFor(theme, palette, boxes.length && palette.by !== "node" && boxOf.has(p.id) ? boxOf.get(p.id)! : i) : undefined);
  const x = new Map(
    participants.map((p, i) => {
      const head = heads.get(p.id)!;
      return [p.id, positions.at(`participants/${p.id}`, autoX[i]!, top, head.stackOffset / 2, head.height / 2).x] as const;
    }),
  );
  const ys: number[] = [];
  const rowLines: string[][] = [],
    labelTops: number[] = [];
  type EventBox = { left: number; top: number; width: number; height: number; lines: string[] };
  const events: (EventBox | undefined)[] = [];
  const noteSpan = (m: Message): { left: number; width: number } => {
    const sx = x.get(m.from) ?? 70, tx = x.get(m.to) ?? sx;
    const textWidth = Math.min(360, maxLineWidth(m.label) + 36);
    if (m.position === "left") { const w = Math.max(120, textWidth); return { left: sx - 16 - w, width: w }; }
    if (m.position === "right") { const w = Math.max(120, textWidth); return { left: sx + 16, width: w }; }
    const lo = Math.min(sx, tx), hi = Math.max(sx, tx);
    const w = Math.max(hi - lo + (yl ? 84 : participantWidth * 0.7), textWidth, 140);
    return { left: (lo + hi) / 2 - w / 2, width: w };
  };
  const selfAvailable = new Map<string, number>();
  if (yl) {
    const byX = [...x].sort((a, b) => a[1] - b[1]);
    byX.forEach(([id, cx], i) => {
      selfAvailable.set(id, byX[i + 1] ? Math.max(48, byX[i + 1]![1] - cx - 32) : selfCap);
    });
  }
  const wrappedLabels = messages.map((m, i) => {
    if (isEvent(m) || !labels[i]!.trim()) return [];
    const targetInset = m.kind === "create" ? (heads.get(m.to)?.halfPort ?? 0) : 0;
    const wrapWidth = m.from === m.to
      ? yl ? Math.min(selfCap, selfAvailable.get(m.from) ?? selfCap) : Math.max(48, labelWidth - 56)
      : Math.max(48, Math.abs(x.get(m.to)! - x.get(m.from)!) - targetInset - (yl ? 28 : 40));
    return wrap(labels[i]!, wrapWidth, size);
  });
  const guardSize = Math.max(12, size - 1),
    guardLeading = guardSize * 1.4;
  const tagSize = Math.max(12, size - 3);
  const tagHeight = yl ? Math.max(24, Math.ceil(tagSize * 1.4 + 7)) : 26;
  const yunlongTagWidth = (kind: string): number => Math.max(44, measure(kind, tagSize) + 18);
  const orderedFragments = [...fragments].sort(
    (a, b) => b.to - b.from - (a.to - a.from),
  );
  /** Fragments hug the actual content of their range, not the full canvas. */
  const frameBounds = (fragment: (typeof fragments)[number], nested: number): { left: number; right: number } => {
    const fullLeft = 36 + nested * 12, fullRight = width - 36 - nested * 12;
    const centers: number[] = [];
    let leftLifeline = Infinity;
    const from = Math.max(0, fragment.from), to = Math.min(messages.length - 1, fragment.to);
    for (let i = from; i <= to; i++) {
      const m = messages[i]!;
      for (const id of [m.from, m.to]) {
        const px = x.get(id);
        if (px !== undefined) {
          centers.push(px);
          leftLifeline = Math.min(leftLifeline, px);
        }
      }
      // A self-message label hangs to the right of its lifeline; keep it inside the frame too.
      if (!isEvent(m) && m.from === m.to) {
        const px = x.get(m.from);
        if (px !== undefined) centers.push(px + (yl
          ? Math.max(30, ...wrappedLabels[i]!.map(l => measure(l, size) + 22))
          : -2 + measure(`${autonumber ? numbered(0) : ""}${m.label}`, size) + 14));
      }
      if (yl && m.kind === "note") {
        const note = noteSpan(m);
        centers.push(note.left, note.left + note.width);
      }
      if (yl && m.kind === "create") {
        const px = x.get(m.to), head = heads.get(m.to);
        if (px !== undefined && head) centers.push(px - head.width / 2, px + head.width / 2 + head.stackOffset);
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
      const other = orderedFragments[i]!;
      if (other.from <= fragment.from && other.to >= fragment.to) return i;
    }
    return -1;
  });
  const bounds = orderedFragments.map((fragment, index) => frameBounds(fragment, yl ? 0 : orderedFragments
    .slice(0, index).filter(other => other.from <= fragment.from && other.to >= fragment.to).length));
  if (yl) {
    for (let i = bounds.length - 1; i >= 0; i--) {
      const parent = bounds[parents[i]!];
      if (!parent) continue;
      parent.left = Math.min(parent.left, bounds[i]!.left - 10);
      parent.right = Math.max(parent.right, bounds[i]!.right + 10);
    }
  }
  const frames = orderedFragments.map((fragment, index) => {
    const { left, right } = bounds[index]!;
    const highlight = fragment.kind === "rect";
    const guardLines = highlight || !fragment.label
      ? []
      : wrap(`[${fragment.label}]`, Math.max(48, right - left - (yl ? 28 : 96)), guardSize);
    const branchList = [
      ...(fragment.elseAt !== undefined ? [{ at: fragment.elseAt, label: fragment.elseLabel }] : []),
      ...(fragment.elses ?? []),
    ].sort((a, b) => a.at - b.at);
    const fallback = fragment.kind === "par" ? "并行分支" : fragment.kind === "critical" ? "option" : "else";
    const branches = branchList.map((branch) => {
      const lines = wrap(`[${branch.label ?? fallback}]`, Math.max(48, right - left - 32), guardSize);
      return { at: branch.at, lines, height: lines.length * guardLeading + (yl ? 16 : 36), y: 0 };
    });
    return {
      fragment,
      left,
      right,
      guardLines,
      branches,
      headerHeight: highlight
        ? 14
        : yl
          ? tagHeight + (guardLines.length ? guardLines.length * guardLeading + 7 : 3)
          : Math.max(44, guardLines.length * guardLeading + 20) + 12,
      top: 0,
      bottom: 0,
    };
  });
  type FragmentBox = (typeof frames)[number];
  const starts = new Map<number, FragmentBox[]>(),
    alternatives = new Map<number, { box: FragmentBox; branch: FragmentBox["branches"][number] }[]>(),
    ends = new Map<number, FragmentBox[]>();
  const addEvent = <T,>(map: Map<number, T[]>, index: number, item: T): void => {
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
    const msg = messages[i]!;
    if (msg.kind === "divider") {
      const lines = msg.label ? wrap(msg.label, Math.max(120, width / 2), size) : [];
      const height = Math.max(36, lines.length * size * 1.4 + 18);
      events[i] = { left: 36, top: cursor, width: width - 72, height, lines };
      ys.push(cursor + height / 2);
      rowLines.push(lines);
      labelTops.push(cursor);
      cursor += height + messageGap / 2;
    } else if (msg.kind === "note") {
      const span = noteSpan(msg);
      const lines = wrap(msg.label, span.width - (yl ? 40 : 24), size);
      const height = lines.length * size * 1.4 + 22;
      events[i] = { ...span, top: cursor + 6, height, lines };
      ys.push(cursor + 6);
      rowLines.push(lines);
      labelTops.push(cursor + 6);
      cursor += height + (yl ? 12 : 16) + Math.round(messageGap * 0.35);
    } else {
      const target = msg.kind === "create" ? heads.get(msg.to) : undefined;
      const above = target?.portY ?? boxHeight / 2;
      const below = target ? target.height - above : boxHeight / 2;
      const lines = wrappedLabels[i]!;
      const labelHeight = lines.length * leading;
      const before =
        msg.kind === "create"
          ? Math.max(labelHeight + labelGap, above + (yl ? 6 : 16))
          : labelHeight + labelGap;
      const y = cursor + before;
      ys.push(y);
      rowLines.push(lines);
      labelTops.push(y - labelHeight - labelGap);
      cursor =
        y +
        (msg.from === msg.to ? (yl ? selfLoop : 30) : 0) +
        (msg.kind === "create" ? Math.max(messageGap, below + (yl ? 9 : 20))
          : yl && msg.kind === "destroy" ? Math.max(messageGap, 18) : messageGap);
    }
    const endBoxes = ends.get(i);
    if (endBoxes) {
      const arrowBottom = ys[i]! + (!isEvent(msg) && msg.from === msg.to ? selfLoop : 0) + 9;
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
    const anchor = isEvent(message) ? events[index]!.left : message.from === message.to ? sx + 18 : (sx + tx) / 2;
    const event = isEvent(message) ? events[index]! : undefined;
    const position = positions.at(`messages/${index}`, anchor, ys[index]!,
      event ? event.width / 2 : 0, event ? event.top + event.height / 2 - ys[index]! : 0);
    ys[index] = position.y;
    labelTops[index] = labelTops[index]! + position.dy;
    return position;
  });
  const bottomMargin = yl ? 18 : 36;
  const bottom = Math.max(cursor + bottomMargin, ...ys.map(y => y + messageGap + bottomMargin));
  // Mirror the top margin: lifelines end above the edge, boxes keep their 20px inset.
  const height = bottom + (boxes.length ? 40 : yl ? 16 : 24);
  const headY = new Map(participants.map(p => {
    const head = heads.get(p.id)!;
    const original = createAt.has(p.id) ? ys[createAt.get(p.id)!]! - head.portY : top;
    return [p.id, positions.at(`participants/${p.id}`, autoX[participantIndex.get(p.id)!]!, original,
      head.stackOffset / 2, head.height / 2).y] as const;
  }));
  const destroyY = (i: number): number =>
    ys[i]! + (yl && messages[i]!.from === messages[i]!.to ? selfLoop : 0);
  const stroke = esc(yl ? spec.style?.primary ?? yunlong.seq.message : theme.primary);
  const secondaryStroke = esc(yl ? spec.style?.secondary ?? yunlong.seq.returnStroke : theme.secondary);
  const seqMarkers = (suffix: string, color: string) => yl
    ? `<marker id="seq-filled${suffix}" viewBox="0 0 14 14" markerWidth="14" markerHeight="14" refX="13" refY="7" orient="auto"><path d="M 0 0 L 13 7 L 0 14 Z" fill="${color}"/></marker>`
    + `<marker id="seq-open${suffix}" viewBox="0 0 12 12" markerWidth="10" markerHeight="10" refX="10" refY="6" orient="auto"><path d="M 1 1 L 10 6 L 1 11" fill="none" stroke="${color}" stroke-width="1.4"/></marker>`
    + `<marker id="seq-filled${suffix}-start" viewBox="0 0 14 14" markerWidth="14" markerHeight="14" refX="1" refY="7" orient="auto"><path d="M 14 0 L 1 7 L 14 14 Z" fill="${color}"/></marker>`
    + `<marker id="seq-open${suffix}-start" viewBox="0 0 12 12" markerWidth="10" markerHeight="10" refX="2" refY="6" orient="auto"><path d="M 11 1 L 2 6 L 11 11" fill="none" stroke="${color}" stroke-width="1.4"/></marker>`
    : `<marker id="seq-filled${suffix}" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="10" refY="5" orient="auto"><path d="M 0 0.8 L 11 5 L 0 9.2 Z" fill="${color}"/></marker>`
    + `<marker id="seq-open${suffix}" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="10" refY="5" orient="auto"><path d="M 0 0.8 L 10 5 L 0 9.2" fill="none" stroke="${color}" stroke-width="1.6"/></marker>`
    + `<marker id="seq-filled${suffix}-start" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="2" refY="5" orient="auto"><path d="M 11 0.8 L 0 5 L 11 9.2 Z" fill="${color}"/></marker>`
    + `<marker id="seq-open${suffix}-start" viewBox="0 0 12 10" markerWidth="11" markerHeight="9" refX="2" refY="5" orient="auto"><path d="M 11 0.8 L 1 5 L 11 9.2" fill="none" stroke="${color}" stroke-width="1.6"/></marker>`;
  let body =
    header.svg +
    `<defs>${seqMarkers("", stroke)}${secondaryStroke !== stroke ? seqMarkers("-sec", secondaryStroke) : ""}${yl ? yunlongSequenceGradient() : ""}</defs>`
    + gradientDefs(paints.filter((paint): paint is NonNullable<typeof paint> => !!paint));
  const canvasFill = esc(theme.background === "transparent" ? theme.surface : theme.background);
  boxes.forEach((box, index) => {
    const members = box.participants.filter(id => x.has(id));
    if (!members.length) return;
    const left = Math.min(...members.map(id => x.get(id)! - heads.get(id)!.width / 2)) - 14;
    const right = Math.max(...members.map(id => x.get(id)! + heads.get(id)!.width / 2 + heads.get(id)!.stackOffset)) + 14;
    const region = palette ? regionPaint(theme, palette, index) : undefined;
    const fill = box.color && box.color !== "transparent" ? box.color : region?.fill ?? mix(theme.secondary, theme.background === "transparent" ? "#ffffff" : theme.background, darkBackground ? 0.82 : 0.92);
    const boxTop = top - boxHeader - 4;
    positions.include(left, boxTop, right - left, bottom + 20 - boxTop);
    body += `<g class="uml-seq-box" data-editor-key="boxes/${index}"><rect x="${left}" y="${boxTop}" width="${right - left}" height="${bottom + 20 - boxTop}" rx="${Math.min(10, theme.radius + 2)}" fill="${esc(box.color === "transparent" ? "none" : fill)}"${box.color && box.color !== "transparent" ? ' fill-opacity="0.35"' : ""} stroke="${esc(region?.stroke ?? theme.border)}" stroke-width="${theme.lineWidth}"/>`;
    if (box.label) body += text((left + right) / 2, boxTop + 10 + size, box.label, theme, { anchor: "middle", weight: 700, fill: region?.text ?? (box.color && box.color !== "transparent" ? contrastText(mix(fill, "#ffffff", 0.65)) : theme.text) });
    body += `</g>`;
  });
  let fragmentAnnotations = "";
  const guard = (left: number, top: number, lines: string[]): string => {
    const width =
      Math.max(...lines.map((value) => measure(value, guardSize))) + 8;
    // Narrowed frames run close to lifelines; the label keeps its own white backing.
    return (
      `<rect x="${left - 4}" y="${top}" width="${width}" height="${lines.length * guardLeading}" fill="${canvasFill}"/>` +
      text(left, top + guardSize * 1.1, lines.join("\n"), theme, {
        anchor: "start",
        size: guardSize,
        fill: yl ? yunlong.fragment.guard : theme.muted,
      })
    );
  };
  for (const box of frames) {
    const { fragment, left, right, top: frameTop, bottom: frameBottom } = box;
    const index = spec.fragments!.indexOf(fragment), key = `fragments/${index}`;
    const position = positions.at(key, left, frameTop, (right - left) / 2, (frameBottom - frameTop) / 2);
    const attrs = `${positions.attrs(key, position.x, position.y)} transform="translate(${position.dx} ${position.dy})"`;
    positions.include(position.x, position.y, right - left, frameBottom - frameTop);
    if (fragment.kind === "rect") {
      const fill = fragment.color && fragment.color !== "transparent" ? fragment.color : yl ? yunlong.fragment.rectFill : mix(theme.secondary, theme.background === "transparent" ? "#ffffff" : theme.background, darkBackground ? 0.78 : 0.88);
      body += `<g data-editor-key="${key}" ${attrs}><rect x="${left}" y="${frameTop}" width="${right - left}" height="${frameBottom - frameTop}" rx="${Math.min(6, theme.radius)}" fill="${esc(fill)}" fill-opacity="0.7"/></g>`;
      continue;
    }
    body += `<g data-editor-key="${key}" ${attrs}><rect x="${left}" y="${frameTop}" width="${right - left}" height="${frameBottom - frameTop}" rx="${yl ? 0 : Math.min(4, theme.radius)}" fill="none" stroke="${esc(yl ? yunlong.fragment.stroke : theme.border)}" stroke-width="${yl ? 1 : theme.lineWidth}"/>`;
    const tagWidth = yl ? yunlongTagWidth(fragment.kind) : Math.max(54, measure(fragment.kind, tagSize) + 20);
    const tagSlant = yl ? 9 : 10;
    fragmentAnnotations += `<g data-editor-key="${key}" ${attrs}><path d="M ${left} ${frameTop + tagHeight} H ${left + tagWidth} L ${left + tagWidth + tagSlant} ${frameTop + tagHeight - tagSlant} V ${frameTop} H ${left}" fill="${esc(yl ? yunlong.fragment.tagFill : theme.surface)}" stroke="${esc(yl ? yunlong.fragment.tagStroke : theme.border)}"/>`;
    fragmentAnnotations += text(left + 10, frameTop + (yl ? Math.round(tagHeight / 2 + tagSize * 0.4) : 18), fragment.kind, theme, { anchor: "start", size: tagSize, weight: yl ? 400 : 700, fill: yl ? yunlong.fragment.tagText : undefined });
    if (box.guardLines.length) fragmentAnnotations += guard(yl ? left + 10 : left + tagWidth + 22, yl ? frameTop + tagHeight + 2 : frameTop + 8, box.guardLines);
    for (const branch of box.branches) {
      body += line(left, branch.y, right, branch.y, yl ? yunlong.fragment.divider : theme.border, yl ? 1 : theme.lineWidth, true, yl ? "4 3" : "6 5");
      fragmentAnnotations += guard(yl ? left + 10 : left + 12, yl ? branch.y + 8 : branch.y + 10, branch.lines);
    }
    body += `</g>`;
    fragmentAnnotations += `</g>`;
  }
  for (const p of participants) {
    const cx = x.get(p.id)!;
    const head = heads.get(p.id)!, py = headY.get(p.id)!;
    body += `<g data-editor-key="participants/${participantIndex.get(p.id)}" ${positions.attrs(`participants/${p.id}`, cx, py)}>`;
    const start = py + head.height;
    const end = destroyAt.has(p.id) ? destroyY(destroyAt.get(p.id)!) : bottom;
    positions.include(cx - head.width / 2, py, head.width + head.stackOffset, Math.max(head.height, end - py));
    body += line(cx, start, cx, Math.max(start, end), yl ? yunlong.seq.lifeline : theme.border, yl ? 1 : Math.max(1.2, theme.lineWidth * 0.85), true, yl ? "4 4" : "6 5");
    body += `</g>`;
  }
  type Activation = { start: number; depth: number };
  const stacks = new Map<string, Activation[]>();
  const activationShapes: { depth: number; svg: string }[] = [];
  const activationWidth = yl ? 14 : 12;
  const activationOffset = (stack: Activation[], side: number): number =>
    stack.length ? activationWidth / 2 + (stack.length - 1) * 5 * (yl ? side : 1) : 0;
  const drawActivation = (id: string, activation: Activation, end: number): void => {
    const ax = x.get(id)! - activationWidth / 2 + activation.depth * 5;
    const paint = paints[participants.findIndex((p) => p.id === id)];
    const fill = yl ? yunlong.seq.activation : paint ? (paint.gradient ? mix(paint.stroke, "#ffffff", 0.7) : palette?.mode === "tint" ? paint.fill : mix(paint.fill, "#ffffff", 0.55)) : theme.surface;
    activationShapes.push({ depth: activation.depth,
      svg: `<rect x="${ax}" y="${activation.start}" width="${activationWidth}" height="${Math.max(yl ? 14 : 16, end - activation.start)}" fill="${esc(fill)}" stroke="${esc(yl ? yunlong.seq.activationStroke : paint?.stroke ?? theme.secondary)}" stroke-width="${theme.lineWidth}"/>` });
  };
  const sourceOffsets: number[] = [],
    targetOffsets: number[] = [];
  messages.forEach((m, i) => {
    if (isEvent(m)) return;
    const side = x.get(m.from)! <= x.get(m.to)! ? 1 : -1;
    const source = stacks.get(m.from) ?? [];
    sourceOffsets[i] = activationOffset(source, side);
    const target = stacks.get(m.to) ?? [];
    if (m.activate) {
      // The creation arrow meets the head, not the execution bar below it.
      const start = yl && createAt.get(m.to) === i ? headY.get(m.to)! + heads.get(m.to)!.height
        : ys[i]! + (yl && m.from === m.to ? selfLoop : 0);
      target.push({ start, depth: target.length });
      stacks.set(m.to, target);
    }
    targetOffsets[i] = activationOffset(target, m.from === m.to ? 1 : -side);
    // A return hands back control from its sender; other messages finish their receiver.
    const closeId = m.kind === "return" ? m.from : m.to;
    if (m.deactivate) {
      const stack = stacks.get(closeId);
      const active = stack?.pop();
      if (active)
        drawActivation(closeId, active, ys[i]! + (m.from === m.to ? (yl ? selfLoop : 30) : 0));
    }
    if (m.kind === "destroy") {
      const stack = stacks.get(m.to) ?? [];
      while (stack.length) drawActivation(m.to, stack.pop()!, destroyY(i));
    }
  });
  for (const [id, stack] of stacks)
    while (stack.length) drawActivation(id, stack.pop()!, bottom);
  if (yl) activationShapes.sort((a, b) => a.depth - b.depth);
  body += activationShapes.map(shape => shape.svg).join("");
  participants.forEach((p, index) => {
    const cx = x.get(p.id)!,
      py = headY.get(p.id)!;
    const paint = paints[index];
    const fill = esc(yl ? yunlong.seq.participant : paint?.fill ?? theme.surface);
    const edge = esc(yl ? yunlong.seq.participantStroke : paint?.stroke ?? theme.primary);
    const ink = paint && !symbolic.has(p.kind ?? "") ? paint.text : theme.text;
    const sw = yl ? 1 : theme.lineWidth;
    body += `<g data-editor-key="participants/${index}" ${positions.attrs(`participants/${p.id}`, cx, py)}>`;
    const { width: headWidth, height: head, lines: labelLines, baseline, iconTop, stackOffset, cap } = heads.get(p.id)!;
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
        const top = py + cap;
        const bottom = py + head - cap;
        body += `<path d="M ${left} ${top} A ${headWidth / 2} ${cap} 0 0 1 ${right} ${top} V ${bottom} A ${headWidth / 2} ${cap} 0 0 1 ${left} ${bottom} Z" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
        body += `<ellipse cx="${cx}" cy="${top}" rx="${headWidth / 2}" ry="${cap}" fill="${fill}" stroke="${edge}" stroke-width="${sw}"/>`;
        if (!yl) body += `<path d="M ${left} ${bottom} A ${headWidth / 2} 8 0 0 0 ${right} ${bottom}" fill="none" stroke="${edge}" stroke-width="${sw}"/>`;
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
        { anchor: "middle", weight: emphasis(theme, 650), fill: ink },
      );
    }
    body += `</g>`;
  });
  body += fragmentAnnotations;
  const np = yl ? yunlong.note : notePaint(darkBackground);
  const noteFill = np.fill, noteInk = np.text, noteEdge = np.stroke;
  messages.forEach((m, i) => {
    const position = messagePositions[i]!;
    if (isEvent(m)) {
      const event = events[i]!;
      const attrs = `${positions.attrs(`messages/${i}`, position.x, position.y)} transform="translate(${position.dx} ${position.dy})"`;
      positions.include(event.left + position.dx, event.top + position.dy, event.width, event.height);
      if (m.kind === "note") {
        const { left, top, width: w, height: h } = event;
        if (yl) {
          // Huawei sticky note: flat sheet with a folded top-right corner.
          const fold = 13;
          body += `<g class="uml-seq-note" data-editor-key="messages/${i}" ${attrs}><path d="M ${left} ${top} H ${left + w - fold} L ${left + w} ${top + fold} V ${top + h} H ${left} Z" fill="${noteFill}" stroke="${noteEdge}" stroke-width="${theme.lineWidth}"/><path d="M ${left + w - fold} ${top} V ${top + fold} H ${left + w}" fill="none" stroke="${noteEdge}" stroke-width="${theme.lineWidth}"/>`;
          body += text(left + 10, top + 10 + size, event.lines.join("\n"), theme, { anchor: "start", weight: 400, fill: noteInk });
        } else {
          const noteRx = Math.min(10, Math.max(6, theme.radius - 2));
          body += `<g class="uml-seq-note" data-editor-key="messages/${i}" ${attrs}><rect x="${left}" y="${top}" width="${w}" height="${h}" rx="${noteRx}" fill="${noteFill}" stroke="${noteEdge}" stroke-width="${Math.max(1.4, theme.lineWidth * 0.9)}"/>`;
          body += text(left + w / 2, top + 11 + size, event.lines.join("\n"), theme, { anchor: "middle", weight: 550, fill: noteInk });
        }
      } else {
        const cy = event.top + event.height / 2;
        body += `<g class="uml-seq-divider" data-editor-key="messages/${i}" ${attrs}>${line(event.left, cy - 2, event.left + event.width, cy - 2, theme.border, theme.lineWidth)}${line(event.left, cy + 2, event.left + event.width, cy + 2, theme.border, theme.lineWidth)}`;
        if (event.lines.length) {
          const lw = Math.max(...event.lines.map((value) => measure(value, size))) + 28, lh = event.lines.length * size * 1.4 + 10;
          const cx = event.left + event.width / 2;
          body += `<rect x="${cx - lw / 2}" y="${cy - lh / 2}" width="${lw}" height="${lh}" rx="${Math.min(6, theme.radius)}" fill="${esc(theme.surface)}" stroke="${esc(theme.border)}" stroke-width="${theme.lineWidth}"/>`;
          body += text(cx, cy - lh / 2 + 5 + size, event.lines.join("\n"), theme, { anchor: "middle", weight: 700 });
        }
      }
      body += `</g>`;
      return;
    }
    body += `<g data-editor-key="messages/${i}" ${positions.attrs(`messages/${i}`, position.x, ys[i]!)}>`;
    const sx = x.get(m.from)!,
      tx = x.get(m.to)!,
      y = ys[i]!;
    const self = m.from === m.to;
    const sign = tx >= sx ? 1 : -1;
    const start = sx + (self ? sourceOffsets[i]! : sign * sourceOffsets[i]!);
    const kind = m.kind ?? "sync";
    const dashed = m.dashed ?? (kind === "return" || kind === "create");
    const head = m.arrow ?? (kind === "async" || kind === "create" || (yl && kind === "return") ? "open" : "filled");
    const target = heads.get(m.to)!;
    const port = yl && sign > 0 && participants[participantIndex.get(m.to)!]?.kind === "boundary" ? 23
      : target.halfPort + (sign < 0 ? target.stackOffset : 0);
    const end = kind === "create" ? tx - sign * port
      : yl && kind === "destroy" ? tx - (head === "filled" || head === "open" ? sign * 7 : 0)
      : tx - sign * targetOffsets[i]!;
    const portY = yl && createAt.get(m.to) === i && !self ? headY.get(m.to)! + target.portY : y;
    const endY = Math.abs(portY - y) < 0.01 ? y : portY;
    const isSecondary = (kind === "return" || (dashed && kind !== "create")) && secondaryStroke !== stroke;
    const msgStroke = isSecondary ? secondaryStroke : stroke;
    const markerSuffix = isSecondary ? "-sec" : "";
    const msgTextFill = !yl && isSecondary
      ? (darkBackground ? mix(theme.secondary, "#ffffff", 0.35) : mix(theme.secondary, "#0f172a", 0.24))
      : theme.text;
    const loopX = sx + Math.min(80, column / 3);
    const selfEnd = yl && kind === "destroy" ? sx + (head === "filled" || head === "open" ? 7 : 0) : sx + targetOffsets[i]!;
    const path = self
      ? yl
        ? `M ${start} ${y} H ${Math.max(start, selfEnd) + 24} V ${y + selfLoop} H ${selfEnd}`
        : `M ${start} ${y} H ${loopX} Q ${loopX + 8} ${y} ${loopX + 8} ${y + 8} V ${y + 22} Q ${loopX + 8} ${y + 30} ${loopX} ${y + 30} H ${sx + targetOffsets[i]!}`
      : `M ${start} ${y} ${endY === y ? `H ${end}` : `L ${end} ${endY}`}`;
    const markerEnd = head === "filled" || head === "open" ? ` marker-end="url(#seq-${head}${markerSuffix})"` : "";
    const markerStart = m.bidirectional && (head === "filled" || head === "open") ? ` marker-start="url(#seq-${head}${markerSuffix}-start)"` : "";
    body += `<path d="${path}" fill="none" stroke="${msgStroke}" stroke-width="${theme.lineWidth}"${dashed ? ` stroke-dasharray="${dashPattern}"` : ""}${markerEnd}${markerStart}/>`;
    if (head === "cross" && !(yl && kind === "destroy")) {
      const ex = self ? sx + targetOffsets[i]! : end, ey = self ? y + (yl ? selfLoop : 30) : y;
      body += `<path d="M ${ex - 6} ${ey - 6} l 12 12 M ${ex - 6} ${ey + 6} l 12 -12" stroke="${msgStroke}" stroke-width="${theme.lineWidth + 0.6}"/>`;
    }
    const labelLines = rowLines[i]!;
    if (labelLines.length) {
      const lx = (self ? (yl ? start + 2 : sx + 18) : (start + end) / 2) + position.dx;
      const lw = Math.max(...labelLines.map((l) => measure(l, size))) + 14;
      const labelLeft = self ? lx - 4 : lx - lw / 2;
      // A vertical pin on a created participant can slope the arrow. Lift its label
      // above the part of the route it spans without moving the original drag anchor.
      const slopeClearance = endY === y ? 0 : Math.abs(endY - y) * Math.min(0.5, lw / (2 * Math.abs(end - start)));
      const labelTop = labelTops[i]! + (endY - y) / 2 - slopeClearance;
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
      body += yl
        ? `<path d="M ${tx - 7} ${dy - 7} l 14 14 M ${tx - 7} ${dy + 7} l 14 -14" stroke="${msgStroke}" stroke-width="${Math.max(1.2, theme.lineWidth)}"/>`
        : `<path d="M ${tx - 10} ${y - 10} l 20 20 M ${tx - 10} ${y + 10} l 20 -20" stroke="${msgStroke}" stroke-width="${theme.lineWidth + 1}"/>`;
    }
    body += `</g>`;
  });
  return positions.finish(theme, width, height, body);
}

/** Fish-head proportions adapted from Fishbone Studio (MIT); see LICENSE. */
function fishHeadMetrics(style: FishboneHeadStyle) {
  const tall = ["roundfish", "carp", "sunfish", "triangle"].includes(style);
  const eye = ["fish", "shark", "sunfish"].includes(style);
  const notch = style === "shark" || style === "sunfish";
  return {
    width: tall ? 340 : 300,
    minHeight: style === "sunfish" ? 260 : style === "carp" ? 230 : tall ? 240 : style === "fish" ? 160 : style === "shark" ? 184 : 108,
    textWidth: style === "slim" ? 158 : style === "fish" ? 144 : notch ? 132 : style === "triangle" ? 144 : tall ? 158 : 184,
    textCenter: style === "fish" ? 0.465 : style === "slim" ? 0.445 : notch ? 0.4 : style === "roundfish" || style === "triangle" ? 0.36 : style === "carp" ? 0.43 : 0.5,
    textY: style === "fish" ? 0.57 : eye ? 0.6 : 0.5,
    textHeightRatio: style === "fish" ? 0.3 : style === "triangle" ? 0.4 : eye ? 0.36 : 0.52,
  };
}

/**
 * @license Fish-head silhouettes adapted from Fishbone Studio, MIT.
 * Copyright (c) 2026 Fishbone Studio contributors. Full terms in LICENSE.
 * Standalone SVG keeps browser and native image exports on the same geometry.
 */
function fishHeadSvg(style: FishboneHeadStyle, x: number, y: number, w: number, h: number, theme: Theme): string {
  const p = (a: number, b: number) => `${x + w * a} ${y + h * b}`;
  const anatomical = style !== "rounded" && style !== "label";
  const notch = style === "shark" || style === "sunfish";
  let silhouette: string;
  switch (style) {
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
  let shape = anatomical
    ? `<path data-feature="silhouette"${notch ? ' data-mouth="notch"' : ""} d="${silhouette}"/>`
    : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${style === "rounded" ? Math.min(h / 2, 38) : theme.radius}"/>`;
  if (["fish", "slim", "shark", "sunfish", "carp"].includes(style)) {
    const eyeX = x + w * (notch ? 0.4 : style === "slim" ? 0.84 : 0.67);
    const eyeY = y + h * (style === "slim" ? 0.32 : 0.25);
    shape += `<circle data-feature="eye" cx="${eyeX}" cy="${eyeY}" r="${style === "slim" ? 3.2 : 4}" fill="${esc(theme.text)}" stroke="none" opacity=".75"/>`;
  }
  if (anatomical && !["triangle", "roundfish"].includes(style))
    shape += `<path data-feature="gill" d="M${p(0.15, 0.3)} C${p(0.12, 0.41)} ${p(0.12, 0.59)} ${p(0.15, 0.7)}" fill="none" stroke="${esc(theme.text)}" stroke-width="1.2" stroke-opacity=".27" stroke-linecap="round"/>`;
  if (style === "slim")
    shape += `<path data-feature="mouth" d="M${p(0.915, 0.58)} Q${p(0.946, 0.59)} ${p(0.97, 0.55)}" fill="none" stroke="${esc(theme.text)}" stroke-width="1" stroke-opacity=".5" stroke-linecap="round"/>`;
  return `<g data-part="head" data-style="${style}" fill="${esc(theme.surface)}" stroke="${esc(theme.primary)}" stroke-width="${Math.max(1, theme.lineWidth * (anatomical ? 0.8 : 1))}" stroke-linejoin="round">${shape}</g>`;
}

/** Original cause-tree layout with adapted Fishbone Studio head styles. */
export function renderFishbone(
  spec: DiagramSpec,
  theme: Theme,
): RenderedDiagram {
  spec = { ...spec, layout: resolveLayout(spec) };
  const positions = new SpecialPositions(spec);
  const data = spec.fishbone!;
  const palette = paletteOf(theme);
  const categoryPaints: ReturnType<typeof paintFor>[] = [];
  const size = theme.fontSize;
  const leading = size * 1.4;
  const elementGap = spec.layout?.elementGap ?? 24;
  const regionGap = spec.layout?.regionGap ?? 40;
  type CauseRow = {
    cause: FishboneCause;
    path: string;
    depth: number;
    parent: number;
    lines: string[];
    offset: number;
    height: number;
  };
  const categories = data.categories.map((category, index) => {
    const rows: CauseRow[] = [];
    let offset = 0,
      maxDepth = 0;
    const visit = (
      cause: FishboneCause,
      depth: number,
      parent: number,
      path: string,
    ): void => {
      const lines = wrap(cause.label, 205, size);
      const rowIndex = rows.length;
      const height = Math.max(
        18 + elementGap,
        lines.length * leading + elementGap,
      );
      rows.push({ cause, depth, parent, lines, offset, height, path });
      offset += height;
      maxDepth = Math.max(maxDepth, depth);
      cause.children?.forEach((child, i) => visit(child, depth + 1, rowIndex, `${path}/children/${i}`));
    };
    category.causes.forEach((cause, i) => visit(cause, 0, -1, `categories/${index}/causes/${i}`));
    return {
      category,
      index,
      rows,
      span: Math.max(180, offset + 64),
      width: Math.max(
        400 + maxDepth * 26,
        measure(category.label, size + 1) + 50,
      ),
    };
  });
  const columns: number[] = [];
  for (let i = 0; i < categories.length; i += 2)
    columns.push(Math.max(categories[i]!.width, categories[i + 1]?.width ?? 0));
  const headStyle = data.headStyle ?? "classic";
  const classicHead = headStyle === "classic";
  const headMetrics = fishHeadMetrics(classicHead ? "fish" : headStyle);
  const headWidth = Math.max(classicHead ? 300 : headMetrics.width, theme.nodeWidth + 120);
  const effectSize = size + 3;
  const effectLines = wrap(data.effect, classicHead ? headWidth * 0.47 : headMetrics.textWidth * headWidth / headMetrics.width, effectSize);
  const effectHeight = effectLines.length * effectSize * 1.4;
  const headHeight = classicHead
    ? Math.max(160, effectHeight * 1.8 + 48)
    : Math.max(headMetrics.minHeight, (effectHeight + 12) / headMetrics.textHeightRatio);
  const width = Math.max(
    920,
    150 +
      columns.reduce((sum, w) => sum + w, 0) +
      Math.max(0, columns.length - 1) * regionGap +
      headWidth +
      80,
  );
  const header = heading(
    spec,
    theme,
    width,
    "ROOT CAUSE / FISHBONE · 原因分析",
  );
  const topSpan = Math.max(
    180,
    headHeight / 2 + 24,
    ...categories.filter((c) => c.index % 2 === 0).map((c) => c.span),
  );
  const bottomSpan = Math.max(
    180,
    headHeight / 2 + 24,
    ...categories.filter((c) => c.index % 2 === 1).map((c) => c.span),
  );
  const categoryMargin = Math.max(
    62,
    ...categories.map(
      (c) =>
        wrap(
          c.category.label,
          Math.min(
            c.width - 36,
            Math.max(130, measure(c.category.label, size + 1) + 34),
          ) - 24,
          size + 1,
        ).length *
          (size + 1) *
          1.4 +
        28,
    ),
  );
  const spineY = header.bottom + topSpan + categoryMargin;
  // Lower category boxes sit below bottomSpan; mirror the space reserved above the spine.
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
    theme.lineWidth + 2,
  );
  // Small dorsal/ventral fins distinguish a fish skeleton from a generic cause tree.
  const finX = headX - 65;
  body += `<path d="M ${finX - 42} ${spineY} l 18 -30 l 28 30 M ${finX - 42} ${spineY} l 18 30 l 28 -30" fill="${esc(theme.surface)}" stroke="${esc(theme.secondary)}" stroke-width="${theme.lineWidth}"/>`;
  let left = 125;
  for (let ci = 0; ci < columns.length; ci++) {
    const colWidth = columns[ci]!;
    for (const item of categories.filter(
      (c) => Math.floor(c.index / 2) === ci,
    )) {
      const upper = item.index % 2 === 0;
      const direction = upper ? -1 : 1;
      const span = upper ? topSpan : bottomSpan;
      const baseOuterY = spineY + direction * span;
      const categoryWidth = Math.min(
        colWidth - 36,
        Math.max(130, measure(item.category.label, size + 1) + 34),
      );
      const baseTipX = left + colWidth - categoryWidth / 2 - 18;
      const categoryLines = wrap(
        item.category.label,
        categoryWidth - 24,
        size + 1,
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
      const categoryPaint = palette ? paintFor(theme, palette, item.index) : undefined;
      if (categoryPaint) categoryPaints.push(categoryPaint);
      const categoryStroke = categoryPaint?.stroke ?? theme.secondary;
      body += `<g data-editor-key="categories/${item.index}" ${positions.attrs(categoryKey, categoryPosition.x, categoryPosition.y)}>`;
      body += line(
        attachX,
        spineY,
        tipX,
        outerY,
        categoryStroke,
        theme.lineWidth + 0.5,
      );
      const rowPositions = item.rows.map(row => positions.at(`fishbone/categories/${item.category.id}/${row.path.slice(row.path.indexOf('/causes/') + 1)}`,
        left + 12 + row.depth * 26 + categoryPosition.dx,
        (upper ? baseOuterY : spineY) + 35 + row.offset + row.height / 2 + categoryPosition.dy,
        Math.max(0, ...row.lines.map(value => measure(value, size))) / 2, 0));
      item.rows.forEach((row, ri) => {
        const causeKey = `fishbone/categories/${item.category.id}/${row.path.slice(row.path.indexOf('/causes/') + 1)}`;
        const rowPosition = rowPositions[ri]!;
        body += `<g data-editor-key="${row.path}" ${positions.attrs(causeKey, rowPosition.x, rowPosition.y)}>`;
        const ry = rowPosition.y;
        const labelX = rowPosition.x;
        const lineY = ry + (row.lines.length * leading) / 2 + 6;
        positions.include(labelX - 6, ry - row.lines.length * leading / 2, Math.max(...row.lines.map(value => measure(value, size))) + 20, row.lines.length * leading + 20);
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
            theme.lineWidth,
          );
        } else {
          const parentRow = item.rows[row.parent]!;
          const parentX = rowPositions[row.parent]!.x;
          const parentY =
            rowPositions[row.parent]!.y + (parentRow.lines.length * leading) / 2 + 6;
          body += `<path d="M ${parentX + 8} ${parentY} V ${lineY} H ${labelX}" fill="none" stroke="${esc(theme.border)}" stroke-width="${theme.lineWidth}"/>`;
        }
        body += `<circle cx="${labelX}" cy="${lineY}" r="${row.depth === 0 ? 3 : 2}" fill="${esc(row.depth === 0 ? categoryStroke : theme.muted)}"/>`;
        body += text(
          labelX + 5,
          ry - ((row.lines.length - 1) * leading) / 2,
          row.lines.join("\n"),
          theme,
          {
            anchor: "start",
            size,
            fill: row.depth === 0 ? theme.text : theme.muted,
            weight: row.depth === 0 ? 600 : 400,
          },
        );
        body += `</g>`;
      });
      body += `<rect x="${tipX - categoryWidth / 2}" y="${categoryY}" width="${categoryWidth}" height="${categoryHeight}" rx="${Math.min(theme.radius, 6)}" fill="${esc(categoryPaint?.fill ?? theme.surface)}" stroke="${esc(categoryStroke)}" stroke-width="${theme.lineWidth}"/>`;
      body += text(
        tipX,
        categoryY + 12 + size + 1,
        categoryLines.join("\n"),
        theme,
        { size: size + 1, anchor: "middle", weight: 700, fill: categoryPaint?.text },
      );
      body += `</g>`;
    }
    left += colWidth + regionGap;
  }
  const headY = spineY - headHeight / 2;
  const headPosition = positions.at('fishbone/effect', headX, headY, headWidth / 2, headHeight / 2);
  positions.include(headPosition.x, headPosition.y - headHeight * 0.15, headWidth, headHeight * 1.3);
  if (headPosition.dx || headPosition.dy) body += line(classicHead ? headX + 28 : headX + headWidth * 0.15, spineY,
    (classicHead ? headX + 28 : headX + headWidth * 0.15) + headPosition.dx, spineY + headPosition.dy, theme.primary, theme.lineWidth + 2);
  body += `<g data-editor-key="effect" ${positions.attrs('fishbone/effect', headPosition.x, headPosition.y)} transform="translate(${headPosition.dx} ${headPosition.dy})">`;
  if (classicHead) {
    // Preserve the original UML Studio silhouette, strokes and proportions.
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
    { size: effectSize, anchor: "middle", weight: 700 },
  );
  body += `</g>`;
  body += gradientDefs(categoryPaints);
  return positions.finish(theme, width, height, body);
}
