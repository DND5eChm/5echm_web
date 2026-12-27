(function () {
  "use strict";

  const topics = new URL("topics/", location.href);
  const pages = new Map();
  const headings = "h1,h2,h3,h4,h5,h6";

  // Keep a few recently read chapters, not a second copy of the whole book.
  function load(url) {
    if (pages.has(url.href)) return pages.get(url.href);
    if (pages.size >= 8) pages.delete(pages.keys().next().value);
    const request = fetch(url, { mode: "same-origin" }).then(async response => {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return new DOMParser().parseFromString(await response.text(), "text/html");
    }).catch(error => {
      if (pages.get(url.href) === request) pages.delete(url.href);
      throw error;
    });
    pages.set(url.href, request);
    return request;
  }

  function section(doc, row, id, whole) {
    const targets = doc.querySelectorAll("#" + CSS.escape(id));
    const anchor = [...targets].find(node => node.textContent.includes(row.name)) ||
      targets[0] || doc.getElementsByName(id)[0];
    if (!anchor) throw new Error("Missing entry anchor");
    const heading = anchor.closest(headings) || anchor;
    const card = heading.closest(".stat-block");
    // Illustrations and introductory text can be siblings of the stat block.
    const standalone = card && doc.querySelectorAll(".stat-block").length === 1;
    const body = doc.createElement("body");
    if (whole || standalone) {
      body.append(...[...doc.body.childNodes].map(node => node.cloneNode(true)));
    } else if (card) {
      body.append(card.cloneNode(true));
    } else {
      // Include bare text after a table as well as paragraphs and subheadings.
      for (let node = heading.nextSibling; node; node = node.nextSibling) {
        if (node.matches?.(headings) && node.tagName <= heading.tagName) break;
        body.append(node.cloneNode(true));
      }
    }
    if (!body.textContent.trim() && !body.querySelector("img")) throw new Error("Empty entry");
    return { body, standalone };
  }

  function local(raw, base) {
    if (!raw) return null;
    try {
      const url = new URL(raw, base);
      if (url.href.startsWith(topics.href)) return url;
    } catch (error) {}
    return null;
  }

  function prepare(body, url, navigate) {
    // Import only reading content. Never run a topic's scripts or event handlers
    // inside the shell, or let a relative resource resolve against index.htm.
    const tags = /^(A|ABBR|B|BLOCKQUOTE|BR|CAPTION|CENTER|CITE|CODE|COL|COLGROUP|DD|DEL|DIV|DL|DT|EM|FIGURE|FIGCAPTION|FONT|H[1-6]|HR|I|IMG|INS|KBD|LI|MARK|OL|P|PRE|Q|S|SMALL|SPAN|STRIKE|STRONG|SUB|SUP|TABLE|TBODY|TD|TFOOT|TH|THEAD|TR|U|UL|WBR)$/;
    const attributes = /^(id|class|title|alt|lang|dir|align|valign|colspan|rowspan|scope|width|height|border|cellspacing|cellpadding|bgcolor|color|face|size|start|type)$/;
    for (const node of body.querySelectorAll("*")) {
      if (!tags.test(node.tagName)) {
        if (node.matches("script,style,noscript,template,object,iframe,svg,math")) node.remove();
        else node.replaceWith(...node.childNodes);
        continue;
      }
      const resource = local(node.getAttribute(node.tagName === "IMG" ? "src" : "href"), url);
      for (const name of node.getAttributeNames()) {
        if (name === "style") {
          for (const key of Array.from(node.style)) {
            if (!/^(font|color|background-color|text-|border|padding|margin|width|height|vertical-align)/.test(key) ||
                /url\s*\(/i.test(node.style.getPropertyValue(key))) node.style.removeProperty(key);
          }
        } else if (!attributes.test(name)) node.removeAttribute(name);
      }
      if (node.tagName === "IMG" && resource) {
        node.src = resource.href;
        node.loading = "lazy";
      }
      if (node.tagName === "A" && resource && /\.html?$/i.test(resource.pathname)) {
        const path = decodeURIComponent(resource.href.slice(topics.href.length));
        const link = new URL(location.pathname, location.href);
        link.searchParams.set("page", path);
        node.href = link.href;
        node.onclick = event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigate(path);
        };
      }
    }
    for (const table of body.querySelectorAll("table")) {
      if (table.parentElement.closest("table")) continue;
      if (table.querySelector(".stat-block") && table.querySelector("img")) {
        table.classList.add("preview-illustrated");
        continue;
      }
      if (!table.closest(".stat-block")) table.classList.add("table-enhanced");
      const scroll = body.ownerDocument.createElement("div");
      scroll.className = "webhelp-table-scroll";
      scroll.tabIndex = 0;
      table.replaceWith(scroll);
      scroll.append(table);
    }
  }

  window.WebHelpPreview = async function (row, navigate, whole = false) {
    const [path, id] = row.url.split("#");
    const url = local(path, topics);
    if (!url) throw new Error("Invalid topic");
    const doc = await load(url);
    const { body, standalone } = section(doc, row, id, whole);
    prepare(body, url, navigate);
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    const html = document.createElement("html");
    html.className = "webhelp-topic-document webhelp-preview";
    html.dataset.webhelpTheme = document.documentElement.dataset.resolvedTheme;
    html.style.setProperty("--webhelp-font-size", "var(--topic-font-size, 16px)");
    const sheets = [];
    for (const sheet of doc.querySelectorAll("head link[rel=stylesheet], head style")) {
      if (sheet.tagName === "STYLE") {
        if (!/@import|url\s*\(|:host/i.test(sheet.textContent)) root.append(sheet.cloneNode(true));
        continue;
      }
      const source = local(sheet.getAttribute("href"), url);
      if (source && /\.css$/i.test(source.pathname)) sheets.push(source.href);
    }
    sheets.push("assets/webhelp-topic.css", "assets/content-enhance.css");
    const ready = Promise.all(sheets.map(href => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      const loaded = new Promise(resolve => { link.onload = link.onerror = () => resolve(); });
      root.append(link);
      return loaded;
    }));
    html.append(body);
    root.append(html);
    return { host, ready, standalone, anchor: root.getElementById(id) };
  };
})();
