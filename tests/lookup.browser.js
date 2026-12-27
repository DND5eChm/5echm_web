// Run with playwright-cli run-code --filename=tests/lookup.browser.js on a local build.
async page => {
  const url = new URL(page.url());
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("仅在本地构建上运行");
  const browser = page.context().browser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 } });
  const tab = await context.newPage();
  tab.setDefaultTimeout(6000);
  const errors = [];
  tab.on("pageerror", error => errors.push(error.message));
  const $ = selector => tab.locator(selector);
  const check = (condition, label) => { if (!condition) throw new Error(label); };
  const action = name => tab.getByRole("button", { name, exact: true }).click();
  const query = text => $("#lookupQuery").fill(text);
  const ready = () => $("#lookupShelf:not([hidden])").waitFor({ state: "attached" });
  const anchor = name => tab.waitForFunction(id =>
    new URL(location.href).searchParams.get("page")?.endsWith("#" + id) &&
    document.getElementById("content").contentWindow.location.hash === "#" + id, name);
  try {
    await tab.goto(url.href);
    await ready();
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const widths = [375, 390, 430, 768, 1024, 1280, 1440, 1920];
    for (const width of widths) {
      await tab.setViewportSize({ width, height: 840 });
      if (width < 768) await $("#mobileSearchButton").click();
      else await $("#globalSearchInput").click();
      await query("火球术");
      await $("#lookupRow0").click();
      await $(".lookup-text").waitFor();
      check((await $(".lookup-subtitle").innerText()).includes("PHB24"), "新版优先");
      await $(".lookup-area summary").first().click();
      await $(".lookup-area svg").first().click({ position: { x: 80, y: 80 } });
      check(await $(".lookup-area svg > g").first().getAttribute("transform"), "移动范围");
      await $(".lookup-graph summary").click();
      const bad = await tab.evaluate(() => [document.body, ...document.querySelectorAll(
        ".app-header, #lookup, #lookupForm, #lookupDetail, .lookup-map, .lookup-tools"
      )].filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.id || node.className));
      check(!bad.length, `${width}px 横向溢出: ${bad}`);
      await action("版本对照");
      await $(".lookup-diff").waitFor();
      const lines = await $(".lookup-diff > div").count();
      await action("只看差异");
      await $(".lookup-removed").first().waitFor();
      check(await $(".lookup-diff > div").count() < lines, "折叠相同段落");
      await action("显示全部");
      await $(".lookup-removed").first().waitFor();
      check(await $(".lookup-diff > div").count() === lines, "还原相同段落");
      check(await $("#lookupDetail").evaluate(node => node.scrollWidth <= node.clientWidth + 1), "对照越界");
      await action("关闭检索");
    }
    await tab.keyboard.press("Control+k");
    await query("劝止者");
    await $(".lookup-text strong").first().waitFor();
    check(await $(".lookup-text strong").count() === 3 && await $(".lookup-text u em").count() > 0,
      "物品的加粗、斜体与术语");
    check(await $(".lookup-text strong").first().evaluate(node => Number(getComputedStyle(node).fontWeight) >= 600),
      "原文的强调样式");
    const selected = await $(".lookup-text strong").last().evaluate(node => {
      window.getSelection().selectAllChildren(node);
      return window.getSelection().toString();
    });
    await action("复制引用");
    await tab.waitForFunction(() => document.querySelector("#lookupStatus").textContent === "已复制");
    check(selected && (await tab.evaluate(() => navigator.clipboard.readText())).startsWith(selected + "\n\n"),
      "复制选中的富文本");
    check(!await $(".lookup-text #Dream_Weaver").count(), "不混入相邻词条");
    await action("查看整页");
    await $(".lookup-text #Dream_Weaver").waitFor({ state: "attached" });
    await $(".lookup-text #Dissuader").waitFor();
    await action("仅看词条");
    await $(".lookup-text strong").first().waitFor();
    await tab.route("**/topics/**", route => route.abort(), { times: 1 });
    await query("钻石法杖");
    await $(".lookup-text.lookup-plain").waitFor();
    await action("重试");
    await $(".lookup-text table").waitFor();
    check(await $(".lookup-text table tr").count() === 9, "完整充能表");
    check((await $(".lookup-text body").innerText()).includes("震慑打击"), "表后文字");
    await tab.setViewportSize({ width: 375, height: 840 });
    await query("火巨灵");
    await $("#lookupRow0").click();
    const image = $(".lookup-text img").first();
    await image.scrollIntoViewIfNeeded();
    check(await image.evaluate(async node => {
      await node.decode();
      return node.naturalWidth > 0 && node.clientWidth <= node.closest("body").clientWidth;
    }), "窄屏插图与相对路径");
    check(await $(".lookup-text .stat-abilities").count() === 1, "怪物属性表");
    check(await $("#lookupDetail").evaluate(node => node.scrollWidth <= node.clientWidth + 1), "插图和表格不撑宽预览");
    await tab.setViewportSize({ width: 1280, height: 850 });
    await query("法术反制");
    await $(".lookup-text").waitFor();
    await action("固定到屏风");
    await $(".lookup-note").fill("本地批注测试");
    await query("fireball");
    await tab.keyboard.press("ArrowDown");
    check((await $(".lookup-subtitle").innerText()).includes("PHB14"), "键盘选中旧版");
    await tab.keyboard.press("ArrowUp");
    await tab.keyboard.press("Enter");
    await anchor("Fireball");
    const sphere = tab.frameLocator("#content").locator("#Fireball + p u").first();
    await sphere.hover();
    await $("#lookupPeek strong").waitFor();
    await $("#lookupPeek .lookup-excerpt p").first().waitFor();
    await sphere.click();
    check(await $("#lookupDetail h2").innerText() === "球状", "正文查词");
    await action("关闭检索");
    await tab.keyboard.press("Control+k");
    await query("法术反制");
    await tab.keyboard.press("Enter");
    await anchor("Counterspell");
    await tab.goBack();
    await anchor("Fireball");
    await tab.goForward();
    await anchor("Counterspell");
    await tab.reload();
    await ready();
    await anchor("Counterspell");
    const frame = tab.frameLocator("#content");
    await frame.locator("#Counterspell[data-lookup-term]").waitFor({ state: "attached" });
    const quote = await frame.locator("#Counterspell + p").evaluate(p => {
      const node = p.lastChild;
      const sel = p.ownerDocument.getSelection();
      sel.setBaseAndExtent(node, 0, node, 20);
      return sel.toString();
    });
    await $("#lookupPeek").getByRole("button", { name: "复制引用" }).click();
    await tab.waitForFunction(() => document.querySelector("#lookupPeek").textContent.includes("已复制引用"));
    const target = (await tab.evaluate(() => navigator.clipboard.readText())).split("\n").at(-1);
    check(target.startsWith(url.origin + "/") && target.includes("#quote="), "引用链接");
    await tab.goto(target);
    await ready();
    await tab.waitForFunction(text => document.querySelector("#content").contentDocument.getSelection().toString() === text, quote);
    await $("#lookupShelf").click();
    check(await $(".lookup-note").inputValue() === "本地批注测试", "保存批注");
    await $(".lookup-text strong").first().waitFor();
    await $("#lookupSaved").click();
    await query("火球术");
    await $(".lookup-graph summary").click();
    await $(".lookup-nodes button").first().click();
    check(await $("#lookupDetail h2").innerText() !== "火球术", "关联图跳转");
    await action("返回");
    check(await $("#lookupDetail h2").innerText() === "火球术", "关联图返回");
    await action("关闭检索");
    await tab.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new Error("storage disabled"); } });
    });
    await tab.reload();
    await ready();
    await tab.keyboard.press("Control+k");
    await query("hqs");
    await action("固定到屏风");
    await $(".lookup-note").waitFor();
    await action("关闭检索");
    await tab.route("**/assets/entries.json", route => route.abort());
    await tab.reload();
    await $("#globalSearchInput").click();
    check(!await $("#lookup").isVisible(), "索引不可用时回退");
    check(await tab.frameLocator("#content").locator("#Counterspell").count() === 1, "保留原文");
    check(!errors.length, errors.join("\n"));
    return { widths, errors };
  } finally {
    await context.close();
  }
}
