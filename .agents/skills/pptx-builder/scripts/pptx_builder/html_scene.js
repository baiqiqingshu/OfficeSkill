() => {
  const slides = [...document.querySelectorAll(".slide")];
  if (!slides.length || slides.length > 200 || document.querySelector(".slide .slide")) {
    throw new Error("需要 1..200 个非嵌套的 .slide 页面");
  }

  const issues = [];
  const roles = new Map();
  const px = parseFloat;
  const minFont = 12; // components.MIN_FONT_PX
  const complex = el => !(el instanceof HTMLElement) ||
    el.matches("table, canvas, video, audio, iframe, object, embed, input, textarea, select, button, meter, progress");
  const {width, height} = slides[0].getBoundingClientRect();
  const pageIds = new Set();

  function readPage(slide, index) {
    const pageIndex = index + 1;
    const page = slide.id || `page-${pageIndex}`;
    const origin = slide.getBoundingClientRect();
    const sizes = slide.computedStyleMap();
    if (pageIds.has(page)) throw new Error(`页面 id 重复：${page}`);
    pageIds.add(page);
    if (["width", "height"].some(k => String(sizes.get(k)) === "auto" || origin[k] < 1)) {
      throw new Error(`${page}：请用 CSS 显式设置 .slide 的宽高`);
    }
    if (origin.width !== width || origin.height !== height) {
      throw new Error(`${page}：页面实测尺寸必须统一为 ${width} × ${height}px`);
    }
    if (!slide.checkVisibility({opacityProperty: true, visibilityProperty: true})) {
      throw new Error(`${page}：页面不可见`);
    }

    const nodes = [];
    const result = {id: page, nodes};
    const ids = new Set();
    let serial = 0;
    function unique(name) {
      let id = name;
      while (ids.has(id)) id = `${name}-${++serial}`;
      ids.add(id);
      return id;
    }
    function issue(id, kind, detail) {
      issues.push({page, pageIndex, kind, elements: [id], detail});
    }
    const unsupported = (id, detail) => issue(id, "unsupportedStyle", detail);
    function box(r) {
      return {x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height};
    }
    function outside({x, y, w, h}) {
      return x < -1 || y < -1 || x + w > width + 1 || y + h > height + 1;
    }
    function contentBox(b, s) {
      const inset = side => px(s[`padding${side}`]) + px(s[`border${side}Width`]);
      const x = inset("Left"), y = inset("Top");
      return {x: b.x + x, y: b.y + y, w: b.w - x - inset("Right"), h: b.h - y - inset("Bottom")};
    }

    function color(value, id) {
      const match = value.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
      if (!match || (match[4] && Number(match[4]) !== 0)) {
        unsupported(id, `仅支持不透明 RGB 颜色：${value}`);
      }
      if (!match || Number(match[4]) === 0) return null;
      return "#" + match.slice(1, 4).map(n => Number(n).toString(16).padStart(2, "0")).join("");
    }
    function font(s, id) {
      const fontSize = px(s.fontSize);
      const ink = color(s.color, id);
      if (!ink || fontSize < 1) throw new Error(`${page}/${id}：文字须可见且字号至少为 1px`);
      return {
        fontFamily: s.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, ""),
        fontSize, color: ink, bold: Number(s.fontWeight) >= 600,
        italic: s.fontStyle !== "normal", underline: s.textDecorationLine.includes("underline"),
        letterSpacing: px(s.letterSpacing) || 0
      };
    }
    function inspect(el, s, id, b) {
      const effects = ["backgroundImage", "boxShadow", "textShadow", "transform", "translate",
        "rotate", "scale", "filter", "backdropFilter", "clipPath", "maskImage", "borderImageSource",
        "textTransform"].filter(k => s[k] && s[k] !== "none");
      if (s.opacity !== "1") effects.push("opacity");
      if (s.zIndex !== "auto" || s.order !== "0") effects.push("层叠/排序");
      if (s.writingMode !== "horizontal-tb" || s.direction !== "ltr") effects.push("书写方向");
      if (s.textDecorationLine.includes("line-through")) effects.push("删除线");
      if (s.display === "list-item" && s.listStyleType !== "none") effects.push("列表标记");
      for (const pseudo of ["::before", "::after"]) {
        const p = getComputedStyle(el, pseudo);
        if (p.display !== "none" && !["none", "normal"].includes(p.content)) effects.push(pseudo);
      }
      if (effects.length) unsupported(id, `未还原：${effects.join("、")}`);
      if (outside(b)) issue(id, "outOfPage", "元素超出页面边界");
      inspectRole(el, s, id);
    }
    function inspectRole(el, s, id) {
      const role = el.dataset.role?.trim();
      if (!role) return;
      const spec = `${s.fontFamily} ${s.fontSize}`;
      const first = roles.get(role);
      if (!first) roles.set(role, {page, id, spec});
      else if (first.spec !== spec) {
        issue(id, "typographyMismatch", `${role}：${spec} 与 ${first.page}/${first.id} 的 ${first.spec} 不一致`);
      }
    }

    function paint(el, s, id, b) {
      const style = {};
      const fill = color(s.backgroundColor, id);
      if (fill) style.fill = fill;
      const sides = ["Top", "Right", "Bottom", "Left"];
      const hasBorder = sides.some(side => px(s[`border${side}Width`]));
      if (el === slide && fill && s.backgroundColor.startsWith("rgb(") &&
          s.backgroundImage === "none" && !hasBorder && s.borderRadius === "0px") {
        result.background = fill;
        return;
      }
      if (hasBorder) {
        if (sides.some(side => s[`border${side}Style`] !== "solid" ||
            s[`border${side}Width`] !== s.borderTopWidth || s[`border${side}Color`] !== s.borderTopColor)) {
          unsupported(id, "仅支持四边统一的实线边框");
        } else {
          const borderColor = color(s.borderTopColor, id);
          if (borderColor) Object.assign(style, {borderColor, borderWidth: px(s.borderTopWidth)});
        }
      }
      if (!style.fill && !style.borderColor) return;
      const radius = s.borderRadius;
      const half = Math.min(b.w, b.h) / 2;
      if (/^[\d.]+px$/.test(radius)) {
        // 后端半径达到短边一半时切换为椭圆；胶囊形仍需 roundRect。
        style.borderRadius = Math.min(px(radius), Math.max(0, half - (b.w === b.h ? 0 : 0.01)));
      } else if (radius === "50%") style.borderRadius = half;
      else unsupported(id, "仅支持统一的 px 圆角或 50% 圆角");
      nodes.push({id: unique(`${id}-bg`), elementId: id, type: "rect", ...b, style});
    }

    // 每个块拥有其连续行内内容。遇到子块先提交已有文字，再单独遍历子块。
    function visit(el, s = getComputedStyle(el)) {
      if (s.display === "none" || s.visibility !== "visible" || s.opacity === "0") return;
      const id = unique(el.id || `${page}-el-${++serial}`);
      if (complex(el) || s.display.startsWith("table") || s.display === "contents") {
        throw new Error(`${page}/${id}：不支持复杂内容 <${el.localName}> (${s.display})`);
      }
      const b = box(el.getBoundingClientRect());
      inspect(el, s, id, b);
      paint(el, s, id, b);
      const content = contentBox(b, s);
      if (el instanceof HTMLImageElement) {
        const src = el.dataset.pptxSrc;
        if (!src || !el.naturalWidth || content.w <= 0 || content.h <= 0) {
          throw new Error(`${page}/${id}：图片未加载、缺少原路径或无可见尺寸`);
        }
        const mismatch = Math.abs(content.h * el.naturalWidth / el.naturalHeight - content.w) > 1;
        if (s.borderRadius !== "0px" || (mismatch && (s.objectFit !== "contain" || s.objectPosition !== "50% 50%"))) {
          unsupported(id, "图片仅支持无裁切、等比居中显示");
        }
        nodes.push({id, elementId: id, type: "image", ...content, style: {}, src});
        return;
      }

      let runs = [], first, last, count = 0;
      let mixed = /flex|grid/.test(s.display);
      function trimSpace() {
        if (!runs.length) return;
        const tail = runs.at(-1);
        tail.text = tail.text.replace(/ $/, "");
        if (!tail.text) runs.pop();
      }
      function flush() {
        if (["normal", "nowrap", "pre-line"].includes(s.whiteSpace)) trimSpace();
        const group = runs;
        runs = [];
        if (!group.some(r => r.text.trim())) return;
        const textId = count++ ? unique(`${id}-text-${count}`) : id;
        const base = font(s, textId);
        const align = ({start: "left", end: "right"})[s.textAlign] || s.textAlign;
        const lineHeight = s.lineHeight === "normal" ? 1.2 : px(s.lineHeight) / base.fontSize;
        if (lineHeight <= 0 || lineHeight > 10) throw new Error(`${page}/${id}：行高超出后端支持范围`);
        const style = {...base, align, lineHeight};
        const range = document.createRange();
        range.setStartBefore(first);
        range.setEndAfter(last);
        const measured = box(range.getBoundingClientRect());
        if (outside(measured) && !outside(b)) issue(textId, "outOfPage", "文字超出页面边界");
        // 普通段落保留完整内容区供 PPT 换行；混排/匿名 flex 项使用实测文字位置。
        let frame = content;
        if (mixed || content.w <= 0 || content.h <= 0) {
          frame = measured;
          style.verticalAlign = "middle";
        }
        const sizes = group.filter(r => r.text.trim()).map(r => r.style.fontSize);
        const smallest = Math.min(...sizes);
        if (smallest < minFont) issue(textId, "smallFont", `最小字号 ${smallest}px，低于 ${minFont}px`);
        const text = group.map(r => r.text).join("");
        // 同一行的不同字体或行内片段可产生多个矩形，按纵向重叠判断是否只有一行。
        const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
        if (rects.length && !/[\r\n]/.test(text)) {
          const top = Math.max(...rects.map(r => r.top));
          const bottom = Math.min(...rects.map(r => r.bottom));
          if (bottom - top > Math.min(...rects.map(r => r.height)) / 2) style.wordWrap = false;
        }
        nodes.push({id: textId, elementId: id, type: "text", ...frame, style, text, runs: group});
      }
      function inline(parent, cs) {
        for (const child of parent.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) {
            let text = child.data;
            if (["normal", "nowrap", "pre-line"].includes(cs.whiteSpace)) {
              text = cs.whiteSpace === "pre-line"
                ? text.replace(/[ \t\f]+/g, " ").replace(/ ?\n ?/g, "\n")
                : text.replace(/[ \t\r\n\f]+/g, " ");
              if (!runs.length || /[ \n]$/.test(runs.at(-1).text)) text = text.replace(/^ /, "");
            }
            if (!text) continue;
            if (!runs.length) first = child;
            last = child;
            runs.push({text, style: font(cs, id)});
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            const c = getComputedStyle(child);
            if (c.display === "none" || c.visibility !== "visible" || c.opacity === "0") continue;
            if (child.tagName === "BR") {
              inspectRole(child, c, child.id || id);
              if (["normal", "nowrap", "pre-line"].includes(cs.whiteSpace)) trimSpace();
              if (!runs.length) first = child;
              last = child;
              runs.push({text: "\n", style: font(cs, id)});
            } else if (c.display === "inline" && !complex(child) && !(child instanceof HTMLImageElement)) {
              inspect(child, c, child.id || id, box(child.getBoundingClientRect()));
              if (c.backgroundColor !== "rgba(0, 0, 0, 0)" || c.borderWidth !== "0px" || c.verticalAlign !== "baseline") {
                unsupported(id, "行内背景、边框或基线偏移未还原");
              }
              inline(child, c);
            } else {
              mixed = true;
              flush();
              visit(child, c);
            }
          }
        }
      }
      inline(el, s);
      flush();
      if (s.display === "inline") return;
      const overflowX = el.scrollWidth > el.clientWidth + 1;
      const overflowY = el.scrollHeight > el.clientHeight + 1;
      // count 只统计本块直接拥有的文字和行内文字，不含子块。
      if (count && (overflowX || overflowY)) {
        issue(id, "textOverflow", `含文字的容器溢出：${el.scrollWidth}×${el.scrollHeight} > ${el.clientWidth}×${el.clientHeight}px`);
      } else if ((overflowX && s.overflowX !== "visible") || (overflowY && s.overflowY !== "visible")) {
        unsupported(id, "容器溢出内容的裁切或滚动未还原");
      }
    }
    visit(slide);
    return result;
  }
  return {title: document.title, pageSize: {width, height}, pages: slides.map(readPage), issues};
}
