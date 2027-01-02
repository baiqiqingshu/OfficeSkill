(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const {themes, base, scenes, titles, subtitles} = JSON.parse($("#config").textContent);
  const layouts = $("#layouts");
  const search = $("#search-input");
  const layoutSearch = $("#layout-search");
  const deckSearch = $("#deck-search");
  const box = $("#lightbox");
  const fit = $("#lb-fit");

  // Keep the export's html/body selector context, but not its global cascade.
  const source = new DOMParser().parseFromString($("#fab-source").content.textContent, "text/html");
  const pages = [...source.body.querySelectorAll(".slide")];
  const styles = [...source.querySelectorAll("style")].map(node => {
    node.textContent = node.textContent.replace(/:root\b/g, "html");
    return node;
  });
  function mount(host, slide) {
    const root = host.attachShadow({mode:"open"});
    const html = source.documentElement.cloneNode(false);
    const body = source.body.cloneNode(false);
    body.className = layouts.dataset.fabTheme;
    body.append(slide.cloneNode(true));
    html.append(body);
    root.append(...styles.map(style => style.cloneNode(true)), html);
  }
  all(".fab-card [data-open]").forEach(button => mount(button.querySelector(".fab-sheet"), pages[button.dataset.open]));

  function scale(canvas, width, height = Infinity) {
    const w = Number(canvas.dataset.w), h = Number(canvas.dataset.h);
    const ratio = Math.min(width / w, height / h, Number(canvas.dataset.max || Infinity));
    canvas.style.width = `${w * ratio}px`;
    canvas.style.height = `${h * ratio}px`;
    canvas.firstElementChild.style.transform = `scale(${ratio})`;
  }
  const observer = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      if (contentRect.width) scale(target.querySelector(".canvas"), contentRect.width);
    }
  });
  all(".slide-open").forEach(el => observer.observe(el));

  function press(selector, current) {
    all(selector).forEach(button => button.setAttribute("aria-pressed", button === current));
  }
  all("[data-view]").forEach(button => button.onclick = () => {
    const view = button.dataset.view;
    press("[data-view]", button);
    layouts.hidden = view !== "layouts";
    $("#legacy").hidden = !layouts.hidden;
    $("#examples").hidden = deckSearch.hidden = view !== "examples";
    $("#library").hidden = search.hidden = view !== "library";
    window.scrollTo(0, 0);
  });
  const fabCards = new Map(all(".fab-card").map(card => [card.dataset.pageId, card]));
  const folio = n => String(n).padStart(2, "0");
  function filterLayouts() {
    const ids = scenes[$("[data-scene][aria-pressed=true]").dataset.scene];
    const term = layoutSearch.value.trim().toLowerCase();
    let count = 0;
    fabCards.forEach((card, id) => {
      const slide = card.querySelector(".fab-sheet").shadowRoot.querySelector(".slide");
      const text = `${id} ${card.dataset.label} ${slide.textContent}`.toLowerCase();
      card.hidden = !ids.includes(id) || !text.includes(term);
      if (!card.hidden) count++;
    });
    $("#layout-count").textContent = count ? `${count} 个版式 · 点击放大，左右翻页` : "本场景无匹配版式，试试「全部」。";
  }
  layoutSearch.oninput = filterLayouts;
  filterLayouts();
  all("[data-scene]").forEach(button => button.onclick = () => {
    press("[data-scene]", button);
    const scene = button.dataset.scene;
    const ids = scenes[scene];
    const grid = $("#layouts .deck-pages");
    ids.forEach((id, index) => {
      const card = fabCards.get(id);
      const root = card.querySelector(".fab-sheet").shadowRoot;
      const number = folio(index + 1);
      card.querySelector("figcaption small").textContent = `FIG. ${number}`;
      if (id === "cover") {
        root.querySelector("h1").textContent = titles[scene];
        root.querySelector(".subtitle").textContent = subtitles[scene];
      } else {
        root.querySelector("header > :last-child").textContent = `${number} / ${folio(ids.length)}`;
      }
      grid.append(card);
    });
    filterLayouts();
  });
  all("[data-fab-theme-btn]").forEach(button => button.onclick = () => {
    press("[data-fab-theme-btn]", button);
    layouts.dataset.fabTheme = button.dataset.fabThemeBtn;
    all(".fab-card .fab-sheet").forEach(host => {
      host.shadowRoot.querySelector("body").className = layouts.dataset.fabTheme;
    });
  });

  // Only legacy previews use the component library's canonical hex substitution.
  const nodes = all("#legacy .surface [style]").map(node => [node, node.getAttribute("style"), !!node.closest(".comp-page")]);
  function theme(id) {
    const colors = themes[id].colors;
    const palette = new Map(Object.entries(base).map(([token, hex]) => [hex, colors[token]]));
    // Graphite's light text is designed for dark slides. Use its darker fills on white paper.
    const paper = id === "graphite" ? new Map([
      [base.INK, colors.BG_SOFT], [base.ACCENT, colors.ACCENT_FILL], [base.ACCENT_D, colors.ACCENT_FILL_D],
      [base.ACCENT_FILL, colors.ACCENT_FILL], [base.ACCENT_FILL_D, colors.ACCENT_FILL_D]
    ]) : palette;
    for (const [node, original, component] of nodes) {
      node.setAttribute("style", original.replace(/#[a-f\d]{6}\b|#[a-f\d]{3}\b/gi, hex => {
        const full = hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex;
        return (component ? paper : palette).get(full.toUpperCase()) || hex;
      }));
    }
    document.body.dataset.theme = id;
    const buttons = all("[data-theme-btn]");
    buttons.forEach(b => b.classList.toggle("active", b.dataset.themeBtn === id));
    press("[data-theme-btn]", buttons.find(b => b.dataset.themeBtn === id));
  }
  all("[data-theme-btn]").forEach(button => button.onclick = () => theme(button.dataset.themeBtn));
  theme(document.body.dataset.theme);
  const deckCards = all("#decks .slide-card").map(card => {
    const panel = card.closest(".deck-panel");
    const text = [panel.querySelector(".deck-meta").textContent, card.dataset.components, card.textContent];
    return {card, deck:panel.dataset.deckPanel, text:text.join(" ").toLowerCase()};
  });
  function filterDecks(button) {
    if (!button) return;
    press("[data-deck-tab]", button);
    const scope = button.dataset.deckTab;
    const term = deckSearch.value.trim().toLowerCase();
    let count = 0;
    deckCards.forEach(({card, deck, text}) => {
      const included = scope === "all" || scope === deck || (scope === "images" && card.hasAttribute("data-illustrated"));
      card.hidden = !included || !text.includes(term);
      if (!card.hidden) count++;
    });
    all("[data-deck-panel]").forEach(panel => panel.hidden = !panel.querySelector(".slide-card:not([hidden])"));
    $("#deck-count").textContent = count ? `${count} 页 · 点击放大，左右翻页` : "未找到匹配页面，请更换关键词或示例集。";
  }
  all("[data-deck-tab]").forEach(button => button.onclick = () => filterDecks(button));
  deckSearch.oninput = () => filterDecks($('[data-deck-tab="all"]'));
  filterDecks($("[data-deck-tab][aria-pressed=true]"));
  search.oninput = () => {
    const term = search.value.trim().toLowerCase();
    all(".comp-card").forEach(card => card.hidden = !card.dataset.search.includes(term));
    all(".lib-group").forEach(group => group.hidden = !group.querySelector(".comp-card:not([hidden])"));
    $("#search-empty").hidden = !!$(".lib-group:not([hidden])");
  };
  search.oninput();

  let toastTimer;
  all("[data-copy]").forEach(button => button.onclick = async () => {
    const text = button.dataset.copy;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const field = document.createElement("textarea");
      field.value = text;
      field.style.cssText = "position:fixed;top:-1000px";
      document.body.append(field);
      field.select();
      try { ok = document.execCommand("copy"); } catch { /* Clipboard unavailable. */ }
      field.remove();
      button.focus({preventScroll:true});
    }
    if (!ok) window.prompt("请手动复制元素 JSON", text);
    $("#toast").textContent = ok ? "已复制元素 JSON" : "";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("#toast").textContent = "", 1800);
  });

  let pending, current, origin, zoom;
  let mouse, suppressedCard;
  // Modal changes can emit boundary events without any actual pointer movement.
  function trackMouse(event) {
    if (event.pointerType !== "mouse") return;
    mouse = [event.clientX, event.clientY];
    if (suppressedCard && !box.open && !suppressedCard.contains(event.target)) suppressedCard = null;
  }
  document.addEventListener("pointermove", trackMouse, true);
  document.addEventListener("pointerdown", trackMouse, true);
  let hoverAfter = 0;
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const locked = () => box.dataset.mode === "locked";
  function resizePreview() {
    if (!fit.firstChild) return;
    const factor = locked() ? .96 : .66;
    scale(fit.firstChild, box.clientWidth * factor, Math.max(1, (box.clientHeight - 76) * factor));
  }
  function visibleCards() {
    return all(".slide-card").filter(card => !card.closest("[hidden]"));
  }
  function preview(card, lock) {
    clearTimeout(pending);
    const from = !locked() && motion.matches && fit.animate
      ? (box.open ? fit : card.querySelector(".canvas")).getBoundingClientRect() : null;
    zoom?.cancel();
    if (!locked()) {
      if (lock) {
        origin = card.querySelector(".slide-open");
        box.removeAttribute("open");
        box.dataset.mode = "locked";
        box.showModal();
      } else {
        box.dataset.mode = "hover";
        box.setAttribute("open", "");
      }
    }
    current = card;
    const canvas = card.querySelector(".canvas").cloneNode(true);
    const host = canvas.querySelector(".fab-sheet");
    if (host) mount(host, card.querySelector(".fab-sheet").shadowRoot.querySelector(".slide"));
    fit.replaceChildren(canvas);
    const cards = visibleCards();
    $("#lb-title").textContent = card.dataset.label;
    $("#lb-page").textContent = `${cards.indexOf(card) + 1} / ${cards.length}`;
    resizePreview();
    if (from?.width) {
      const to = fit.getBoundingClientRect();
      const dx = from.left - to.left + (from.width - to.width) / 2;
      const dy = from.top - to.top + (from.height - to.height) / 2;
      zoom = fit.animate([
        {transform:`translate(${dx}px, ${dy}px) scale(${from.width / to.width})`},
        {transform:"none"}
      ], {duration:230, easing:"cubic-bezier(.2,.8,.25,1)"});
    }
  }
  function close(explicit = true) {
    clearTimeout(pending);
    if (!box.open) return;
    zoom?.cancel();
    if (locked()) box.close();
    else box.removeAttribute("open");
    delete box.dataset.mode;
    fit.replaceChildren();
    origin?.focus({preventScroll:true});
    if (explicit) {
      // Hit-test only after the modal is gone, including when the user paged away.
      suppressedCard = mouse ? document.elementFromPoint(...mouse)?.closest(".slide-card") : current;
    }
    origin = current = null;
  }
  function dismissHover() {
    if (!locked()) close(false);
  }
  function step(delta) {
    const cards = visibleCards();
    preview(cards[(cards.indexOf(current) + delta + cards.length) % cards.length], true);
  }
  all(".slide-open").forEach(button => {
    const card = button.closest(".slide-card");
    card.onpointerleave = event => {
      if (event.pointerType !== "mouse" || box.open || card !== suppressedCard || !mouse) return;
      const {left, right, top, bottom} = card.getBoundingClientRect();
      const [x, y] = mouse;
      if (x < left || x >= right || y < top || y >= bottom) suppressedCard = null;
    };
    button.onpointermove = event => {
      if (event.pointerType !== "mouse" || box.open || event.buttons || card === suppressedCard ||
          performance.now() < hoverAfter) return;
      clearTimeout(pending);
      pending = setTimeout(() => {
        if (button.matches(":hover") && !locked()) preview(card, false);
      }, 1100);
    };
    button.onpointerleave = dismissHover;
    button.onclick = () => preview(card, true);
  });
  function scrolling() {
    hoverAfter = performance.now() + 250;
    dismissHover();
  }
  window.addEventListener("wheel", scrolling, {passive:true});
  window.addEventListener("scroll", scrolling, {passive:true, capture:true});
  window.addEventListener("blur", dismissHover);
  window.addEventListener("resize", resizePreview);
  box.oncancel = event => { event.preventDefault(); close(); };
  box.onclick = event => {
    const button = event.target.closest("button");
    if (button?.hasAttribute("data-lb-prev")) return step(-1);
    if (button?.hasAttribute("data-lb-next")) return step(1);
    if (event.target === box || fit.contains(event.target) || button?.hasAttribute("data-lb-close")) close();
  };
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") close();
    else if (box.open && ["ArrowLeft","ArrowRight"].includes(event.key)) {
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    } else if (!box.open && event.key === "/" && !event.target.matches("input,textarea")) {
      event.preventDefault();
      (layouts.hidden ? ($("#library").hidden ? deckSearch : search) : layoutSearch).focus();
    }
  });
})();
