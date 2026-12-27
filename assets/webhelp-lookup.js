(function () {
  "use strict";

  const get = id => document.getElementById("lookup" + id);
  const dialog = get("");
  const input = get("Query"), list = get("List"), detail = get("Detail");
  const kind = get("Kind"), source = get("Source"), saved = get("Saved"), options = get("Options");
  const peek = get("Peek");
  const narrow = matchMedia("(max-width: 767px)");

  function element(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function button(label, click, cls) {
    const node = element("button", cls, label);
    node.type = "button";
    node.addEventListener("click", click);
    return node;
  }

  function tool(label, click, path, cls = "") {
    const node = button("", click, "lookup-icon " + cls);
    node.title = label;
    node.setAttribute("aria-label", label);
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("class", "icon");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(icon.namespaceURI, "path");
    line.setAttribute("d", path);
    icon.append(line);
    node.append(icon);
    return node;
  }

  async function json(name) {
    const response = await fetch("assets/entries" + name + ".json", { credentials: "same-origin" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  const chunks = new Map();
  async function passage(row) {
    if (!chunks.has(row.kind)) {
      chunks.set(row.kind, json("-" + row.kind).catch(() => {
        chunks.delete(row.kind);
        return {};
      }));
    }
    const data = await chunks.get(row.kind);
    return data[row.url] || "";
  }

  function linkFor(row) {
    const link = new URL(location.href);
    link.hash = "";
    link.search = "";
    link.searchParams.set("page", row.url);
    return link.href;
  }

  function summary(row) {
    if (row.kind === "monster") return row.tags.slice(0, 2).concat("CR " + row.tags.at(-1)).join(" · ");
    if (row.kind === "spell") {
      const level = row.tags.find(tag => /^(戏法|.环)$/.test(tag));
      return [level, ...row.tags.slice(0, 2), row.tags.includes("专注") ? "专注" : ""].filter(Boolean).join(" · ");
    }
    return row.tags.join(" · ");
  }

  let peekTimer, hideTimer;
  function dismiss() {
    clearTimeout(peekTimer);
    clearTimeout(hideTimer);
    peek.hidden = true;
    peek.replaceChildren();
  }

  function place(doc, rect) {
    const frame = doc.defaultView.frameElement.getBoundingClientRect();
    const box = peek.getBoundingClientRect();
    const below = frame.top + rect.bottom + 6;
    const above = frame.top + rect.top - box.height - 6;
    const top = below + box.height <= innerHeight - 8 ? below : Math.max(8, above);
    peek.style.left = Math.max(8, Math.min(innerWidth - box.width - 8, frame.left + rect.left)) + "px";
    peek.style.top = top + "px";
  }

  function revealQuote(doc) {
    const quote = new URLSearchParams(location.hash.slice(1)).get("quote");
    if (!quote || quote.length > 500) return;
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let text = "";
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.closest("script,style,noscript,button,textarea")) continue;
      nodes.push({ node, start: text.length });
      text += node.data;
    }
    const start = text.indexOf(quote);
    if (start < 0) return;
    const end = start + quote.length;
    const first = nodes.find(item => item.start + item.node.length > start);
    const last = nodes.find(item => item.start + item.node.length >= end);
    const range = doc.createRange();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    first.node.parentElement.scrollIntoView({ block: "center" });
    const selection = doc.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function bindTopic(doc, library, settings, inspect, search, navigate) {
    if (!doc.body || !doc.location.pathname.includes("/topics/")) return;
    dismiss();
    const view = doc.defaultView;
    const base = new URL("topics/", location.href).href;
    const path = decodeURIComponent(doc.location.pathname.split("/topics/").pop());
    const targets = new WeakMap();
    for (const node of doc.querySelectorAll("u, a[href*='#'], h2[id], h3[id], h4[id], h5[id], h6[id]")) {
      if (node.closest("button, [contenteditable], .quickref-preview, tr[tags]")) continue;
      let row;
      if (node.tagName === "U") {
        if (node.closest("a")) continue;
        const edition = path.startsWith("玩家手册/") ? "PHB14" :
          path.startsWith("玩家手册2024/") ? "PHB24" : settings.edition;
        row = library.resolve(node.textContent.trim(), edition);
      } else if (node.tagName === "A") {
        if (!node.href.startsWith(base)) continue;
        try { row = library.byUrl.get(decodeURIComponent(node.href.slice(base.length))); } catch (error) {}
      } else {
        row = library.byUrl.get(path + "#" + node.id);
      }
      if (!row) continue;
      targets.set(node, row);
      node.setAttribute("data-lookup-term", "");
      if (node.tagName !== "A" && !node.querySelector("a[href]")) {
        node.tabIndex = 0;
        node.setAttribute("aria-haspopup", "dialog");
        node.title = "查看词条 · " + row.name;
      }
    }
    const term = event => event.target.closest?.("[data-lookup-term]");
    doc.addEventListener("pointerover", event => {
      const node = term(event);
      const row = targets.get(node);
      if (!row || !settings.hover || event.pointerType !== "mouse" || node.contains(event.relatedTarget)) return;
      dismiss();
      peekTimer = setTimeout(async () => {
        if (dialog.open || !doc.getSelection()?.isCollapsed) return;
        const text = element("div", "lookup-excerpt", "正在读取原文…");
        peek.append(element("strong", "", row.name + " · " + row.source), text,
          button("查看词条", () => inspect(row)));
        peek.hidden = false;
        place(doc, node.getBoundingClientRect());
        const preview = await window.WebHelpPreview(row, navigate).catch(() => null);
        if (!peek.contains(text)) return;
        if (preview) {
          text.replaceChildren(preview.host);
          await preview.ready;
        } else {
          text.classList.add("lookup-plain");
          text.textContent = await passage(row) || summary(row);
        }
        if (!peek.contains(text) || !view.frameElement) return;
        place(doc, node.getBoundingClientRect());
      }, 260);
    });
    doc.addEventListener("pointerout", event => {
      const node = term(event);
      if (node && !node.contains(event.relatedTarget)) {
        clearTimeout(peekTimer);
        hideTimer = setTimeout(dismiss, 220);
      }
    });
    function activate(event) {
      const node = term(event);
      if (!targets.has(node) || event.target.closest("a[href]") || !doc.getSelection()?.isCollapsed) return;
      event.preventDefault();
      inspect(targets.get(node));
    }
    doc.addEventListener("click", activate);
    doc.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") activate(event);
      if (event.key === "Escape") dismiss();
    });
    doc.addEventListener("pointerdown", dismiss);
    doc.addEventListener("scroll", dismiss, { passive: true });
    doc.addEventListener("selectionchange", () => {
      clearTimeout(peekTimer);
      const selection = doc.getSelection();
      if (!selection || selection.isCollapsed) return dismiss();
      peekTimer = setTimeout(() => {
        if (!selection.rangeCount || dialog.open || !view.frameElement) return;
        const range = selection.getRangeAt(0);
        const quote = range.toString().trim();
        if (!quote || quote.length > 500) return;
        dismiss();
        if (quote.length <= 60) peek.append(button("查词", () => search(quote)));
        const link = linkFor({ url: path }) + "#quote=" + encodeURIComponent(quote);
        peek.append(button("复制引用", async () => {
          const value = `${quote}\n\n《${doc.title}》 · ${path}\n${link}`;
          try {
            await navigator.clipboard.writeText(value);
            peek.replaceChildren(element("span", "", "已复制引用"));
            hideTimer = setTimeout(dismiss, 1500);
          } catch (error) {
            window.prompt("复制引用", value);
          }
        }));
        peek.hidden = false;
        place(doc, range.getBoundingClientRect());
      }, 300);
    });
    revealQuote(doc);
  }

  window.WebHelpLookup = function (shell) {
    if (!dialog.showModal || !window.WebHelpLibrary || !window.WebHelpPreview || !window.fetch) return null;
    let library, results = [], position = -1, shown = 0, trail = [];
    let pinnedOnly = false, comparison = false, changedOnly = false;
    let generation = 0, toast, restoring = false;
    const attached = new WeakSet();
    const settings = load();

    function load() {
      let data;
      try { data = JSON.parse(shell.read("library")); } catch (error) {}
      const strings = items => Array.isArray(items) ? items.filter(item => typeof item === "string") : [];
      return {
        edition: data?.edition === "PHB14" ? "PHB14" : "PHB24",
        excluded: strings(data?.excluded),
        recent: strings(data?.recent).slice(0, 20),
        pins: strings(data?.pins),
        notes: data?.notes && typeof data.notes === "object" && !Array.isArray(data.notes) ? data.notes : {},
        queries: Array.isArray(data?.queries) ? data.queries.filter(q =>
          q && [q.text, q.kind, q.source].every(v => typeof v === "string")) : [],
        hover: data?.hover !== false
      };
    }

    function notice(message) {
      clearTimeout(toast);
      get("Status").hidden = false;
      get("Status").textContent = message;
      toast = setTimeout(() => { get("Status").hidden = true; }, 2400);
    }

    function store() {
      if (!shell.write("library", JSON.stringify(settings))) notice("存储不可用，本次更改仅在当前页面有效");
    }

    async function copy(text) {
      try {
        await navigator.clipboard.writeText(text);
        notice("已复制");
      } catch (error) {
        const field = element("textarea", "lookup-copy");
        field.readOnly = true;
        field.value = text;
        field.setAttribute("aria-label", "手动复制");
        detail.prepend(field);
        field.select();
        field.addEventListener("blur", () => field.remove(), { once: true });
        notice("剪贴板不可用，请手动复制选中文本");
      }
    }

    function visit(row) {
      settings.recent = [row.url, ...settings.recent.filter(url => url !== row.url)].slice(0, 20);
      store();
      close();
      shell.navigate(row.url);
    }

    function navigate(path) {
      const entry = library.byUrl.get(path);
      if (dialog.open && entry) return follow(entry);
      dismiss();
      if (dialog.open) close();
      shell.navigate(path);
    }

    function close() {
      restoring = true;
      dialog.close();
      restoring = false;
      generation++;
      shell.input.value = "";
      shell.input.blur();
    }

    function fullText() {
      const query = input.value.trim();
      close();
      shell.fullText(query);
    }

    function setOptions(visible) {
      options.hidden = !visible;
      get("Filters").setAttribute("aria-expanded", String(visible));
      if (!visible) return;
      options.replaceChildren();
      const tools = element("div", "lookup-actions");
      const edition = element("select");
      edition.setAttribute("aria-label", "优先规则版本");
      edition.add(new Option("优先 2024", "PHB24"));
      edition.add(new Option("优先 2014", "PHB14"));
      edition.value = settings.edition;
      edition.onchange = () => { settings.edition = edition.value; store(); refresh(); };
      const hover = element("label");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = settings.hover;
      checkbox.onchange = () => { settings.hover = checkbox.checked; store(); };
      hover.append(checkbox, "正文悬停预览");
      tools.append(edition, hover, button("保存查询", () => {
        const q = { text: input.value.trim(), kind: kind.value, source: source.value };
        if (!q.text && !q.kind && !q.source) return notice("请先输入关键词或选择筛选条件");
        if (settings.queries.some(item => item.text === q.text && item.kind === q.kind && item.source === q.source)) {
          return notice("已收藏此查询");
        }
        settings.queries.push(q);
        store();
        setOptions(true);
      }), button("清除最近查阅", () => { settings.recent = []; store(); refresh(); }));
      options.append(tools);
      for (const q of settings.queries) {
        const line = element("div", "lookup-actions");
        const title = [q.text, library.kinds[q.kind], q.source].filter(Boolean).join(" · ");
        line.append(button(title, () => {
          input.value = q.text;
          kind.value = q.kind;
          source.value = q.source;
          pinnedOnly = false;
          setOptions(false);
          refresh();
        }), button("移除", () => {
          settings.queries = settings.queries.filter(item => item !== q);
          store();
          setOptions(true);
        }));
        options.append(line);
      }
      const books = element("details");
      books.append(element("summary", "", "我的规则集 · " + allowed().size + " 个来源"));
      const grid = element("div", "lookup-books");
      function include(values) {
        settings.excluded = values;
        store();
        setOptions(true);
        options.querySelector("details").open = true;
        refresh();
      }
      books.append(button("全部启用", () => include([])),
        button("仅新版核心", () => include([...library.sources].filter(s => !["PHB24", "MM25", "DMG24"].includes(s)))));
      for (const book of [...library.sources].sort()) {
        const label = element("label");
        const check = element("input");
        check.type = "checkbox";
        check.checked = !settings.excluded.includes(book);
        check.onchange = () => {
          if (check.checked) settings.excluded = settings.excluded.filter(s => s !== book);
          else settings.excluded.push(book);
          store();
          books.querySelector("summary").textContent = "我的规则集 · " + allowed().size + " 个来源";
          refresh();
        };
        label.append(check, book);
        grid.append(label);
      }
      books.append(grid);
      options.append(books);
    }

    function allowed() {
      return new Set([...library.sources].filter(s => !settings.excluded.includes(s)));
    }

    function refresh() {
      const query = input.value.trim();
      const subset = pinnedOnly ? settings.pins.map(url => library.byUrl.get(url)).filter(Boolean) : null;
      const recent = !pinnedOnly && !query && !kind.value && !source.value;
      // Explicit source and saved entries always remain reachable outside the ruleset.
      results = library.search(query, { kind: kind.value, source: source.value, subset,
        edition: settings.edition, allowed: pinnedOnly || source.value ? null : allowed() });
      if (recent && settings.recent.length) {
        const order = new Map(settings.recent.map((url, i) => [url, i]));
        results.sort((a, b) => (order.get(a.url) ?? 99) - (order.get(b.url) ?? 99));
      }
      saved.setAttribute("aria-pressed", String(pinnedOnly));
      saved.textContent = "屏风 " + settings.pins.length;
      source.options[0].textContent = settings.excluded.length ? "我的规则集" : "全部来源";
      list.replaceChildren();
      list.scrollTop = 0;
      position = -1;
      shown = 0;
      trail = [];
      comparison = false;
      dialog.classList.remove("reading", "comparing");
      get("Count").textContent = (pinnedOnly ? "已固定" : recent && settings.recent.length ?
        "最近查阅优先" : "词条") + " · " + results.length;
      input.removeAttribute("aria-activedescendant");
      if (!results.length) {
        generation++;
        const message = pinnedOnly && !settings.pins.length ? "屏风暂无词条" : "没有匹配的词条";
        list.append(element("p", "lookup-empty", message), button("转到全文搜索", fullText, "lookup-link"));
        detail.replaceChildren();
        return;
      }
      appendRows();
      select(0);
    }

    function appendRows() {
      const end = Math.min(results.length, shown + 40);
      while (shown < end) {
        const index = shown++;
        const row = results[index];
        const option = button("", () => {
          select(index, true);
          detail.focus({ preventScroll: true });
        }, "lookup-row");
        option.id = "lookupRow" + index;
        option.tabIndex = -1;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.setAttribute("aria-posinset", index + 1);
        option.setAttribute("aria-setsize", results.length);
        option.append(element("strong", "", row.name), element("span", "lookup-edition", row.source),
          element("small", "", [row.english, summary(row)].filter(Boolean).join(" · ")));
        list.append(option);
      }
    }

    function select(index, reading) {
      if (!results[index]) return;
      while (index >= shown) appendRows();
      list.children[position]?.setAttribute("aria-selected", "false");
      position = index;
      const option = list.children[index];
      option.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
      trail = [results[index]];
      comparison = false;
      dialog.classList.toggle("reading", Boolean(reading));
      render();
    }

    function follow(row) {
      if (!row) return;
      trail.push(row);
      comparison = false;
      dialog.classList.add("reading");
      render();
      detail.focus({ preventScroll: true });
    }

    function back() {
      if (comparison) {
        comparison = false;
        render();
      } else if (trail.length > 1) {
        trail.pop();
        render();
      } else if (narrow.matches && dialog.classList.contains("reading")) {
        dialog.classList.remove("reading");
        input.focus({ preventScroll: true });
        list.children[position]?.scrollIntoView({ block: "nearest" });
      } else close();
    }

    function pin(row) {
      const index = settings.pins.indexOf(row.url);
      if (index < 0) settings.pins.unshift(row.url);
      else settings.pins.splice(index, 1);
      store();
      saved.textContent = "屏风 " + settings.pins.length;
      if (pinnedOnly && index >= 0) refresh();
      else render();
    }

    function related(label, rows) {
      if (!rows.length) return;
      const group = element("details", "lookup-related");
      group.append(element("summary", "", label + " · " + rows.length));
      group.addEventListener("toggle", () => {
        if (!group.open || group.children.length > 1) return;
        let offset = 0;
        const more = button("显示更多", expand);
        function expand() {
          more.remove();
          for (const row of rows.slice(offset, offset + 24)) {
            group.append(button(row.name + " · " + row.source, () => follow(row)));
          }
          offset += 24;
          if (offset < rows.length) group.append(more);
        }
        expand();
      });
      detail.append(group);
    }

    function compare(row, text, other, otherText) {
      const old = row.source === "PHB14" ? row : other;
      const current = row === old ? other : row;
      const diff = window.WebHelpLibrary.differences(row === old ? text : otherText, row === old ? otherText : text);
      const switcher = button(changedOnly ? "显示全部" : "只看差异", () => {
        changedOnly = !changedOnly;
        render();
      });
      detail.append(switcher);
      const grid = element("div", "lookup-diff");
      for (const entry of [old, current]) {
        grid.append(button(entry.source + " · " + entry.name, () => visit(entry), "lookup-edition"));
      }
      for (const line of diff) {
        if (line.same && changedOnly) continue;
        grid.append(element("div", line.same ? "" : "lookup-removed", line.left || "无对应段落"),
          element("div", line.same ? "" : "lookup-added", line.right || "无对应段落"));
      }
      detail.append(grid);
      if (!diff.some(line => !line.same)) detail.append(element("p", "", "未发现文本差异"));
    }

    async function render(whole = false) {
      const request = ++generation;
      const row = trail.at(-1);
      const other = library.byUrl.get(row.other);
      const pinned = settings.pins.includes(row.url);
      dialog.classList.toggle("comparing", comparison);
      detail.classList.toggle("lookup-whole", whole);
      detail.replaceChildren();
      detail.scrollTop = 0;
      const actions = element("div", "lookup-actions");
      const nested = trail.length > 1 || comparison;
      actions.append(tool(nested ? "返回" : "返回列表", back, "m12 5-7 7 7 7M5 12h15", nested ? "" : "lookup-return"));
      actions.append(button("打开原文", () => visit(row), "lookup-primary"));
      if (other && !comparison) actions.append(button("版本对照", () => { comparison = true; render(); }));
      actions.append(button(pinned ? "取消固定" : "固定到屏风", () => pin(row)),
        tool("复制链接", () => copy(linkFor(row)), "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"));
      detail.append(actions, element("h2", "", row.name), element("div", "lookup-subtitle",
        [row.english, library.kinds[row.kind], row.source].filter(Boolean).join(" · ")));
      const pending = element("p", "lookup-caption", "正在读取原文…");
      detail.append(pending);
      if (narrow.matches && !dialog.classList.contains("reading")) return;
      const preview = comparison ? null : await window.WebHelpPreview(row, navigate, whole).catch(() => null);
      if (generation !== request) return;
      const [text, otherText] = await Promise.all([
        !preview || row.kind === "spell" ? passage(row) : "", comparison ? passage(other) : ""
      ]);
      if (generation !== request) return;
      pending.remove();
      if ((!preview && !text) || (comparison && !otherText)) {
        detail.append(element("p", "", "预览暂不可用，可打开原文查看。"), button("重试", () => render(whole)));
        return;
      }
      if (comparison) return compare(row, text, other, otherText);
      if (preview && !preview.standalone) {
        actions.append(button(whole ? "仅看词条" : "查看整页", () => render(!whole)));
      }
      const body = preview ? preview.host : element("div", "lookup-plain", text);
      body.classList.add("lookup-text");
      detail.append(body);
      if (!preview) {
        detail.append(element("p", "lookup-caption", "原文加载失败，暂时显示纯文本。"),
          button("重试", () => render(whole)));
      }
      const quoteButton = tool("复制引用", () => {
        const content = body.shadowRoot?.querySelector("body") || body;
        const selection = body.shadowRoot?.getSelection?.() || window.getSelection();
        const quote = selection && content.contains(selection.anchorNode) && content.contains(selection.focusNode) ?
          selection.toString().trim() : "";
        copy(`${quote || content.innerText.trim()}\n\n《${row.source}》${row.name} · ${row.url.split("#")[0]}\n${linkFor(row)}`);
      }, "M8 8h13v13H8zM16 5V3H3v13h2M12 12h5M12 16h4");
      quoteButton.onmousedown = event => event.preventDefault();
      actions.append(quoteButton);
      if (preview) {
        await preview.ready;
        if (generation !== request) return;
        if (whole && preview.anchor) {
          detail.scrollTop = preview.anchor.getBoundingClientRect().top -
            detail.getBoundingClientRect().top - actions.offsetHeight - 24;
        }
      }
      if (row.kind === "spell") {
        for (const area of window.WebHelpVisuals.areas(text)) {
          detail.append(window.WebHelpVisuals.diagram(area, element));
        }
      }
      if (pinned || settings.notes[row.url]) {
        const note = element("textarea", "lookup-note");
        note.placeholder = "本地批注";
        note.setAttribute("aria-label", "本地批注");
        note.maxLength = 4000;
        note.value = settings.notes[row.url] || "";
        note.oninput = () => {
          if (note.value) settings.notes[row.url] = note.value;
          else delete settings.notes[row.url];
          store();
        };
        detail.append(note);
      }
      const tags = element("div", "lookup-tags");
      for (const tag of row.tags) tags.append(button(tag, () => {
        kind.value = row.kind;
        source.value = "";
        input.value = tag;
        pinnedOnly = false;
        refresh();
        input.focus();
      }));
      detail.append(tags);
      const edition = /^PHB(14|24)$/.test(row.source) ? row.source : settings.edition;
      const outgoing = row.mentions.map(name => library.resolve(name, edition)).filter(Boolean);
      const incoming = library.backlinks.get(row.name) || [];
      if (incoming.length || outgoing.length) {
        detail.append(window.WebHelpVisuals.graph(row, incoming, outgoing, follow, element, button));
      }
      related("文中提及", outgoing);
      related("提及此名称的词条", incoming);
    }

    function open(query, shelf = false) {
      if (dialog.open) { input.focus(); input.select(); return; }
      dismiss();
      input.value = query || "";
      kind.value = source.value = "";
      pinnedOnly = shelf;
      get("Status").hidden = true;
      setOptions(false);
      dialog.showModal();
      refresh();
      if (!shelf) { input.focus(); input.select(); }
      else saved.focus();
    }

    function attach(doc) {
      // The index and the iframe can finish in either order. Never mark a
      // partially parsed document as bound; the frame load will retry it.
      if (!doc?.body || doc.readyState !== "complete" || !library || attached.has(doc)) return;
      attached.add(doc);
      bindTopic(doc, library, settings, row => {
        open(row.name);
        const index = results.indexOf(row);
        if (index >= 0) select(index, true);
        else follow(row);
        detail.focus({ preventScroll: true });
      }, open, navigate);
    }

    function init(data) {
      library = window.WebHelpLibrary.create(data);
      if (!library.rows.length) return;
      for (const book of [...library.sources].sort()) source.add(new Option(book, book));
      get("Shelf").hidden = false;
      peek.onpointerenter = () => clearTimeout(hideTimer);
      peek.onpointerleave = () => { hideTimer = setTimeout(dismiss, 220); };
      window.addEventListener("resize", dismiss);
      document.addEventListener("pointerdown", event => { if (!peek.contains(event.target)) dismiss(); });
      get("Shelf").onclick = () => open("", true);
      shell.input.placeholder = "查词条或全文搜索…";
      if (narrow.matches) input.placeholder = "查找词条…";
      shell.input.setAttribute("aria-haspopup", "dialog");
      shell.input.addEventListener("focus", () => { if (!restoring) open(shell.input.value); });
      get("Close").onclick = close;
      get("Full").onclick = fullText;
      get("Filters").onclick = () => setOptions(options.hidden);
      saved.onclick = () => {
        pinnedOnly = !pinnedOnly;
        input.value = kind.value = source.value = "";
        refresh();
      };
      get("Form").onsubmit = event => {
        event.preventDefault();
        if (input.value.trim() && position >= 0) visit(results[position]);
        else fullText();
      };
      dialog.addEventListener("cancel", event => {
        event.preventDefault();
        if (!options.hidden) setOptions(false);
        else back();
      });
      dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
      });
      const help = shell.input.form.querySelector(".global-search-help").cloneNode(true);
      help.className = "lookup-help";
      dialog.append(help);
      input.oninput = kind.onchange = source.onchange = refresh;
      input.onkeydown = event => {
        if (event.isComposing) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          select(Math.max(0, Math.min(results.length - 1, position + (event.key === "ArrowDown" ? 1 : -1))));
        } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          fullText();
        }
      };
      list.onscroll = () => {
        if (list.scrollTop + list.clientHeight > list.scrollHeight - 240) appendRows();
      };
      narrow.addEventListener("change", () => {
        input.placeholder = narrow.matches ? "查找词条…" : "词条、中英文名、拼音首字母或筛选条件";
        if (dialog.open && trail.length) render();
      });
      attach(shell.frame.contentDocument);
    }

    json("").then(init).catch(() => {
      library = null;
      get("Shelf").hidden = true;
    });
    return { open, attach, ready: () => Boolean(library?.rows.length) };
  };
})();
