(function (root) {
  "use strict";

  // Use only explicit measurements, never infer a radius from casting distance.
  function areas(text) {
    const shapes = new Map();
    const pattern = /半径\s*(\d+)\s*尺(?:[、，]高\s*\d+\s*尺)?的?(球状|球形|柱状|圆柱)|(\d+)\s*尺的?(锥状|锥形|立方|光环)|(\d+)\s*尺长[、，]\s*(\d+)\s*尺宽的?线状/g;
    for (const match of text.matchAll(pattern)) {
      const length = Number(match[1] || match[3] || match[5]);
      const width = Number(match[6] || 0);
      if (length < 1 || length > 500 || width > 500) continue;
      const shape = match[2] || match[4] || "线状";
      const label = match[0].replace(/\s/g, "");
      shapes.set(label, { label, shape, length, width });
    }
    return [...shapes.values()];
  }

  function svg(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  }

  function diagram(area, element) {
    const { length, width, shape, label } = area;
    const panel = element("details", "lookup-related lookup-area");
    panel.append(element("summary", "", "范围示意 · " + label));
    const cone = shape.startsWith("锥");
    const line = shape === "线状";
    const square = shape === "立方";
    const step = Math.max(length, width) > 100 ? 10 : 5;
    const extent = Math.ceil(Math.max(length, width) / step + 2) * step;
    const grid = svg("svg", {
      viewBox: `${-extent} ${-extent} ${extent * 2} ${extent * 2}`,
      role: "img", "aria-label": label + "，俯视示意"
    });
    let lines = "";
    for (let i = -extent; i <= extent; i += step) {
      lines += `M${i} ${-extent}V${extent}M${-extent} ${i}H${extent}`;
    }
    const figure = svg("g", { class: "area-shape" });
    if (cone) figure.append(svg("path", { d: `M0 0L${length} ${-length / 2}v${length}Z` }));
    else if (line) figure.append(svg("rect", { x: 0, y: -width / 2, width: length, height: width }));
    else if (square) figure.append(svg("rect", { x: -length / 2, y: -length / 2, width: length, height: length }));
    else figure.append(svg("circle", { r: length }));
    const origin = svg("g", {});
    origin.append(figure, svg("circle", { r: extent / 44, fill: "currentColor" }));
    grid.append(svg("path", { d: lines, class: "area-grid" }), origin);
    const tools = element("div", "lookup-actions");
    const caption = element("span", "lookup-caption", "俯视 · 每格 " + step + " 尺");
    const rotate = element("input");
    rotate.type = "range";
    rotate.min = "0";
    rotate.max = "360";
    rotate.step = "5";
    rotate.value = "0";
    rotate.setAttribute("aria-label", "旋转范围");
    rotate.oninput = () => figure.setAttribute("transform", `rotate(${rotate.value})`);
    tools.append(caption);
    if (cone || line || square) tools.append(rotate);
    const reset = element("button", "", "复位");
    reset.type = "button";
    reset.onclick = () => {
      origin.removeAttribute("transform");
      rotate.value = "0";
      rotate.oninput();
    };
    tools.append(reset);
    function move(event) {
      const transform = grid.getScreenCTM();
      if (!transform) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
      const snap = v => Math.max(-extent + step, Math.min(extent - step, Math.round(v / step) * step));
      origin.setAttribute("transform", `translate(${snap(point.x)} ${snap(point.y)})`);
    }
    grid.onpointerdown = event => {
      grid.setPointerCapture(event.pointerId);
      move(event);
    };
    grid.onpointermove = event => { if (grid.hasPointerCapture(event.pointerId)) move(event); };
    panel.append(grid, tools);
    return panel;
  }

  function graph(entry, incoming, outgoing, follow, element, button) {
    const panel = element("details", "lookup-related lookup-graph");
    panel.append(element("summary", "", "关联图 · " + (incoming.length + outgoing.length)));
    const map = element("div", "lookup-map");
    const center = element("strong", "", entry.name);
    function column(label, rows) {
      const col = element("div", "lookup-branch");
      col.append(element("small", "", label + " · " + rows.length));
      let offset = 0;
      const items = element("div", "lookup-nodes");
      function draw() {
        items.replaceChildren();
        for (const row of rows.slice(offset, offset + 4)) {
          const item = button(row.name, () => follow(row));
          item.title = row.english + " · " + row.source;
          item.append(element("small", "", row.source));
          items.append(item);
        }
      }
      draw();
      col.append(items);
      if (rows.length > 4) col.append(button("下一组", () => {
        offset = offset + 4 >= rows.length ? 0 : offset + 4;
        draw();
      }));
      return col;
    }
    map.append(column("提及它", incoming), center, column("它提及", outgoing));
    panel.append(map);
    return panel;
  }

  root.WebHelpVisuals = { areas, diagram, graph };
})(globalThis);
